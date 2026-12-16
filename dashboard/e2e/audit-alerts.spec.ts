import { quietForYou } from "./foryou-data";
import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Alerts, plus the memory and tests fixes from the same audit. Every API call
// is answered here. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const REPO = "your-team/web";
const ALERT_ID = "01J9ZZ00000000000000000001";
const OTHER_ID = "01J9ZZ00000000000000000002";
const NEXT_ID = "01J9ZZ00000000000000000003";
const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const ALERTS = [
  { id: ALERT_ID, received_at: iso(30), topic_arn: "arn:aws:sns:us-east-1:000000000000:prod-alerts", repo: REPO, kind: "cloudwatch_alarm", title: "ALARM: web-5xx-rate", outcome: "run_started", ticket_id: "ALERT-web-5xx" },
  { id: OTHER_ID, received_at: iso(90), topic_arn: "arn:aws:sns:us-east-1:000000000000:prod-alerts", repo: REPO, kind: "eventbridge", title: "", outcome: "some_new_outcome", ticket_id: "ALERT-other" },
];

interface Backend {
  calls: string[];
  /** Status to answer GET /api/alerts with; flips back to 200 after one use when `once`. */
  listStatus: number;
  listOnce: boolean;
  empty: boolean;
  more: boolean;
  eventStatus: number;
  eventOnce: boolean;
  reposStatus: number;
  reposOnce: boolean;
  /** The alert's text is plain words, not JSON. */
  plainBody: boolean;
}

// A CloudWatch alarm as SNS delivers it. Invented values.
const ALARM_BODY = JSON.stringify({
  AlarmName: "web-5xx-rate",
  NewStateValue: "ALARM",
  NewStateReason: "Threshold crossed: 1 datapoint [73.0] was greater than the threshold (50.0).",
  StateChangeTime: iso(31),
  Region: "US East (N. Virginia)",
  Trigger: { MetricName: "HTTPCode_Target_5XX_Count", Namespace: "AWS/ApplicationELB", Threshold: 50 },
});

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = {
    calls: [], listStatus: 200, listOnce: false, empty: false, more: false,
    eventStatus: 200, eventOnce: false, reposStatus: 200, reposOnce: false, plainBody: false, ...init,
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
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "admin@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    // Security is off: no count beside it in the sidebar.
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });

    if (p === "/api/alerts") {
      if (db.listStatus !== 200) {
        const status = db.listStatus;
        if (db.listOnce) db.listStatus = 200;
        // The gateway answers errors with a bare status and no body.
        return route.fulfill({ status, body: "" });
      }
      if (db.empty) return json(route, { alerts: [], next: null });
      if (url.searchParams.get("after")) {
        return json(route, { alerts: [{ ...ALERTS[0], id: NEXT_ID, title: "ALARM: older-alarm", outcome: "duplicate" }], next: null });
      }
      return json(route, { alerts: ALERTS, next: db.more ? OTHER_ID : null });
    }
    if (p === "/api/alerts/event") {
      if (db.eventStatus !== 200) {
        const status = db.eventStatus;
        if (db.eventOnce) db.eventStatus = 200;
        return route.fulfill({ status, body: "" });
      }
      return json(route, {
        alert: { ...ALERTS[0], body: db.plainBody ? "Threshold crossed: 1 datapoint [73.0] was greater than the threshold (50.0)." : ALARM_BODY },
        runs: [
          { run_id: "01RUN0000000000000000000B", status: "awaiting_ci", title: "Fix the 5xx rate", pr_url: "https://github.com/your-team/web/pull/12", created_at: iso(29) },
          { run_id: "01RUN0000000000000000000A", status: "completed", title: "Fix the 5xx rate", pr_url: null, created_at: iso(600) },
        ],
      });
    }

    if (p === "/api/repos") {
      if (db.reposStatus !== 200) {
        const status = db.reposStatus;
        if (db.reposOnce) db.reposStatus = 200;
        return route.fulfill({ status, body: "" });
      }
      return json(route, { repos: [{ name: REPO, enabled: true, ticket_source: "jira" }] });
    }
    if (p === "/api/memories/agents") return json(route, { repo: REPO, profiles: [] });
    if (p === "/api/memories") return json(route, { memories: [], total: 0, page: 1, page_size: 100 });

    return json(route, { error: `Not mocked: ${req.method()} ${p}` }, 404);
  });
  return db;
}

