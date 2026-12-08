import type { CalendarEvent } from "./calendar";

export function agendaAtTime(
  events: CalendarEvent[],
  now: number,
  limit: number,
) {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const remaining = (event: CalendarEvent) =>
    event.end > event.start ? event.end > now : event.start >= now;
  const focus =
    events.find((e) => !e.allDay && e.start <= now && e.end > now) ||
    events.find((e) => !e.allDay && remaining(e)) ||
    events.find(remaining);
  const timeline = events.filter((e) =>
    e.end > e.start
      ? e.end > midnight.getTime()
      : e.start >= midnight.getTime(),
  );
  const focusIndex = focus
    ? timeline.findIndex((e) => e.id === focus.id)
    : timeline.length;
  // Keep some history above the current event, and always include the target.
  const start = Math.max(0, focusIndex - Math.min(10, limit - 1));
  return {
    events: timeline.slice(start, start + limit),
    focusId: focus?.id || null,
    truncated: start > 0 || timeline.length > start + limit,
  };
}

export function nextAgendaBoundary(events: CalendarEvent[], now: number) {
  const midnight = new Date(now);
  midnight.setDate(midnight.getDate() + 1);
  midnight.setHours(0, 0, 0, 0);
  let next = midnight.getTime();
  for (const event of events) {
    if (event.start > now) next = Math.min(next, event.start);
    if (event.end > now) next = Math.min(next, event.end);
  }
  return next;
}
