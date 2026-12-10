import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { forecastOf, openCourse, type CourseOpts, type CourseState, type Sent } from "./navigator-data";

// Navigator with an invented team (Acme, ACME-* tickets, Dana, Marco, Priya):
// the board by stage, the order of work as waves, suggestions (act, "Not
// now", undo, a refusal), the stuck section, one ticket beside the board
// (deep link, Back, focus), order rules (add, a cycle refused, remove), the
// plan and giving, a kanban board, every state that is not the board, the
// phone's one column, and WCAG 2.2 AA.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bodies = (s: Sent[], path: string, method = "POST") => s.filter((x) => x.path === path && x.method === method).map((x) => JSON.parse(x.body || "{}"));
const card = (page: Page, key: string) => page.locator(`[data-testid=navigator-card][data-key="${key}"]`).first();
const sug = (page: Page, text: string) => page.getByTestId("navigator-suggestion").filter({ hasText: text });

async function open(page: Page, state: CourseState = "scrum", opts: CourseOpts = {}, path = "/navigator", viewport = DESKTOP) {
  const sent: Sent[] = [];
  await openCourse(page, state, viewport, sent, opts, path);
  return sent;
}

test.describe.configure({ mode: "parallel" });

test("Navigator is in the menu, after For you", async ({ page }) => {
  await open(page);
  const nav = page.getByTestId("main-nav");
  // The menu is drawn after the shell knows the person's role: wait for it, then compare.
  await expect(nav.getByRole("link", { name: "Navigator" })).toBeVisible();
  await expect
    .poll(async () => (await nav.getByRole("link").allInnerTexts()).slice(0, 3).map((n) => n.trim()))
    .toEqual(["For you", "Navigator", "Runs"]);
  await expect(nav.getByRole("link", { name: "Navigator" })).toHaveAttribute("aria-current", "page");
});

test("the header and forecast say where the sprint is", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sprint 24");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("4 days left");
  await expect(page.getByTestId("navigator-synced")).toContainText("Synced with Jira 2 min ago");
  await expect(page.getByTestId("navigator-headline")).toHaveText("12 tickets, 4 days left.");
  await expect(page.getByTestId("navigator-likely")).toContainText("At this team’s pace, about 8 should be done by");
  await expect(page.getByTestId("navigator-basis")).toHaveText("From the last 3 sprints: about 2.6 tickets closed a working day.");
  await expect(page.getByTestId("navigator-stagebar")).toHaveAttribute("aria-label", "2 deployed, 1 merged, 2 in review, 2 building, 5 not started");
  await expect(page.getByTestId("navigator-legend")).toContainText("5 not started");
  expect(await sideways(page)).toBeLessThanOrEqual(1);
  const risk = page.getByTestId("navigator-atrisk");
  // The forecast leaves 4 of the 12 out, and the card names exactly those 4.
  await expect(page.getByTestId("navigator-atrisk-count")).toContainText("4 of 12 are unlikely to finish by");
  await expect(risk.getByRole("link")).toHaveCount(4);
  await expect(risk).toContainText("ACME-250");
  await expect(risk).not.toContainText("Nothing is flagged at risk");
  // What CoderHelm can't see is said, not hidden.
  await expect(page.getByTestId("navigator-unknowns")).toContainText("Deploy state is unknown for acme/web");
});

test("with too little history the card says so, never 0, and says nothing is not flagged", async ({ page }) => {
  await open(page, "scrum", { tweak: (d) => { d.forecast = forecastOf(d.items, null); } });
  const likely = page.getByTestId("navigator-likely");
  await expect(likely).toContainText("12 tickets, 4 days left.");
  await expect(likely).toContainText("Not enough history to forecast yet.");
  await expect(likely).not.toContainText(/\b0 of/);
  await expect(page.getByTestId("navigator-sofar")).toContainText("3 of 12 done, with");
  await expect(likely).not.toContainText("should be done");
  const risk = page.getByTestId("navigator-atrisk");
  await expect(risk).toContainText("Can’t say yet, without a forecast.");
  await expect(risk).not.toContainText("Nothing is flagged at risk");
});

