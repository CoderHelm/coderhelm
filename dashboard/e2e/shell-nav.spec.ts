import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { pickOption, expectSelectValue } from "./select";

// The menu on a short window and on a phone: every link can be reached, the
// menu shows that it scrolls, and help and the person stay in view. The
// platform admin sees every item, so this is the longest menu there is.
// Every API call is answered here; nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const LINKS = ["Runs", "Pull requests", "Plans", "Code review", "Logs", "Insights", "Settings", "Admin", "Support queue"];

async function mockApi(page: Page, opts: { member?: boolean } = {}) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    // A team owner who is not one of the install's platform admins (no Platform group), or the platform admin.
    if (p === "/api/me") return json(route, opts.member ? { user_id: "u_2", team_id: "t_1", github_login: "an-owner", email: "owner@example.com", avatar_url: "", role: "owner", platform_admin: false } : { user_id: "u_1", team_id: "t_1", github_login: "an-admin", email: "admin@coderhelm.com", avatar_url: "", role: "owner" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 400_000, max_tokens: 1_000_000 });
    if (p === "/api/banners") return json(route, { banners: [] });
    // Security is off: no count beside it in the sidebar.
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 1, queue_open: 2 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/admin/beta-signups") return json(route, { signups: [], counts: { new: 0, invited: 0, joined: 0, total: 0 } });
    return json(route, { error: "Not mocked" }, 404);
  });
}

/** A menu link by its label; a count badge after the label is part of the name. */
const menuLink = (nav: Locator, name: string) => nav.getByRole("link", { name: new RegExp(`^${name}(\\s|$)`) });

/** The link is on screen, inside the menu's scroll area, and nothing covers its middle. */
async function expectReachable(page: Page, link: Locator, name: string) {
  await link.scrollIntoViewIfNeeded();
  await expect(link, `${name} is visible`).toBeVisible();
  const box = await link.boundingBox();
  expect(box, `${name} has a box`).not.toBeNull();
  const vp = page.viewportSize()!;
  expect(box!.y, `${name} is below the top of the window`).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, `${name} is above the bottom of the window`).toBeLessThanOrEqual(vp.height);
  const onTop = await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });
  expect(onTop, `${name} is not covered by the pinned footer or a fade`).toBe(true);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
}

test("1280×800: a team's whole menu fits without scrolling; the platform admin's reaches every link; help and the person stay in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApi(page, { member: true });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Runs", exact: true })).toBeVisible();
  const area = nav.locator("[data-scroll-fade]");
  // A team's menu, in its groups: nothing hides below the fold.
  await expect(area).not.toHaveAttribute("data-more-end", "true");
  await shot(page, "shell-1280x800-top");
  await expectReachable(page, nav.getByTestId("nav-help"), "Help");
  await expect(nav.getByTestId("account-button")).toBeInViewport();
  for (const name of LINKS.filter((n) => n !== "Admin" && n !== "Support queue")) await expect(menuLink(nav, name), name).toBeInViewport();

  // The platform admin's menu has the Platform group too, a little longer
  // than the window: every link is still one scroll away and never covered.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page);
  await page.goto("/");
  await expect(menuLink(nav, "Admin")).toBeAttached();
  for (const name of LINKS) await expectReachable(page, menuLink(nav, name), name);
  await expect(nav.getByTestId("account-button")).toBeInViewport();

  // A settings page turns the menu into Settings' own, marking itself, with a way back to the page it came from.
  await page.goto("/settings/budget");
  const settings = nav.getByRole("navigation", { name: "Settings" });
  await expect(settings.getByRole("link", { name: /^Token limit/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /Back to Runs/ })).toBeInViewport();
  await expect(nav.getByTestId("account-button")).toBeInViewport();
});

test("390 wide: the menu drawer reaches every link and keeps help and the person in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  const nav = page.getByRole("dialog", { name: "Menu" }).getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Runs", exact: true })).toBeVisible();
  await shot(page, "shell-390-menu");

  await expectReachable(page, nav.getByTestId("nav-help"), "Help");
  await expect(nav.getByTestId("account-button")).toBeInViewport();
  for (const name of LINKS) await expectReachable(page, menuLink(nav, name), name);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Following a link closes the drawer and opens the page.
  await nav.getByRole("link", { name: "Insights", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics\/?$/);
  await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
});

test("390 wide: more than five tabs become a select; chips that don't fit wrap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto("/tests");
  const views = page.getByRole("navigation", { name: "Tests views" });
  const select = views.getByRole("combobox", { name: "Tests views" });
  await expect(select).toBeVisible();
  await expect(views.getByRole("link")).toHaveCount(0);
  await pickOption(select, "Trends");
  await expect(page).toHaveURL(/view=trends/);
  await expectSelectValue(select, "trends");
  await shot(page, "tabs-390-select");

  // Filter chips wider than a phone wrap onto a second line: every option
  // stays in view, and nothing pushes the page sideways.
  const inView = async (b: Locator) => {
    const box = await b.boundingBox();
    return !!box && box.x >= 0 && box.x + box.width <= 390;
  };
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const plan = { plan_id: "p_1", title: "Gift cards", description: "", status: "draft", repo: "fernway/storefront", task_count: 2, created_at: "2026-01-05T10:00:00Z", updated_at: "2026-01-05T10:00:00Z" };
  await page.route((url) => url.pathname === "/api/plans", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plans: [plan] }) }),
  );
  await page.goto("/plans");
  const wrapped = page.getByRole("group", { name: "Show plans" });
  await expect(wrapped).toBeVisible();
  for (const b of await wrapped.getByRole("button").all()) expect(await inView(b)).toBe(true);
  expect(await sideways()).toBeLessThanOrEqual(0);

  // On the runs page they are one line that scrolls: each can be reached.
  await page.goto("/");
  const chips = page.getByRole("group", { name: "Show runs" });
  await expect(chips).toBeVisible();
  await expect(chips.getByRole("button", { name: /^Failed/ })).toBeVisible();
  for (const b of await chips.getByRole("button").all()) {
    await b.scrollIntoViewIfNeeded();
    expect(await inView(b)).toBe(true);
  }
  expect(await sideways()).toBeLessThanOrEqual(0);
  await shot(page, "chips-390");
  await page.goto("/tests?view=trends");

  // At 1280 the same views are a row of tabs again.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(views.getByRole("link", { name: "Trends" })).toHaveAttribute("aria-current", "page");
  await expect(select).toBeHidden();
});

test("a self-hosted install shows no Platform links: the hosted service's admin and support queue", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApi(page);
  await page.route((url) => url.pathname === "/runtime-config.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: `window.__CODERHELM_CONFIG__ = ${JSON.stringify({ selfHosted: true, version: "v0.0.1" })};` }),
  );
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(menuLink(nav, "Runs")).toBeVisible();
  await expect(menuLink(nav, "Admin")).toHaveCount(0);
  await expect(menuLink(nav, "Support queue")).toHaveCount(0);
  await expect(nav.getByText("Platform", { exact: true })).toHaveCount(0);
});
