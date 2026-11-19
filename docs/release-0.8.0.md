# Daylight 0.8.0

The working 0.7.0 state, confirmed by the user, is preserved at Git tag `checkpoint/0.7.0-spotify-working` (commit `deb1689`). A source archive is saved in `artifacts/backups/Daylight-0.7.0-source.zip`; the previous executable is retained separately.

Changes:

- English app labels, accessibility names, date formatting and messages. Task titles, names and the language of the official Spotify/Discord websites are preserved. The clock remains 24-hour.
- Discord heading order: name, microphone, headphones, expand arrow. Audio controls remain separate navigation targets.
- Optional Spotify progress for Windows SMTC and the embedded web player. The main `Media` DTO, complete `services-state` protocol and metadata/control reader remain intact. `system_media.rs` is byte-for-byte identical to the checkpoint.
- Progress uses a dedicated native thread and its own web callback gate/cache. The UI polls a separate command and updates a separate component. Missing, stale, invalid or mismatched timelines do not disable music, artwork or playback controls. Settings can turn off timeline reads.
- Windows positions are relative to the timeline start and extrapolated from `LastUpdatedTime`, accounting for play/pause and playback rate. Progress is informational; seeking is not implemented.
- Experimental, independently saved **Spotify Web gain** and **Discord Web gain**, 0–200%, default 100%. Changes require Apply. Compatible existing Web Audio speaker graphs receive a master GainNode. Restoring 100% restores direct output. Deafen/disconnect and outgoing stream destinations retain their original routing. No audio capture, microphone access, virtual drivers or system audio injection are added.

## Gain limitations

The app reports connected compatible output paths rather than assuming a gain request was applied. It does not attach Web Audio to arbitrary HTML media elements, which can silence cross-origin or protected audio. It does not modify Discord's private modules/stores. Discord may use an output implementation that is not compatible; then this experiment will not boost the call. A connected path also does not prove that it carries voice rather than notification audio.

The Spotify application installed on Windows runs outside Daylight. Its gain setting is disabled while the selected track source is Windows. This web effect cannot amplify that application. Protected Spotify web playback and plain HTML audio are not boosted. Above-100% desktop amplification would need a different audio processing solution; no such support is claimed here. Higher web gain can clip/distort sound.

References: [Microsoft timeline Position](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessiontimelineproperties.position), [Web Audio GainNode](https://www.w3.org/TR/webaudio-1.1/#GainNode), [cross-origin media restrictions](https://www.w3.org/TR/webaudio-1.1/#MediaElementAudioSourceNode-security), [Windows volume range 0–1](https://learn.microsoft.com/en-us/windows/win32/api/audioclient/nf-audioclient-isimpleaudiovolume-setmastervolume).

## Validation

- TypeScript/Vite production build and Windows x64 cross-compilation.
- Existing task validation and web adapters; additional read-only web timeline fixture.
- Timeline validation/interpolation checks: identity, stale data, pause, invalid duration, playback rate and bounds.
- Five audio graph fixtures: default/direct output, restore, disconnect/deafen, output indices, outgoing streams, independent contexts, saved gain and failure fallback.
- DOM tests with simulated Tauri: old Windows metadata works without web player; failed/stalled progress cannot block playback or artwork; arrow order, saved gain and progress switch; existing task and service flows.

Live Windows sessions, real Discord voice amplification, Spotify timelines, visual layout and Defender scanning cannot be verified in this sandbox. The 0.6.1 Defender incident remains unresolved; see `defender-bearfoos-investigation.md`. This build is not declared AV-cleared.

Windows artifact: `artifacts/windows/Daylight-0.8.0-x64.exe` (PE32+ GUI x64). SHA-256: `8dc7fe4389443ddddb30432119352f35550cc6457407840a50ccd1d543444a5d`. The final Vite asset key `index-Dz5ghG-B.js` is present in the binary. A checksum sidecar is saved with the executable. The build used the cached Windows SDK, `cargo-xwin`, MSVC target, and `--no-bundle`; this is the standalone app, not an NSIS installer.
