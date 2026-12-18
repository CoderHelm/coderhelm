import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { pickOption } from "./select";
import { mockRunOn, pickSam } from "./run-on-mock";

// The Logs page against a mocked backend. Nothing reaches a real server.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const WEB = "your-team/web";
const API = "your-team/api";
const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Finding = Record<string, unknown> & { rec_id: string; status: string };

function finding(over: Partial<Finding> & Pick<Finding, "rec_id" | "status">): Finding {
  return {
    title: "Checkout times out at the payment step",
    summary: "The checkout function hits its 30 second limit while waiting on the payment service.",
    suggested_action: "Add a 10 second timeout to the payment client and retry once.",
    severity: "critical",
    log_group: "/aws/lambda/shop-checkout",
    account_id: "111122223333",
    error_pattern: "Task timed out after 30.00 seconds",
    error_count: 412,
    seen_count: 1290,
    first_seen: ago(30 * HOUR),
    last_seen: ago(2 * HOUR),
    suspected_location: "src/payments/client.ts",
    plan_id: null,
    repo: null,
    repo_mapped: false,
    console_url: "https://us-east-1.console.aws.amazon.com/cloudwatch/home?region=us-east-1#logsV2:log-groups/log-group/$252Faws$252Flambda$252Fshop-checkout",
    fix: null,
    auto: null,
    ...over,
  };
}

const NEW = finding({ rec_id: "rec_new", status: "new" });
const FIXING = finding({
  rec_id: "rec_fixing",
  status: "fixing",
  title: "Orders API returns 502 on large carts",
  severity: "warning",
  log_group: "/ecs/orders-api",
  error_count: 57,
  repo: API,
  repo_mapped: true,
  fix: { state: "pr_open", ticket_id: "LOG-1A2B3C4D", run_id: "01JRUN", run_status: "completed", pr_number: 87, pr_url: `https://github.com/${API}/pull/87`, auto: true, started_at: ago(HOUR) },
  auto: { status: "started", reason: "" },
});
const SKIPPED = finding({
  rec_id: "rec_skipped",
  status: "new",
  title: "PDF render worker runs out of memory",
  severity: "critical",
  log_group: "/aws/lambda/pdf-render",
  error_count: 9,
  auto: { status: "skipped", reason: "daily cap reached" },
});
const IGNORED = finding({ rec_id: "rec_ignored", status: "ignored", title: "Health check noise", severity: "info", log_group: "/ecs/web" });

interface Call { method: string; path: string; body: unknown }
type Resolution = Record<string, unknown>;
const NO_REPO: Resolution = {
  repo: null, confidence: "none", source: "resolved", reason: "Nothing ties this to one of the team's repos yet.",
  decided_by: [], candidates: [], permissions: [], resolved_at: "", cached: false, saved: null,
};
interface Backend {
  /** What GET /api/log-findings/:id/repo answers, per finding (default: no repo). */
  resolutions: Record<string, Resolution>;
  role: string;
  connected: boolean;
  findings: Finding[];
  autofix: Record<string, unknown>;
  /** Where fix PRs post (GET /api/log-findings/autofix's posts_to). */
  postsTo: Record<string, unknown>;
  runsToday: number;
  calls: Call[];
  /** AWS accounts whose log checks are failing (GET /api/log-findings). */
  analysis_failing?: unknown[];
}

