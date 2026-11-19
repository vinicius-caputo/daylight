// Read-only, optional timeline. Never reads artwork or sends playback commands.
(() => {
  const text = (node) => (node?.textContent || "").trim().replace(/\s+/g, " ");
  const player = document.querySelector(
    '[data-testid="now-playing-bar"], .Root__now-playing-bar',
  );
  if (!player) return null;
  const root =
    player.querySelector('[data-testid="now-playing-widget"]') || player;
  const metadata = navigator.mediaSession?.metadata;
  const title =
    text(
      root.querySelector(
        '[data-testid="context-item-info-title"], [data-testid="nowplaying-track-link"], a[href*="/track/"]',
      ),
    ) ||
    metadata?.title ||
    "";
  const artist =
    text(
      root.querySelector(
        '[data-testid="context-item-info-artist"], a[href*="/artist/"]',
      ),
    ) ||
    metadata?.artist ||
    "";
  const parseTime = (value) => {
    if (!/^\d+(?::[0-5]\d){1,2}$/.test(value)) return NaN;
    return (
      value.split(":").reduce((total, part) => total * 60 + Number(part), 0) *
      1000
    );
  };
  let positionMs = parseTime(
    text(player.querySelector('[data-testid="playback-position"]')),
  );
  let durationMs = parseTime(
    text(player.querySelector('[data-testid="playback-duration"]')),
  );
  const audio = [...document.querySelectorAll("audio")].find(
    (audio) =>
      Number.isFinite(audio.duration) && audio.duration > 0 && !audio.ended,
  );
  if ((!Number.isFinite(positionMs) || !Number.isFinite(durationMs)) && audio) {
    positionMs = audio.currentTime * 1000;
    durationMs = audio.duration * 1000;
  }
  if (
    !title ||
    !Number.isFinite(positionMs) ||
    !Number.isFinite(durationMs) ||
    positionMs < 0 ||
    durationMs <= 0 ||
    positionMs > durationMs ||
    durationMs > 86400000
  )
    return null;
  const toggle = player.querySelector(
    '[data-testid="control-button-playpause"]',
  );
  const label = toggle?.getAttribute("aria-label") || "";
  const playing =
    /pause|pausar/i.test(label) ||
    (!/play|reproduzir|tocar/i.test(label) &&
      (navigator.mediaSession?.playbackState === "playing" ||
        Boolean(audio && !audio.paused)));
  return {
    title,
    artist,
    source: "web",
    positionMs,
    durationMs,
    capturedAtMs: Date.now(),
    playing,
    rate: audio?.playbackRate || 1,
  };
})();
