// Execution requirements belong to the calling thread. Always set and clear
// them on the window's owning thread; Windows releases them when it exits.
#[cfg(windows)]
pub async fn set(window: &tauri::Window, enabled: bool) -> Result<bool, String> {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    let (sender, receiver) = tokio::sync::oneshot::channel();
    window.run_on_main_thread(move || {
        let flags = if enabled { ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS };
        let result = unsafe { SetThreadExecutionState(flags) };
        let _ = sender.send(result.0 != 0);
    }).map_err(|_| "Could not update keep awake mode.")?;
    if receiver.await.map_err(|_| "Could not update keep awake mode.")? { Ok(enabled) }
    else { Err("Windows did not accept the keep awake request.".into()) }
}
#[cfg(not(windows))]
pub async fn set(_: &tauri::Window, _: bool) -> Result<bool, String> {
    Err("Keep awake requires Windows.".into())
}
