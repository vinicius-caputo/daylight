mod browser;
mod storage;
mod system_media;
mod game_mode;
mod poll_gate;
mod media_progress;
mod spotify_volume;
mod desktop_tray;
mod navigation;
mod tag_images;
mod keep_awake;
mod updates;
mod bluetooth;
#[cfg(windows)] mod bluetooth_audio;
use std::time::Duration;
use serde_json::{json, Value};
use tauri::{Manager, State};
use storage::{Database, Task};
struct AppState { bluetooth: bluetooth::State, updates: updates::Updates, db: Database, browser: browser::BrowserState, progress: media_progress::ProgressState, awake: std::sync::atomic::AtomicBool }

#[tauri::command]
async fn dashboard_command(app: tauri::AppHandle, webview: tauri::Webview, state: State<'_, AppState>, command: String, args: Value) -> Result<Value, String> {
    let source = webview.url().map_err(|e| e.to_string())?;
    let local = source.scheme() == "tauri" || (source.scheme() == "https" && source.host_str() == Some("tauri.localhost"))
        || (cfg!(debug_assertions) && source.scheme() == "http" && source.host_str() == Some("127.0.0.1") && source.port() == Some(1420));
    if webview.label() != "main" || !local { return Err("Unauthorized origin.".into()); }
    let service = || args["service"].as_str().ok_or_else(|| "No service specified.".to_owned());
    if state.browser.game_mode.load(std::sync::atomic::Ordering::Acquire) && ["bluetooth_set_connection", "bluetooth_start", "bluetooth_pair", "bluetooth_set_enabled", "bluetooth_unpair", "open_service", "reload_service", "clear_service_session", "open_external", "focus_editor", "discord_audio_settings", "spotify_devices"].contains(&command.as_str()) {
        return Err("Turn off game mode to type or open apps.".into());
    }
    if state.updates.installing() && !["update_progress"].contains(&command.as_str()) {
        return Err("Please wait for the update to finish.".into());
    }
    match command.as_str() {
        "bluetooth_start" | "bluetooth_snapshot" | "bluetooth_stop" | "bluetooth_pair" | "bluetooth_set_enabled" | "bluetooth_unpair" | "bluetooth_set_connection" => bluetooth::command(&app, &command, &args).await,
        "check_update" => serde_json::to_value(updates::check(&app, &state.updates).await?).map_err(|e| e.to_string()),
        "update_progress" => serde_json::to_value(state.updates.progress()).map_err(|e| e.to_string()),
        "install_update" => {
            if state.browser.game_mode.load(std::sync::atomic::Ordering::Acquire) { return Err("Turn off game mode to install updates.".into()); }
            if browser::snapshot(&app)?.active.is_some() { return Err("Return to widgets to install updates.".into()); }
            updates::install(&state.updates, args["version"].as_str().ok_or("No update version specified.")?).await?;
            Ok(Value::Null)
        },
        "get_keep_awake" => Ok(json!(state.awake.load(std::sync::atomic::Ordering::Acquire))),
        "set_keep_awake" => { let enabled=keep_awake::set(&webview.window(),args["enabled"].as_bool().ok_or("Invalid keep awake mode.")?).await?;state.awake.store(enabled,std::sync::atomic::Ordering::Release);Ok(json!(enabled)) },
        "load_dashboard" => state.db.dashboard(),
        "save_dashboard" => { state.db.save_dashboard(&args["config"])?; Ok(Value::Null) },
        "resolve_tag_images" => {
            let config = state.db.dashboard()?;
            tauri::async_runtime::spawn_blocking(move || tag_images::resolve(&config)).await.map_err(|_| "Could not load local tag images.".into())
        },
        "open_web_link" => {
            if state.browser.game_mode.load(std::sync::atomic::Ordering::Acquire) { return Err("Turn off game mode to open links.".into()); }
            let target = url::Url::parse(args["url"].as_str().ok_or("No link specified.")?).map_err(|_| "Invalid link.")?;
            if !["https", "http"].contains(&target.scheme()) || target.host_str().is_none() || !target.username().is_empty() || target.password().is_some() { return Err("Invalid link.".into()); }
            webbrowser::open(target.as_str()).map_err(|_| "Could not open the browser.")?;
            Ok(Value::Null)
        },
        "load_tasks" => serde_json::to_value(state.db.tasks()?).map_err(|e| e.to_string()),
        "save_tasks" => { let tasks: Vec<Task> = serde_json::from_value(args["tasks"].clone()).map_err(|_| "Invalid tasks.")?; state.db.save_tasks(tasks)?; Ok(Value::Null) },
        "load_settings" => { let saved = state.db.settings()?; Ok(json!({"fullscreen":saved.fullscreen,"ambientArtwork":saved.ambient_artwork,"backgroundBlur":saved.background_blur,"progressEnabled":saved.progress_enabled})) },
        "save_settings" => { let mut saved = state.db.settings()?; saved.fullscreen = args["settings"]["fullscreen"].as_bool().ok_or("Invalid settings.")?; saved.ambient_artwork = args["settings"]["ambientArtwork"].as_bool().ok_or("Invalid settings.")?; saved.progress_enabled = args["settings"]["progressEnabled"].as_bool().unwrap_or(true);
            if let Some(value) = args["settings"].get("backgroundBlur") {
                saved.background_blur = value.as_u64().filter(|v| *v <= 60).ok_or("Background blur must be between 0 and 60.")? as u8;
            }
            state.db.save_settings(&saved)?;
            state.progress.set_enabled(saved.progress_enabled);
            Ok(Value::Null) },
        "toggle_fullscreen" => { let window = webview.window(); let enabled = !window.is_fullscreen().map_err(|e| e.to_string())?; window.set_fullscreen(enabled).map_err(|e| e.to_string())?; Ok(json!(enabled)) },
        "set_game_mode" => {
            let enabled = args["enabled"].as_bool().ok_or("Invalid mode.")?;
            if enabled && browser::snapshot(&app)?.active.is_some() { return Err("Return to widgets to enable game mode.".into()); }
            game_mode::set(&webview.window(), enabled).await?;
            state.browser.game_mode.store(enabled, std::sync::atomic::Ordering::Release);
            Ok(Value::Null)
        },
        "focus_editor" => { webview.window().set_focus().map_err(|e| e.to_string())?; webview.set_focus().map_err(|e| e.to_string())?; Ok(Value::Null) },
        "get_spotify_progress" => Ok(serde_json::to_value(media_progress::get(&app)).map_err(|e| e.to_string())?),
        "get_spotify_volume" => browser::spotify_volume(&app, args["source"].as_str().ok_or("No Spotify source specified.")?, None).await,
        "set_spotify_volume" => browser::spotify_volume(&app, args["source"].as_str().ok_or("No Spotify source specified.")?, Some(args["percent"].as_u64().filter(|value| *value <= 100).ok_or("Volume must be between 0% and 100%.")? as u8)).await,
        "spotify_devices" => { browser::spotify_devices(&app, args["action"].as_str().unwrap_or("open")).await?; Ok(Value::Null) },
        "close_discord_audio_settings" => { browser::close_discord_audio_settings(&app).await?; Ok(Value::Null) },
        "discord_audio_settings" => { browser::discord_audio_settings(&app).await?; Ok(Value::Null) },
        "spotify_control" => { browser::control(&app, args["action"].as_str().ok_or("No control specified.")?).await?; Ok(Value::Null) },
        "discord_control" => { browser::discord_control(&app, args["action"].as_str().ok_or("No control specified.")?).await?; Ok(Value::Null) },
        "window_action" => { let window = webview.window(); match args["action"].as_str().unwrap_or("") { "minimize" => window.minimize(), "maximize" => if window.is_maximized().map_err(|e| e.to_string())? { window.unmaximize() } else { window.maximize() }, "close" => window.close(), "drag" => window.start_dragging(), _ => return Err("Unknown window action.".into()) }.map_err(|e| e.to_string())?; Ok(Value::Null) },
        "service_state" => serde_json::to_value(browser::snapshot(&app)?).map_err(|e| e.to_string()),
        "open_service" => serde_json::to_value(browser::open(&app, service()?)?).map_err(|e| e.to_string()),
        "close_service" => { browser::close(&app)?; Ok(Value::Null) },
        "resize_service" => { browser::resize(&app, serde_json::from_value(args["bounds"].clone()).map_err(|_| "Invalid browser bounds.")?)?; Ok(Value::Null) },
        "set_service_visibility" => { browser::visibility(&app, args["visible"].as_bool().unwrap_or(false))?; Ok(Value::Null) },
        "reload_service" => { let name = service()?; browser::valid_service(name)?; browser::create(&app, name)?.reload().map_err(|e| e.to_string())?; Ok(Value::Null) },
        "clear_service_session" => { browser::clear(&app, service()?)?; Ok(Value::Null) },
        "open_external" => { let name = service()?; browser::valid_service(name)?; let target = if args["application"].as_bool().unwrap_or(false) { format!("{name}:") } else { browser::service_url(name)?.to_string() }; webbrowser::open(&target).map_err(|_| "Could not open the app or browser.")?; Ok(Value::Null) },
        _ => Err("Unknown command.".into()),
    }
}

