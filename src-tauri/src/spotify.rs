use crate::credentials;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::RngCore;
use reqwest::{Client, Method, Response, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{sync::atomic::{AtomicI64, Ordering}, time::Duration};
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::TcpListener, sync::{Mutex, RwLock}, time::{timeout, Instant}};
use url::Url;

const REDIRECT: &str = "http://127.0.0.1:43821/callback";
const SCOPES: &str = "user-read-playback-state user-modify-playback-state user-read-currently-playing";

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Playback {
    pub connected: bool,
    pub playing: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub artwork: Option<String>,
    pub progress_ms: u64,
    pub duration_ms: u64,
    pub device: Option<String>,
    pub device_id: Option<String>,
    pub volume: Option<u64>,
    pub fetched_at: i64,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct Device { id: String, name: String, active: bool, restricted: bool }

struct Auth {
    client_id: String,
    access: String,
    refresh: String,
    expires_at: i64,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: i64,
    refresh_token: Option<String>,
}

pub struct Spotify {
    http: Client,
    auth: Mutex<Option<Auth>>,
    state: RwLock<Playback>,
    operation: Mutex<()>,
    retry_at: AtomicI64,
}

impl Spotify {
    pub fn new() -> Self {
        Self {
            http: Client::builder().timeout(Duration::from_secs(15)).build().expect("HTTP client"),
            auth: Mutex::new(None), state: RwLock::new(Playback::default()),
            operation: Mutex::new(()), retry_at: AtomicI64::new(0),
        }
    }

    pub async fn restore(&self, client_id: String) {
        if client_id.is_empty() { return; }
        match credentials::get(&format!("spotify:{client_id}")) {
            Ok(Some(refresh)) => {
                *self.auth.lock().await = Some(Auth { client_id, access: String::new(), refresh, expires_at: 0 });
                self.state.write().await.connected = true;
            },
            Ok(None) => {},
            Err(error) => self.state.write().await.error = Some(error),
        }
    }

    pub async fn state(&self) -> Playback { self.state.read().await.clone() }

    pub async fn connect(&self, client_id: String) -> Result<Playback, String> {
        let _guard = self.operation.lock().await;
        if client_id.len() != 32 || !client_id.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err("Enter a valid Spotify application Client ID.".into());
        }
        let listener = TcpListener::bind("127.0.0.1:43821").await
            .map_err(|_| "Could not open Spotify's local callback port (43821). Close another connection attempt and try again.")?;
        let verifier = random_string();
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let state = random_string();
        let mut authorize = Url::parse("https://accounts.spotify.com/authorize").unwrap();
        authorize.query_pairs_mut().extend_pairs([
            ("client_id", client_id.as_str()), ("response_type", "code"),
            ("redirect_uri", REDIRECT), ("scope", SCOPES), ("state", state.as_str()),
            ("code_challenge_method", "S256"), ("code_challenge", challenge.as_str()),
        ]);
        webbrowser::open(authorize.as_str()).map_err(|_| "Could not open your browser for Spotify authorization.")?;
        let code = receive_callback(listener, &state).await?;
        let response = self.http.post("https://accounts.spotify.com/api/token")
            .form(&[("client_id", client_id.as_str()), ("grant_type", "authorization_code"),
                ("code", code.as_str()), ("redirect_uri", REDIRECT), ("code_verifier", verifier.as_str())])
            .send().await.map_err(|_| "Could not reach Spotify. Check your internet connection.")?;
        if !response.status().is_success() { return Err("Spotify could not authorize this application. Check your Client ID, redirect address, Premium subscription, and allowed users.".into()); }
        let token: TokenResponse = response.json().await.map_err(|_| "Spotify returned an invalid authorization response.")?;
        let refresh = token.refresh_token.ok_or("Spotify did not return a refresh token. Please reconnect.")?;
        credentials::set(&format!("spotify:{client_id}"), &refresh)?;
        *self.auth.lock().await = Some(Auth {
            client_id, access: token.access_token, refresh,
            expires_at: chrono::Utc::now().timestamp() + token.expires_in - 60,
        });
        *self.state.write().await = Playback { connected: true, ..Playback::default() };
        self.refresh_inner().await
    }

    async fn access_token(&self, force: bool) -> Result<String, String> {
        let mut guard = self.auth.lock().await;
        let auth = guard.as_mut().ok_or("Connect Spotify in Settings first.")?;
        if !force && auth.expires_at > chrono::Utc::now().timestamp() { return Ok(auth.access.clone()); }
        let response = self.http.post("https://accounts.spotify.com/api/token")
            .form(&[("client_id", auth.client_id.as_str()), ("grant_type", "refresh_token"), ("refresh_token", auth.refresh.as_str())])
            .send().await.map_err(|_| "Could not refresh Spotify. Check your internet connection.")?;
        if !response.status().is_success() { return Err("Your Spotify authorization needs attention. Reconnect Spotify in Settings.".into()); }
        let token: TokenResponse = response.json().await.map_err(|_| "Could not read Spotify's authorization response.")?;
        if let Some(refresh) = token.refresh_token {
            credentials::set(&format!("spotify:{}", auth.client_id), &refresh)?;
            auth.refresh = refresh;
        }
        auth.access = token.access_token;
        auth.expires_at = chrono::Utc::now().timestamp() + token.expires_in - 60;
        Ok(auth.access.clone())
    }

    async fn request(&self, method: Method, path: &str, body: Option<Value>) -> Result<Response, String> {
        let wait = self.retry_at.load(Ordering::Relaxed) - chrono::Utc::now().timestamp();
        if wait > 0 { return Err(format!("Spotify asked us to wait. Retrying in {wait} seconds.")); }
        let mut token = self.access_token(false).await?;
        for attempt in 0..2 {
            let mut request = self.http.request(method.clone(), format!("https://api.spotify.com/v1/{path}")).bearer_auth(&token);
            if let Some(ref value) = body { request = request.json(value); }
            let response = request.send().await.map_err(|_| "Could not reach Spotify. Check your internet connection.")?;
            match response.status() {
                StatusCode::UNAUTHORIZED if attempt == 0 => { token = self.access_token(true).await?; },
                StatusCode::TOO_MANY_REQUESTS => {
                    let seconds = response.headers().get("Retry-After").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<i64>().ok()).unwrap_or(30).clamp(1, 3600);
                    self.retry_at.store(chrono::Utc::now().timestamp() + seconds, Ordering::Relaxed);
                    return Err(format!("Spotify asked us to wait {seconds} seconds before trying again."));
                },
                StatusCode::FORBIDDEN => return Err("Spotify denied this action. Check Premium, application access, and whether this device supports the control.".into()),
                StatusCode::NOT_FOUND => return Err("No active Spotify device. Open Spotify and start a song, then try again.".into()),
                status if status.is_success() => return Ok(response),
                _ => return Err("Spotify could not complete that action. Try again in a moment.".into()),
            }
        }
        Err("Reconnect Spotify in Settings.".into())
    }

    pub async fn refresh(&self) -> Result<Playback, String> {
        let _guard = self.operation.lock().await;
        if self.auth.lock().await.is_none() { return Ok(self.state().await); }
        match self.refresh_inner().await {
            Ok(state) => Ok(state),
            Err(error) => { self.state.write().await.error = Some(error.clone()); Err(error) },
        }
    }

    async fn refresh_inner(&self) -> Result<Playback, String> {
        let response = self.request(Method::GET, "me/player", None).await?;
        let state = if response.status() == StatusCode::NO_CONTENT {
            Playback { connected: true, fetched_at: chrono::Utc::now().timestamp_millis(), ..Playback::default() }
        } else {
            let data: Value = response.json().await.map_err(|_| "Could not read Spotify's playback information.")?;
            parse_playback(data)
        };
        *self.state.write().await = state.clone();
        Ok(state)
    }

    pub async fn action(&self, action: &str, value: Option<Value>) -> Result<(), String> {
        let _guard = self.operation.lock().await;
        let (method, path, body) = match action {
            "play" => (Method::PUT, "me/player/play".into(), None),
            "pause" => (Method::PUT, "me/player/pause".into(), None),
            "next" => (Method::POST, "me/player/next".into(), None),
            "previous" => (Method::POST, "me/player/previous".into(), None),
            "seek" => {
                let position = value.as_ref().and_then(Value::as_u64).ok_or("Invalid track position.")?;
                (Method::PUT, format!("me/player/seek?position_ms={position}"), None)
            },
            "volume" => {
                let volume = value.as_ref().and_then(Value::as_u64).filter(|v| *v <= 100).ok_or("Invalid volume.")?;
                (Method::PUT, format!("me/player/volume?volume_percent={volume}"), None)
            },
            "device" => {
                let id = value.as_ref().and_then(Value::as_str).filter(|v| !v.is_empty() && v.len() <= 200).ok_or("Invalid playback device.")?;
                (Method::PUT, "me/player".into(), Some(json!({"device_ids": [id], "play": true})))
            },
            _ => return Err("Unknown Spotify control.".into()),
        };
        self.request(method, &path, body).await?;
        Ok(())
    }

    pub async fn devices(&self) -> Result<Vec<Device>, String> {
        let _guard = self.operation.lock().await;
        let data: Value = self.request(Method::GET, "me/player/devices", None).await?.json().await.map_err(|_| "Could not read Spotify devices.")?;
        Ok(data["devices"].as_array().map(|items| items.iter().filter_map(|item| {
            Some(Device { id: item["id"].as_str()?.into(), name: item["name"].as_str().unwrap_or("Spotify device").into(),
                active: item["is_active"].as_bool().unwrap_or(false), restricted: item["is_restricted"].as_bool().unwrap_or(false) })
        }).collect()).unwrap_or_default())
    }

    pub async fn disconnect(&self, client_id: &str) -> Result<(), String> {
        let _guard = self.operation.lock().await;
        let account = self.auth.lock().await.as_ref().map(|a| a.client_id.clone()).unwrap_or_else(|| client_id.into());
        if !account.is_empty() { credentials::delete(&format!("spotify:{account}"))?; }
        *self.auth.lock().await = None;
        *self.state.write().await = Playback::default();
        Ok(())
    }
}

