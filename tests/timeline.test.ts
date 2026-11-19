import assert from "node:assert/strict";
import { progressAt, timestampLabel } from "../src/timeline.ts";
import type { Media, Timeline } from "../src/types.ts";
const media: Media = {
  title: "Track",
  artist: "Artist",
  album: "Album",
  artwork: null,
  playing: true,
  source: "system",
  canPlayPause: true,
  canNext: true,
  canPrevious: true,
};
const timeline: Timeline = {
  title: media.title,
  artist: media.artist,
  source: media.source,
  positionMs: 20000,
  durationMs: 60000,
  capturedAtMs: 100000,
  playing: true,
  rate: 1,
};
assert.deepEqual(progressAt(media, timeline, 103000), {
  position: 23000,
  duration: 60000,
});
assert.equal(
  progressAt(media, { ...timeline, rate: 2 }, 103000)?.position,
  26000,
);
assert.equal(
  progressAt({ ...media, playing: false }, timeline, 103000)?.position,
  20000,
);
assert.equal(
  progressAt(media, { ...timeline, playing: false }, 103000)?.position,
  20000,
);
assert.equal(
  progressAt(media, { ...timeline, positionMs: 59000 }, 103000)?.position,
  60000,
);
assert.equal(
  progressAt({ ...media, title: "Next track" }, timeline, 103000),
  null,
);
assert.equal(
  progressAt({ ...media, artist: "Other artist" }, timeline, 103000),
  null,
);
assert.equal(progressAt({ ...media, source: "web" }, timeline, 103000), null);
assert.equal(progressAt(media, timeline, 111000), null);
assert.equal(progressAt(media, null, 103000), null);
for (const patch of [
  { durationMs: 0 },
  { durationMs: NaN },
  { positionMs: -1 },
  { positionMs: Infinity },
  { positionMs: 61000 },
  { capturedAtMs: Infinity },
  { rate: 0 },
  { rate: NaN },
])
  assert.equal(progressAt(media, { ...timeline, ...patch }, 103000), null);
assert.equal(timestampLabel(215000), "3:35");
console.log(
  "PASS: timeline identity, stale/invalid data, pause, seek and bounded interpolation.",
);
