import { expect, test, type Page } from "@playwright/test";
import { mockApi, type Role } from "./settings-mock";
import { searchSettings, SETTINGS_FINDS, SETTINGS_GROUPS, settingsGroupFor, settingsItemFor, settingsTrail } from "../src/components/settings-items";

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
    // No group of one: a lone page belongs in a neighbouring group.
    for (const g of SETTINGS_GROUPS) expect(g.items.filter((i) => !i.navUnder).length, g.label).toBeGreaterThan(1);
  });

  test("search matches the start of words, pages before the settings on them, and only what the person may open", () => {
    const all = () => true;
    const okta = searchSettings("okta", all);
    expect(okta[0]).toMatchObject({ label: "Sign-in rules", kind: "page" });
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
    expect(settingsTrail("/data-sources", [{ label: "Data sources" }]).map((c) => c.label)).toEqual(["Settings", "Integrations and data", "Data sources"]);
    expect(settingsTrail("/settings", [{ label: "Settings" }])).toEqual([{ label: "Settings" }]);
    expect(settingsTrail("/navigator", [{ label: "Navigator" }])).toEqual([{ label: "Navigator" }]);
  });
});

test("the current page is marked in the menu, and a tab page marks its item", async ({ page }) => {
  await open(page);
  await page.goto("/settings/workflow");
  const current = menu(page).getByRole("link", { name: "Workflow" });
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
  await expect(trail.getByRole("link", { name: "How CoderHelm works" })).toHaveAttribute("href", /^\/settings\/?#settings-group-automation$/);
  await expect(trail.getByTestId("breadcrumb-current")).toHaveText("Workflow");
  await page.goto("/data-sources");
  await expect(trail.getByRole("link", { name: "Integrations and data" })).toBeVisible();
  await trail.getByRole("link", { name: "Integrations and data" }).click();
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
  await page.getByTestId("main-nav").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/?$/);
  await menu(page).getByRole("link", { name: "Workflow" }).click();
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
  for (const name of ["Notifications", "Security", "Members and roles", "Repositories", "Token limit", "Integrations", "Alert routes"]) {
    // A page that needs attention says so after its name.
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) }), name).toBeVisible();
  }
  for (const name of ["API keys", "Sign-in rules", "Support access", "Workflow", "Instructions", "AI models", "Data sources", "Outgoing webhooks"]) {
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) }), name).toHaveCount(0);
  }
  await page.getByLabel("Find a setting").fill("okta");
  await expect(nav.getByText("No setting matches")).toBeVisible();
});

test("on a short window the menu says what is further down, and the current page is in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.goto("/settings/notifications");
  const more = page.getByTestId("settings-further-down");
  await expect(more).toContainText("Further down:");
  await expect(more).toContainText("Alerts and events");
  await more.click();
  await expect(menu(page).getByRole("link", { name: "Deliveries" })).toBeInViewport();
  await page.goto("/settings/deliveries");
  await expect(menu(page).getByRole("link", { name: "Deliveries" })).toBeInViewport();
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
  await page.locator("main").getByRole("link", { name: /^Workflow/ }).click();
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
