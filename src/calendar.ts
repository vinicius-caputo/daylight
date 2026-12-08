import ICAL from "ical.js";
import { Unzip, UnzipInflate } from "fflate";
import type { CalendarSource, LocalActivity } from "./dashboard.ts";
import { activityICS } from "./calendar-edit.ts";

export interface CalendarEvent {
  category?: "work" | "personal";
  id: string;
  uid: string;
  sourceId: string;
  sourceName: string;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
  description: string;
  link: string | null;
  busy?: boolean;
}
export interface CalendarResult {
  events: CalendarEvent[];
  warnings: string[];
}
const MAX_ICS = 2 * 1024 * 1024;
function safeLink(value: string): string | null {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
function registerZones(component: InstanceType<typeof ICAL.Component>) {
  for (const zone of component.getAllSubcomponents("vtimezone"))
    ICAL.TimezoneService.register(zone);
  const walk = (c: InstanceType<typeof ICAL.Component>) => {
    for (const prop of c.getAllProperties()) {
      const id = prop.getParameter("tzid");
      if (!id || ICAL.TimezoneService.has(id)) continue;
      // Some Google/Outlook exports omit VTIMEZONE for standard IANA identifiers.
      let formatter: Intl.DateTimeFormat;
      try {
        formatter = new Intl.DateTimeFormat("en-CA", {
          timeZone: id,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hourCycle: "h23",
        });
      } catch {
        throw Error(
          `Unknown time zone: ${id}. Export this calendar with time zone definitions.`,
        );
      }
      const zone = new ICAL.Timezone({ tzid: id });
      zone.utcOffset = (time) => {
        const wall = Date.UTC(
          time.year,
          time.month - 1,
          time.day,
          time.hour,
          time.minute,
          time.second,
        );
        let guess = wall,
          offset = 0;
        for (let i = 0; i < 3; i++) {
          const p = Object.fromEntries(
            formatter
              .formatToParts(new Date(guess))
              .map((p) => [p.type, p.value]),
          );
          offset =
            (Date.UTC(
              +p.year,
              +p.month - 1,
              +p.day,
              +p.hour,
              +p.minute,
              +p.second,
            ) -
              guess) /
            1000;
          const next = wall - offset * 1000;
          if (next === guess) break;
          guess = next;
        }
        return offset;
      };
      ICAL.TimezoneService.register(zone);
    }
    c.getAllSubcomponents().forEach(walk);
  };
  walk(component);
}
function calendarComponent(content: string) {
  if (content.length > MAX_ICS || !/^\s*BEGIN:VCALENDAR\s*$/im.test(content))
    throw Error("Expected an iCalendar (.ics) file, up to 2 MB.");
  const c = new ICAL.Component(ICAL.parse(content.replace(/^\uFEFF/, "")));
  if (c.name !== "vcalendar") throw Error("This file is not a calendar.");
  if (c.getAllSubcomponents("vevent").length > 10000)
    throw Error("Calendar has more than 10,000 events.");
  return c;
}
export function validateCalendar(content: string): {
  name: string;
  count: number;
} {
  const c = calendarComponent(content);
  return {
    name: String(c.getFirstPropertyValue("x-wr-calname") || "").slice(0, 120),
    count: c.getAllSubcomponents("vevent").length,
  };
}
export function expandCalendars(
  sources: CalendarSource[],
  activities: LocalActivity[],
  from: number,
  to: number,
): CalendarResult {
  const events: CalendarEvent[] = [],
    warnings: string[] = [];
  const deadline = Date.now() + 1500;
  let steps = 0;
  for (const source of sources) {
    try {
      ICAL.TimezoneService.reset();
      const c = calendarComponent(source.content);
      registerZones(c);
      const byUid = new Map<string, InstanceType<typeof ICAL.Component>[]>();
      for (const item of c.getAllSubcomponents("vevent")) {
        const uid = String(item.getFirstPropertyValue("uid") || "");
        if (!uid) {
          warnings.push(`${source.name}: skipped an event without a UID.`);
          continue;
        }
        const list = byUid.get(uid) || [];
        list.push(item);
        byUid.set(uid, list);
      }
      const seen = new Set<string>();
      const add = (
        item: InstanceType<typeof ICAL.Event>,
        start: InstanceType<typeof ICAL.Event>["startDate"],
        end: InstanceType<typeof ICAL.Event>["startDate"],
        key: string,
      ) => {
        if (
          String(
            item.component.getFirstPropertyValue("status"),
          ).toUpperCase() === "CANCELLED" ||
          seen.has(key)
        )
          return;
        const begin = start.toJSDate().getTime(),
          finish = end.toJSDate().getTime();
        if (
          !Number.isFinite(begin) ||
          !Number.isFinite(finish) ||
          finish < begin
        )
          throw Error("An event has an invalid date.");
        if (begin >= to || (finish > begin ? finish <= from : begin < from))
          return;
        seen.add(key);
        const location = String(
            item.component.getFirstPropertyValue("location") || "",
          ),
          description = String(
            item.component.getFirstPropertyValue("description") || "",
          );
        const candidates = [
          String(item.component.getFirstPropertyValue("url") || ""),
          ...`${location} ${description}`.matchAll(/https?:\/\/[^\s<>"\)]+/g),
        ].map((v) => (typeof v === "string" ? v : v[0]));
        events.push({
          id: `${source.id}:${key}`,
          uid: item.uid,
          sourceId: source.id,
          sourceName: source.name,
          category:
            item.component.getFirstPropertyValue("x-daylight-category") ===
            "personal"
              ? "personal"
              : item.component.getFirstPropertyValue("x-daylight-category") ===
                  "work"
                ? "work"
                : source.category || "work",
          title: item.summary || "Untitled event",
          start: begin,
          end: finish,
          allDay: start.isDate,
          busy:
            String(
              item.component.getFirstPropertyValue("transp") || "",
            ).toUpperCase() !== "TRANSPARENT",
          location: location.slice(0, 1000),
          description: description.slice(0, 4000),
          link: candidates.map(safeLink).find(Boolean) || null,
        });
        if (events.length > 6000)
          throw Error(
            "Calendar preview limit reached. Use a smaller calendar export.",
          );
      };
      for (const [uid, components] of byUid) {
        if (Date.now() > deadline)
          throw Error(
            "Calendar preview time limit reached. Use a smaller export.",
          );
        const revision = (c: InstanceType<typeof ICAL.Component>) =>
          Number(c.getFirstPropertyValue("sequence") || 0);
        const masters = components
          .filter((i) => !i.hasProperty("recurrence-id"))
          .sort((a, b) => revision(b) - revision(a));
        const exceptionMap = new Map<
          string,
          InstanceType<typeof ICAL.Component>
        >();
        for (const item of components.filter((i) =>
          i.hasProperty("recurrence-id"),
        )) {
          const key = String(item.getFirstPropertyValue("recurrence-id"));
          if (
            !exceptionMap.has(key) ||
            revision(item) >= revision(exceptionMap.get(key)!)
          )
            exceptionMap.set(key, item);
        }
        const exceptions = [...exceptionMap.values()];
        const cancelled = (item: InstanceType<typeof ICAL.Component>) =>
          String(item.getFirstPropertyValue("status")).toUpperCase() ===
          "CANCELLED";
        const cancelledStarts = new Set(
          exceptions
            .filter(cancelled)
            .map((item) =>
              (
                item.getFirstPropertyValue("recurrence-id") as InstanceType<
                  typeof ICAL.Event
                >["startDate"]
              )
                .toJSDate()
                .getTime(),
            ),
        );
        if (!masters.length) {
          for (const ex of exceptions) {
            const e = new ICAL.Event(ex, { exceptions: [] });
            if (ex.hasProperty("dtstart"))
              add(
                e,
                e.startDate,
                e.endDate,
                `${uid}:${ex.getFirstPropertyValue("recurrence-id")}`,
              );
          }
          continue;
        }
        const master = masters[0];
        if (
          String(master.getFirstPropertyValue("status")).toUpperCase() ===
          "CANCELLED"
        )
          continue;
        const event = new ICAL.Event(master, {
          exceptions: exceptions.filter((item) => !cancelled(item)),
          strictExceptions: true,
        });
        if (!master.hasProperty("dtstart"))
          throw Error("An event is missing its start date.");
        if (!event.isRecurring()) {
          add(event, event.startDate, event.endDate, uid);
          continue;
        }
        const iterator = event.iterator();
        let occurrence = iterator.next();
        while (occurrence) {
          if (++steps > 80000 || Date.now() > deadline)
            throw Error(
              "Recurrence preview limit reached. Some events are not shown.",
            );
          if (occurrence.toJSDate().getTime() >= to) break;
          if (!cancelledStarts.has(occurrence.toJSDate().getTime())) {
            const details = event.getOccurrenceDetails(occurrence);
            add(
              details.item,
              details.startDate,
              details.endDate,
              `${uid}:${occurrence.toString()}`,
            );
          }
          occurrence = iterator.next();
        }
        // Exceptions can move an occurrence from beyond the preview into it.
        for (const ex of exceptions)
          if (ex.hasProperty("dtstart")) {
            const e = new ICAL.Event(ex, { exceptions: [] });
            add(
              e,
              e.startDate,
              e.endDate,
              `${uid}:${ex.getFirstPropertyValue("recurrence-id")}`,
            );
          }
      }
    } catch (error) {
      warnings.push(
        `${source.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  for (const a of activities) {
    if (a.recurrence && a.recurrence !== "none") {
      const recurring = expandCalendars(
        [
          {
            id: "local",
            name: "My activities",
            content: activityICS(a),
            category: a.category || "personal",
            importedAt: 0,
          },
        ],
        [],
        from,
        to,
      );
      events.push(...recurring.events);
      warnings.push(...recurring.warnings);
      if (events.length > 6000) {
        warnings.push("Local recurrence preview limit reached.");
        break;
      }
      continue;
    }
    const start = Date.parse(a.start),
      end = Date.parse(a.end);
    if (start < to && end > from)
      events.push({
        id: a.id,
        uid: a.id,
        sourceId: "local",
        sourceName: "My activities",
        category: a.category || "personal",
        title: a.title,
        start,
        end,
        allDay: a.allDay,
        busy: true,
        location: "",
        description: "",
        link: null,
      });
  }
  events.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
  return { events, warnings: [...new Set(warnings)] };
}
export async function readCalendarFiles(
  files: File[],
): Promise<{ name: string; content: string }[]> {
  const entries: { name: string; content: string }[] = [];
  let total = 0;
  const append = (name: string, bytes: Uint8Array) => {
    total += bytes.length;
    if (
      bytes.length > MAX_ICS ||
      total > 8 * 1024 * 1024 ||
      entries.length >= 8
    )
      throw Error("Import up to 8 calendars, 2 MB each (8 MB total).");
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = validateCalendar(content);
    entries.push({
      name:
        parsed.name ||
        name
          .replace(/^.*[\\/]/, "")
          .replace(/\.ics$/i, "")
          .slice(0, 120),
      content,
    });
  };
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024)
      throw Error("Calendar import file exceeds 10 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.ics$/i.test(file.name)) append(file.name, bytes);
    else if (/\.zip$/i.test(file.name)) {
      let failure: Error | null = null,
        seen = 0;
      const unzip = new Unzip((entry) => {
        if (++seen > 1000) throw Error("This ZIP contains too many files.");
        if (!/\.ics$/i.test(entry.name) || /\/$/.test(entry.name)) return;
        if ((entry.originalSize || 0) > MAX_ICS)
          throw Error("An archived calendar exceeds 2 MB.");
        const chunks: Uint8Array[] = [];
        let length = 0;
        entry.ondata = (err, data, final) => {
          if (failure) return;
          if (err) {
            failure = err;
            entry.terminate();
            return;
          }
          length += data.length;
          if (length > MAX_ICS || total + length > 8 * 1024 * 1024) {
            failure = Error("Calendar ZIP exceeds the import size limit.");
            entry.terminate();
            return;
          }
          chunks.push(data);
          if (final) {
            const all = new Uint8Array(length);
            let offset = 0;
            chunks.forEach((chunk) => {
              all.set(chunk, offset);
              offset += chunk.length;
            });
            try {
              append(entry.name, all);
            } catch (e) {
              failure = e instanceof Error ? e : Error(String(e));
            }
          }
        };
        entry.start();
      });
      unzip.register(UnzipInflate);
      // Small input chunks bound allocations even for highly compressed entries.
      for (let i = 0; i < bytes.length; i += 1024) {
        unzip.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
        if (failure) throw failure;
      }
    } else throw Error("Choose an .ics file or a Google Calendar .zip export.");
  }
  if (!entries.length)
    throw Error("No .ics calendars were found in this import.");
  return entries;
}
