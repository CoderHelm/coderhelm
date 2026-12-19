import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import type { Item, Voyage } from "../src/lib/voyages";
import { VOYAGE_ID, mockVoyage, voyage } from "./voyages-page-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// The voyage page for a voyage CoderHelm brought in from a Jira epic, shaped
// like the ones a real team gets: no repos, no owner and no forecast yet, one
// milestone, many issues already closed in Jira, some in progress there, most
// with no assignee. Invented team fernway and Jira project FWY.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;
const SHOTS = process.env.VOYAGE_SHOTS_DIR;
const DONE = "Done in Jira: no pull request from CoderHelm";
const TOPICS = ["Refunds export", "Gift cards", "Saved addresses", "Order tracking page", "Return labels", "Stock alerts", "Wishlist", "Promo codes", "Receipt emails", "Delivery slots"];

function importedItems(n: number): Item[] {
  return Array.from({ length: n }, (_, k) => {
    const key = `FWY-${700 + k}`;
    const it: Item = {
      id: `j${k}`,
      key,
      n: `1.${k + 1}`,
      milestone_id: "m1",
      title: `${TOPICS[k % TOPICS.length]}${k >= TOPICS.length ? ` ${Math.floor(k / TOPICS.length) + 1}` : ""}`,
      repo: "",
      order: k + 1,
      origin: "jira",
      readiness: "ready",
      state: "waiting",
      ticket: { tracker: "jira", key, url: `https://fernway.atlassian.net/browse/${key}`, linked: true },
      assignee: k % 3 === 0 ? "" : k % 2 ? "Sam Lee" : "Dana Ortiz",
    };
    if (k % 5 === 0 || k % 5 === 1) return { ...it, state: "merged", status_line: DONE, pr_number: 0 };
    if (k === 2) return { ...it, tracker_in_progress: "In Progress" };
    if (k === 3) return { ...it, tracker_in_progress: "QA" };
    return it;
  });
}

function imported(n = 40): Voyage {
  const items = importedItems(n);
  return voyage({
    title: "Order history refresh",
    goal: "",
    owner: "",
    owner_name: "",
    state: "breakdown",
    health: "none",
    started_at: "",
    repos: [],
    tokens: 0,
    laptop_tokens: 0,
    decision_count: 1,
    settings: { ...voyage().settings, auto_run: false, token_budget: 0, slack_channel: undefined, tracker: { jira: true, jira_project: "FWY", jira_epic: "FWY-699" } },
    forecast: { likely: "", p80: "", basis: "", basis_text: "", merged: 0, total: 0, working_day: 0, curve: [], counts: { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 } },
    needs_you: [],
    lanes: [],
    since_yesterday: [],
    milestones: [{ id: "m1", n: 1, title: "Order history refresh", state: "not_started", end_check: { kind: "person", detail: "", status: "" } }],
    items,
    scope: { at_start: 0, now: 0, changes: [], proposal_waiting: false },
    sync: { status: "in_sync", mode: "two_way", children: n + 3, last_synced_at: new Date().toISOString(), parent_key: "FWY-699", parent_url: "https://fernway.atlassian.net/browse/FWY-699", epic_title: "Order history refresh", epic_status: "To Do" },
    recent_decisions: [{ id: "d1", kind: "tracker", text: `${n} issues of the epic FWY-699 joined the voyage as items; ${items.filter((i) => i.state === "merged").length} were already done in Jira.`, by: "coderhelm", by_name: "CoderHelm", at: new Date().toISOString(), affects: [] }],
    sources: [],
    requirements: [],
  });
}

