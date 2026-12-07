import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";
import { page as prsPage, pr } from "./prs-data";
import { ownerOverview } from "./prs-trends-data";

// The overview's two trend charts on the shape a new org sends (a long
// flat prefix, then dense recent data): zoom by dragging or by preset, a
// shared range, legend toggles, and a click through to a pull request.

const SHOTS = process.env.E2E_TREND_SHOTS;

async function openTrends(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 1000 });
  await mockOverview(page, () => ownerOverview());
  await page.goto("/prs/overview?org=acme");
  const trends = page.locator('[data-testid="overview-trends"]:visible');
  await expect(trends).toBeVisible();
  await trends.scrollIntoViewIfNeeded();
  return trends;
}

test("a drag across the plot zooms both charts, Reset zoom restores them, and the presets set the range", async ({ page }) => {
  const trends = await openTrends(page);
  const flow = trends.getByTestId("stage-trend");
  const cycle = trends.getByTestId("cycle-trend");
  const full = { from: await flow.getAttribute("data-from"), to: await flow.getAttribute("data-to") };
  const cycleFull = { from: await cycle.getAttribute("data-from"), to: await cycle.getAttribute("data-to") };
  await expect(trends.getByTestId("trend-reset")).toHaveCount(0);

  // Drag across the right half of the stage chart.
  const box = (await flow.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + 80);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + 80, { steps: 6 });
  await expect(trends.getByTestId("trend-brush")).toBeVisible();
  await page.mouse.up();
  const zoomed = { from: await flow.getAttribute("data-from"), to: await flow.getAttribute("data-to") };
  expect(zoomed.from! > full.from!).toBe(true);
  expect(zoomed.to! <= full.to!).toBe(true);
  // Both charts share the range.
  await expect(cycle).toHaveAttribute("data-from", zoomed.from!);
  await expect(cycle).toHaveAttribute("data-to", zoomed.to!);
  await expect(trends.getByTestId("trend-reset")).toBeVisible();

  await trends.getByTestId("trend-reset").click();
  await expect(flow).toHaveAttribute("data-from", full.from!);
  await expect(flow).toHaveAttribute("data-to", full.to!);
  await expect(cycle).toHaveAttribute("data-from", cycleFull.from!);
  await expect(cycle).toHaveAttribute("data-to", cycleFull.to!);
  await expect(trends.getByTestId("trend-reset")).toHaveCount(0);

  for (const [id, days] of [["14", 14], ["30", 30], ["90", 90]] as const) {
    await trends.getByTestId(`trend-preset-${id}`).click();
    await expect(trends.getByTestId(`trend-preset-${id}`)).toHaveAttribute("aria-pressed", "true");
    const from = Date.parse((await flow.getAttribute("data-from"))!);
    const to = Date.parse((await flow.getAttribute("data-to"))!);
    const want = Math.min(days, Math.round((Date.parse(full.to!) - Date.parse(full.from!)) / 86_400_000) + 1);
    expect(Math.round((to - from) / 86_400_000) + 1).toBe(want);
    await expect(cycle).toHaveAttribute("data-from", (await flow.getAttribute("data-from"))!);
  }
});

test("the x domain fits the data: neither chart reaches before the first day with data", async ({ page }) => {
  const trends = await openTrends(page);
  const flow = trends.getByTestId("stage-trend");
  const cycle = trends.getByTestId("cycle-trend");
  // Merges are in the last 28 days; the cycle chart's shared range may reach back to the flow's start, but its points sit in the recent part.
  const from = Date.parse((await cycle.getAttribute("data-from"))!);
  expect(Date.parse((await flow.getAttribute("data-from"))!)).toBeLessThanOrEqual(from);
  await expect(trends.getByTestId("stage-trend-prehistory")).toBeVisible();
  await expect(trends.getByTestId("stage-trend-split")).toBeVisible();
  // The stage layers are coloured per stage, not one grey area.
  const stages = await trends.getByTestId("stage-trend-layer").evaluateAll((els) => new Set(els.map((e) => e.getAttribute("data-stage"))).size);
  expect(stages).toBeGreaterThanOrEqual(5);
});

