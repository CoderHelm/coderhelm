import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";
import { openForYou, pickFromMenu, SIGNALS, withSignals, type Sent } from "./foryou-data";
import { detail, page as prsPage, pr } from "./prs-data";

// What became of a merged change after its deploy: on the run page, the pull
// request, For you and in a repository's settings. Every API call is answered here.

const SHOTS = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const now = Date.now();
const iso = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();

const RUN = {
  run_id: "01RUNFERNWAY0000000000000A", status: "merged", ticket_source: "alert", ticket_id: "LOG-4C1A09E2",
  title: "Orders fail when the discount column is missing", repo: "fernway/shop", branch: "coderhelm/log-4c1a09e2",
  pr_url: "https://github.com/fernway/shop/pull/41", pr_number: 41, pr_urls: null, pr_numbers: null, branches: null,
  current_pass: "review", tokens_in: 410_000, tokens_out: 21_000, cache_read_tokens: 0, cache_write_tokens: 0, cost_usd: 0,
  files_modified: ["api/orders/model.py"], mcp_servers: [], duration_s: 611, error: null, created_at: iso(30), updated_at: iso(1),
  pass_history: [], progress_notes: [], checks: null, pr_review: null,
};

const BASE = {
  repo: "fernway/shop", pr: 41, stage: "done", expected: "\"no such column: discount\" stops in the `/ecs/shop-api` logs.", hours: 24,
  deployed: { at: iso(25), environment: "production", url: "https://github.com/fernway/shop/actions/runs/7" }, answer_due_at: null,
  verdict: "fixed",
  fixed: { is: "yes", why: "It hasn't happened since the deploy, in 48,210 lines logged. At the rate of earlier days it would have happened about 37 times." },
  worse: { is: "no", why: "Errors in `/ecs/shop-api` are no more frequent than in the same hours of earlier days, and none is new." },
  evidence: [] as string[], missing: [] as string[], also_changed: [] as { what: string; url: string }[], asked: [] as unknown[], can_ask: false,
};
const WORSE = {
  ...BASE, stage: "watching", answer_due_at: iso(-22), verdict: "got_worse",
  deployed: { ...BASE.deployed, at: iso(2) },
  fixed: { is: "could_not_tell", why: "It hasn't been seen since the deploy, but it happened only 2 times in the same hours of earlier days, so that could be chance." },
  worse: { is: "yes", why: "1 new error in `/ecs/shop-api` that the same hours of earlier days didn't have." },
  evidence: ["/ecs/shop-api: ERROR checkout: discount must be a number, got None (64 lines)"],
  also_changed: [{ what: "Move the cart total into its own module (#40)", url: "https://github.com/fernway/shop/commit/a1b2c3d" }],
  can_ask: true,
};
const UNKNOWN = {
  ...BASE, verdict: "could_not_tell",
  expected: "Nothing in the logs, the alerts or the error tracker is named for this change, so only whether something got worse can be checked.",
  fixed: { is: "could_not_tell", why: "Nothing in the logs, the alerts or the error tracker is named for this change." },
  worse: { is: "could_not_tell", why: "CoderHelm has no logs to read for this repository." },
  missing: ["No AWS account is connected, so CoderHelm can't read the service's logs. Connect one under Settings, Integrations."],
};

async function mock(page: Page, watch: object | null, role = "admin") {
  const db = { posts: [] as { path: string; body: Record<string, unknown> }[], watch, config: null as Record<string, unknown> | null };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await page.route((u) => u.hostname === "localhost" && /^\/(api|auth)\//.test(u.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : {};
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana", email: "dana@example.com", avatar_url: "", role, auth_provider: "email", mfa_enabled: false });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/shop", enabled: true, ticket_source: "github", onboard_status: "ready" }] });
    if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: "fernway", installation_id: 7 });
    if (p === `/api/runs/${RUN.run_id}`) return json(route, RUN);
    if (p === "/api/after-deploy") return json(route, { watch: db.watch });
    if (p === "/api/after-deploy/ask") {
      db.posts.push({ path: p, body });
      db.watch = { ...(db.watch as object), can_ask: false, asked: [{ op: body.op, by: "@dana", what: "a fix run is working on it", url: "/runs" }] };
      return json(route, { effect: "CoderHelm is working on a fix. It opens a pull request for the team to review.", href: "/runs" });
    }
    if (p.startsWith("/api/reviewer/config/")) {
      if (req.method() === "PUT") {
        db.posts.push({ path: p, body });
        db.config = body;
        return json(route, { ok: true });
      }
      return json(route, db.config ?? { enabled: true, label: "ch-review", trigger: "label", health_check: false, health_log_groups: ["/ecs/shop-api"], after_deploy: "coderhelm", after_deploy_hours: 24, after_deploy_auto_fix: false });
    }
    if (p === "/api/aws-connections") return json(route, { connections: [{ connection_id: "aws_1", account_id: "111122223333", region: "us-east-1", status: "active" }] });
    if (/log-groups/.test(p)) return json(route, { log_groups: [{ name: "/ecs/shop-api" }, { name: "/ecs/shop-worker" }] });
    return json(route, { error: `not mocked: ${p}` }, 404);
  });
  return db;
}

