import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";

// The App map's Usage tab: how the map has been used by runs, Chat, MCP and
// Navigator, and what it caused. The API answers from kept rows; every call
// is answered here with made-up data, and nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

const USAGE = {
  week: { planner: 14, coder: 9, reviewer: 11, chat: 6, mcp: 2 },
  month: { planner: 52, coder: 31, reviewer: 40, plan_chat: 3, follow_up: 7, chat: 22, mcp: 9, navigator: 4 },
  week_total: 42,
  month_total: 168,
  outcomes_week: { plan_sent_back: 2, affected_elsewhere: 9, breaking_change: 1, navigator_suggested: 1, navigator_accepted: 1 },
  outcomes_month: { plan_sent_back: 6, affected_elsewhere: 31, breaking_change: 5, navigator_suggested: 4, navigator_accepted: 3 },
  breaking_acted_on: 4,
  breaking_open: 1,
  navigator_suggested: 4,
  navigator_accepted: 3,
  top_parts: [
    { name: "Order service", n: 21 },
    { name: "Fernway website", n: 12 },
  ],
  top_files: [
    { name: "fernway-api/src/orders.js", n: 18 },
    { name: "POST /products/:id/orders", n: 11 },
  ],
  top_journeys: [{ name: "Order a product", n: 9 }],
  recent: [
    {
      at: hoursAgo(1),
      agent: "planner",
      kind: "lookup",
      what: "impact",
      text: "Planner checked who calls api/orders before working on ACME-123: 3 callers in web and mobile.",
      who: "",
      href: "/runs/detail?id=run_1",
      work: "ACME-123",
    },
    {
      at: hoursAgo(2),
      agent: "reviewer",
      kind: "outcome",
      what: "breaking_change",
      text: "Reviewer raised a breaking change on #42: GET /orders is called from web/cart.ts:10.",
      who: "",
      href: "https://github.com/fernway/fernway-api/pull/42",
      work: "#42",
    },
    {
      at: hoursAgo(5),
      agent: "chat",
      kind: "lookup",
      what: "flow",
      text: "Chat walked through the journey Order a product: 5 steps.",
      who: "ada@example.com",
      href: "/chat?thread=th_1",
      work: "",
    },
    {
      at: hoursAgo(6),
      agent: "mcp",
      kind: "lookup",
      what: "overview",
      text: "An app through MCP read the map overview: 12 parts, 6 journeys.",
      who: "",
      href: null,
      work: "",
    },
  ],
  empty: false,
  kept_days: 90,
};
const EMPTY = { ...USAGE, week: {}, month: {}, week_total: 0, month_total: 0, outcomes_week: {}, outcomes_month: {}, recent: [], top_parts: [], top_files: [], top_journeys: [], breaking_acted_on: 0, breaking_open: 0, navigator_suggested: 0, navigator_accepted: 0, empty: true };

async function mockApi(page: Page, usage: () => { status: number; body: unknown } = () => ({ status: 200, body: USAGE })) {
  const seen: string[] = [];
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    seen.push(p);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "person@example.com", avatar_url: "", role: "member", auth_provider: "email", mfa_enabled: false });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/app-map") return json(route, { status: { state: "empty", updating: false, step: "", note: "" }, graph: null });
    if (p === "/api/app-map/usage") {
      const u = usage();
      return json(route, u.body, u.status);
    }
    return json(route, {});
  });
  return seen;
}

test("the Usage tab shows the lookups, what the map caused, the most looked up and the recent uses", async ({ page }) => {
  const seen = await mockApi(page);
  await page.goto("/app-map?tab=usage");
  const tab = page.getByTestId("app-map-usage");
  await expect(tab).toBeVisible();
  await expect(page.getByRole("link", { name: "Usage" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("usage-week-total")).toContainText("42");
  await expect(page.getByTestId("usage-month-total")).toContainText("168");
  const by = page.getByTestId("usage-by-agent");
  await expect(by.getByRole("row", { name: /Planner\s+14\s+52/ })).toBeVisible();
  await expect(by.getByRole("row", { name: /Navigator\s+0\s+4/ })).toBeVisible();
  await expect(page.getByTestId("usage-outcome-plan_sent_back")).toContainText("6");
  await expect(page.getByTestId("usage-outcome-breaking_change")).toContainText("4 acted on, 1 still open");
  await expect(page.getByTestId("usage-outcome-navigator")).toContainText("3 accepted");
  await expect(page.getByTestId("usage-top-files")).toContainText("fernway-api/src/orders.js");
  await expect(page.getByTestId("usage-top-journeys")).toContainText("Order a product");
  const rows = page.getByTestId("usage-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Planner checked who calls api/orders before working on ACME-123: 3 callers in web and mobile.");
  await expect(rows.first().getByRole("link", { name: "ACME-123" })).toHaveAttribute("href", /^\/runs\/detail\/?\?id=run_1$/);
  await expect(rows.nth(1).getByRole("link", { name: "#42" })).toHaveAttribute("href", "https://github.com/fernway/fernway-api/pull/42");
  await expect(rows.nth(2)).toContainText("Asked by ada@example.com");
  await expect(rows.nth(3).getByRole("link")).toHaveCount(0);
  // Kept rows only: the page never asks for the map.
  expect(seen).not.toContain("/api/app-map");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(rows.first()).toBeVisible();
    // Nothing scrolls sideways at either width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(SHOTS_DIR, `usage-${width}.png`), fullPage: true });
  }
});

test("the Usage tab says so when the map hasn't been used", async ({ page }) => {
  await mockApi(page, () => ({ status: 200, body: EMPTY }));
  await page.goto("/app-map?tab=usage");
  const empty = page.getByTestId("app-map-usage-empty");
  await expect(empty).toContainText("The map hasn't been used yet");
  await expect(empty).toContainText("It's used when CoderHelm plans, codes or reviews.");
  await expect(page.getByTestId("usage-recent")).toHaveCount(0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(empty).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, `usage-empty-${width}.png`), fullPage: true });
  }
});

test("a failed read offers Try again and then shows the uses", async ({ page }) => {
  let fail = true;
  await mockApi(page, () => (fail ? { status: 500, body: { error: "Something went wrong." } } : { status: 200, body: USAGE }));
  await page.goto("/app-map?tab=usage");
  await expect(page.getByText("Usage couldn't be loaded")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: /try again/i }).click();
  await expect(page.getByTestId("usage-row")).toHaveCount(4);
});

test("the tabs switch between the map and its usage", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app-map?tab=usage");
  await expect(page.getByRole("link", { name: "Map", exact: true })).toHaveAttribute("href", /^\/app-map\/?$/);
  await page.getByRole("link", { name: "Map", exact: true }).click();
  await expect(page).toHaveURL(/\/app-map\/?$/);
  await page.getByRole("link", { name: "Usage" }).click();
  await expect(page.getByTestId("app-map-usage")).toBeVisible();
});
