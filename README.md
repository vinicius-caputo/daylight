<p align="center">
  <img src="public/daylight.png" width="96" alt="Daylight logo">
</p>

<h1 align="center">Daylight</h1>
<p align="center"><strong>Your day, music and voice chat — on a second screen.</strong></p>
<p align="center">A Windows touchscreen dashboard built with Rust, Tauri and React. Designed around a compact 1024 × 600 monitor connected to your main PC.</p>
<p align="center">
  <a href="https://github.com/vinicius-caputo/daylight/releases">Download</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="docs/widgets.md">Widget guide</a> ·
  <a href="https://github.com/vinicius-caputo/daylight/issues">Report an issue</a>
</p>

## A dashboard that fits your desk

Keep today's tasks, upcoming meetings, Spotify controls and your Discord voice channel within reach. Tap a widget's icon or name to expand it, then return to the dashboard when you're done. The dark glass interface can use the current album artwork as its background.

Daylight runs on the same Windows PC as your games and apps. The small monitor is a second display; it does not need a separate computer.

## Screenshots

<!-- prettier-ignore-start -->

<!-- screenshots:start -->
![Daylight dashboard: calendar, tasks, Spotify and Discord](docs/screenshots/dashboard.png)

| Weekly calendar | Layout selection |
| --- | --- |
| ![Calendar week view with activities and free time](docs/screenshots/calendar-week.png) | ![Layout picker with previews and fixed action](docs/screenshots/layouts.png) |

![Opaque keep-awake notification near the bottom of the display](docs/screenshots/keep-awake.png)

Screenshots show the real interface at **1024 × 600**, populated with fictional demo data. Spotify/Discord data is simulated; these images do not show live accounts.
<!-- screenshots:end -->

<!-- prettier-ignore-end -->

## Features

| Widget       | What you can do                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tasks**    | Organize Today and Tomorrow, add/edit/complete tasks and see your daily progress. Compact layouts keep the essential controls visible.                                                |
| **Spotify**  | See the track, artist, cover and progress; play/pause, skip tracks, adjust Spotify volume and open device selection. Expand to the official Spotify Web interface.                    |
| **Discord**  | See the connected voice channel, participants, avatars and speaking/mute/deafen states. Toggle your microphone/audio, open audio settings and detect unread DMs from the web session. |
| **Calendar** | Browse Day, Week and Month views, see available time, create recurring activities, and edit or delete events. Import `.ics` files or Google Calendar `.zip` exports.                  |

### Make the layout yours

- **24 layouts** with one to six spaces: Classic, grids, horizontal/vertical panels and several Focus arrangements.
- Choose **Edit layout** to select a layout. Press and hold a widget's icon/name to choose which widget occupies that space.
- Swap or hide widgets without losing their saved data. Each layout remembers its assignments.
- Headers adapt to the space available: action buttons and the app icon stay usable when the title needs to disappear.
- Expanded widgets use the screen for tasks, calendars or the official Spotify/Discord web interface.

### Calendar and task details

Calendar widgets show the selected day's appointments in small spaces and multiple days when there is room. Use the day arrows next to the title to browse. In the expanded calendar, tap an empty time interval to start an activity with that date/time filled in.

Create daily, weekly or monthly recurrence. Mark events as **Work** or **Personal**: month cells use blue for work, orange for personal and a blend when both occur. Import offers **Add**, **Replace** and **Compare** to handle matching titles and schedules. Recurring edits/deletions affect the local series.

Turn task tags such as `[design]` into icons with a JSON alias list in **Settings → Task tag icons · JSON**. Aliases ignore letter case and support HTTPS or local image paths. Rectangular images retain their shape. See the [JSON format and examples](docs/widgets.md).

### Controls for a second monitor

