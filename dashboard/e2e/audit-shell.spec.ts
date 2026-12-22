import { quietForYou } from "./foryou-data";
import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The app shell (menu, sign in, banners, page titles, 404), the runs list,
// and a sweep that opens every page outside settings with the server failing.
// Every API call is answered here. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const RUNS = [
  { run_id: "01RUN00000000000000000003", status: "needs_input", ticket_id: "WEB-12", title: "Show stock on the product page", repo: "your-team/web", created_at: iso(5), duration_s: 754 },
  { run_id: "01RUN00000000000000000004", status: "needs_outside_change", ticket_id: "OPS-3", title: "Blue jacket missing from the store", repo: "your-team/catalog-sync", created_at: iso(30), duration_s: 95 },
  { run_id: "01RUN00000000000000000002", status: "failed", ticket_id: "WEB-12", title: "Show stock on the product page", repo: "your-team/web", created_at: iso(60), duration_s: 42 },
  { run_id: "01RUN00000000000000000001", status: "merged", ticket_id: "API-7", title: "Retry the sync job once when the upstream times out and log the second failure", repo: "your-team/a-backend-service-with-a-long-name", created_at: iso(600), duration_s: 4000 },
  { run_id: "01RUN00000000000000000000", status: "awaiting_ci", ticket_id: "", title: "", repo: "your-team/web", created_at: iso(3000) },
];

interface Backend {
  calls: string[];
  role: string;
  email: string;
  me: number;
  status?: string;
  runs: number;
  runsOnce: boolean;
  empty: boolean;
  more: number;
  /** Answer every page API (not the shell) with this status; 0 = normal. */
  allFail: number;
  usage: { total_tokens: number; max_tokens: number; limits?: { kind: string; max: number; used: number }[] };
  banners: unknown[];
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = {
    calls: [], role: "admin", email: "admin@example.com", me: 200, runs: 200, runsOnce: false, empty: false, more: 0, allFail: 0,
    usage: { total_tokens: 0, max_tokens: 0 }, banners: [], ...init,
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    // The menu's For you count (read with the shell on every page).
    if (p === "/api/foryou") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(quietForYou()) });
    db.calls.push(`${req.method()} ${p}${url.search}`);
    if (p === "/api/me") {
      if (db.me !== 200) return route.fulfill({ status: db.me, body: "" });
      return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: db.email, avatar_url: "", role: db.role, status: db.status });
    }
    if (p === "/auth/methods") return json(route, { password: true, google: true, github: true });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, ...db.usage });
    if (p === "/api/banners") return json(route, { banners: db.banners });
    // Security is off: no count beside it in the sidebar.
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/repos") return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "github" }, { name: "your-team/api", enabled: true, ticket_source: "github" }] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }, { team_id: "t_2", org: "other-team", status: "active", current: false }] });
    // The gateway answers errors with a bare status and no body.
    if (db.allFail) return route.fulfill({ status: db.allFail, body: "" });
    if (p === "/api/runs") {
      if (db.runs !== 200) {
        const status = db.runs;
        if (db.runsOnce) db.runs = 200;
        return route.fulfill({ status, body: "" });
      }
      if (db.empty) return json(route, { runs: [], next: null });
      const q = url.searchParams.get("q")?.toLowerCase();
      const status = url.searchParams.get("status");
      if (q || status) {
        // A stand-in for the server's search: "older" matches nothing in the
        // first read and one run in the next.
        if (q === "older") {
          if (!url.searchParams.get("cursor")) return json(route, { runs: [], next: "01RUN00000000000000000000" });
          return json(route, { runs: [{ ...RUNS[2], run_id: "01RUN0000000000000000000Y", ticket_id: "OLD-2", title: "An older match" }], next: null });
        }
        const hit = RUNS.filter(
          (r) => (!status || status.split(",").includes(r.status)) && (!q || `${r.ticket_id} ${r.title} ${r.repo}`.toLowerCase().includes(q)),
        );
        return json(route, { runs: hit, next: null });
      }
      if (url.searchParams.get("cursor")) {
        if (db.more === 2) return route.fulfill({ status: 500, body: "" });
        return json(route, { runs: [{ ...RUNS[2], run_id: "01RUN0000000000000000000Z", ticket_id: "OLD-1", title: "An older run" }], next: null });
      }
      return json(route, { runs: RUNS, next: db.more ? "01RUN00000000000000000000" : null });
    }
    if (p === "/api/runs/start/options") return json(route, { repos: [{ repo: "your-team/web", about: "" }, { repo: "your-team/api", about: "" }], stopped: null });
    if (p === "/api/integrations/jira/events") return json(route, { events: [] });
    // Stale pull requests are off: the Reviewer page shows no stale line.
    if (p === "/api/reviewer/stale/config") {
      const off = { enabled: false, stale_days: 21, close_days: 7, label: "stale", warn_message: "", close_message: "", exempt_labels: [], exempt_drafts: true, exempt_authors: [], scope: "all", delete_branch: false, max_closes_per_run: 10, dry_run: true };
      return json(route, { team: off, team_saved: false, repo: null, effective: off, defaults: off });
    }
    if (p === "/api/reviewer/stale") return json(route, { plan: null, plans: [], log: [], kept_open: [] });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