/**
 * Collects console errors and page errors. Tests that mock a failing response
 * on purpose pass `allowFailedLoads`, since the browser logs each non-2xx
 * response; aborted requests to other hosts are always ignored.
 */
function watchConsole(page: Page, allowFailedLoads = false) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (text.includes("net::ERR_ABORTED") || text.includes("net::ERR_FAILED")) return;
    if (allowFailedLoads && text.startsWith("Failed to load resource")) return;
    errors.push(text);
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("the alerts list shows each alert with its outcome in words", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/alerts");
  await expect(page.getByRole("heading", { level: 1, name: "Alerts" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ALARM: web-5xx-rate" })).toHaveAttribute("href", new RegExp(`^/alerts/detail/?\\?id=${ALERT_ID}$`));
  const list = page.getByRole("list", { name: "Alerts" });
  await expect(list.getByText("Run started")).toBeVisible();
  // An outcome this page doesn't know yet is a neutral "Other", never the raw value.
  const other = list.getByRole("listitem").filter({ hasText: "Alert with no title" });
  await expect(other.getByText("Other", { exact: true })).toBeVisible();
  await expect(other).toContainText("Some new outcome");
  await expect(page.getByText("some_new_outcome")).toHaveCount(0);
  // Each row says what happened, and leads with where the alert came from, not its ticket id.
  await expect(list.getByRole("listitem").first()).toContainText("CloudWatch alarm");
  await expect(list.getByRole("listitem").first()).not.toContainText("ALERT-web-5xx");
  await expect(page.getByRole("link", { name: "Alert with no title" })).toBeVisible();
  await shot(page, "audit-alerts-list");
  expect(errors).toEqual([]);
});

test("the alerts toolbar searches and filters by outcome, and the address keeps it", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/alerts");
  const list = page.getByRole("list", { name: "Alerts" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  const toggles = page.getByRole("group", { name: "Show alerts" });
  await expect(toggles.getByRole("button", { name: /Run started\s*1/ })).toBeVisible();
  await toggles.getByRole("button", { name: /Run started/ }).click();
  await expect(page).toHaveURL(/outcome=started/);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("link", { name: "ALARM: web-5xx-rate" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await page.getByRole("searchbox", { name: "Search alerts" }).fill("ALERT-other");
  await expect(page).toHaveURL(/q=ALERT-other/);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("link", { name: "Alert with no title" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search alerts" }).fill("nothing-like-this");
  await expect(page.getByText("No alerts match")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an empty alerts list says how alerts arrive", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { empty: true });
  await page.goto("/alerts");
  await expect(page.getByText("No alerts yet")).toBeVisible();
  await shot(page, "audit-alerts-empty");
  expect(errors).toEqual([]);
});

test("a failed alerts load says so and retries, instead of claiming there are none", async ({ page }) => {
  const errors = watchConsole(page, true);
  // Fails until told otherwise: dev mode mounts twice, and the list keeps only its newest request.
  const db = await mockApi(page, { listStatus: 500 });
  await page.goto("/alerts");
  await expect(page.getByText("We couldn't load your alerts")).toBeVisible();
  await expect(page.getByText("No alerts yet")).toHaveCount(0);
  await shot(page, "audit-alerts-error");
  db.listStatus = 200;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "ALARM: web-5xx-rate" })).toBeVisible();
  // Dev mode mounts twice, so count "at least one more" rather than an exact number.
  expect(db.calls.filter((c) => c === "GET /api/alerts").length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("load more asks for the next page after the last alert", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, { more: true });
  await page.goto("/alerts");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("link", { name: "ALARM: older-alarm" })).toBeVisible();
  expect(db.calls).toContain(`GET /api/alerts?after=${OTHER_ID}`);
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("an alert's page shows its source, runs and text in words", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto(`/alerts/detail?id=${ALERT_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: "ALARM: web-5xx-rate" })).toBeVisible();
  await expect(page.getByText("CloudWatch alarm")).toBeVisible();
  await expect(page.getByText("cloudwatch_alarm")).toHaveCount(0);
  await expect(page.getByText("Waiting for checks")).toBeVisible();
  await expect(page.getByText("awaiting_ci")).toHaveCount(0);
  await expect(page.getByText("Started by this alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pull request", exact: true })).toHaveAttribute("href", "https://github.com/your-team/web/pull/12");
  // The facts list is two columns: each label sits beside its value.
  const label = await page.locator("dt", { hasText: "Source" }).boundingBox();
  const value = await page.locator("dd", { hasText: "CloudWatch alarm" }).boundingBox();
  expect(label && value && Math.abs(label.y - value.y) < 4 && value.x > label.x).toBeTruthy();
  // Times read in words, the exact one on hover; no raw "10/23/2026, 9:07:40 AM".
  await expect(page.locator("time").first()).toHaveText("30 min ago");
  await expect(page.getByText(/\d{1,2}\/\d{1,2}\/\d{4}, \d/)).toHaveCount(0);
  // The alert's JSON reads as fields; the raw text folds away.
  const fields = page.getByTestId("alert-fields");
  await expect(fields.locator("dt", { hasText: "New state reason" })).toBeVisible();
  await expect(fields).toContainText("Threshold crossed: 1 datapoint [73.0]");
  await expect(fields.locator("dt", { hasText: "Trigger metric name" })).toBeVisible();
  await expect(fields).toContainText("HTTPCode_Target_5XX_Count");
  await expect(fields.locator("dd time")).toHaveText("31 min ago");
  await expect(page.getByText('"AlarmName"')).toBeHidden();
  // Where it came from is the topic's name, not its address; the reference id sits in the facts.
  await expect(page.getByRole("link", { name: "prod-alerts" })).toHaveAttribute("title", /^arn:aws:sns:/);
  await expect(page.locator("dt", { hasText: "Reference" })).toBeVisible();
  await page.locator("summary", { hasText: "Raw alert" }).click();
  await expect(page.locator("details", { hasText: "Raw alert" })).toContainText('"AlarmName": "web-5xx-rate"');
  await shot(page, "audit-alert-detail");
  expect(errors).toEqual([]);
});

test("an alert whose text is plain words shows it as written", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { plainBody: true });
  await page.goto(`/alerts/detail?id=${ALERT_ID}`);
  await expect(page.getByText("Threshold crossed: 1 datapoint [73.0] was greater than the threshold (50.0).")).toBeVisible();
  await expect(page.getByTestId("alert-fields")).toHaveCount(0);
  await expect(page.getByText("Raw alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("an alert that isn't there says so", async ({ page }) => {
  const errors = watchConsole(page, true);
  await mockApi(page, { eventStatus: 404 });
  await page.goto(`/alerts/detail?id=${ALERT_ID}`);
  await expect(page.getByText("Alert not found")).toBeVisible();
  await expect(page.getByRole("link", { name: "All alerts" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a failed alert load offers a retry instead of saying it doesn't exist", async ({ page }) => {
  const errors = watchConsole(page, true);
  await mockApi(page, { eventStatus: 500, eventOnce: true });
  await page.goto(`/alerts/detail?id=${ALERT_ID}`);
  await expect(page.getByText("We couldn't load this alert")).toBeVisible();
  await expect(page.getByText("Alert not found")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ALARM: web-5xx-rate" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the alert page without an id asks for one and makes no request", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/alerts/detail");
  await expect(page.getByText("No alert was named")).toBeVisible();
  await shot(page, "audit-alert-no-id");
  expect(db.calls.some((c) => c.includes("/api/alerts/event"))).toBe(false);
  expect(errors).toEqual([]);
});

test("memory: a failed repository load says so and retries, instead of 'No repositories yet'", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { reposStatus: 500, reposOnce: true });
  await page.goto("/memory");
  await expect(page.getByText("We couldn't load your repositories")).toBeVisible();
  await expect(page.getByText("No repositories yet")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Repository", { exact: true })).toContainText(REPO);
  // Dev mode mounts twice, so count "at least one more" rather than an exact number.
  expect(db.calls.filter((c) => c === "GET /api/repos").length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("tests: a run or test page without its key makes no request to a path that doesn't exist", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/tests/run");
  await expect(page.getByText("No run was named.")).toBeVisible();
  await page.goto("/tests/test");
  await expect(page.getByText("No test was named.")).toBeVisible();
  expect(db.calls.filter((c) => c.startsWith("GET /api/tests"))).toEqual([]);
  expect(errors).toEqual([]);
});