test("nothing is flagged at risk only when the forecast covers the sprint", async ({ page }) => {
  await open(page, "scrum", { tweak: (d) => { d.forecast = forecastOf(d.items, d.items.length); } });
  await expect(page.getByTestId("navigator-likely")).toContainText("about 12 should be done by");
  await expect(page.getByTestId("navigator-atrisk")).toContainText("Nothing is flagged at risk: the forecast covers the sprint.");
  await expect(page.getByTestId("navigator-atrisk-count")).toHaveCount(0);
});

test("the sprint line has no count of tickets left out", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("navigator-scope")).toHaveCount(0);
  await expect(page.getByText(/left out/)).toHaveCount(0);
});

test("the board has a column per stage with cards that say who, where and what they wait on", async ({ page }) => {
  await open(page);
  await expect(card(page, "ACME-241")).toBeVisible();
  const cols = await page.getByTestId("navigator-column").evaluateAll((els) => els.map((e) => e.getAttribute("data-stage")));
  expect(cols).toEqual(["to_plan", "ready", "building", "in_review", "merged", "deployed"]);
  const c = card(page, "ACME-246");
  await expect(c).toContainText("CoderHelm");
  await expect(c).toContainText("Pick a saved address at checkout");
  await expect(c).toContainText("Waiting on ACME-241");
  await expect(c.getByTestId("navigator-wait")).toContainText("Starts after ACME-241 merges");
  await expect(c.getByTestId("navigator-wait")).not.toHaveAttribute("data-met", "");
  await expect(card(page, "ACME-244").getByTestId("navigator-wait")).toHaveAttribute("data-met", "");
  await expect(card(page, "ACME-249")).toContainText("Nobody");
  await expect(card(page, "ACME-251")).toContainText("Dana Ortiz");
  // The stuck ticket is marked on its card.
  await expect(card(page, "ACME-245")).toContainText("Stuck");
  await expect(c).toHaveAttribute("href", /\/navigator\/?\?item=ACME-246$/);
});

test("the board shows whole columns, scrolls a screenful at a time and reaches every stage", async ({ page }) => {
  await open(page);
  const scroller = page.getByTestId("navigator-board-scroller");
  await expect(card(page, "ACME-241")).toBeVisible();
  const inside = async (stage: string) =>
    page.evaluate(([st]) => {
      const sc = document.querySelector("[data-testid=navigator-board-scroller]") as HTMLElement;
      const col = sc.querySelector(`[data-stage=${st}]`) as HTMLElement;
      const r = col.getBoundingClientRect(), b = sc.getBoundingClientRect();
      return r.left >= b.left - 1 && r.right <= b.right + 1;
    }, [stage]);
  // Four whole columns fit; the rest wait behind the arrow, and nothing is cut mid-card.
  for (const st of ["to_plan", "ready", "building", "in_review"]) expect(await inside(st), st).toBe(true);
  expect(await inside("deployed")).toBe(false);
  await expect(page.getByTestId("navigator-board-prev")).toBeDisabled();
  await page.getByTestId("navigator-board-next").click();
  await expect.poll(() => inside("deployed")).toBe(true);
  expect(await inside("merged")).toBe(true);
  await expect(page.getByTestId("navigator-board-next")).toBeDisabled();
  await expect(page.getByTestId("navigator-board-prev")).toBeEnabled();
  await expect(scroller).toHaveAttribute("role", "region");
  // The suggestions sit above the board as a row; no cards beside it.
  const sugTop = (await page.getByTestId("navigator-suggestion-row").boundingBox())!.y;
  const boardTop = (await page.getByTestId("navigator-board").boundingBox())!.y;
  expect(sugTop).toBeLessThan(boardTop);
  expect(await sideways(page)).toBeLessThanOrEqual(1);
});

