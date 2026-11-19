import { memo, useEffect, useState } from "react";
import { invoke, isDesktop } from "./bridge";
import type { Media, Timeline } from "./types";
import { progressAt, timestampLabel } from "./timeline";
export const MediaProgress = memo(function MediaProgress({
  media,
}: {
  media: Media | null;
}) {
  const [timeline, setTimeline] = useState<Timeline | null>(null),
    [now, setNow] = useState(Date.now);
  useEffect(() => {
    let alive = true,
      pending = false;
    setTimeline(null);
    if (!media) return;
    const read = async () => {
      if (!alive || pending || !isDesktop || document.hidden) return;
      pending = true;
      try {
        const value = await invoke<Timeline | null>("get_spotify_progress");
        if (alive) {
          setTimeline(value);
          setNow(Date.now());
        }
      } catch {
        if (alive) setTimeline(null);
      } finally {
        pending = false;
      }
    };
    void read();
    const poll = setInterval(() => void read(), 2000),
      clock = setInterval(() => {
        if (!document.hidden) setNow(Date.now());
      }, 1000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [media?.title, media?.artist, media?.source, media?.playing]);
  const value = media ? progressAt(media, timeline, now) : null;
  return (
    <div className="media-progress" data-unavailable={!value || undefined}>
      <progress
        aria-label="Track progress"
        max={value?.duration || 1}
        value={value?.position || 0}
      />
      <div className="media-times">
        <span>{timestampLabel(value?.position || 0)}</span>
        <span>{timestampLabel(value?.duration || 0)}</span>
      </div>
    </div>
  );
});
