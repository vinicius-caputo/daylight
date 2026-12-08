# Windows installer startup option

Since 0.17.2 the NSIS setup includes a **Start with Windows** page after the installation directory. **Start Daylight with Windows** is unchecked on a new installation. If Daylight already has a startup entry, reinstalling interactively preselects it and lets the user turn it off.

The choice is applied only after installation succeeds, by writing or removing the current user's `Daylight` value under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`. The command quotes the complete installed executable path so directories containing spaces work. It launches the dashboard when that account signs in, not before Windows login. It does not create a service or a scheduled task.

Silent/passive installations and updater runs skip the startup page and leave the existing entry untouched. The inherited Tauri uninstaller removes the entry during a normal uninstall and preserves it during an updater replacement. Windows Task Manager can independently disable startup apps; the installer does not override that Windows setting.

## Template maintenance

- `src-tauri/windows/installer.nsi` is the official Tauri template from tag `tauri-v2.12.6`, with two integration points: the startup page immediately after `MUI_PAGE_DIRECTORY`, and the startup callback definitions at the end.
- `src-tauri/windows/startup.nsh` contains the custom page and post-install hook. Functions are expanded after Tauri's application constants are defined.
- `src-tauri/windows/LICENSE-tauri.txt` retains the upstream MIT license. Compare the custom template with upstream when changing the Tauri/bundler version so upstream installer fixes are retained.
- `tauri.conf.json` selects the template/hooks and explicitly uses `currentUser` install scope.

## Verification

The signed Windows workflow compiles the complete template and then runs `scripts/test-windows-installer.ps1` on the disposable runner. It installs silently into a path containing spaces, verifies startup remains off, simulates an enabled startup choice, verifies an updater install preserves it, and checks that uninstall removes it. It does not launch Daylight or log out/restart the runner.

Interactive checkbox behavior and actual startup after signing into Windows still need manual validation: check/uncheck, navigate Back/Next, cancel before installation, reinstall with each previous choice, and verify the result after signing in. Portable builds do not write startup settings.
