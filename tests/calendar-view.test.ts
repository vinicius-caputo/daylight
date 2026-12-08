import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarDay,
  dayBounds,
  eventLanes,
  eventOnDay,
  minuteOfDay,
  shiftDay,
  weekDays,
} from "../src/calendar-view.ts";
import type { CalendarEvent } from "../src/calendar.ts";
const key = "2026-12-03";
const at = (time: string, date = key) =>
  new Date(`${date}T${time}:00`).getTime();
const event = (
  id: string,
  start: string,
  end: string,
  extra: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  id,
  uid: id,
  sourceId: "work",
  sourceName: "Work",
  title: id,
  start: at(start),
  end: at(end),
  allDay: false,
  location: "",
  description: "",
  link: null,
  ...extra,
});
test("free time merges overlapping and touching meetings without inventing gaps", () => {
  const day = calendarDay(
    [
      event("one", "09:00", "10:00"),
      event("overlap", "09:30", "11:00"),
      event("touching", "11:00", "12:00"),
      event("later", "14:00", "15:00"),
    ],
    key,
  );
  assert.deepEqual(day.free, [
    { start: day.start, end: at("09:00") },
    { start: at("12:00"), end: at("14:00") },
    { start: at("15:00"), end: day.end },
  ]);
});
test("transparent events remain visible without blocking free time", () => {
  const day = calendarDay(
    [event("available", "09:00", "10:00", { busy: false })],
    key,
  );
  assert.equal(day.events.length, 1);
  assert.deepEqual(day.free, [dayBounds(key)]);
});
test("all-day busy/available events and exclusive midnight ends are respected", () => {
  const bounds = dayBounds(key);
  const busy = event("day", "00:00", "00:00", { ...bounds, allDay: true });
  assert.deepEqual(calendarDay([busy], key).free, []);
  assert.deepEqual(calendarDay([{ ...busy, busy: false }], key).free, [bounds]);
  assert.equal(eventOnDay(busy, shiftDay(key, 1)), false);
  assert.equal(calendarDay([busy], key).allDay.length, 1);
  assert.equal(minuteOfDay(bounds.end, bounds), 1440);
});
test("overnight meetings clip independently into each day", () => {
  const overnight = event("night", "23:00", "01:00", {
    end: at("01:00", shiftDay(key, 1)),
  });
  const first = calendarDay([overnight], key),
    second = calendarDay([overnight], shiftDay(key, 1));
  assert.deepEqual(first.free, [{ start: first.start, end: at("23:00") }]);
  assert.deepEqual(second.free, [
    { start: at("01:00", shiftDay(key, 1)), end: second.end },
  ]);
});
test("instant events appear in one day and do not reserve an invented duration", () => {
  const point = event("point", "09:00", "09:00");
  const day = calendarDay([point], key);
  assert.equal(day.timed.length, 1);
  assert.deepEqual(day.free, [dayBounds(key)]);
  assert.equal(eventOnDay(point, shiftDay(key, -1)), false);
});
test("overlapping events get separate lanes, while later events use full width again", () => {
  const rows = eventLanes(
    calendarDay(
      [
        event("one", "09:00", "11:00"),
        event("two", "09:30", "10:00"),
        event("three", "09:45", "10:30"),
        event("after", "11:00", "12:00"),
      ],
      key,
    ),
  );
  assert.deepEqual(
    rows.slice(0, 3).map((r) => [r.lane, r.lanes]),
    [
      [0, 3],
      [1, 3],
      [2, 3],
    ],
  );
  assert.deepEqual([rows[3].lane, rows[3].lanes], [0, 1]);
});
test("day and Monday-based week navigation handle months, leap years and year changes", () => {
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDay("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(weekDays("2027-01-01"), [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
});
test("empty days are free for their actual local duration, including DST changes", () => {
  const day = calendarDay([], "2026-03-08");
  assert.deepEqual(day.free, [{ start: day.start, end: day.end }]);
  if (Intl.DateTimeFormat().resolvedOptions().timeZone === "America/New_York")
    assert.equal(day.end - day.start, 23 * 60 * 60 * 1000);
});
