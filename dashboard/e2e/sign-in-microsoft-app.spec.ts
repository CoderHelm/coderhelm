import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockSignIn, msAppSetup, noSidewaysScroll } from "./sign-in-pages-mock";

// Settings, Sign-in rules, Microsoft Entra as one flow: "Your Microsoft Entra
// app (optional)", then "Require Microsoft for this team". The tenant is asked
// once and there is one Test sign-in on the page, wherever it sits. The secret
// goes to the API once and never comes back. Every value is invented.

const TENANT = "11111111-2222-3333-4444-555555555555";
const CLIENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const SECRET = "Inv~ented.Secret-Value_0123456789";

// Screenshots for a person to look at, only when asked for (E2E_SHOTS_DIR):
// the window as a person sees it, scrolled to the part named.
const SHOTS = process.env.E2E_SHOTS_DIR;
async function shot(page: Page, name: string, at?: Locator) {
  if (!SHOTS) return;
  // Clear of the sticky header, as a person scrolling there would see it.
  if (at)
    await at.evaluate((el) => {
      (el as HTMLElement).style.scrollMarginTop = "72px";
      el.scrollIntoView({ block: "start" });
    });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const testButtons = (page: Page) => page.getByRole("button", { name: "Test sign-in" });

for (const width of [1440, 390]) {
  test(`at ${width}px: one tenant, one Test sign-in, then Save, and the secret never comes back`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    const state = await mockSignIn(page);
    await page.goto("/settings/sign-in/microsoft");
    const appCard = page.getByTestId("microsoft-app-settings");
    const tenantCard = page.getByTestId("microsoft-tenant");
    await expect(appCard.getByTestId("microsoft-app-redirect")).toHaveText("http://localhost:3111/auth/microsoft/callback");
    await expect(appCard.getByTestId("microsoft-app-fallback")).toHaveText("Uses CoderHelm's app until you save yours.");
    await expect(appCard.getByText("Kept encrypted. Never shown again.")).toBeVisible();
    // No app yet: the tenant and its test live in the Require card.
    await expect(page.getByLabel("Tenant ID")).toHaveCount(1);
    await expect(tenantCard.getByLabel("Tenant ID")).toHaveValue(TENANT);
    await expect(testButtons(page)).toHaveCount(1);
    await expect(tenantCard.getByTestId("linked-count-microsoft")).toContainText("1 of 8 members have linked");
    await noSidewaysScroll(page);

    // Adding an app moves the one tenant field up; the Require card shows it read-only.
    await appCard.getByLabel("Client ID").fill(CLIENT);
    await expect(appCard.getByLabel("Tenant ID")).toHaveValue(TENANT);
    await expect(page.getByLabel("Tenant ID")).toHaveCount(1);
    await expect(tenantCard.getByTestId("microsoft-tenant-shared")).toContainText(TENANT);
    await expect(testButtons(page)).toHaveCount(1);
    await appCard.getByLabel("Client secret").fill(SECRET);
    await testButtons(page).click();
    await expect(page.getByRole("heading", { name: "Microsoft test sign-in" })).toBeVisible();
    expect(state.appTests).toEqual([{ tenant: TENANT, client_id: CLIENT, client_secret: SECRET, with_tenant: false }]);

    // Microsoft sends the owner back here with the outcome.
    state.msApp = { ...state.msApp, draft: msAppSetup({ tested_at: "2026-12-15T09:05:00Z", tested_email: "owner@example.org" }) };
    await page.goto("/settings/sign-in/microsoft?microsoft_app_test=passed#app");
    await expect(appCard.getByTestId("microsoft-app-test-passed")).toHaveText("Test sign-in passed as owner@example.org. Save within the hour to use this app.");
    await expect(appCard.getByLabel("Client secret")).toHaveValue("");
    await expect(appCard.getByText("Saved, and never shown again. Leave empty to keep it while the tenant and Client ID stay the same.")).toBeVisible();
    await expect(testButtons(page)).toHaveCount(1);
    await appCard.getByRole("button", { name: "Save and turn on" }).click();
    await expect.poll(() => state.appSaves).toEqual([{ tenant: TENANT, client_id: CLIENT, updated_at: "2026-12-15T09:00:00Z" }]);

    // The status line: short, whole value on hover and Copy, no Remove under it.
    const live = appCard.getByTestId("microsoft-app-live");
    await expect(live).toHaveText("Uses your app · Client ID aaaa…eeee");
    await expect(live.locator("[title]")).toHaveAttribute("title", CLIENT);
    await expect(appCard.getByTestId("microsoft-app-status").getByRole("button", { name: /Remove/ })).toHaveCount(0);
    await expect(appCard.getByRole("button", { name: "Remove app" })).toBeVisible();
    await expect(testButtons(page)).toHaveCount(1);
    expect(await page.content()).not.toContain(SECRET);
    await noSidewaysScroll(page);

    // Edit beside the read-only tenant goes to the one field.
    await tenantCard.getByRole("button", { name: "Edit" }).click();
    await expect(appCard.getByLabel("Tenant ID")).toBeFocused();

    // Removing asks first and says what Microsoft sign-in falls back to.
    await appCard.getByRole("button", { name: "Remove app" }).click();
    await expect(page.getByText("Microsoft sign-in goes back to the install's own app.")).toBeVisible();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect.poll(() => state.appRemoves).toBe(1);
    await expect(appCard.getByTestId("microsoft-app-live")).toHaveCount(0);
  });
}

