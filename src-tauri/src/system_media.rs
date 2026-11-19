#[cfg(windows)]
mod platform {
    use crate::browser::Media;
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::{cell::Cell, sync::Mutex, time::{Duration, Instant}};
    use windows::{Media::Control::{GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager, GlobalSystemMediaTransportControlsSessionPlaybackStatus}, Storage::Streams::DataReader, Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED}};
    thread_local! { static INITIALIZED: Cell<bool> = const { Cell::new(false) }; }
    struct Thumbnail { key: String, data: Option<String>, retry_at: Instant }
    static ARTWORK: Mutex<Option<Thumbnail>> = Mutex::new(None);
    fn initialize() -> windows::core::Result<()> {
        INITIALIZED.with(|initialized| {
            if !initialized.get() {
                unsafe { RoInitialize(RO_INIT_MULTITHREADED)?; }
                initialized.set(true);
            }
            Ok(())
        })
    }
    fn session() -> windows::core::Result<Option<GlobalSystemMediaTransportControlsSession>> {
        initialize()?;
        // Refresh the manager so Spotify sessions created/restarted after startup are discovered.
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.join()?;
        let sessions = manager.GetSessions()?;
        let mut found = None;
        for index in 0..sessions.Size()? {
            let session = sessions.GetAt(index)?;
            if !session.SourceAppUserModelId()?.to_string().to_lowercase().contains("spotify") { continue; }
            if session.GetPlaybackInfo()?.PlaybackStatus()? == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing { return Ok(Some(session)); }
            found = Some(session);
        }
        Ok(found)
    }
    fn thumbnail(properties: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties, key: &str) -> Option<String> {
        let mut cache = ARTWORK.lock().ok()?;
        if let Some(previous) = cache.as_ref() { if previous.key == key && (previous.data.is_some() || Instant::now() < previous.retry_at) { return previous.data.clone(); } }
        let read = || -> windows::core::Result<Option<String>> {
            let stream = properties.Thumbnail()?.OpenReadAsync()?.join()?;
            let size = stream.Size()?;
            if size == 0 || size > 4_194_304 { return Ok(None); }
            let mime = stream.ContentType()?.to_string();
            if !["image/jpeg", "image/png", "image/webp", "image/bmp"].contains(&mime.as_str()) { return Ok(None); }
            let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
            let count = reader.LoadAsync(size as u32)?.join()?;
            let mut bytes = vec![0u8; count as usize];
            reader.ReadBytes(&mut bytes)?;
            Ok(Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes))))
        };
        let data = read().ok().flatten();
        *cache = Some(Thumbnail { key: key.into(), data: data.clone(), retry_at: Instant::now() + Duration::from_secs(5) });
        data
    }
    // Windows SMTC metadata and controls, matching the pre-progress 0.3 implementation.
    pub fn read() -> Option<Media> {
        let session = session().ok().flatten()?;
        let properties = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let title = properties.Title().ok()?.to_string();
        if title.is_empty() { return None; }
        let artist = properties.Artist().ok()?.to_string();
        let album = properties.AlbumTitle().ok()?.to_string();
        let playback = session.GetPlaybackInfo().ok()?;
        let controls = playback.Controls().ok()?;
        let key = format!("{}\0{title}\0{artist}\0{album}", session.SourceAppUserModelId().ok()?);
        Some(Media { title, artist, album, artwork: thumbnail(&properties, &key), playing: playback.PlaybackStatus().ok()? == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing,
            source: "system".into(), can_play_pause: controls.IsPlayPauseToggleEnabled().unwrap_or(false), can_next: controls.IsNextEnabled().unwrap_or(false), can_previous: controls.IsPreviousEnabled().unwrap_or(false) })
    }
    pub fn control(action: &str) -> Result<(), String> {
        let session = session().map_err(|_| "Não foi possível acessar a mídia do Windows.")?.ok_or("Abra o Spotify no Windows e inicie uma música.")?;
        let request = match action { "toggle" => session.TryTogglePlayPauseAsync(), "next" => session.TrySkipNextAsync(), "previous" => session.TrySkipPreviousAsync(), _ => return Err("Controle de mídia desconhecido.".into()) }.map_err(|_| "O Spotify não aceitou este controle.")?;
        if request.join().map_err(|_| "Não foi possível controlar o Spotify.")? { Ok(()) } else { Err("Este controle não está disponível no Spotify agora.".into()) }
    }
}
#[cfg(windows)] pub use platform::{read, control};
#[cfg(not(windows))] pub fn read() -> Option<crate::browser::Media> { None }
#[cfg(not(windows))] pub fn control(_: &str) -> Result<(), String> { Err("O controle de mídia do sistema requer Windows.".into()) }
