import defaultIcons from "./config/task-icons.json" with { type: "json" };

export interface TagIcon {
  aliases: string[];
  image: string;
  label?: string;
}
export interface TagConfig {
  version: 1;
  icons: TagIcon[];
}
export interface CalendarSource {
  category?: "work" | "personal";
  id: string;
  name: string;
  content: string;
  importedAt: number;
}
export interface LocalActivity {
  category?: "work" | "personal";
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  recurrence?: "none" | "daily" | "weekly" | "monthly";
  until?: string;
}
export interface LayoutPreset {
  id: string;
  name: string;
  areas: string[];
  columns: string;
  slots: string[];
  defaults: (string | null)[];
}
export const layouts: LayoutPreset[] = [
  {
    id: "focus-wider-first",
    name: "Wider focus + tall + 2 right",
    areas: ["a b c", "a b d"],
    columns: "1.65fr 1fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "todo", "spotify", "discord"],
  },
  {
    id: "focus-wider-tall",
    name: "Focus + wider tall + 2 right",
    areas: ["a b c", "a b d"],
    columns: "1.25fr 1.4fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "todo", "spotify", "discord"],
  },
  {
    id: "focus-middle-two",
    name: "Focus + 2 middle + tall",
    areas: ["a b d", "a c d"],
    columns: "1.25fr 1.4fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "spotify", "todo", "discord"],
  },
  {
    id: "focus-middle-tall",
    name: "Focus + tall + 2 right",
    areas: ["a b c", "a b d"],
    columns: "1.25fr 1fr 1.4fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "todo", "spotify", "discord"],
  },
  {
    id: "focus-three",
    name: "Focus + 3",
    areas: ["a b", "a c", "a d"],
    columns: "1.65fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "spotify", "todo", "discord"],
  },
  {
    id: "focus-three-mirror",
    name: "Focus + 3 reversed",
    areas: ["b a", "c a", "d a"],
    columns: "1fr 1.65fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "spotify", "todo", "discord"],
  },
  {
    id: "focus-three-below",
    name: "Focus + 3 below",
    areas: ["a a a", "b c d"],
    columns: "repeat(3,minmax(0,1fr))",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "spotify", "todo", "discord"],
  },
  {
    id: "focus-three-above",
    name: "Focus + 3 above",
    areas: ["b c d", "a a a"],
    columns: "repeat(3,minmax(0,1fr))",
    slots: ["a", "b", "c", "d"],
    defaults: ["calendar", "spotify", "todo", "discord"],
  },
  {
    id: "three-columns",
    name: "Three columns",
    areas: ["a b c"],
    columns: "1.2fr 1fr 1fr",
    slots: ["a", "b", "c"],
    defaults: ["todo", "calendar", "discord"],
  },
  {
    id: "three-rows",
    name: "Three rows",
    areas: ["a", "b", "c"],
    columns: "1fr",
    slots: ["a", "b", "c"],
    defaults: ["todo", "spotify", "discord"],
  },
  {
    id: "six-wide",
    name: "Six wide tiles",
    areas: ["a b", "c d", "e f"],
    columns: "1fr 1fr",
    slots: ["a", "b", "c", "d", "e", "f"],
    defaults: ["todo", "spotify", "calendar", "discord", null, null],
  },
  {
    id: "six-equal",
    name: "Six equal tiles",
    areas: ["a b c", "d e f"],
    columns: "repeat(3,minmax(0,1fr))",
    slots: ["a", "b", "c", "d", "e", "f"],
    defaults: ["todo", "spotify", "calendar", "discord", null, null],
  },
  {
    id: "classic",
    name: "Classic",
    areas: ["a b", "a c"],
    columns: "1.5fr 1fr",
    slots: ["a", "b", "c"],
    defaults: ["todo", "spotify", "discord"],
  },
  {
    id: "daylight",
    name: "Daily overview",
    areas: ["a b", "c d"],
    columns: "1.5fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["todo", "spotify", "calendar", "discord"],
  },
  {
    id: "mirror",
    name: "Classic reversed",
    areas: ["b a", "c a"],
    columns: "1fr 1.5fr",
    slots: ["a", "b", "c"],
    defaults: ["todo", "spotify", "discord"],
  },
  {
    id: "wide-top",
    name: "Wide top",
    areas: ["a a", "b c"],
    columns: "1fr 1fr",
    slots: ["a", "b", "c"],
    defaults: ["todo", "spotify", "discord"],
  },
  {
    id: "wide-bottom",
    name: "Wide bottom",
    areas: ["b c", "a a"],
    columns: "1fr 1fr",
    slots: ["a", "b", "c"],
    defaults: ["calendar", "spotify", "discord"],
  },
  {
    id: "grid",
    name: "Four equal",
    areas: ["a b", "c d"],
    columns: "1fr 1fr",
    slots: ["a", "b", "c", "d"],
    defaults: ["todo", "spotify", "calendar", "discord"],
  },
  {
    id: "classic-five",
    name: "Classic five",
    areas: ["a a b b", "c d e e"],
    columns: "0.75fr 0.75fr 0.5fr 0.5fr",
    slots: ["a", "b", "c", "d", "e"],
    defaults: ["todo", "spotify", "calendar", null, "discord"],
  },
  {
    id: "five-focus",
    name: "Focus + four",
    areas: ["a b c", "a d e"],
    columns: "1.3fr 1fr 1fr",
    slots: ["a", "b", "c", "d", "e"],
    defaults: ["todo", "spotify", "calendar", "discord", null],
  },
  {
    id: "five-tiles",
    name: "Three above two",
    areas: ["a a b b c c", "d d d e e e"],
    columns: "repeat(6,minmax(0,1fr))",
    slots: ["a", "b", "c", "d", "e"],
    defaults: ["spotify", "calendar", null, "todo", "discord"],
  },
  {
    id: "columns",
    name: "Two columns",
    areas: ["a b"],
    columns: "1fr 1fr",
    slots: ["a", "b"],
    defaults: ["todo", "calendar"],
  },
  {
    id: "rows",
    name: "Two rows",
    areas: ["a", "b"],
    columns: "1fr",
    slots: ["a", "b"],
    defaults: ["spotify", "discord"],
  },
  {
    id: "focus",
    name: "Focus",
    areas: ["a"],
    columns: "1fr",
    slots: ["a"],
    defaults: ["todo"],
  },
];
export interface DashboardConfig {
  version: 1;
  layout: {
    preset: string;
    assignments: Record<string, Record<string, string | null>>;
  };
  tags: TagConfig;
  calendars: CalendarSource[];
  activities: LocalActivity[];
  widgetData: Record<string, unknown>;
}
export const aliasKey = (value: string) =>
  value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
