use serde::{Deserialize, Serialize};
use std::sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Mutex};
use tauri::{Emitter, Manager, LogicalPosition, LogicalSize, WebviewUrl, webview::{WebviewBuilder, NewWindowResponse, PageLoadEvent, PermissionResponse}};
use url::Url;

pub const SERVICES: [&str; 2] = ["spotify", "discord"];
static POPUP_ID: AtomicU64 = AtomicU64::new(0);
static DISCORD_SETTINGS_ID: AtomicU64 = AtomicU64::new(0);
#[derive(Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceState {
    pub created: bool, pub loading: bool, pub loaded: bool, pub title: String,
    pub audible: bool, pub error: Option<String>, pub media: Option<Media>, pub media_status: String, pub voice: Option<Voice>, pub audio: Option<DiscordAudio>, pub notifications: Option<DiscordNotifications>,
}
#[derive(Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Media { pub title: String, pub artist: String, pub album: String, pub artwork: Option<String>, pub playing: bool, pub source: String, pub can_play_pause: bool, pub can_next: bool, pub can_previous: bool }
#[derive(Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct DiscordAudio { pub microphone_muted: Option<bool>, pub deafened: Option<bool>, pub can_toggle_microphone: bool, pub can_toggle_audio: bool }
#[derive(Deserialize)]
pub struct DiscordSnapshot { pub voice: Option<Voice>, pub audio: DiscordAudio, #[serde(default)] pub notifications: Option<DiscordNotifications> }
#[derive(Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct DiscordNotifications { pub unread_direct_messages: bool }
#[derive(Clone, PartialEq, Deserialize, Serialize)]
pub struct Voice { pub channel: String, pub members: Vec<VoiceMember> }
#[derive(Clone, PartialEq, Deserialize, Serialize)]
pub struct VoiceMember { pub id: String, pub name: String, pub avatar: Option<String>, pub speaking: bool, pub muted: bool, #[serde(default)] pub deafened: bool }
#[derive(Clone, Default, Serialize)]
pub struct ServicesState { pub active: Option<String>, pub spotify: ServiceState, pub discord: ServiceState }
#[derive(Default)]
pub struct BrowserState { pub state: Mutex<ServicesState>, pub visible: AtomicBool, pub game_mode: AtomicBool, pub spotify_poll: crate::poll_gate::PollGate, pub discord_poll: crate::poll_gate::PollGate, pub system_media: Mutex<Option<Media>>, pub web_media: Mutex<Option<Media>> }
#[derive(Deserialize)]
pub struct Bounds { pub x: f64, pub y: f64, pub width: f64, pub height: f64 }

pub fn valid_service(service: &str) -> Result<(), String> {
    if SERVICES.contains(&service) { Ok(()) } else { Err("Unknown service.".into()) }
}
pub fn service_url(service: &str) -> Result<Url, String> {
    valid_service(service)?;
    Url::parse(if service == "spotify" { "https://open.spotify.com/" } else { "https://discord.com/app" }).map_err(|e| e.to_string())
}
pub fn allowed_url(service: &str, url: &Url) -> bool {
    crate::navigation::destination(service, url) == crate::navigation::Destination::Embedded
}
fn open_browser_link(url: &Url) {
    let target = url.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = webbrowser::open(&target) { eprintln!("Could not open the system browser: {error}"); }
    });
}
fn navigate(service: &str, url: &Url) -> bool {
    match crate::navigation::destination(service, url) {
        crate::navigation::Destination::Embedded => true,
        crate::navigation::Destination::Browser => { open_browser_link(url); false },
        crate::navigation::Destination::Blocked => false,
    }
}
fn target<'a>(state: &'a mut ServicesState, service: &str) -> &'a mut ServiceState {
    if service == "spotify" { &mut state.spotify } else { &mut state.discord }
}
pub fn snapshot(app: &tauri::AppHandle) -> Result<ServicesState, String> {
    app.state::<crate::AppState>().browser.state.lock().map(|state| state.clone()).map_err(|_| "Browser state unavailable.".into())
}
fn publish(app: &tauri::AppHandle) {
    if let Ok(state) = snapshot(app) { let _ = app.emit_to("main", "services-state", state); }
}
fn update(app: &tauri::AppHandle, service: &str, change: impl FnOnce(&mut ServiceState)) {
    let mut changed = false;
    if let Ok(mut state) = app.state::<crate::AppState>().browser.state.lock() {
        let value = target(&mut state, service); let previous = value.clone(); change(value); changed = *value != previous;
    }
    if changed { publish(app); }
}

