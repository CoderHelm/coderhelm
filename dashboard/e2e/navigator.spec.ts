import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { forecastOf, openCourse, type CourseOpts, type CourseState, type Sent } from "./navigator-data";

// Navigator with an invented team (Acme, ACME-* tickets, Dana, Marco, Priya):
// is the sprint on track, what needs a decision (act, "Not now", undo, a
// refusal), what to start next, every ticket by stage, the full order of
// work, one ticket beside the page (deep link, Back, focus), order rules (add,
// a cycle refused, remove), the plan and giving, a kanban board, every state
// that is not the sprint, the phone's one column, and WCAG 2.2 AA.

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
const sug = (page: Page, id: string) => page.locator(`[data-testid=navigator-suggestion][data-id="${id}"]`);
const fact = (page: Page, key: string) => page.locator(`[data-testid=navigator-fact][data-fact="${key}"]`);
/** "Not now" sits in the row's menu. */
async function notNow(page: Page, id: string) {
  await sug(page, id).getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: /^Not now/ }).click();
}

async function open(page: Page, state: CourseState = "scrum", opts: CourseOpts = {}, path = "/navigator", viewport = DESKTOP) {
  const sent: Sent[] = [];
  await openCourse(page, state, viewport, sent, opts, path);
  return sent;
}

test.describe.configure({ mode: "parallel" });

test("Navigator is in the menu, right after For you", async ({ page }) => {
  await open(page);
  const nav = page.getByTestId("main-nav");
  // The menu is drawn after the shell knows the person's role: wait for it, then compare.
  await expect(nav.getByRole("link", { name: "Navigator" })).toBeVisible();
  await expect
    .poll(async () => (await nav.getByRole("link").allInnerTexts()).slice(0, 4).map((n) => n.trim()))
    .toEqual(["For you", "Navigator", "Chat", "Runs"]);
  await expect(nav.getByRole("link", { name: "Navigator" })).toHaveAttribute("aria-current", "page");
});

test("the first screen says whether the sprint is on track, and each number shows its tickets", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sprint 24");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ends");
  await expect(page.getByTestId("navigator-synced")).toHaveText("Jira read 2 min ago");
  await expect(page.getByTestId("navigator-progress")).toHaveText(/^3 of 12 done · \d+ of 9 working days left$/);
  await expect(page.getByTestId("navigator-headline")).toHaveText(/^Likely 8 of 12 tickets done by .+\.$/);
  await expect(page.getByTestId("navigator-sure")).toHaveText("2 of the team\u2019s last 3 sprints did at least that well from this point. None of them finished everything.");
  // How it is worked out is one click away: the sprints it is read from.
  await expect(page.getByTestId("navigator-past")).toBeHidden();
  await page.getByText("How this is worked out").click();
  await expect(page.getByTestId("navigator-past").locator("tbody tr")).toHaveCount(3);
  expect(await sideways(page)).toBeLessThanOrEqual(1);
  // The forecast leaves 4 of the 12 out, and the number opens exactly those 4.
  await expect(fact(page, "late")).toHaveText("4 likely late");
  await fact(page, "late").click();
  await expect(page).toHaveURL(/show=late/);
  await expect(page.getByTestId("navigator-main").getByTestId("navigator-card")).toHaveCount(4);
  await expect(card(page, "ACME-250")).toBeVisible();
  // What CoderHelm can't see is said, not hidden.
  await expect(page.getByTestId("navigator-unknowns")).toContainText("Deploy state is unknown for acme/web");
});

test("with too little history the page says so, never 0, and what may be late is not known", async ({ page }) => {
  await open(page, "scrum", { tweak: (d) => { d.forecast = forecastOf(d.items, null); } });
  const top = page.getByTestId("navigator-forecast");
  await expect(page.getByTestId("navigator-headline")).toHaveText("3 of 12 tickets done.");
  await expect(page.getByTestId("navigator-basis")).toContainText("There isn\u2019t enough history to forecast yet");
  await expect(top).not.toContainText(/\b0 of/);
  await expect(top).not.toContainText("likely");
  // What may be late is not known: no count of it, never a 0.
  await expect(fact(page, "late")).toHaveCount(0);
  await expect(page.getByTestId("navigator-method")).toHaveCount(0);
});