const open = (page: Page) => page.goto(`/runs/detail?id=${RUN.run_id}`);

async function shot(page: Page, name: string, testid: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByTestId(testid)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
}

test("a change that worked says so, with why", async ({ page }) => {
  await mock(page, BASE);
  await open(page);
  const card = page.getByTestId("after-deploy");
  await expect(card.getByText("Fixed", { exact: true })).toBeVisible();
  await expect(card.getByText(/about 37 times/)).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);
  await shot(page, "after-deploy-fixed", "after-deploy");
});

test("something worse shows the evidence and what else changed, and a fix can be asked for once", async ({ page }) => {
  const db = await mock(page, WORSE);
  await open(page);
  const card = page.getByTestId("after-deploy");
  await expect(card.getByText("Something got worse", { exact: true })).toBeVisible();
  // The top of the page never says "nothing needed" over it.
  await expect(page.getByTestId("run-outcome")).toContainText("something got worse after the deploy");
  await expect(page.getByTestId("run-who")).toHaveCount(0);
  await expect(card.getByTestId("after-deploy-evidence")).toContainText("discount must be a number");
  await expect(card.getByTestId("after-deploy-others")).toContainText("#40");
  await shot(page, "after-deploy-worse", "after-deploy");
  // A revert is confirmed first.
  await card.getByRole("button", { name: "Revert" }).click();
  await expect(card.getByText(/never merged for you/)).toBeVisible();
  await card.getByRole("button", { name: "Cancel" }).click();
  expect(db.posts).toHaveLength(0);
  await card.getByRole("button", { name: "Fix with CoderHelm" }).click();
  await expect(card.getByTestId("after-deploy-asked")).toContainText("@dana asked for a fix");
  await expect(card.getByRole("button")).toHaveCount(0);
  expect(db.posts[0].body).toEqual({ repo: "fernway/shop", pr: 41, op: "fix" });
});

test("a viewer reads the answer and is offered no action", async ({ page }) => {
  await mock(page, WORSE, "viewer");
  await open(page);
  await expect(page.getByTestId("after-deploy")).toBeVisible();
  await expect(page.getByTestId("after-deploy").getByRole("button")).toHaveCount(0);
});

test("with nothing to read it says what is missing, and an unwatched change shows nothing", async ({ page }) => {
  const db = await mock(page, UNKNOWN);
  await open(page);
  await expect(page.getByTestId("after-deploy")).toContainText("No AWS account is connected");
  await expect(page.getByTestId("after-deploy").getByText("Couldn't tell", { exact: true })).toBeVisible();
  await shot(page, "after-deploy-unknown", "after-deploy");
  db.watch = null;
  await page.reload();
  await expect(page.getByRole("heading", { name: RUN.title })).toBeVisible();
  await expect(page.getByTestId("after-deploy")).toHaveCount(0);
});

