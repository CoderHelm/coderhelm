import { expect, test, type Page, type Route } from "@playwright/test";
import {
  checkLook,
  checksLabel,
  useLabel,
  countsLabel,
  decision,
  isPart,
  ownReason,
  partOf,
  verificationFromBody,
  verificationLine,
} from "../src/app/reviewer/session/session";
import { approved, approvedReview, changesRequested, failed, inParts, inProgress, review, REVIEW_SK, SESSION_ID, SHA, type Json } from "./reviewer-session-data";
import { modelUseShots } from "./model-use-shots";

// The review session page in each state a person meets it: approved, changes
// requested, still running, stopped, and one part of a review read in parts.
// Every API call is answered here with a made-up bookstore's review.

// ---- The words ---------------------------------------------------------------

test.describe("what the page leads with", () => {
  test("the decision reads as a headline and one sentence for every state", () => {
    const base = { kind: "review", verdict: "", reason: "" };
    expect(decision({ ...base, status: "reviewing" }, { now: "Checking callers" })).toEqual({ tone: "live", headline: "Reviewing now", why: "Now: Checking callers" });
    expect(decision({ ...base, status: "reviewing", kind: "question" }).headline).toBe("Answering a comment");
    expect(decision({ ...base, status: "failed", reason: "The model timed out." })).toEqual({
      tone: "danger",
      headline: "The review didn't finish",
      why: "The model timed out. Nothing new was posted on the pull request.",
    });
    expect(decision({ ...base, status: "stalled" }).tone).toBe("danger");
    expect(decision({ ...base, status: "retrying", reason: "the model was busy" }).why).toBe(
      "This try didn't finish: the model was busy. CoderHelm sent the review again; the new try has its own page.",
    );
    expect(decision({ ...base, status: "skipped", reason: "Only lockfile changes." }).why).toBe("Only lockfile changes.");
    // A verdict: the review's own reason without the verdict it starts with, else the counts.
    const counts = { blocking: 1, notes: 2, unknown: 0 };
    expect(decision({ ...base, status: "done", verdict: "REQUEST_CHANGES" }, { counts, verdictReason: "Changes requested for 1 blocking finding: two orders can spend one balance." })).toEqual({
      tone: "danger",
      headline: "Changes requested",
      why: "Two orders can spend one balance.",
    });
    expect(decision({ ...base, status: "done", verdict: "REQUEST_CHANGES" }, { counts }).why).toBe("1 finding holds the merge.");
    expect(decision({ ...base, status: "done", verdict: "APPROVE" }, { counts: { blocking: 0, notes: 0, unknown: 0 } }).why).toBe("Nothing holds the merge.");
    expect(decision({ ...base, status: "done", verdict: "APPROVE" }, { counts: { blocking: 0, notes: 2, unknown: 0 } }).why).toBe("Nothing holds the merge. 2 notes are worth a look.");
    // One part of a review read in parts never reads as finished.
    const part = { ...base, status: "done", reason: "Reviewing 4e1a2b0 in 3 parts: 1 done, the next one starts now" };
    expect(decision(part).headline).toBe("Part 1 of 3 read");
    expect(decision({ ...part, reason: "", goes_on: true }).headline).toBe("One part read");
    expect(isPart(part)).toBe(true);
    expect(isPart({ ...part, verdict: "APPROVE" })).toBe(false);
    expect(partOf("in 3 parts: 4 done")).toBeNull();
    expect(decision({ ...base, status: "done" }).headline).toBe("Finished");
  });

  test("a reason that doesn't start with the verdict stays as it is", () => {
    expect(ownReason("Approved: nothing holds the merge.")).toBe("Nothing holds the merge.");
    expect(ownReason("The lockfile moved.")).toBe("The lockfile moved.");
    expect(ownReason(undefined)).toBe("");
  });

  test("counts, checks and cost read as plain words", () => {
    expect(countsLabel({ blocking: 1, notes: 2, unknown: 0 })).toBe("1 blocks the merge · 2 notes");
    expect(countsLabel({ blocking: 2, notes: 1, unknown: 0 })).toBe("2 block the merge · 1 note");
    expect(countsLabel({ blocking: 0, notes: 0, unknown: 3 })).toBe("3 findings");
    expect(countsLabel({ blocking: 0, notes: 0, unknown: 0 })).toBe("No findings");
    expect(checksLabel([{ result: "passed" }, { result: "couldnt_run" }, { result: "failed" }])).toBe("1 of 3 passed · 1 failed · 1 couldn't run");
    expect(checksLabel([])).toBe("");
    expect(checkLook("couldnt_run")).toEqual({ label: "Couldn't run", tone: "waiting" });
    expect(checkLook("skipped").label).toBe("Didn't run");
    expect(checkLook("new_word").label).toBe("New word");
    expect(verificationLine("failed").tone).toBe("danger");
    expect(verificationLine("incomplete").text).toMatch(/CoderHelm's problem, not the change's/);
    expect(useLabel(84_000)).toBe("84K tokens");
    expect(useLabel(0)).toBe("0 tokens");
    expect(useLabel(null)).toBeNull();
    expect(useLabel(Number.NaN)).toBeNull();
  });

  test("an older review's checks are read from its text", () => {
    const body = "## Summary\nOk.\n\n#### 🧪 Verification\n✅ Ran `npm test` in the sandbox: passed.\n\n## Something else\nNo.";
    expect(verificationFromBody(body)).toBe("✅ Ran `npm test` in the sandbox: passed.");
    expect(verificationFromBody("## Summary\nOk.")).toBe("");
  });
});

