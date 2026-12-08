import ICAL from "ical.js";
import type { DashboardConfig, LocalActivity } from "./dashboard";
import type { CalendarEvent } from "./calendar";
export function categorizeCalendar(
  content: string,
  category: "work" | "personal",
) {
  const root = new ICAL.Component(ICAL.parse(content));
  for (const event of root.getAllSubcomponents("vevent"))
    event.updatePropertyWithValue("x-daylight-category", category);
  return root.toString();
}
const escape = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
const stamp = (s: string) =>
  new Date(s)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z/, "Z");
const floating = (s: string) => {
  const d = new Date(s),
    pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};
export function activityICS(a: LocalActivity) {
  const date = (s: string) => {
    const d = new Date(s);
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  };
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${a.id}\r\nSUMMARY:${escape(a.title)}\r\nDTSTART${a.allDay ? ";VALUE=DATE:" + date(a.start) : ":" + (a.recurrence && a.recurrence !== "none" ? floating(a.start) : stamp(a.start))}\r\nDTEND${a.allDay ? ";VALUE=DATE:" + date(a.end) : ":" + (a.recurrence && a.recurrence !== "none" ? floating(a.end) : stamp(a.end))}\r\n${a.recurrence && a.recurrence !== "none" ? `RRULE:FREQ=${a.recurrence.toUpperCase()}${a.until ? ";UNTIL=" + a.until.replace(/-/g, "") + (a.allDay ? "" : "T235959") : ""}\r\n` : ""}END:VEVENT\r\nEND:VCALENDAR`;
}
export function changeEvent(
  c: DashboardConfig,
  event: CalendarEvent,
  replacement?: LocalActivity,
): DashboardConfig {
  if (event.sourceId === "local")
    return {
      ...c,
      activities: replacement
        ? c.activities.map((a) =>
            a.id === event.uid ? { ...replacement, id: a.id } : a,
          )
        : c.activities.filter((a) => a.id !== event.uid),
    };
  return {
    ...c,
    calendars: c.calendars.map((source) => {
      if (source.id !== event.sourceId) return source;
      const root = new ICAL.Component(ICAL.parse(source.content));
      const old = root
        .getAllSubcomponents("vevent")
        .find(
          (item) =>
            String(item.getFirstPropertyValue("uid")) === event.uid &&
            !item.hasProperty("recurrence-id"),
        );
      let rule = "";
      if (replacement && replacement.recurrence === undefined && old)
        rule = old
          .getAllProperties("rrule")
          .map((p) => p.toICALString())
          .join("\r\n");
      for (const item of root.getAllSubcomponents("vevent"))
        if (String(item.getFirstPropertyValue("uid")) === event.uid)
          root.removeSubcomponent(item);
      if (replacement) {
        let text = activityICS({ ...replacement, id: event.uid });
        const metadata = [
          event.busy===false?'TRANSP:TRANSPARENT':'',
          `X-DAYLIGHT-CATEGORY:${replacement.category || event.category || "work"}`,
          event.description ? `DESCRIPTION:${escape(event.description)}` : "",
          event.location ? `LOCATION:${escape(event.location)}` : "",
          event.link ? `URL:${event.link}` : "",
          rule,
        ]
          .filter(Boolean)
          .join("\r\n");
        if (metadata)
          text = text.replace("END:VEVENT", metadata + "\r\nEND:VEVENT");
        root.addSubcomponent(
          new ICAL.Component(ICAL.parse(text)).getAllSubcomponents("vevent")[0],
        );
      }
      return { ...source, content: root.toString() };
    }),
  };
}
export function mergeCalendar(
  existing: string,
  incoming: string,
  compare: boolean,
) {
  const root = new ICAL.Component(ICAL.parse(existing)),
    next = new ICAL.Component(ICAL.parse(incoming));
  for (const zone of next.getAllSubcomponents("vtimezone"))
    if (
      !root
        .getAllSubcomponents("vtimezone")
        .some(
          (z) =>
            z.getFirstPropertyValue("tzid") ===
            zone.getFirstPropertyValue("tzid"),
        )
    )
      root.addSubcomponent(zone);
  const signature = (item: InstanceType<typeof ICAL.Component>) =>
    JSON.stringify([
      String(item.getFirstPropertyValue("summary") || "")
        .normalize("NFKC")
        .trim()
        .toLowerCase(),
      String(item.getFirstPropertyValue("dtstart")),
      String(item.getFirstPropertyValue("dtend")),
      item.getAllProperties("dtstart").map((p) => p.getParameter("tzid") || ""),
      item.getAllProperties("rrule").map((p) => String(p.getFirstValue())),
      String(item.getFirstPropertyValue("recurrence-id") || ""),
    ]);
  const seen = new Set(root.getAllSubcomponents("vevent").map(signature)),
    uids = new Map<string, string>();
  for (const event of next.getAllSubcomponents("vevent")) {
    const key = signature(event);
    if (compare && seen.has(key)) continue;
    seen.add(key);
    const old = String(event.getFirstPropertyValue("uid"));
    let id = uids.get(old);
    if (!id) {
      id = crypto.randomUUID();
      uids.set(old, id);
    }
    // Preserve recurrence relationships while keeping explicitly added series separate.
    const json = event.toString().replace(/^UID:.*$/m, `UID:${id}`);
    root.addSubcomponent(
      new ICAL.Component(
        ICAL.parse(`BEGIN:VCALENDAR\r\n${json}\r\nEND:VCALENDAR`),
      ).getAllSubcomponents("vevent")[0],
    );
  }
  return root.toString();
}

export function compareCalendar(incoming: string, existing: string[]) {
  const root = new ICAL.Component(ICAL.parse(incoming));
  const key = (event: InstanceType<typeof ICAL.Component>) =>
    JSON.stringify([
      String(event.getFirstPropertyValue("summary") || "")
        .trim()
        .toLowerCase(),
      String(event.getFirstPropertyValue("dtstart")),
      String(event.getFirstPropertyValue("dtend")),
      event
        .getAllProperties("dtstart")
        .map((p) => p.getParameter("tzid") || ""),
      String(event.getFirstPropertyValue("rrule") || ""),
      String(event.getFirstPropertyValue("recurrence-id") || ""),
    ]);
  const seen = new Set(
    existing.flatMap((content) =>
      new ICAL.Component(ICAL.parse(content))
        .getAllSubcomponents("vevent")
        .map(key),
    ),
  );
  for (const event of root.getAllSubcomponents("vevent")) {
    const signature = key(event);
    if (seen.has(signature)) root.removeSubcomponent(event);
    else seen.add(signature);
  }
  return root.toString();
}
