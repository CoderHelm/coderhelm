import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Admin, Site traffic. Every API call is answered here; every number is invented.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const PLATFORM_ADMIN = "admin@coderhelm.com";

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

function site(views: number, visitors: number, pages: [string, number][], referrers: [string, number][], countries: [string, number][]) {
  // Busier in the New York working day.
  const weight = (h: number) => (h >= 9 && h <= 18 ? 3 : h >= 7 && h <= 22 ? 1.5 : 0.4);
  const total = Array.from({ length: 24 }, (_, h) => weight(h)).reduce((a, b) => a + b, 0);
  return {
    views,
    visitors,
    hours: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      views: Math.round((views * weight(hour)) / total),
      visitors: Math.round((visitors * weight(hour)) / total),
    })),
    pages: pages.map(([key, count]) => ({ key, count })),
    referrers: referrers.map(([key, count]) => ({ key, count })),
    countries: countries.map(([key, count]) => ({ key, count })),
    direct: Math.round(views * 0.3),
  };
}

const DATES = ["2026-01-06", "2026-01-05", "2026-01-04", "2026-01-03", "2026-01-02", "2026-01-01", "2025-12-31", "2025-12-30"];
const SCALE = [1, 0.24, 0.21, 0.22, 0.19, 0.16, 0.17, 0.14];

const SUMMARY = {
  version: 1,
  generated_at: "2026-01-06T23:45:00Z",
  time_zone: "America/New_York",
  sites: ["coderhelm.com", "docs.coderhelm.com"],
  latest_log_at: "2026-01-06T23:41:00Z",
  last_hour: {
    since: "2026-01-06T22:45:00Z",
    sites: { "coderhelm.com": { views: 214, visitors: 167 }, "docs.coderhelm.com": { views: 58, visitors: 41 } },
  },
  days: DATES.map((date, i) => {
    const k = SCALE[i];
    const r = (v: number) => Math.round(v * k);
    return {
      date,
      counted: true,
      sites: {
        "coderhelm.com": site(
          r(1840),
          r(1210),
          [["/", r(1104)], ["/pricing/", r(276)], ["/security/", r(147)], ["/blog/launch/", r(92)], ["/compare/", r(61)]],
          [["news.ycombinator.com", r(736)], ["google.com", r(184)], ["github.com", r(110)], ["x.com", r(55)], ["lobste.rs", r(31)]],
          [["US", r(828)], ["DE", r(166)], ["GB", r(147)], ["IN", r(110)], ["CA", r(74)]],
        ),
        "docs.coderhelm.com": site(
          r(828),
          r(424),
          [["/", r(276)], ["/install/", r(184)], ["/getting-started/", r(147)], ["/self-host/", r(88)]],
          [["github.com", r(92)], ["google.com", r(55)]],
          [["US", r(368)], ["FR", r(74)], ["DE", r(61)]],
        ),
      },
    };
  }),
};

async function hosted(page: Page, opts: { email?: string; response?: unknown } = {}) {
  const email = opts.email ?? PLATFORM_ADMIN;
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u-1", team_id: "TEAM#ops", github_login: null, email, avatar_url: "", role: "owner", platform_admin: email === PLATFORM_ADMIN });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "TEAM#ops", org: "ops", status: "active", current: true }] });
    if (p.startsWith("/api/admin/") && email !== PLATFORM_ADMIN) return json(route, { error: "Forbidden" }, 403);
    if (p === "/api/admin/site-traffic") return json(route, opts.response ?? { configured: true, summary: SUMMARY });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("Admin, Site traffic: the last hour, today, 7 days, top pages and referrers, per site", async ({ page }) => {
  await hosted(page);
  await page.goto("/admin/site-traffic");
  await expect(page.getByRole("heading", { name: "Site traffic", level: 1 })).toBeVisible();
  // Both sites added up.
  await expect(page.getByTestId("tile-last-hour")).toContainText("272");
  await expect(page.getByTestId("tile-last-hour")).toContainText("views by 208 visitors");
  await expect(page.getByTestId("tile-today-views")).toContainText("2,668");
  await expect(page.getByTestId("tile-today-visitors")).toContainText("1,634");
  await expect(page.getByTestId("top-referrers")).toContainText("news.ycombinator.com");
  await expect(page.getByTestId("top-countries")).toContainText("United States");
  await expect(page.getByTestId("top-pages")).toContainText("docs /install/");
  await expect(page.getByTestId("traffic-freshness")).toContainText("Counted at 6:45 PM, newest log line 6:41 PM");
  await shot(page, "admin-site-traffic");

  // One site.
  await page.getByRole("group", { name: "Site" }).getByRole("button", { name: "Docs" }).click();
  await expect(page.getByTestId("tile-today-views")).toContainText("828");
  await expect(page.getByTestId("top-pages")).toContainText("/install/");
  await expect(page.getByTestId("top-referrers")).not.toContainText("news.ycombinator.com");

  // The lists over the week.
  await page.getByRole("group", { name: "Site" }).getByRole("button", { name: "coderhelm.com" }).click();
  await page.getByRole("group", { name: "Range" }).getByRole("button", { name: "Last 7 days" }).click();
  await expect(page.getByTestId("top-referrers").getByRole("listitem").first()).toContainText(/news\.ycombinator\.com\s*1,613/);

  // Counts only: no IP address anywhere on the page.
  expect(await page.locator("main").innerText()).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
});

test("Admin, Site traffic before the first count", async ({ page }) => {
  await hosted(page, { response: { configured: true, summary: null } });
  await page.goto("/admin/site-traffic");
  await expect(page.getByText("No counts yet")).toBeVisible();
  await shot(page, "admin-site-traffic-empty");
});

test("Admin, Site traffic is refused to anyone but a platform admin", async ({ page }) => {
  await hosted(page, { email: "someone@acme.test" });
  await page.goto("/admin/site-traffic");
  await expect(page.getByText("Only CoderHelm's platform admins can see site traffic.")).toBeVisible();
});
