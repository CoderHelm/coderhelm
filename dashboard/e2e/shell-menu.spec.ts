import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockWideApi } from "./wide-data";
import { SAMPLE_QUERY } from "./wide-data/addresses";

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
}

// The shell after the UX audit: a short main menu with one Settings entry,
// Settings' own list of pages, tabs for destinations with several pages, the
// three token meters with their names, and one banner at a time.

test("the main menu is a few short groups, with Setup and Settings pinned by Help", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/");
  const main = page.getByTestId("main-nav");
  // Plugins shows only while the team's plugins flag is on (the wide data turns it on).
  // toHaveText waits for the menu to render; a one-time read can run before it does.
  // Security carries the count of its open P0 and P1 findings (two in the wide data).
  await expect(main.getByRole("link")).toHaveText([/^For you/, "Navigator", "Chat", "Runs", "Pull requests", "Plans", "Voyages", /^Your (machine|Mac)/, "Plugins", "Code review", /^Security2 urgent security findings$/, "Logs", "App map", "Knowledge", "Insights"]);
  // Each group but the first has a small label, which folds it.
  await expect(main.getByRole("button")).toHaveText(["Work", "Quality", "Know your app"]);
  await expect(main.getByTestId("nav-group-work").getByRole("link")).toHaveText(["Runs", "Pull requests", "Plans", "Voyages", /^Your (machine|Mac)/, "Plugins"]);
  await expect(main.getByTestId("nav-group-quality").getByRole("link")).toHaveText(["Code review", /^Security/, "Logs"]);
  await expect(main.getByTestId("nav-group-know").getByRole("link")).toHaveText(["App map", "Knowledge", "Insights"]);
  // Setup and Settings sit at the foot, right above Help.
  await expect(page.getByTestId("main-nav-pinned").getByRole("link")).toHaveText([/^Setup3 things to set up$/, "Settings"]);
  await expect(main.getByRole("link", { name: "Runs", exact: true })).toHaveAttribute("aria-current", "page");
  // "Brain" is never a word people see in the menu.
  await expect(page.getByRole("navigation", { name: "Main" })).not.toContainText("Brain");
  // Help is one menu.
  await page.getByTestId("nav-help").click();
  const menu = page.getByRole("menu", { name: "Help" });
  await expect(menu.getByRole("menuitem")).toHaveText([/Get help/, /Report an issue/, /Contact us/]);
});

test("every menu destination has its own icon, all one size and stroke", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(page.getByTestId("main-nav").getByRole("link", { name: "Runs", exact: true })).toBeVisible();
  // Only the rows on screen (on a computer the pinned rows' phone copy is hidden).
  const icons = await nav.locator('[data-testid="main-nav"] a svg, [data-testid="main-nav-pinned"] a svg').evaluateAll((svgs) =>
    svgs.filter((svg) => (svg as SVGElement).getBoundingClientRect().width > 0).map((svg) => ({ label: svg.closest("a")?.textContent?.trim() ?? "", shape: svg.innerHTML, size: `${svg.getAttribute("width")}x${svg.getAttribute("height")}`, stroke: svg.getAttribute("stroke-width") })),
  );
  expect(icons.length).toBeGreaterThanOrEqual(16);
  const shapes = new Map<string, string>();
  for (const i of icons) {
    expect(shapes.get(i.shape), `${i.label} shares an icon with ${shapes.get(i.shape)}`).toBeUndefined();
    shapes.set(i.shape, i.label);
  }
  expect(new Set(icons.map((i) => i.size))).toEqual(new Set(["16x16"]));
  expect(new Set(icons.map((i) => i.stroke))).toEqual(new Set(["1.5"]));
});

test("a group folds from its label, stays folded after a reload, and still shows the page you are on", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/");
  const main = page.getByTestId("main-nav");
  const quality = main.getByRole("button", { name: "Quality" });
  await expect(quality).toHaveAttribute("aria-expanded", "true");
  await quality.click();
  await expect(quality).toHaveAttribute("aria-expanded", "false");
  await expect(main.getByTestId("nav-group-quality").getByRole("link")).toHaveCount(0);
  await page.reload();
  await expect(main.getByRole("button", { name: "Quality" })).toHaveAttribute("aria-expanded", "false");
  await expect(main.getByRole("link", { name: "Code review", exact: true })).toHaveCount(0);
  // On a page of a folded group, its row stays, marked.
  await page.goto("/logs");
  await expect(main.getByTestId("nav-group-quality").getByRole("link")).toHaveText(["Logs"]);
  await expect(main.getByRole("link", { name: "Logs", exact: true })).toHaveAttribute("aria-current", "page");
  await main.getByRole("button", { name: "Quality" }).click();
  await expect(main.getByTestId("nav-group-quality").getByRole("link")).toHaveText(["Code review", /^Security/, "Logs"]);
});

test("the sidebar keeps the three token meters, named, with when they reset", async ({ page }) => {
  // A window tall enough that the usage card starts open (a short one folds it to its line).
  await page.setViewportSize({ width: 1280, height: 1000 });
  await mockWideApi(page);
  await page.goto("/");
  const meter = page.getByTestId("sidebar-token-meter");
  await expect(meter).toContainText("Usage this month");
  await expect(meter).toContainText(/[A-Z][a-z]{2} 1(?!\d)/);
  await expect(meter.getByTestId("token-meter-new_tokens")).toContainText("New tokens");
  await expect(meter.getByTestId("token-meter-cache_read")).toContainText("Cache read");
  await expect(meter.getByTestId("token-meter-cache_write")).toContainText("Cache write");
  await expect(meter.getByRole("link", { name: /Token usage this month/ })).toHaveAttribute("href", /\/settings\/budget\/?$/);
});