/** Fails the test on any console error or uncaught page error. */
function watchConsole(page: Page, { allowFailedLoads = false } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (t.includes("net::ERR_ABORTED") || t.includes("net::ERR_FAILED")) return;
    // A mocked 4xx/5xx makes the browser log this line; the page itself is fine.
    if (allowFailedLoads && t.startsWith("Failed to load resource")) return;
    errors.push(t);
  });
  return errors;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("runs list: plain status words, readable times, grouped attempts with a named toggle", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  // The page's main action sits beside its title.
  await expect(page.getByTestId("page-actions").getByRole("link", { name: "Write a plan" })).toHaveAttribute("href", /\/plans\/new/);
  const table = page.getByRole("list", { name: "Runs" });
  await expect(table.getByText("Needs your answer").filter({ visible: true })).toBeVisible();
  await expect(table.getByText("Merged").filter({ visible: true })).toBeVisible();
  await expect(table.getByText("Waiting for checks").filter({ visible: true })).toBeVisible();
  await expect(table.getByText("needs_input")).toHaveCount(0);
  // A run whose fix is a setting in another system says so in words.
  await expect(table.getByText("Needs a change outside the code").filter({ visible: true })).toBeVisible();
  await expect(table.getByText("needs_outside_change")).toHaveCount(0);
  // 754 s reads as minutes, not raw seconds.
  await expect(table.getByText("took 12m 34s")).toBeVisible();
  await expect(table.getByText("took 1h 6m")).toBeVisible();
  // A run with no title still has a link to open it.
  await expect(table.getByRole("link", { name: "Untitled run" })).toHaveAttribute("href", /\/runs\/detail\/?\?id=01RUN00000000000000000000/);

  const toggle = page.getByRole("button", { name: /^Show 1 earlier try of / });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(page.getByRole("button", { name: /^Hide 1 earlier try of / })).toHaveAttribute("aria-expanded", "true");
  await expect(table.getByText("Failed").filter({ visible: true })).toBeVisible();
  await expect(page).toHaveTitle("Runs · CoderHelm");
  await shot(page, "shell-runs");
  expect(errors).toEqual([]);
});