test("a repository chooses whose changes are watched, and automatic fixes start off", async ({ page }) => {
  const db = await mock(page, null);
  await page.goto("/reviewer/config?repo=fernway%2Fshop&section=after-merge");
  const row = page.getByTestId("after-deploy-setting");
  const auto = row.getByRole("switch", { name: /Start a fix/ });
  await expect(auto).not.toBeChecked();
  await shot(page, "after-deploy-settings", "after-deploy-setting");
  await row.getByRole("button", { name: "All", exact: true }).click();
  await row.getByRole("button", { name: "3 days" }).click();
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect.poll(() => db.posts.length).toBe(1);
  expect(db.posts[0].body).toMatchObject({ after_deploy: "every", after_deploy_hours: 72, after_deploy_auto_fix: false, health_log_groups: ["/ecs/shop-api"] });
  await row.getByRole("button", { name: "None", exact: true }).click();
  await expect(auto).toHaveCount(0);
  // Hours set through the API or setup still read as the choice they are.
  db.config = { ...db.config, after_deploy: "every", after_deploy_hours: 48 };
  await page.reload();
  await expect(row.getByRole("button", { name: "48 hours" })).toHaveAttribute("aria-pressed", "true");
});

const MERGED = pr({
  number: 41, repo: "fernway/shop", title: "Orders fail when the discount column is missing", state: "merged", turn: "done", author: { login: "dana" },
  next: { code: "merged", text: "Merged by @dana.", from: [], since: iso(3) }, checks: { total: 12, passed: 12, failed: 0, running: 0, required_failed: [], known: true },
});

/** The Pull requests page's own reads, over the shared ones. */
async function withPull(page: Page, listed: boolean) {
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/prs", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(prsPage([MERGED])) }));
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/prs/detail", (r) =>
    listed ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...detail(MERGED), checklist: [], timeline: [], runs: [] }) }) : r.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
}

test("a merged pull request shows what became of it, and a revert asks first", async ({ page }) => {
  const db = await mock(page, WORSE);
  await withPull(page, true);
  await page.goto("/prs?pr=fernway%2Fshop%2341");
  const card = page.getByTestId("pr-detail").getByTestId("after-deploy");
  await expect(card.getByText("Something got worse", { exact: true })).toBeVisible();
  await expect(card.getByTestId("after-deploy-evidence")).toContainText("discount must be a number");
  await shot(page, "after-deploy-pr", "after-deploy");
  await card.getByRole("button", { name: "Revert" }).click();
  expect(db.posts).toHaveLength(0);
  await card.getByRole("button", { name: "Open revert" }).click();
  await expect.poll(() => db.posts.map((p) => p.body)).toEqual([{ repo: "fernway/shop", pr: 41, op: "revert" }]);
});

test("a merged pull request that has left the list still shows its answer", async ({ page }) => {
  await mock(page, BASE);
  await withPull(page, false);
  await page.goto("/prs?pr=fernway%2Fshop%2341");
  await expect(page.getByTestId("pr-detail-missing")).toBeVisible();
  await expect(page.getByTestId("pr-detail").getByTestId("after-deploy").getByText("Fixed", { exact: true })).toBeVisible();
});

test("For you: a change that made something worse leads, with a fix and a revert that asks first", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", { width: 1440, height: 900 }, sent, { mutate: (b) => withSignals(b, [SIGNALS.checksFailing, SIGNALS.changeWorse]) });
  const row = page.locator('[data-testid="fy-need"][data-kind="change_worse"]');
  await expect(row).toContainText("Something got worse after #488 was deployed");
  await expect(row).toContainText("1 new error in /ecs/web");
  expect(await page.getByTestId("fy-need").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")))).toEqual(["change_worse", "checks_failing"]);
  await expect(row.getByTestId("fy-act")).toHaveText("Fix with CoderHelm");
  await expect(row.getByTestId("fy-next-why")).toHaveText("First because it is already live");
  await shot(page, "after-deploy-foryou", "fy-status");
  await page.setViewportSize({ width: 1440, height: 900 });
  const acts: unknown[] = [];
  await page.route((u) => u.pathname === "/api/foryou/act", (r) => {
    acts.push(r.request().postDataJSON());
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ effect: "CoderHelm opened a revert pull request. Nothing is merged for you.", href: "https://github.com/acme/web/pull/490" }) });
  });
  await pickFromMenu(page, row, "Revert");
  await expect(row.getByTestId("fy-confirm")).toContainText("never merged for you");
  expect(acts).toHaveLength(0);
  await row.getByTestId("fy-confirm-yes").click();
  await expect.poll(() => acts).toEqual([{ key: "worse:acme/web#488", op: "revert" }]);
});