pub fn run() {
    tauri::Builder::default().on_window_event(desktop_tray::window_event).setup(|app| {
        let directory = app.path().app_data_dir()?; std::fs::create_dir_all(&directory)?;
        let db = Database::open(&directory.join("daylight.sqlite3")).map_err(std::io::Error::other)?;
        let settings = db.settings().map_err(std::io::Error::other)?;
        #[cfg(windows)]
        app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
        app.manage(AppState { bluetooth: bluetooth::State::default(), updates: updates::Updates::default(), db, browser: browser::BrowserState::default(), progress: media_progress::ProgressState::new(settings.progress_enabled), awake: std::sync::atomic::AtomicBool::new(false) });
        desktop_tray::install(app)?;
        media_progress::start(app.handle().clone());
        if let Some(window) = app.get_webview_window("main") {
            if let Some(icon) = app.default_window_icon() { window.set_icon(icon.clone())?; }
            window.unmaximize()?;
            if let Some(monitor) = window.available_monitors()?.into_iter().find(|monitor| { let size = monitor.size(); size.width == 1024 && size.height == 600 }) { window.set_position(*monitor.position())?; }
            window.maximize()?;
            if settings.fullscreen { window.set_fullscreen(true)?; }
        }
        // Compatibility with 0.3: independent Windows SMTC reader, no timeline APIs.
        let handle = app.handle().clone();
        tauri::async_runtime::spawn(async move { loop {
            browser::read_media(&handle, true, true);
            tokio::time::sleep(Duration::from_millis(250)).await;
        } });
        let handle = app.handle().clone();
        tauri::async_runtime::spawn(async move { loop {
            if let Ok(media) = tokio::task::spawn_blocking(system_media::read).await {
                browser::set_media_status(&handle, if media.is_some() { "Windows media: track detected." } else { "Windows media: no track available." }.into());
                browser::set_system_media(&handle, media);
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        } });
        Ok(())
    }).invoke_handler(tauri::generate_handler![dashboard_command]).run(tauri::generate_context!()).expect("Could not start Daylight");
}
