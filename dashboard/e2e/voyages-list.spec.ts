import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import type { VoyageList, VoyageSummary } from "../src/lib/voyages";
import { CAPACITY, mockVoyages, voyageList, type Call, type VoyageDb } from "./voyages-data";

const sent = (db: VoyageDb, p: string, method = "POST"): Call[] => db.calls.filter((c) => c.path === p && c.method === method);

// The Voyages list on the shared list: a skeleton at once, the last tab kept
// (dimmed) while the next one loads, a clear error with Try again, pages of
// 25 with "Load more" that keeps the place, search on the server, and one
// honest status for an epic Jira already moved. Sixty invented voyages of
// team fernway. With VOYAGE_SHOTS_DIR set it also takes the shots.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const DIR = process.env.VOYAGE_SHOTS_DIR;
const zero = { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 };

const PEOPLE = ["Dana Ortiz", "Sam Lee", "Priya Nair", "Leo Park"];
const AREAS = ["Checkout", "Search", "Refunds", "Gift cards", "Receipts", "Onboarding", "Billing", "Notifications", "Exports", "Accounts"];
const WHAT = ["saved addresses", "faster results", "status emails", "balance page", "dark mode", "welcome tour"];

/** Sixty invented voyages: a few running, the rest epics brought in from Jira, some partly done there. */
function sixty(): VoyageSummary[] {
  return Array.from({ length: 60 }, (_, n) => {
    const running = n < 6;
    const total = 4 + (n % 9);
    const merged = running ? Math.min(total, 2 + (n % 4)) : n % 3 === 0 ? Math.min(total - 1, 1 + (n % 7)) : 0;
    const key = `FWY-${500 + n}`;
    return {
      id: `v_${n}`,
      priority: running ? n + 1 : 0,
      title: `${AREAS[n % AREAS.length]}: ${WHAT[n % WHAT.length]}${n >= AREAS.length ? ` (${Math.floor(n / AREAS.length) + 1})` : ""}`,
      state: running ? "running" : "breakdown",
      health: running ? (n % 3 === 1 ? "at_risk" : "on_track") : "none",
      owner: running ? `u_${n % 4}` : "",
      owner_name: running ? PEOPLE[n % 4] : "",
      repos: n % 2 ? ["fernway/checkout-web"] : ["fernway/checkout-web", "fernway/stock-reservations-api"],
      tracker_text: `Jira ${key}`,
      total,
      merged,
      done_outside: running ? 0 : merged,
      started: running,
      counts: { ...zero, merged, running: running ? 1 : 0, waiting: total - merged - (running ? 1 : 0) },
      needs: running && n === 1 ? ["FWY-521 needs your answer"] : [],
      waits_on: [],
      forecast_text: running ? `Likely ${["Tue 22 Dec", "Wed 23 Dec", "Mon 4 Jan"][n % 3]}` : "No forecast yet",
      forecast_sub: running ? "8 in 10 by Fri 8 Jan" : "Forecast once it starts",
      epic: { key, url: `https://fernway.atlassian.net/browse/${key}`, status: merged ? "In Progress" : "To Do", children: total, last_synced_at: new Date(Date.now() - 4 * 60_000).toISOString(), sync: "in_sync", from_jira: !running },
    } as VoyageSummary;
  });
}

