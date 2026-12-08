import assert from "node:assert/strict";
import { test } from "node:test";
import { agendaAtTime, nextAgendaBoundary } from "../src/agenda.ts";
import type { CalendarEvent } from "../src/calendar.ts";
const make = (
  id: string,
  start: string,
  end: string,
  allDay = false,
): CalendarEvent => ({
  id,
  uid: id,
  sourceId: "local",
  sourceName: "Local",
  title: id,
  start: Date.parse(start),
  end: Date.parse(end),
  allDay,
  location: "",
  description: "",
  link: null,
});
const events = [
  make("past", "2026-12-03T08:00:00Z", "2026-12-03T09:00:00Z"),
  make("current", "2026-12-03T09:00:00Z", "2026-12-03T10:00:00Z"),
  make("next", "2026-12-03T10:00:00Z", "2026-12-03T11:00:00Z"),
];
test("agenda retains today history above the active event and advances at the end boundary", () => {
  const first = agendaAtTime(events, Date.parse("2026-12-03T09:30:00Z"), 40);
  assert.equal(first.focusId, "current");
  assert.deepEqual(
    first.events.map((e) => e.id),
    ["past", "current", "next"],
  );
  assert.equal(
    agendaAtTime(events, Date.parse("2026-12-03T10:00:00Z"), 40).focusId,
    "next",
  );
  assert.equal(
    agendaAtTime(events, Date.parse("2026-12-03T11:00:00Z"), 40).focusId,
    null,
  );
});
test("all-day events do not keep timed meetings out of view; overlapping meetings remain active", () => {
  const allDay = make(
    "day",
    "2026-12-03T00:00:00Z",
    "2026-12-04T00:00:00Z",
    true,
  );
  const overlapping = make(
    "long",
    "2026-12-03T07:00:00Z",
    "2026-12-03T12:00:00Z",
  );
  assert.equal(
    agendaAtTime([allDay, ...events], Date.parse("2026-12-03T09:30:00Z"), 40)
      .focusId,
    "current",
  );
  assert.equal(
    agendaAtTime(
      [overlapping, ...events],
      Date.parse("2026-12-03T10:30:00Z"),
      40,
    ).focusId,
    "long",
  );
  assert.equal(
    agendaAtTime([allDay], Date.parse("2026-12-03T10:30:00Z"), 40).focusId,
    "day",
  );
});
test("bounded lists always include the current event even after hundreds of earlier events", () => {
  const start = Date.parse("2026-12-03T00:00:00Z");
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ...events[0],
    id: String(i),
    start: start + i * 60_000,
    end: start + (i + 1) * 60_000,
  }));
  const result = agendaAtTime(rows, start + 800 * 60_000, 40);
  assert.equal(result.focusId, "800");
  assert.ok(result.events.some((e) => e.id === "800"));
  assert.equal(result.events.length, 40);
  assert.equal(result.truncated, true);
});
test("clock wakes at the next event start/end and drops completed previous days", () => {
  assert.equal(
    nextAgendaBoundary(events, Date.parse("2026-12-03T08:30:00Z")),
    Date.parse("2026-12-03T09:00:00Z"),
  );
  assert.equal(
    nextAgendaBoundary(events, Date.parse("2026-12-03T09:45:00Z")),
    Date.parse("2026-12-03T10:00:00Z"),
  );
  assert.deepEqual(
    agendaAtTime(events, Date.parse("2026-12-05T00:00:00Z"), 40).events,
    [],
  );
});
