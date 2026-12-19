import { expect, test, type Page } from "@playwright/test";
import type { ForYou } from "../src/lib/foryou";
import { mockForYou, openForYou, pickFromMenu, SIGNALS as S, ON_IT, withSignals, ago, type Sent } from "./foryou-data";
import { hideDevOverlay, skipLanding } from "./needs-data";
import { mockRunOn, pickSam } from "./run-on-mock";

// The For you signals, one test each, with the invented bookstore team
// (acme/api, acme/web, acme/billing, @mara, @theo, Dana Ortiz). The server
// decides who sees what; here the page draws what it is sent and keeps each
// thing in one section, with one primary action.

type Need = ForYou["needs"]["reviews"][number];
const open = (page: Page, items: Need[], extra: Parameters<typeof withSignals>[2] = {}, sent: Sent[] = []) =>
  openForYou(page, "busy", { width: 1440, height: 900 }, sent, { mutate: (b) => withSignals(b, items, extra) });
const ready = (page: Page) => expect(page.getByTestId("fy-need").first()).toBeVisible();
const kind = (page: Page, k: string) => page.locator(`[data-testid="fy-need"][data-kind="${k}"]`);

test.describe.configure({ mode: "parallel" });

test("1 main is red: first of all, one primary, Revert confirms and never merges", async ({ page }) => {
  const sent: Sent[] = [];
  await mockForYou(page, "busy", sent, { mutate: (b) => withSignals(b, [S.mainRed, S.checksFailing]) });
  await page.route((u) => u.pathname === "/api/foryou/act", (r) => {
    sent.push({ method: "POST", path: "/api/foryou/act", body: r.request().postData() ?? "" });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ effect: "CoderHelm opened a revert pull request. Nothing is merged for you.", href: "https://github.com/acme/api/pull/416" }) });
  });
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.goto("/foryou");
  await ready(page);
  const groups = await page.getByTestId("fy-need").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
  expect(groups).toEqual(["main_red", "checks_failing"]);
  const r = kind(page, "main_red");
  await expect(r.getByTestId("fy-need-action")).toHaveText("Open failing check");
  await expect(r.getByTestId("fy-next-why")).toHaveText("First because it holds up everyone");
  await expect(r.getByTestId("fy-act")).toHaveText("Ask CoderHelm to fix");
  await pickFromMenu(page, r, "Revert");
  await expect(r.getByTestId("fy-confirm")).toContainText("never merged for you");
  expect(sent.filter((s) => s.path === "/api/foryou/act")).toHaveLength(0);
  await r.getByTestId("fy-confirm-yes").click();
  await expect(page.getByText("CoderHelm opened a revert pull request.")).toBeVisible();
  expect(JSON.parse(sent.find((s) => s.path === "/api/foryou/act")!.body)).toEqual({ key: "main_red:acme/api", op: "revert" });
});

test("1 main is red: someone's on it makes their fix the primary action", async ({ page }) => {
  await open(page, [{ ...S.mainRed, on_it: ON_IT } as Need]);
  const r = kind(page, "main_red");
  await expect(r.getByTestId("fy-on-it")).toContainText("Someone’s on it: CoderHelm");
  await expect(r.getByTestId("fy-on-it")).toContainText("a fix PR is open: acme/api#415");
  await expect(r.getByTestId("fy-need-action")).toHaveText("Open their fix");
  await expect(r.getByTestId("fy-need-action")).toHaveAttribute("href", "https://github.com/acme/api/pull/415");
  await r.getByRole("button", { name: /^More / }).click();
  await expect(page.getByRole("menuitem", { name: "Open failing check" })).toBeVisible();
});

test("1 main is red: everyone else gets one line with what waits on others", async ({ page }) => {
  const summary = [{ key: "red:acme/api", text: "3 of your PRs wait on red main in acme/api", repo: "acme/api", count: 3, href: "/prs?repo=acme/api" }];
  await open(page, [S.reReview as Need], { waiting_summary: summary });
  await ready(page);
  await expect(page.locator('[data-testid="fy-need"][data-kind="main_red"]')).toHaveCount(0);
  const line = page.getByTestId("fy-waiting-summary");
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("3 of your PRs wait on red main in acme/api");
});