test("a forecast that covers the sprint says on track, with nothing likely late", async ({ page }) => {
  await open(page, "scrum", { tweak: (d) => { d.forecast = forecastOf(d.items, d.items.length); } });
  await expect(page.getByTestId("navigator-headline")).toContainText("All 12 tickets are likely done by");
  // Nothing to show, so no count of it, and no filter offers it.
  await expect(fact(page, "late")).toHaveCount(0);
  await expect(page.getByTestId("navigator-help")).toHaveCount(0);
  await expect(page.locator('[data-testid=navigator-filter][data-filter="late"]')).toHaveCount(0);
});

test("the sprint line has no count of tickets left out", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("navigator-forecast")).toBeVisible();
  await expect(page.getByText(/left out/)).toHaveCount(0);
});

test("every ticket is in a column by stage, with who has it and what it waits on", async ({ page }) => {
  await open(page);
  await expect(card(page, "ACME-241")).toBeVisible();
  const cols = await page.getByTestId("navigator-column").evaluateAll((els) => els.map((e) => e.getAttribute("data-stage")));
  expect(cols).toEqual(["not_started", "in_progress", "in_review", "done"]);
  const c = card(page, "ACME-246");
  await expect(c).toContainText("CoderHelm");
  await expect(c).toContainText("Pick a saved address at checkout");
  await expect(c.getByTestId("navigator-wait")).toHaveText("Waiting for ACME-241 to merge, then CoderHelm starts");
  // A rule that is met holds nothing, so it is not on the card.
  await expect(card(page, "ACME-244").getByTestId("navigator-wait")).toHaveCount(0);
  await expect(card(page, "ACME-249")).toContainText("Nobody yet");
  await expect(card(page, "ACME-251")).toContainText("Dana Ortiz");
  // The stuck ticket is marked on its card.
  await expect(card(page, "ACME-245")).toContainText("Stuck");
  await expect(c).toHaveAttribute("href", /\/navigator\/?\?item=ACME-246$/);
});

for (const width of [1440, 1024, 800]) {
  test(`every column is whole at ${width} px: nothing to scroll sideways, nothing cut`, async ({ page }) => {
    await open(page, "scrum", {}, "/navigator", { width, height: 900 });
    await expect(page.getByTestId("navigator-column")).toHaveCount(4);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    const cut = await page.getByTestId("navigator-main").evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).overflowX !== "visible").length,
    );
    expect(cut).toBe(0);
  });
}

test("the order of work is waves, each with why", async ({ page }) => {
  await open(page);
  await page.getByTestId("navigator-full-order").click();
  await expect(page).toHaveURL(/tab=order/);
  const waves = page.getByTestId("navigator-wave");
  await expect(waves).toHaveCount(5);
  await expect(waves.nth(0)).toContainText("Now, in parallel");
  await expect(waves.nth(0)).toContainText("No shared files, so these run at once");
  await expect(waves.nth(2)).toContainText("Deploy in this order");
  await expect(waves.nth(2)).toContainText("Migration 0042 adds orders.delivery_window");
  await expect(waves.nth(2).getByTestId("navigator-card")).toHaveCount(2);
  await expect(waves.nth(4)).toContainText("ACME-250");
  // And back to the sprint.
  await page.getByTestId("navigator-order-back").click();
  await expect(page).not.toHaveURL(/tab=/);
  await expect(page.getByTestId("navigator-forecast")).toBeVisible();
});

test("an old link with view=order still opens the full order", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator?view=order");
  await expect(page.getByTestId("navigator-waves")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Full order" })).toBeVisible();
});

