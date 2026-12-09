import fs from "node:fs";
import path from "node:path";
import { expect, test, type Locator } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";
import { sized, type Size } from "./prs-overview-sizes";

// The overview at three sizes of org (one repo with three open pull requests
// and no history; 14 repos and about 40 open; about 300 open) and four widths.
// Each is captured, and the layout rules hold at every one: no tooltip is
// visible until something is hovered or focused, the age chart is never
// taller than its marks need, and a handful of pull requests is a list, not
// an empty plot.

/**
 * The legend items with no drawn mark of their kind: a mark counts only on
 * a drawn dot or band (never the chart's own element).
 */
async function undrawnLegendItems(aging: Locator): Promise<string[]> {
  const out: string[] = [];
  const legend = aging.getByTestId("aging-legend");
  if ((await legend.count()) === 0) return out;
  for (const item of await legend.locator("[data-mark]").all()) {
    const mark = (await item.getAttribute("data-mark")) ?? "";
    const drawn = await aging.locator(`[data-testid="aging-dot"][data-marks~="${mark}"], [data-testid="aging-band"][data-marks~="${mark}"]`).count();
    if (drawn === 0) out.push(mark);
  }
  return out;
}

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "overview-sizes");
const PREFIX = process.env.E2E_SHOTS_PREFIX || `org-polish-${process.env.E2E_SHOTS_TAG || "after"}`;
const WIDTHS = [1440, 1280, 1024, 375];
const SIZES: Size[] = ["sparse", "medium", "big"];

for (const size of SIZES) {
  for (const width of WIDTHS) {
    test(`overview, ${size} org at ${width}px: captured, nothing floating at rest, the chart sized to its marks`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockOverview(page, () => sized(size));
      await page.goto("/prs/overview?org=acme");
      await expect(page.getByTestId("overview-summary")).toBeVisible();
      await page.mouse.move(0, 0);
      fs.mkdirSync(SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS_DIR, `${PREFIX}-${size}-${width}.png`), fullPage: true });
      if (width >= 640) await page.getByTestId("overview-aging").screenshot({ path: path.join(SHOTS_DIR, `${PREFIX}-${size}-${width}-aging.png`) });

      // Nothing floats over the page until a mark is hovered or focused.
      await expect(page.locator('[role="tooltip"]:visible')).toHaveCount(0);

      if (width >= 640) {
        const aging = page.getByTestId("overview-aging");
        await expect(aging).toBeVisible();
        const marks = sized(size).aging.dots.length;
        if (marks < 10) {
          // A few pull requests are a list with their ages, not a plot.
          await expect(aging.getByTestId("aging-chart")).toHaveCount(0);
          await expect(aging.getByTestId("aging-row")).toHaveCount(marks);
        } else {
          const chart = aging.getByTestId("aging-chart");
          const box = await chart.boundingBox();
          expect(box && box.height, "the chart is never taller than 320px").toBeLessThanOrEqual(320);
          // Axis words are body size or smaller.
          const sizes = await chart.locator("text").evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().height / Math.max(1, (e as SVGTextElement).getBBox().height))));
          expect(Math.max(...sizes), "axis labels are at most 13px on screen").toBeLessThanOrEqual(13.5);
          // A mark shows its tooltip on hover, and it goes away after.
          // The chart finds the mark nearest the pointer, so the pointer goes to the mark itself.
          const dot = chart.getByTestId("aging-dot").first();
          await dot.scrollIntoViewIfNeeded();
          const m = (await dot.locator("path, circle, rect, polygon").first().boundingBox())!;
          await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
          await expect(page.locator('[role="tooltip"]:visible')).toHaveCount(1);
          await page.mouse.move(0, 0);
          await expect(page.locator('[role="tooltip"]:visible')).toHaveCount(0);
        }
        // The legend names only what is drawn.
        expect(await undrawnLegendItems(aging)).toEqual([]);
      }

      // A new install: panels with nothing to say are one quiet line, never rows of 0.
      if (size === "sparse" && width >= 640) {
        const stale = page.getByTestId("panel-stale");
        await expect(stale.getByTestId("panel-rest")).toContainText("Nothing idle");
        await expect(stale).not.toContainText("Not enough history yet");
        await expect(page.getByTestId("panel-security")).not.toContainText("Not enough history yet");
        await expect(page.getByTestId("overview-coderhelm")).not.toContainText("Not enough history yet");
        // Whose turn and the conditions leave out their zeros; the note is said once.
        await expect(page.locator('[data-testid="turn-link"]:visible')).toHaveText(["people 2", "CoderHelm 1"]);
        await expect(page.locator('[data-testid="conditions-none"]:visible')).toHaveText("nothing stale, abandoned or zombie");
        await expect(page.getByTestId("history-note")).toContainText("review health");
        await expect(page.getByText("Failures and review health")).toHaveCount(0);
      }

      // On a phone a new install lists its open PRs by age, and has no
      // failures or review folds; on a desktop, no such panels either.
      if (size === "sparse" && width < 640) {
        const phoneAge = page.getByTestId("overview-aging-phone");
        await expect(phoneAge).toBeVisible();
        await expect(phoneAge.getByTestId("aging-row")).toHaveCount(3);
        await expect(phoneAge.getByTestId("aging-row").first()).toContainText("2.1d");
        await expect(page.getByTestId("phone-failures")).toHaveCount(0);
        await expect(page.getByTestId("phone-review")).toHaveCount(0);
      }
      if (width >= 1024) {
        const panels = page.getByTestId("overview-panels");
        const merged = size !== "sparse";
        await expect(panels.getByTestId("panel-failures")).toHaveCount(merged ? 1 : 0);
        await expect(panels.getByTestId("panel-review")).toHaveCount(merged ? 1 : 0);
        await expect(panels.getByTestId("panel-stale")).toHaveCount(1);
        await expect(panels.getByTestId("panel-security")).toHaveCount(1);
      }

      // No sideways scroll at any width.
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways).toBeLessThanOrEqual(1);

    });
  }
}