test("the order of work is waves, each with why", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "Order of work" }).click();
  await expect(page).toHaveURL(/tab=order/);
  const waves = page.getByTestId("navigator-wave");
  await expect(waves).toHaveCount(5);
  await expect(waves.nth(0)).toContainText("Now, in parallel");
  await expect(waves.nth(0)).toContainText("No shared files, so these run at once");
  await expect(waves.nth(2)).toContainText("Deploy in this order");
  await expect(waves.nth(2)).toContainText("Migration 0042 adds orders.delivery_window");
  await expect(waves.nth(2).getByTestId("navigator-card")).toHaveCount(2);
  await expect(waves.nth(4)).toContainText("ACME-250");
});

test("an old link with view=order still opens the Order of work tab", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?view=order");
  await expect(page.getByTestId("navigator-waves")).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Navigator views" });
  await expect(tabs.getByRole("link", { name: "Order of work" })).toHaveAttribute("aria-current", "page");
});

test("the tabs work from the keyboard and name the current view", async ({ page }) => {
  await open(page);
  const tabs = page.getByRole("navigation", { name: "Navigator views" });
  await expect(tabs.getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Order of work" }).focus();
  await page.keyboard.press("Enter");
  await expect(tabs.getByRole("link", { name: "Order of work" })).toHaveAttribute("aria-current", "page");
});

test("an order rule can be added from the Order of work tab", async ({ page }) => {
  const sent = await open(page, "scrum", {}, "/navigator?tab=order");
  await page.getByTestId("navigator-add-rule").click();
  const modal = page.getByTestId("navigator-rule-modal");
  await expect(modal).toBeVisible();
  await modal.getByRole("combobox", { name: "Ticket", exact: true }).click();
  await page.getByRole("option", { name: /ACME-251/ }).click();
  await modal.getByRole("combobox", { name: "Other ticket" }).click();
  await page.getByRole("option", { name: /ACME-246/ }).click();
  await expect(modal.getByTestId("navigator-rule-preview")).toHaveText("ACME-251 starts after ACME-246 merges");
  await modal.getByTestId("navigator-rule-add").click();
  await expect(modal).toBeHidden();
  expect(bodies(sent, "/api/navigator/rules")).toEqual([{ subject_key: "ACME-251", kind: "start_after", object_key: "ACME-246", condition: "merged" }]);
});

// ── Suggestions ──────────────────────────────────────────────────────

test("a suggestion says why, with the repo and path it read", async ({ page }) => {
  await open(page);
  const s = sug(page, "Start ACME-251 after ACME-246 merges");
  await expect(s).toContainText("Order");
  await expect(s.getByTestId("navigator-why")).toContainText("Read in the code");
  const ev = s.getByTestId("navigator-evidence");
  await expect(ev).toHaveCount(2);
  await expect(ev.first()).toContainText("acme/web");
  await expect(ev.first()).toContainText("receipt.tsx:31");
  await expect(page.getByTestId("navigator-rail")).toContainText("4 open");
});

test("accepting a suggestion does it at once, and Undo takes a rule back", async ({ page }) => {
  const sent = await open(page);
  const s = sug(page, "Start ACME-251 after ACME-246 merges");
  await s.getByTestId("navigator-accept").click();
  await expect(s.getByTestId("navigator-suggestion-done")).toContainText("Rule added");
  expect(bodies(sent, "/api/navigator/suggestions/sg-order-251/accept")).toHaveLength(1);
  // The card for ACME-251 now says what it waits on.
  await expect(card(page, "ACME-251").getByTestId("navigator-wait")).toContainText("Starts after ACME-246 merges");
  await s.getByTestId("navigator-undo").click();
  await expect(s).toBeHidden();
  expect(sent.filter((x) => x.method === "DELETE" && x.path.startsWith("/api/navigator/rules/"))).toHaveLength(1);
  await expect(card(page, "ACME-251").getByTestId("navigator-wait")).toHaveCount(0);
});

test("a suggestion the server refuses comes back with its words", async ({ page }) => {
  await open(page, "scrum", { failAccept: ["sg-give-251"] });
  const s = sug(page, "Give ACME-251 to CoderHelm");
  await s.getByTestId("navigator-accept").click();
  await expect(s.getByTestId("navigator-suggestion-error")).toContainText("already has a reviewer");
  await expect(s.getByTestId("navigator-accept")).toBeVisible();
});

test("Not now is held a few seconds so it can be taken back, then sent", async ({ page }) => {
  await page.clock.install();
  const sent = await open(page);
  const s = sug(page, "Plan ACME-249 before it is due to start");
  await s.getByTestId("navigator-dismiss").click();
  await expect(s.getByTestId("navigator-suggestion-done")).toContainText("Hidden until something changes");
  await s.getByTestId("navigator-undo").click();
  await expect(s.getByTestId("navigator-accept")).toBeVisible();
  await page.clock.runFor(7000);
  expect(bodies(sent, "/api/navigator/suggestions/sg-plan-249/dismiss")).toHaveLength(0);
  await s.getByTestId("navigator-dismiss").click();
  await page.clock.runFor(7000);
  await expect.poll(() => bodies(sent, "/api/navigator/suggestions/sg-plan-249/dismiss").length).toBe(1);
  await expect(page.getByTestId("navigator-rail")).toContainText("3 open");
});

test("a Not now the server can't save brings the suggestion back", async ({ page }) => {
  await page.clock.install();
  await open(page, "scrum", { failDismiss: true });
  const s = sug(page, "Plan ACME-249 before it is due to start");
  await s.getByTestId("navigator-dismiss").click();
  await page.clock.runFor(7000);
  await expect(s.getByTestId("navigator-suggestion-error")).toBeVisible();
  await expect(s.getByTestId("navigator-accept")).toBeVisible();
});

// ── Stuck ────────────────────────────────────────────────────────────

test("stuck work says why and offers the next step", async ({ page }) => {
  const sent = await open(page);
  const rows = page.getByTestId("navigator-stuck");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Waiting for a review");
  await expect(rows.first()).toContainText("for 2d");
  await expect(rows.first()).toContainText("nobody has been asked");
  // Its action is the suggestion the server linked, so it lives in one place.
  await expect(sug(page, "Ask Dana to review PR #412")).toHaveCount(0);
  await rows.first().getByTestId("navigator-stuck-action").click();
  await expect.poll(() => bodies(sent, "/api/navigator/suggestions/sg-review-245/accept").length).toBe(1);
  // It was done, so the row is gone and the server's words are said.
  await expect(page.getByTestId("toast")).toContainText("Asked Dana in Slack");
  await expect(page.getByTestId("navigator-stuck")).toHaveCount(1);
  // A row with no action still opens its ticket.
  await rows.first().getByRole("link", { name: "Open ACME-249" }).click();
  await expect(page.getByTestId("navigator-ticket")).toBeVisible();
});

// ── The ticket ───────────────────────────────────────────────────────

test("a ticket opens from its address, shows where it is and its rules, and Back closes it", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?item=ACME-246");
  const d = page.getByTestId("navigator-ticket");
  await expect(d).toBeVisible();
  await expect(d.getByRole("heading", { name: /Pick a saved address at checkout/ })).toBeVisible();
  const steps = d.getByTestId("navigator-stepper").getByRole("listitem");
  await expect(steps).toHaveCount(5);
  await expect(steps.nth(0)).toHaveAttribute("data-state", "done");
  await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
  await expect(steps.nth(1)).toContainText("Waiting");
  await expect(d.getByTestId("navigator-waiting")).toContainText("Starts after ACME-241 merges. ACME-241: Writing tests, 6 of 9 steps");
  const rules = d.getByTestId("navigator-rule");
  await expect(rules.first()).toContainText("Starts after ACME-241 merges");
  await expect(rules.first()).toContainText("Waiting: ACME-241");
  await expect(rules.first()).toContainText("api/addresses/list.ts");
  await expect(rules.first()).toContainText("Added by Priya Raman");
  await expect(rules.nth(1)).toContainText("ACME-249 starts after this ticket merges");
  await expect(d.getByTestId("navigator-open-jira")).toHaveAttribute("href", "https://acme.atlassian.net/browse/ACME-246");
  // From the board: the card opens it, Back closes it and the board stays.
  await page.goto("/navigator");
  await card(page, "ACME-241").click();
  await expect(page).toHaveURL(/item=ACME-241/);
  await expect(d).toBeVisible();
  await page.goBack();
  await expect(d).toBeHidden();
  await expect(page).not.toHaveURL(/item=/);
  await expect(card(page, "ACME-241")).toBeVisible();
});

