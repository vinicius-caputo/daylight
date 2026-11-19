import type { Media, Timeline } from "./types";
export function progressAt(media: Media, value: Timeline | null, now: number) {
  if (
    !value ||
    value.title !== media.title ||
    value.artist !== media.artist ||
    value.source !== media.source
  )
    return null;
  const { durationMs, positionMs, capturedAtMs, rate } = value;
  if (
    ![durationMs, positionMs, capturedAtMs, rate, now].every(Number.isFinite) ||
    durationMs <= 0 ||
    durationMs > 86_400_000 ||
    positionMs < 0 ||
    positionMs > durationMs ||
    rate <= 0 ||
    rate > 4 ||
    now < capturedAtMs - 1000 ||
    now - capturedAtMs > 10_000
  )
    return null;
  const elapsed =
    media.playing && value.playing ? Math.max(0, now - capturedAtMs) * rate : 0;
  return {
    position: Math.min(durationMs, positionMs + elapsed),
    duration: durationMs,
  };
}
export function timestampLabel(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