// ---- The page ------------------------------------------------------------------

interface Backend {
  calls: string[];
  session: Json | number;
  review: Json | number;
  role: string;
}

async function mockApi(page: Page, init: Partial<Backend>): Promise<Backend> {
  const db: Backend = { calls: [], session: changesRequested(), review: review(), role: "member", ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    db.calls.push(`${p}${url.search}`);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-maintainer", email: "someone@example.com", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-11", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/bookstore", enabled: true, ticket_source: "github" }] });
    if (p === "/api/aws-connections") return json(route, { connections: [] });
    if (p === "/api/reviewer/session") return typeof db.session === "number" ? json(route, { error: "nope" }, db.session) : json(route, db.session);
    if (p === "/api/reviewer/review") return typeof db.review === "number" ? json(route, { error: "nope" }, db.review) : json(route, db.review);
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (text.includes("net::ERR_ABORTED") || text.includes("net::ERR_FAILED") || text.startsWith("Failed to load resource")) return;
    errors.push(text);
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** What a person reads on the page passes the same checks CoderHelm's own text does. */
async function plainWords(page: Page) {
  const text = await page.getByTestId("review-session").innerText();
  for (const bad of [/\(s\)/, /\[[a-z]+(?:_[a-z0-9]+)+\]/, /\bre-review\b/i, /\byourself\b/i, /\bundefined\b/, /\bnull\b/, /\bNaN\b/, /REQUEST_CHANGES|APPROVE\b|couldnt_run|goes_on/, /\bphase\b/i, /\bpass\b/i, /\bjob\b/i]) {
    expect(text, `page text matches ${bad}`).not.toMatch(bad);
  }
}

async function noSidewaysScroll(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const open = (page: Page) => page.goto(`/reviewer/session?id=${SESSION_ID}`);

test("changes requested: what blocks comes first, with its place, why and fix", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, {});
  await open(page);
  const card = page.getByTestId("session-decision");
  await expect(card).toHaveAttribute("data-tone", "danger");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Changes requested");
  await expect(page.getByTestId("session-why")).toHaveText("Two orders can spend the same gift card balance.");
  await expect(page.getByTestId("session-change")).toContainText("pay part of an order with a gift card");
  await expect(page.getByTestId("session-fact")).toHaveText(["1 blocks the merge · 2 notes", "Checks: 3 of 4 passed · 1 couldn't run"]);
  expect(db.calls).toContain(`/api/reviewer/review?sk=${encodeURIComponent(REVIEW_SK)}`);

  // The blocking finding, open, linked to its line at the reviewed commit, with the fix.
  const blocking = page.getByTestId("session-blocking");
  await expect(blocking.getByRole("heading", { level: 2 })).toContainText("Blocks the merge");
  const finding = blocking.getByTestId("finding");
  await expect(finding).toHaveCount(1);
  await expect(finding.getByRole("heading", { level: 3 })).toHaveText("Two orders can spend the same balance");
  await expect(finding.getByTestId("finding-place")).toHaveAttribute("href", `https://github.com/acme/bookstore/blob/${SHA}/src/checkout/giftcard.ts#L88`);
  await expect(finding).toContainText("Take the balance in one statement");

  // The blocking finding sits above the checks, and both above the notes.
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  expect(await y("session-blocking")).toBeLessThan(await y("session-checks"));
  expect(await y("session-checks")).toBeLessThan(await y("session-notes"));

  // The checks: each command, and a plain reason for the one that couldn't run.
  const checks = page.getByTestId("session-checks");
  await expect(checks).toHaveAttribute("data-outcome", "incomplete");
  await expect(checks.getByTestId("check")).toHaveCount(4);
  const couldnt = checks.locator('[data-result="couldnt_run"]');
  await expect(couldnt).toContainText("npm run typecheck");
  await expect(couldnt).toContainText("in admin");
  await expect(couldnt).toContainText("The admin package has no typecheck script.");
  await expect(couldnt).toContainText("Couldn't run");
  await expect(page.getByTestId("checks-line")).toContainText("doesn't hold the merge");
  await expect(page.getByTestId("checks-left-out")).toContainText("e2e/checkout.spec.ts");

  // The notes are folded, then one line each, most serious first; a line opens to its reasoning.
  const notes = page.getByTestId("session-notes");
  await expect(notes).toContainText("These don't hold the merge. Medium, Nit.");
  await expect(notes.getByTestId("note").first()).toBeHidden();
  await notes.getByRole("heading", { name: /Notes/ }).click();
  await expect(notes.getByTestId("note")).toHaveCount(2);
  await expect(notes.getByTestId("note").nth(0)).toContainText("A refund of a split order puts back the whole order");
  await expect(notes.getByTestId("note").nth(1)).toContainText("Name the cents variable");
  await notes.getByText("A refund of a split order puts back the whole order").click();
  await expect(notes.getByTestId("note").nth(0)).toContainText("gives the card");

  // The run's details beside it: the cost, and where to go next. The timeline is folded.
  const facts = page.getByTestId("session-facts");
  await expect(page.getByTestId("session-cost")).toContainText("84K tokens");
  await modelUseShots(page, "review-session");
  await expect(facts).not.toContainText("$");
  await expect(facts).toContainText("2m 45s");
  await expect(facts.getByRole("link", { name: /The review on GitHub/ })).toHaveAttribute("href", "https://github.com/acme/bookstore/pull/412#pullrequestreview-7781");
  await expect(page.getByTestId("session-pr-link")).toHaveAttribute("href", /\/reviewer\/pr\/?\?repo=acme%2Fbookstore&pr=412/);
  await expect(page.getByTestId("session-timeline")).toBeHidden();
  await plainWords(page);
  await noSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test("approved: nothing holds the merge, and it says so", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { session: approved(), review: approvedReview() });
  await open(page);
  const card = page.getByTestId("session-decision");
  await expect(card).toHaveAttribute("data-tone", "success");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Approved");
  await expect(page.getByTestId("session-why")).toHaveText("Nothing holds the merge. 1 note is worth a look.");
  await expect(page.getByTestId("session-fact")).toHaveText(["1 note", "Checks: 3 of 3 passed"]);
  await expect(page.getByTestId("session-blocking")).toHaveCount(0);
  await expect(page.getByTestId("checks-line")).toHaveText("Every check passed.");
  await expect(page.getByTestId("checks-left-out")).toHaveCount(0);
  await expect(page.getByTestId("session-notes")).toContainText("Nit");
  await plainWords(page);

  // An approval with no findings at all.
  await mockApi(page, { session: { ...approved(), findings: 0 }, review: { ...approvedReview(), findings: [], verdict_reason: "" } });
  await open(page);
  await expect(page.getByTestId("session-why")).toHaveText("Nothing holds the merge.");
  await expect(page.getByTestId("session-fact").first()).toHaveText("No findings");
  await expect(page.getByTestId("session-notes")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("in progress: what it is on now, the timeline open, no verdict yet", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, { session: inProgress() });
  await open(page);
  const card = page.getByTestId("session-decision");
  await expect(card).toHaveAttribute("data-tone", "live");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Reviewing now");
  await expect(page.getByTestId("session-why")).toHaveText("Now: Checking the rounding of split payments");
  await expect(page.getByTestId("session-status")).toHaveText("Reviewing");
  await expect(page.getByTestId("session-timeline")).toBeVisible();
  await expect(page.getByTestId("session-timeline").locator('[data-state="running"]')).toHaveCount(1);
  await expect(page.getByTestId("session-facts")).toContainText("Running for");
  for (const id of ["session-blocking", "session-checks", "session-notes", "session-fact", "session-cost"]) await expect(page.getByTestId(id)).toHaveCount(0);
  // No review to read, and no asking again while it runs.
  expect(db.calls.some((c) => c.startsWith("/api/reviewer/review"))).toBe(false);
  await expect(page.getByRole("button", { name: /again$/ })).toHaveCount(0);
  await plainWords(page);
  await noSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test("failed: why it stopped, where, and one way on", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { session: failed() });
  await open(page);
  const card = page.getByTestId("session-decision");
  await expect(card).toHaveAttribute("data-tone", "danger");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("The review didn't finish");
  await expect(page.getByTestId("session-why")).toHaveText("The model stopped answering partway through the review, twice. Nothing new was posted on the pull request.");
  // Said once: no second box repeating it.
  await expect(page.getByText("Nothing new was posted on the pull request.")).toHaveCount(1);
  await expect(page.getByTestId("session-status")).toHaveText("Failed");
  await expect(page.getByTestId("session-timeline")).toBeVisible();
  await expect(page.getByTestId("session-activity").getByRole("heading", { name: "Review stopped" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review acme/bookstore #412 again" })).toBeVisible();
  await expect(page.getByTestId("session-cost")).toContainText("31K tokens");
  await plainWords(page);

  // A viewer reads it but can't ask for a new review.
  await mockApi(page, { session: failed(), role: "viewer" });
  await open(page);
  await expect(page.getByTestId("session-decision")).toBeVisible();
  await expect(page.getByRole("button", { name: /again$/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a review read in parts: this part is done and the review goes on", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { session: inParts() });
  await open(page);
  const card = page.getByTestId("session-decision");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Part 1 of 3 read");
  await expect(page.getByTestId("session-why")).toContainText("the verdict comes with the last one");
  // Never "Done" or "didn't finish" for a part.
  await expect(page.getByTestId("session-status")).toHaveText("Goes on");
  await expect(page.getByTestId("review-session")).not.toContainText("didn't finish");
  await expect(page.getByTestId("session-activity").getByRole("heading", { name: "Read part 1 of 3" })).toBeVisible();
  await expect(page.getByTestId("session-timeline")).toBeVisible();
  await expect(page.getByTestId("session-blocking")).toHaveCount(0);
  await expect(page.getByTestId("session-cost")).toContainText("52K tokens");

  // An older part, kept before `goes_on`, reads the same from its reason.
  await mockApi(page, { session: { ...inParts(), goes_on: undefined } });
  await open(page);
  await expect(page.getByTestId("session-decision").getByRole("heading", { level: 2 })).toHaveText("Part 1 of 3 read");
  await plainWords(page);
  await noSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test("the findings that can't load leave the decision standing and a way to GitHub", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, { review: 500 });
  await open(page);
  await expect(page.getByTestId("session-decision").getByRole("heading", { level: 2 })).toHaveText("Changes requested");
  await expect(page.getByTestId("session-fact").first()).toHaveText("3 findings");
  const err = page.getByTestId("findings-error");
  await expect(err).toContainText("Couldn't load the findings.");
  await expect(err.getByRole("link", { name: /Read them on GitHub/ })).toHaveAttribute("href", /pullrequestreview-7781/);
  db.review = review();
  await err.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("session-blocking").getByTestId("finding")).toHaveCount(1);
  await expect(page.getByTestId("findings-error")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a session kept before the checks were data shows them from the review's text, and checks turned off say so", async ({ page }) => {
  await mockApi(page, { session: { ...changesRequested(), verification: null, cost_usd: null, tokens: null } });
  await open(page);
  const checks = page.getByTestId("session-checks");
  await expect(checks).toHaveAttribute("data-outcome", "text");
  await expect(checks).toContainText("npx tsc --noEmit");
  await expect(page.getByTestId("session-cost")).toHaveCount(0);

  await mockApi(page, { session: { ...changesRequested(), verification: { outcome: "off", checks: [], note: "", left_out: [] } } });
  await open(page);
  await expect(page.getByTestId("checks-line")).toContainText("don't run its checks");
  await expect(page.getByTestId("checks-line").getByRole("link", { name: "Reviewer settings" })).toHaveAttribute("href", /\/reviewer\/config/);
});
