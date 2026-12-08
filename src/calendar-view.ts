import type { CalendarEvent } from "./calendar.ts";
import { localDate } from "./tasks.ts";

export interface TimeRange {
  start: number;
  end: number;
}
export interface CalendarDay extends TimeRange {
  key: string;
  events: CalendarEvent[];
  allDay: CalendarEvent[];
  timed: CalendarEvent[];
  free: TimeRange[];
}
export function shiftDay(key: string, days: number) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}
export function weekDays(key: string) {
  const date = new Date(`${key}T12:00:00`);
  const monday = shiftDay(key, -((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
}
export function dayBounds(key: string): TimeRange {
  return {
    start: new Date(`${key}T00:00:00`).getTime(),
    end: new Date(`${shiftDay(key, 1)}T00:00:00`).getTime(),
  };
}
export function eventOnDay(event: CalendarEvent, key: string) {
  const { start, end } = dayBounds(key);
  return (
    event.start < end &&
    (event.end > event.start ? event.end > start : event.start >= start)
  );
}
export function calendarDay(events: CalendarEvent[], key: string): CalendarDay {
  const { start, end } = dayBounds(key);
  const selected = events.filter(
    (e) =>
      e.start < end && (e.end > e.start ? e.end > start : e.start >= start),
  );
  const busy = selected
    .filter((e) => e.busy !== false && e.end > e.start)
    .map((e) => ({
      start: Math.max(start, e.start),
      end: Math.min(end, e.end),
    }))
    .sort((a, b) => a.start - b.start);
  const free: TimeRange[] = [];
  let cursor = start;
  for (const interval of busy) {
    if (interval.start > cursor)
      free.push({ start: cursor, end: interval.start });
    cursor = Math.max(cursor, interval.end);
  }
  if (cursor < end) free.push({ start: cursor, end });
  return {
    key,
    start,
    end,
    events: selected,
    allDay: selected.filter((e) => e.allDay),
    timed: selected.filter((e) => !e.allDay),
    free,
  };
}
export function minuteOfDay(timestamp: number, day: TimeRange) {
  if (timestamp <= day.start) return 0;
  if (timestamp >= day.end) return 1440;
  const date = new Date(timestamp);
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}
export function dayTime(timestamp: number, day: TimeRange) {
  return timestamp === day.end
    ? "24:00"
    : new Date(timestamp).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
}
export function timeSpan(start: number, end: number, day: TimeRange) {
  return `${dayTime(Math.max(start, day.start), day)}–${dayTime(Math.min(end, day.end), day)}`;
}
export function durationLabel(ms: number) {
  const minutes = Math.floor(Math.max(0, ms) / 60000),
    hours = Math.floor(minutes / 60);
  return minutes === 0
    ? "<1m"
    : hours
      ? `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`
      : `${minutes}m`;
}
export function eventLanes(day: CalendarDay) {
  const rows = day.timed
    .map((event) => ({
      event,
      start: Math.max(day.start, event.start),
      end: Math.min(day.end, event.end),
      lane: 0,
      lanes: 1,
    }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let cluster: typeof rows = [],
    ends: number[] = [],
    clusterEnd = -Infinity;
  const finish = () => {
    for (const row of cluster) row.lanes = ends.length;
    cluster = [];
    ends = [];
  };
  for (const row of rows) {
    if (row.start >= clusterEnd) {
      finish();
      clusterEnd = -Infinity;
    }
    let lane = ends.findIndex((end) => end <= row.start);
    if (lane < 0) lane = ends.length;
    row.lane = lane;
    ends[lane] = Math.max(row.start + 1, row.end);
    clusterEnd = Math.max(clusterEnd, row.end);
    cluster.push(row);
  }
  finish();
  return rows;
}