test("the ticket's panel traps focus and gives it back to the card", async ({ page }) => {
  await open(page);
  const c = card(page, "ACME-238");
  await c.focus();
  await page.keyboard.press("Enter");
  const d = page.getByTestId("navigator-ticket");
  await expect(d).toBeVisible();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    expect(await d.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(d).toBeHidden();
  await expect(c).toBeFocused();
});

test("a ticket that is not on the board says so", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?item=ACME-999");
  await expect(page.getByTestId("navigator-ticket-missing")).toContainText("ACME-999 isn't on this board");
});

test("the other ticket starts on one with no rule yet, and never offers a cycle", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?item=ACME-246");
  const d = page.getByTestId("navigator-ticket");
  // ACME-246 has rules with ACME-241 and ACME-249; ACME-251 is the first with none.
  await expect(d.getByRole("combobox", { name: "Other ticket" })).toContainText("ACME-251");
  await expect(d.getByTestId("navigator-rule-preview")).toHaveText("Starts after ACME-251 merges");
  // ACME-249 already waits for ACME-246, so ACME-246 can't start after it.
  await d.getByRole("combobox", { name: "Other ticket" }).click();
  await expect(page.getByRole("option", { name: /ACME-249/ })).toHaveCount(0);
  await expect(page.getByRole("option", { name: /ACME-241/ })).toHaveCount(1);
  await page.keyboard.press("Escape");
  // Running alongside is not a wait, so ACME-249 is fine there.
  await d.getByRole("combobox", { name: "This ticket" }).click();
  await page.getByRole("option", { name: "runs alongside" }).click();
  await d.getByRole("combobox", { name: "Other ticket" }).click();
  await expect(page.getByRole("option", { name: /ACME-249/ })).toHaveCount(1);
});

