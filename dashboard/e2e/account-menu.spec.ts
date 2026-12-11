import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";

// The person at the foot of the sidebar: one row (picture, name, one quiet
// line) that opens the account menu. SHOTS_DIR also writes screenshots.
const IMG = process.env.SHOTS_DIR ?? "";

const DANA = {
  user_id: "u_1",
  team_id: "t_1",
  github_login: "dortiz",
  name: "Dana Ortiz",
  email: "dana.ortiz-villanueva@example.com",
  avatar_url: "",
  role: "owner",
};

async function setup(page: Page, me: object = DANA) {
  await mockOverview(page);
  await page.addInitScript(() => {
    (window as unknown as { __CODERHELM_CONFIG__: object }).__CODERHELM_CONFIG__ = { version: "v0.8.22" };
  });
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(me) }),
  );
}

async function shot(page: Page, name: string) {
  if (!IMG) return;
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.screenshot({ path: `${IMG}/${name}.png` });
}

/** Each line of text in the row is one line high: nothing wraps. */
async function oneLine(el: Locator) {
  const { h, lh } = await el.evaluate((n) => ({ h: n.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(n).lineHeight) }));
  expect(h).toBeLessThanOrEqual(lh + 1);
}

test("1440: one row with the name and the login; the menu has the email, the version and Sign out", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page);
  await page.goto("/prs/overview/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const button = nav.getByRole("button", { name: /Account: Dana Ortiz/ });
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(button).toHaveAttribute("aria-haspopup", "menu");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByTestId("account-name")).toHaveText("Dana Ortiz");
  await expect(nav.getByTestId("account-sub")).toHaveText("@dortiz");
  await oneLine(nav.getByTestId("account-name"));
  await oneLine(nav.getByTestId("account-sub"));
  // Initials from the name, not the email.
  await expect(button.locator("span[aria-hidden]").first()).toHaveText("DO");
  // No sign-out icon and no version on the sidebar's face.
  await expect(nav.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect(page.getByTestId("install-version")).toHaveCount(0);
  await shot(page, "after-1440");

  await button.click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  // It opens above the row.
  const m = (await menu.boundingBox())!;
  const b = (await button.boundingBox())!;
  expect(m.y + m.height).toBeLessThanOrEqual(b.y);
  await expect(page.getByTestId("account-email")).toHaveText("dana.ortiz-villanueva@example.com");
  await expect(page.getByTestId("account-menu-header")).toContainText("GitHub @dortiz");
  await expect(page.getByTestId("install-version")).toHaveText("CoderHelm v0.8.22");
  await expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Security" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "All settings" })).toBeVisible();
  await shot(page, "after-1440-menu");

  // Escape closes it and focus goes back to the row.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  // From the keyboard: Enter opens it on the first item, arrows move, End reaches Sign out.
  await page.keyboard.press("Enter");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();

  // A menu item opens its page.
  await button.click();
  await menu.getByRole("menuitem", { name: "Security" }).click();
  await expect(page).toHaveURL(/\/settings\/security/);
});

test("very long name and no GitHub: the email is the second line, cut with an ellipsis, never wrapped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page, {
    ...DANA,
    github_login: null,
    name: "Maximiliana Fernández-Oyelaran de la Cruz",
    email: "maximiliana.fernandez-oyelaran.delacruz@engineering.example-company.com",
  });
  await page.goto("/prs/overview/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const name = nav.getByTestId("account-name");
  const sub = nav.getByTestId("account-sub");
  await expect(sub).toHaveText("maximiliana.fernandez-oyelaran.delacruz@engineering.example-company.com");
  await oneLine(name);
  await oneLine(sub);
  for (const el of [name, sub]) {
    const cut = await el.evaluate((n) => n.scrollWidth > n.clientWidth && getComputedStyle(n).textOverflow === "ellipsis");
    expect(cut).toBe(true);
  }
  const foot = (await nav.getByTestId("sidebar-footer").boundingBox())!;
  expect(foot.width).toBeLessThanOrEqual(225);
  await shot(page, "after-1440-long");
  await nav.getByTestId("account-button").click();
  await expect(page.getByTestId("account-email")).toHaveText("maximiliana.fernandez-oyelaran.delacruz@engineering.example-company.com");
  await shot(page, "after-1440-long-menu");
});

test("no name from sign-in: the email's first part, and its initials", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page, { ...DANA, name: null });
  await page.goto("/prs/overview/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByTestId("account-name")).toHaveText("dana.ortiz-villanueva");
  await expect(nav.getByTestId("account-button").locator("span[aria-hidden]").first()).toHaveText("DV");
});

test("390 wide: the row in the menu sheet opens the account menu; Escape closes only it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/prs/overview/");
  await page.getByRole("button", { name: "Menu" }).click();
  const sheet = page.getByRole("dialog", { name: "Menu" });
  const button = sheet.getByRole("button", { name: /Account: Dana Ortiz/ });
  await expect(button).toBeInViewport({ ratio: 1 });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await oneLine(sheet.getByTestId("account-name"));
  await shot(page, "after-390");

  await button.click();
  const menu = page.getByRole("menu", { name: "Account" });
  const signOut = menu.getByRole("menuitem", { name: "Sign out" });
  await expect(signOut).toBeInViewport({ ratio: 1 });
  expect((await signOut.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId("install-version")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, "after-390-menu");

  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(sheet).toBeVisible();
});
