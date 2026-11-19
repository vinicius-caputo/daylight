# Daylight 0.11.0

**Antivirus report unresolved:** the user reported `Behavior:Win32/DefenseEvasion.A!ml` for this release. Do not treat this build as cleared or restore a blocked copy to test it. See [the investigation](defender-bearfoos-investigation.md) for evidence and pending diagnostics.

## Discord settings opens once

The settings shortcut previously evaluated the navigation script every 250 ms and could click the account gear or Voice & Video tab repeatedly during a slow transition. A navigation request now records each completed click in both Rust and the page script. Each stage clicks at most once per user request, including after a page-script state reset. Later polls only observe readiness. Returning to widgets marks that request closed so a late poll cannot reopen it. A fresh user click creates a fresh request ID.

## Private-message indicator

The Discord widget displays a small red dot on its icon when the public Discord Web navigation exposes unread direct messages. The scan handles DM-list unread markers, DM shortcuts/number badges and explicit English/Portuguese unread labels. It excludes server-channel mentions, general window-title counts, friend-request counts and message-body links. A read state clears the indicator. Scans are cached for one second and run alongside the existing Discord snapshot, with no additional background worker.

Only an unread boolean is returned to the local dashboard. The reader does not inspect message-body elements, extract tokens, access private stores, connect to Discord's gateway or persist message content. The existing voice/microphone reader is unchanged.

The user must be signed in to Discord Web inside Daylight. An unrelated account in the installed Discord application is not monitored. Detection depends on the unread markers rendered by Discord and may need updates when the site changes. Muted/virtualized conversations or a hidden navigation area can limit detection. If the navigation is temporarily unavailable, the last known indicator is kept; the indicator is reset when the service is cleared or a visible login form is detected. It is not an independent push-notification integration or an exact unread-message count.

## Links in the system browser

Discord external HTTP/HTTPS navigations and new-window requests are cancelled in the embedded view and handed to the system's default browser. Both same-window links and `target="_blank"` are handled. Discord app/channel navigation and existing Google/Apple/Microsoft login flows remain embedded; popups retain the same allowed authentication profiles. External attachment/CDN URLs go to the system browser. Non-web protocols and URLs containing credentials are blocked. Spotify's existing navigation policy is unchanged.

The route decision is isolated in `navigation.rs`. It does not give remote webviews IPC permissions or expose an unrestricted URL-opening command. Browser launch happens on a blocking worker, outside the navigation callback's UI thread. See Tauri's [navigation and new-window callbacks](https://docs.rs/tauri/2.12.6/tauri/webview/struct.WebviewBuilder.html).

## Validation

- TypeScript/Vite production build; Windows MSVC cross-check and release build.
- Four task tests, timeline/interpolation checks, 23 existing web adapter fixtures and 11 volume/device fixtures.
- Eight DM-notification fixtures cover unread/read changes, server-vs-DM scoping, decorative counters, PT/EN labels, hidden UI/login, duplicate renderings, one-second caching and composition with the existing microphone snapshot.
- The settings regression simulates six polls before each stage appears, then verifies only one gear and one tab click; another test verifies host-maintained click flags after page-script state reset.
- Four Rust navigation-policy tests run on the host via an isolated Cargo harness using the production module. These cover embedded routes/authentication, external web URLs, credential/protocol blocking and unchanged Spotify policy. They are also included in the app's normal Rust tests on Windows.
- DOM checks verify the red indicator appears and clears with service snapshots while Spotify data and existing controls remain intact.

Native browser launch, the real logged-in Discord UI and visual placement require validation in Windows. No Windows runtime or Defender scan was available here. Prior antivirus reports remain unresolved. Spotify metadata, volume and progress implementations, the Discord microphone reader and tray behavior are unchanged.

Artifact: `artifacts/windows/Daylight-0.11.0-x64.exe` (standalone PE32+ GUI x64). SHA-256: `88931f00d3885ed6f5302fe9b5660c7931c9964694f3deb2ba5c7e34ec7aa2f1`. Embedded UI: `index-BJbtp7sC.js`. Notification and per-request settings adapter markers are present; the removed gain marker is absent. These static checks are not a Defender scan.