test("a rule is added, and one the server refuses shows its words inline", async ({ page }) => {
  const sent = await open(page, "scrum", {}, "/navigator?item=ACME-246");
  const d = page.getByTestId("navigator-ticket");
  const form = d.getByTestId("navigator-rule-form");
  await d.getByRole("combobox", { name: "Other ticket" }).click();
  await page.getByRole("option", { name: /ACME-244/ }).click();
  await d.getByRole("combobox", { name: "This ticket" }).click();
  await page.getByRole("option", { name: "runs alongside" }).click();
  await expect(form.getByTestId("navigator-rule-preview")).toHaveText("Runs alongside ACME-244");
  await expect(form.getByRole("combobox", { name: "When it" })).toHaveCount(0);
  await form.getByTestId("navigator-rule-add").click();
  await expect(d.getByTestId("navigator-rule")).toHaveCount(3);
  expect(bodies(sent, "/api/navigator/rules")[0]).toEqual({ subject_key: "ACME-246", kind: "parallel_with", object_key: "ACME-244" });

  const page2 = await page.context().newPage();
  await open(page2, "scrum", { refuseRule: "That would be a cycle: ACME-241 waits for ACME-246. Remove one of those rules first." }, "/navigator?item=ACME-241");
  const d2 = page2.getByTestId("navigator-ticket");
  await d2.getByTestId("navigator-rule-add").click();
  const err = d2.getByTestId("navigator-rule-error");
  await expect(err).toContainText("That would be a cycle");
  await expect(err).toHaveAttribute("role", "alert");
});