test("what to start next: what can start comes first, each row says why, and opens its ticket", async ({ page }) => {
  await open(page);
  const rows = page.getByTestId("navigator-next-row");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toHaveAttribute("data-key", "ACME-244");
  await expect(rows.first()).toContainText("Can start now.");
  await expect(page.locator('[data-testid=navigator-next-row][data-key="ACME-246"]')).toContainText("Waits on ACME-241 to merge");
  await rows.first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/item=ACME-244/);
  await expect(page.getByTestId("navigator-ticket")).toBeVisible();
});

test("an order rule can be added from the full order", async ({ page }) => {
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
  const s = sug(page, "sg-order-251");
  await expect(s).toContainText("Start ACME-251 after ACME-246 merges");
  await expect(s).toContainText("Order");
  await s.getByText("Why", { exact: true }).click();
  await expect(s.getByTestId("navigator-why")).toContainText("Read in the code");
  const ev = s.getByTestId("navigator-evidence");
  await expect(ev).toHaveCount(2);
  await expect(ev.first()).toContainText("acme/web");
  await expect(ev.first()).toContainText("receipt.tsx:31");
  // Two stuck tickets and three suggestions: ACME-249's plan suggestion is on its stuck row, one row per ticket.
  await expect(page.getByTestId("navigator-decide").getByRole("heading", { level: 2 })).toContainText("5");
  const r249 = page.getByTestId("navigator-decide").locator('[data-testid="navigator-stuck"][data-key="ACME-249"]');
  await expect(r249.getByTestId("navigator-also")).toContainText("Plan more");
  await expect(sug(page, "sg-plan-249")).toHaveCount(0);
});

test("accepting a suggestion does it at once, and Undo takes a rule back", async ({ page }) => {
  const sent = await open(page);
  const s = sug(page, "sg-order-251");
  await s.getByTestId("navigator-accept").click();
  await expect(s.getByTestId("navigator-suggestion-done")).toContainText("Rule added");
  expect(bodies(sent, "/api/navigator/suggestions/sg-order-251/accept")).toHaveLength(1);
  // The card for ACME-251 now says what it waits on.
  await expect(card(page, "ACME-251").getByTestId("navigator-wait")).toContainText("Waits on ACME-246 to merge");
  await s.getByTestId("navigator-undo").click();
  await expect(s).toBeHidden();
  expect(sent.filter((x) => x.method === "DELETE" && x.path.startsWith("/api/navigator/rules/"))).toHaveLength(1);
  await expect(card(page, "ACME-251").getByTestId("navigator-wait")).toHaveCount(0);
});

test("a suggestion the server refuses comes back with its words", async ({ page }) => {
  await open(page, "scrum", { failAccept: ["sg-give-251"] });
  const s = sug(page, "sg-give-251");
  await s.getByTestId("navigator-accept").click();
  await expect(s.getByTestId("navigator-suggestion-error")).toContainText("already has a reviewer");
  await expect(s.getByTestId("navigator-accept")).toBeVisible();
});

test("Not now is held a few seconds so it can be taken back, then sent", async ({ page }) => {
  await page.clock.install();
  const sent = await open(page);
  const s = sug(page, "sg-par-244");
  await notNow(page, "sg-par-244");
  await expect(s.getByTestId("navigator-suggestion-done")).toContainText("Hidden until something changes");
  await s.getByTestId("navigator-undo").click();
  await expect(s.getByTestId("navigator-accept")).toBeVisible();
  await page.clock.runFor(7000);
  expect(bodies(sent, "/api/navigator/suggestions/sg-par-244/dismiss")).toHaveLength(0);
  await notNow(page, "sg-par-244");
  await page.clock.runFor(7000);
  await expect.poll(() => bodies(sent, "/api/navigator/suggestions/sg-par-244/dismiss").length).toBe(1);
  await expect(page.getByTestId("navigator-decide").getByRole("heading", { level: 2 })).toContainText("4");
});

