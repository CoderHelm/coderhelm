import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { NAV_SECTIONS, navGroups } from "../src/lib/nav";
import { hideDevOverlay, MERGE_RUN, mockNeedSources, PR_FAILING, skipLanding, type NeedSourcesMock } from "./needs-data";

// The phone's For you (the Inbox folded into it) and the flows it opens, with an invented team (the
// bookstore's acme/* repos, octocat): every kind of row and its order, the
// empty, loading, error and older-backend states, the bar, the Menu sheet's
// search and Back, answering a question, approving and merging, handing a
// failing check to CoderHelm and checking a run, at 375px, with no sideways
// scroll at 320 and 375 and no WCAG 2.2 AA failures (target size included).

const PHONE = { width: 375, height: 760 };
/** The Pull requests destination is in this build (its page is its own pull request). */
const HAS_PRS = NAV_SECTIONS.some((s) => s.key === "prs");

async function open(page: Page, path: string, mock: NeedSourcesMock = {}, opts: { landed?: boolean } = { landed: true }) {
  await mockNeedSources(page, mock);
  await hideDevOverlay(page);
  if (opts.landed) await skipLanding(page);
  await page.setViewportSize(PHONE);
  await page.goto(path);
}


async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

test.describe.configure({ mode: "parallel" });

