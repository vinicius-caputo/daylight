import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assignWidget,
  layouts,
  newDashboard,
  parseDashboard,
  parseTagConfig,
  slotAssignments,
  taskTitleParts,
} from "../src/dashboard.ts";
test("all presets have valid areas and one instance of each default widget", () => {
  assert.equal(layouts.length, 24);
  for (const preset of layouts) {
    assert.deepEqual(
      [...new Set(preset.areas.join(" ").split(" "))].sort(),
      [...preset.slots].sort(),
    );
    const assigned = preset.defaults.filter(Boolean);
    assert.equal(new Set(assigned).size, assigned.length);
    const cells = preset.areas.map((row) => row.split(" "));
    for (const slot of preset.slots) {
      const positions = cells.flatMap((row, y) =>
        row.flatMap((s, x) => (s === slot ? [[x, y]] : [])),
      );
      const xs = positions.map((p) => p[0]),
        ys = positions.map((p) => p[1]);
      assert.equal(
        positions.length,
        (Math.max(...xs) - Math.min(...xs) + 1) *
          (Math.max(...ys) - Math.min(...ys) + 1),
        `${preset.id}/${slot} must be rectangular`,
      );
    }
    const config = newDashboard();
    config.layout.preset = preset.id;
    assert.doesNotThrow(() => parseDashboard(config));
    assert.equal(
      Object.keys(slotAssignments(config)).length,
      preset.slots.length,
    );
  }
});
test("moving a visible widget swaps slots, preserving hidden data and other layout profiles", () => {
  let config = newDashboard();
  config.widgetData.notes = { text: "Keep me" };
  config = assignWidget(config, "a", "spotify");
  assert.deepEqual(slotAssignments(config), {
    a: "spotify",
    b: "todo",
    c: "discord",
  });
  config = { ...config, layout: { ...config.layout, preset: "grid" } };
  config = assignWidget(config, "a", "calendar");
  assert.deepEqual(slotAssignments(config), {
    a: "calendar",
    b: "spotify",
    c: "todo",
    d: "discord",
  });
  config = assignWidget(config, "c", null);
  assert.equal(slotAssignments(config).c, null);
  config = { ...config, layout: { ...config.layout, preset: "classic" } };
  assert.deepEqual(
    slotAssignments(parseDashboard(JSON.parse(JSON.stringify(config)))),
    { a: "spotify", b: "todo", c: "discord" },
  );
  assert.deepEqual(config.widgetData.notes, { text: "Keep me" });
});
test("five-slot classic keeps two spaces below the first widget and saves the fifth slot", () => {
  const preset = layouts.find((p) => p.id === "classic-five")!;
  assert.deepEqual(preset.areas, ["a a b b", "c d e e"]);
  let config = newDashboard();
  config.layout.preset = preset.id;
  assert.equal(Object.keys(slotAssignments(config)).length, 5);
  config = assignWidget(config, "d", "todo");
  assert.equal(slotAssignments(config).a, null);
  assert.equal(
    slotAssignments(parseDashboard(JSON.parse(JSON.stringify(config)))).d,
    "todo",
  );
});
test("partial and unavailable widget assignments do not create duplicate service instances", () => {
  const c = newDashboard();
  c.layout.assignments.classic = { b: "todo", c: "community-notes" };
  assert.deepEqual(slotAssignments(parseDashboard(c)), {
    a: null,
    b: "todo",
    c: "community-notes",
  });
  assert.throws(() => assignWidget(c, "no-slot", "todo"));
  c.layout.assignments.classic = { a: "spotify", b: "spotify" };
  assert.throws(() => parseDashboard(c));
});
test("aliases normalize without changing task text; unmatched brackets stay visible", () => {
  const config = parseTagConfig({
    version: 1,
    icons: [
      {
        aliases: [" PAGS ", "Team"],
        image: "C:/Icons/pags.png",
        label: "Work",
      },
    ],
  });
  const title = "[PAGS] Send [team] invoice [UNKNOWN]";
  const parts = taskTitleParts(title, config);
  assert.equal(parts.filter((p) => typeof p !== "string").length, 2);
  assert.deepEqual(
    parts.map((p) => (typeof p === "string" ? p : p.raw)).join(""),
    title,
  );
  assert.deepEqual(config.icons[0].aliases, ["pags", "team"]);
});
test("JSON supports HTTPS/local images and rejects ambiguous or executable image sources", () => {
  for (const image of [
    "https://example.com/icon.png",
    "C:\\Icons\\pags.jpg",
    "C:/Icons/pags.webp",
    "file:///C:/Icons/pags.png",
    "/tmp/pags.png",
    "/tag-icons/pags.svg",
  ])
    assert.doesNotThrow(() =>
      parseTagConfig({ version: 1, icons: [{ aliases: ["tag"], image }] }),
    );
  for (const image of [
    "javascript:alert(1)",
    "data:text/html,test",
    "http://example.com/x.png",
    "//server/share/p.png",
    "\\\\server\\share\\x.png",
    "https://user:pass@example.com/x.png",
    "./relative.png",
  ])
    assert.throws(() =>
      parseTagConfig({ version: 1, icons: [{ aliases: ["tag"], image }] }),
    );
  assert.throws(() =>
    parseTagConfig({
      version: 1,
      icons: [
        { aliases: ["PAGS", "pags"], image: "https://example.com/icon.png" },
      ],
    }),
  );
});
test("invalid documents are rejected without changing the caller data", () => {
  const c = newDashboard();
  c.calendars = [{ id: "a", name: "Work", content: "original", importedAt: 0 }];
  const saved = JSON.stringify(c);
  const invalid = JSON.parse(saved);
  invalid.activities = [
    {
      id: "bad",
      title: "Task",
      start: "2026-12-02T10:00:00Z",
      end: "2026-12-02T09:00:00Z",
      allDay: false,
    },
  ];
  assert.throws(() => parseDashboard(invalid));
  assert.equal(JSON.stringify(c), saved);
});
