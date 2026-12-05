import { expect, test, type Locator, type Page } from "@playwright/test";
import { NAV_SECTIONS, PHONE_BAR_KEYS, phoneBar } from "../src/lib/nav";
import { mockWideApi } from "./wide-data";

// The dashboard on a phone. Every page a menu item opens is drawn at 375px
// (and 320px, WCAG's reflow width) with the wide data (records full of long,
// unbroken strings), and fails when:
//   - the page scrolls sideways,
//   - a navigation target (the bottom bar, the top bar, a page's tabs, every
//     row of the Menu sheet) is smaller than 44 by 44px,
//   - a field is drawn under 16px, so Safari on iOS would zoom into it.
// The failure names each offender with its size.

const MIN = 44;

/** Every page reachable from the main menu, once. */
const ROUTES = [...new Set(NAV_SECTIONS.flatMap((s) => s.pages.map((p) => p.href)))];

async function hideDevOverlay(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    });
  });
}

/** Visible links and buttons inside `scope` smaller than 44px either way, as "WxH name". */
async function smallTargets(scope: Locator): Promise<string[]> {
  return scope.evaluateAll((roots, min) => {
    const out: string[] = [];
    for (const root of roots) {
      for (const el of Array.from(root.querySelectorAll<HTMLElement>("a[href], button, [role=button], select, input:not([type=hidden])"))) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || cs.visibility === "hidden") continue;
        if (r.width < min - 0.5 || r.height < min - 0.5) {
          const name = (el.getAttribute("aria-label") || el.innerText || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
          out.push(`${Math.round(r.width)}x${Math.round(r.height)} "${name}"`);
        }
      }
    }
    return out;
  }, MIN);
}

async function sidewaysBy(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test.describe.configure({ mode: "parallel" });

for (const route of ROUTES) {
  test(`phone: ${route} reflows, and its navigation is thumb-sized`, async ({ page }) => {
    await mockWideApi(page);
    await hideDevOverlay(page);
    const problems: string[] = [];

    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(route);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await expect(page.getByTestId("phone-bar")).toBeVisible();
      await page.waitForTimeout(250);
      const over = await sidewaysBy(page);
      if (over > 0) problems.push(`${route} at ${width}px scrolls sideways by ${over}px`);
    }

    // At 375px: the bar, the top bar and the page's tabs.
    for (const [name, scope] of [
      ["bottom bar", page.getByTestId("phone-bar")],
      ["top bar", page.getByTestId("topbar")],
      ["page tabs", page.getByTestId("section-tabs").or(page.getByTestId("settings-page-tabs"))],
    ] as const) {
      for (const s of await smallTargets(scope)) problems.push(`${name}: ${s}`);
    }
    // One destination in the bar is current, or Menu is (its page is in the sheet).
    const current = page.getByTestId("phone-bar").locator('[aria-current="page"], [aria-current="true"]');
    await expect(current, `${route}: the bottom bar marks where you are`).toHaveCount(1);

    // Fields are at least 16px, so iOS does not zoom on focus.
    const smallFields = await page.locator("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea").evaluateAll((els) =>
      els
        .filter((el) => (el as HTMLElement).offsetParent !== null && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => `${el.tagName.toLowerCase()}[${el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.id}] ${getComputedStyle(el).fontSize}`),
    );
    for (const f of smallFields) problems.push(`field under 16px: ${f}`);

    // The Menu sheet: every row, the team switcher, help and sign out.
    await page.getByRole("button", { name: "Menu" }).click();
    const sheet = page.getByRole("dialog", { name: "Menu" });
    await expect(sheet).toBeVisible();
    for (const s of await smallTargets(sheet)) problems.push(`Menu sheet: ${s}`);
    const box = await sheet.boundingBox();
    if (!box || box.width < 375 - 0.5) problems.push(`Menu sheet is ${box?.width ?? 0}px wide, not the whole screen`);

    expect(problems.join("\n"), `${route} on a phone`).toBe("");
  });
}

test("phone: the bottom bar holds Runs, PRs, Review and Chat, then Menu; the current page is marked", async ({ page }) => {
  await mockWideApi(page);
  await hideDevOverlay(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/reviewer/stale");
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.getByRole("link")).toHaveText(["Runs", "PRs", "Review", "Chat"]);
  await expect(bar.getByRole("link", { name: "Review" })).toHaveAttribute("aria-current", "page");
  // Security moved into the Menu sheet, its count still said, not only drawn.
  await page.getByRole("button", { name: /^Menu/ }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: /^Security/ })).toHaveAccessibleName(/2 urgent security findings/);
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Close" }).click();
  // A page only in the sheet marks Menu.
  await page.goto("/analytics");
  await expect(page.getByRole("button", { name: /^Menu/ })).toHaveAttribute("aria-current", "true");
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(0);
  // The bar sits at the bottom of the screen.
  const box = await page.getByTestId("phone-bar").boundingBox();
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(740);
  // Wider screens keep the sidebar and no bar.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId("phone-bar")).toBeHidden();
  await expect(page.getByTestId("main-nav")).toBeVisible();
});

test("phone: the Menu sheet works from the keyboard and gives focus back", async ({ page }) => {
  await mockWideApi(page);
  await hideDevOverlay(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: /^Menu/ });
  await menu.focus();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await expect(sheet).toBeVisible();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  // Focus is inside the sheet and stays there.
  await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
  await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // The current destination is marked in the sheet too.
  await expect(sheet.getByTestId("main-nav").getByRole("link", { name: "Runs", exact: true })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
  // A row goes where it says and closes the sheet.
  await menu.click();
  await sheet.getByRole("link", { name: "Plans", exact: true }).click();
  await expect(page).toHaveURL(/\/plans\/?$/);
  await expect(sheet).toBeHidden();
  // Close is a large button with its name.
  await menu.click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
});

test("phone: the team switcher in the Menu sheet lists every team in rows a thumb can hit", async ({ page }) => {
  await mockWideApi(page);
  await hideDevOverlay(page);
  await page.route("**/api/teams", (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        teams: [
          { team_id: "t_1", org: "example-org", status: "active", current: true },
          { team_id: "t_2", org: "sample-team", status: "active", current: false },
        ],
      }),
    }),
  );
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Menu/ }).click();
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await sheet.getByRole("button", { name: /Switch team/ }).click();
  const rows = sheet.getByRole("button", { name: /(example-org|sample-team)$/ });
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN);
  await expect(sheet.getByRole("button", { name: /example-org$/ })).toHaveAttribute("aria-current", "true");
});

test("phone: the bar keeps a place for Pull requests", () => {
  // The kept place is in the bar's order, second, after Runs.
  expect(PHONE_BAR_KEYS[1]).toBe("pull-requests");
  const visible = NAV_SECTIONS.map((section) => ({ section, href: section.pages[0].href }));
  // Pull requests is a destination now: it is in the bar and Security moves into the Menu sheet.
  expect(phoneBar(visible).map((x) => x.section.key)).toEqual(["runs", "pull-requests", "reviews", "chat"]);
  // Someone who can't open Pull requests gets Runs, Code review, Chat and Security.
  const without = visible.filter((x) => x.section.key !== "pull-requests");
  expect(phoneBar(without).map((x) => x.section.key)).toEqual(["runs", "reviews", "chat", "security"]);
});
