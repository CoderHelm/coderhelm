import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// A finished run whose pull request still waits on checks says so in plain
// words (never a spinner): the pull request, how many checks, how long each has
// run, a link to the checks, and a check held for an approval says it waits for
// approval in GitHub and names the environment. A wait past the repository's
// usual check time is flagged once with what to do. Every API call is answered here.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const now = Date.now();
const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

type Run = Record<string, unknown> & { run_id: string; status: string };

const SECURITY = {
  what: "Security items are open under Open items",
  todo: "Fix them on this branch (CoderHelm checks again on the next push), or delete each security line once a person has checked it.",
};
const SANDBOX = {
  what: "The sandbox could not run the end-to-end tests",
  todo: "Add the missing BASE_URL to the repository's test settings, then push to the branch.",
};

function run(over: Partial<Run> = {}): Run {
  return {
    run_id: "01RUNHOLD",
    status: "needs_input",
    ticket_source: "jira",
    ticket_id: "ABC-9",
    title: "Add rate limits to the sign-up form",
    repo: "your-team/web",
    pr_url: "https://github.com/your-team/web/pull/318",
    pr_number: 318,
    current_pass: "review",
    tokens_in: 1200,
    tokens_out: 300,
    duration_s: 900,
    created_at: iso(60),
    updated_at: iso(5),
    pass_history: [
      { pass: "triage", started_at: iso(60) },
      { pass: "implement", started_at: iso(50) },
      { pass: "pr", started_at: iso(20) },
      { pass: "review", started_at: iso(10) },
    ],
    progress_notes: [],
    checks: null,
    pr_review: null,
    waiting_on: { action: "Review pull request #318", detail: "It stays a draft until the items below are dealt with.", url: "https://github.com/your-team/web/pull/318", since: iso(5) },
    draft_hold: {
      kind: "held",
      summary: `Finished, but pull request #318 stays a draft: ${SECURITY.what}. ${SECURITY.todo}`,
      reasons: [SECURITY, SANDBOX],
      pr_number: 318,
      since: iso(5),
    },
    ...over,
  };
}

async function mockApi(page: Page, r: Run) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-11", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m) {
      if (decodeURIComponent(m[1]) !== r.run_id) return json(route, { error: "No run with this id in the team.", code: "not_found" }, 404);
      const action = m[2];
      if (!action) return json(route, r);
      if (action === "openspec") return json(route, {});
      if (action === "traces") return json(route, { traces: [] });
      if (action === "agent-log") return json(route, { passes: [], live_events: [] });
      if (action === "asks") return json(route, { asks: [] });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}


function finishedRun(over: Partial<Run> = {}): Run {
  return run({
    status: "completed",
    waiting_on: null,
    draft_hold: null,
    merge_standing: null,
    pr_url: "https://github.com/your-team/web/pull/402",
    pr_number: 402,
    checks: {
      sha: "f5068aa50a5b7fc",
      items: [
        { name: "Plan prod", state: "running", conclusion: null, required: false, started_at: iso(12), completed_at: null, url: "https://github.com/your-team/web/actions/runs/1/job/1", environment: null },
        { name: "Deploy Staging", state: "waiting", conclusion: null, required: false, started_at: iso(12), completed_at: null, url: "https://github.com/your-team/web/actions/runs/2/job/2", environment: "staging" },
        { name: "Lint", state: "passed", conclusion: "success", required: false, started_at: iso(20), completed_at: iso(18), url: null, environment: null },
      ],
      counts: { passed: 1, failed: 0, running: 1, queued: 0, skipped: 0, waiting: 1 },
      slow_after_secs: null,
    },
    ...over,
  });
}

test("a finished run with checks still going says what it waits on, in words, with no spinner", async ({ page }) => {
  await mockApi(page, finishedRun());
  await page.goto("/runs/detail?id=01RUNHOLD");

  const line = page.getByTestId("run-checks-wait-line");
  await expect(line).toBeVisible();
  await expect(line).toContainText("PR #402 is open. Waiting on 2 checks:");
  await expect(line).toContainText("Plan prod (running 12 min)");
  await expect(line).toContainText("Deploy Staging (waiting for approval in GitHub, environment staging, 12 min)");
  await expect(line.getByRole("link", { name: /See the checks on GitHub/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/402/checks");
  // Nothing pulses on a finished run.
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
  await expect(page.getByTestId("run-checks-wait-slow")).toHaveCount(0);
  await noSideways(page);
  await shot(page, "run-finished-checks-waiting");
});

test("a wait past the repository's usual check time is flagged once, with what to do", async ({ page }) => {
  const r = finishedRun();
  (r.checks as { slow_after_secs: number }).slow_after_secs = 600;
  await mockApi(page, r);
  await page.goto("/runs/detail?id=01RUNHOLD");
  const slow = page.getByTestId("run-checks-wait-slow");
  await expect(slow).toHaveCount(1);
  await expect(slow).toContainText("Plan prod, Deploy Staging have waited longer than this repository's checks usually take");
  await expect(slow).toContainText("approves the deployment on the workflow run in GitHub");
});

test("a finished run whose checks all passed shows no wait", async ({ page }) => {
  const r = finishedRun();
  r.checks = { sha: "f5068aa", items: [], counts: { passed: 3, failed: 0, running: 0, queued: 0, skipped: 0, waiting: 0 }, slow_after_secs: null };
  await mockApi(page, r);
  await page.goto("/runs/detail?id=01RUNHOLD");
  await expect(page.getByTestId("run-checks-wait")).toHaveCount(0);
});

test("a draft hold says until when and what happens then", async ({ page }) => {
  await mockApi(
    page,
    finishedRun({
      checks: null,
      draft_hold: { kind: "waiting", summary: "waiting", reasons: [{ what: "the preview is deploying", todo: "" }], pr_number: 402, since: iso(5), needs_person: false, until: "CoderHelm looks again by 2026-12-10T19:00:00Z; then CoderHelm acts again on the pull request." },
    }),
  );
  await page.goto("/runs/detail?id=01RUNHOLD");
  await expect(page.getByTestId("run-hold-until")).toContainText("CoderHelm looks again by");
});
