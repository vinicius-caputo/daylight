use serde::Serialize;

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceState {
    pub connected: bool,
    pub channel_id: Option<String>,
    pub channel: Option<String>,
    pub members: Vec<Member>,
    pub muted: bool,
    pub deafened: bool,
    pub error: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct Member { pub id: String, pub name: String, pub avatar: Option<String>, pub speaking: bool, pub muted: bool }

#[derive(Serialize)]
pub struct NamedItem { pub id: String, pub name: String }

#[cfg(windows)]
mod platform {
    use super::*;
    use crate::credentials;
    use tauri::Emitter;
    use serde_json::{json, Value};
    use std::{collections::HashMap, sync::{Arc, Weak, atomic::{AtomicBool, Ordering}}, time::Duration};
    use tokio::{
        io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, WriteHalf},
        net::windows::named_pipe::{ClientOptions, NamedPipeClient},
        sync::{oneshot, Mutex, RwLock}, task::JoinHandle, time::timeout,
    };

    const CHANNEL_EVENTS: [&str; 5] = ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP"];
    type ReplyMap = Arc<Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>>;

    struct Session {
        writer: Mutex<WriteHalf<NamedPipeClient>>,
        pending: ReplyMap,
        snapshot: Arc<RwLock<VoiceState>>,
        refresh: Mutex<()>,
        subscription: Mutex<Option<String>>,
        reader: std::sync::Mutex<Option<JoinHandle<()>>>,
        app: tauri::AppHandle,
        alive: AtomicBool,
    }

    impl Drop for Session {
        fn drop(&mut self) {
            if let Ok(reader) = self.reader.get_mut() { if let Some(task) = reader.take() { task.abort(); } }
        }
    }

    impl Session {
        async fn open(client_id: &str, snapshot: Arc<RwLock<VoiceState>>, app: tauri::AppHandle) -> Result<Arc<Self>, String> {
            let mut pipe = None;
            for index in 0..10 {
                if let Ok(client) = ClientOptions::new().open(format!(r"\\?\pipe\discord-ipc-{index}")) { pipe = Some(client); break; }
            }
            let mut pipe = pipe.ok_or("Discord desktop was not found. Open Discord on this PC, then try again.")?;
            write_frame(&mut pipe, 0, &json!({"v":1,"client_id":client_id})).await?;
            let (opcode, ready) = timeout(Duration::from_secs(10), read_frame(&mut pipe)).await
                .map_err(|_| "Discord did not finish connecting.")??;
            let ready: Value = serde_json::from_slice(&ready).map_err(|_| "Discord sent an invalid handshake.")?;
            if opcode != 1 || ready["evt"] != "READY" { return Err("Discord refused this application. Check the Client ID and RPC access.".into()); }
            let (mut reader, writer) = tokio::io::split(pipe);
            let session = Arc::new(Self {
                writer: Mutex::new(writer), pending: Arc::new(Mutex::new(HashMap::new())),
                snapshot, refresh: Mutex::new(()), subscription: Mutex::new(None), reader: std::sync::Mutex::new(None), app, alive: AtomicBool::new(true),
            });
            let weak = Arc::downgrade(&session);
            let task = tokio::spawn(async move {
                loop {
                    let result = read_frame(&mut reader).await;
                    let Some(session) = weak.upgrade() else { break; };
                    if !session.alive.load(Ordering::Acquire) { break; }
                    let (opcode, value) = match result { Ok(frame) => frame, Err(error) => { session.fail(&error).await; break; } };
                    if opcode == 2 { session.fail("Discord disconnected. Reconnect in Settings.").await; break; }
                    if opcode == 3 {
                        if write_bytes(&mut *session.writer.lock().await, 4, &value).await.is_err() { session.fail("Discord disconnected.").await; break; }
                        continue;
                    }
                    if opcode != 1 { continue; }
                    let value: Value = match serde_json::from_slice(&value) {
                        Ok(value) => value,
                        Err(_) => { session.fail("Discord sent an invalid response.").await; break; },
                    };
                    if let Some(nonce) = value["nonce"].as_str() {
                        if let Some(reply) = session.pending.lock().await.remove(nonce) {
                            let response = if value["evt"] == "ERROR" { Err(rpc_error(&value)) } else { Ok(value["data"].clone()) };
                            let _ = reply.send(response);
                        }
                    } else { session.event(&value).await; }
                }
            });
            *session.reader.lock().map_err(|_| "Discord reader is unavailable.")? = Some(task);
            Ok(session)
        }

        async fn fail(&self, error: &str) {
            if !self.alive.swap(false, Ordering::AcqRel) { return; }
            let mut state = self.snapshot.write().await;
            state.connected = false;
            state.channel = None; state.channel_id = None; state.members.clear();
            state.error = Some(error.into());
            drop(state);
            let _ = self.app.emit("discord-state", self.snapshot.read().await.clone());
            for (_, reply) in self.pending.lock().await.drain() { let _ = reply.send(Err(error.into())); }
        }

        async fn emit(&self) {
            if !self.alive.load(Ordering::Acquire) { return; }
            let _ = self.app.emit("discord-state", self.snapshot.read().await.clone());
        }

        async fn stop(&self) {
            self.alive.store(false, Ordering::Release);
            if let Ok(mut reader) = self.reader.lock() {
                if let Some(task) = reader.take() { task.abort(); }
            }
            for (_, reply) in self.pending.lock().await.drain() {
                let _ = reply.send(Err("Discord connection closed.".into()));
            }
        }

        async fn request(&self, command: &str, args: Value, event: Option<&str>) -> Result<Value, String> {
            if !self.alive.load(Ordering::Acquire) { return Err("Discord connection closed. Reconnect in Settings.".into()); }
            let nonce = format!("{}-{}", chrono::Utc::now().timestamp_millis(), rand::random::<u64>());
            let mut payload = json!({"cmd":command,"args":args,"nonce":nonce});
            if let Some(event) = event { payload["evt"] = json!(event); }
            let (sender, receiver) = oneshot::channel();
            self.pending.lock().await.insert(nonce.clone(), sender);
            let write = timeout(Duration::from_secs(5), async {
                write_frame(&mut *self.writer.lock().await, 1, &payload).await
            }).await;
            match write {
                Ok(Ok(())) => {},
                _ => { self.pending.lock().await.remove(&nonce); return Err("Could not send a command to Discord.".into()); },
            }
            let seconds = if command == "AUTHORIZE" { 120 } else { 15 };
            match timeout(Duration::from_secs(seconds), receiver).await {
                Ok(Ok(reply)) => reply,
                _ => { self.pending.lock().await.remove(&nonce); Err("Discord did not respond. Check the desktop app and try reconnecting.".into()) },
            }
        }

        async fn event(self: &Arc<Self>, payload: &Value) {
            if !self.alive.load(Ordering::Acquire) { return; }
            let event = payload["evt"].as_str().unwrap_or("");
            let data = &payload["data"];
            match event {
                "SPEAKING_START" | "SPEAKING_STOP" => {
                    let mut state = self.snapshot.write().await;
                    if data["channel_id"].as_str().is_some_and(|id| Some(id) != state.channel_id.as_deref()) { return; }
                    if let Some(member) = state.members.iter_mut().find(|m| Some(m.id.as_str()) == data["user_id"].as_str()) { member.speaking = event == "SPEAKING_START"; }
                },
                "VOICE_SETTINGS_UPDATE" => {
                    let mut state = self.snapshot.write().await;
                    if let Some(muted) = data["mute"].as_bool() { state.muted = muted; }
                    if let Some(deafened) = data["deaf"].as_bool() { state.deafened = deafened; }
                },
                "VOICE_CHANNEL_SELECT" | "VOICE_STATE_CREATE" | "VOICE_STATE_UPDATE" | "VOICE_STATE_DELETE" => {
                    // Never wait for an RPC reply inside the reader: replies use this same reader.
                    let weak: Weak<Self> = Arc::downgrade(self);
                    tokio::spawn(async move {
                        if let Some(session) = weak.upgrade() {
                            if let Err(error) = session.refresh_channel().await {
                                let mut snapshot = session.snapshot.write().await;
                                if session.alive.load(Ordering::Acquire) { snapshot.error = Some(error); }
                            }
                        }
                    });
                },
                _ => {},
            }
            self.emit().await;
        }

        async fn refresh_channel(&self) -> Result<(), String> {
            let _guard = self.refresh.lock().await;
            let data = self.request("GET_SELECTED_VOICE_CHANNEL", json!({}), None).await?;
            let id = data["id"].as_str().map(str::to_owned);
            let mut subscribed = self.subscription.lock().await;
            if *subscribed != id {
                if let Some(old) = subscribed.as_ref() {
                    for event in CHANNEL_EVENTS { let _ = self.request("UNSUBSCRIBE", json!({"channel_id":old}), Some(event)).await; }
                }
                if let Some(id) = id.as_ref() {
                    for event in CHANNEL_EVENTS { self.request("SUBSCRIBE", json!({"channel_id":id}), Some(event)).await?; }
                }
                *subscribed = id.clone();
            }
            let mut state = self.snapshot.write().await;
            if !self.alive.load(Ordering::Acquire) { return Ok(()); }
            let previous = state.members.clone();
            state.channel_id = id;
            state.channel = data["name"].as_str().map(str::to_owned);
            state.members = data["voice_states"].as_array().map(|items| items.iter().filter_map(|item| {
                let id = item["user"]["id"].as_str()?.to_owned();
                let name = item["nick"].as_str().filter(|s| !s.is_empty()).or_else(|| item["user"]["global_name"].as_str()).or_else(|| item["user"]["username"].as_str()).unwrap_or("Discord user").to_owned();
                let avatar = item["user"]["avatar"].as_str().map(|hash| format!("https://cdn.discordapp.com/avatars/{id}/{hash}.png?size=64"));
                let speaking = previous.iter().any(|m| m.id == id && m.speaking);
                Some(Member { id, name, avatar, speaking, muted: item["voice_state"]["self_mute"].as_bool().unwrap_or(false) || item["voice_state"]["mute"].as_bool().unwrap_or(false) })
            }).collect()).unwrap_or_default();
            state.error = None;
            drop(state);
            self.emit().await;
            Ok(())
        }
    }

    pub struct Discord {
        session: Mutex<Option<Arc<Session>>>,
        snapshot: Arc<RwLock<VoiceState>>,
        operation: Mutex<()>,
        http: reqwest::Client,
        app: tauri::AppHandle,
        client_id: Mutex<Option<String>>,
    }

    impl Discord {
        pub fn new(app: tauri::AppHandle) -> Self {
            Self {
                session: Mutex::new(None), snapshot: Arc::new(RwLock::new(VoiceState::default())), operation: Mutex::new(()),
                http: reqwest::Client::builder().timeout(Duration::from_secs(15)).build().expect("HTTP client"), app, client_id: Mutex::new(None),
            }
        }

        pub async fn state(&self) -> VoiceState { self.snapshot.read().await.clone() }

        pub async fn connect(&self, client_id: String, client_secret: String) -> Result<VoiceState, String> {
            let _guard = self.operation.lock().await;
            if !(17..=22).contains(&client_id.len()) || !client_id.bytes().all(|c| c.is_ascii_digit()) { return Err("Enter a valid Discord application ID.".into()); }
            let secret_key = format!("discord-secret:{client_id}");
            let secret = if client_secret.is_empty() { credentials::get(&secret_key)?.ok_or("Enter your Discord application's Client Secret. Never enter your Discord user token.")? } else { client_secret };
            if secret.len() > 512 { return Err("Check your Discord application Client Secret.".into()); }
            let previous = self.session.lock().await.take();
            if let Some(previous) = previous { previous.stop().await; }
            *self.snapshot.write().await = VoiceState::default();
            let session = Session::open(&client_id, self.snapshot.clone(), self.app.clone()).await?;
            let outcome = self.authorize(&session, &client_id, &secret).await;
            if let Err(error) = outcome {
                self.snapshot.write().await.error = Some(error.clone());
                return Err(error);
            }
            credentials::set(&secret_key, &secret)?;
            *self.client_id.lock().await = Some(client_id);
            self.snapshot.write().await.connected = true;
            // Store the session before subscribing, so a failed subscription can be retried.
            *self.session.lock().await = Some(session.clone());
            for event in ["VOICE_CHANNEL_SELECT", "VOICE_SETTINGS_UPDATE"] {
                if let Err(error) = session.request("SUBSCRIBE", json!({}), Some(event)).await {
                    self.snapshot.write().await.error = Some(error.clone());
                    return Err(error);
                }
            }
            let voice = session.request("GET_VOICE_SETTINGS", json!({}), None).await?;
            {
                let mut snapshot = self.snapshot.write().await;
                snapshot.muted = voice["mute"].as_bool().unwrap_or(false);
                snapshot.deafened = voice["deaf"].as_bool().unwrap_or(false);
            }
            session.refresh_channel().await?;
            Ok(self.state().await)
        }

        async fn authorize(&self, session: &Session, client_id: &str, secret: &str) -> Result<(), String> {
            // This is an application OAuth code, never a user's personal Discord token.
            let authorized = session.request("AUTHORIZE", json!({"client_id":client_id,"scopes":["identify","rpc","rpc.voice.read","rpc.voice.write"]}), None).await?;
            let code = authorized["code"].as_str().ok_or("Discord did not return an authorization code.")?;
            let response = self.http.post("https://discord.com/api/oauth2/token")
                .form(&[("client_id", client_id), ("client_secret", secret), ("grant_type", "authorization_code"), ("code", code)])
                .send().await.map_err(|_| "Could not reach Discord's authorization service.")?;
            if !response.status().is_success() { return Err("Discord authorization failed. Check your application secret and approved RPC access.".into()); }
            let token: Value = response.json().await.map_err(|_| "Could not read Discord's authorization response.")?;
            let access = token["access_token"].as_str().ok_or("Discord did not return an application access token.")?;
            session.request("AUTHENTICATE", json!({"access_token":access}), None).await?;
            Ok(())
        }

        async fn session(&self) -> Result<Arc<Session>, String> {
            if !self.snapshot.read().await.connected { return Err("Connect Discord in Settings first.".into()); }
            self.session.lock().await.clone().ok_or_else(|| "Connect Discord in Settings first.".into())
        }

        pub async fn action(&self, action: &str, channel_id: Option<String>) -> Result<(), String> {
            let _guard = self.operation.lock().await;
            let session = self.session().await?;
            match action {
                "join" => {
                    let id = channel_id.filter(|id| (17..=22).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit())).ok_or("Choose a valid voice channel.")?;
                    // The explicit tap on this channel is the user's request to move.
                    session.request("SELECT_VOICE_CHANNEL", json!({"channel_id":id,"force":true,"navigate":false}), None).await?;
                    session.refresh_channel().await?;
                },
                "leave" => { session.request("SELECT_VOICE_CHANNEL", json!({"channel_id":null}), None).await?; session.refresh_channel().await?; },
                "mute" => {
                    let muted = !self.snapshot.read().await.muted;
                    session.request("SET_VOICE_SETTINGS", json!({"mute":muted}), None).await?;
                    self.snapshot.write().await.muted = muted;
                },
                "deafen" => {
                    let deafened = !self.snapshot.read().await.deafened;
                    session.request("SET_VOICE_SETTINGS", json!({"deaf":deafened}), None).await?;
                    self.snapshot.write().await.deafened = deafened;
                },
                _ => return Err("Unknown Discord control.".into()),
            }
            Ok(())
        }

        pub async fn guilds(&self) -> Result<Vec<NamedItem>, String> {
            let data = self.session().await?.request("GET_GUILDS", json!({}), None).await?;
            Ok(named_items(&data["guilds"], false))
        }

        pub async fn channels(&self, guild_id: String) -> Result<Vec<NamedItem>, String> {
            if !(17..=22).contains(&guild_id.len()) || !guild_id.bytes().all(|b| b.is_ascii_digit()) { return Err("Choose a valid server.".into()); }
            let data = self.session().await?.request("GET_CHANNELS", json!({"guild_id":guild_id}), None).await?;
            Ok(named_items(&data["channels"], true))
        }

        pub async fn disconnect(&self, client_id: &str) -> Result<(), String> {
            let _guard = self.operation.lock().await;
            let active_id = self.client_id.lock().await.clone().unwrap_or_else(|| client_id.into());
            if !active_id.is_empty() { credentials::delete(&format!("discord-secret:{active_id}"))?; }
            let previous = self.session.lock().await.take();
            if let Some(previous) = previous { previous.stop().await; }
            *self.client_id.lock().await = None;
            *self.snapshot.write().await = VoiceState::default();
            let _ = self.app.emit("discord-state", VoiceState::default());
            Ok(())
        }
    }

    fn named_items(value: &Value, voice_only: bool) -> Vec<NamedItem> {
        value.as_array().map(|items| items.iter().filter(|item| !voice_only || item["type"].as_u64() == Some(2)).filter_map(|item| {
            Some(NamedItem { id: item["id"].as_str()?.into(), name: item["name"].as_str().unwrap_or("Unnamed").into() })
        }).collect()).unwrap_or_default()
    }

    fn rpc_error(value: &Value) -> String {
        let code = value["data"]["code"].as_i64().unwrap_or(0);
        match code {
            4006 | 5000 | 5001 => "Discord denied access. This application needs approved RPC voice permissions and an authorized tester account.".into(),
            5003 => "Discord could not move your voice connection. Try leaving the current channel first.".into(),
            _ => format!("Discord rejected this request (code {code}). Check application permissions and reconnect."),
        }
    }

    async fn write_frame<W: AsyncWrite + Unpin>(writer: &mut W, opcode: u32, value: &Value) -> Result<(), String> {
        let bytes = serde_json::to_vec(value).map_err(|_| "Could not encode a Discord command.")?;
        write_bytes(writer, opcode, &bytes).await
    }

    async fn write_bytes<W: AsyncWrite + Unpin>(writer: &mut W, opcode: u32, bytes: &[u8]) -> Result<(), String> {
        writer.write_u32_le(opcode).await.map_err(|_| "Discord disconnected.")?;
        writer.write_u32_le(bytes.len() as u32).await.map_err(|_| "Discord disconnected.")?;
        writer.write_all(&bytes).await.map_err(|_| "Discord disconnected.")?;
        writer.flush().await.map_err(|_| "Discord disconnected.".to_owned())
    }

    async fn read_frame<R: AsyncRead + Unpin>(reader: &mut R) -> Result<(u32, Vec<u8>), String> {
        let opcode = reader.read_u32_le().await.map_err(|_| "Discord disconnected. Reconnect in Settings.")?;
        let length = reader.read_u32_le().await.map_err(|_| "Discord disconnected.")?;
        if length > 1_048_576 { return Err("Discord sent an oversized response.".into()); }
        let mut bytes = vec![0u8; length as usize];
        reader.read_exact(&mut bytes).await.map_err(|_| "Discord disconnected.")?;
        Ok((opcode, bytes))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[tokio::test]
        async fn handles_fragmented_pipe_reads() {
            let (mut writer, mut reader) = tokio::io::duplex(16);
            let task = tokio::spawn(async move {
                let payload = br#"{"evt":"READY"}"#;
                let mut bytes = Vec::new();
                bytes.extend_from_slice(&1u32.to_le_bytes());
                bytes.extend_from_slice(&(payload.len() as u32).to_le_bytes());
                bytes.extend_from_slice(payload);
                for part in bytes.chunks(3) { writer.write_all(part).await.unwrap(); }
            });
            let (opcode, bytes) = read_frame(&mut reader).await.unwrap();
            assert_eq!(opcode, 1);
            assert_eq!(serde_json::from_slice::<Value>(&bytes).unwrap()["evt"], "READY");
            task.await.unwrap();
        }

        #[tokio::test]
        async fn ping_payload_does_not_need_to_be_json() {
            let (mut writer, mut reader) = tokio::io::duplex(64);
            let payload = [0xff, 0x00, 0x02];
            write_bytes(&mut writer, 3, &payload).await.unwrap();
            let (opcode, received) = read_frame(&mut reader).await.unwrap();
            assert_eq!(opcode, 3);
            assert_eq!(received, payload);
        }

        #[tokio::test]
        async fn rejects_oversized_frames_before_allocating_the_body() {
            let mut bytes = Vec::new();
            bytes.extend_from_slice(&1u32.to_le_bytes());
            bytes.extend_from_slice(&1_048_577u32.to_le_bytes());
            assert!(read_frame(&mut bytes.as_slice()).await.unwrap_err().contains("oversized"));
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use super::*;
    pub struct Discord;
    impl Discord {
        pub fn new(_: tauri::AppHandle) -> Self { Self }
        pub async fn state(&self) -> VoiceState { VoiceState::default() }
        pub async fn connect(&self, _: String, _: String) -> Result<VoiceState, String> { Err("Discord integration requires the Windows desktop build.".into()) }
        pub async fn action(&self, _: &str, _: Option<String>) -> Result<(), String> { Err("Discord integration requires Windows.".into()) }
        pub async fn guilds(&self) -> Result<Vec<NamedItem>, String> { Err("Discord integration requires Windows.".into()) }
        pub async fn channels(&self, _: String) -> Result<Vec<NamedItem>, String> { Err("Discord integration requires Windows.".into()) }
        pub async fn disconnect(&self, _: &str) -> Result<(), String> { Ok(()) }
    }
}

pub use platform::Discord;