fn random_string() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn parse_playback(data: Value) -> Playback {
    let item = &data["item"];
    let artists = item["artists"].as_array().map(|a| a.iter().filter_map(|a| a["name"].as_str()).collect::<Vec<_>>().join(", "))
        .unwrap_or_else(|| item["show"]["publisher"].as_str().unwrap_or("").into());
    let artwork = item["album"]["images"][0]["url"].as_str().or_else(|| item["images"][0]["url"].as_str()).map(str::to_owned);
    Playback {
        connected: true, playing: data["is_playing"].as_bool().unwrap_or(false),
        title: item["name"].as_str().unwrap_or("").into(), artist: artists,
        album: item["album"]["name"].as_str().unwrap_or("").into(), artwork,
        progress_ms: data["progress_ms"].as_u64().unwrap_or(0), duration_ms: item["duration_ms"].as_u64().unwrap_or(0),
        device: data["device"]["name"].as_str().map(str::to_owned), device_id: data["device"]["id"].as_str().map(str::to_owned),
        volume: if data["device"]["supports_volume"].as_bool().unwrap_or(false) { data["device"]["volume_percent"].as_u64() } else { None },
        fetched_at: chrono::Utc::now().timestamp_millis(), error: None,
    }
}

async fn receive_callback(listener: TcpListener, expected_state: &str) -> Result<String, String> {
    let deadline = Instant::now() + Duration::from_secs(180);
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        let (mut stream, _) = timeout(remaining, listener.accept()).await
            .map_err(|_| "Spotify sign-in timed out. Please try again.")?.map_err(|_| "Could not receive Spotify's authorization callback.")?;
        let request = timeout(Duration::from_secs(5), async {
            let mut bytes = Vec::new();
            loop {
                let mut buffer = [0u8; 1024];
                let read = stream.read(&mut buffer).await.map_err(|_| "Invalid authorization callback.")?;
                if read == 0 { return Err("Incomplete authorization callback."); }
                bytes.extend_from_slice(&buffer[..read]);
                if bytes.len() > 16384 { return Err("Authorization callback is too large."); }
                if bytes.windows(4).any(|w| w == b"\r\n\r\n") { break; }
            }
            String::from_utf8(bytes).map_err(|_| "Invalid authorization callback.")
        }).await;
        let Ok(Ok(request)) = request else { continue; };
        let first = request.lines().next().unwrap_or("");
        let path = first.strip_prefix("GET ").and_then(|s| s.split_whitespace().next()).unwrap_or("");
        let url = Url::parse(&format!("http://127.0.0.1:43821{path}")).map_err(|_| "Invalid callback URL.")?;
        let query: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
        let valid = url.path() == "/callback" && query.get("state").map(String::as_str) == Some(expected_state);
        let body = if valid { "<!doctype html><title>Daylight</title><body style='font-family:system-ui;background:#101410;color:#c9ec9c;padding:60px'><h1>You can return to Daylight.</h1><p>Your Spotify authorization has been received. This window can be closed.</p></body>" } else { "Invalid authorization callback." };
        let status = if valid { "200 OK" } else { "400 Bad Request" };
        let response = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n\r\n{body}", body.len());
        let _ = timeout(Duration::from_secs(2), stream.write_all(response.as_bytes())).await;
        if !valid { continue; }
        if query.contains_key("error") { return Err("Spotify authorization was declined. You can connect again whenever you're ready.".into()); }
        return query.get("code").cloned().ok_or_else(|| "Spotify did not return an authorization code.".into());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_track_and_device_capabilities() {
        let state = parse_playback(json!({"is_playing":true,"progress_ms":1200,"item":{"name":"Track","duration_ms":9000,"artists":[{"name":"Artist"}],"album":{"name":"Album","images":[]}},"device":{"name":"PC","supports_volume":false,"volume_percent":50}}));
        assert_eq!(state.title, "Track"); assert_eq!(state.artist, "Artist"); assert_eq!(state.volume, None);
        assert!(state.playing); assert_eq!(state.artwork, None);
    }
    #[test]
    fn pkce_has_expected_length() { assert_eq!(random_string().len(), 43); }
}
