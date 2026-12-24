import { expect, test, type Page } from "@playwright/test";
import { mockApi, type Role } from "./settings-mock";
import { searchSettings, SETTINGS_FINDS, SETTINGS_GROUPS, SETTINGS_ITEMS, settingsGroupFor, settingsItemFor, settingsTrail } from "../src/components/settings-items";

// Settings' own menu: where you are (the current page marked, the trail with
// its group), the way back to the page you came from, search that finds the
// settings on a page, what a member sees, and the phone's way up. Every API
// call is answered by the mock; the team and people are made up.

const menu = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("navigation", { name: "Settings" });
const crumbs = (page: Page) => page.getByRole("navigation", { name: "Breadcrumb" });

/** The shell has noted this page as the one Settings returns to. */
async function remembered(page: Page, path: string) {
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("coderhelm.settingsReturn") ?? "")).toContain(path);
}

async function open(page: Page, role: Role = "admin") {
  await mockApi(page, { role });
}

test.describe("the list and its search, as data", () => {
  test("every page in the list has a group, and every in-page setting opens a listed page", () => {
    for (const g of SETTINGS_GROUPS) for (const i of g.items) expect(settingsGroupFor(i.href)?.id, i.href).toBe(g.id);
    for (const f of SETTINGS_FINDS) expect(settingsItemFor(f.href), f.href).toBeTruthy();
    // No group of one, unless the group is that one entry with tabs (Your account, This install).
    for (const g of SETTINGS_GROUPS) {
      const entries = g.items.filter((i) => !i.navUnder);
      if (entries.length === 1) expect(entries[0].title, g.label).toBe(g.label);
      else expect(entries.length, g.label).toBeGreaterThan(1);
    }
    // Two levels at most: a tab is never the parent of another tab.
    for (const i of SETTINGS_ITEMS) if (i.navUnder) expect(SETTINGS_ITEMS.find((p) => p.href === i.navUnder)?.navUnder, i.href).toBeUndefined();
    // Hosted has Billing and no install pages, a self-hosted install the
    // install pages and no Billing: one entry differs, the rest are the same.
    const entries = SETTINGS_ITEMS.filter((i) => !i.navUnder);
    expect(entries.filter((i) => i.billing).map((i) => i.href)).toEqual(["/settings/billing"]);
    expect(entries.filter((i) => i.selfHostOnly).map((i) => i.href)).toEqual(["/settings/system"]);
    // What is your own is never a tab of something else, so it is found at once.
    for (const i of SETTINGS_GROUPS[0].items) expect(i.navUnder, i.href).toBeUndefined();
    for (const href of ["/settings/notifications", "/settings/security"]) expect(SETTINGS_GROUPS[0].items.map((i) => i.href)).toContain(href);
    // What moved out of Settings is no longer in its list.
    for (const href of ["/skills", "/connections", "/settings/connected-apps", "/settings/alerts", "/alerts/routes"]) expect(settingsItemFor(href), href).toBeUndefined();
  });

  test("search matches the start of words, pages before the settings on them, and only what the person may open", () => {
    const all = () => true;
    const okta = searchSettings("okta", all);
    expect(okta[0]).toMatchObject({ label: "Sign-in rules", kind: "page" });
    // A tab is found by its own name and says which entry it is in.
    expect(searchSettings("deliveries", all)[0]).toMatchObject({ label: "Deliveries", where: "Connections, Webhooks", kind: "page" });
    expect(searchSettings("password", all).map((r) => r.label)).toContain("Your password");
    // The old names still find the renamed pages.
    expect(searchSettings("workflow", all)[0]).toMatchObject({ label: "Pull requests and plans" });
    expect(searchSettings("agent permissions", all)[0]).toMatchObject({ label: "Agent approvals" });
    expect(searchSettings("connected accounts", all)[0]).toMatchObject({ label: "Integrations" });
    expect(okta).toContainEqual(expect.objectContaining({ label: "Single sign-on with Okta", href: "/settings/sign-in/okta", where: "Team, Sign-in rules", kind: "setting" }));
    expect(searchSettings("kta", all)).toEqual([]);
    expect(searchSettings("two factor", all).map((r) => r.href)).toContain("/settings/sign-in");
    // Nothing behind a page the person can't open.
    const noSignIn = searchSettings("okta", (i) => i.href !== "/settings/sign-in");
    expect(noSignIn).toEqual([]);
  });

  test("the trail names the group, also for pages at their own address", () => {
    expect(settingsTrail("/settings/api-keys", [{ label: "Settings", href: "/settings" }, { label: "API keys" }])).toEqual([
      { label: "Settings", href: "/settings" },
      { label: "Team", href: "/settings#settings-group-team" },
      { label: "API keys" },
    ]);
    expect(settingsTrail("/data-sources", [{ label: "Data sources" }]).map((c) => c.label)).toEqual(["Settings", "Connections", "Data sources"]);
    // A tab's trail names its entry: Settings › Connections › Webhooks › Deliveries.
    expect(settingsTrail("/settings/deliveries", [{ label: "Settings", href: "/settings" }, { label: "Webhooks", href: "/settings/webhooks" }, { label: "Deliveries" }]).map((c) => c.label)).toEqual(["Settings", "Connections", "Webhooks", "Deliveries"]);
    expect(settingsTrail("/settings", [{ label: "Settings" }])).toEqual([{ label: "Settings" }]);
    expect(settingsTrail("/navigator", [{ label: "Navigator" }])).toEqual([{ label: "Navigator" }]);
  });
});