test("runs list: a failed load says so and Try again reloads", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  const db = await mockApi(page, { runs: 500 });
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Runs could not be loaded" })).toBeVisible();
  await expect(page.getByText("Nothing here yet")).toHaveCount(0);
  await shot(page, "shell-runs-error");
  db.runs = 200;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("list", { name: "Runs" }).getByText("Needs your answer").filter({ visible: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("runs list: empty state says how to start a run", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { empty: true });
  await page.goto("/");
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  // The box to start from, and the three other ways work arrives.
  await expect(page.getByRole("form", { name: "Start a task" })).toBeVisible();
  await expect(page.getByTestId("ways-in").getByRole("listitem")).toHaveCount(3);
  await shot(page, "shell-runs-empty");
  expect(errors).toEqual([]);
});

test("runs list: a failed Load more is reported and can be tried again", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  const db = await mockApi(page, { more: 2 });
  await page.goto("/");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The next page did not load." })).toBeVisible();
  db.more = 1;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "An older run" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Load more|Try again/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("runs list: search and status filter ask the server, stay in the address, and say when nothing matches", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/");
  const table = page.getByRole("list", { name: "Runs" });
  await expect(table.getByText("Needs your answer").filter({ visible: true })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search runs" });
  await search.fill("api-7");
  await expect(page).toHaveURL(/\?q=api-7$/);
  await expect(table.getByRole("link", { name: /Retry the sync job/ })).toBeVisible();
  await expect(table.getByText("Needs your answer")).toHaveCount(0);
  // Typing waits for a pause: one search request, not one per key.
  expect(db.calls.filter((c) => c.startsWith("GET /api/runs?q=")).length).toBe(1);

  await page.getByRole("group", { name: "Show runs" }).getByRole("button", { name: "Failed" }).click();
  await expect(page).toHaveURL(/\?q=api-7&status=failed$/);
  expect(db.calls.some((c) => c.includes("status=failed%2Ccancelled"))).toBe(true);
  await expect(page.getByText("No runs match")).toBeVisible();
  await expect(page.getByText("Nothing here yet")).toHaveCount(0);
  await shot(page, "shell-runs-no-match");

  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(search).toHaveValue("");
  await page.getByTestId("list-toolbar").getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(table.getByText("Needs your answer").filter({ visible: true })).toBeVisible();

  // A reload keeps the search; older runs are searched with Load more.
  await page.goto("/?q=older");
  await expect(search).toHaveValue("older");
  await expect(page.getByText("None of the most recent runs match. Load more to search older runs.")).toBeVisible();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("link", { name: "An older match" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("menu: current page is marked, icon buttons have names, tab titles follow the page", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  await mockApi(page, { allFail: 500 });
  await page.goto("/plans/templates");
  const nav = page.getByRole("navigation", { name: "Main" });
  // Templates is a page of Plans: the menu marks Plans, the tabs mark Templates.
  await expect(nav.getByRole("link", { name: "Plans", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Plans pages" }).getByRole("link", { name: "Templates" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: /^Account:/ })).toBeVisible();
  await expect(page).toHaveTitle("Templates · CoderHelm");
  await page.goto("/runs/detail?id=01RUN00000000000000000003");
  await expect(page).toHaveTitle("Run · CoderHelm");

  const switcher = page.getByRole("button", { name: /Team: your-team\. Switch team/ });
  await expect(switcher).toHaveAttribute("aria-expanded", "false");
  await switcher.click();
  await expect(page.getByRole("button", { name: "other-team" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "other-team" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("banners are announced and the dismiss button has a name", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, {
    banners: [{ id: "b1", message: "Scheduled maintenance tonight.", type: "warning", dismissible: true }],
    usage: { total_tokens: 2_000_000, max_tokens: 0, limits: [{ kind: "new_tokens", max: 1_000_000, used: 2_000_000 }] },
  });
  await page.goto("/");
  // One banner at a time, the most urgent first: the reached limit, with "1 more notice" waiting.
  const limit = page.getByRole("alert").filter({ hasText: "This month's limit on new tokens is used up" });
  // An admin can set the token limit, so is told to raise it.
  await expect(limit.getByRole("link", { name: "Raise the limit" })).toHaveAttribute("href", /\/settings\/budget/);
  await expect(limit.getByRole("button", { name: "1 more notice" })).toHaveAttribute("aria-expanded", "false");
  await shot(page, "shell-banners");
  // Without the limit, the site banner shows, announced, and can be dismissed.
  await page.route((url) => url.pathname === "/api/usage", (r) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 }) }),
  );
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "Scheduled maintenance tonight." })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss this message" }).click();
  await expect(page.getByText("Scheduled maintenance tonight.")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("token limit banner: only someone who can set the limit is told to raise it; others are told who can", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, {
    role: "member",
    usage: {
      total_tokens: 60_000_000,
      max_tokens: 0,
      // Only cache read is over its own limit; the banner names it.
      limits: [
        { kind: "new_tokens", max: 20_000_000, used: 1_000_000 },
        { kind: "cache_read", max: 50_000_000, used: 51_000_000 },
      ],
    },
  });
  await page.goto("/");
  const limit = page.getByRole("alert").filter({ hasText: "This month's limit on cached reads is used up" });
  await expect(limit).toContainText("51M of 50M used.");
  await expect(limit.getByText(/Ask an admin to raise it\./)).toBeVisible();
  await expect(limit.getByRole("link", { name: "See usage" })).toBeVisible();
  db.role = "owner";
  await page.reload();
  await expect(limit.getByRole("link", { name: "Raise the limit" })).toHaveAttribute("href", /\/settings\/budget/);
  expect(errors).toEqual([]);
});

test("token limit banner: an older gateway's single limit still shows, and no banner under every limit", async ({ page }) => {
  const db = await mockApi(page, { usage: { total_tokens: 2_000_000, max_tokens: 1_000_000 } });
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "is used up, so new runs are paused" })).toBeVisible();
  db.usage = { total_tokens: 2_000_000, max_tokens: 0, limits: [{ kind: "cache_write", max: 9_000_000, used: 2_000_000 }] };
  await page.reload();
  await expect(page.getByTestId("sidebar-token-meter")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "is used up, so new runs are paused" })).toHaveCount(0);
});

test("sign in screen: every field has a name", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  await mockApi(page, { me: 401 });
  await page.goto("/");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with GitHub" })).toHaveAttribute("href", /\/auth\/github$/);
  await shot(page, "shell-sign-in");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  // Open beta: no waitlist, a plain label instead.
  await expect(page.getByText("Open beta")).toBeVisible();
  await expect(page.getByRole("button", { name: "Join waitlist" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("open beta: a first sign-in over the hourly limit reads why, and the sign-up form says it starts a new team", async ({ page }) => {
  await mockApi(page, { me: 401 });
  await page.goto("/?error=signup_limit");
  await expect(page.getByText("Too many sign-ups from here just now. Try again in an hour.")).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: /Sign up|Create an account|Create account/ }).first().click();
  await expect(page.getByText("Your account starts its own team.", { exact: false })).toBeVisible();
  await expect(page.getByText("Closed beta")).toHaveCount(0);
});

test("removed GitHub app: the sign in link goes to a route that exists", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { status: "deactivated" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "The GitHub app was removed" })).toBeVisible();
  // GET /auth/login does not exist (405); GitHub sign in does.
  await expect(page.getByRole("link", { name: "Then sign in with GitHub again" })).toHaveAttribute("href", /\/auth\/github$/);
  await shot(page, "shell-deactivated");
  expect(errors).toEqual([]);
});

