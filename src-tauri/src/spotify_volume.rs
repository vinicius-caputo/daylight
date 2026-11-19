//! Ordinary per-application Windows mixer volume, queried only on user interaction.
//! This is separate from the working SMTC metadata/transport and timeline readers.
use serde::Serialize;
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct Volume { pub percent: u8, pub muted: bool, pub source: &'static str }

#[cfg(windows)]
pub fn system(percent: Option<u8>) -> Result<Volume, String> {
    use windows::{core::{Interface, PWSTR}, Win32::{
        Foundation::{CloseHandle, HANDLE},
        Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, IAudioSessionManager2, IAudioSessionControl2, ISimpleAudioVolume, AudioSessionStateExpired, eRender, DEVICE_STATE_ACTIVE},
        System::{Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED}, Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_NAME_WIN32}},
    }};
    struct Apartment;
    impl Drop for Apartment { fn drop(&mut self) { unsafe { CoUninitialize(); } } }
    struct Process(HANDLE);
    impl Drop for Process { fn drop(&mut self) { let _ = unsafe { CloseHandle(self.0) }; } }
    fn is_spotify(pid: u32) -> bool {
        if pid == 0 { return false; }
        let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }) else { return false; };
        let handle = Process(handle);
        let mut buffer = vec![0u16; 32_768]; let mut size = buffer.len() as u32;
        if unsafe { QueryFullProcessImageNameW(handle.0, PROCESS_NAME_WIN32, PWSTR(buffer.as_mut_ptr()), &mut size) }.is_err() { return false; }
        String::from_utf16_lossy(&buffer[..size as usize]).rsplit(['\\','/']).next().is_some_and(|name| name.eq_ignore_ascii_case("Spotify.exe"))
    }
    if percent.is_some_and(|value| value > 100) { return Err("Volume must be between 0% and 100%.".into()); }
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok() }.map_err(|_| "Windows audio is unavailable.")?;
    let _apartment = Apartment;
    let read = || -> windows::core::Result<Volume> { unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        let mut processes = std::collections::HashMap::new();
        let mut found = Vec::new();
        for device_index in 0..devices.GetCount()? {
            let Ok(device) = devices.Item(device_index) else { continue; };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue; };
            let Ok(sessions) = manager.GetSessionEnumerator() else { continue; };
            for index in 0..sessions.GetCount()? {
                let Ok(session) = sessions.GetSession(index) else { continue; };
                if session.GetState().ok() == Some(AudioSessionStateExpired) { continue; }
                let Ok(control) = session.cast::<IAudioSessionControl2>() else { continue; };
                let Ok(pid) = control.GetProcessId() else { continue; };
                if !*processes.entry(pid).or_insert_with(|| is_spotify(pid)) { continue; }
                if let Ok(volume) = session.cast::<ISimpleAudioVolume>() { found.push(volume); }
            }
        }
        let mut level: Option<f32> = None; let mut muted = true;
        for volume in found {
            if let Some(percent) = percent {
                volume.SetMasterVolume(percent as f32 / 100.0, std::ptr::null())?;
                if percent > 0 { volume.SetMute(false, std::ptr::null())?; }
            }
            if let Ok(value) = volume.GetMasterVolume() {
                if value.is_finite() && (0.0..=1.0).contains(&value) {
                    level = Some(level.map_or(value, |previous| previous.max(value)));
                    muted &= volume.GetMute()?.as_bool() || value == 0.0;
                }
            }
        }
        let Some(level) = level else { return Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x80070490u32 as i32))); };
        Ok(Volume { percent: (level * 100.0).round() as u8, muted, source:"system" })
    }};
    read().map_err(|_| "Start playback in Spotify on Windows to make its app volume available.".into())
}
#[cfg(not(windows))]
pub fn system(_: Option<u8>) -> Result<Volume, String> { Err("Spotify app volume requires Windows.".into()) }
