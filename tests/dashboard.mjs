import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1024, height: 600 },
    hasTouch: true,
    locale: "en-US",
    timezoneId: "America/Sao_Paulo",
  });
  const base = "http://127.0.0.1:1421";
  await context.route(`${base}/**`, async (route) => {
    const file =
      new URL(route.request().url()).pathname.slice(1) || "index.html";
    try {
      await route.fulfill({
        status: 200,
        contentType: file.endsWith(".js")
          ? "text/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : "text/html",
        body: await readFile(new URL(`../dist/${file}`, import.meta.url)),
      });
    } catch {
      await route.fulfill({ status: 404, body: "Build first" });
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page
    .getByRole("button", { name: "New task", exact: true })
    .waitFor();
  const tasks = await page
    .getByRole("region", { name: "Tasks", exact: true })
    .boundingBox();
  const spotify = await page
    .getByRole("region", { name: "Spotify", exact: true })
    .boundingBox();
  const discord = await page
    .getByRole("region", { name: "Discord", exact: true })
    .boundingBox();
  assert.ok(tasks.x < spotify.x && spotify.y < discord.y);
  assert.ok(discord.y + discord.height <= 600);
  assert.equal(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight,
    ),
    false,
  );
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/dark-glass-dashboard.png" });
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.waitForFunction(() =>
    document.activeElement?.matches("input[data-autofocus]"),
  );
  await page.getByLabel("What would you like to do?").fill("Revisar meu dia");
  await page
    .getByRole("button", { name: "Add task", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Complete: Revisar meu dia", exact: true })
    .click();
  await page.reload();
  await page
    .getByRole("button", { name: "Reopen: Revisar meu dia", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Open Spotify", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .waitFor();
  const remote = await page.locator(".remote-surface").boundingBox();
  assert.ok(remote.y + remote.height <= 600);
  assert.equal(await page.locator("header .player-controls").count(), 0);
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open Discord", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: 1024×600 dark glass layout, touch task persistence, service navigation.",
  );
} finally {
  await browser?.close();
}