test("a Not now the server can't save brings the suggestion back", async ({ page }) => {
  await page.clock.install();
  await open(page, "scrum", { failDismiss: true });
  const s = sug(page, "sg-par-244");
  await notNow(page, "sg-par-244");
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
  await expect(rows.first()).toContainText("has waited 2 days");
  await expect(rows.first()).toContainText("nobody has been asked");
  // Its action is the suggestion the server linked, so it lives in one place.
  await expect(sug(page, "sg-review-245")).toHaveCount(0);
  await rows.first().getByTestId("navigator-stuck-action").click();
  await expect.poll(() => bodies(sent, "/api/navigator/suggestions/sg-review-245/accept").length).toBe(1);
  // It was done, so the row is gone and the server's words are said.
  await expect(page.getByTestId("toast")).toContainText("Asked Dana in Slack");
  await expect(page.getByTestId("navigator-stuck")).toHaveCount(1);
  // A row with no action still opens its ticket.
  await rows.first().getByTestId("navigator-stuck-open").click();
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
  await expect(d.getByTestId("navigator-start-wait")).toContainText("Waiting for ACME-241 to merge, then CoderHelm starts");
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
  await d.getByTestId("navigator-rule-toggle").click();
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
  // Ordinary use doesn't need the form: it opens on request.
  await expect(d.getByTestId("navigator-rule-form")).toHaveCount(0);
  await expect(d.getByTestId("navigator-rule-toggle")).toHaveAttribute("aria-expanded", "false");
  await d.getByTestId("navigator-rule-toggle").click();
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
  await d2.getByTestId("navigator-rule-toggle").click();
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
  // The order CoderHelm suggests is carried by the give button, so it isn't a card here too.
  await expect(s).toHaveCount(1);
  await expect(d.getByTestId("navigator-give")).toHaveText("Give to CoderHelm, start after ACME-246 merges");
  await s.getByTestId("navigator-accept").click();
  await expect.poll(() => bodies(sent, "/api/navigator/suggestions/sg-give-251/accept")).toHaveLength(1);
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
  const sent = await open(page, "scrum", {}, "/navigator?item=ACME-238");
  await page.getByTestId("navigator-give").click();
  await expect(page.getByTestId("fy-give-sheet")).toBeVisible();
  await page.getByTestId("fy-give-confirm").click();
  await expect.poll(() => bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-238", plan_first: false }]);

  await page.goto("/navigator?item=ACME-241");
  await page.getByTestId("navigator-give-back").click();
  await page.getByRole("button", { name: "Give it back" }).click();
  await expect.poll(() => sent.filter((x) => x.path === "/api/navigator/items/ACME-241/give-back").length).toBe(1);
});

test("giving back on a server without it says so and hides the button", async ({ page }) => {
  await open(page, "scrum", { noGiveBack: true }, "/navigator?item=ACME-241");
  await page.getByTestId("navigator-give-back").click();
  await page.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByText("isn't available on this install yet")).toBeVisible();
  await expect(page.getByTestId("navigator-give-back")).toHaveCount(0);
});

