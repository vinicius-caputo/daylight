# Signed updates

Daylight 0.17.0 introduces a startup update check and an installed-app updater. Version 0.16.4 and earlier cannot discover updates; install the first updater-enabled release manually.

## User flow

The desktop app makes one asynchronous check per launch against:

```text
https://github.com/vinicius-caputo/daylight/releases/latest/download/latest.json
```

The official Tauri updater compares semantic versions. No connection, no manifest or no newer version means the dashboard opens normally. The popup waits until the dashboard is ready and no editor, settings dialog, game mode or remote webview is active.

The popup shows the current/new version and release notes as plain text. **Later** dismisses it for this launch. **Update now** finishes the task, settings and dashboard save queues, downloads the signed package, shows download progress, and hands installation/relaunch to Tauri's Windows NSIS updater. Closing the modal is disabled during this operation. Installation errors leave the current app/data available with a retry option.

Portable copies show **Download installer** and open the matching release instead. Automatic installation is conservatively enabled only when `uninstall.exe` is present next to the current executable, as created by the NSIS installation. The backend checks this independently of the UI. Use the setup executable to migrate from a portable copy. The app identifier and SQLite location stay unchanged.

## Architecture

- `src/UpdateNotice.tsx`: startup request deduplication (including React StrictMode), modal state, progress and portable fallback.
- `src/App.tsx`: defers the modal around other interactions, flushes saves before installation, shows the package version at the end of Settings.
- `src-tauri/src/updates.rs`: pending update handle, download status and serialized installation. Uses the official `tauri-plugin-updater` 2.13.0, compatible with the pinned Tauri 2.12 host. Check requests have a ten-second outer deadline; download requests have a 120-second timeout.
- `dashboard_command`: update operations use the existing local-main-webview origin guard. Remote Spotify/Discord webviews receive no updater permissions. The signing key/endpoints are defined by native configuration, not supplied by a webview command.
- `scripts/prepare-release.mjs`: collects the installer, portable executable, signatures and SHA-256 files; builds a platform-specific `latest.json`. Missing/empty signatures and inconsistent app versions fail packaging.

The Tauri plugin verifies the signature before installation; there is no custom executable replacement script or disabled signature verification. Update signatures are separate from Windows Authenticode signing. See the [official updater documentation](https://v2.tauri.app/plugin/updater/).

## One-time maintainer setup

The application contains only the public key in `src-tauri/tauri.conf.json`. The corresponding private key is stored locally at `.updater-keys/daylight.key`; `.gitignore` excludes that entire directory.

**Back up the private key securely before deleting or moving this working copy. Keep the same key for subsequent releases. Never commit it or paste it into an issue/chat. Losing it prevents this installation base from accepting newly signed updates.**

From a WSL/Linux terminal that can access GitHub and crates.io, with the repository administrator's `gh` login:

```sh
bash scripts/setup-updater.sh
```

This verifies the public key matches, uploads the private key to the repository secret `DAYLIGHT_UPDATER_PRIVATE_KEY` through stdin, and updates Cargo.lock for the new dependency while preserving existing locked packages where possible, and fetches the Windows dependencies for offline validation. Commit the resolved lockfile with the application change. The private key is never passed as a command argument or printed by this script.

To complete this first release from the same network-enabled WSL terminal (with cargo-xwin installed), the combined helper runs setup, frontend tests and the Windows compilation check, commits only the updater changes, then pushes the version tag:

```sh
bash scripts/publish-updater.sh
```

It leaves unrelated local changes, such as deleted legacy images, out of the commit. It does not force-push or move an existing version tag.

The setup is required once for this repository. Further releases reuse the secret/key. A fork must generate its own key pair and configure its own repository/endpoints before distributing updates.

## Release pipeline

On a trusted main-branch push, the Windows job runs frontend/native tests, verifies the signing secret exists and builds with `TAURI_SIGNING_PRIVATE_KEY`. It then collects:

```text
Daylight-<version>-x64.exe
Daylight-<version>-x64.exe.sha256
Daylight-<version>-x64-setup.exe
Daylight-<version>-x64-setup.exe.sha256
Daylight-<version>-x64-setup.exe.sig
latest.json
```

If the bundler outputs a signed `.nsis.zip` updater bundle, that archive and its own signature are used by the manifest instead. The setup executable is still included for the first installation.

All assets are uploaded into a draft GitHub release, then the release is published. The app's `releases/latest/download/latest.json` URL therefore points at a published set of assets. Pull-request builds use `--no-bundle` and do not receive signing credentials. Existing published releases are preserved.

To publish another version, update all application manifests and lockfiles, add `docs/releases/v<version>.md`, and push. Do not publish an unsigned portable-only release as the latest release: it would not supply the manifest needed by updater-enabled installations.

## Verification

```sh
npm run build
npm run test:dom
npm run test:release
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
```

DOM tests simulate available/current/offline states, save-before-install, progress, dismissal protection, installation failure and portable fallback. Packaging tests validate manifest/asset relationships and reject unsigned or inconsistent builds. Real NSIS installation/relaunch and acceptance of a later signed release still need validation on Windows; frontend tests are not a signature-verification or installation test.

## Installer startup preference

The 0.17.2 installer adds an optional Start with Windows checkbox. Updates preserve the existing choice and skip the interactive page. See [Windows installer details](windows-installer.md) for implementation and verification.