test("the legend check fails when a legend item has no drawn mark", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockOverview(page, () => sized("medium"));
  await page.goto("/prs/overview?org=acme");
  const aging = page.getByTestId("overview-aging");
  await expect(aging.getByTestId("aging-dot").first()).toBeVisible();
  expect(await undrawnLegendItems(aging)).toEqual([]);
  // Take every person's mark off the chart: the legend still names it, and
  // the check says so.
  await aging.evaluate((el) => el.querySelectorAll('[data-testid="aging-dot"][data-marks~="person"]').forEach((d) => d.remove()));
  expect(await undrawnLegendItems(aging)).toEqual(["person"]);
});

test("the legend drops an item when no mark of its kind is drawn, and lists only drawn ones", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const legendMarks = async () => page.getByTestId("aging-legend").locator("[data-mark]").evaluateAll((els) => els.map((e) => e.getAttribute("data-mark")));
  // With other bots' pull requests: the key names them.
  const base = sized("medium");
  expect(base.aging.dots.some((d) => d.author_type === "bot" && !d.coderhelm), "the fixture has other bots' PRs").toBe(true);
  await mockOverview(page, () => sized("medium"));
  await page.goto("/prs/overview?org=acme");
  const aging = page.getByTestId("overview-aging");
  await expect(aging.getByTestId("aging-dot").first()).toBeVisible();
  expect(await legendMarks()).toContain("bot");
  expect(await undrawnLegendItems(aging)).toEqual([]);
  // The same org with every other bot's PR turned into a person's: no square
  // is drawn, so the key no longer names "Other bots'".
  await mockOverview(page, () => {
    const o = sized("medium");
    o.aging.dots = o.aging.dots.map((d) => (d.author_type === "bot" && !d.coderhelm ? { ...d, author_type: "person" } : d));
    return o;
  });
  await page.reload();
  await expect(aging.getByTestId("aging-dot").first()).toBeVisible();
  await expect(aging.locator('[data-testid="aging-dot"][data-marks~="bot"]')).toHaveCount(0);
  expect(await legendMarks()).not.toContain("bot");
  expect(await legendMarks()).toContain("person");
  expect(await undrawnLegendItems(aging)).toEqual([]);
});
