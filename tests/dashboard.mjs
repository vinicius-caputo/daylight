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
  await page.getByRole("button", { name: "New task", exact: true }).waitFor();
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
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page
    .getByRole("button", { name: "Complete: Revisar meu dia", exact: true })
    .click();
  await page.reload();
  await page
    .getByRole("button", { name: "Reopen: Revisar meu dia", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Open Spotify", exact: true }).click();
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .waitFor();
  const remote = await page.locator(".remote-surface").boundingBox();
  assert.ok(remote.y + remote.height <= 600);
  assert.equal(await page.locator("header .player-controls").count(), 0);
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .click();
  await page.getByRole("button", { name: "Open Discord", exact: true }).click();
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Back to widgets", exact: true })
    .click();
  for (const name of [
    "Focus + 3",
    "Focus + 3 reversed",
    "Focus + 3 below",
    "Focus + 3 above",
    "Three columns",
    "Three rows",
    "Six wide tiles",
    "Six equal tiles",
    "Daily overview",
    "Classic reversed",
    "Wide top",
    "Wide bottom",
    "Four equal",
    "Two columns",
    "Two rows",
    "Focus",
    "Classic five",
    "Focus + four",
    "Three above two",
    "Classic",
  ]) {
    await page
      .getByRole("button", { name: "Edit layout", exact: true })
      .click();
    await page
      .locator(".layout-choice")
      .filter({ has: page.getByText(name, { exact: true }) })
      .click();
    await page
      .getByRole("button", { name: "Arrange widgets", exact: true })
      .click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const overflow = await page.locator(".widget-slot").evaluateAll((slots) =>
      slots
        .filter((slot) => {
          const rect = slot.getBoundingClientRect(),
            card = slot.querySelector("section");
          return (
            rect.bottom > innerHeight ||
            rect.right > innerWidth ||
            (card &&
              (card.scrollWidth > card.clientWidth + 1 ||
                card.scrollHeight > card.clientHeight + 1))
          );
        })
        .map((slot) => slot.dataset.widget),
    );
    assert.deepEqual(overflow, [], `Layout ${name} must fit 1024×600`);
    const taskCard = page.locator(".widget-slot .tasks-card");
    if (await taskCard.count()) {
      const compact = await taskCard.evaluate((card) => {
        const slot = card.closest(".widget-slot"),
          r = slot.getBoundingClientRect();
        return {
          small: r.height <= 310 || r.width <= 365,
          tomorrow: getComputedStyle(card.querySelector(".tomorrow-preview"))
            .display,
          today: parseFloat(
            getComputedStyle(card.querySelector("h1")).fontSize,
          ),
        };
      });
      assert.ok(compact.today <= 32);
      const header = await taskCard
        .locator(".today-heading")
        .evaluate((heading) => {
          const title = heading.querySelector("h1").getBoundingClientRect(),
            metrics = heading
              .querySelector(".today-metrics")
              .getBoundingClientRect(),
            button = heading
              .querySelector(".task-add-button")
              .getBoundingClientRect();
          const count = heading
            .querySelector(".today-count")
            .getBoundingClientRect();
          const bounds = heading.getBoundingClientRect();
          return {
            aligned:
              Math.max(title.top, metrics.top, button.top) <
              Math.min(title.bottom, metrics.bottom, button.bottom),
            countBelowTitle: count.top >= title.bottom - 0.5,
            countFits: count.bottom <= bounds.bottom + 0.5,
            height: bounds.height,
            buttonHeight: button.height,
          };
        });
      assert.ok(header.aligned, "Today, progress and add button share one row");
      assert.ok(
        header.countBelowTitle && header.countFits,
        "The counter sits below Today inside the header",
      );
      assert.ok(
        header.height <= header.buttonHeight + 0.5,
        "Stacking the counter does not make the header taller",
      );
      if (compact.small) assert.equal(compact.tomorrow, "none");
    }
    if (name === "Four equal")
      await page.screenshot({ path: "test-results/four-widgets.png" });
  }
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  const footer = page.locator(".layout-dialog-footer");
  const before = await footer.boundingBox();
  await page.locator(".layout-catalog-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const after = await footer.boundingBox();
  assert.equal(
    after.y,
    before.y,
    "Layout CTA stays fixed while the gallery scrolls",
  );
  assert.ok(after.y + after.height <= 600);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: 1024×600 dark glass layout, touch task persistence, service navigation.",
  );
} finally {
  await browser?.close();
}
