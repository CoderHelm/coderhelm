import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { VOYAGE_ID, mockVoyage, type VoyageDb } from "./voyages-page-data";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// A voyage synced with a Jira epic: the rail's card in each state (synced,
// a clash, one-way on an older app, failing), Sync now, keeping a side, and
// linking and unlinking from Settings. Invented team fernway and epic FWY-511.
// With VOYAGE_SHOTS_DIR set it also takes the shots.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;
const DIR = process.env.VOYAGE_SHOTS_DIR;

async function open(page: Page, state: string, url = PAGE, size = DESKTOP): Promise<VoyageDb> {
  await page.setViewportSize(size);
  const db = await mockVoyage(page, state);
  await page.goto(url);
  return db;
}

const posted = (db: VoyageDb) => db.calls.filter((c) => c.method === "POST" && c.path === `/api/voyages/${VOYAGE_ID}/epic-sync`).map((c) => c.body);

async function axe(page: Page, include: string) {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function shot(page: Page, name: string, locator?: string) {
  if (!DIR) return;
  // The dashboard has one (dark) theme.
  for (const scheme of ["dark"] as const) {
    await page.waitForTimeout(250);
    const file = path.join(DIR, `${name}-${scheme}.png`);
    if (locator) await partPicture(page, page.locator(locator).locator("visible=true").first(), file, 10);
    else await page.screenshot({ path: file, fullPage: false });
  }
}

test("synced: the epic, when it was read, two-way, and Sync now", async ({ page }) => {
  const db = await open(page, "epic_synced");
  const card = page.getByTestId("rail-sync").locator("visible=true");
  await expect(card.getByTestId("sync-headline")).toHaveText("Synced with FWY-511 (opens in a new tab)");
  await expect(card).toContainText("Two-way · 12 child issues · read 3 min ago");
  await expect(card).toContainText("Sam Lee moved FWY-523 to In Progress.");
  await expect(card.getByRole("link", { name: /FWY-511/ })).toHaveAttribute("href", "https://fernway.atlassian.net/browse/FWY-511");
  await card.getByTestId("sync-now").click();
  await expect(card).toContainText("read just now");
  expect(posted(db)).toEqual([{ action: "sync_now" }]);
  await axe(page, '[data-testid="rail"] [data-testid="rail-sync"]');
  await shot(page, "epic-sync-card", '[data-testid="rail-sync"]');
  await shot(page, "epic-sync-voyage-desktop");
});

test("a clash: Jira's stands, the other waits, and a keep applies it", async ({ page }) => {
  const db = await open(page, "epic_clash");
  const card = page.getByTestId("rail-sync").locator("visible=true");
  await expect(card.getByTestId("sync-headline")).toContainText("· 2 clashes");
  const clashes = card.getByTestId("sync-clash");
  await expect(clashes).toHaveCount(2);
  await expect(clashes.nth(0)).toContainText("FWY-519: the summary changed on both sides");
  await expect(clashes.nth(0)).toContainText("Jira’s stands (Sam Lee, 2 min ago).");
  await expect(clashes.nth(0).getByRole("button")).toHaveText(["Keep the voyage’s"]);
  await expect(clashes.nth(1)).toContainText("FWY-517: the description waits for you");
  await expect(clashes.nth(1)).toContainText("Nothing is applied until you pick.");
  await shot(page, "epic-sync-clash", '[data-testid="rail-sync"]');
  await clashes.nth(1).getByRole("button", { name: "Keep Jira’s" }).click();
  await expect(clashes).toHaveCount(1);
  await clashes.nth(0).getByRole("button", { name: "Keep the voyage’s" }).click();
  await expect(card.getByTestId("sync-clash")).toHaveCount(0);
  expect(posted(db)).toEqual([
    { action: "keep", conflict: "c-t517-description", keep: "jira" },
    { action: "keep", conflict: "c-t519-summary", keep: "coderhelm" },
  ]);
  await axe(page, '[data-testid="rail"] [data-testid="rail-sync"]');
});

test("one-way on an older Jira app says why", async ({ page }) => {
  await open(page, "epic_one_way");
  const card = page.getByTestId("rail-sync").locator("visible=true");
  await expect(card.getByTestId("sync-headline")).toContainText("One-way to FWY-511");
  await expect(card.getByTestId("sync-reason")).toContainText("needs no new permissions, so Jira installs it on its own");
  await shot(page, "epic-sync-one-way", '[data-testid="rail-sync"]');
});

test("failing: can't read, why, and the last good read", async ({ page }) => {
  await open(page, "epic_failing");
  const card = page.getByTestId("rail-sync").locator("visible=true");
  await expect(card.getByTestId("sync-headline")).toContainText("Can’t read FWY-511");
  await expect(card).toContainText("last good read 18 min ago");
  await expect(card.getByTestId("sync-reason")).toContainText("Jira asked CoderHelm to slow down. Nothing was changed");
  await shot(page, "epic-sync-failing", '[data-testid="rail-sync"]');
});

test("settings: link an epic, a refusal says why, then stop syncing", async ({ page }) => {
  const db = await open(page, "epic_none", `${PAGE}&tab=settings`);
  const row = page.getByTestId("epic-settings");
  await expect(row).toContainText("Its child issues become this voyage’s items");
  const link = row.getByTestId("epic-link");
  await expect(link).toBeDisabled();
  await row.getByLabel("Epic key").fill("FWY-600");
  await link.click();
  await expect(page.getByText("FWY-600 is synced with the voyage “Address book”.")).toBeVisible();
  await shot(page, "epic-sync-settings-link");
  await row.getByLabel("Epic key").fill("fwy-511");
  await link.click();
  await expect(row).toContainText("“Saved addresses at checkout”.");
  await shot(page, "epic-sync-settings-synced");
  await row.getByTestId("epic-unlink").click();
  await expect(row.getByTestId("epic-link")).toBeVisible();
  expect(posted(db)).toEqual([{ action: "link", epic: "FWY-600" }, { action: "link", epic: "FWY-511" }, { action: "unlink" }]);
  await axe(page, '[data-testid="epic-settings"]');
});

test("on a phone the card fits and keeps its buttons", async ({ page }) => {
  await open(page, "epic_clash", PAGE, PHONE);
  const card = page.getByTestId("rail-sync").locator("visible=true");
  await expect(card).toHaveCount(1);
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByTestId("sync-clash")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "epic-sync-phone", '[data-testid="rail-sync"]');
});
