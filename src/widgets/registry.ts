import type { WidgetDefinition } from "./host";
const modules = import.meta.glob<{ default: WidgetDefinition }>(
  "./*/index.tsx",
  { eager: true },
);
export const widgets = Object.values(modules).map((module) => module.default);
const ids = new Set<string>();
for (const widget of widgets) {
  if (
    !/^[a-z][a-z0-9-]{0,49}$/.test(widget.id) ||
    ["dashboard", "tasks"].includes(widget.id) ||
    ids.has(widget.id) ||
    !widget.Component ||
    !widget.name
  )
    throw Error("Invalid or duplicate widget registration.");
  ids.add(widget.id);
}
export const widgetById = new Map(widgets.map((widget) => [widget.id, widget]));
