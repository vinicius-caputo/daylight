import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Render the real production UI with fictional, offline data. No personal profiles,
// credentials, remote service pages or Windows power settings are accessed.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "docs/screenshots");
const dist = path.join(root, "dist");
const origin = "http://daylight.test";
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1024, height: 600 },
    deviceScaleFactor: 1,
    hasTouch: true,
    locale: "en-US",
    timezoneId: "America/Sao_Paulo",
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const target = path.resolve(
      dist,
      "." +
        decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname),
    );
    if (!target.startsWith(dist + path.sep)) return route.abort();
    const types = {
      ".js": "text/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".png": "image/png",
      ".svg": "image/svg+xml",
      ".json": "application/json",
    };
    try {
      await route.fulfill({
        contentType: types[path.extname(target)] || "application/octet-stream",
        body: await readFile(target),
      });
    } catch {
      await route.fulfill({ status: 404, body: "Not found" });
    }
  });
  await context.addInitScript(() => {
    const fixed = Date.parse("2026-12-08T13:15:00Z"),
      OriginalDate = Date;
    window.Date = class extends OriginalDate {
      constructor(...args) {
        super(...(args.length ? args : [fixed]));
      }
      static now() {
        return fixed;
      }
    };
    const config = {
      version: 1,
      layout: { preset: "focus-wider-first", assignments: {} },
      tags: { version: 1, icons: [] },
      calendars: [],
      widgetData: {},
      activities: [
        {
          id: "review",
          title: "Weekly product review",
          start: "2026-12-08T13:30:00Z",
          end: "2026-12-08T14:15:00Z",
          category: "work",
          allDay: false,
        },
        {
          id: "design",
          title: "Design catch-up",
          start: "2026-12-08T16:00:00Z",
          end: "2026-12-08T16:45:00Z",
          category: "work",
          allDay: false,
        },
        {
          id: "walk",
          title: "Afternoon walk",
          start: "2026-12-08T20:00:00Z",
          end: "2026-12-08T20:30:00Z",
          category: "personal",
          allDay: false,
        },
        {
          id: "plan",
          title: "Plan the next release",
          start: "2026-12-09T13:00:00Z",
          end: "2026-12-09T14:00:00Z",
          category: "work",
          allDay: false,
        },
        {
          id: "read",
          title: "Reading time",
          start: "2026-12-10T18:00:00Z",
          end: "2026-12-10T19:00:00Z",
          category: "personal",
          allDay: false,
        },
      ],
    };
    let tasks = [
      {
        id: "one",
        title: "Review the new dashboard",
        due: "2026-12-08",
        completed: true,
        createdAt: 1,
      },
      {
        id: "two",
        title: "Finish the calendar layout",
        due: "2026-12-08",
        completed: false,
        createdAt: 2,
      },
      {
        id: "three",
        title: "Plan tomorrow",
        due: "2026-12-08",
        completed: false,
        createdAt: 3,
      },
      {
        id: "four",
        title: "Share the next release",
        due: "2026-12-09",
        completed: false,
        createdAt: 4,
      },
    ];
    const service = {
      created: true,
      loaded: true,
      loading: false,
      error: null,
      audible: false,
      title: "",
      media: null,
      mediaStatus: "",
      voice: null,
      audio: null,
      notifications: null,
    };
    const services = {
      active: null,
      spotify: {
        ...service,
        media: {
          title: "A little more daylight",
          artist: "Demo artist",
          album: "Focus session",
          artwork: "/daylight.png",
          playing: true,
          source: "system",
          canPlayPause: true,
          canNext: true,
          canPrevious: true,
        },
      },
      discord: {
        ...service,
        voice: {
          channel: "Creative corner",
          members: [
            {
              id: "alex",
              name: "Alex",
              avatar: null,
              speaking: true,
              muted: false,
              deafened: false,
            },
            {
              id: "sam",
              name: "Sam",
              avatar: null,
              speaking: false,
              muted: false,
              deafened: false,
            },
            {
              id: "jules",
              name: "Jules",
              avatar: null,
              speaking: false,
              muted: true,
              deafened: false,
            },
          ],
        },
        audio: {
          microphoneMuted: false,
          deafened: false,
          canToggleMicrophone: true,
          canToggleAudio: true,
        },
        notifications: { unreadDirectMessages: true },
      },
    };
    let awake = false;
    window.daylight = {
      onServices: (callback) => {
        queueMicrotask(() => callback(services));
        return () => {};
      },
      invoke: async (command, args = {}) => {
        switch (command) {
          case "check_update":
            return null;
          case "load_tasks":
            return tasks;
          case "save_tasks":
            tasks = args.tasks;
            return;
          case "load_settings":
            return {
              fullscreen: false,
              ambientArtwork: true,
              progressEnabled: true,
            };
          case "load_dashboard":
            return JSON.parse(
              localStorage.getItem("daylight.dashboard.v1") ||
                JSON.stringify(config),
            );
          case "save_dashboard":
            localStorage.setItem(
              "daylight.dashboard.v1",
              JSON.stringify(args.config),
            );
            return;
          case "resolve_tag_images":
            return {};
          case "service_state":
            return services;
          case "get_keep_awake":
            return awake;
          case "set_keep_awake":
            awake = args.enabled;
            return awake;
          case "get_spotify_progress":
            return {
              title: "A little more daylight",
              artist: "Demo artist",
              source: "system",
              positionMs: 83000,
              durationMs: 225000,
              capturedAtMs: Date.now(),
              rate: 1,
              playing: true,
            };
          case "get_spotify_volume":
            return { percent: 65 };
          case "set_game_mode":
          case "focus_editor":
          case "save_settings":
            return;
          default:
            throw new Error("Unsupported screenshot command: " + command);
        }
      },
    };
  });
  const page = await context.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir(output, { recursive: true });
  await page.goto(origin);
  await page.getByText("A little more daylight", { exact: true }).waitFor();
  await page.getByText("Weekly product review", { exact: true }).waitFor();
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images].map((image) => image.decode().catch(() => {})),
    );
  });
  await page.screenshot({ path: path.join(output, "dashboard.png") });
  await page.locator(".calendar-card [data-widget-title]").click();
  await page.locator(".calendar-time-column").first().waitFor();
  await page.locator(".calendar-time-event").first().waitFor();
  await page.screenshot({ path: path.join(output, "calendar-week.png") });
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  await page.locator(".layout-choice").first().waitFor();
  await page.screenshot({ path: path.join(output, "layouts.png") });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Keep awake", exact: true }).click();
  const toast = page.getByRole("status");
  await toast.waitFor();
  assert.equal(
    await toast.evaluate((el) => el.classList.contains("glass")),
    false,
  );
  const bounds = await toast.boundingBox();
  assert.ok(bounds.y + bounds.height > 540 && bounds.y + bounds.height <= 576);
  await page.screenshot({ path: path.join(output, "keep-awake.png") });
  await toast.waitFor({ state: "hidden", timeout: 5000 });
  assert.deepEqual(errors, []);
  const readmePath = path.join(root, "README.md");
  const readme = await readFile(readmePath, "utf8");
  const gallery = `<!-- screenshots:start -->
![Daylight dashboard: calendar, tasks, Spotify and Discord](docs/screenshots/dashboard.png)

| Weekly calendar | Layout selection |
| --- | --- |
| ![Calendar week view with activities and free time](docs/screenshots/calendar-week.png) | ![Layout picker with previews and fixed action](docs/screenshots/layouts.png) |

![Opaque keep-awake notification near the bottom of the display](docs/screenshots/keep-awake.png)

Screenshots show the real interface at **1024 × 600**, populated with fictional demo data. Spotify/Discord data is simulated; these images do not show live accounts.
<!-- screenshots:end -->`;
  assert.match(
    readme,
    /<!-- screenshots:start -->[\s\S]*?<!-- screenshots:end -->/,
  );
  await writeFile(
    readmePath,
    readme.replace(
      /<!-- screenshots:start -->[\s\S]*?<!-- screenshots:end -->/,
      gallery,
    ),
  );
  console.log("Captured four screenshots and updated the README gallery.");
} finally {
  await browser.close();
}
