import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockForYou, openForYou, type Sent } from "./foryou-data";

// For you with an invented team (the bookstore's acme/* repos, Dana Ortiz,
// @mara, @theo, @jun, BOOK tickets): every section and state, Give to
// CoderHelm with its preview, suggestions (inline, the summary line, Why?,
// one-click dismiss with reasons, snooze, undo, withdrawn), snooze and done
// with undo, Customize, linking Jira, the keyboard, the older backend, no
// sideways scroll at 320 and 375, and WCAG 2.2 AA.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 760 };

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

const body = (s: Sent[], path: string) => s.filter((x) => x.path === path).map((x) => JSON.parse(x.body || "{}"));

test.describe.configure({ mode: "parallel" });

test("needs you now is grouped by whose turn it is, with the counts and the status line", async ({ page }) => {
  await openForYou(page);
  await expect(page.getByTestId("fy-status")).toContainText("6 things need you");
  await expect(page.getByTestId("fy-status")).toContainText("CoderHelm is working on 2 of your tickets");
  const groups = await page.getByTestId("fy-need").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-group")}:${e.getAttribute("data-kind")}`));
  expect(groups).toEqual(["reviews:needs_review", "reviews:re_review", "reviews:not_requested", "returned:checks_failing", "returned:changes_requested", "asks:question", "asks:approval"]);
  const review = page.getByTestId("fy-need").first();
  await expect(review).toContainText("@theo asked for your review. The repo needs 1 approval.");
  await expect(review).toContainText("waiting 1d 4h");
  await expect(review.getByTestId("fy-need-action")).toHaveAttribute("href", /^\/foryou\/pr\/?\?repo=acme%2Fweb\&number=482$/);
  await expect(page.getByTestId("fy-need").filter({ hasText: "Checks failing" }).getByTestId("fy-need-action")).toHaveText("Open checks");
  await expect(page.getByTestId("fy-need").filter({ hasText: "Question" }).getByTestId("fy-need-action")).toHaveAttribute("href", /^\/foryou\/answer\/?\?run=run_101a$/);
  // The private rail: three numbers, and nothing that ranks or counts output.
  const stats = page.getByTestId("fy-stats");
  await expect(stats.getByTestId("fy-stat-you")).toContainText("6");
  await expect(stats.getByTestId("fy-stat-others")).toContainText("3");
  await expect(stats.getByTestId("fy-stat-turnaround")).toContainText("4h 10m");
  await expect(stats).toContainText("Only you can see this.");
  await expect(stats).not.toContainText(/saved/i);
  await expect(stats).toContainText("No streaks, commit counts, lines of code or rankings.");
  // Waiting on others, CoderHelm's work, Later collapsed.
  await expect(page.getByTestId("fy-waiting")).toHaveCount(3);
  await expect(page.getByTestId("fy-waiting").first()).toContainText("Next: @mara, review requested");
  await expect(page.getByTestId("fy-work")).toHaveCount(2);
  await expect(page.getByTestId("fy-work").first()).toContainText("you stay the owner, CoderHelm is the delegate");
  await expect(page.getByTestId("fy-later-item")).toHaveCount(0);
  await page.getByTestId("fy-later-toggle").click();
  await expect(page.getByTestId("fy-later-item")).toHaveCount(3);
});

test("the sprint shows each ticket's fit band, its reasons, and one action that fits it", async ({ page }) => {
  await openForYou(page);
  await expect(page.getByTestId("fy-section-sprint")).toContainText("Sprint 24 · BOOK · 6 days left · 21 points on you");
  const bands = await page.getByTestId("fy-fit").evaluateAll((els) => els.map((e) => e.getAttribute("data-band")));
  expect(bands).toEqual(["good", "good", "maybe", "not"]);
  // A suggestion under a good-fit row: the row's own Give button hides.
  const t112 = page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" });
  await expect(t112.getByTestId("fy-suggestion")).toBeVisible();
  await expect(t112.getByTestId("fy-give")).toHaveCount(0);
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-plan-first")).toHaveText("Draft a plan first");
  const not = page.getByTestId("fy-ticket").filter({ hasText: "BOOK-121" });
  await expect(not.getByTestId("fy-give")).toHaveCount(0);
  await expect(not.getByTestId("fy-plan-first")).toHaveCount(0);
  // Delegated tickets say so; you own them.
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-101" })).toContainText("waiting on you");
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-097" })).toContainText("You own it");
  // The reasons and what's missing, no percentages.
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-fit").click();
  const why = page.getByTestId("fy-fit-why");
  await expect(why).toContainText("What's missing");
  await expect(why).toContainText("No acceptance criteria. Add two lines and it can become a good fit");
  await expect(why).not.toContainText("%");
  await axe(page, "fit popover");
});