fn label(service: &str) -> String { format!("service-{service}") }

pub fn create(app: &tauri::AppHandle, service: &str) -> Result<tauri::Webview, String> {
    valid_service(service)?;
    if let Some(webview) = app.get_webview(&label(service)) { return Ok(webview); }
    let window = app.get_window("main").ok_or("Main window not found.")?;
    let profile = app.path().app_data_dir().map_err(|e| e.to_string())?.join("web-profiles").join(service);
    std::fs::create_dir_all(&profile).map_err(|e| e.to_string())?;
    let navigation_service = service.to_owned();
    let title_service = service.to_owned();
    let load_service = service.to_owned();
    let popup_service = service.to_owned();
    let popup_app = app.clone();
    let popup_profile = profile.clone();
    let permission_service = service.to_owned();
    let builder = WebviewBuilder::new(label(service), WebviewUrl::External(service_url(service)?))
        .data_directory(profile)
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .on_navigation(move |url| navigate(&navigation_service, url))
        .on_document_title_changed(move |webview, title| update(webview.app_handle(), &title_service, |state| state.title = title.chars().take(240).collect()))
        .on_page_load(move |webview, payload| {
            if payload.event() == PageLoadEvent::Started {
                let state = webview.app_handle().state::<crate::AppState>();
                if load_service == "spotify" { state.browser.spotify_poll.reset(); } else { state.browser.discord_poll.reset(); }
            }
            update(webview.app_handle(), &load_service, |state| {
                state.loading = payload.event() == PageLoadEvent::Started;
                if payload.event() == PageLoadEvent::Finished { state.loaded = true; state.error = None; }
            });
        })
        .on_permission_request(move |webview, _kind| {
            if webview.url().map(|url| allowed_url(&permission_service, &url)).unwrap_or(false) { PermissionResponse::Default } else { PermissionResponse::Deny }
        })
        .on_new_window(move |url, features| {
            match crate::navigation::destination(&popup_service, &url) {
                crate::navigation::Destination::Browser => { open_browser_link(&url); return NewWindowResponse::Deny; },
                crate::navigation::Destination::Blocked => return NewWindowResponse::Deny,
                crate::navigation::Destination::Embedded => {}
            }
            let popup_label = format!("login-{}-{}", popup_service, POPUP_ID.fetch_add(1, Ordering::Relaxed));
            let allowed_service = popup_service.clone();
            let popup = tauri::WebviewWindowBuilder::new(&popup_app, popup_label, WebviewUrl::External("about:blank".parse().unwrap()))
                .title("Sign in to your account")
                .inner_size(800.0, 650.0)
                .data_directory(popup_profile.clone())
                .window_features(features)
                .on_navigation(move |url| url.as_str() == "about:blank" || navigate(&allowed_service, url))
                .build();
            match popup { Ok(window) => NewWindowResponse::Create { window }, Err(_) => NewWindowResponse::Deny }
        });
    update(app, service, |state| { state.created = true; state.loading = true; state.error = None; });
    let result = window.add_child(builder, LogicalPosition::new(0.0, 130.0), LogicalSize::new(1.0, 1.0)).map_err(|e| e.to_string());
    if let Err(error) = &result { update(app, service, |state| { state.created = false; state.loading = false; state.error = Some(error.clone()); }); }
    result
}