const DEFAULT_AUTOFIX = { enabled: false, min_severity: "critical", daily_cap: 3, scope: "all", quiet_hours: null, overrides: [], enabled_at: "" };
/** Never saved, so it follows the team's alerts channel. */
const TEAM_CHANNEL = { mode: "team", saved: false, channels: ["Microsoft Teams", "Slack"], team_alerts: true };
const NO_CHANNEL = { mode: "team", saved: false, channels: [], team_alerts: false };

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = {
    resolutions: {},
    role: "admin",
    connected: true,
    findings: [NEW, FIXING, SKIPPED, IGNORED].map((f) => ({ ...f })),
    autofix: { ...DEFAULT_AUTOFIX },
    postsTo: TEAM_CHANNEL,
    runsToday: 1,
    calls: [],
    ...init,
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const p = url.pathname;
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    db.calls.push({ method, path: p + url.search, body });

    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "admin@example.com", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: WEB, enabled: true, ticket_source: "github" }, { name: API, enabled: true, ticket_source: "github" }] });
    if (p === "/api/recommendations/notify") return json(route, { notify_mode: "team", saved: false, webhooks: { teams: { set: false, hint: "" }, slack: { set: false, hint: "" } } });

    if (p === "/api/log-findings") {
      const counts = { new: 0, acknowledged: 0, fixing: 0, stopped: 0, fixed: 0, ignored: 0 } as Record<string, number>;
      for (const f of db.findings) counts[f.status] += 1;
      return json(route, {
        findings: db.connected ? db.findings : [],
        counts,
        log_groups: [...new Set(db.findings.map((f) => f.log_group as string))].sort(),
        aws_connected: db.connected,
        analysis_failing: db.analysis_failing ?? [],
      });
    }
    if (p === "/api/log-findings/autofix") {
      if (method === "PUT") {
        const sent = body as Record<string, unknown>;
        db.autofix = { ...sent, enabled_at: sent.enabled ? new Date().toISOString() : "" };
        return json(route, { ok: true, autofix: db.autofix });
      }
      return json(route, { autofix: db.autofix, runs_today: db.runsToday, posts_to: db.postsTo });
    }
    const repoOf = p.match(/^\/api\/log-findings\/([^/]+)\/repo$/);
    if (repoOf) {
      await new Promise((r) => setTimeout(r, 150));
      return json(route, db.resolutions[decodeURIComponent(repoOf[1])] ?? NO_REPO);
    }
    const one = p.match(/^\/api\/log-findings\/([^/]+)\/(samples|fix|ignore|acknowledge|reopen)$/);
    if (one) {
      const f = db.findings.find((x) => x.rec_id === decodeURIComponent(one[1]));
      if (!f) return json(route, { error: "That finding is gone.", code: "not_found" }, 404);
      if (one[2] === "samples") {
        return json(route, {
          samples: [
            { timestamp: "2026-01-14 10:02:11.000", message: "Task timed out after 30.00 seconds token=[hidden]" },
            { timestamp: "2026-01-14 09:58:40.000", message: "Task timed out after 30.00 seconds" },
          ],
        });
      }
      if (one[2] === "fix") {
        const sent = body as { repo?: string };
        f.status = "fixing";
        f.repo = sent.repo;
        f.fix = { state: "starting", ticket_id: "LOG-9F8E7D6C", run_id: null, run_status: null, pr_number: null, pr_url: null, auto: false, started_at: new Date().toISOString() };
        return json(route, { status: "fixing", ticket_id: "LOG-9F8E7D6C", repo: sent.repo });
      }
      f.status = one[2] === "ignore" ? "ignored" : one[2] === "acknowledge" ? "acknowledged" : "new";
      return json(route, { ok: true });
    }
    return json(route, {});
  });
  return db;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}

