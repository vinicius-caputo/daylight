//! Optional timeline reader. No calls, locks or events are shared with system_media::read.
use serde::{Deserialize, Serialize};
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use tauri::Manager;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub title: String, pub artist: String, pub source: String,
    pub position_ms: f64, pub duration_ms: f64, pub captured_at_ms: f64,
    pub playing: bool, pub rate: f64,
}
pub struct ProgressState {
    pub enabled: AtomicBool,
    pub system: Mutex<Option<Timeline>>,
    pub web: Mutex<Option<Timeline>>,
    pub web_poll: crate::poll_gate::PollGate,
}
impl ProgressState {
    pub fn new(enabled: bool) -> Self {
        Self { enabled: AtomicBool::new(enabled), system: Mutex::new(None), web: Mutex::new(None), web_poll: Default::default() }
    }
    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Release);
        if !enabled {
            if let Ok(mut value) = self.system.lock() { *value = None; }
            if let Ok(mut value) = self.web.lock() { *value = None; }
            self.web_poll.reset();
        }
    }
}
fn timestamp() -> f64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as f64 }

pub fn start(app: tauri::AppHandle) {
    // A dedicated OS thread: a slow/failing timeline API cannot occupy the metadata reader.
    std::thread::Builder::new().name("spotify-progress".into()).spawn(move || loop {
        let state = app.state::<crate::AppState>();
        if state.progress.enabled.load(Ordering::Acquire) {
            let media = crate::browser::snapshot(&app).ok().and_then(|state| state.spotify.media).filter(|media| media.source == "system");
            let value = media.and_then(|media| read_system(&media));
            if state.progress.enabled.load(Ordering::Acquire) {
                if let Ok(mut saved) = state.progress.system.lock() { *saved = value; }
            }
        }
        std::thread::sleep(std::time::Duration::from_secs(2));
    }).ok();
}

pub fn get(app: &tauri::AppHandle) -> Option<Timeline> {
    let state = app.state::<crate::AppState>();
    if !state.progress.enabled.load(Ordering::Acquire) { return None; }
    let media = crate::browser::snapshot(app).ok()?.spotify.media?;
    if media.source == "web" {
        if let Some(view) = app.get_webview("service-spotify") {
            if let Some(generation) = state.progress.web_poll.begin() {
                let handle = app.clone();
                if view.eval_with_callback(include_str!("web/spotify_progress.js"), move |value| {
                    let state = handle.state::<crate::AppState>();
                    if !state.progress.web_poll.finish(generation) || !state.progress.enabled.load(Ordering::Acquire) { return; }
                    let result = serde_json::from_str::<Option<Timeline>>(&value).ok().flatten();
                    if let Ok(mut saved) = state.progress.web.lock() { *saved = result; };
                }).is_err() { state.progress.web_poll.finish(generation); }
            }
        }
    }
    let value = if media.source == "system" { &state.progress.system } else { &state.progress.web };
    let result = value.lock().ok()?.clone();
    result.filter(|value| value.title == media.title && value.artist == media.artist && value.source == media.source
        && value.duration_ms.is_finite() && value.duration_ms > 0.0 && value.duration_ms <= 86_400_000.0
        && value.position_ms.is_finite() && value.position_ms >= 0.0 && value.position_ms <= value.duration_ms
        && value.captured_at_ms.is_finite() && (0.0..10_000.0).contains(&(timestamp() - value.captured_at_ms)))
}

#[cfg(windows)]
fn read_system(expected: &crate::browser::Media) -> Option<Timeline> {
    use windows::{Media::Control::{GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status}, Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED}};
    use std::cell::Cell;
    thread_local! { static INITIALIZED: Cell<bool> = const { Cell::new(false) }; }
    INITIALIZED.with(|initialized| -> Option<()> {
        if !initialized.get() { unsafe { RoInitialize(RO_INIT_MULTITHREADED).ok()?; } initialized.set(true); } Some(())
    })?;
    let manager = Manager::RequestAsync().ok()?.join().ok()?;
    let sessions = manager.GetSessions().ok()?;
    for index in 0..sessions.Size().ok()? {
        let session = sessions.GetAt(index).ok()?;
        if !session.SourceAppUserModelId().ok()?.to_string().to_lowercase().contains("spotify") { continue; }
        let properties = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        if properties.Title().ok()?.to_string() != expected.title || properties.Artist().ok()?.to_string() != expected.artist { continue; }
        let playback = session.GetPlaybackInfo().ok()?;
        let playing = playback.PlaybackStatus().ok()? == Status::Playing;
        if playing != expected.playing { continue; }
        let timeline = session.GetTimelineProperties().ok()?;
        let start = timeline.StartTime().ok()?.Duration as f64 / 10_000.0;
        let duration = timeline.EndTime().ok()?.Duration as f64 / 10_000.0 - start;
        if !(0.0..=86_400_000.0).contains(&duration) || duration == 0.0 { continue; }
        let raw_position = timeline.Position().ok()?.Duration as f64 / 10_000.0 - start;
        let updated = timeline.LastUpdatedTime().ok()?.UniversalTime as f64 / 10_000.0 - 11_644_473_600_000.0;
        let now = timestamp();
        if updated <= 0.0 || updated > now + 1000.0 { continue; }
        let rate = playback.PlaybackRate().ok().and_then(|rate| rate.Value().ok()).filter(|rate| rate.is_finite() && *rate > 0.0 && *rate <= 4.0).unwrap_or(1.0);
        let position = raw_position + if playing { (now - updated).max(0.0) * rate } else { 0.0 };
        // Recheck identity after the timeline call to reject an intervening track change.
        let current = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        if current.Title().ok()?.to_string() != expected.title || current.Artist().ok()?.to_string() != expected.artist { return None; }
        return Some(Timeline { title: expected.title.clone(), artist: expected.artist.clone(), source: "system".into(), position_ms: position.clamp(0.0, duration), duration_ms: duration, captured_at_ms: now, playing, rate });
    }
    None
}
#[cfg(not(windows))]
fn read_system(_: &crate::browser::Media) -> Option<Timeline> { None }