async function open(page: Page, v: Voyage, size = DESKTOP, url = PAGE) {
  await page.setViewportSize(size);
  const db = await mockVoyage(page);
  db.voyage = v;
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(v.title);
  return db;
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shoot = async (page: Page, name: string, fullPage = true) => {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
};

test("a voyage from a Jira epic: no stray separators, done is done, and Start", async ({ page }) => {
  const db = await open(page, imported());
  const lead = page.getByTestId("voyage-lead");
  await expect(lead).toHaveText("Jira epic FWY-699");
  await expect(page.getByTestId("voyage-health")).toHaveText("Not started");
  const card = page.getByTestId("forecast-card").first();
  await expect(card.getByTestId("progress-headline")).toHaveText("16 of 40 done");
  await expect(card.getByTestId("forecast-head")).toHaveText("Not started");
  const row = (key: string) => page.locator(`#plan [data-testid="plan-row"][data-key="${key}"]`);
  await page.locator("#plan").getByTestId("plan-done").getByRole("button").click();
  // Closed in Jira under the server's older words too: Done, and how in small words.
  await expect(row("FWY-700")).toContainText("Done");
  await expect(row("FWY-700").getByTestId("plan-facts")).toHaveText("Closed in Jira");
  await expect(row("FWY-700")).not.toContainText("Merged");
  await expect(row("FWY-700")).not.toContainText("CoderHelm");
  await expect(row("FWY-702")).toContainText("In Progress in Jira");
  await expect(row("FWY-703")).toContainText("QA in Jira");
  // No empty repo: a row without one never shows a separator first.
  await expect(row("FWY-704").getByTestId("plan-facts")).not.toHaveText(/^\s*·/);
  // Start, not a Pause the server refuses.
  await expect(page.getByTestId("pause")).toHaveCount(0);
  await shoot(page, "jira-voyage-1440", false);
  await page.getByTestId("start-voyage").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("24 open items run in order, one at a time as someone presses Start next. Items someone works on in Jira wait for them.");
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByTestId("start-voyage")).toHaveCount(0);
  await expect(page.getByTestId("pause")).toHaveText("Pause");
  await expect(page.getByTestId("start-next")).toBeVisible();
  expect(db.calls.filter((c) => c.method === "POST" && c.path.endsWith("/start"))).toHaveLength(1);
  await page.getByTestId("start-next").click();
  expect(db.calls.filter((c) => c.method === "POST" && c.path.endsWith("/start-next"))).toHaveLength(1);
  // The shot shows the header, not the success messages over it.
  if (SHOTS) await expect(page.getByTestId("toast")).toHaveCount(0, { timeout: 20_000 });
  await shoot(page, "jira-voyage-started-1440", false);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("the items tab keeps its filter when an item opens, and Done counts Jira's closes", async ({ page }) => {
  await open(page, imported(), DESKTOP, `${PAGE}&tab=items`);
  await page.getByRole("radio", { name: /Done/ }).click();
  await expect(page.getByTestId("item-row")).toHaveCount(16);
  await page.getByTestId("item-row").first().getByRole("link").click();
  await expect(page).toHaveURL(/tab=items/);
  await expect(page.getByTestId("item-panel")).toBeVisible();
  await expect(page.getByTestId("item-row")).toHaveCount(16);
});

test("a viewer sees the Jira card without buttons the server would refuse", async ({ page }) => {
  const v = imported();
  v.can = [];
  await open(page, v);
  await expect(page.getByTestId("rail-sync")).toBeVisible();
  await expect(page.getByTestId("sync-now")).toHaveCount(0);
  await expect(page.getByTestId("start-voyage")).toHaveCount(0);
});

test("an epic with 242 issues opens quickly and stays inside a phone's width", async ({ page }) => {
  const t0 = Date.now();
  await open(page, imported(242), PHONE);
  await expect(page.getByTestId("forecast-card").last()).toContainText("of 242 done");
  expect(Date.now() - t0).toBeLessThan(15_000);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shoot(page, "jira-voyage-390", false);
});

test("a voyage whose epic is closed in Jira says so and offers no Start", async ({ page }) => {
  const v = imported();
  v.sync = { ...v.sync!, epic_status: "Done", epic_closed: true };
  await open(page, v);
  await expect(page.getByTestId("epic-closed-note")).toContainText("The epic FWY-699 is closed in Jira");
  await expect(page.getByTestId("start-voyage")).toHaveCount(0);
});
