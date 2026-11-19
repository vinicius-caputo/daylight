# Daylight 0.10.0

## Widget controls

- Spotify controls are arranged as **devices | previous / play-pause / next | volume**. Equal-width side slots keep the three transport buttons centered in the widget while volume stays on the right.
- The Connect icon opens Spotify Web inside Daylight and clicks the official player's device picker. The user chooses the playback device there. Signing in to the web player may be required even when the track comes from Spotify for Windows. Opening/closing the picker does not issue playback commands or change devices automatically. Returning to widgets closes the picker when its expanded state can be identified.
- Discord controls are **settings gear | microphone | headphones | expand arrow**. The gear retains the existing official Voice & Video navigation.
- A missing Spotify cover uses an outlined music note in the widget. The existing Daylight ambient-background fallback remains available when album artwork is missing.
- Missing or stale track time displays **0:00 / 0:00** and an empty progress bar. No “Track time unavailable” message is shown. The native timeline reader and validation remain unchanged; the zeros are a presentation fallback, not an invented playback timeline.

## Volume

The existing working 0–100% Spotify volume backend is unchanged. The popover is now a narrow glass panel with a percentage and vertical slider. It has no heading, source description or Apply button. Changes are applied after a brief debounce, or immediately on pointer release/keyboard adjustment. Writes are serialized, and the latest queued adjustment can finish when the panel closes.

The “Spotify did not apply that volume” warning and immediate post-write reread were removed. This prevents a briefly stale snapshot from replacing a successful adjustment. Opening the panel again reads the current real volume. Actual API/connection errors still appear. Escape, clicking outside, or pressing the volume icon closes the panel. Normal volume editing remains disabled in Game mode.

## Windows icon and tray

The native ICO and PNG assets were generated from `public/daylight.png` with the Tauri icon CLI. The executable resource, window icon and tray icon use Daylight.

Closing the **main window** hides it to the notification area rather than destroying its webviews. Playback/Discord voice can continue. Login/account popup windows still close normally. Left-clicking the tray icon or choosing **Open Daylight** restores the window; right-click opens the tray menu and **Quit Daylight** exits the process. The menu has no autostart, system service or startup-registry behavior.

This follows Tauri's [documented tray API](https://v2.tauri.app/learn/system-tray/). Close interception is limited to the main window with a registered tray. No audio gain, Bluetooth, private account API or microphone-capture hook was added.

## Validation

- TypeScript/Vite build, task tests, timeline checks, 23 existing web adapters and nine volume/device adapter fixtures.
- DOM checks cover control order, zero-time fallback, outline music-note fallback, vertical automatic volume without the stale-read warning, Connect navigation/close, existing Discord controls and task flows.
- Windows MSVC cross-check and release compilation include the native tray integration and updated icon assets.
- Native Spotify metadata/artwork, volume and timeline implementations, the Spotify web volume adapter and Discord mute reader are unchanged from 0.9.0.

Windows Explorer/taskbar/tray behavior and visual slider geometry must still be checked in a real Windows session. Native Windows execution and Defender scanning are unavailable in this environment. The earlier antivirus reports remain unresolved; successful builds/tests do not establish antivirus clearance.

Manual Windows checks: open the app; click X and confirm its tray icon remains while playback/voice continues; restore by clicking the icon; verify the icon in the window/taskbar; quit with the tray menu and confirm the process exits. Test device selection in the official signed-in Spotify/Discord pages and drag the vertical volume slider on the touch monitor.

Artifact: `artifacts/windows/Daylight-0.10.0-x64.exe` (standalone Windows x64). SHA-256: `5e6bcddc81e421e47db3fb6285801fdf04de3926b82f18ff781365b02fd43da5`. Embedded frontend: `index-FH1Y9IpN.js`. All 6 native RT_ICON payloads match the generated Daylight ICO; the native notification-icon API is imported. The Connect adapter is embedded and the removed gain marker is absent. This static inspection is not a runtime tray test or Defender scan.