test("the current page is marked in the menu, and a tab page marks its item", async ({ page }) => {
  await open(page);
  await page.goto("/settings/workflow");
  const current = menu(page).getByRole("link", { name: "Pull requests and plans" });
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect(menu(page).locator('[aria-current="page"]')).toHaveCount(1);
  // Marked by a filled row and a bar on its edge, not by weight alone.
  const look = await current.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, bar: getComputedStyle(el).boxShadow }));
  expect(look.bg).not.toBe("rgba(0, 0, 0, 0)");
  expect(look.bar).toContain("inset");
  await page.goto("/settings/voice");
  await expect(menu(page).getByRole("link", { name: "Instructions" })).toHaveAttribute("aria-current", "page");
  // On the overview, the Settings title is the current page.
  await page.goto("/settings");
  await expect(page.getByTestId("settings-title")).toHaveAttribute("aria-current", "page");
});

test("the trail says Settings, the group and the page; the group opens the overview there", async ({ page }) => {
  await open(page);
  await page.goto("/settings/workflow");
  const trail = crumbs(page);
  await expect(trail.getByRole("link", { name: "Settings", exact: true })).toHaveAttribute("href", /^\/settings\/?$/);
  await expect(trail.getByRole("link", { name: "Agents" })).toHaveAttribute("href", /^\/settings\/?#settings-group-agents$/);
  await expect(trail.getByTestId("breadcrumb-current")).toHaveText("Pull requests and plans");
  await page.goto("/data-sources");
  await expect(trail.getByRole("link", { name: "Connections" })).toBeVisible();
  await trail.getByRole("link", { name: "Connections" }).click();
  await expect(page).toHaveURL(/\/settings\/?#settings-group-connections$/);
  await expect(page.locator("#settings-group-connections")).toBeInViewport();
});

test("Back returns to the page you came from, and so does Escape", async ({ page }) => {
  await open(page);
  // Straight into Settings, with nowhere to return to: home.
  await page.goto("/settings/workflow");
  await expect(page.getByTestId("settings-back")).toHaveText(/Back to CoderHelm/);
  await expect(page.getByTestId("settings-back")).toHaveAttribute("href", "/");

  // Into Settings from the app's own menu: the way back keeps the page's query.
  await page.goto("/navigator?view=board");
  await remembered(page, "/navigator");
  await page.getByTestId("main-nav-pinned").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/?$/);
  await menu(page).getByRole("link", { name: "Pull requests and plans" }).click();
  await expect(page).toHaveURL(/\/settings\/workflow\/?$/);
  const back = page.getByTestId("settings-back");
  await expect(back).toHaveText(/Back to Navigator/);
  await expect(back).toHaveAttribute("href", /^\/navigator\/?\?view=board$/);
  // Moving between settings pages keeps the way back.
  await menu(page).getByRole("link", { name: "Repositories" }).click();
  await expect(page).toHaveURL(/\/settings\/repos\/?$/);
  await expect(back).toHaveText(/Back to Navigator/);
  // The tab's storage keeps the page, never its query.
  expect(await page.evaluate(() => sessionStorage.getItem("coderhelm.settingsReturn"))).not.toContain("view=board");
  await back.click();
  await expect(page).toHaveURL(/\/navigator\/?\?view=board$/);
  await expect(page.getByTestId("main-nav")).toBeVisible();

  // Escape in the search clears it and stays; Escape on the page leaves.
  await page.goto("/settings/repos");
  const filter = page.getByLabel("Find a setting");
  await filter.fill("okta");
  await filter.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(page).toHaveURL(/\/settings\/repos\/?$/);
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Escape");
  // After a reload only the page is known, not its query.
  await expect(page).toHaveURL(/\/navigator\/?$/);
});

test("search finds settings inside pages, and Enter opens the first", async ({ page }) => {
  await open(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.keyboard.press("/");
  const filter = page.getByLabel("Find a setting");
  await expect(filter).toBeFocused();
  await filter.fill("okta");
  const results = page.getByTestId("settings-results");
  await expect(results.getByRole("link", { name: /Single sign-on with Okta/ })).toContainText("Team, Sign-in rules");
  await filter.fill("maintenance window");
  // Version and updates is only on a self-hosted install.
  await expect(menu(page).getByText("No setting matches")).toBeVisible();
  await filter.fill("codegen");
  await filter.press("Enter");
  await expect(page).toHaveURL(/\/settings\/repos\/?$/);
  await expect(filter).toHaveValue("");
});

test("a member sees only the pages they can open, and search finds nothing behind the others", async ({ page }) => {
  await open(page, "member");
  await page.goto("/settings/notifications");
  const nav = menu(page);
  for (const name of ["Notifications", "Pull requests", "Security", "Members and roles", "Repositories", "Token limits", "Agent approvals", "Integrations"]) {
    // A page that needs attention says so after its name.
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) }), name).toBeVisible();
  }
  for (const name of ["API keys", "Sign-in rules", "Support access", "Pull requests and plans", "Instructions", "AI models", "Data sources", "Webhooks"]) {
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) }), name).toHaveCount(0);
  }
  await page.getByLabel("Find a setting").fill("okta");
  await expect(nav.getByText("No setting matches")).toBeVisible();
});

