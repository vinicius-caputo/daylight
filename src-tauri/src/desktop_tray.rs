use tauri::{Manager, menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
const TRAY_ID: &str = "daylight-tray";
fn restore(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
pub fn install(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "daylight-open", "Open Daylight", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "daylight-quit", "Quit Daylight", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID).tooltip("Daylight").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() { builder = builder.icon(icon.clone()); }
    builder.on_menu_event(|app, event| match event.id.as_ref() {
        "daylight-open" => restore(app),
        "daylight-quit" => app.exit(0),
        _ => {}
    }).on_tray_icon_event(|tray, event| {
        if matches!(event, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }
            | TrayIconEvent::DoubleClick { button: MouseButton::Left, .. }) { restore(tray.app_handle()); }
    }).build(app)?;
    Ok(())
}
pub fn window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    // Closing account/login windows must still close them normally.
    if window.label() != "main" || window.app_handle().tray_by_id(TRAY_ID).is_none() { return; }
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        // Keep the main webviews alive for playback and voice; a hide failure leaves the window visible.
        api.prevent_close();
        let _ = window.hide();
    }
}