test("a rule is removed at once, and put back when the server says no", async ({ page }) => {
  const sent = await open(page, "scrum", {}, "/navigator?item=ACME-246");
  const d = page.getByTestId("navigator-ticket");
  await d.getByRole("button", { name: "Remove: Starts after ACME-241 merges" }).click();
  await expect(d.getByTestId("navigator-rule").filter({ hasText: "Starts after ACME-241 merges" })).toHaveCount(0);
  expect(sent.filter((x) => x.method === "DELETE")).toHaveLength(1);

  const page2 = await page.context().newPage();
  await open(page2, "scrum", { failRemove: true }, "/navigator?item=ACME-246");
  const d2 = page2.getByTestId("navigator-ticket");
  await d2.getByRole("button", { name: "Remove: Starts after ACME-241 merges" }).click();
  await expect(d2.getByTestId("navigator-remove-error")).toContainText("couldn't be removed");
  await expect(d2.getByTestId("navigator-rule").filter({ hasText: "Starts after ACME-241 merges" })).toBeVisible();
});

test("CoderHelm's suggestions for this ticket are in its panel and share their state", async ({ page }) => {
  const sent = await open(page, "scrum", {}, "/navigator?item=ACME-251");
  const d = page.getByTestId("navigator-ticket");
  const s = d.getByTestId("navigator-ticket-suggestions").getByTestId("navigator-suggestion");
  await expect(s).toHaveCount(2);
  await s.filter({ hasText: "Start ACME-251 after ACME-246" }).getByTestId("navigator-accept").click();
  await expect(d.getByTestId("navigator-rule").filter({ hasText: "Starts after ACME-246 merges" })).toBeVisible();
  expect(bodies(sent, "/api/navigator/suggestions/sg-order-251/accept")).toHaveLength(1);
});

test("the plan opens in For you's plan sheet, and Plan more opens it ready to change", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?item=ACME-241");
  await expect(page.getByTestId("navigator-plan-summary")).toContainText("9 steps in 2 repos: acme/web, acme/api. 6 done");
  await expect(page.getByTestId("navigator-plan-more")).toHaveCount(0);
  await page.getByTestId("navigator-open-plan").click();
  await expect(page.getByTestId("fy-plan-sheet")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/navigator?item=ACME-251");
  await page.getByTestId("navigator-plan-more").click();
  await expect(page.getByTestId("fy-plan-change-words")).toBeVisible();
});

test("giving a ticket to CoderHelm shows the preview first, and giving it back asks", async ({ page }) => {
  const sent = await open(page, "scrum", {}, "/navigator?item=ACME-251");
  await page.getByTestId("navigator-give").click();
  await expect(page.getByTestId("fy-give-sheet")).toBeVisible();
  await page.getByTestId("fy-give-confirm").click();
  await expect.poll(() => bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-251", plan_first: false }]);

  await page.goto("/navigator?item=ACME-246");
  await page.getByTestId("navigator-give-back").click();
  await page.getByRole("button", { name: "Give it back" }).click();
  await expect.poll(() => sent.filter((x) => x.path === "/api/navigator/items/ACME-246/give-back").length).toBe(1);
});

test("giving back on a server without it says so and hides the button", async ({ page }) => {
  await open(page, "scrum", { noGiveBack: true }, "/navigator?item=ACME-246");
  await page.getByTestId("navigator-give-back").click();
  await page.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByText("isn't available on this install yet")).toBeVisible();
  await expect(page.getByTestId("navigator-give-back")).toHaveCount(0);
});

test("a missing give-back on one ticket does not hide it on the next", async ({ page }) => {
  await open(page, "scrum", { noGiveBack: true });
  await card(page, "ACME-246").click();
  await page.getByTestId("navigator-give-back").click();
  await page.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByTestId("navigator-give-back")).toHaveCount(0);
  // Back to the board, then another ticket CoderHelm has: the drawer stays
  // mounted, and the button is there again.
  await page.goBack();
  await expect(page.getByTestId("navigator-ticket")).toBeHidden();
  await card(page, "ACME-241").click();
  await expect(page.getByTestId("navigator-ticket")).toBeVisible();
  await expect(page.getByTestId("navigator-give-back")).toBeVisible();
});