function lists(): { active: VoyageList; planning: VoyageList } {
  const all = sixty();
  const counts = { active: 6, planning: 54, done: 0, archived: 0 };
  const base = voyageList();
  return {
    active: { ...base, counts, voyages: all.filter((v) => v.state === "running"), done_recently: [] },
    planning: { ...base, counts, voyages: all.filter((v) => v.state !== "running"), done_recently: [] },
  };
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test("a skeleton shows at once, in the list's own shape, until the first page arrives", async ({ page }) => {
  const l = lists();
  await mockVoyages(page, { list: l.active, tabs: { planning: l.planning }, listDelay: { active: 1500 } });
  await page.goto("/voyages?tab=active");
  await expect(page.getByTestId("list-skeleton")).toBeVisible();
  await expect(page.getByTestId("list-toolbar")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Loading voyages" })).toHaveCount(1);
  await expect(page.getByTestId("voyage-row")).toHaveCount(6);
  await expect(page.getByTestId("list-skeleton")).toHaveCount(0);
});

test("the list didn't load: a plain error and Try again, which loads it", async ({ page }) => {
  const db = await mockVoyages(page, { listFails: true });
  await page.goto("/voyages");
  const err = page.getByTestId("list-error");
  await expect(err).toContainText("The voyages didn't load");
  db.listFails = false;
  await err.getByRole("button", { name: /Try again/ }).click();
  await expect(page.getByTestId("voyage-row")).toHaveCount(4);
  await expect(page.getByTestId("list-error")).toHaveCount(0);
});

test("switching tabs keeps the last tab on screen, dimmed, until the next one is there", async ({ page }) => {
  const l = lists();
  await mockVoyages(page, { list: l.active, tabs: { planning: l.planning }, listDelay: { planning: 1500 } });
  await page.goto("/voyages");
  await expect(page.getByTestId("voyage-row")).toHaveCount(6);
  await page.getByRole("button", { name: /^Planning/ }).click();
  const box = page.getByTestId("voyage-list");
  await expect(box).toHaveAttribute("data-stale", "true");
  await expect(page.getByTestId("voyage-row")).toHaveCount(6);
  await expect(page.getByTestId("list-skeleton")).toHaveCount(0);
  await expect(box).not.toHaveAttribute("data-stale", "true");
  await expect(page.getByTestId("voyage-row")).toHaveCount(25);
  // Back to Active: shown at once from what it loaded before.
  await page.getByRole("button", { name: /^Active/ }).click();
  await expect(page.getByTestId("voyage-row")).toHaveCount(6);
});

test("pages of 25 from the server; Load more adds the next and keeps the place", async ({ page }) => {
  const l = lists();
  const db = await mockVoyages(page, { list: l.active, tabs: { planning: l.planning } });
  await page.setViewportSize(DESKTOP);
  await page.goto("/voyages?tab=planning");
  const rows = page.getByTestId("voyage-row");
  await expect(rows).toHaveCount(25);
  await expect(page.getByRole("button", { name: /^Planning/ })).toContainText("54");
  await page.getByRole("button", { name: "Load more" }).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(50);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(4);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(54);
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  const asks = db.calls.filter((c) => c.path === "/api/voyages" && c.method === "GET");
  expect(asks.length).toBeGreaterThanOrEqual(3);
});

test("rows added with Load more are there on the way back from a voyage", async ({ page }) => {
  const l = lists();
  const db = await mockVoyages(page, { list: l.active, tabs: { planning: l.planning } });
  await page.setViewportSize(DESKTOP);
  await page.goto("/voyages?tab=planning");
  const rows = page.getByTestId("voyage-row");
  await expect(rows).toHaveCount(25);
  await expect(page.getByRole("button", { name: /^Planning/ })).toContainText("54");
  await page.getByRole("button", { name: "Load more" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(50);
  await rows.nth(30).getByRole("link").first().click();
  await expect(page).not.toHaveURL(/tab=planning/);
  await page.goBack();
  await expect(rows).toHaveCount(50);
  // The fresh look reads both pages again, and none of the rows leaves.
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/voyages" && c.method === "GET").length).toBeGreaterThanOrEqual(4);
  expect(await rows.count()).toBe(50);
});

test("search asks the server and says when nothing matches", async ({ page }) => {
  const l = lists();
  const db = await mockVoyages(page, { list: l.active, tabs: { planning: l.planning } });
  await page.goto("/voyages?tab=planning");
  await expect(page.getByTestId("voyage-row")).toHaveCount(25);
  await page.getByRole("searchbox", { name: "Search voyages" }).fill("refunds");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=refunds/);
  await expect(page.getByTestId("voyage-row")).toHaveCount(5);
  expect(db.calls.some((c) => c.path === "/api/voyages" && c.method === "GET")).toBe(true);
  await page.getByRole("searchbox", { name: "Search voyages" }).fill("nothing like this");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("list-empty")).toContainText("No voyage on Planning matches");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByTestId("voyage-row")).toHaveCount(25);
});

test("an epic Jira already moved: one status, what Jira did, no forecast before Start", async ({ page }) => {
  const l = lists();
  await mockVoyages(page, { list: l.active, tabs: { planning: l.planning } });
  await page.goto("/voyages?tab=planning");
  const row = page.getByTestId("voyage-row").filter({ hasText: "FWY-506" });
  await expect(row.getByTestId("voyage-health")).toHaveText("Not started");
  await expect(row.getByTestId("voyage-progress")).toHaveText("7 of 10 done");
  await expect(row.getByTestId("voyage-forecast")).toHaveText("No forecast yet · Forecast once it starts");
  await expect(row.getByTestId("voyage-no-owner")).toHaveText("No owner until someone starts it");
  await expect(row).not.toContainText("Breakdown ready");
  await expect(row).not.toContainText("merged");
  await axe(page);
});

test("the capacity strip loads on its own and never holds the list", async ({ page }) => {
  await mockVoyages(page);
  await page.route((url) => url.pathname === "/api/voyages/capacity", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ capacity: CAPACITY }) });
  });
  await page.goto("/voyages");
  await expect(page.getByTestId("voyage-row")).toHaveCount(4);
  await expect(page.getByTestId("capacity-skeleton")).toBeVisible();
  await expect(page.getByTestId("capacity-tile")).toHaveCount(5);
});