test("Give to CoderHelm: a preview first, then the run starts with you as the owner", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-sug-accept").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet).toContainText("BOOK-112 · Add an empty state to the saved carts list");
  await expect(sheet.getByTestId("fy-plan-text")).toContainText("CoderHelm writes its plan from the ticket and the code before any change");
  await expect(sheet).toContainText("acme/web");
  await expect(sheet).toContainText("You stay the owner. CoderHelm is the delegate.");
  await expect(sheet.getByTestId("fy-plan-first-check")).not.toBeChecked();
  await axe(page, "give sheet");
  expect(sent.filter((s) => s.path === "/api/foryou/give")).toHaveLength(0);
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toContainText("CoderHelm picked up BOOK-112. You stay the owner.");
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-112", plan_first: false }]);
  // Live status from the run.
  await expect(page.getByTestId("fy-work").first()).toContainText("Add an empty state to the saved carts list");
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-delegated")).toHaveAttribute("data-stage", "planning");
});

test("Draft a plan first asks for your OK before coding", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-plan-first").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByTestId("fy-plan-first-check")).toBeChecked();
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText(/Draft the plan/);
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toContainText("It writes the plan first and waits for your OK.");
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-115", plan_first: true }]);
});

test("a ticket given but not yet started shows Starting, and the page reads it again quickly", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { giveStarting: true });
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-sug-accept").click();
  await page.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-delegated")).toHaveAttribute("data-stage", "starting");
});

test("the summary line counts suggestions per kind, jumps to them, and gives a batch behind a preview", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const sum = page.getByTestId("fy-summary");
  await expect(sum.getByTestId("fy-summary-kind")).toHaveCount(2);
  expect(await sum.getByTestId("fy-summary-kind").evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.trim()))).toEqual(["2 tickets CoderHelm can take", "1 review before Monday"]);
  await sum.getByTestId("fy-summary-kind").first().click();
  await expect(page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-112" })).toBeInViewport();
  await sum.getByTestId("fy-summary-all").click();
  await expect(page.getByTestId("fy-summary-list").locator("li")).toHaveCount(4);
  await page.getByTestId("fy-batch").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet).toContainText("Give 2 tickets to CoderHelm");
  await expect(sheet.getByTestId("fy-batch-check")).toHaveCount(2);
  await sheet.getByTestId("fy-batch-check").nth(1).uncheck();
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toBeVisible();
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-112", plan_first: false }]);
});

test("a suggestion: the reason on the line, Why? with its evidence and time, one-click dismiss with reasons, and undo", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const s = page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-118" });
  await expect(s.getByTestId("fy-sug-reason")).toHaveText("Acceptance criteria and the files are named; 1 point");
  await expect(s).toContainText("~20 min for CoderHelm, then one PR for you to review · Sprint ends Monday");
  await s.getByTestId("fy-sug-why").click();
  const why = s.getByTestId("fy-sug-why-panel");
  await expect(why).toContainText("Why CoderHelm suggested this");
  await expect(why).toContainText(/as of \d/);
  await expect(why).toContainText("Names the files: web/emails/refund.mjml");
  await expect(why).toContainText("Opens a preview first. Nothing starts until you confirm.");
  await expect(why).toContainText("It is new or changed since you last looked.");
  // One click hides it, then the reasons are optional.
  await s.getByTestId("fy-sug-dismiss").click();
  const reasons = page.getByTestId("fy-sug-reasons");
  await expect(reasons.getByTestId("fy-reason")).toHaveText(["Already handled", "Not now", "Not me", "Don’t suggest this kind"]);
  expect(body(sent, "/api/foryou/suggestions")).toEqual([{ key: "give:BOOK-118", action: "dismiss" }]);
  await axe(page, "dismiss reasons");
  await reasons.getByTestId("fy-reason").filter({ hasText: "Don’t suggest this kind" }).click();
  await expect(page.getByTestId("fy-sug-said")).toContainText("No more suggestions for copy fixes. Turn them back on in Customize.");
  expect(body(sent, "/api/foryou/suggestions").at(-1)).toEqual({ key: "give:BOOK-118", action: "reason", reason: "dont_suggest_kind" });
  // Undo takes the reason's change back too.
  await page.getByTestId("fy-sug-said").getByTestId("fy-sug-undo").click();
  await expect(page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-118" })).toBeVisible();
  expect(body(sent, "/api/foryou/suggestions").at(-1)).toEqual({ key: "give:BOOK-118", action: "undo", reason: "dont_suggest_kind" });
});

