import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { NAV_SECTIONS } from "../src/lib/nav";
import { hideDevOverlay, mockInbox, skipLanding, type InboxMock } from "./inbox-data";

// The phone's Inbox and the flows it opens, with an invented team (the
// bookstore's acme/* repos, octocat): every kind of row and its order, the
// empty, loading, error and older-backend states, the bar, the Menu sheet's
// search and Back, answering a question, approving and merging, handing a
// failing check to CoderHelm and checking a run, at 375px, with no sideways
// scroll at 320 and 375 and no WCAG 2.2 AA failures (target size included).

const PHONE = { width: 375, height: 760 };
/** The Pull requests destination is in this build (its page is its own pull request). */
const HAS_PRS = NAV_SECTIONS.some((s) => s.key === "prs");

async function open(page: Page, path: string, mock: InboxMock = {}, opts: { landed?: boolean } = { landed: true }) {
  await mockInbox(page, mock);
  await hideDevOverlay(page);
  if (opts.landed) await skipLanding(page);
  await page.setViewportSize(PHONE);
  await page.goto(path);
}

const rows = (page: Page) => page.getByTestId("inbox-row");

async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

test.describe.configure({ mode: "parallel" });

test("phone: a visit opens on the Inbox, and the bar is Inbox, Runs, PRs, Chat, then Menu", async ({ page }) => {
  await open(page, "/", {}, { landed: false });
  await expect(page).toHaveURL(/\/inbox\/?$/);
  const bar = page.getByRole("navigation", { name: "Main" }).filter({ has: page.getByTestId("phone-bar-menu") });
  await expect(bar.getByRole("link")).toHaveText(HAS_PRS ? [/^Inbox/, "Runs", "PRs", "Chat"] : [/^Inbox/, "Runs", "Chat"]);
  await expect(bar.getByRole("button")).toHaveText(["Menu"]);
  // Inbox is current and carries the only count, said in words.
  const inbox = bar.getByRole("link", { name: /^Inbox/ });
  await expect(inbox).toHaveAttribute("aria-current", "page");
  await expect(inbox).toHaveAccessibleName(/Inbox, \d+ decisions wait on you/);
  await expect(page.getByTestId("phone-bar-menu")).toHaveAccessibleName("Menu");
  // Security and Code review are in the Menu sheet, not the bar.
  await expect(bar.getByRole("link", { name: /Security|Review/ })).toHaveCount(0);
  // Runs stays Runs once the visit has begun.
  await bar.getByRole("link", { name: "Runs" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(bar.getByRole("link", { name: "Runs" })).toHaveAttribute("aria-current", "page");
});

test("phone: the Inbox lists every kind of decision, what blocks work first, each naming its ask and opening its item", async ({ page }) => {
  await open(page, "/inbox");
  await expect(rows(page)).toHaveCount(8);
  // Questions, then tool approvals, plans, hand-offs, pull requests, security.
  const kinds = await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
  expect(kinds).toEqual(["question", "approval", "plan", "plan", "handoff", "pr", "pr", "security"]);
  // Within a kind, the longest wait first.
  const text = (await rows(page).locator("[id^=inbox-]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  expect(text).toEqual([
    "Answer: Should a gift card pay for shipping too, or only for books?",
    "Approve: CoderHelm asks to run npm publish --tag next: Publish the bookstore's checkout widget for the docs site",
    "Plan needs you: Split the billing service: 1 task waits on you (2 of 6 merged, 1 needs you)",
    "Approve plan: Move book search to its own service (4 steps)",
    "Decide: #44 stays a draft: the returns policy text needs a person's sign-off. Read the new page and mark the pull request ready.",
    "Failing: Speed up the book search index. lint fails; CoderHelm can't fix it without your call",
    "Merge: Fix the flaky retry in the order queue. Ready to merge: checks pass and CoderHelm approved",
    "Fix or dismiss: P1 bookshelf-parser 2.1.0: Prototype pollution in bookshelf-parser. No fixed version yet",
  ]);
  // The run behind #812 is the same decision as the pull request: listed once.
  await expect(page.getByText("Fix the flaky retry in the order queue")).toHaveCount(1);
  const hrefs = await rows(page).getByTestId("inbox-row-open").evaluateAll((els) => els.map((e) => (e.getAttribute("href") ?? "").replace("/?", "?")));
  expect(hrefs).toEqual([
    "/inbox/answer?run=run_q1",
    "/runs/detail?id=run_p1",
    "/plans/detail?id=plan_1",
    "/plans/detail?id=plan_2",
    "/runs/detail?id=run_h1",
    "/inbox/pr?repo=acme%2Fapi&number=815&run=run_f1",
    "/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1",
    "/security/detail?id=sec_1",
  ]);
  // Working now, and when it was read.
  await expect(page.getByTestId("inbox-status")).toContainText("CoderHelm is working on 2 runs.");
  await expect(page.getByTestId("inbox-status")).toContainText("Updated");
  // A row opens its item.
  await rows(page).nth(2).getByTestId("inbox-row-open").click();
  await expect(page).toHaveURL(/\/plans\/detail\/?\?id=plan_1$/);
});

test("phone: Snooze puts a row aside on this device, by button or by a swipe to the left", async ({ page }) => {
  await open(page, "/inbox");
  await expect(rows(page)).toHaveCount(8);
  // Every row has a visible Snooze button: the swipe is never the only way.
  await expect(page.getByTestId("inbox-snooze")).toHaveCount(8);
  await rows(page).first().getByTestId("inbox-snooze").click();
  await expect(rows(page)).toHaveCount(7);
  await expect(page.getByTestId("inbox-snoozed-toggle")).toHaveText("Snoozed (1)");
  // A swipe left on the next row (a touch pointer) does the same.
  const box = (await rows(page).first().boundingBox())!;
  const target = rows(page).first().locator("div").first();
  const y = box.y + 30;
  await target.dispatchEvent("pointerdown", { pointerType: "touch", clientX: box.x + box.width - 20, clientY: y, isPrimary: true });
  await target.dispatchEvent("pointermove", { pointerType: "touch", clientX: box.x + box.width - 80, clientY: y, isPrimary: true });
  await target.dispatchEvent("pointermove", { pointerType: "touch", clientX: box.x + 40, clientY: y, isPrimary: true });
  await target.dispatchEvent("pointerup", { pointerType: "touch", clientX: box.x + 40, clientY: y, isPrimary: true });
  await expect(rows(page)).toHaveCount(6);
  await expect(page.getByTestId("inbox-snoozed-toggle")).toHaveText("Snoozed (2)");
  // They stay aside after a reload, and come back on request.
  await page.reload();
  await expect(rows(page)).toHaveCount(6);
  await page.getByTestId("inbox-snoozed-toggle").click();
  await page.getByRole("list", { name: "Snoozed" }).getByRole("button", { name: "Bring back" }).first().click();
  await expect(page.getByRole("list", { name: "Waiting on you" }).getByTestId("inbox-row")).toHaveCount(7);
});

test("phone: the Inbox's empty, loading, error and older-backend states", async ({ page }) => {
  // Loading: placeholders while the sources answer.
  await open(page, "/inbox", { delayMs: 1500 });
  await expect(page.getByTestId("inbox-loading")).toBeVisible();
  await expect(rows(page)).toHaveCount(8);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Empty: nothing waits.
  await mockInbox(page, { runs: "empty", approvals: "empty", plans: "empty", prs: "empty", security: "empty" });
  await page.reload();
  await expect(page.getByTestId("inbox-empty")).toContainText("Nothing needs you");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Error: every source failed.
  await mockInbox(page, { runs: "fail", approvals: "fail", plans: "fail", prs: "fail", security: "fail" });
  await page.reload();
  await expect(page.getByTestId("inbox-error")).toContainText("Couldn't read what needs you");
  await expect(page.getByTestId("inbox-error").getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // One source failed: the rest still show, and the failure is named.
  await mockInbox(page, { security: "fail" });
  await page.reload();
  await expect(page.getByTestId("inbox-partial")).toContainText("Couldn't read security");
  await expect(rows(page)).toHaveCount(7);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // An older backend without /api/prs: the run behind #812 shows instead, and the screen says why.
  await mockInbox(page, { prs: "old" });
  await page.reload();
  await expect(page.getByTestId("inbox-old-prs")).toBeVisible();
  await expect(rows(page).filter({ hasText: "Fix the flaky retry in the order queue" })).toHaveAttribute("data-kind", "handoff");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // A backend with none of the sources.
  await mockInbox(page, { runs: "old", approvals: "old", plans: "old", prs: "old", security: "old" });
  await page.reload();
  await expect(page.getByTestId("inbox-old")).toContainText("This install can't list what needs you yet");
});

test("phone: answer CoderHelm's question on one screen", async ({ page }) => {
  const sent: InboxMock["sent"] = [];
  await open(page, "/inbox", { sent });
  await rows(page).first().getByRole("link", { name: "Answer", exact: true }).click();
  await expect(page).toHaveURL(/\/inbox\/answer\/?\?run=run_q1$/);
  // The question, why it matters, what CoderHelm did, and where it belongs.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add gift cards to the bookstore checkout");
  await expect(page.getByText("Should a gift card pay for shipping too, or only for books?")).toBeVisible();
  await expect(page.getByText("The checkout total and the refund rules both change with the answer.")).toBeVisible();
  await expect(page.getByText("Found two places that add shipping: the cart and the payment step.")).toBeVisible();
  // A suggested answer is one large button; sending carries the run on.
  const choice = page.getByRole("button", { name: "Books only" });
  expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await choice.click();
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue("Books only");
  await page.getByRole("button", { name: "Send answer and continue" }).click();
  await expect(page.getByTestId("answer-sent")).toContainText("CoderHelm is continuing");
  expect(sent.find((r) => r.path === "/api/runs/run_q1/answer")?.body).toBe(JSON.stringify({ answers: [{ question_id: "q1", answer: "Books only" }] }));
  await expect(page).toHaveURL(/\/inbox\/?$/, { timeout: 10_000 });
});

test("phone: approve or merge leads with what it does, its checks and the verdict, and merge asks first in a sheet", async ({ page }) => {
  await open(page, "/inbox");
  await rows(page).filter({ hasText: "Fix the flaky retry" }).getByRole("link", { name: "Review and merge" }).click();
  await expect(page).toHaveURL(/\/inbox\/pr\/?\?repo=acme%2Fweb&number=812/);
  // The summary, the checks and the verdict come before the diff.
  const order = await page.locator("[data-testid^=pr-]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(order.slice(0, 4)).toEqual(["pr-summary", "pr-checks", "pr-verdict", "pr-diff"]);
  await expect(page.getByTestId("pr-summary")).toContainText("Retries a failed order write once");
  await expect(page.getByTestId("pr-checks")).toContainText("All passing");
  await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
  await expect(page.getByTestId("pr-diff")).toContainText("42 added, 17 removed");
  // Approve and Merge sit in a bar at the bottom, above the phone's own bar.
  const actions = page.getByTestId("pr-actions");
  const bar = (await page.getByTestId("phone-bar").boundingBox())!;
  const box = (await actions.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(Math.round(bar.y) + 1);
  await expect(actions.getByRole("link", { name: /Approve on GitHub/ })).toHaveAttribute("href", "https://github.com/acme/web/pull/812/files");
  // Merge is confirmed in a bottom sheet naming the branch.
  await actions.getByRole("button", { name: "Merge" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge #812?" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Into main, in acme/web.");
  await expect(sheet.getByTestId("merge-ready")).toBeVisible();
  await expect(sheet.getByRole("link", { name: /Merge on GitHub/ })).toHaveAttribute("href", "https://github.com/acme/web/pull/812");
  const sheetBox = (await sheet.boundingBox())!;
  expect(Math.round(sheetBox.y + sheetBox.height)).toBe(PHONE.height);
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
});

test("phone: a stopped CoderHelm auto-merge is re-armed from the merge sheet", async ({ page }) => {
  const sent: InboxMock["sent"] = [];
  await open(page, "/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1", { gateStopped: true, sent });
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge #812?" });
  await sheet.getByRole("button", { name: "Re-arm auto-merge" }).click();
  await expect(sheet).toBeHidden();
  expect(sent.find((r) => r.path === "/api/reviewer/gate")?.body).toBe(JSON.stringify({ repo: "acme/web", pr: 812, action: "rearm" }));
});

test("phone: a failing check goes to CoderHelm in one tap, from the Inbox or the merge sheet", async ({ page }) => {
  const sent: InboxMock["sent"] = [];
  await open(page, "/inbox", { sent });
  const row = rows(page).filter({ hasText: "Speed up the book search index" });
  await row.getByTestId("inbox-fix").click();
  const fix = page.getByRole("dialog", { name: "Hand the failing checks to CoderHelm" });
  await expect(fix.getByTestId("fix-checks")).toHaveText("lint");
  await fix.getByTestId("fix-start").click();
  await expect(fix).toBeHidden();
  await expect(row).toContainText("CoderHelm is fixing it.");
  expect(sent.filter((r) => r.path === "/api/runs/run_f1/retry")).toHaveLength(1);

  // From the pull request: Merge says what blocks it and offers the hand-off.
  await page.goto("/inbox/pr?repo=acme%2Fapi&number=815&run=run_f1");
  await expect(page.getByTestId("pr-checks")).toContainText("1 failing");
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge #815?" });
  await expect(sheet.getByTestId("merge-blocked")).toContainText("1 check fails.");
  await sheet.getByTestId("merge-fix").click();
  await page.getByRole("dialog", { name: "Hand the failing checks to CoderHelm" }).getByTestId("fix-start").click();
  await expect(page.getByTestId("pr-checks")).toContainText("CoderHelm is fixing it.");
  expect(sent.filter((r) => r.path === "/api/runs/run_f1/retry")).toHaveLength(2);
});

test("phone: an older backend's pull request screen reads the run that opened it", async ({ page }) => {
  await open(page, "/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1", { prs: "old" });
  await expect(page.getByTestId("pr-summary")).toContainText("auto-merge is off for this repo");
  await expect(page.getByTestId("pr-checks")).toContainText("All passing");
  await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
});

test("phone: check a run from the Runs tab", async ({ page }) => {
  await open(page, "/inbox");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Runs" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.getByRole("link", { name: /Fix the flaky retry in the order queue/ }).first().click();
  await expect(page).toHaveURL(/\/runs\/detail\/?\?id=run_m1/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fix the flaky retry in the order queue");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("phone: the Menu sheet searches every page, closes on Back and has no count on its button", async ({ page }) => {
  await open(page, "/inbox");
  const menu = page.getByTestId("phone-bar-menu");
  await expect(menu.locator("[aria-hidden=true].rounded-full")).toHaveCount(0);
  await menu.click();
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await expect(sheet).toBeVisible();
  // Search is first, above the groups; the groups are the desktop sidebar's.
  const search = sheet.getByRole("searchbox", { name: "Search the menu" });
  await expect(search).toBeVisible();
  await expect(sheet.getByTestId("main-nav").getByRole("link")).toHaveText(
    NAV_SECTIONS.filter((s) => s.flag !== "plugins").map((s) => new RegExp(`^${s.label}`)),
  );
  // Rows are 54px tall.
  for (const row of await sheet.getByTestId("main-nav").getByRole("link").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(54);
  await search.fill("security pol");
  await expect(sheet.getByTestId("menu-search-results").getByRole("link")).toHaveText([/Policy\s*Security/]);
  await expect(sheet.getByTestId("main-nav")).toHaveCount(0);
  await search.fill("zzz");
  await expect(sheet.getByTestId("menu-search-results")).toContainText("No page matches");
  // Back closes the sheet and stays on the page; another Back leaves it.
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/inbox\/?$/);
  // A search result goes there, and Back from it returns to the page under the sheet.
  await menu.click();
  await search.fill("plans");
  await sheet.getByTestId("menu-search-results").getByRole("link", { name: /^Plans/ }).first().click();
  await expect(page).toHaveURL(/\/plans\/?$/);
  await expect(sheet).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox\/?$/);
  // Close is visible and named, and takes the sheet's history entry with it.
  await menu.click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/inbox\/?$/);
});

for (const path of ["/inbox", "/inbox/answer?run=run_q1", "/inbox/pr?repo=acme%2Fapi&number=815&run=run_f1"]) {
  test(`phone: ${path} has no sideways scroll at 320 and 375, and passes axe WCAG 2.2 AA`, async ({ page }) => {
    await open(page, path);
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(200);
      expect(await sideways(page), `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
    await axe(page, path);
  });
}

test("phone: the Menu sheet and the merge sheet pass axe WCAG 2.2 AA", async ({ page }) => {
  await open(page, "/inbox");
  await page.getByTestId("phone-bar-menu").click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the menu" }).fill("set");
  await axe(page, "Menu sheet with search");
  await page.keyboard.press("Escape");
  await page.goto("/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1");
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  await expect(page.getByRole("dialog", { name: "Merge #812?" })).toBeVisible();
  await axe(page, "merge sheet");
});