test("the arrows are measured again when a suggestion leaves the row", async ({ page }) => {
  await page.clock.install();
  await open(page, "scrum", {}, "/navigator", { width: 760, height: 900 });
  const next = page.getByTestId("navigator-suggestion-row-next");
  const cards = page.getByTestId("navigator-suggestion");
  // Two cards fit at this width: with more there is more to the right.
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(2);
  await expect(next).toBeEnabled();
  // Not now on cards until two are left: nothing is left to scroll to, and
  // the arrow says so without any scroll or resize.
  while ((await cards.count()) > 2) {
    await cards.first().getByTestId("navigator-dismiss").click();
    await page.clock.runFor(7000);
  }
  await expect(next).toBeDisabled();
});

test("the picker changes the board", async ({ page }) => {
  await open(page);
  await page.getByRole("combobox", { name: "Board and sprint" }).click();
  await page.getByRole("option", { name: /Acme Platform flow/ }).click();
  await expect(page).toHaveURL(/board=b2/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Acme Platform flow");
});

// ── Kanban and the states that are not a board ──────────────────────

test("a kanban board shows throughput and how old work in progress is, not a sprint forecast", async ({ page }) => {
  await open(page, "kanban");
  await expect(page.getByTestId("navigator-throughput")).toContainText("6 finished in the last 14 days");
  await expect(page.getByTestId("navigator-wipage")).toContainText("3 days old (median); the oldest, ACME-312, is 9 days old");
  await expect(page.getByTestId("navigator-likely")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("days left");
});

test("loading shows skeletons, not an empty board", async ({ page }) => {
  await open(page, "loading");
  await expect(page.getByTestId("navigator-loading")).toBeVisible();
  await expect(page.getByTestId("navigator-card")).toHaveCount(0);
});

test("a failed read says so and can be retried", async ({ page }) => {
  await open(page, "error");
  const p = page.getByTestId("navigator-error");
  await expect(p).toContainText("Navigator couldn't be read");
  await expect(p.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("no active sprint, an empty board, Jira not connected, an old Jira app and an old server each say what to do", async ({ page }) => {
  await open(page, "no_sprint");
  await expect(page.getByTestId("navigator-no-sprint")).toContainText("No active sprint");
  await open(page, "empty");
  await expect(page.getByTestId("navigator-no-items")).toContainText("No tickets on this board");
  await open(page, "not_connected");
  await expect(page.getByTestId("navigator-not-connected").getByRole("link", { name: "Connect Jira" })).toHaveAttribute("href", /\/settings\/integrations\/jira/);
  await open(page, "app_old");
  await expect(page.getByTestId("navigator-app-old")).toContainText("Update the CoderHelm Jira app");
  await open(page, "old");
  await expect(page.getByTestId("navigator-old")).toContainText(/doesn.t serve Navigator yet/);
});

// ── Phone ────────────────────────────────────────────────────────────

test("on a phone it is one column: decide, then next in order, then the board", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator", PHONE);
  await expect(page.getByTestId("navigator-decide")).toBeVisible();
  const heads = await page.locator("main h2").allInnerTexts();
  expect(heads.map((h) => h.replace(/\s+\d+$/, "").trim()).filter((h) => ["Decide", "Next in order", "Board"].includes(h))).toEqual(["Decide", "Next in order", "Board"]);
  await expect(page.getByTestId("navigator-column")).toHaveCount(0);
  await expect(page.getByTestId("navigator-next-row")).toHaveCount(5);
  await expect(page.getByTestId("navigator-next-row").first()).toContainText("Starts after ACME-241 merges");
  expect(await sideways(page)).toBeLessThanOrEqual(1);
  // Thumb-sized targets.
  for (const b of await page.getByTestId("navigator-decide").getByRole("button").all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  }
  for (const r of await page.getByTestId("navigator-next-row").all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  // A ticket fills the screen, and Navigator is in the Menu, not the bar.
  await page.getByTestId("navigator-stagelist").getByTestId("navigator-card").first().click();
  const box = await page.getByTestId("navigator-ticket").boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(389);
  await page.goBack();
  await expect(page.getByTestId("phone-bar-menu")).toBeVisible();
  await expect(page.getByTestId("phone-bar").getByRole("link", { name: /Navigator/ })).toHaveCount(0);
  await page.getByTestId("phone-bar-menu").click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Navigator" })).toBeVisible();
});

// ── Accessibility ────────────────────────────────────────────────────

test("axe: the board, the order, a ticket, a phone and the states", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await expect(card(page, "ACME-241")).toBeVisible();
  await axe(page, "board");
  await page.goto("/navigator?tab=order");
  await expect(page.getByTestId("navigator-wave").first()).toBeVisible();
  await axe(page, "order of work");
  await page.goto("/navigator?item=ACME-246");
  await expect(page.getByTestId("navigator-rules")).toBeVisible();
  await axe(page, "ticket");
  await page.goto("/navigator?item=ACME-251");
  await expect(page.getByTestId("navigator-ticket-suggestions")).toBeVisible();
  await axe(page, "ticket with suggestions");
  await open(page, "kanban");
  await expect(page.getByTestId("navigator-throughput")).toBeVisible();
  await axe(page, "kanban");
  await open(page, "scrum", {}, "/navigator", PHONE);
  await expect(page.getByTestId("navigator-decide")).toBeVisible();
  await axe(page, "phone");
  for (const s of ["no_sprint", "not_connected", "app_old", "error"] as const) {
    await open(page, s);
    await expect(page.getByTestId(`navigator-${s === "no_sprint" ? "no-sprint" : s === "not_connected" ? "not-connected" : s === "app_old" ? "app-old" : "error"}`)).toBeVisible();
    await axe(page, s);
  }
});

test("the old /course address goes to Navigator and keeps the ticket", async ({ page }) => {
  await open(page);
  await page.goto("/course?item=ACME-246");
  await expect(page).toHaveURL(/\/navigator\/?\?item=ACME-246$/);
});

test("an answer that is being made again says so and is looked at again within two seconds", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", {
    requests,
    tweak: (d) => {
      // The first answers say a newer one is on its way; a later one does not.
      d.updating = requests.length < 3;
    },
  });
  await expect(page.getByTestId("navigator-updating")).toBeVisible();
  const before = requests.length;
  await expect.poll(() => requests.length, { timeout: 6_000 }).toBeGreaterThan(before);
});

test("an order suggestion read from the app map shows its reason and what each ticket touches", async ({ page }) => {
  const why =
    "ACME-249's screen calls the endpoint ACME-246 changes (api/routes/orders.rs:42 called from web/src/checkout.tsx:88).";
  await open(page, "scrum", {
    mutate: (d) => {
      d.suggestions.unshift({
        id: "sg-map-249",
        kind: "order",
        text: "Start ACME-249 after ACME-246 merges",
        why,
        evidence: [
          { text: "ACME-249's screen calls the endpoint ACME-246 changes (api/routes/orders.rs:42 called from web/src/checkout.tsx:88)", repo: "acme/api", path: "routes/orders.rs", line: 42 },
          { text: "ACME-249 changes web/src/checkout.tsx", repo: "acme/web", path: "src/checkout.tsx", line: 88 },
        ],
        action: { kind: "add_rule", label: "Add the rule", payload: { subject_key: "ACME-249", kind: "start_after", object_key: "ACME-246", condition: "merged" } },
        keys: ["ACME-249", "ACME-246"],
      });
      for (const i of d.items) {
        if (i.key === "ACME-249") i.touches = ["Checkout journey", "Orders API"];
      }
      d.unknowns.push("The app map is older than a month, so order is read from plans and pull requests only. Build the map again to include it.");
    },
  });
  const s = sug(page, "Start ACME-249 after ACME-246 merges");
  await expect(s.getByTestId("navigator-why")).toContainText("screen calls the endpoint ACME-246 changes");
  await expect(s.getByTestId("navigator-why")).toContainText("api/routes/orders.rs:42 called from web/src/checkout.tsx:88");
  await expect(s.getByTestId("navigator-evidence").first()).toContainText("acme/api");
  await expect(card(page, "ACME-249").getByTestId("navigator-touches")).toContainText("Touches: Checkout journey, Orders API");
  await expect(page.getByTestId("navigator-unknowns")).toContainText("The app map is older than a month");
  await expect(card(page, "ACME-246").getByTestId("navigator-touches")).toHaveCount(0);
});
