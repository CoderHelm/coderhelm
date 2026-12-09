import { expect, test, type Page, type Route } from "@playwright/test";

// The token limit page's "Where tokens went": today and 7 days by feature and
// by run or pull request, with anything unattributed, paused, over its usual
// or repeated first; an admin sets a ceiling or resumes a paused feature. Every
// API call is answered here.

type Role = "member" | "admin";

const FEATURE = (over: Record<string, unknown>) => ({
  feature: "review",
  usd: 4.2,
  calls: 31,
  usual_day_usd: 3.1,
  ceiling_usd: 25,
  own_ceiling: false,
  pausable: true,
  paused: false,
  flagged: false,
  unattributed: false,
  ...over,
});

const WHERE = {
  day: "2026-12-09",
  today: [
    FEATURE({ feature: "other", usd: 0.74, calls: 4, pausable: false, unattributed: true }),
    FEATURE({ feature: "app_map", usd: 41.5, calls: 600, usual_day_usd: 0.5, ceiling_usd: 25, paused: true, flagged: true }),
    FEATURE({ feature: "review", usd: 4.2, calls: 31 }),
  ],
  week: [FEATURE({ feature: "app_map", usd: 62.3, calls: 1200 }), FEATURE({ feature: "review", usd: 19.8, calls: 140 })],
  unattributed_today_usd: 0.74,
  unattributed_week_usd: 2.1,
  top_today: [{ feature: "app_map", subject: "run run_loop", usd: 38.0, calls: 540, repeated: false }],
  top_week: [{ feature: "review", subject: "pull request acme_web_7", usd: 9.4, calls: 60, repeated: true }],
  repeated: [{ feature: "review", subject: "pull request acme_web_7", usd: 9.4, calls: 60, repeated: true }],
  hourly_rows: 48,
};

async function mockApi(page: Page, role: Role) {
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : null;
    calls.push({ method: req.method(), path: p, body });
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "person@example.com", avatar_url: "", role, auth_provider: "email", mfa_enabled: false });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 1_000_000, tokens_in: 400_000, tokens_out: 100_000, cache_read_tokens: 400_000, cache_write_tokens: 100_000, new_tokens: 500_000, limits: [], limits_legacy: false, total_runs: 3, max_tokens: 0 });
    if (p === "/api/settings/budget") return json(route, { max_new_tokens: 0, max_cache_read_tokens: 0, max_cache_write_tokens: 0, legacy: false, max_tokens: 0, limit_counts_cache: false });
    if (p === "/api/usage/where") return json(route, WHERE);
    if (p === "/api/usage/watch") return route.fulfill({ status: 200, body: "" });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [] });
    if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: "your-team", installation_id: 7 });
    return json(route, { error: `not mocked: ${req.method()} ${p}` }, 404);
  });
  return calls;
}

test("an admin sees what needs a look first and can resume a paused feature", async ({ page }) => {
  const calls = await mockApi(page, "admin");
  await page.goto("/settings/budget/");
  const where = page.getByTestId("where-tokens-went");
  await expect(where.getByRole("heading", { name: "Where tokens went" })).toBeVisible();
  // Unattributed, paused and repeated work is said first.
  const needs = where.getByTestId("where-needs");
  await expect(needs).toContainText("$2.10 this week was spent with no feature named.");
  await expect(needs).toContainText("App map is paused at its daily ceiling.");
  await expect(needs).toContainText("pull request acme_web_7 (PR reviews) spent on several days this week");
  // The feature rows: unattributed, then paused, then the rest.
  const rows = where.getByRole("list", { name: "Spend by feature" }).getByRole("listitem");
  await expect(rows.nth(0)).toContainText("Other");
  await expect(rows.nth(0)).toContainText("Spend with no feature named");
  await expect(rows.nth(1)).toContainText("App map");
  await expect(rows.nth(1)).toContainText("Paused at its daily ceiling");
  await expect(rows.nth(1)).toContainText("$41.50");
  // Who spent.
  await expect(where.getByRole("list", { name: "Top spenders" })).toContainText("run run_loop");
  // Resume the paused feature for the day.
  await rows.nth(1).getByRole("button", { name: "Resume today" }).click();
  await expect.poll(() => calls.some((c) => c.method === "PUT" && c.path === "/api/usage/watch" && c.body?.feature === "app_map" && c.body?.resume === true)).toBe(true);
  // The 7 day view lists the week.
  await where.getByRole("button", { name: "7 days" }).click();
  await expect(where.getByRole("list", { name: "Spend by feature" })).toContainText("$62.30");
});

test("an admin sets a feature's ceiling", async ({ page }) => {
  const calls = await mockApi(page, "admin");
  page.on("dialog", (d) => d.accept("40"));
  await page.goto("/settings/budget/");
  const review = page.getByTestId("where-review");
  await expect(review).toContainText("ceiling $25.00 (default)");
  await review.getByRole("button", { name: "Set ceiling" }).click();
  await expect.poll(() => calls.some((c) => c.method === "PUT" && c.path === "/api/usage/watch" && c.body?.feature === "review" && c.body?.ceiling_usd === 40)).toBe(true);
});

test("a member sees no dollars and no controls", async ({ page }) => {
  await mockApi(page, "member");
  await page.goto("/settings/budget/");
  await expect(page.getByRole("heading", { name: "Token limit" })).toBeVisible();
  await expect(page.getByTestId("where-tokens-went")).toHaveCount(0);
});