test("phone: a visit opens on For you, and the bar is For you, Runs, PRs, Chat, then Menu", async ({ page }) => {
  await open(page, "/", {}, { landed: false });
  await expect(page).toHaveURL(/\/foryou\/?$/);
  const bar = page.getByRole("navigation", { name: "Main" }).filter({ has: page.getByTestId("phone-bar-menu") });
  await expect(bar.getByRole("link")).toHaveText(HAS_PRS ? [/^For you/, "Runs", "PRs", "Chat"] : [/^For you/, "Runs", "Chat"]);
  await expect(bar.getByRole("button")).toHaveText(["Menu"]);
  // For you is current and carries the only count, said in words.
  const foryou = bar.getByRole("link", { name: /^For you/ });
  await expect(foryou).toHaveAttribute("aria-current", "page");
  await expect(foryou).toHaveAccessibleName(/^For you,? \d+ things? needs? you/);
  await expect(page.getByTestId("phone-bar-menu")).toHaveAccessibleName("Menu");
  // Security and Code review are in the Menu sheet, not the bar.
  await expect(bar.getByRole("link", { name: /Security|Review/ })).toHaveCount(0);
  // Runs stays Runs once the visit has begun.
  await bar.getByRole("link", { name: "Runs" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(bar.getByRole("link", { name: "Runs" })).toHaveAttribute("aria-current", "page");
});

test("phone: on an older backend For you lists the Inbox's decisions, what blocks work first, each opening its item", async ({ page }) => {
  await open(page, "/foryou");
  await expect(page.getByTestId("fy-fallback")).toBeVisible();
  await page.getByTestId("fy-section-needs").getByTestId("fy-show-more").click();
  await expect(page.getByTestId("fy-need")).toHaveCount(8);
  await expect(page.getByTestId("fy-need").filter({ hasText: "Should a gift card pay for shipping too" }).getByTestId("fy-need-action")).toHaveAttribute("href", /^\/foryou\/answer\/?\?run=run_q1$/);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("phone: answer CoderHelm's question on one screen", async ({ page }) => {
  const sent: NeedSourcesMock["sent"] = [];
  await open(page, "/foryou", { sent });
  await page.getByTestId("fy-need").filter({ hasText: "Should a gift card pay for shipping too" }).getByTestId("fy-need-action").click();
  await expect(page).toHaveURL(/\/foryou\/answer\/?\?run=run_q1$/);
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
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("answer-sent")).toContainText("CoderHelm is continuing");
  expect(sent.find((r) => r.path === "/api/runs/run_q1/answer")?.body).toBe(JSON.stringify({ answers: [{ question_id: "q1", answer: "Books only" }] }));
  await expect(page).toHaveURL(/\/foryou\/?$/, { timeout: 10_000 });
});

test("phone: approve or merge leads with what it does, its checks and the verdict, and merge asks first in a sheet", async ({ page }) => {
  await open(page, "/foryou");
  await expect(page.getByTestId("fy-section-next")).toBeVisible();
  const more = page.getByTestId("fy-section-needs").getByTestId("fy-show-more");
  if (await more.count()) await more.click();
  await page.getByTestId("fy-need").filter({ hasText: "Fix the flaky retry" }).getByTestId("fy-need-action").click();
  await expect(page).toHaveURL(/\/foryou\/pr\/?\?repo=acme%2Fweb&number=812/);
  // The summary, the checks and the verdict come before the diff.
  await expect(page.getByTestId("pr-summary")).toBeVisible();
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
  const sent: NeedSourcesMock["sent"] = [];
  await open(page, "/foryou/pr?repo=acme%2Fweb&number=812&run=run_m1", { gateStopped: true, sent });
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge #812?" });
  await sheet.getByRole("button", { name: "Re-arm auto-merge" }).click();
  await expect(sheet).toBeHidden();
  expect(sent.find((r) => r.path === "/api/reviewer/gate")?.body).toBe(JSON.stringify({ repo: "acme/web", pr: 812, action: "rearm" }));
});

test("phone: a failing check goes to CoderHelm in one tap from the merge sheet", async ({ page }) => {
  const sent: NeedSourcesMock["sent"] = [];
  await open(page, "/foryou/pr?repo=acme%2Fapi&number=815&run=run_f1", { sent });
  // From the pull request: Merge says what blocks it and offers the hand-off.
  await expect(page.getByTestId("pr-checks")).toContainText("1 failing");
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge #815?" });
  await expect(sheet.getByTestId("merge-blocked")).toContainText("1 check fails.");
  await sheet.getByTestId("merge-fix").click();
  await page.getByRole("dialog", { name: "Hand the failing checks to CoderHelm" }).getByTestId("fix-start").click();
  await expect(page.getByTestId("pr-checks")).toContainText("CoderHelm is fixing it.");
  expect(sent.filter((r) => r.path === "/api/runs/run_f1/retry")).toHaveLength(1);
});

test("phone: an older backend's pull request screen reads the run that opened it", async ({ page }) => {
  await open(page, "/foryou/pr?repo=acme%2Fweb&number=812&run=run_m1", { prs: "old" });
  await expect(page.getByTestId("pr-summary")).toContainText("auto-merge is off for this repo");
  await expect(page.getByTestId("pr-checks")).toContainText("All passing");
  await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
});

test("phone: check a run from the Runs tab", async ({ page }) => {
  await open(page, "/foryou");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Runs" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.getByRole("link", { name: /Fix the flaky retry in the order queue/ }).first().click();
  await expect(page).toHaveURL(/\/runs\/detail\/?\?id=run_m1/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fix the flaky retry in the order queue");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("phone: the Menu sheet searches every page, closes on Back and has no count on its button", async ({ page }) => {
  await open(page, "/foryou");
  const menu = page.getByTestId("phone-bar-menu");
  await expect(menu.locator("[aria-hidden=true].rounded-full")).toHaveCount(0);
  await menu.click();
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await expect(sheet).toBeVisible();
  // Search is first, above the groups; the groups are the desktop sidebar's,
  // with Setup and Settings (pinned by Help on a computer) at the end.
  const search = sheet.getByRole("searchbox", { name: "Search the menu" });
  await expect(search).toBeVisible();
  await expect(sheet.getByTestId("main-nav").getByRole("link")).toHaveText(
    navGroups(NAV_SECTIONS.filter((s) => s.flag !== "plugins").map((section) => ({ section }))).flatMap((g) => g.items.map((x) => new RegExp(`^${x.section.label}`))),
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
  await expect(page).toHaveURL(/\/foryou\/?$/);
  // A search result goes there, and Back from it returns to the page under the sheet.
  await menu.click();
  await search.fill("plans");
  await sheet.getByTestId("menu-search-results").getByRole("link", { name: /^Plans/ }).first().click();
  await expect(page).toHaveURL(/\/plans\/?$/);
  await expect(sheet).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/foryou\/?$/);
  // Close is visible and named, and takes the sheet's history entry with it.
  await menu.click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

for (const path of ["/foryou", "/foryou/answer?run=run_q1", "/foryou/pr?repo=acme%2Fapi&number=815&run=run_f1"]) {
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
  await open(page, "/foryou");
  await page.getByTestId("phone-bar-menu").click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the menu" }).fill("set");
  await axe(page, "Menu sheet with search");
  await page.keyboard.press("Escape");
  await page.goto("/foryou/pr?repo=acme%2Fweb&number=812&run=run_m1");
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  await expect(page.getByRole("dialog", { name: "Merge #812?" })).toBeVisible();
  await axe(page, "merge sheet");
});

// A failing check that only something outside the code turns green.
const CAUSE = "`E2E` waits on a change outside this repository: keep `panel` in the CDN cache key (in the acme-infra repository).";
const STEP = "Make that change there: no code change on this branch fixes it. CoderHelm runs the check again by itself, less often as time passes, and goes on when it passes.";
const plain = (s: string) => s.replace(/`/g, "");

test("a check outside the code asks to see the checks, says what to do and offers no fix", async ({ page }) => {
  const run = {
    ...MERGE_RUN,
    merge_standing: { code: "checks_wait_outside", text: CAUSE, next: STEP, needs_person: true, link: null },
    checks: { sha: "a1b2c3d", counts: { passed: 5, failed: 1, running: 0, queued: 0, skipped: 0 }, items: [{ name: "E2E", state: "failed", url: "https://github.com/acme/web/actions/runs/9" }] },
    waiting_line: `Needs a change outside the code before the checks on #812 can pass. ${CAUSE}`,
  };
  const only: NeedSourcesMock = { waitingRuns: [run], approvals: "empty", plans: "empty", security: "empty", prs: "old" };
  await open(page, "/foryou", only);
  const row = page.getByTestId("fy-need").first();
  await expect(row).toContainText("See checks");
  await expect(row).toContainText(plain(CAUSE).replace(/\.$/, ""));
  await expect(row.getByTestId("fy-why")).toContainText("Make that change there: no code change on this branch fixes it.");
  await expect(row.getByTestId("fy-next-why")).toHaveText("First because its checks can't pass until that changes");
  await expect(row).not.toContainText("Approve");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await pictures(page, "foryou-outside");
  // Its screen, read from the run: the cause, the step, and no fix to hand over.
  await page.setViewportSize(PHONE);
  await row.getByTestId("fy-need-action").click();
  await outsideScreen(page);
  await pictures(page, "foryou-pr-outside");

  // The same from the pull requests' own read.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const pr = { ...PR_FAILING, next: { code: "checks_wait_outside", text: `${CAUSE} ${STEP}`, from: ["person:octocat"], since: PR_FAILING.next.since } };
  await open(page, "/foryou", { ...only, waitingRuns: [], prs: "ok", pullRequests: [pr] });
  await expect(page.getByTestId("fy-need").first()).toContainText("See checks");
  await page.goto("/foryou/pr?repo=acme%2Fapi&number=815&run=run_f1");
  await outsideScreen(page);
});

test("why a run is first fits what it waits on, and only a question is said to wait for an answer", async ({ page }) => {
  const only: NeedSourcesMock = { approvals: "empty", plans: "empty", security: "empty", prs: "old" };
  const standing = { text: "It waits on a person.", next: "Open it.", needs_person: true, link: null };
  const permission = { class: "permission", what: "actions:write", place: "to start the preview", starts_again: true };
  for (const [merge_standing, verb, why] of [
    [{ ...standing, code: "auto_merge_off" }, "Merge", "First because it only needs a merge"],
    [{ ...standing, code: "needs_person_approval" }, "Approve", "First because it only needs a person's approval"],
    [{ ...standing, code: "conflict_refused" }, "Conflict", "First because it can't merge until a person settles the conflict"],
    [{ ...standing, code: "checks_wait_outside", outside: permission }, "Give access", "First because its checks can't pass until that changes"],
    [{ ...standing, code: "something_newer" }, "Decide", "First because it can't go on without a person"],
  ] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await open(page, "/foryou", { ...only, waitingRuns: [{ ...MERGE_RUN, merge_standing }] });
    const row = page.getByTestId("fy-need").first();
    await expect(row).toContainText(verb);
    await expect(row.getByTestId("fy-next-why")).toHaveText(why);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, "/foryou", { ...only, waitingRuns: [], plans: "ok" });
  await expect(page.getByTestId("fy-next-why")).toHaveText("First because the plan waits for you");
});

async function outsideScreen(page: Page) {
  await expect(page.getByTestId("pr-summary")).toContainText("Make that change there: no code change on this branch fixes it.");
  await expect(page.getByTestId("pr-summary")).not.toContainText("`");
  await expect(page.getByTestId("pr-outside")).toHaveText("It waits on something outside the code: no code change here turns it green.");
  await expect(page.getByTestId("pr-fix")).toHaveCount(0);
  await page.getByTestId("pr-merge").click();
  await expect(page.getByTestId("merge-blocked")).toContainText("A check waits on something outside the code.");
  await expect(page.getByTestId("merge-fix")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
}

/** Pictures for a person's review, when E2E_SHOTS_DIR names their folder. */
async function pictures(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS_DIR;
  if (!dir) return;
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${name}-${width}.png` });
  }
}
