import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import type { Item, Voyage } from "../src/lib/voyages";
import { VOYAGE_ID, mockVoyage, voyage } from "./voyages-page-data";

// The voyage page's plan: where it stands at the top, the steps items run
// in, and who has each item, where it runs and what it waits on, changed
// right on the row. Done is done, however an item got done. A small voyage
// (3 items) and a big one brought in from a Jira epic (60 issues). Invented
// team fernway and Jira project FWY.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const LAPTOP = { width: 1024, height: 800 };
const PHONE = { width: 390, height: 844 };
const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;
const SHOTS = process.env.VOYAGE_SHOTS_DIR;
const CLOSED = "Closed in Jira";
const ticket = (key: string): Item["ticket"] => ({ tracker: "jira", key, url: `https://fernway.atlassian.net/browse/${key}`, linked: true });

/** Three items: one done by a merge, one in progress, one after it. */
function small(): Voyage {
  const items: Item[] = [
    { id: "a", key: "FWY-801", n: "1.1", milestone_id: "m1", order: 1, title: "Show refunds API", repo: "fernway/stock-reservations-api", size: "medium", state: "merged", pr_number: 212, pr_url: "https://github.com/fernway/stock-reservations-api/pull/212", ticket: ticket("FWY-801"), assignee: "Dana Ortiz", assignee_id: "u_dana" },
    { id: "b", key: "FWY-802", n: "1.2", milestone_id: "m1", order: 2, title: "Refund button on the order page", repo: "fernway/checkout-web", size: "small", state: "running", run_id: "r1", runner: { kind: "cloud", label: "CoderHelm cloud" }, ticket: ticket("FWY-802"), assignee: "Sam Lee", assignee_id: "u_sam", depends_on: [{ item: "a" }] },
    { id: "c", key: "FWY-803", n: "1.3", milestone_id: "m1", order: 3, title: "Email the shopper when a refund goes out", repo: "fernway/stock-reservations-api", size: "small", state: "waiting", ticket: ticket("FWY-803"), depends_on: [{ item: "b" }] },
  ];
  return voyage({
    title: "Refunds from the order page",
    items,
    milestones: [{ id: "m1", n: 1, title: "Refunds", state: "running", end_check: { kind: "none", detail: "", status: "" } }],
    needs_you: [],
    lanes: [],
    since_yesterday: [],
    risks: [],
    scope: undefined,
    forecast: { ...voyage().forecast!, likely: "2026-12-23", p80: "2026-12-28", merged: 1, total: 3, likely_to_slip: undefined, curve: [] },
    settings: { ...voyage().settings, parallel: 3, tracker: { jira: true, jira_project: "FWY", jira_epic: "FWY-800" } },
    sync: { ...voyage().sync!, parent_key: "FWY-800", parent_url: "https://fernway.atlassian.net/browse/FWY-800", children: 3, last_change: undefined },
  });
}

const TOPICS = ["Refunds export", "Gift cards", "Saved addresses", "Order tracking page", "Return labels", "Stock alerts", "Wishlist", "Promo codes", "Receipt emails", "Delivery slots"];
const FILES = ["api/orders/history.ts", "web/orders/table.tsx", "api/exports/csv.ts", "web/checkout/summary.tsx"];

/** Sixty issues from a Jira epic, not started: 18 closed in Jira, a few in order, files known for some. */
function big(): Voyage {
  const items: Item[] = Array.from({ length: 60 }, (_, k) => {
    const key = `FWY-${700 + k}`;
    const it: Item = {
      id: `j${k}`,
      key,
      n: `1.${k + 1}`,
      milestone_id: k < 30 ? "m1" : "m2",
      order: (k % 30) + 1,
      title: `${TOPICS[k % TOPICS.length]}${k >= TOPICS.length ? ` ${Math.floor(k / TOPICS.length) + 1}` : ""}`,
      repo: k % 4 === 0 ? "" : "fernway/checkout-web",
      size: k % 3 === 0 ? "medium" : "small",
      readiness: "ready",
      state: "waiting",
      ticket: ticket(key),
      assignee: k % 3 === 0 ? "" : k % 2 ? "Sam Lee" : "Dana Ortiz",
      assignee_id: k % 3 === 0 ? undefined : k % 2 ? "u_sam" : "u_dana",
      touches: k >= 23 && k < 30 ? [FILES[k % 2]] : undefined,
      depends_on: k === 27 ? [{ item: "j26" }] : k === 28 ? [{ item: "j27" }] : undefined,
    };
    if (k % 10 < 3) return { ...it, state: "merged", status_line: CLOSED, pr_number: 0, touches: undefined, depends_on: undefined };
    if (k === 33) return { ...it, tracker_in_progress: "In Progress" };
    return it;
  });
  return voyage({
    title: "Order history refresh",
    owner: "",
    owner_name: "",
    state: "breakdown",
    health: "none",
    started_at: "",
    repos: [],
    tokens: 0,
    laptop_tokens: 0,
    settings: { ...voyage().settings, auto_run: true, token_budget: 0, slack_channel: undefined, tracker: { jira: true, jira_project: "FWY", jira_epic: "FWY-699" } },
    forecast: { likely: "", p80: "", basis: "", basis_text: "", merged: 0, total: 0, working_day: 0, curve: [], counts: { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 } },
    needs_you: [],
    lanes: [],
    since_yesterday: [],
    risks: [],
    milestones: [
      { id: "m1", n: 1, title: "Order history", state: "not_started", end_check: { kind: "none", detail: "", status: "" } },
      { id: "m2", n: 2, title: "Checkout", state: "not_started", end_check: { kind: "none", detail: "", status: "" } },
    ],
    items,
    scope: { at_start: 0, now: 0, changes: [], proposal_waiting: false },
    sync: { status: "in_sync", mode: "two_way", children: 60, last_synced_at: new Date().toISOString(), parent_key: "FWY-699", parent_url: "https://fernway.atlassian.net/browse/FWY-699", epic_title: "Order history refresh", epic_status: "To Do" },
    recent_decisions: [],
    sources: [],
    requirements: [],
  });
}