test("on a short window the menu says how many more are below, and a tab page marks its entry in view", async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.goto("/settings/notifications");
  const more = page.getByTestId("settings-more-below");
  await expect(more).toHaveText(/^\d+ more below$/);
  // Each press goes to the next group out of view, so fewer are left, down to the last entry.
  const left = async () => ((await more.count()) ? parseInt(await more.innerText(), 10) : 0);
  const before = await left();
  await more.click();
  await expect.poll(left).toBeLessThan(before);
  const last = menu(page).getByRole("link", { name: "Webhooks" });
  await expect(async () => {
    if (await more.count()) await more.click({ timeout: 1000 });
    await expect(last).toBeInViewport({ timeout: 1000 });
  }).toPass();
  // A tab page marks its entry, and the entry is scrolled into view.
  await page.goto("/settings/deliveries");
  await expect(menu(page).getByRole("link", { name: "Webhooks" })).toHaveAttribute("aria-current", "page");
  await expect(menu(page).getByRole("link", { name: "Webhooks" })).toBeInViewport();
});

test("390 wide: Settings is a list, each button says where it goes, and the list goes back to where you were", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.goto("/navigator");
  await remembered(page, "/navigator");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  const back = page.getByTestId("topbar-back");
  await expect(back).toHaveText("Navigator");
  await page.locator("main").getByRole("link", { name: /^Pull requests and plans/ }).click();
  await expect(page).toHaveURL(/\/settings\/workflow\/?$/);
  // From a settings page, up to the list by name.
  await expect(back).toHaveText("Settings");
  await expect(back).toHaveAttribute("aria-label", "Back to Settings");
  await back.click();
  await expect(page).toHaveURL(/\/settings\/?$/);
  await expect(back).toHaveText("Navigator");
  await back.click();
  await expect(page).toHaveURL(/\/navigator\/?$/);
  // Straight into a settings page from another page: back to that page, by name.
  await page.goto("/settings/voice");
  await expect(back).toHaveText("Navigator");
  // A tab page reached inside Settings goes up to its item.
  await page.getByRole("navigation", { name: "Instructions pages" }).getByRole("link", { name: "Rules" }).click();
  await expect(page).toHaveURL(/\/settings\/guardrails\/?$/);
  await expect(back).toHaveText("Instructions");
  // The Menu sheet carries the same way back.
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByTestId("settings-back")).toHaveText(/Back to Navigator/);
});