test("a changed tenant is written to both, and an empty secret box sends no secret", async ({ page }) => {
  const state = await mockSignIn(page, { msApp: { live: msAppSetup(), draft: null } });
  await page.goto("/settings/sign-in/microsoft?microsoft_app_test=failed&reason=token_exchange#app");
  const appCard = page.getByTestId("microsoft-app-settings");
  await expect(appCard.getByTestId("microsoft-app-test-failed")).toHaveText(
    "Microsoft didn't accept the client ID and secret. Check both, that the secret hasn't expired, and that the app's redirect URI is the address above.",
  );
  await appCard.getByLabel("Tenant ID").fill("99999999-2222-3333-4444-555555555555");
  await testButtons(page).click();
  await expect(page.getByRole("heading", { name: "Microsoft test sign-in" })).toBeVisible();
  expect(state.appTests).toEqual([{ tenant: "99999999-2222-3333-4444-555555555555", client_id: CLIENT, with_tenant: true }]);
});

test("self-hosted with no app anywhere: the app card asks for everything, the Require card waits", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockSignIn(page, { selfHosted: true, microsoftAvailable: false });
  await page.goto("/settings/sign-in/microsoft");
  const appCard = page.getByTestId("microsoft-app-settings");
  await expect(appCard.getByTestId("microsoft-app-fallback")).toHaveText("No Microsoft app yet: Microsoft sign-in is off until you save yours.");
  await expect(appCard.getByLabel("Tenant ID")).toBeVisible();
  await expect(appCard.getByText("Or organizations, for an app any work or school account may use.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("microsoft-unavailable")).toContainText("Add your Microsoft Entra app first");
  await expect(testButtons(page)).toHaveCount(1);
  await noSidewaysScroll(page);
});

// The dashboard has one (dark) color scheme for now (DESIGN.md): light asks
// for the same page, kept so a light theme gets its shots the day it lands.
for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`${scheme} at ${width}px: the saved app and the Require card read clearly`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await mockSignIn(page, { msApp: { live: msAppSetup({ tested_at: "2026-12-15T09:05:00Z", tested_email: "owner@example.org" }), draft: null } });
      await page.goto("/settings/sign-in/microsoft");
      await expect(page.getByTestId("microsoft-app-live")).toBeVisible();
      await expect(testButtons(page)).toHaveCount(1);
      await noSidewaysScroll(page);
      await shot(page, `microsoft-app-${width}-${scheme}`, page.locator("#app"));
      await shot(page, `microsoft-require-${width}-${scheme}`, page.locator("#microsoft"));
    });
  }
}