test("2 checks failed after your last push is a task; 3 a flaky check is only a muted note", async ({ page }) => {
  const flaky = { key: "pr:acme/web#470", where: "acme/web#470", title: "Move the coupon field above the order total", next: { who: "mara", what: "needs review", turn: "person" }, since: ago(300), href: "https://github.com/acme/web/pull/470", notes: [{ text: "e2e/cart.spec failed then passed on retry; known flaky", href: "https://github.com/acme/web/actions/runs/9" }] };
  await open(page, [S.checksFailing], { waiting: [flaky] });
  await ready(page);
  await expect(kind(page, "checks_failing")).toHaveCount(1);
  await expect(kind(page, "checks_failing").getByTestId("fy-need-action")).toHaveText("Open checks");
  const w = page.getByTestId("fy-waiting").first();
  await expect(w.getByTestId("fy-note")).toContainText("known flaky");
  await expect(page.locator('[data-kind="flaky"]')).toHaveCount(0);
  await expect(page.getByTestId("fy-status")).toContainText("1 thing needs you");
});

test("4 a conflict with main names the files", async ({ page }) => {
  await open(page, [S.needsMergeMain]);
  const r = kind(page, "needs_merge_main");
  await expect(r.getByTestId("fy-files")).toContainText("Files: web/src/cart.tsx, web/src/coupon.tsx");
  await expect(r.getByTestId("fy-need-action")).toHaveText("Resolve");
});

test("5 approved and green but not merged: Merge confirms, posts the op and shows what started", async ({ page }) => {
  const sent: Sent[] = [];
  await mockForYou(page, "busy", sent, { mutate: (b) => withSignals(b, [S.readyToMerge]) });
  await page.route((u) => u.pathname === "/api/foryou/act", (r) => {
    sent.push({ method: "POST", path: "/api/foryou/act", body: r.request().postData() ?? "" });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ effect: "Merged acme/web#491." }) });
  });
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.goto("/foryou");
  const r = kind(page, "ready_to_merge");
  await pickFromMenu(page, r, "Merge");
  await expect(r.getByTestId("fy-confirm")).toContainText("Merge this pull request now?");
  await r.getByTestId("fy-confirm-no").click();
  await expect(r.getByTestId("fy-confirm")).toHaveCount(0);
  await pickFromMenu(page, r, "Merge");
  await r.getByTestId("fy-confirm-yes").click();
  await expect(page.getByText("Merged acme/web#491.")).toBeVisible();
  expect(JSON.parse(sent.find((s) => s.path === "/api/foryou/act")!.body)).toEqual({ key: "pr:acme/web#491", op: "merge" });
});

test("6 an approval was dismissed: says who needs to approve again", async ({ page }) => {
  await open(page, [S.approvalDismissed]);
  await expect(kind(page, "approval_dismissed")).toContainText("@mara needs to approve again");
});

test("7 re-review requested: shows what changed since you looked", async ({ page }) => {
  await open(page, [S.reReview as Need]);
  const c = kind(page, "re_review").getByTestId("fy-changed");
  await expect(c).toContainText("Changed since you looked: 3 commits in web/src/cart.tsx, web/src/balance.tsx");
  await expect(c).toContainText("you reviewed 1d");
});

test("8, 9, 10 a failed deploy leads, sprint risk needs moving, a late security alert is a decision", async ({ page }) => {
  await open(page, [S.deployFailed, S.securitySla, S.sprintRisk, S.reReview as Need]);
  await ready(page);
  const order = await page.getByTestId("fy-need").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
  expect(order).toEqual(["deploy_failed", "sprint_risk", "re_review", "security_sla"]);
  await expect(kind(page, "deploy_failed").getByTestId("fy-need-action")).toHaveText("Open the deploy");
  await expect(kind(page, "security_sla").getByTestId("fy-need-action")).toHaveText("Open the alert");
  await expect(kind(page, "sprint_risk").getByTestId("fy-need-action")).toHaveText("Open ticket");
  expect(await page.getByTestId("fy-section-needs").getByTestId("fy-need").evaluateAll((els) => els.map((e) => e.getAttribute("data-group")))).toEqual(["unblock", "reviews", "security"]);
});

test("10 sprint risk offers Give to CoderHelm when its fit is good", async ({ page }) => {
  const giveItem = { ...S.sprintRisk, ticket: "BOOK-115", action: { label: "Give to CoderHelm", href: "https://acme.atlassian.net/browse/BOOK-115" } } as Need;
  await open(page, [giveItem]);
  await kind(page, "sprint_risk").getByTestId("fy-need-action").click();
  await expect(page.getByTestId("fy-plan-text")).toBeVisible();
});