pub fn visibility(app: &tauri::AppHandle, visible: bool) -> Result<(), String> {
    app.state::<crate::AppState>().browser.visible.store(visible, Ordering::Release);
    let active = snapshot(app)?.active;
    for service in SERVICES {
        if let Some(webview) = app.get_webview(&label(service)) {
            if visible && active.as_deref() == Some(service) { webview.show() } else { webview.hide() }.map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub fn open(app: &tauri::AppHandle, service: &str) -> Result<ServicesState, String> {
    create(app, service)?;
    app.state::<crate::AppState>().browser.state.lock().map_err(|_| "Browser state unavailable.")?.active = Some(service.into());
    visibility(app, true)?; publish(app); snapshot(app)
}
pub fn close(app: &tauri::AppHandle) -> Result<(), String> {
    app.state::<crate::AppState>().browser.state.lock().map_err(|_| "Browser state unavailable.")?.active = None;
    visibility(app, false)?; publish(app); Ok(())
}
pub fn resize(app: &tauri::AppHandle, bounds: Bounds) -> Result<(), String> {
    if ![bounds.x, bounds.y, bounds.width, bounds.height].iter().all(|v| v.is_finite()) { return Err("Invalid browser bounds.".into()); }
    let window = app.get_window("main").ok_or("Main window unavailable.")?;
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    let x = bounds.x.clamp(0.0, size.width); let y = bounds.y.clamp(0.0, size.height);
    if let Some(service) = snapshot(app)?.active {
        if let Some(view) = app.get_webview(&label(&service)) {
            view.set_bounds(tauri::Rect { position: LogicalPosition::new(x, y).into(), size: LogicalSize::new(bounds.width.clamp(1.0, (size.width-x).max(1.0)), bounds.height.clamp(1.0, (size.height-y).max(1.0))).into() }).map_err(|e| e.to_string())?;
            if service == "spotify" { view.set_zoom((bounds.height.min(size.height-y) / 600.0).clamp(0.65, 1.0)).map_err(|e| e.to_string())?; }
        }
    }
    Ok(())
}
pub fn clear(app: &tauri::AppHandle, service: &str) -> Result<(), String> {
    valid_service(service)?;
    if service == "spotify" {
        if let Ok(mut media) = app.state::<crate::AppState>().browser.web_media.lock() { *media = None; }
    }
    let state = app.state::<crate::AppState>();
    if service == "spotify" { state.browser.spotify_poll.reset(); } else { state.browser.discord_poll.reset(); }
    for (name, popup) in app.webview_windows() { if name.starts_with(&format!("login-{service}-")) { let _ = popup.close(); } }
    if let Some(view) = app.get_webview(&label(service)) { view.clear_all_browsing_data().map_err(|e| e.to_string())?; view.close().map_err(|e| e.to_string())?; }
    else {
        let profile = app.path().app_data_dir().map_err(|e| e.to_string())?.join("web-profiles").join(service);
        if profile.exists() { std::fs::remove_dir_all(profile).map_err(|e| e.to_string())?; }
    }
    { let app_state = app.state::<crate::AppState>(); let mut state = app_state.browser.state.lock().map_err(|_| "Browser state unavailable.")?; *target(&mut state, service) = ServiceState::default(); if state.active.as_deref() == Some(service) { state.active = None; } }
    publish(app); Ok(())
}
fn select_media(app: &tauri::AppHandle) {
    let state = app.state::<crate::AppState>();
    let web = state.browser.web_media.lock().ok().and_then(|value| value.clone());
    let system = state.browser.system_media.lock().ok().and_then(|value| value.clone());
    let selected = if web.as_ref().is_some_and(|m| m.playing && m.can_play_pause) { web }
        else if system.as_ref().is_some_and(|m| m.playing) { system }
        else if web.as_ref().is_some_and(|m| m.can_play_pause) { web }
        else { system.or(web) };
    update(app, "spotify", |value| { value.audible = selected.as_ref().is_some_and(|m| m.playing); value.media = selected; });
}
pub fn set_media_status(app: &tauri::AppHandle, status: String) { update(app, "spotify", |value|value.media_status = status); }
pub fn set_system_media(app: &tauri::AppHandle, media: Option<Media>) {
    if let Ok(mut value) = app.state::<crate::AppState>().browser.system_media.lock() { *value = media; }
    select_media(app);
}
pub fn read_media(app: &tauri::AppHandle, read_spotify: bool, read_discord: bool) {
    let state = app.state::<crate::AppState>();
    if let Some((view, generation)) = app.get_webview("service-spotify").filter(|_| read_spotify).and_then(|view| state.browser.spotify_poll.begin().map(|generation| (view, generation))) {
        let handle = app.clone();
        let evaluated = view.eval_with_callback(include_str!("web/spotify.js"), move |value| {
            if !handle.state::<crate::AppState>().browser.spotify_poll.finish(generation) { return; }
            if handle.get_webview("service-spotify").is_none() { return; }
            let Ok(mut media) = serde_json::from_str::<Option<Media>>(&value) else { return; };
            if let Some(media) = media.as_mut() {
                media.title = media.title.chars().take(240).collect(); media.artist = media.artist.chars().take(240).collect(); media.album = media.album.chars().take(240).collect();
                media.artwork = media.artwork.as_ref().and_then(|source| Url::parse(source).ok()).filter(|url| {
                    let host = url.host_str().unwrap_or_default(); url.scheme() == "https" && url.username().is_empty() && url.password().is_none() && ["scdn.co", "spotifycdn.com"].iter().any(|domain| host == *domain || host.ends_with(&format!(".{domain}")))
                }).map(|url| url.to_string());
            }
            if let Ok(mut value) = handle.state::<crate::AppState>().browser.web_media.lock() { *value = media; }
            select_media(&handle);
        });
        if evaluated.is_err() { state.browser.spotify_poll.finish(generation); }
    }
    if let Some((view, generation)) = app.get_webview("service-discord").filter(|_| read_discord).and_then(|view| state.browser.discord_poll.begin().map(|generation| (view, generation))) {
        let handle = app.clone();
        let script = format!("(() => {{ const snapshot = {}; snapshot.notifications = {}; return snapshot; }})()", include_str!("web/discord.js"), include_str!("web/discord_notifications.js"));
        let evaluated = view.eval_with_callback(script, move |value| {
            if !handle.state::<crate::AppState>().browser.discord_poll.finish(generation) { return; }
            if handle.get_webview("service-discord").is_none() { return; }
            let Ok(mut result) = serde_json::from_str::<DiscordSnapshot>(&value) else { return; };
            let voice = &mut result.voice;
            if let Some(voice) = voice.as_mut() {
                voice.channel = voice.channel.chars().take(120).collect(); voice.members.truncate(100);
                for member in &mut voice.members {
                    member.name = member.name.chars().take(120).collect(); member.id = member.id.chars().take(150).collect();
                    member.avatar = member.avatar.as_ref().and_then(|value| Url::parse(value).ok()).filter(|url| url.scheme() == "https" && url.host_str().is_some_and(|host| host == "cdn.discordapp.com" || host == "discordapp.net" || host.ends_with(".discordapp.net")) && url.username().is_empty() && url.password().is_none()).map(|url| url.to_string());
                }
            }
            update(&handle, "discord", |value| { value.voice = result.voice; value.audio = Some(result.audio); if result.notifications.is_some() { value.notifications = result.notifications; } });
        });
        if evaluated.is_err() { state.browser.discord_poll.finish(generation); }
    }
}
pub async fn control(app: &tauri::AppHandle, action: &str) -> Result<(), String> {
    if !["toggle", "next", "previous"].contains(&action) { return Err("Unknown control.".into()); }
    if snapshot(app)?.spotify.media.as_ref().is_some_and(|m| m.source == "system") {
        let action = action.to_owned();
        return tokio::task::spawn_blocking(move || crate::system_media::control(&action)).await.map_err(|_| "Could not send the media control.")?;
    }
    let script = format!("window.__daylightRequestedAction = {};\n{}", serde_json::to_string(action).map_err(|e| e.to_string())?, include_str!("web/spotify.js"));
    evaluate_control(app, "spotify", script).await
}
pub async fn discord_control(app: &tauri::AppHandle, action: &str) -> Result<(), String> {
    if !["toggle_microphone", "toggle_audio"].contains(&action) { return Err("Unknown control.".into()); }
    let script = format!("window.__daylightDiscordAction = {};\n{}", serde_json::to_string(action).map_err(|e| e.to_string())?, include_str!("web/discord.js"));
    evaluate_control(app, "discord", script).await?;
    app.state::<crate::AppState>().browser.discord_poll.reset();
    read_media(app, false, true);
    Ok(())
}
pub async fn spotify_volume(app: &tauri::AppHandle, source: &str, percent: Option<u8>) -> Result<serde_json::Value, String> {
    if !["system", "web"].contains(&source) { return Err("Unknown Spotify source.".into()); }
    if snapshot(app)?.spotify.media.as_ref().map(|media|media.source.as_str()) != Some(source) { return Err("Spotify playback source changed. Reopen the volume control.".into()); }
    if source == "system" {
        return tokio::task::spawn_blocking(move || crate::spotify_volume::system(percent)).await.map_err(|_| "Windows audio is unavailable.")?.and_then(|value|serde_json::to_value(value).map_err(|e|e.to_string()));
    }
    let request = percent.map_or_else(|| serde_json::json!({}), |percent| serde_json::json!({"percent":percent}));
    let script = format!("window.__daylightVolumeRequest = {request};\n{}", include_str!("web/spotify_volume.js"));
    let value = evaluate_result(app, "spotify", script).await?;
    if value["ok"].as_bool() != Some(true) { return Err(value["error"].as_str().unwrap_or("Spotify volume is unavailable.").into()); }
    if percent.is_some() { tokio::time::sleep(std::time::Duration::from_millis(80)).await; }
    Ok(value)
}
pub async fn spotify_devices(app: &tauri::AppHandle, action: &str) -> Result<(), String> {
    if !["open", "close"].contains(&action) { return Err("Unknown Spotify device action.".into()); }
    let script = format!("window.__daylightSpotifyDevicesAction = {};\n{}", serde_json::to_string(action).map_err(|e| e.to_string())?, include_str!("web/spotify_devices.js"));
    if action == "close" { return evaluate_control(app, "spotify", script).await; }
    let navigation = async {
        for _ in 0..32 {
            if snapshot(app)?.active.as_deref() != Some("spotify") { return Err("Spotify navigation was cancelled.".into()); }
            let result = evaluate_result(app, "spotify", script.clone()).await?;
            if result["ok"].as_bool() == Some(true) { return Ok(()); }
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        }
        Err("Open Spotify Web and sign in to use its Connect device selector.".into())
    };
    tokio::time::timeout(std::time::Duration::from_secs(12), navigation).await.map_err(|_| "Spotify devices did not respond. Try again after signing in.")?
}
pub async fn close_discord_audio_settings(app: &tauri::AppHandle) -> Result<(), String> {
    if snapshot(app)?.active.as_deref() != Some("discord") { return Ok(()); }
    evaluate_control(app, "discord", format!("window.__daylightDevicesAction = 'close';\n{}", include_str!("web/discord_devices.js"))).await
}
pub async fn discord_audio_settings(app: &tauri::AppHandle) -> Result<(), String> {
    let request = DISCORD_SETTINGS_ID.fetch_add(1, Ordering::Relaxed).to_string();
    let navigation = async {
        let mut account_clicked = false;
        let mut voice_clicked = false;
        for _ in 0..32 {
            let script = format!("window.__daylightDevicesRequestId = {}; window.__daylightDevicesClicked = {};\n{}", serde_json::json!(request), serde_json::json!({"account":account_clicked,"voice":voice_clicked}), include_str!("web/discord_devices.js"));
            if snapshot(app)?.active.as_deref() != Some("discord") { return Err("Discord navigation was cancelled.".into()); }
            let result = evaluate_result(app, "discord", script).await?;
            account_clicked |= result["accountClicked"].as_bool().unwrap_or(false);
            voice_clicked |= result["voiceClicked"].as_bool().unwrap_or(false);
            if result["cancelled"].as_bool() == Some(true) { return Err("Discord navigation was cancelled.".into()); }
            if result["ready"].as_bool() == Some(true) { return Ok(()); }
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        }
        Err("Open Discord User Settings > Voice & Video to choose your microphone and output device. Sign in if needed.".into())
    };
    tokio::time::timeout(std::time::Duration::from_secs(12), navigation).await.map_err(|_| "Discord settings did not respond. Try again after signing in.")?
}
async fn evaluate_control(app: &tauri::AppHandle, service: &str, script: String) -> Result<(), String> {
    let result = evaluate_result(app, service, script).await?;
    if result["ok"].as_bool() == Some(true) { Ok(()) } else { Err(result["error"].as_str().unwrap_or("This control is unavailable.").into()) }
}
async fn evaluate_result(app: &tauri::AppHandle, service: &str, script: String) -> Result<serde_json::Value, String> {
    let view = app.get_webview(&label(service)).ok_or("Open the app in the dashboard to use this control.")?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let sender = Mutex::new(Some(sender));
    view.eval_with_callback(script, move |value| { if let Ok(mut sender) = sender.lock() { if let Some(sender) = sender.take() { let _ = sender.send(value); } } }).map_err(|e| e.to_string())?;
    let value = tokio::time::timeout(std::time::Duration::from_secs(3), receiver).await.map_err(|_| "The app did not respond.")?.map_err(|_| "The page was closed.")?;
    let result: serde_json::Value = serde_json::from_str(&value).map_err(|_| "Could not read the player response.")?;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn navigation_rejects_lookalike_domains_and_privileged_protocols() {
        assert!(allowed_url("spotify", &"https://open.spotify.com/".parse().unwrap()));
        assert!(allowed_url("discord", &"https://discord.com/app".parse().unwrap()));
        for value in ["https://discord.com.evil.test/", "file:///secret", "javascript:alert(1)", "https://user:password@discord.com/"] { assert!(!allowed_url("discord", &value.parse().unwrap())); }
    }
}