test("a quiet finding says when it resolves on its own, and a resolved one says it did", async ({ page }) => {
  const day = 24 * HOUR;
  const quiet = finding({
    rec_id: "rec_quiet",
    status: "acknowledged",
    title: "Prerender cache writes fail with no space left",
    last_seen: ago(3 * day),
    quiet_days: 8,
    resolves_at: new Date(Date.now() + 5 * day).toISOString(),
  });
  const resolved = finding({
    rec_id: "rec_resolved",
    status: "fixed",
    title: "PDF render worker ran out of memory",
    last_seen: ago(5 * day),
    resolved_at: ago(2 * day),
    resolved_reason: "Resolved: no new lines for 3 days",
  });
  await mockApi(page, { findings: [quiet, resolved] });
  await page.goto("/logs/");

  const q = page.getByTestId("finding-rec_quiet");
  await expect(q).toContainText("Quiet for 3 days. Resolves on its own");
  await expect(q).toContainText("unless seen again");
  const r = page.getByTestId("finding-rec_resolved");
  await expect(r).toContainText("Resolved on its own");
  await expect(r).toContainText("(no new lines for 3 days)");
  // Open findings first, resolved after.
  const ids = await page.locator('[data-testid^="finding-rec_"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(ids.indexOf("finding-rec_quiet")).toBeLessThan(ids.indexOf("finding-rec_resolved"));
  // Mark as new stays on the open one.
  await q.getByRole("button", { name: "Show details of Prerender cache writes fail with no space left" }).click();
  await expect(page.getByTestId("finding-quiet")).toContainText("Resolves on its own");
  await expect(page.getByRole("button", { name: "Mark as new" })).toBeVisible();
});

test("a resolve date that has passed is never shown as a promise", async ({ page }) => {
  const day = 86_400_000;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  // Quiet for 7 days with an 8-day period that ended a day ago: the next check resolves it.
  const due = finding({
    rec_id: "rec_due",
    status: "acknowledged",
    title: "Prerender cache writes fail with no space left",
    last_seen: ago(9 * day),
    quiet_days: 8,
    resolves_at: ago(1 * day),
    resolve: { state: "due", at: ago(1 * day) },
  });
  // An older server sends only the date, already passed.
  const legacy = finding({
    rec_id: "rec_legacy",
    status: "new",
    title: "Upstream timed out reading the session store",
    last_seen: ago(7 * day),
    quiet_days: 3,
    resolves_at: ago(4 * day),
  });
  await mockApi(page, { findings: [due, legacy] });
  await page.goto("/logs/");

  for (const id of ["rec_due", "rec_legacy"]) {
    const row = page.getByTestId(`finding-${id}`);
    await expect(row).toContainText("Resolves at the next log check (every 6 hours) unless seen again.");
    await expect(row).not.toContainText("Resolves on its own");
  }
  await expect(page.getByTestId("analysis-failing")).toHaveCount(0);
});

test("when log checks fail, the page says so and why nothing resolves", async ({ page }) => {
  const day = 86_400_000;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const blocked = finding({
    rec_id: "rec_blocked",
    status: "acknowledged",
    title: "Prerender cache writes fail with no space left",
    last_seen: ago(7 * day),
    quiet_days: 8,
    resolves_at: ago(1 * day),
    resolve: {
      state: "blocked",
      at: ago(1 * day),
      analysis_ok_at: ago(5 * day),
      reason: "this install's permissions boundary stops CoderHelm from reading your AWS logs through the log reader role (fixed by updating CoderHelm)",
    },
  });
  await mockApi(page, {
    findings: [blocked],
    analysis_failing: [{ account_id: "111122223333", last_ok_at: ago(5 * day), reason: "this install's permissions boundary stops CoderHelm from reading your AWS logs through the log reader role (fixed by updating CoderHelm)" }],
  });
  await page.goto("/logs/");

  const banner = page.getByTestId("analysis-failing");
  await expect(banner).toContainText("Log checks are failing for AWS account 111122223333");
  await expect(banner).toContainText("findings in this account don't update or resolve on their own");
  await expect(banner).toContainText("permissions boundary");
  await expect(banner.getByRole("link", { name: "Open AWS settings" })).toHaveAttribute("href", /\/settings\/integrations\/aws/);
  const row = page.getByTestId("finding-rec_blocked");
  await expect(row).toContainText("It was due to resolve on its own");
  await expect(row).toContainText("but log checks have failed since");
  await expect(row).not.toContainText("unless seen again");
});

test("Logs is its own menu item, with Logs and Alerts as its tabs", async ({ page }) => {
  await mockApi(page);
  await page.goto("/logs/");
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link", { name: "Logs", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("link", { name: "Code review", exact: true })).not.toHaveAttribute("aria-current", "page");
  const tabs = page.getByRole("navigation", { name: "Logs pages" });
  await expect(tabs.getByRole("link")).toHaveText(["Logs", "Alerts", "Alert routes"]);
  await expect(page.getByRole("heading", { level: 1, name: "Logs" })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Logs" })).toHaveAttribute("aria-current", "page");
});

test("findings list with status toggles, filters and the inline detail", async ({ page }) => {
  await mockApi(page);
  await page.goto("/logs/");

  const row = page.getByTestId("finding-rec_new");
  await expect(row).toContainText("Checkout times out at the payment step");
  // The service's name in the row; the full log group in its title and details.
  await expect(row).toContainText("shop-checkout");
  await expect(row.locator('[title="/aws/lambda/shop-checkout"]')).toBeVisible();
  await expect(row).toContainText("412 lines in the last analysis");
  await expect(row).toContainText("first seen 1 day ago");
  await expect(row).toContainText("Critical");
  await expect(row.getByRole("button", { name: /Create fix PR/ })).toBeVisible();
  // One visible action; Ignore and Open logs wait in the row's menu.
  await expect(row.getByRole("button", { name: /^Ignore/ })).toHaveCount(0);
  await row.getByRole("button", { name: "More actions for Checkout times out at the payment step" }).click();
  await expect(page.getByRole("menuitem", { name: /Ignore/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Open logs in CloudWatch/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // The automatic fix that started links its PR; the one that was skipped says why.
  const fixing = page.getByTestId("finding-rec_fixing");
  await expect(fixing.getByRole("link", { name: /PR #87/ })).toHaveAttribute("href", `https://github.com/${API}/pull/87`);
  await expect(fixing).toContainText("Auto");
  await expect(fixing).toContainText("Started automatically. Pull request open, waiting for review.");
  await expect(fixing.getByRole("button", { name: /Create fix PR/ })).toHaveCount(0);
  await expect(page.getByTestId("finding-rec_skipped")).toContainText("Not started automatically: daily cap reached.");

  const group = page.getByRole("group", { name: "Show findings" });
  for (const [label, n] of [["All", 4], ["New", 2], ["Acknowledged", 0], ["Fixing", 1], ["Fixed", 0], ["Ignored", 1]] as const) {
    await expect(group.getByRole("button", { name: new RegExp(`^${label}\\s*${n}$`) })).toBeVisible();
  }
  await group.getByRole("button", { name: /^Fixing/ }).click();
  await expect(page).toHaveURL(/status=fixing/);
  await expect(page.locator("[data-testid^=finding-]")).toHaveCount(1);
  await group.getByRole("button", { name: /^All/ }).click();

  await pickOption(page.getByRole("combobox", { name: "Severity" }), "warning");
  await expect(page.locator("[data-testid^=finding-]")).toHaveCount(1);
  await pickOption(page.getByRole("combobox", { name: "Severity" }), "");
  await pickOption(page.getByRole("combobox", { name: "Log group" }), "/aws/lambda/pdf-render");
  await expect(page.locator("[data-testid^=finding-]")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).first().click();

  await page.getByRole("searchbox", { name: "Search findings" }).fill("orders");
  await expect(page.locator("[data-testid^=finding-]")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search findings" }).fill("");

  // The detail opens inline with the recommendation, the code location and sample lines.
  await row.getByRole("button", { name: "Show details of Checkout times out at the payment step" }).click();
  await expect(page).toHaveURL(/finding=rec_new/);
  await expect(row).toContainText("Add a 10 second timeout to the payment client and retry once.");
  await expect(row).toContainText("src/payments/client.ts");
  // Lines over every analysis, not the number of analyses.
  await expect(row).toContainText("1,290 matching lines since first seen");
  await expect(row.getByTestId("sample-lines")).toContainText("Task timed out after 30.00 seconds token=[hidden]");
  await expect(row.getByRole("link", { name: /Open logs/ })).toHaveAttribute("href", /logsV2:log-groups/);
  await shot(page, "logs-1280");
});

test("Create fix PR starts a run in the chosen repo and the row follows it", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/logs/");
  const row = page.getByTestId("finding-rec_new");
  await row.getByRole("button", { name: /Create fix PR/ }).click();
  const dialog = page.getByRole("dialog", { name: "Create a fix PR" });
  await expect(dialog).toContainText("/aws/lambda/shop-checkout");
  await dialog.getByRole("button", { name: /Repository/ }).click();
  await dialog.getByRole("option", { name: WEB, exact: true }).click();
  // Nothing was worked out, so remembering is the person's call.
  const remember = dialog.getByRole("checkbox", { name: /Always use this repo/ });
  await expect(remember).not.toBeChecked();
  await remember.check();
  await dialog.getByRole("button", { name: "Start fix run" }).click();
  await expect(dialog).toBeHidden();

  const fix = db.calls.find((c) => c.method === "POST" && c.path === "/api/log-findings/rec_new/fix");
  expect(fix?.body).toEqual({ repo: WEB, remember: true });
  await expect(row).toContainText("Fixing");
  await expect(row).toContainText("Started by a person, waiting for the run to begin.");
  await expect(row.getByRole("button", { name: /Create fix PR/ })).toHaveCount(0);
});

test("a member who isn't an admin can't remember a repo mapping", async ({ page }) => {
  const db = await mockApi(page, { role: "member" });
  await page.goto("/logs/");
  await page.getByTestId("finding-rec_new").getByRole("button", { name: /Create fix PR/ }).click();
  const dialog = page.getByRole("dialog", { name: "Create a fix PR" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: /Repository/ }).click();
  await dialog.getByRole("option", { name: API, exact: true }).click();
  await dialog.getByRole("button", { name: "Start fix run" }).click();
  await expect(dialog).toBeHidden();
  expect(db.calls.find((c) => c.path === "/api/log-findings/rec_new/fix")?.body).toEqual({ repo: API, remember: false });
});

test("the automatic fix PR setting saves exactly what was chosen", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/logs/");
  await expect(page.getByTestId("autofix-card")).toHaveAttribute("data-state", "off");
  await page.getByTestId("autofix-settings").click();
  const panel = page.getByTestId("autofix-panel");
  await expect(panel).toBeVisible();

  await panel.getByTestId("autofix-enabled").check();
  await pickOption(panel.getByRole("combobox", { name: "Open fix PRs automatically for" }), "warning");
  await panel.getByLabel("Most fix PRs a day").fill("2");
  await expect(panel.getByTestId("autofix-state")).toContainText(
    "On: warning and critical findings get a fix PR automatically, up to 2 a day, posted to Microsoft Teams and Slack. Not saved yet.",
  );
  await panel.getByRole("checkbox", { name: "Quiet hours" }).check();
  await pickOption(panel.getByRole("combobox", { name: "Quiet hours start" }), "23");
  await pickOption(panel.getByRole("combobox", { name: "Quiet hours end" }), "7");

  const checkout = panel.getByTestId("group-/aws/lambda/shop-checkout");
  await checkout.getByRole("button", { name: /Repo for \/aws\/lambda\/shop-checkout/ }).click();
  await page.getByTestId("combo-popover").getByRole("option", { name: WEB, exact: true }).click();
  await pickOption(panel.getByRole("combobox", { name: "Automatic fixes for /ecs/web" }), "off");
  await pickOption(panel.getByRole("combobox", { name: "Minimum severity for /aws/lambda/shop-checkout" }), "critical");
  await shot(page, "logs-autofix-1280");

  await panel.getByTestId("autofix-save").click();
  await expect(page.getByTestId("autofix-card")).toHaveAttribute("data-state", "on");
  await expect(page.getByTestId("autofix-card")).toContainText("On: warning and critical findings get a fix PR automatically");
  const put = db.calls.find((c) => c.method === "PUT" && c.path === "/api/log-findings/autofix");
  expect(put?.body).toEqual({
    enabled: true,
    min_severity: "warning",
    daily_cap: 2,
    scope: "all",
    quiet_hours: { start_hour: 23, end_hour: 7 },
    overrides: [
      { log_group: "/aws/lambda/shop-checkout", repo: WEB, auto: null, min_severity: "critical" },
      { log_group: "/ecs/web", repo: "", auto: false, min_severity: null },
    ],
  });
});

test("members see the setting but can't change it", async ({ page }) => {
  await mockApi(page, { role: "member" });
  await page.goto("/logs/?auto=1");
  const card = page.getByTestId("autofix-card");
  await expect(card).toContainText("Only an admin or the owner can turn them on.");
  await expect(card.getByTestId("autofix-turn-on")).toHaveCount(0);
  const panel = page.getByTestId("autofix-panel");
  await expect(panel).toContainText("Only an admin or the owner can change these settings.");
  await expect(panel.getByTestId("autofix-enabled")).toBeDisabled();
  await expect(panel.getByTestId("autofix-save")).toHaveCount(0);
});

test("without an AWS connection the page points to Settings", async ({ page }) => {
  await mockApi(page, { connected: false });
  await page.goto("/logs/");
  await expect(page.getByText("Connect AWS to see log findings")).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect AWS in Settings" })).toHaveAttribute("href", /^\/settings\/integrations\/aws\/?$/);
});

test("the old findings links land on the Logs page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/aws/");
  await expect(page).toHaveURL(/\/logs\/?$/);
  await expect(page.getByRole("heading", { level: 1, name: "Logs" })).toBeVisible();
});

test("phone width: no sideways scroll, actions reachable", async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/logs/?finding=rec_new");
  const row = page.getByTestId("finding-rec_new");
  await expect(row.getByTestId("sample-lines")).toBeVisible();
  await expect(row.getByRole("button", { name: /Create fix PR/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) {
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && (el.parentElement?.getBoundingClientRect().right ?? 0) <= document.documentElement.clientWidth + 1)
        .slice(0, 8)
        .map((el) => `${el.tagName}.${(el as HTMLElement).className}`.slice(0, 160)),
    );
    console.log("too wide:", wide);
  }
  expect(overflow).toBeLessThanOrEqual(0);
  await shot(page, "logs-390");
  // On a phone the automatic fix PR card is in view above the list.
  await expect(page.getByTestId("autofix-card")).toBeInViewport();
  await page.getByTestId("autofix-settings").click();
  await expect(page.getByTestId("autofix-panel")).toBeVisible();
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow2).toBeLessThanOrEqual(0);
  await shot(page, "logs-autofix-390");
});

// ── Automatic fix PRs: the card, the panel and the row hints ────────

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of [1280, 390]) {
  test.describe(`automatic fix PRs (${width})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
    });

    test("off: the card says what turning it on does and where PRs post; Turn on saves only enabled", async ({ page }) => {
      const db = await mockApi(page);
      await page.goto("/logs/");
      const card = page.getByTestId("autofix-card");
      await expect(card).toHaveAttribute("data-state", "off");
      await expect(card).toContainText("Automatic fix PRs are off.");
      await expect(card).toContainText(
        "Turn them on and CoderHelm opens a fix pull request for every critical finding, up to 3 a day, and posts it to Microsoft Teams and Slack, where production alerts post.",
      );
      await expect(card.getByRole("button", { name: "Turn on" })).toBeVisible();
      await expect(card.getByRole("button", { name: "Change what counts" })).toBeVisible();
      // The card sits above the list, under the header.
      const cardBox = await card.boundingBox();
      const listBox = await page.getByTestId("finding-rec_new").boundingBox();
      expect(cardBox!.y).toBeLessThan(listBox!.y);
      // No switch-looking button in the header any more.
      await expect(page.getByTestId("autofix-toggle")).toHaveCount(0);
      // A qualifying critical row says how to get one; a warning row doesn't.
      await expect(page.getByTestId("finding-rec_new").getByTestId("autofix-hint")).toHaveText("Turn on automatic fixes");
      await expect(page.getByTestId("finding-rec_fixing").getByTestId("autofix-hint")).toHaveCount(0);
      await noSideways(page);
      await shot(page, `logfix-off-${width}`);

      await card.getByRole("button", { name: "Turn on" }).click();
      await expect(card).toHaveAttribute("data-state", "on");
      const put = db.calls.find((c) => c.method === "PUT" && c.path === "/api/log-findings/autofix");
      expect(put?.body).toEqual({ ...DEFAULT_AUTOFIX, enabled: true, enabled_at: undefined });
    });

    test("on: one line with what qualifies, today's count, where it posts and Settings", async ({ page }) => {
      await mockApi(page, { autofix: { ...DEFAULT_AUTOFIX, enabled: true, enabled_at: ago(40 * HOUR) }, runsToday: 1 });
      await page.goto("/logs/");
      const card = page.getByTestId("autofix-card");
      await expect(card).toHaveAttribute("data-state", "on");
      for (const part of ["On: critical findings get a fix PR automatically", "1 of 3 today", "posted to Microsoft Teams and Slack"]) {
        await expect(card).toContainText(part);
      }
      await expect(card.getByRole("button", { name: "Settings" })).toBeVisible();
      // The PR the sweep opened keeps Auto and its link; a new critical one would get one.
      const fixing = page.getByTestId("finding-rec_fixing");
      await expect(fixing).toContainText("Auto");
      await expect(fixing.getByRole("link", { name: /PR #87/ })).toBeVisible();
      await expect(page.getByTestId("finding-rec_new").getByTestId("autofix-hint")).toHaveText("Would get a fix PR automatically");
      // The skipped one was decided: no promise.
      await expect(page.getByTestId("finding-rec_skipped").getByTestId("autofix-hint")).toHaveCount(0);
      await noSideways(page);
      await shot(page, `logfix-on-${width}`);

      await card.getByRole("button", { name: "Settings" }).click();
      const panel = page.getByTestId("autofix-panel");
      await expect(panel.getByTestId("autofix-state")).toHaveText(
        "On: critical findings get a fix PR automatically, up to 3 a day, posted to Microsoft Teams and Slack.",
      );
      const posts = panel.getByTestId("autofix-posts-to");
      await expect(posts).toHaveText("Posts to: Microsoft Teams and Slack (same as production alerts) Change");
      await expect(posts.getByRole("link", { name: "Change where fix PRs post" })).toHaveAttribute("href", /\/alerts\/routes\/?#alert-settings/);
      await expect(panel.getByRole("combobox", { name: "Open fix PRs automatically for" })).toContainText("Critical findings");
      await expect(panel.getByLabel("Most fix PRs a day")).toHaveValue("3");
      await noSideways(page);
      await shot(page, `logfix-panel-${width}`);
    });

    test("no alerts channel: it says it isn't posting anywhere, with the link to set one up", async ({ page }) => {
      await mockApi(page, { postsTo: NO_CHANNEL });
      await page.goto("/logs/");
      const card = page.getByTestId("autofix-card");
      await expect(card).toContainText("up to 3 a day. Nothing merges");
      const none = card.getByTestId("autofix-posts-to");
      await expect(none).toHaveText("Not posting anywhere: set up an alerts channel");
      await expect(none.getByRole("link", { name: "set up an alerts channel" })).toHaveAttribute("href", /\/alerts\/routes\/?#alert-settings/);
      await noSideways(page);
      await shot(page, `logfix-nochannel-${width}`);
      await card.getByRole("button", { name: "Change what counts" }).click();
      await expect(page.getByTestId("autofix-panel").getByTestId("autofix-state")).toHaveText(
        "Off: no fix PRs open automatically. Fix PRs start only when someone presses Create fix PR.",
      );
    });
  });
}

test("on with no channel: the line says not posted anywhere", async ({ page }) => {
  await mockApi(page, { autofix: { ...DEFAULT_AUTOFIX, enabled: true }, postsTo: NO_CHANNEL, runsToday: 3 });
  await page.goto("/logs/");
  const card = page.getByTestId("autofix-card");
  await expect(card).toContainText("3 of 3 today");
  await expect(card).toContainText("not posted anywhere (set up an alerts channel)");
});

test("a saved own channel or off is what the panel shows", async ({ page }) => {
  await mockApi(page, { postsTo: { mode: "custom", saved: true, channels: ["Slack"], team_alerts: true } });
  await page.goto("/logs/?auto=1");
  await expect(page.getByTestId("autofix-panel").getByTestId("autofix-posts-to")).toHaveText("Posts to: Slack (this page's own channel) Change");
});

// ── The repo, worked out ────────────────────────────────────────────

const SURE: Resolution = {
  repo: API,
  confidence: "high",
  source: "resolved",
  reason: "The ECS task's image source points to this repo.",
  decided_by: [{ kind: "image_source", detail: "ECS service orders-worker has the container label org.opencontainers.image.source=https://github.com/your-team/api" }],
  candidates: [{ repo: API, reason: "The ECS task's image source points to this repo." }],
  permissions: [],
  resolved_at: new Date().toISOString(),
  cached: false,
  saved: null,
};
// The lines came from the web site, though the API repo was saved for the log group.
const UNSURE: Resolution = {
  repo: WEB,
  confidence: "low",
  source: "resolved",
  reason: "The lines are a web framework's prerender cache, which the site has and the API worker doesn't. The saved repo is your-team/api.",
  decided_by: [{ kind: "log_lines", detail: "2 of the 2 sample lines came from log group /ecs/prod-site" }],
  candidates: [
    { repo: WEB, reason: "The lines are a web framework's prerender cache" },
    { repo: API, reason: "Saved for this log group" },
  ],
  permissions: ["ecs:DescribeTaskDefinition"],
  resolved_at: new Date().toISOString(),
  cached: false,
  saved: API,
};

async function openFix(page: Page) {
  await page.goto("/logs/");
  await page.getByTestId("finding-rec_new").getByRole("button", { name: /Create fix PR/ }).click();
  return page.getByRole("dialog", { name: "Create a fix PR" });
}

for (const width of [1440, 390]) {
  test.describe(`the fix dialog works out the repo (${width})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
    });

    test("sure: the repo is chosen, with the reason and a Change link", async ({ page }) => {
      const db = await mockApi(page, { resolutions: { rec_new: SURE } });
      const dialog = await openFix(page);
      const chosen = dialog.getByTestId("resolved-repo");
      await expect(chosen).toHaveAttribute("data-state", "sure");
      await expect(chosen.getByTestId("resolved-repo-name")).toHaveText(API);
      await expect(chosen.getByTestId("resolved-repo-reason")).toHaveText("The ECS task's image source points to this repo.");
      await expect(chosen).not.toContainText("Check this");
      await expect(dialog.getByRole("checkbox", { name: /Always use this repo/ })).toBeChecked();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await shot(page, `log-repo-sure-${width}`);

      // Change opens the picker; CoderHelm's choice is one press away.
      await chosen.getByTestId("resolved-repo-change").click();
      await expect(dialog.getByTestId("resolved-repo")).toHaveAttribute("data-state", "changing");
      await dialog.getByRole("button", { name: "Use CoderHelm's choice (api)" }).click();
      await dialog.getByRole("button", { name: "Start fix run" }).click();
      await expect(dialog).toBeHidden();
      expect(db.calls.find((c) => c.path === "/api/log-findings/rec_new/fix")?.body).toEqual({ repo: API, remember: true });
    });

    test("unsure: the best guess is preselected, says Check this and lists the others", async ({ page }) => {
      const db = await mockApi(page, { resolutions: { rec_new: UNSURE } });
      const dialog = await openFix(page);
      const chosen = dialog.getByTestId("resolved-repo");
      await expect(chosen).toHaveAttribute("data-state", "check");
      // Never the saved repo the evidence contradicts.
      await expect(chosen.getByTestId("resolved-repo-name")).toHaveText(WEB);
      await expect(chosen).toContainText("Check this");
      await expect(chosen.getByTestId("resolved-repo-reason")).toContainText("prerender cache");
      await expect(chosen.getByTestId("resolved-repo-candidates")).toContainText("Saved for this log group");
      await expect(chosen.getByTestId("resolved-repo-permissions")).toContainText("ecs:DescribeTaskDefinition");
      // Not sure: remembering stays off until a person says so.
      await expect(dialog.getByRole("checkbox", { name: /Always use this repo/ })).not.toBeChecked();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await shot(page, `log-repo-unsure-${width}`);

      // Picking the other candidate is one press, and it is what starts.
      await chosen.getByTestId("resolved-repo-candidates").getByRole("button", { name: /api/ }).click();
      await expect(chosen.getByTestId("resolved-repo-name")).toHaveText(API);
      // The saved repo is picked again: nothing new to remember.
      await expect(dialog.getByRole("checkbox", { name: /Always use this repo/ })).toHaveCount(0);
      await dialog.getByRole("button", { name: "Start fix run" }).click();
      await expect(dialog).toBeHidden();
      expect(db.calls.find((c) => c.path === "/api/log-findings/rec_new/fix")?.body).toEqual({ repo: API, remember: false });
    });

    test("none: the picker, with why", async ({ page }) => {
      await mockApi(page, { resolutions: { rec_new: { ...NO_REPO, permissions: ["ecs:ListClusters", "lambda:ListTags"] } } });
      const dialog = await openFix(page);
      const picker = dialog.getByTestId("resolved-repo");
      await expect(picker).toHaveAttribute("data-state", "none");
      await expect(picker).toContainText("Nothing ties this to one of the team's repos yet. Choose the repo this code lives in.");
      await expect(picker.getByTestId("resolved-repo-permissions")).toContainText("ecs:ListClusters");
      await expect(dialog.getByRole("button", { name: "Start fix run" })).toBeDisabled();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await shot(page, `log-repo-none-${width}`);
    });
  });
}

