import assert from "node:assert/strict";
import { test } from "node:test";
import { zipSync, strToU8 } from "fflate";
import {
  expandCalendars,
  readCalendarFiles,
  validateCalendar,
} from "../src/calendar.ts";
const ics = (events: string, name = "Work") =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:${name}\r\n${events.replaceAll("\n", "\r\n")}\r\nEND:VCALENDAR`;
const event = (props: string) => `BEGIN:VEVENT\n${props}\nEND:VEVENT`;
const source = (content: string, id = "work") => ({
  id,
  name: id,
  content,
  importedAt: 0,
});
const from = Date.parse("2026-12-01T00:00:00Z"),
  to = Date.parse("2027-01-01T00:00:00Z");
test("imported transparent events are available and ordinary events block time", () => {
  const content = ics(
    event(
      "UID:available\nDTSTART:20261202T090000Z\nDTEND:20261202T100000Z\nTRANSP:TRANSPARENT\nSUMMARY:Available",
    ) +
      "\n" +
      event(
        "UID:busy\nDTSTART:20261202T100000Z\nDTEND:20261202T110000Z\nSUMMARY:Busy",
      ),
  );
  const result = expandCalendars([source(content)], [], from, to);
  assert.deepEqual(
    result.events.map((e) => [e.title, e.busy]),
    [
      ["Available", false],
      ["Busy", true],
    ],
  );
});
test("daily recurrence honors IANA timezone, exclusion and moved occurrence without duplicates", () => {
  const content = ics(
    event(
      "UID:series\nDTSTART;TZID=America/Sao_Paulo:20261201T090000\nDTEND;TZID=America/Sao_Paulo:20261201T100000\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE;TZID=America/Sao_Paulo:20261202T090000\nSUMMARY:Standup",
    ) +
      "\n" +
      event(
        "UID:series\nRECURRENCE-ID;TZID=America/Sao_Paulo:20261203T090000\nDTSTART;TZID=America/Sao_Paulo:20261203T110000\nDTEND;TZID=America/Sao_Paulo:20261203T120000\nSUMMARY:Moved",
      ),
  );
  const r = expandCalendars([source(content)], [], from, to);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(
    r.events.map((e) => [e.title, new Date(e.start).toISOString()]),
    [
      ["Standup", "2026-12-01T12:00:00.000Z"],
      ["Moved", "2026-12-03T14:00:00.000Z"],
      ["Standup", "2026-12-04T12:00:00.000Z"],
    ],
  );
});
test("cancelled recurrence exceptions suppress just that occurrence; unrelated series stay separate", () => {
  const content = ics(
    event(
      "UID:one\nDTSTART:20261201T090000Z\nDTEND:20261201T100000Z\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:Daily",
    ) +
      "\n" +
      event("UID:one\nRECURRENCE-ID:20261202T090000Z\nSTATUS:CANCELLED") +
      "\n" +
      event(
        "UID:other\nDTSTART:20261202T090000Z\nDTEND:20261202T100000Z\nSUMMARY:Other",
      ),
  );
  const r = expandCalendars([source(content)], [], from, to);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(
    r.events.map((e) => e.title),
    ["Daily", "Other", "Daily"],
  );
});
test("IANA daylight saving changes keep wall clock meeting time", () => {
  const c = ics(
    event(
      "UID:dst\nDTSTART;TZID=America/New_York:20261031T090000\nDTEND;TZID=America/New_York:20261031T100000\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:Local time",
    ),
  );
  const r = expandCalendars(
    [source(c)],
    [],
    Date.parse("2026-10-30"),
    Date.parse("2026-11-04"),
  );
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(
    r.events.map((e) => new Date(e.start).toISOString()),
    [
      "2026-10-31T13:00:00.000Z",
      "2026-11-01T14:00:00.000Z",
      "2026-11-02T14:00:00.000Z",
    ],
  );
});
test("embedded VTIMEZONE handles a custom Outlook zone", () => {
  const zone =
    "BEGIN:VTIMEZONE\nTZID:Custom Zone\nBEGIN:STANDARD\nDTSTART:19700101T000000\nTZOFFSETFROM:-0300\nTZOFFSETTO:-0300\nEND:STANDARD\nEND:VTIMEZONE";
  const r = expandCalendars(
    [
      source(
        ics(
          zone +
            "\n" +
            event(
              "UID:custom\nDTSTART;TZID=Custom Zone:20261201T090000\nDTEND;TZID=Custom Zone:20261201T100000\nSUMMARY:Custom",
            ),
        ),
      ),
    ],
    [],
    from,
    to,
  );
  assert.deepEqual(r.warnings, []);
  assert.equal(
    new Date(r.events[0].start).toISOString(),
    "2026-12-01T12:00:00.000Z",
  );
});
test("all-day end is exclusive; folded text and safe meeting links are preserved", () => {
  const c = ics(
    event(
      "UID:day\nDTSTART;VALUE=DATE:20261202\nDTEND;VALUE=DATE:20261203\nSUMMARY:Review the pro\n ject\nURL:javascript:alert(1)\nDESCRIPTION:Join https://teams.microsoft.com/l/meetup-join/abc",
    ),
  );
  const r = expandCalendars([source(c)], [], from, to);
  assert.equal(r.events[0].title, "Review the project");
  assert.equal(r.events[0].allDay, true);
  assert.equal(
    r.events[0].link,
    "https://teams.microsoft.com/l/meetup-join/abc",
  );
  assert.equal(new Date(r.events[0].end).getDate(), 3);
  assert.equal(
    expandCalendars([source(c)], [], new Date(2026, 11, 3).getTime(), to).events
      .length,
    0,
  );
});
test("unsupported zones report warnings and do not corrupt other imported calendars", () => {
  const bad = ics(
    event("UID:bad\nDTSTART;TZID=Unknown/Zone:20261202T090000\nSUMMARY:Bad"),
  );
  const good = ics(
    event(
      "UID:good\nDTSTART:20261202T090000Z\nDTEND:20261202T100000Z\nSUMMARY:Good",
    ),
  );
  const r = expandCalendars(
    [source(bad, "bad"), source(good, "good")],
    [],
    from,
    to,
  );
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].title, "Good");
  assert.match(r.warnings.join(" "), /Unknown time zone/);
});
test("local activities and imported events merge in time order", () => {
  const c = ics(
    event(
      "UID:one\nDTSTART:20261202T100000Z\nDTEND:20261202T110000Z\nSUMMARY:Meeting",
    ),
  );
  const r = expandCalendars(
    [source(c)],
    [
      {
        id: "activity",
        title: "Prepare",
        start: "2026-12-02T09:00:00Z",
        end: "2026-12-02T09:30:00Z",
        allDay: false,
      },
    ],
    from,
    to,
  );
  assert.deepEqual(
    r.events.map((e) => e.title),
    ["Prepare", "Meeting"],
  );
  assert.equal(r.events[0].sourceId, "local");
});
test("Google ZIP and multiple ICS imports read files without extracting to disk", async () => {
  const one = ics(
    event("UID:a\nDTSTART:20261202T100000Z\nSUMMARY:One"),
    "Personal",
  );
  const two = ics(
    event("UID:b\nDTSTART:20261203T100000Z\nSUMMARY:Two"),
    "Work",
  );
  const zip = zipSync({
    "nested/personal.ics": strToU8(one),
    "../../work.ics": strToU8(two),
    "readme.txt": strToU8("ignored"),
  });
  const files = await readCalendarFiles([new File([zip], "calendar.zip")]);
  assert.deepEqual(
    files.map((f) => f.name),
    ["Personal", "Work"],
  );
  assert.equal(validateCalendar(files[0].content).count, 1);
  assert.equal(
    (await readCalendarFiles([new File([one], "personal.ics")]))[0].name,
    "Personal",
  );
});
test("bad input and compressed oversize calendars are rejected", async () => {
  assert.throws(() => validateCalendar("<html>Not a calendar</html>"));
  await assert.rejects(() =>
    readCalendarFiles([new File(["invalid"], "broken.ics")]),
  );
  await assert.rejects(
    () =>
      readCalendarFiles([
        new File([zipSync({ "notes.txt": strToU8("nothing") })], "empty.zip"),
      ]),
    /No .ics/,
  );
  const oversized = zipSync({
    "large.ics": new Uint8Array(2 * 1024 * 1024 + 1),
  });
  await assert.rejects(
    () => readCalendarFiles([new File([oversized], "large.zip")]),
    /exceeds/,
  );
});