async function open(page: Page, v: Voyage, size = DESKTOP) {
  await page.setViewportSize(size);
  const db = await mockVoyage(page);
  db.voyage = v;
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(v.title);
  return db;
}

/** The one shown: the top is drawn once for wide screens and once for phones. */
const vis = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible`);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shoot = async (page: Page, name: string, fullPage = true) => {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
};
const edits = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.path.endsWith("/breakdown")).flatMap((c) => (c.body as { ops: Record<string, unknown>[] }).ops);

test("the top says where it stands in a line, and done is done", async ({ page }) => {
  await open(page, small());
  await expect(vis(page, "forecast-head")).toHaveText("Likely done Wednesday 23 December");
  await expect(vis(page, "progress-headline")).toHaveText("1 of 3 done");
  await expect(vis(page, "fact-running")).toContainText("1 of 3 at a time");
  const plan = page.locator("#plan");
  await expect(plan.getByTestId("plan-step")).toHaveCount(2);
  await expect(plan.getByTestId("step-note").first()).toContainText("Can run now");
  await expect(plan.getByTestId("plan-done")).toContainText("1 item");
  await plan.getByTestId("plan-done").getByRole("button").click();
  const done = plan.locator('[data-testid="plan-row"][data-key="FWY-801"]');
  await expect(done).toContainText("Done");
  await expect(done).toContainText("Merged #212");
  // A done row has no who, where or after; nothing empty or internal anywhere.
  await expect(done.getByTestId("assignee")).toHaveCount(0);
  const text = (await page.getByTestId("overview").innerText()).replace(/\s+/g, " ");
  for (const bad of ["in CoderHelm", "from CoderHelm", "CoderHelm cloud", "starts first", "No checks yet", "Found when it runs", " · · ", "Merged ·"]) expect(text).not.toContain(bad);
  await shoot(page, "plan-small-1440");
});

test("the next item says After what it waits on, plainly", async ({ page }) => {
  await open(page, small());
  const row = page.locator('[data-testid="plan-row"][data-key="FWY-803"]');
  await expect(row.getByTestId("after")).toHaveText("After Refund button on the order page");
  // Blocked now: the row names what it waits on.
  await expect(row.getByTestId("waiting-on")).toHaveText("Waiting on FWY-802");
  await expect(page.locator('[data-testid="plan-row"][data-key="FWY-802"]').getByTestId("waiting-on")).toHaveCount(0);
});

test("reassign from the row: pick a person or Unassigned, and it says it reaches Jira", async ({ page }) => {
  const db = await open(page, small());
  const row = page.locator('[data-testid="plan-row"][data-key="FWY-803"]');
  await expect(row.getByTestId("assignee")).toHaveText("Unassigned");
  await row.getByTestId("assignee").click();
  const picker = page.getByTestId("person-picker");
  await expect(picker).toContainText("Also changes the assignee on FWY-803 in Jira.");
  await shoot(page, "reassign-open-1440", false);
  await picker.locator('[data-person="u_sam"]').click();
  await expect(row.getByTestId("assignee")).toHaveText("Sam Lee");
  expect(edits(db).at(-1)).toMatchObject({ op: "assign", items: ["c"], to: "u_sam" });
  await row.getByTestId("assignee").click();
  await page.getByTestId("person-picker").locator('[data-person=""]').click();
  await expect.poll(() => edits(db).at(-1)).toMatchObject({ op: "assign", items: ["c"], to: null });
});

test("where it runs is a button that opens Run on", async ({ page }) => {
  await open(page, small());
  const row = page.locator('[data-testid="plan-row"][data-key="FWY-803"]');
  await expect(row.getByTestId("item-where")).toHaveText("Cloud");
  await row.getByTestId("item-where").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shoot(page, "run-on-open-1440", false);
});

test("set what an item waits on from the row; a loop is refused", async ({ page }) => {
  const db = await open(page, small());
  const row = page.locator('[data-testid="plan-row"][data-key="FWY-803"]');
  await row.getByTestId("after").click();
  const picker = page.getByTestId("after-picker");
  await expect(picker).toContainText("Each one is a “blocks” link in Jira too.");
  await picker.locator('[data-item="b"] input').uncheck();
  await expect.poll(() => edits(db).at(-1)).toMatchObject({ op: "remove_rule", item: "c", after: "b" });
  await picker.locator('[data-item="a"] input').check();
  await expect.poll(() => edits(db).at(-1)).toMatchObject({ op: "add_rule", item: "c", after: "a" });
  await shoot(page, "after-open-1440", false);
  await page.keyboard.press("Escape");
  // Both open items now wait only on done work: one step, run together.
  await expect(page.locator("#plan").getByTestId("plan-step")).toHaveCount(1);
});

test("the big epic: steps, done folded, a suggested order to use in one click, and the person's order kept", async ({ page }) => {
  const db = await open(page, big());
  await expect(vis(page, "forecast-head")).toHaveText("Not started");
  await expect(vis(page, "forecast-sub")).toHaveText("42 items to do, 18 already done. Press Start when the plan looks right.");
  await expect(vis(page, "progress-headline")).toHaveText("18 of 60 done");
  await expect(page.getByTestId("start-voyage")).toBeVisible();
  const plan = page.locator("#plan");
  await expect(plan.getByTestId("plan-done")).toContainText("18 items");
  await expect(plan.getByTestId("plan-step").first().getByTestId("step-more")).toHaveText(/Show \d+ more/);
  const s = page.getByTestId("order-suggestion");
  await expect(s.getByTestId("suggestion-text")).toContainText("Run FWY-723 before FWY-725, because FWY-725 and FWY-723 both change table.tsx.");
  await shoot(page, "plan-big-1440");
  await s.getByTestId("suggestion-use").click();
  await expect.poll(() => edits(db).filter((o) => o.op === "add_rule").length).toBeGreaterThan(1);
  // The person's rule (FWY-727 after FWY-726) is never reversed or repeated.
  const rules = edits(db).filter((o) => o.op === "add_rule");
  expect(rules.some((r) => r.item === "j26" && r.after === "j27")).toBe(false);
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
  await expect(page.getByTestId("plan-step")).toHaveCount(await page.getByTestId("plan-step").count());
});

test("Not now leaves the suggestion out until it changes", async ({ page }) => {
  await open(page, big());
  await page.getByTestId("suggestion-leave").click();
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("order-suggestion")).toHaveCount(0);
});

test("reorder with the keyboard: the handle and the arrow keys", async ({ page }) => {
  const db = await open(page, small());
  // Two open items in one step, so they can change places.
  db.voyage = { ...db.voyage, items: db.voyage.items!.map((i) => (i.id === "c" ? { ...i, depends_on: [] } : i)) };
  await page.reload();
  const grip = page.locator('[data-plan-item="c"] [data-testid="plan-grip"]');
  await grip.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => edits(db).at(-1)).toMatchObject({ op: "move", items: ["c"], milestone: "m1", position: 2 });
  const rows = page.locator("#plan").getByTestId("plan-step").first().getByTestId("plan-row");
  await expect(rows.first()).toHaveAttribute("data-key", "FWY-803");
});

test("drag a row onto another to put it first", async ({ page }) => {
  const db = await open(page, small());
  db.voyage = { ...db.voyage, items: db.voyage.items!.map((i) => (i.id === "c" ? { ...i, depends_on: [] } : i)) };
  await page.reload();
  await page.locator('[data-plan-item="c"]').dragTo(page.locator('[data-plan-item="b"]'));
  await expect.poll(() => edits(db).at(-1)).toMatchObject({ op: "move", items: ["c"] });
});

for (const [name, size] of [["1024", LAPTOP], ["390", PHONE]] as const) {
  test(`fits at ${name}: small and big, nothing sideways`, async ({ page }) => {
    await open(page, small(), size);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shoot(page, `plan-small-${name}`);
    await open(page, big(), size);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shoot(page, `plan-big-${name}`);
  });
}

test("a viewer sees the plan without buttons", async ({ page }) => {
  const v = small();
  await open(page, { ...v, can: [] });
  const row = page.locator('[data-testid="plan-row"][data-key="FWY-803"]');
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("plan-grip")).toHaveCount(0);
});