test("11 a CoderHelm run waiting on you still shows", async ({ page }) => {
  await openForYou(page, "busy", { width: 1440, height: 900 }, [], { mutate: (b) => withSignals(b, [S.mainRed, ...b.needs.asks]) });
  await expect(page.locator('[data-testid="fy-need"][data-group="answer"]')).toHaveCount(2);
  await expect(kind(page, "question")).toContainText("Question");
});

test("12 admin items show for admins, labelled, and never to anyone not sent them", async ({ page }) => {
  await open(page, [S.updateHeld, S.mergeBlocked]);
  await expect(kind(page, "update_held").getByTestId("fy-admin")).toHaveText("Team admin");
  await expect(kind(page, "merge_blocked")).toContainText("a required check has not run");
  // An admin kind without the admin flag is not drawn.
  await open(page, [{ ...S.updateHeld, admin: undefined } as Need]);
  await expect(page.getByTestId("fy-status")).toBeVisible();
  await expect(kind(page, "update_held")).toHaveCount(0);
});

test("one place only: a pull request behind a red main is not repeated below", async ({ page }) => {
  const dup = { ...S.checksFailing, key: "pr:acme/api#412", pr: { repo: "acme/api", number: 412 } } as Need;
  const red = { ...S.mainRed, pr: { repo: "acme/api", number: 412 } } as Need;
  await open(page, [red, dup]);
  await expect(page.getByTestId("fy-need")).toHaveCount(1);
});

test("an older backend: no such group, and a missing act route hides the button after one try", async ({ page }) => {
  await openForYou(page);
  await ready(page);
  await expect(page.getByText("Get things moving again")).toHaveCount(0);
  await expect(page.getByTestId("fy-act")).toHaveCount(0);
  const sent: Sent[] = [];
  await open(page, [S.mainRed], {}, sent);
  await kind(page, "main_red").getByRole("button", { name: "Ask CoderHelm to fix" }).click();
  await expect(page.getByText("Not available yet on this install")).toBeVisible();
  await expect(kind(page, "main_red").getByTestId("fy-act")).toHaveCount(0);
  await expect(kind(page, "main_red").getByTestId("fy-need-action")).toBeVisible();
});

test("no sideways scroll at 375 with every signal", async ({ page }) => {
  await openForYou(page, "busy", { width: 375, height: 760 }, [], { mutate: (b) => withSignals(b, [S.mainRed, S.deployFailed, S.securitySla, S.sprintRisk, S.reReview as Need, S.needsMergeMain, S.readyToMerge, S.approvalDismissed, S.updateHeld]) });
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("Run on: a red main's fix and a failing check's fix go to the machine picked on their buttons", async ({ page }) => {
  const sent: Sent[] = [];
  await mockForYou(page, "busy", sent, { mutate: (b) => withSignals(b, [S.mainRed, { ...S.checksFailing, more: [{ label: "Ask CoderHelm to fix", op: "fix" }] }]) });
  const asked = await mockRunOn(page);
  await page.route((u) => u.pathname === "/api/foryou/act", (r) => {
    sent.push({ method: "POST", path: "/api/foryou/act", body: r.request().postData() ?? "" });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ effect: "CoderHelm is working on a fix.", href: "/runs" }) });
  });
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.goto("/foryou");
  await ready(page);
  const red = kind(page, "main_red");
  await expect(red.getByTestId("fy-act")).toHaveText("Ask CoderHelm to fix on CoderHelm cloud");
  await pickSam(page, red, "fy-act", "foryou-run-on");
  await red.getByTestId("fy-act").click();
  await expect(page.getByText("CoderHelm is working on a fix. It runs on Sam's Mac Studio.")).toBeVisible();
  const acts = sent.filter((s) => s.path === "/api/foryou/act").map((s) => JSON.parse(s.body));
  expect(acts[0]).toEqual({ key: "main_red:acme/api", op: "fix", where: "machine:sam-studio" });
  expect(asked.some((a) => a.kind === "alert")).toBe(true);
  // Failing checks on your pull request: a CI fix, on its own button in the row.
  const checks = kind(page, "checks_failing");
  await expect(checks.getByTestId("fy-act")).toHaveText("Ask CoderHelm to fix on CoderHelm cloud");
  await checks.getByTestId("fy-act").click();
  await expect.poll(() => sent.filter((s) => s.path === "/api/foryou/act").length).toBe(2);
  expect(JSON.parse(sent.filter((s) => s.path === "/api/foryou/act")[1].body)).toEqual({ key: "pr:acme/api#479", op: "fix" });
  expect(asked.some((a) => a.kind === "ci_and_review" && a.repo === "acme/api")).toBe(true);
});
