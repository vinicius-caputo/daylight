import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activityICS,
  mergeCalendar,
  compareCalendar,
  changeEvent,
  categorizeCalendar,
} from "../src/calendar-edit.ts";
import { expandCalendars } from "../src/calendar.ts";
import { newDashboard } from "../src/dashboard.ts";
const a = {
  id: "a",
  title: "Weekly review",
  start: "2026-12-03T09:00:00Z",
  end: "2026-12-03T10:00:00Z",
  allDay: false,
  recurrence: "weekly" as const,
  until: "2026-12-18",
};
const from = Date.parse("2026-12-01"),
  to = Date.parse("2027-01-01");
test("weekly activities repeat until the chosen date and can be edited/deleted as a series", () => {
  let c = newDashboard();
  c.activities = [a];
  const r = expandCalendars([], c.activities, from, to);
  assert.equal(r.events.length, 3);
  assert.deepEqual(r.warnings, []);
  c = changeEvent(c, r.events[1], { ...a, title: "Updated" });
  assert.equal(c.activities[0].title, "Updated");
  c = changeEvent(c, r.events[1]);
  assert.equal(c.activities.length, 0);
});
test("compare excludes matching titles/times even with different UIDs; add preserves both series", () => {
  const first = activityICS({ ...a, recurrence: "none" }),
    second = activityICS({ ...a, id: "b", recurrence: "none" });
  assert.equal(
    expandCalendars(
      [
        {
          id: "x",
          name: "X",
          content: mergeCalendar(first, second, false),
          importedAt: 0,
        },
      ],
      [],
      from,
      to,
    ).events.length,
    2,
  );
  assert.equal(
    expandCalendars(
      [
        {
          id: "x",
          name: "X",
          content: compareCalendar(second, [first]),
          importedAt: 0,
        },
      ],
      [],
      from,
      to,
    ).events.length,
    0,
  );
});
test("imported event editing and deletion affect only its local source and retain recurrence", () => {
  let c = newDashboard();
  c.calendars = [
    { id: "x", name: "X", content: activityICS(a), importedAt: 0 },
  ];
  const event = expandCalendars(c.calendars, [], from, to).events[0];
  c = changeEvent(c, event, { ...a, title: "Edited", recurrence: undefined });
  assert.equal(expandCalendars(c.calendars, [], from, to).events.length, 3);
  c = changeEvent(c, event);
  assert.equal(expandCalendars(c.calendars, [], from, to).events.length, 0);
});

test("classification survives merging work and personal events in one calendar", () => {
  const work = categorizeCalendar(
    activityICS({ ...a, recurrence: "none" }),
    "work",
  );
  const personal = categorizeCalendar(
    activityICS({ ...a, id: "personal", title: "Dinner", recurrence: "none" }),
    "personal",
  );
  const content = mergeCalendar(work, personal, false);
  const result = expandCalendars(
    [{ id: "x", name: "Mixed", category: "work", content, importedAt: 0 }],
    [],
    from,
    to,
  );
  assert.deepEqual(result.events.map((e) => [e.title, e.category]).sort(), [
    ["Dinner", "personal"],
    ["Weekly review", "work"],
  ]);
  const repeated = expandCalendars(
    [],
    [{ ...a, category: "personal" }],
    from,
    to,
  );
  assert.ok(repeated.events.every((e) => e.category === "personal"));
});