- **Coffee / Keep awake:** prevents automatic sleep and idle display-off while enabled. Turning it off restores normal Windows power saving. It does not override manual sleep or closing a laptop lid.
- **Game mode:** lets you use widget controls without activating Daylight's window. Turn it off to type or open sites. Exclusive fullscreen games may still minimize when focus changes.
- **Full screen:** toggle the dashboard's fullscreen mode. Date and time remain visible in the top bar.
- Mode changes show a solid notification near the bottom of the display for **three seconds**, with an optional dismiss button.
- Closing the main window exits Daylight and its webviews.

## Install on Windows

The distributed build targets **Windows x64** and requires the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/). You do not need Node.js or Rust to run the executable.

1. Open [Releases](https://github.com/vinicius-caputo/daylight/releases) and choose a version.
2. From version 0.17.0, download and run **`Daylight-<version>-x64-setup.exe`** to install Daylight and enable in-app updates. The separate `Daylight-<version>-x64.exe` is a portable copy; it offers the installer download when a newer version is detected.
3. If WebView2 Runtime is missing, install Microsoft's **Evergreen Runtime** from the link above.
4. The setup offers **Start Daylight with Windows**, unchecked for a new installation. Enable it to open the dashboard when you sign in. Automatic updates preserve this choice; uninstalling removes it.
5. Move the window to the small monitor, maximize it and choose your layout.

A matching `.sha256` file is included with each automated portable release. To calculate the downloaded file's checksum in PowerShell:

```powershell
Get-FileHash .\Daylight-0.17.0-x64-setup.exe -Algorithm SHA256
```

Compare it with the `.sha256` file from the **same release**. Windows and WSL builds of the same version can have different hashes.

## Updates

Starting with 0.17.0, Daylight checks for newer signed releases once when it opens. A popup offers **Later** or **Update now**, with download progress and installation/relaunch for installed copies. It waits until you finish editing or leave game mode. An offline check does not interrupt startup.

Install the first updater-enabled release manually using the setup executable. Portable copies offer **Download installer** instead of replacing a running loose executable. Existing local tasks, calendars and settings use the same data directory. The current version is shown at the bottom of **Settings**.

Use **Settings → Album artwork background → Background blur** to choose a sharp or soft album-artwork background (0–60px). The artwork switch remains visible on the card; only the blur controls collapse. Changes preview immediately and are saved automatically.

The **Bluetooth** toolbar button opens a glass panel with power, discovery and pairing. Paired compatible Classic Bluetooth audio devices have a connection switch. The switch waits for Windows audio endpoint confirmation, keeps its previous state on failure, and does not remove pairing. Stereo and hands-free endpoints are requested together. Drivers must support the Bluetooth audio KS reconnect/disconnect properties; non-audio devices and LE Audio-only drivers may not expose these controls. All controls stay inside Daylight. Windows may still show its pairing consent/PIN dialog. Discovery stops after 30 seconds or when closing the panel; controls are disabled in game mode.


Maintainers: see [signed update setup and release instructions](docs/updates.md) for the signing key, GitHub Secret and generated manifest.

## Getting started

1. **Tasks:** tap **+** next to Today to add a task. Use a task's controls to complete or edit it.
2. **Spotify:** play a track in Spotify on Windows. Daylight reads its Windows media session for metadata and playback controls. Tap the widget title to open Spotify Web inside Daylight if you want the full interface.
3. **Discord:** open the widget and sign in to Discord Web inside Daylight. Join a voice channel there to populate the dashboard. This is a separate session from the installed Discord app.
4. **Calendar:** open Calendar to create activities or import an `.ics`/`.zip` file. Choose Work/Personal and the import mode when prompted.
5. **Personalize:** select a layout, hold a widget title to swap its contents, and use Settings to adjust artwork, progress and task icons.

## Your data and integration limits

Tasks, layouts, tag configuration and calendar data are stored locally in SQLite:

```text
%APPDATA%\com.daylight.minimonitor\daylight.sqlite3
```

Close Daylight before copying that file for a backup. Web logins use persistent WebView2 profiles. The browser preview uses localStorage instead of the Windows database.

- Calendar imports are **local copies**. Editing them does not update Google/Outlook, and live Teams calendar synchronization is not implemented yet.
- Spotify Web playback depends on the service's compatibility with WebView2 and protected media. The installed Spotify app's Windows media session is the alternative for the widget.
- Discord information comes from the web interface rendered inside Daylight. Site changes, hidden/virtualized users or missing status labels can affect what the widget can detect. DMs in a separate desktop session are not monitored.
- Earlier builds received Microsoft Defender alerts that remain unresolved. Build success and checksums do not establish that those alerts were false positives. Details are kept in the [investigation record](docs/defender-bearfoos-investigation.md).

## Build and run from source

The app uses **Tauri 2 + Rust** for the Windows host and **React + TypeScript + Vite** for the interface. It uses the system WebView2 runtime rather than bundling Electron.

For Windows development, install Node.js **22.12+**, stable Rust with the **MSVC** toolchain, Visual Studio Build Tools with **Desktop development with C++**, and WebView2. Follow the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the native setup.

```powershell
git clone https://github.com/vinicius-caputo/daylight.git
cd daylight
npm ci
npm run desktop
```

For a browser-only UI preview:

```sh
npm run dev
```

Windows integrations require the desktop app. To create a Windows build:

```powershell
npm run desktop:build
```

The standalone executable is written to `src-tauri/target/release/mini-monitor.exe`; NSIS installers are placed under `src-tauri/target/release/bundle/nsis/`.

For cross-compiling from Linux/WSL, use the repository helpers:

```sh
bash scripts/setup-windows-build.sh
npm run build:windows
```

The helper saves the portable executable under `artifacts/windows/` before attempting the installer. See the scripts for toolchain prerequisites.

## Contribute a widget

Widgets live in `src/widgets/<id>/` and are discovered at build time. A widget has a typed definition, a compact/expanded React view and access to scoped storage. Add a folder and open a pull request; users can then assign the widget through the layout editor after that contribution is built into the app.

This is a repository contribution model, not runtime installation of arbitrary plugin binaries. The [widget guide](docs/widgets.md) covers the contract, JSON settings, calendar formats and responsive header rules. Read [AGENTS.md](AGENTS.md) before changing widget UI.

```text
src/widgets/           Widget views, registry, host contract and layout editor
src/calendar*.ts       Calendar import, recurrence, editing and view helpers
src/dashboard.ts       Layout presets, saved dashboard and task tag aliases
src-tauri/src/         Windows integrations, SQLite and webview management
scripts/               Build helpers and screenshot generation
tests/                 Task, calendar, media and UI checks
```

## Tests and screenshots

```sh
npm run build
npm test
npm run test:widgets
npm run test:release
npm run test:dom
npm run test:adapters
npm run test:progress
npm run test:volume
npm run test:notifications
```

Native tests: `cargo test --manifest-path src-tauri/Cargo.toml --lib`. The isolated storage/tag-image checks can also run through `npm run test:storage` where Bash and Rust are available.

For browser tests and the README gallery, use an environment that permits Chromium:

```sh
npx playwright install chromium
npm run test:ui
npm run docs:screenshots
```

Screenshots use fictional demo data and make no connections to Spotify or Discord. UI/media tests use a simulated desktop bridge; they do not replace testing real accounts, Windows audio or power behavior.

## Releases

The [Windows workflow](.github/workflows/windows.yml) tests and builds pushes to `main`. A successful run publishes a version tag, portable executable, setup installer, signed updater artifact, latest.json and SHA-256 files using the version in the manifests and notes in `docs/releases/`. Existing published releases are preserved. Screenshot generation also uploads a gallery artifact and updates this README on the default branch.

Third-party vendored code retains its licenses in `vendor/`. Spotify and Discord names/icons belong to their respective owners. Daylight is an independent project.
