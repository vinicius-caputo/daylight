# Daylight 0.9.0

## Background and Spotify volume

When Spotify has no artwork, or its artwork fails to load, Daylight uses the current `public/daylight.png` both as the ambient background and the widget cover. The existing artwork-background preference still disables the ambient image. The workspace's updated icon is used as supplied; no generated or edited image is introduced.

A volume icon beside the Spotify transport controls opens a small nonmodal popover above the icon. It stays within the viewport, outside the card's clipping region, and closes using X, Escape or an outside pointer press. The slider supports touch/pointer release, keyboard adjustments and Apply. It reads only when opened and after applying a change, with no additional background polling. In game mode, editing volume is disabled because the slider requires normal window interaction.

There are two explicitly labelled volume sources:

- **Spotify Web player:** the app reads and operates the volume slider in the rendered official player. Native input/change events and custom slider pointer/mouse handlers are supported. It does not rewrite HTML audio, create Web Audio sources or patch audio graphs. After a change, the widget rereads the control and reports if the requested setting did not take effect. The UI adapter may need updates when Spotify changes its page.
- **Spotify app · Windows mixer:** the app uses Windows Core Audio session volume, limited to 0–100%. It enumerates render-device audio sessions, uses their process IDs to query executable names with `PROCESS_QUERY_LIMITED_INFORMATION`, and controls only sessions whose executable basename is `Spotify.exe`. It closes query handles and balances COM initialization on the blocking worker. It does not change the system master volume or other applications. Raising the volume clears session mute; setting 0% is silent. This is the Windows mixer value for local Spotify playback, **not Spotify's own internal slider or the volume of a remote Spotify Connect device**. Playback must create a local audio session first.

Both the web and installed-Windows playback sources are supported. The existing Media DTO, Spotify metadata/artwork reader, main service events and independent progress reader remain unchanged.

## Discord devices

A headset icon before the expand arrow opens Discord inside Daylight and navigates the official account settings to **Voice & Video**. The user selects **Input Device** and **Output Device** in Discord's own controls. The icon does not display a separate Daylight device-picker modal or change the Windows default audio device. Device availability and permissions are managed by Discord/WebView2.

Navigation is limited to visible account settings and Voice & Video controls, supports English/Portuguese labels, and has a bounded wait/cancellation path. Returning to widgets after using the device shortcut closes the official account settings screen, so the normal Discord account/voice controls can render again. It does not toggle mute, pick devices automatically, read private stores or add microphone capture APIs. The fixed microphone/mute reader is unchanged.

## Validation and limits

- TypeScript/Vite build, Windows x64 MSVC cross-build with cargo-xwin.
- Existing task tests, 23 web adapters and timeline validation checks.
- Seven volume/device UI adapter fixtures: player scoping, 0–1/0–100 scaling, invalid/unavailable volume, pointer/mouse sliders, official settings navigation/close and login handling.
- DOM tests: Daylight fallback, anchored popover, read/apply volume against the selected source, Escape, switching sources, Discord device navigation and existing media/task flows.
- Spotify artwork, metadata, progress, and Discord mute implementation files are unchanged from 0.8.1.

The Windows mixer volume and real Spotify/Discord sessions cannot be executed in this environment. Visual positioning is not verified in a real browser here. The previous antivirus reports remain unresolved; the new executable has not been scanned with Defender. Normal 0–100% session volume does not restore the removed gain feature, but no claim of antivirus clearance is made.

References: [Windows session SetMasterVolume](https://learn.microsoft.com/en-us/windows/win32/api/audioclient/nf-audioclient-isimpleaudiovolume-setmastervolume), [Discord's device-selection instructions](https://support.discord.com/hc/en-us/articles/214925018-Where-d-my-Audio-Input-go-Various-Voice-Issues).

Windows artifact: `artifacts/windows/Daylight-0.9.0-x64.exe` (standalone PE32+ GUI x64). SHA-256: `98c3e6681ff45bedcca051ae88aab43e8ce48b8d2dfc7b25f10b14ba2dd9ad9e`. The final frontend asset `index-DMmE-pVW.js` and the new volume/device adapter markers are embedded; the removed gain marker is absent. Icon SHA-256: `33edccc7da5ad5ac07186cd1c98975a01f57a5168283c051e6cab2191ba4ca56`. These static checks do not constitute a Defender scan.
