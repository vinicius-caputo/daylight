(() => {
  const text = (element) =>
    (element?.textContent || "").trim().replace(/\s+/g, " ");
  const usable = (element) =>
    element &&
    element.getAttribute("aria-disabled") !== "true" &&
    !element.disabled;
  const controls = {
    previous: [
      '[data-testid="control-button-skip-back"]',
      'button[aria-label="Previous"]',
      'button[aria-label="Anterior"]',
      'button[aria-label="Voltar"]',
    ],
    toggle: [
      '[data-testid="control-button-playpause"]',
      'button[aria-label="Pause"]',
      'button[aria-label="Pausar"]',
      'button[aria-label="Play"]',
      'button[aria-label="Reproduzir"]',
      'button[aria-label="Tocar"]',
    ],
    next: [
      '[data-testid="control-button-skip-forward"]',
      'button[aria-label="Next"]',
      'button[aria-label="Próxima"]',
      'button[aria-label="Avançar"]',
    ],
  };
  const player = document.querySelector(
    '[data-testid="now-playing-bar"], .Root__now-playing-bar',
  );
  const button = (action) =>
    (controls[action] || [])
      .map((selector) =>
        selector.startsWith("[data-testid=")
          ? document.querySelector(selector)
          : player?.querySelector(selector),
      )
      .find(Boolean);
  const action = window.__daylightRequestedAction;
  if (action) {
    delete window.__daylightRequestedAction;
    const target = button(action);
    if (!usable(target))
      return {
        ok: false,
        error: "This control is unavailable in the open player.",
      };
    target.click();
    return { ok: true };
  }
  const session = navigator.mediaSession;
  const metadata = session?.metadata;
  const root =
    document.querySelector('[data-testid="now-playing-widget"]') ||
    document.querySelector('[data-testid="now-playing-bar"]') ||
    document.querySelector(".Root__now-playing-bar");
  const titleNode = root?.querySelector(
    '[data-testid="context-item-info-title"], [data-testid="nowplaying-track-link"], a[href*="/track/"]',
  );
  const artistNode = root?.querySelector(
    '[data-testid="context-item-info-artist"], a[href*="/artist/"]',
  );
  const image = root?.querySelector('img[data-testid="cover-art-image"], img');
  const mediaImages = metadata?.artwork || [];
  // Prefer an explicitly supplied larger cover over the small player thumbnail.
  // Keep URLs exactly as Spotify provided them (including signed query strings).
  const dimensions = (sizes) =>
    Math.max(
      0,
      ...String(sizes || "")
        .split(/\s+/)
        .map((value) => {
          const match = /^(\d+)x(\d+)$/.exec(value);
          return match ? Math.min(Number(match[1]), Number(match[2])) : 0;
        }),
    );
  const candidates = [
    { src: image?.currentSrc, size: image?.naturalWidth || image?.width || 0 },
    { src: image?.src, size: image?.naturalWidth || image?.width || 0 },
    ...mediaImages.map((value) => ({
      src: value.src,
      size: dimensions(value.sizes),
    })),
    ...(image?.srcset || "").split(",").map((value) => {
      const [src, width] = value.trim().split(/\s+/);
      return {
        src,
        size: /^\d+w$/.test(width || "") ? Number(width.slice(0, -1)) : 0,
      };
    }),
  ];
  const artwork =
    candidates
      .sort((a, b) => b.size - a.size)
      .map((value) => value.src)
      .find((source) => {
        try {
          const url = new URL(source);
          return (
            url.protocol === "https:" &&
            !url.username &&
            !url.password &&
            ["scdn.co", "spotifycdn.com"].some(
              (domain) =>
                url.hostname === domain || url.hostname.endsWith(`.${domain}`),
            )
          );
        } catch {
          return false;
        }
      }) || null;
  const title = text(titleNode) || metadata?.title || "";
  if (!title) return null;
  const toggle = button("toggle");
  const label = (toggle?.getAttribute("aria-label") || "").toLowerCase();
  const audio = document.querySelector("audio");
  const playing = /pause|pausar|play|reproduzir|tocar/.test(label)
    ? /pause|pausar/.test(label)
    : session?.playbackState === "playing" || Boolean(audio && !audio.paused);
  return {
    title,
    artist: text(artistNode) || metadata?.artist || "",
    album: metadata?.album || "",
    artwork,
    playing,
    source: "web",
    canPlayPause: Boolean(usable(toggle)),
    canNext: Boolean(usable(button("next"))),
    canPrevious: Boolean(usable(button("previous"))),
  };
})();