test("Run on: a log fix runs on the picked machine, and a refused choice says why", async ({ page }) => {
  const db = await mockApi(page);
  await mockRunOn(page);
  const dialog = await openFix(page);
  await dialog.getByRole("button", { name: /Repository/ }).click();
  await dialog.getByRole("option", { name: WEB, exact: true }).click();
  await expect(dialog.getByTestId("log-fix-start")).toHaveText("Start fix run on CoderHelm cloud");
  await pickSam(page, dialog, "log-fix-start", "logs-run-on");
  // The server refuses the choice: its words show in the dialog.
  await page.route(
    (u) => u.pathname === "/api/log-findings/rec_new/fix",
    (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "Only an admin, or the machine's owner, can send work to a machine." }) }),
    { times: 1 },
  );
  await dialog.getByTestId("log-fix-start").click();
  await expect(dialog).toContainText("Only an admin, or the machine's owner, can send work to a machine.");
  await dialog.getByTestId("log-fix-start").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Fix run started in ${WEB}, on Sam's Mac Studio`)).toBeVisible();
  const fix = db.calls.filter((c) => c.method === "POST" && c.path === "/api/log-findings/rec_new/fix");
  expect(fix.at(-1)?.body).toEqual({ repo: WEB, remember: false, where: "machine:sam-studio" });
});
