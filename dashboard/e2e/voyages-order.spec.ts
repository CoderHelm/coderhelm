import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mixed, noRules, oneChain } from "./voyages-order-data";
import { VOYAGE_ID, mockVoyage, type VoyageDb } from "./voyages-page-data";

// A voyage's Order tab: items with no rules in one grid that can start now,
// items that wait laid out by wave with what each waits for, the suggested
// order with Use and Not now, and setting the order by dragging one card
// onto another or from After… on a card. Also at 390, stacked.

const PHONE = { width: 390, height: 844 };
const url = `/voyages/detail?id=${VOYAGE_ID}&tab=order`;
const node = (page: Page, key: string) => page.locator(`[data-testid="order-node"]`).filter({ hasText: new RegExp(`^${key}`) });
const edits = (db: VoyageDb) =>
  db.calls.filter((c) => c.path === `/api/voyages/${VOYAGE_ID}/breakdown` && c.method === "POST").flatMap((c) => (c.body as { ops: unknown[] }).ops);

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("nextjs-portal").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

async function open(page: Page, make: () => ReturnType<typeof noRules>) {
  const db = await mockVoyage(page);
  db.voyage = make();
  await page.goto(url);
  await expect(page.getByTestId("order-graph")).toBeVisible();
  return db;
}

test("no rules: one line says so, and every item sits in one grid that can start now", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, noRules);
  await expect(page.getByTestId("order-summary")).toHaveText("No order rules yet: all 3 items can start now, up to 3 at once.");
  await expect(page.getByTestId("order-free").getByTestId("order-node")).toHaveCount(3);
  await expect(page.getByTestId("order-free")).toContainText("Can start now");
  await expect(page.getByTestId("order-wave")).toHaveCount(0);
  await expect(page.getByTestId("order-edge")).toHaveCount(0);
  // The grid lays the three side by side, not in one column.
  const tops = await page.getByTestId("order-node").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  await axe(page);
});

test("a chain: its items left to right by wave, each saying what it waits for; the rest can start any time", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, oneChain);
  await expect(page.getByTestId("order-summary")).toContainText("3 items run in 3 waves; 3 more have no rules and can start any time");
  const waves = page.getByTestId("order-wave");
  await expect(waves).toHaveCount(3);
  await expect(waves.nth(0)).toContainText("FWY-612");
  await expect(waves.nth(0).getByTestId("wave-note")).toHaveText("Can start now");
  await expect(waves.nth(1).getByTestId("wave-note")).toHaveText("After FWY-612");
  await expect(node(page, "FWY-621").getByTestId("after")).toHaveText("After FWY-612");
  await expect(node(page, "FWY-622").getByTestId("after")).toHaveText("After FWY-621");
  // Left to right, one line per rule, the longest chain in blue.
  const xs = await waves.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect(xs[0]).toBeLessThan(xs[1]);
  expect(xs[1]).toBeLessThan(xs[2]);
  await expect(page.getByTestId("order-edge")).toHaveCount(2);
  await expect(page.locator('[data-testid="order-node"][data-critical="true"]')).toHaveCount(3);
  await expect(page.getByTestId("order-free").getByTestId("order-node")).toHaveCount(3);
  await expect(page.getByTestId("order-done")).toContainText("FWY-611");
  await axe(page);
});

test("a mix: waves, a parallel group and the suggested order; Use this order sends its rule", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await open(page, mixed);
  await expect(page.getByTestId("order-wave")).toHaveCount(3);
  await expect(page.getByTestId("order-free").getByTestId("order-node")).toHaveCount(5);
  // Items sit near what they wait for: 2.2 first in wave 2, beside 1.3 and 2.1.
  await expect(page.getByTestId("order-wave").nth(1).getByTestId("order-node").first()).toContainText("FWY-622");
  await expect(page.getByTestId("suggestion-text")).toContainText("Run FWY-622 before FWY-625");
  await page.getByTestId("suggestion-use").click();
  await expect.poll(() => edits(db)).toEqual([{ op: "add_rule", item: "o25", after: "o22" }]);
  // 2.5 now waits, so it leaves the parallel group for wave 3.
  await expect(page.getByTestId("order-free").getByTestId("order-node")).toHaveCount(4);
  await expect(page.getByTestId("order-wave").nth(2)).toContainText("FWY-625");
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
});

test("Not now hides the suggestion and sends nothing", async ({ page }) => {
  const db = await open(page, mixed);
  await page.getByTestId("suggestion-leave").click();
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
  expect(edits(db)).toEqual([]);
});

test("drag a card onto another, or pick from After…, to set the order", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await open(page, noRules);
  const from = await node(page, "FWY-611").boundingBox();
  const to = await node(page, "FWY-612").boundingBox();
  await page.mouse.move(from!.x + 60, from!.y + 14);
  await page.mouse.down();
  await page.mouse.move(from!.x + 90, from!.y + 30, { steps: 4 });
  await page.mouse.move(to!.x + 60, to!.y + 14, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => edits(db)).toEqual([{ op: "add_rule", item: "o12", after: "o11" }]);
  await expect(page.getByTestId("order-wave")).toHaveCount(2);
  await expect(page.getByTestId("order-summary")).toContainText("2 items run in 2 waves; 1 more has no rules");
  await node(page, "FWY-613").getByTestId("after").click();
  await page.locator('[data-testid="after-option"][data-item="o12"]').click();
  await expect.poll(() => edits(db).length).toBe(2);
  expect(edits(db)[1]).toEqual({ op: "add_rule", item: "o13", after: "o12" });
});

test("someone who can't edit sees the order, with no After… picker and no suggestion", async ({ page }) => {
  const db = await mockVoyage(page);
  db.voyage = { ...mixed(), can: [] };
  await page.goto(url);
  await expect(page.getByTestId("order-wave")).toHaveCount(3);
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /After…/ })).toHaveCount(0);
});

test("at 390 the waves stack, nothing scrolls sideways, and the words carry the order", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, mixed);
  const waves = page.getByTestId("order-wave");
  await expect(waves).toHaveCount(3);
  const boxes = await waves.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.left), y: r.top })));
  expect(boxes[0].x).toBe(boxes[1].x);
  expect(boxes[0].y).toBeLessThan(boxes[1].y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  await expect(node(page, "FWY-626").getByTestId("after")).toHaveText("After FWY-622 and FWY-623");
  await axe(page);
});
