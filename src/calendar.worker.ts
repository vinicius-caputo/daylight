import { expandCalendars } from "./calendar";
import type { CalendarSource, LocalActivity } from "./dashboard";
globalThis.addEventListener(
  "message",
  (
    event: MessageEvent<{
      sources: CalendarSource[];
      activities: LocalActivity[];
      from: number;
      to: number;
    }>,
  ) => {
    const { sources, activities, from, to } = event.data;
    (
      globalThis as unknown as { postMessage(value: unknown): void }
    ).postMessage(expandCalendars(sources, activities, from, to));
  },
);