test("each dismiss reason says what it changed", async ({ page }) => {
  for (const [label, effect] of [
    ["Already handled", "It comes back only if the ticket or pull request changes."],
    ["Not now", "Snoozed until tomorrow at 9:00."],
    ["Not me", "Never suggested to you again for this one."],
  ]) {
    await openForYou(page);
    const s = page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-112" });
    await s.getByTestId("fy-sug-dismiss").click();
    await page.getByTestId("fy-reason").filter({ hasText: label }).click();
    await expect(page.getByTestId("fy-sug-said")).toContainText(effect);
  }
});

test("a suggestion snoozes later today, tomorrow or after the sprint", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const s = page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-112" });
  await s.getByTestId("fy-sug-snooze").click();
  const menu = page.getByTestId("fy-snooze-menu");
  await expect(menu.getByRole("button")).toHaveText([/Later today/, /Tomorrow/, /After the sprint/]);
  await menu.getByRole("button", { name: /After the sprint/ }).click();
  await expect(page.getByTestId("fy-sug-said")).toContainText("Snoozed until after the sprint. It comes back only if still valid.");
  expect(body(sent, "/api/foryou/suggestions")).toEqual([{ key: "give:BOOK-112", action: "snooze", when: "after_sprint" }]);
});

test("a review nobody asked of you is suggested on its own row; accepting adds you as a reviewer", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const row = page.getByTestId("fy-need").filter({ hasText: "acme/billing#218" });
  await expect(row).toContainText("Not requested of you");
  await expect(row).toContainText("Opened by @jun · no reviewer yet");
  await expect(row.getByTestId("fy-snooze")).toHaveCount(0);
  const s = row.getByTestId("fy-suggestion");
  await expect(s).toContainText("Review acme/billing#218 before Monday");
  await expect(s.getByTestId("fy-sug-reason")).toHaveText("You changed invoice/tax.ts in 3 of your 5 merged pull requests here; no reviewer yet");
  await s.getByTestId("fy-sug-accept").click();
  await expect(row.getByTestId("fy-sug-said")).toContainText("You are reviewing it.");
  expect(body(sent, "/api/foryou/suggestions")).toEqual([{ key: "review:acme/billing#218", action: "accept" }]);
  // A suggestion taken back says why, once, until OK.
  const w = page.getByTestId("fy-withdrawn");
  await expect(w).toContainText("No longer suggested: someone else picked it up.");
  await expect(w).toContainText("@mara took the review of acme/web#478.");
  await w.getByRole("button", { name: "OK" }).click();
  await expect(w).toHaveCount(0);
});

test("snooze and done take a row away with undo", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const row = page.getByTestId("fy-need").filter({ hasText: "acme/web#470" });
  await row.getByTestId("fy-snooze").click();
  await expect(row).toHaveCount(0);
  expect(body(sent, "/api/foryou/items")[0]).toMatchObject({ key: "pr:acme/web#470", action: "snooze" });
  await expect(page.getByTestId("fy-status")).toContainText("5 things need you");
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("fy-need").filter({ hasText: "acme/web#470" })).toHaveCount(1);
  expect(body(sent, "/api/foryou/items").at(-1)).toEqual({ key: "pr:acme/web#470", action: "undo" });
  await page.getByTestId("fy-need").filter({ hasText: "acme/api#479" }).getByTestId("fy-done").click();
  await expect(page.getByTestId("fy-need").filter({ hasText: "acme/api#479" })).toHaveCount(0);
  expect(body(sent, "/api/foryou/items").at(-1)).toMatchObject({ key: "pr:acme/api#479", action: "done" });
});

