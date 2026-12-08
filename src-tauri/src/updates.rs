use serde::Serialize;
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress { pub phase: String, pub downloaded: u64, pub total: Option<u64> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Available { version: String, current_version: String, notes: String, can_install: bool, release_url: String }
#[derive(Default)]
pub struct Updates {
    #[cfg(windows)]
    pending: tokio::sync::Mutex<Option<tauri_plugin_updater::Update>>,
    progress: Mutex<Progress>,
    installing: AtomicBool,
}
impl Updates {
    pub fn progress(&self) -> Progress { self.progress.lock().unwrap_or_else(|e| e.into_inner()).clone() }
    #[cfg(windows)]
    fn set_progress(&self, progress: Progress) { *self.progress.lock().unwrap_or_else(|e| e.into_inner()) = progress; }
    pub fn installing(&self) -> bool { self.installing.load(Ordering::Acquire) }
}
#[cfg(windows)]
fn installed() -> bool {
    // Be conservative: portable builds may check for updates, but use the
    // installer download instead of trying to overwrite a running loose exe.
    std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.join("uninstall.exe"))).is_some_and(|p| p.is_file())
}
#[cfg(windows)]
pub async fn check(app: &tauri::AppHandle, state: &Updates) -> Result<Option<Available>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let mut pending = state.pending.lock().await;
    if state.installing() { return Err("An update is already being installed.".into()); }
    let updater = app.updater_builder().target("windows-x86_64")
        .timeout(std::time::Duration::from_secs(120)).restart_after_install(true)
        .build().map_err(|e| e.to_string())?;
    let update = tokio::time::timeout(std::time::Duration::from_secs(10), updater.check()).await
        .map_err(|_| "Update check timed out.".to_owned())?.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| Available {
        version: u.version.clone(), current_version: u.current_version.clone(),
        notes: u.body.clone().unwrap_or_default(), can_install: installed(),
        release_url: format!("https://github.com/vinicius-caputo/daylight/releases/tag/v{}", u.version),
    });
    *pending = update;
    Ok(info)
}
#[cfg(windows)]
pub async fn install(state: &Updates, version: &str) -> Result<(), String> {
    if !installed() { return Err("Install Daylight using the setup file to enable automatic updates.".into()); }
    if state.installing.swap(true, Ordering::AcqRel) { return Err("An update is already being installed.".into()); }
    let result = async {
        let update = state.pending.lock().await.as_ref().cloned().ok_or("Check for updates first.")?;
        if update.version != version { return Err("The available update changed. Please check again.".to_owned()); }
        state.set_progress(Progress { phase: "downloading".into(), ..Default::default() });
        let mut downloaded = 0u64;
        update.download_and_install(|chunk, total| {
            downloaded = downloaded.saturating_add(chunk as u64);
            state.set_progress(Progress { phase: "downloading".into(), downloaded, total });
        }, || {
            let mut p = state.progress(); p.phase = "installing".into(); state.set_progress(p);
        }).await.map_err(|e| format!("Could not install the update: {e}"))?;
        // On Windows the signed NSIS updater exits this process and relaunches
        // after installation. Never launch a second copy of the old executable.
        Ok(())
    }.await;
    state.installing.store(false, Ordering::Release);
    if result.is_err() { let mut p = state.progress(); p.phase = "failed".into(); state.set_progress(p); }
    result
}
#[cfg(not(windows))]
pub async fn check(_: &tauri::AppHandle, _: &Updates) -> Result<Option<Available>, String> { Ok(None) }
#[cfg(not(windows))]
pub async fn install(_: &Updates, _: &str) -> Result<(), String> { Err("Updates require Windows.".into()) }