test("one banner at a time: the reached limit first, said plainly, with the rest behind a button", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/");
  const limit = page.getByTestId("token-limit-banner");
  await expect(limit).toContainText("This month's limit on cache writes is used up, so new runs are paused");
  // What waits is a button that says what it is, and opens it in place.
  const more = page.getByRole("button", { name: "1 more notice" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(limit.getByRole("link", { name: "Raise the limit" })).toBeVisible();
  // The site banner waits its turn instead of stacking above the page.
  await expect(page.getByTestId("site-banner")).toHaveCount(0);
  await more.click();
  await expect(page.getByTestId("site-banner")).toBeVisible();
  // On the Token limit page the banner doesn't send you to where you already are.
  await page.goto("/settings/budget");
  await expect(page.getByTestId("token-limit-banner").getByRole("link", { name: "Raise the limit" })).toHaveCount(0);
});

test("settings pages show Settings' own menu in place of the app's, and destinations with several pages show tabs", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/settings/security");
  const main = page.getByRole("navigation", { name: "Main" });
  const nav = main.getByRole("navigation", { name: "Settings" });
  // Security is an entry of its own, under Your account.
  await expect(nav.getByRole("link", { name: /^Security/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /^Integrations/ })).toBeVisible();
  // One column of navigation: the app's menu gives way, with a way back.
  await expect(page.getByTestId("main-nav")).toHaveCount(0);
  await expect(main.getByRole("link", { name: /Back to CoderHelm/ })).toHaveAttribute("href", "/");
  await expect(page.getByTestId("settings-content").getByRole("navigation", { name: "Settings" })).toHaveCount(0);
  // Data sources lives under Settings too.
  await page.goto("/data-sources");
  await expect(page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Data sources" })).toHaveAttribute("aria-current", "page");
  // Back to CoderHelm brings the app's menu back.
  await page.getByRole("link", { name: /Back to CoderHelm/ }).click();
  await expect(page.getByTestId("main-nav")).toBeVisible();

  await page.goto("/tests");
  const tabs = page.getByRole("navigation", { name: "Code review pages" });
  await expect(tabs.getByRole("link")).toHaveText(["Reviewer", "Stale PRs", "Risk", "Tests", "Releases"]);
  await expect(tabs.getByRole("link", { name: "Tests" })).toHaveAttribute("aria-current", "page");
  // An item's page underneath shows no tabs.
  await page.goto(`/runs/detail${SAMPLE_QUERY["/runs/detail"]}`);
  await expect(page.getByTestId("section-tabs")).toHaveCount(0);

  // On a phone, the menu drawer is the Settings menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" }).getByRole("navigation", { name: "Settings" });
  await drawer.getByRole("link", { name: "Members and roles" }).click();
  await expect(page).toHaveURL(/\/settings\/team\/?$/);
  await expect(page.getByRole("heading", { level: 1, name: "Members and roles" })).toBeVisible();
});

test("Logs is its own destination: the log analyzer and alerts as its two tabs, both found by the palette", async ({ page }) => {
  await mockWideApi(page);
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/logs");
    const tabs = page.getByRole("navigation", { name: "Logs pages" });
    await expect(tabs.getByRole("link")).toHaveText(["Logs", "Alerts", "Alert routes"]);
    await expect(tabs.getByRole("link", { name: "Logs" })).toHaveAttribute("aria-current", "page");
    if (width === 1440) {
      const main = page.getByTestId("main-nav");
      await expect(main.getByRole("link", { name: "Logs", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(main.getByRole("link", { name: "Logs", exact: true })).toHaveAttribute("href", /\/logs\/?$/);
    }
    await shot(page, `logs-tabs-${width}`);
  }

  // Alerts sits beside Logs now, not under Insights.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/alerts");
  await expect(page.getByRole("navigation", { name: "Logs pages" }).getByRole("link", { name: "Alerts" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("main-nav").getByRole("link", { name: "Logs", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto("/analytics");
  await expect(page.getByRole("navigation", { name: "Insights pages" }).getByRole("link", { name: "Alerts" })).toHaveCount(0);

  // The palette lists both pages under Logs.
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Search and commands" });
  await expect(palette).toBeVisible();
  for (const [query, href] of [["logs", /\/logs\/?$/], ["alerts", /\/alerts\/?$/]] as const) {
    await palette.getByRole("combobox").fill(query);
    const hit = palette.getByRole("group", { name: "Pages" }).getByRole("option", { name: new RegExp(`^${query}`, "i") }).first();
    await expect(hit).toBeVisible();
    await expect(hit).toContainText("Logs");
  }
  await palette.getByRole("group", { name: "Pages" }).getByRole("option", { name: /^Alerts/ }).first().click();
  await expect(page).toHaveURL(/\/alerts\/?$/);
});

test("the sidebar at 1440 and on a phone, with Logs after Code review", async ({ page }) => {
  await mockWideApi(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/logs");
  await expect(page.getByTestId("main-nav").getByRole("link", { name: "Logs", exact: true })).toBeVisible();
  await shot(page, "sidebar-logs-1440");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/logs");
  await page.getByRole("button", { name: "Menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer.getByRole("link", { name: "Logs", exact: true })).toBeVisible();
  await shot(page, "sidebar-logs-390");
});

test("Navigator's menu item shows a compass, not a flag", async ({ page }) => {
  await mockWideApi(page);
  await page.goto("/");
  const item = page.getByTestId("main-nav").getByRole("link", { name: "Navigator", exact: true });
  await expect(item).toBeVisible();
  const icon = item.locator("svg").first();
  // The compass: a ring and a needle.
  await expect(icon.locator("circle")).toHaveCount(1);
  await expect(icon.locator("path")).toHaveCount(1);
});