test("a missing give-back on one ticket does not hide it on the next", async ({ page }) => {
  await open(page, "scrum", { noGiveBack: true });
  await card(page, "ACME-247").click();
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

test("a long list of decisions shows the first five and the rest on request", async ({ page }) => {
  await open(page, "scrum", {
    mutate: (d) => {
      const s = d.suggestions.find((x) => x.id === "sg-par-244")!;
      for (let n = 0; n < 6; n++) d.suggestions.push({ ...s, id: `sg-more-${n}` });
    },
  });
  const rows = page.getByTestId("navigator-decide").getByRole("article");
  await expect(rows).toHaveCount(5);
  // Stuck work comes first.
  await expect(rows.nth(0)).toHaveAttribute("data-testid", "navigator-stuck");
  await expect(rows.nth(1)).toHaveAttribute("data-testid", "navigator-stuck");
  const more = page.getByTestId("navigator-decide-more");
  await expect(more).toHaveText("Show 6 more");
  await more.click();
  await expect(rows).toHaveCount(11);
  await expect(more).toHaveText("Show fewer");
});

test("with nothing stuck and nothing to suggest, it says so", async ({ page }) => {
  await open(page, "scrum", { mutate: (d) => { d.stuck = []; d.suggestions = []; } });
  await expect(page.getByTestId("navigator-nothing-to-decide")).toContainText("Nothing is stuck");
});

test("the picker changes the board", async ({ page }) => {
  await open(page);
  await page.getByRole("combobox", { name: "Sprint or board" }).click();
  await page.getByRole("option", { name: /Acme Platform flow/ }).click();
  await expect(page).toHaveURL(/board=b2/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Acme Platform flow");
  // Always a way back.
  await page.getByTestId("navigator-back-to-team").click();
  await expect(page).not.toHaveURL(/board=/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sprint 24");
});

// ── Kanban and the states that are not a board ──────────────────────

test("a kanban board shows throughput and how old work in progress is, not a sprint forecast", async ({ page }) => {
  await open(page, "kanban");
  await expect(page.getByTestId("navigator-headline")).toHaveText("6 finished in the last 14 days.");
  await expect(page.getByTestId("navigator-basis")).toHaveText("Work in progress is usually 3 days old; the oldest, ACME-312, is 9 days old.");
  await expect(page.getByTestId("navigator-chart")).toHaveCount(0);
  await expect(page.getByTestId("navigator-method")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("ends");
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
  // The server names the view: an empty board is still the board's, not "none of these are yours".
  await open(page, "empty", { mutate: (d) => { d.view = "mine"; d.counts = { mine: 0, everyone: 0 }; } });
  await expect(page.getByTestId("navigator-no-items")).toBeVisible();
  await open(page, "not_connected");
  await expect(page.getByTestId("navigator-not-connected").getByRole("link", { name: "Connect Jira" })).toHaveAttribute("href", /\/settings\/integrations\/jira/);
  await open(page, "app_old");
  await expect(page.getByTestId("navigator-app-old")).toContainText("Update the CoderHelm Jira app");
  await open(page, "old");
  await expect(page.getByTestId("navigator-old")).toContainText(/doesn.t serve Navigator yet/);
});

// ── Phone ────────────────────────────────────────────────────────────

test("on a phone it is one column: what needs a decision, what to start next, then every ticket", async ({ page }) => {
  await open(page, "scrum", {}, "/navigator", PHONE);
  await expect(page.getByTestId("navigator-decide")).toBeVisible();
  const heads = await page.locator("main h2").allInnerTexts();
  expect(heads.map((h) => h.replace(/\s+\d+$/, "").trim()).filter((h) => ["Needs a decision", "Start next", "All tickets"].includes(h))).toEqual(["Needs a decision", "Start next", "All tickets"]);
  await expect(page.getByTestId("navigator-column")).toHaveCount(0);
  await expect(page.getByTestId("navigator-next-row")).toHaveCount(5);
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
  await expect(page.getByTestId("navigator-headline")).toContainText("finished in the last");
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
  const s = sug(page, "sg-map-249");
  await expect(s.getByTestId("navigator-why")).toContainText("screen calls the endpoint ACME-246 changes");
  await expect(s.getByTestId("navigator-why")).toContainText("api/routes/orders.rs:42 called from web/src/checkout.tsx:88");
  await expect(s.getByTestId("navigator-evidence").first()).toContainText("acme/api");
  await expect(card(page, "ACME-249").getByTestId("navigator-touches")).toContainText("Touches: Checkout journey, Orders API");
  await expect(page.getByTestId("navigator-unknowns")).toContainText("The app map is older than a month");
  await expect(card(page, "ACME-246").getByTestId("navigator-touches")).toHaveCount(0);
});
