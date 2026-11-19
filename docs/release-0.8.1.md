# Daylight 0.8.1

The user confirmed that Spotify progress works in 0.8.0 and reported that Windows antivirus closed that release. At the user's request, audio gain has been removed entirely. This change does not establish the cause of the detection or clear the executable with Defender.

## Changes

- Deleted the gain UI, range controls/styles, gain settings, Rust audio-gain module/command and document-start audio graph hook. Remote webviews no longer patch any Web Audio methods. No drivers, alternate amplification methods or replacement audio hooks were added.
- Removed gain tests and the package script for the removed feature. Previous settings containing gain fields can still load: the Rust settings deserializer ignores unknown fields, and the frontend now reads only supported settings. Subsequent saves drop the obsolete fields. Task data, logins, artwork and progress preferences are preserved.
- Fixed Discord mute state parsing for buttons whose label remains “Mute” after muting. The reader considers the switch's `aria-checked`, explicit state data, action tooltips and rendered slash icons. Decorative `aria-hidden` SVGs remain eligible for visual state detection, whereas hidden icons are ignored.
- Added support for account controls rendered as switches/checkboxes and retained clicks scoped to the account panel. Mute and deafen states remain separate. Local mute is also reflected in the matching participant row when its public user ID can be identified; other participants retain their own rendered states, including server mute/deafen.
- Spotify metadata/control and timeline implementation files are byte-for-byte unchanged from 0.8.0.

## Validation

- Four task tests, timeline/interpolation checks and 23 web-adapter fixtures.
- The three new microphone regression fixtures failed before the parser change and pass after it; an additional fixture covers non-button account switches.
- DOM flows verify microphone-only changes originating in Discord update the widget without deafening, saved settings from 0.8.0 retain progress/artwork preferences while obsolete gain is removed, no gain controls/commands remain, and existing Spotify controls, progress isolation and task flows continue to work.
- TypeScript/Vite production build and Windows x64 cross-compilation.

Real Discord account behavior, visual layout and Windows Defender scanning cannot be verified in this environment. The reported antivirus detection remains unresolved. Historical evidence is recorded in `defender-bearfoos-investigation.md`. No quarantined files were restored, protection settings changed or binaries sent to external scanning services.

Windows artifact: `artifacts/windows/Daylight-0.8.1-x64.exe` (standalone PE32+ GUI x64, not an installer). SHA-256: `22d03b4881b0f9cbdf75388452c23bbd1cb59cc439bad63c1dc7566199facfcb`. The final frontend asset `index-DxsT9r4O.js` is embedded. Removed gain markers are absent from the executable; this static check is not a Defender scan.
