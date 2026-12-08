import {
  LoaderCircle,
  MonitorSpeaker,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { BrandIcon } from "../../BrandIcon";
import { IconButton } from "../../IconButton";
import { MediaProgress } from "../../MediaProgress";
import { SpotifyVolume } from "../../SpotifyVolume";
import { isDesktop } from "../../bridge";
import { useWidgetHost, type WidgetDefinition } from "../host";
function SpotifyWidget() {
  const {
    services,
    settings,
    artworkError,
    setArtworkError,
    busy,
    gameMode,
    run,
    openService,
    musicControl,
    openSpotifyDevices,
  } = useWidgetHost();
  const media = services.spotify.media;
  function playerControls(compact = false) {
    return (
      <div
        className={`player-controls ${compact ? "compact" : ""}`}
        aria-label="Spotify controls"
      >
        <button
          className="icon-button spotify-devices-button"
          aria-label="Spotify devices"
          title="Spotify devices"
          disabled={!isDesktop || busy || gameMode}
          onClick={openSpotifyDevices}
        >
          <MonitorSpeaker size={22} />
        </button>
        <div className="transport-controls">
          <IconButton
            label="Previous track"
            disabled={!isDesktop || busy || !media?.canPrevious}
            onClick={() => void musicControl("previous")}
          >
            <SkipBack size={23} fill="currentColor" />
          </IconButton>
          <button
            className="play-button"
            aria-label={media?.playing ? "Pause Spotify" : "Play Spotify"}
            disabled={!isDesktop || busy || !media?.canPlayPause}
            onClick={() => void musicControl("toggle")}
          >
            {busy ? (
              <LoaderCircle className="spin" size={24} />
            ) : media?.playing ? (
              <Pause size={25} fill="currentColor" />
            ) : (
              <Play size={25} fill="currentColor" />
            )}
          </button>
          <IconButton
            label="Next track"
            disabled={!isDesktop || busy || !media?.canNext}
            onClick={() => void musicControl("next")}
          >
            <SkipForward size={23} fill="currentColor" />
          </IconButton>
        </div>
        <SpotifyVolume source={media?.source} blocked={gameMode} />
      </div>
    );
  }

  return (
    <section className="glass service-card spotify-card" aria-label="Spotify">
      <button
        className="service-heading service-open"
        data-widget-title
        title="Hold to change widget"
        aria-label="Open Spotify"
        onClick={() => void run(() => openService("spotify"))}
      >
        <span className="service-icon spotify-icon">
          <BrandIcon service="spotify" size={29} />
        </span>
        <strong className="widget-title-text">Spotify</strong>
      </button>
      <button
        className="spotify-summary service-open"
        aria-label="Expand Spotify"
        onClick={() => void run(() => openService("spotify"))}
      >
        {media?.artwork && !artworkError ? (
          <img
            className="album-cover"
            src={media.artwork}
            onError={() => setArtworkError(true)}
            alt={`Cover for ${media.album || media.title}`}
          />
        ) : (
          <span className="record-art" aria-label="No track artwork">
            <Music2 size={35} strokeWidth={1.4} />
          </span>
        )}
        <div>
          <h3>{media?.title || "Nothing playing"}</h3>
          <p>{media?.artist || "Open Spotify and play a track"}</p>
          {media && (
            <small className="media-source">
              {media.source === "system" ? "Spotify on Windows" : "Spotify Web"}
            </small>
          )}
        </div>
      </button>
      {settings.progressEnabled && <MediaProgress media={media} />}
      {playerControls()}
    </section>
  );
}
export default {
  id: "spotify",
  name: "Spotify",
  description: "Music, playback and devices",
  icon: Music2,
  Component: SpotifyWidget,
  expansion: "spotify",
} satisfies WidgetDefinition;