test("a reorder sends only the rows on screen, in their new order", async ({ page }) => {
  const db = await mockVoyages(page);
  await page.goto("/voyages");
  const grip = page.getByTestId("voyage-row").nth(0).getByTestId("voyage-grip");
  await grip.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => sent(db, "/api/voyages/priority", "PUT").length).toBe(1);
  expect(sent(db, "/api/voyages/priority", "PUT")[0].body).toEqual({ order: ["v_search", "v_saved_run", "v_refund", "v_gift"] });
});

test("a reorder made while the list is read again stays", async ({ page }) => {
  const db = await mockVoyages(page);
  await page.goto("/voyages");
  const rows = page.getByTestId("voyage-row");
  await expect(rows).toHaveCount(4);
  await page.getByRole("link", { name: "Runs", exact: true }).first().click();
  await expect(page).not.toHaveURL(/voyages/);
  // The server's answer from before the reorder arrives after it.
  let late = false;
  await page.route((u) => u.pathname === "/api/voyages", async (r) => {
    const old = structuredClone(db.list);
    await new Promise((x) => setTimeout(x, 1500));
    await r.fulfill({ json: { ...old, capacity: undefined } });
    late = true;
  });
  await page.goBack();
  await expect(rows).toHaveCount(4);
  await rows.nth(0).getByTestId("voyage-grip").focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(0)).toHaveAttribute("data-id", "v_search");
  await expect.poll(() => late).toBe(true);
  await page.waitForTimeout(300);
  await expect(rows.nth(0)).toHaveAttribute("data-id", "v_search");
});

test.describe("shots", () => {
  test.skip(!DIR, "set VOYAGE_SHOTS_DIR to take the shots");
  for (const scheme of ["dark", "light"] as const) {
    for (const [name, size] of [["1440", DESKTOP], ["390", PHONE]] as const) {
      test(`the list, ${name}, ${scheme}`, async ({ page }) => {
        const l = lists();
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(size);
        await mockVoyages(page, { list: l.active, tabs: { planning: l.planning } });
        await page.goto("/voyages");
        await expect(page.getByTestId("voyage-row")).toHaveCount(6);
        await expect(page.getByTestId("capacity-tile").first()).toBeVisible();
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways).toBeLessThanOrEqual(1);
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(DIR!, `voyages-active-${name}-${scheme}.png`), fullPage: true });
        await page.getByRole("button", { name: /^Planning/ }).click();
        await expect(page.getByTestId("voyage-row")).toHaveCount(25);
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(DIR!, `voyages-planning-${name}-${scheme}.png`), fullPage: true });
      });
    }
    test(`loading and error, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(DESKTOP);
      const db = await mockVoyages(page, { listDelay: { active: 4000 } });
      await page.goto("/voyages");
      await expect(page.getByTestId("list-skeleton")).toBeVisible();
      await page.screenshot({ path: path.join(DIR!, `voyages-loading-1440-${scheme}.png`) });
      db.listFails = true;
      db.listDelay = {};
      await page.goto("/voyages");
      await expect(page.getByTestId("list-error")).toBeVisible();
      await page.screenshot({ path: path.join(DIR!, `voyages-error-1440-${scheme}.png`) });
    });
  }
});
