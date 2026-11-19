#[cfg(windows)]
mod platform {
    use windows::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass}, WindowsAndMessaging::{MA_NOACTIVATE, PA_NOACTIVATE, WM_MOUSEACTIVATE, WM_POINTERACTIVATE, WM_NCDESTROY}},
    };
    const SUBCLASS: usize = 0x444c;

    unsafe extern "system" fn no_activate(hwnd: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _: usize, _: usize) -> LRESULT {
        match message {
            WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as isize),
            WM_POINTERACTIVATE => return LRESULT(PA_NOACTIVATE as isize),
            WM_NCDESTROY => { let _ = unsafe { RemoveWindowSubclass(hwnd, Some(no_activate), SUBCLASS) }; },
            _ => {}
        }
        unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
    }

    pub async fn set(window: &tauri::Window, enabled: bool) -> Result<(), String> {
        let handle = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
        window.set_focusable(!enabled).map_err(|e| e.to_string())?;
        let (sender, receiver) = tokio::sync::oneshot::channel();
        let queued = window.run_on_main_thread(move || {
            // Subclassing must run on the thread that owns the HWND. No game process is touched.
            let hwnd = HWND(handle as *mut _);
            let success = unsafe {
                if enabled { SetWindowSubclass(hwnd, Some(no_activate), SUBCLASS, 0) }
                else { RemoveWindowSubclass(hwnd, Some(no_activate), SUBCLASS) }
            }.as_bool();
            let _ = sender.send(success);
        });
        let result = match queued {
            Ok(()) => receiver.await.unwrap_or(false),
            Err(_) => false,
        };
        if result { Ok(()) } else {
            let _ = window.set_focusable(true);
            Err("Could not change game mode.".into())
        }
    }
}
#[cfg(windows)] pub use platform::set;
#[cfg(not(windows))] pub async fn set(_: &tauri::Window, _: bool) -> Result<(), String> { Err("Game mode requires Windows.".into()) }