export function imageKind(image: string): "web" | "asset" | "local" | null {
  if (/^https:\/\//i.test(image)) {
    try {
      const u = new URL(image);
      return u.username || u.password ? null : "web";
    } catch {
      return null;
    }
  }
  if (/^\/tag-icons\/[a-zA-Z0-9._/-]+$/.test(image) && !image.includes(".."))
    return "asset";
  // Local drive paths on Windows, or absolute POSIX paths (development).
  if (
    /^[a-zA-Z]:[\\/]/.test(image) ||
    /^\/(?!\/)/.test(image) ||
    /^file:\/\/\/(?:[a-z]:\/|[^/])/i.test(image)
  )
    return "local";
  return null;
}
export function parseTagConfig(value: unknown): TagConfig {
  const v = value as TagConfig;
  if (!v || v.version !== 1 || !Array.isArray(v.icons) || v.icons.length > 100)
    throw Error(
      "Expected a version 1 JSON file with an icons array (up to 100).",
    );
  const seen = new Set<string>();
  return {
    version: 1,
    icons: v.icons.map((icon) => {
      if (
        !icon ||
        !Array.isArray(icon.aliases) ||
        !icon.aliases.length ||
        icon.aliases.length > 20 ||
        typeof icon.image !== "string" ||
        icon.image.length > 2048 ||
        !imageKind(icon.image) ||
        (icon.label !== undefined &&
          (typeof icon.label !== "string" || icon.label.length > 100))
      )
        throw Error(
          "Each icon needs aliases and an HTTPS image URL or an absolute local image path.",
        );
      const aliases = icon.aliases.map((alias) => {
        if (
          typeof alias !== "string" ||
          !aliasKey(alias) ||
          alias.length > 60 ||
          /[\[\]\r\n]/.test(alias)
        )
          throw Error("Invalid tag alias.");
        const key = aliasKey(alias);
        if (seen.has(key)) throw Error(`Duplicate alias: ${key}`);
        seen.add(key);
        return key;
      });
      return {
        aliases,
        image: icon.image,
        ...(icon.label ? { label: icon.label } : {}),
      };
    }),
  };
}
export function newDashboard(): DashboardConfig {
  return {
    version: 1,
    layout: { preset: "classic", assignments: {} },
    tags: parseTagConfig(defaultIcons),
    calendars: [],
    activities: [],
    widgetData: {},
  };
}
export function parseDashboard(value: unknown): DashboardConfig {
  if (value == null) return newDashboard();
  const v = value as DashboardConfig;
  if (
    v.version !== 1 ||
    !v.layout ||
    !layouts.some((p) => p.id === v.layout.preset) ||
    !v.layout.assignments ||
    typeof v.layout.assignments !== "object" ||
    Array.isArray(v.layout.assignments) ||
    !Array.isArray(v.calendars) ||
    v.calendars.length > 8 ||
    !Array.isArray(v.activities) ||
    v.activities.length > 1000 ||
    JSON.stringify(v).length > 16 * 1024 * 1024
  )
    throw Error("Saved dashboard could not be read. It has been preserved.");
  for (const [id, slots] of Object.entries(v.layout.assignments)) {
    if (
      !layouts.some((p) => p.id === id) ||
      !slots ||
      Array.isArray(slots) ||
      typeof slots !== "object"
    )
      throw Error("Invalid saved layout.");
    const ids = new Set<string>();
    for (const [slot, widget] of Object.entries(slots)) {
      if (
        !layouts.find((p) => p.id === id)!.slots.includes(slot) ||
        (widget !== null &&
          (typeof widget !== "string" ||
            !/^[a-z][a-z0-9-]{0,49}$/.test(widget) ||
            ids.has(widget)))
      )
        throw Error("Invalid widget assignment.");
      if (widget) ids.add(widget);
    }
  }
  const sourceIds = new Set<string>();
  for (const s of v.calendars) {
    if (
      !s ||
      (s.category !== undefined &&
        !["work", "personal"].includes(s.category)) ||
      typeof s.id !== "string" ||
      s.id.length > 100 ||
      sourceIds.has(s.id) ||
      typeof s.name !== "string" ||
      !s.name.trim() ||
      s.name.length > 120 ||
      typeof s.content !== "string" ||
      s.content.length > 2 * 1024 * 1024 ||
      !Number.isFinite(s.importedAt)
    )
      throw Error("Invalid saved calendar.");
    sourceIds.add(s.id);
  }
  for (const a of v.activities)
    if (
      !a ||
      (a.category !== undefined &&
        !["work", "personal"].includes(a.category)) ||
      (a.recurrence !== undefined &&
        !["none", "daily", "weekly", "monthly"].includes(a.recurrence)) ||
      (a.until !== undefined &&
        a.until !== "" &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(a.until) ||
          !Number.isFinite(Date.parse(a.until)))) ||
      typeof a.id !== "string" ||
      typeof a.title !== "string" ||
      !a.title.trim() ||
      a.title.length > 240 ||
      typeof a.start !== "string" ||
      typeof a.end !== "string" ||
      !Number.isFinite(Date.parse(a.start)) ||
      !(Date.parse(a.end) > Date.parse(a.start)) ||
      typeof a.allDay !== "boolean"
    )
      throw Error("Invalid activity.");
  if (
    v.widgetData !== undefined &&
    (!v.widgetData ||
      typeof v.widgetData !== "object" ||
      Array.isArray(v.widgetData) ||
      Object.keys(v.widgetData).some(
        (key) => !/^[a-z][a-z0-9-]{0,49}$/.test(key),
      ))
  )
    throw Error("Invalid saved widget data.");
  return { ...v, tags: parseTagConfig(v.tags), widgetData: v.widgetData || {} };
}
export function slotAssignments(
  config: DashboardConfig,
  preset = config.layout.preset,
) {
  const p = layouts.find((p) => p.id === preset)!;
  const saved = config.layout.assignments[preset] || {},
    used = new Set(Object.values(saved).filter(Boolean));
  return Object.fromEntries(
    p.slots.map((slot, i) => {
      if (saved[slot] !== undefined) return [slot, saved[slot]];
      const fallback = p.defaults[i];
      if (!fallback || used.has(fallback)) return [slot, null];
      used.add(fallback);
      return [slot, fallback];
    }),
  );
}
export function assignWidget(
  config: DashboardConfig,
  slot: string,
  widget: string | null,
): DashboardConfig {
  const p = layouts.find((p) => p.id === config.layout.preset)!;
  if (!p.slots.includes(slot)) throw Error("Unknown layout slot.");
  const slots = slotAssignments(config),
    previous = slots[slot];
  const other =
    widget && Object.keys(slots).find((s) => s !== slot && slots[s] === widget);
  if (other) slots[other] = previous;
  slots[slot] = widget;
  return {
    ...config,
    layout: {
      ...config.layout,
      assignments: { ...config.layout.assignments, [p.id]: slots },
    },
  };
}
export function taskTitleParts(
  title: string,
  config: TagConfig,
): (string | { raw: string; icon: TagIcon })[] {
  const map = new Map(
    config.icons.flatMap((icon) =>
      icon.aliases.map((alias) => [aliasKey(alias), icon] as const),
    ),
  );
  return title
    .split(/(\[[^\[\]\r\n]+\])/g)
    .filter(Boolean)
    .map((part) => {
      const icon =
        part.startsWith("[") && part.endsWith("]")
          ? map.get(aliasKey(part.slice(1, -1)))
          : undefined;
      return icon ? { raw: part, icon } : part;
    });
}