test("the legend toggles hide and show a series", async ({ page }) => {
  const trends = await openTrends(page);
  const points = trends.locator('[data-testid="cycle-point"][data-author="coderhelm"]');
  await expect(points.first()).toBeAttached();
  const before = await points.count();
  expect(before).toBeGreaterThan(0);
  const toggle = trends.getByTestId("cycle-toggle-coderhelm");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(points).toHaveCount(0);
  await expect(trends.locator('[data-testid="cycle-point"][data-author="person"]').first()).toBeAttached();
  await toggle.click();
  await expect(points).toHaveCount(before);

  const layers = trends.locator('[data-testid="stage-trend-layer"][data-stage="blocked"]');
  await expect(layers).toHaveCount(1);
  await trends.getByTestId("stage-toggle-blocked").click();
  await expect(layers).toHaveCount(0);
  await trends.getByTestId("stage-toggle-blocked").click();
  await expect(layers).toHaveCount(1);
});

test("hovering a day and a dot read their details; a dot click opens the pull request, a day click lists that day", async ({ page }) => {
  const trends = await openTrends(page);
  const flow = trends.getByTestId("stage-trend");
  const box = (await flow.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.95, box.y + 80);
  const tip = trends.getByTestId("stage-trend-tip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("open");
  await expect(tip).toContainText("In review");

  const dot = trends.getByTestId("cycle-point").first();
  const key = (await dot.getAttribute("data-key"))!;
  const b = (await dot.locator("circle, path, rect").first().boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  const ctip = trends.getByTestId("cycle-trend-tip");
  await expect(ctip).toBeVisible();
  await expect(ctip).toContainText("acme/");
  await expect(ctip).toContainText("merged");
  // The kind of author, never a name.
  await expect(ctip).toContainText(/A person's|CoderHelm's|Another bot's/);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page).toHaveURL(new RegExp(`/prs/?\\?.*pr=${encodeURIComponent(key).replace(/[#]/g, "%23")}`));

  await page.goBack();
  const t2 = await openTrendsAgain(page);
  const f2 = (await t2.getByTestId("stage-trend").boundingBox())!;
  await page.mouse.click(f2.x + f2.width * 0.9, f2.y + 80);
  await expect(page).toHaveURL(/\/prs\/?\?.*open_on=\d{4}-\d{2}-\d{2}/);
});

test("the keyboard reads days and dots, and plus zooms", async ({ page }) => {
  const trends = await openTrends(page);
  const flow = trends.getByTestId("stage-trend");
  await flow.focus();
  await expect(trends.getByTestId("stage-trend-tip")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("+");
  await expect(trends.getByTestId("trend-reset")).toBeVisible();
  await page.keyboard.press("0");
  await expect(trends.getByTestId("trend-reset")).toHaveCount(0);
  const cycle = trends.getByTestId("cycle-trend");
  await cycle.focus();
  await expect(trends.getByTestId("cycle-trend-tip")).toBeVisible();
});

test("nothing scrolls sideways at 375px, and a tap reads a dot and a day without leaving the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const trends = await openTrends(page, 375);
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await trends.getByTestId("trend-preset-14").tap();
  await expect(trends.getByTestId("trend-preset-14")).toHaveAttribute("aria-pressed", "true");
  expect(await sideways()).toBeLessThanOrEqual(0);

  const cycle = trends.getByTestId("cycle-trend");
  // Scroll the plot into view, then tap a dot near its middle (viewport coordinates).
  await cycle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const dot = cycle.getByTestId("cycle-point").nth(40);
  const b = (await dot.locator("circle, path, rect").first().boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  // A tap reads the dot (title, repo, cycle time) and offers the link; it does not navigate.
  const tip = trends.getByTestId("cycle-trend-tip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("merged");
  await expect(trends.getByTestId("cycle-trend-tip-link")).toBeVisible();
  expect(new URL(page.url()).pathname).toMatch(/\/prs\/overview/);
  // The link opens the dot that was tapped, not another one.
  const tapped = (await dot.getAttribute("data-key"))!;
  await expect(tip).toContainText(`#${tapped.split("#")[1]}`);
  await trends.getByTestId("cycle-trend-tip-link").tap();
  await expect(page).toHaveURL(/\/prs\/?\?.*pr=/);
  expect(new URL(page.url()).searchParams.get("pr")).toBe(tapped);

  await page.goBack();
  const flow = page.locator('[data-testid="stage-trend"]:visible');
  await flow.scrollIntoViewIfNeeded();
  const f = (await flow.boundingBox())!;
  await page.touchscreen.tap(f.x + f.width * 0.8, f.y + 80);
  await expect(page.getByTestId("stage-trend-tip")).toBeVisible();
  await expect(page.getByTestId("stage-trend-tip-link")).toContainText("open that day");
  expect(new URL(page.url()).pathname).toMatch(/\/prs\/overview/);
  await context.close();
});

test("the list takes a day from the stage chart: pull requests opened by then stay, draft or not, and the chip clears it", async ({ page }) => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const next = { code: "needs_review", text: "Needs a review.", from: [] as string[], since: day(1) };
  const rows = [
    pr({ number: 701, title: "Old draft, opened ten days ago", state: "draft", draft: true, turn: "person", next, created_at: day(10), ready_at: day(1) }),
    pr({ number: 702, title: "Opened yesterday", state: "needs_review", turn: "person", next, created_at: day(1), ready_at: day(1) }),
  ];
  await mockOverview(page, () => ownerOverview());
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/prs", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(prsPage(rows)) }));
  const open5 = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/prs?org=acme&open_on=${open5}`);
  const chip = page.getByTestId("prs-filter-chip");
  await expect(chip).toContainText("Open on");
  await expect(page.getByText("Old draft, opened ten days ago")).toBeVisible();
  await expect(page.getByText("Opened yesterday")).toHaveCount(0);
  await chip.click();
  await expect(page.getByTestId("prs-filter-chip")).toHaveCount(0);
  await expect(page.getByText("Opened yesterday")).toBeVisible();
});

test("zoomed to the last two weeks, the rolling lines keep their trailing window from before the left edge", async ({ page }) => {
  const trends = await openTrends(page);
  const cycle = trends.getByTestId("cycle-trend");
  const start = async () => {
    const d = (await trends.getByTestId("cycle-rolling-p50").getAttribute("d"))!;
    return Number(d.slice(1).split(",")[0]);
  };
  const plotLeft = 36;
  await trends.getByTestId("trend-preset-14").click();
  await expect(cycle).toHaveAttribute("data-from", /.+/);
  // The line starts at the plot's left edge (within a day's width), not a week in.
  const box = (await cycle.boundingBox())!;
  const dayW = (box.width - plotLeft - 62) / 14;
  expect(await start()).toBeLessThan(plotLeft + dayW * 1.5);
  await trends.getByTestId("cycle-toggle-rolling").click();
  await expect(trends.getByTestId("cycle-rolling-p50")).toHaveCount(0);
  await expect(trends.getByTestId("cycle-line-p85")).toBeAttached();
});

async function openTrendsAgain(page: Page) {
  const trends = page.locator('[data-testid="overview-trends"]:visible');
  await expect(trends).toBeVisible();
  await trends.scrollIntoViewIfNeeded();
  return trends;
}

for (const width of [1440, 375]) {
  test(`trend charts captured at ${width}px`, async ({ page }) => {
    test.skip(!SHOTS, "shots only when E2E_TREND_SHOTS names the folder and tag");
    const trends = await openTrends(page, width);
    await page.waitForTimeout(300);
    const [dir, tag] = SHOTS!.split(":");
    await trends.screenshot({ path: path.join(dir, `charts-zoom-${tag}-${width}.png`) });
  });
}