test("entries with more than one page show them as tabs, and a tab goes up to its entry on a phone", async ({ page }) => {
  await open(page);
  // Notifications, Pull requests and Security are entries of their own: no tab row.
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("settings-page-tabs")).toHaveCount(0);
  await expect(menu(page).getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page");
  await menu(page).getByRole("link", { name: /^Security/ }).click();
  await expect(page).toHaveURL(/\/settings\/security\/?$/);
  await expect(crumbs(page).getByTestId("breadcrumb-current")).toHaveText("Security");
  await page.goto("/settings/webhooks");
  await expect(page.getByRole("navigation", { name: "Webhooks pages" }).getByRole("link")).toHaveText(["Endpoints", "Deliveries"]);
  // A page with no siblings has no tab row.
  await page.goto("/settings/api-keys");
  await expect(page.getByTestId("settings-page-tabs")).toHaveCount(0);
  // Your account has two entries now, so its heading shows.
  await expect(menu(page).locator("#settings-nav-account")).not.toHaveClass(/sr-only/);
  await expect(menu(page).locator("#settings-nav-team")).not.toHaveClass(/sr-only/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/webhooks");
  await page.getByRole("navigation", { name: "Webhooks pages" }).getByRole("link", { name: "Deliveries" }).click();
  await expect(page).toHaveURL(/\/settings\/deliveries\/?$/);
  await expect(page.getByTestId("topbar-back")).toHaveText("Webhooks");
});

test("what moved out of Settings lives where it is used, and the old addresses still work", async ({ page }) => {
  await open(page);
  // Skills is a tab of Knowledge, not a Settings page.
  await page.goto("/skills");
  await expect(page.getByTestId("main-nav")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Knowledge pages" }).getByRole("link", { name: "Skills" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("settings-nav")).toHaveCount(0);
  // Alert routes is a tab of Logs, beside Alerts.
  await page.goto("/alerts/routes");
  await expect(page.getByRole("heading", { level: 1, name: "Alert routes" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Logs pages" }).getByRole("link", { name: "Alert routes" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("settings-nav")).toHaveCount(0);
  // Old addresses go to the new place, keeping the query.
  await page.goto("/settings/alerts/?topic=prod-alarms");
  await expect(page).toHaveURL(/\/alerts\/routes\/?\?topic=prod-alarms$/);
  await page.goto("/connections");
  await expect(page).toHaveURL(/\/settings\/integrations\/?#mcp-servers$/);
  await expect(page.getByRole("heading", { level: 1, name: "Integrations" })).toBeVisible();
  await page.goto("/settings/connected-apps");
  await expect(page).toHaveURL(/\/connect\/?#connect-mine$/);
  // The account menu leads to your own pages and your AI tools.
  await page.goto("/settings/team");
  await page.getByTestId("account-button").click();
  const items = page.getByRole("menu", { name: "Account" }).getByRole("menuitem");
  await expect(items).toHaveText(["Notifications", "Pull requests", "Security", "Your AI tools", "All settings", "Sign out"]);
});

test("a row cut off by the window's bottom counts as below, and the page you are on is never under the line", async ({ page }) => {
  await open(page);
  // A monthly limit puts the usage card in the sidebar's footer, leaving the menu less room.
  await page.route((u) => u.pathname === "/api/usage", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ month: "2026-12", total_tokens: 2_700_000, tokens_in: 2_000_000, tokens_out: 700_000, total_runs: 40, max_tokens: 40_000_000 }) }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("sidebar-token-meter")).toBeVisible();
  const more = page.getByTestId("settings-more-below");
  const last = menu(page).getByRole("link", { name: "Webhooks" });
  // Either the last entry is wholly in view, or the menu says something is below.
  await expect
    .poll(async () => {
      const box = await last.boundingBox();
      const area = await page.getByTestId("settings-nav").locator("xpath=ancestor::*[@data-scroll-fade][1]").boundingBox().catch(() => null);
      return (await more.count()) > 0 || (!!box && !!area && box.y + box.height <= area.y + area.height - 16);
    })
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/settings/webhooks");
  await expect(last).toHaveAttribute("aria-current", "page");
  await expect
    .poll(async () => {
      const box = await last.boundingBox();
      const line = (await more.count()) > 0 ? await more.boundingBox() : null;
      return !!box && (!line || box.y + box.height <= line.y + 1);
    })
    .toBe(true);
});