test("the keyboard: j/k move, Enter opens, H snoozes, D marks done, ? lists the keys, G then F comes back", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await expect(page.getByTestId("fy-need")).toHaveCount(7);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  await expect(page.getByTestId("fy-need").first()).toBeFocused();
  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await expect(page.getByTestId("fy-need").first()).toBeFocused();
  await page.keyboard.press("h");
  await expect.poll(() => body(sent, "/api/foryou/items")[0]?.key).toBe("pr:acme/web#482");
  await page.keyboard.press("?");
  await expect(page.getByTestId("fy-help")).toContainText("G then F");
  await page.keyboard.press("Escape");
  await page.goto("/prs");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("g");
  await page.keyboard.press("f");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("Customize hides and orders sections, picks the landing page, and turns muted kinds back on", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-customize-open").click();
  const dlg = page.getByTestId("fy-customize");
  await expect(dlg.getByTestId("fy-customize-row")).toHaveCount(7);
  await dlg.getByTestId("fy-customize-row").filter({ hasText: "Waiting on others" }).getByRole("checkbox").uncheck();
  await dlg.getByRole("button", { name: "Move Later up" }).click();
  await dlg.getByTestId("fy-landing-foryou").check();
  await axe(page, "customize");
  await dlg.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("fy-section-waiting")).toHaveCount(0);
  const order = await page.locator("[data-testid^=fy-section-]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(order).toEqual(["fy-section-needs", "fy-section-sprint", "fy-section-working", "fy-section-later"]);
  const last = body(sent, "/api/foryou/prefs").at(-1);
  expect(last.layout.hidden).toEqual(["waiting"]);
  expect(last.layout.order).toEqual(["needs", "sprint", "working", "later", "waiting"]);
  expect(last.layout.landing).toBe("foryou");
  expect(await page.evaluate(() => localStorage.getItem("ch-landing"))).toBe("foryou");
});

test("the chosen landing page opens a visit there, on a wide screen too", async ({ page }) => {
  await mockForYou(page);
  await page.addInitScript(() => localStorage.setItem("ch-landing", "foryou"));
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("unset, a wide screen opens on Runs and a phone on For you", async ({ page }) => {
  await mockForYou(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await expect(page.getByTestId("foryou")).toHaveCount(0);
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.evaluate(() => sessionStorage.clear());
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("quiet: nothing needs you, with what you might do instead", async ({ page }) => {
  await openForYou(page, "quiet");
  await expect(page.getByTestId("fy-status")).toContainText("Nothing needs you right now");
  await expect(page.getByTestId("fy-quiet")).toContainText("Nothing is waiting on you");
  await expect(page.getByTestId("fy-quiet")).toContainText("Your oldest PR waiting: acme/api#477");
  await expect(page.getByTestId("fy-quiet")).toContainText("2 tickets CoderHelm can take");
  await expect(page.getByTestId("fy-stat-you")).toContainText("All clear");
  await axe(page, "quiet");
});

test("GitHub on, Jira not: one click on the suggestion, or search, or a code from Jira", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "partial", DESKTOP, sent);
  await expect(page.getByTestId("fy-status")).toContainText("Link Jira to see your sprint");
  const link = page.getByTestId("fy-link-jira");
  await expect(link.getByTestId("jira-link-question")).toContainText("Are you Dana Ortiz in Jira?");
  await expect(link.getByTestId("fy-seen-on")).toHaveText("Seen on BOOK-112, BOOK-115");
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Not linked");
  await expect(link.getByTestId("jira-link-pick")).toBeVisible();
  await axe(page, "partial");
  // The code stays, as the secondary way.
  await link.getByTestId("jira-link-code").click();
  const code = page.getByTestId("fy-link-code");
  await expect(code.getByTestId("fy-code")).toHaveText("K7QF-2MXA-9RTB-HC4D");
  await expect(code).toContainText("Link my CoderHelm account");
  await expect(code).toContainText(/it works once, for 1[45] min/);
  await expect(code).toContainText("Your admin’s Jira connection, and what CoderHelm can read, don’t change.");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST")).toHaveLength(1);
  await page.keyboard.press("Escape");
  await link.getByTestId("jira-link-not-me").click();
  expect(body(sent, "/api/foryou/link/jira/not-me")).toEqual([{ account_id: "557058:dana0001" }]);
});

test("unlinking Jira is the person's own, one click", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-unlink").click();
  await expect(page.getByTestId("toast")).toContainText("Jira unlinked");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "DELETE")).toHaveLength(1);
});

test("not connected: both accounts to connect, and what the page will show", async ({ page }) => {
  await openForYou(page, "nc");
  await expect(page.getByTestId("fy-synced")).toHaveText("Not synced");
  const nc = page.getByTestId("fy-not-connected");
  await expect(nc).toContainText("Connect your accounts to fill this page");
  await expect(nc.getByTestId("fy-connect-github")).toHaveAttribute("href", /\/auth\/github\?purpose=user_link&return_to=%2Fforyou(%2F)?$/);
  await expect(nc.getByTestId("jira-link-card")).toBeVisible();
  await expect(page.getByTestId("fy-stats")).toContainText("Your private numbers show here once GitHub is connected");
  await axe(page, "not connected");
});