test("a role guarded page tells a viewer why it is closed and links back to runs", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  await mockApi(page, { role: "viewer" });
  await page.goto("/reviewer");
  await expect(page.getByText("This page needs a different role")).toBeVisible();
  await page.getByRole("link", { name: "Back to Runs" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  // The page's main action sits beside its title.
  await expect(page.getByTestId("page-actions").getByRole("link", { name: "Write a plan" })).toHaveAttribute("href", /\/plans\/new/);
  expect(errors).toEqual([]);
});

test("a link to a page that does not exist shows a 404 with a way back", async ({ page }) => {
  const errors = watchConsole(page, { allowFailedLoads: true });
  await mockApi(page);
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const next = page.getByRole("navigation", { name: "Where to next" });
  await expect(next.getByRole("link", { name: "Runs" })).toBeVisible();
  await shot(page, "shell-404");
  await next.getByRole("link", { name: "Runs" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  // The page's main action sits beside its title.
  await expect(page.getByTestId("page-actions").getByRole("link", { name: "Write a plan" })).toHaveAttribute("href", /\/plans\/new/);
  expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
});

// Every page outside settings, opened while the server fails every call. Each
// must show its heading (or, for a detail page with nothing to name, an error
// box), no crash, and no sideways scroll on a phone.
const PAGES: { path: string; heading: RegExp }[] = [
  { path: "/", heading: /Runs/ },
  { path: "/runs/detail?id=01RUN00000000000000000003", heading: /run/i },
  { path: "/plans", heading: /Plans/ },
  { path: "/plans/detail?id=01PLAN0000000000000000000", heading: /plan/i },
  { path: "/plans/new", heading: /What do you want to change/ },
  { path: "/plans/templates", heading: /templates/i },
  { path: "/reviewer", heading: /Reviewer/ },
  { path: "/reviewer/config", heading: /Reviewer settings/ },
  { path: "/reviewer/detail?sk=REVIEW%23x", heading: /review/i },
  { path: "/releases", heading: /Releases/ },
  { path: "/tests", heading: /Tests/ },
  { path: "/tests/run?key=r_1", heading: /./ },
  { path: "/tests/test?id=t_1", heading: /./ },
  { path: "/graph", heading: /Code graph/i },
  { path: "/analytics", heading: /Analytics/ },
  { path: "/learning", heading: /Learning/ },
  { path: "/infrastructure", heading: /Infrastructure/ },
  { path: "/alerts", heading: /Alerts/ },
  { path: "/alerts/detail?id=01ALERT000000000000000000", heading: /alert/i },
  { path: "/health", heading: /health/i },
  { path: "/memory", heading: /Memory/ },
  { path: "/admin", heading: /admin/i },
];

for (const { path: route, heading } of PAGES) {
  test(`sweep: ${route} handles a failing server without crashing`, async ({ page }) => {
    const errors = watchConsole(page, { allowFailedLoads: true });
    await mockApi(page, { allFail: 500, email: "admin@coderhelm.com", role: "owner" });
    await page.goto(route);
    const named = page.getByRole("heading", { level: 1 }).filter({ hasText: heading }).first();
    const failed = page.getByRole("main").getByRole("alert").first();
    await expect(named.or(failed).first()).toBeVisible();
    // Give late requests time to fail and render.
    await page.waitForTimeout(800);
    await expect(page.getByText("Application error")).toHaveCount(0);
    // Errors are said in words, never as a bare status line.
    await expect(page.getByText(/API \d{3}:/)).toHaveCount(0);
    const name = `sweep${route.split("?")[0].replace(/\//g, "-") || "-home"}`.replace(/-$/, "-home");
    await shot(page, name);
    expect(errors).toEqual([]);
  });
}