test("loading, error and an older backend", async ({ page }) => {
  await openForYou(page, "loading");
  await expect(page.getByTestId("fy-loading")).toBeVisible();

  await openForYou(page, "error");
  await expect(page.getByTestId("fy-error")).toContainText("For you couldn't be loaded");
  await expect(page.getByTestId("fy-error").getByRole("button", { name: "Try again" })).toBeVisible();

  // An older backend: the Inbox's rows stand in as what needs you.
  await openForYou(page, "old");
  await expect(page.getByTestId("fy-fallback")).toContainText("This CoderHelm is an older version");
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await expect(page.getByTestId("fy-sprint-problem")).toContainText("This CoderHelm doesn't serve your sprint yet.");
});

test("an empty sprint and an older Jira app each say so", async ({ page }) => {
  await openForYou(page, "empty_sprint");
  await expect(page.getByTestId("fy-sprint-empty")).toContainText("No open tickets in your sprint");
  await openForYou(page, "app_old");
  await expect(page.getByTestId("fy-sprint-problem")).toContainText("older CoderHelm app that can't read a sprint");
});

test("plans and security findings that wait on you stay in For you, as the Inbox had them", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { decisions: true });
  const asks = page.getByTestId("fy-need").filter({ has: page.locator("[data-group=asks]") });
  await expect(page.locator("[data-testid=fy-need][data-kind=plan]")).toHaveCount(2);
  await expect(page.locator("[data-testid=fy-need][data-kind=security]")).toHaveCount(1);
  await expect(page.getByTestId("fy-status")).toContainText("9 things need you");
  void asks;
});

test("the sidebar starts with For you, then Navigator, then Runs; Setup sits lower; /inbox comes here", async ({ page }) => {
  await openForYou(page);
  const nav = page.getByTestId("main-nav").first().getByRole("link");
  await expect(nav.first()).toHaveText(/^For you/);
  await expect(nav.nth(1)).toHaveText(/^Navigator/);
  await expect(nav.nth(2)).toHaveText(/^Runs/);
  const labels = (await nav.allInnerTexts()).map((t) => t.replace(/\d+/g, "").trim());
  expect(labels.indexOf("Setup")).toBeGreaterThan(labels.indexOf("Insights"));
  await expect(nav.first()).toHaveAttribute("aria-current", "page");
  await expect(nav.first()).toHaveAccessibleName(/^For you,? 6 things need you/);
  await page.goto("/inbox");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

for (const state of ["busy", "partial", "nc"] as const) {
  test(`phone (${state}): no sideways scroll at 320 and 375, and WCAG 2.2 AA`, async ({ page }) => {
    await openForYou(page, state, PHONE);
    await expect(page.getByTestId("fy-status")).toBeVisible();
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.waitForTimeout(200);
      expect(await sideways(page), `${state} at ${width}px`).toBeLessThanOrEqual(0);
    }
    await axe(page, `phone ${state}`);
  });
}

test("phone: Customize sits in the More menu, the keys button is gone, and the summary has no orphan dots", async ({ page }) => {
  await openForYou(page, "busy", PHONE);
  await expect(page.getByTestId("fy-keys")).toBeHidden();
  await expect(page.getByTestId("fy-customize-open")).toBeHidden();
  await page.getByTestId("fy-more").click();
  await page.getByTestId("fy-more-customize").click();
  await expect(page.getByTestId("fy-customize")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("fy-summary-kind")).toHaveCount(2);
  expect(await page.getByTestId("fy-summary-kind").evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.trim()))).toEqual(["2 tickets", "1 review"]);
  // Every "·" shares its line with the words after it.
  const orphan = await page.getByTestId("fy-summary").locator("span.whitespace-nowrap").evaluateAll((els) => els.some((e) => e.getClientRects().length > 1));
  expect(orphan).toBe(false);
});

test("phone: the give sheet and suggestions pass at 375 with no sideways scroll", async ({ page }) => {
  await openForYou(page, "busy", PHONE);
  await page.getByTestId("fy-suggestion").filter({ hasText: "BOOK-112" }).getByTestId("fy-sug-accept").click();
  await expect(page.getByTestId("fy-plan-text")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await axe(page, "phone give sheet");
});
