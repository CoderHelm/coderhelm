import { expect, test } from "@playwright/test";
import { mockSignIn, msAppSetup, noSidewaysScroll } from "./sign-in-pages-mock";

// Settings, Sign-in rules, Microsoft Entra: the team's own Entra app, set up
// exactly like Okta. The redirect URI to copy, the tenant, client ID and
// secret, Test sign-in, then Save within the hour. The secret goes to the API
// once and never comes back to the page. Every value is invented.

const TENANT = "11111111-2222-3333-4444-555555555555";
const CLIENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const SECRET = "Inv~ented.Secret-Value_0123456789";
// Screenshots for a person to look at, only when asked for (E2E_SHOTS_DIR).
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

for (const width of [1440, 390]) {
  test(`at ${width}px: the redirect to copy, Test sign-in, then Save, and the secret never comes back`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    const state = await mockSignIn(page);
    await page.goto("/settings/sign-in/microsoft");
    const section = page.getByTestId("microsoft-app-settings");
    await expect(section.getByTestId("microsoft-app-redirect")).toHaveText("http://localhost:3111/auth/microsoft/callback");
    await expect(section.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect(section.getByTestId("microsoft-app-fallback")).toHaveText("Microsoft sign-in uses CoderHelm's app until you save yours.");
    await expect(section.getByText("Kept encrypted. Never shown again.")).toBeVisible();
    await expect(section.getByRole("button", { name: "Save and turn on" })).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Test sign-in" })).toBeDisabled();
    await noSidewaysScroll(page);

    await section.getByLabel("Directory (tenant) ID").fill(TENANT);
    await section.getByLabel("Client ID").fill(CLIENT);
    await section.getByLabel("Client secret").fill(SECRET);
    await section.getByRole("button", { name: "Test sign-in" }).click();
    await expect(page.getByRole("heading", { name: "Microsoft test sign-in" })).toBeVisible();
    expect(state.appTests).toEqual([{ tenant: TENANT, client_id: CLIENT, client_secret: SECRET }]);

    // Microsoft sends the owner back here with the outcome.
    state.msApp = { ...state.msApp, draft: msAppSetup({ tested_at: "2026-12-15T09:05:00Z", tested_email: "owner@example.org" }) };
    await page.goto("/settings/sign-in/microsoft?microsoft_app_test=passed#app");
    await expect(section.getByTestId("microsoft-app-test-passed")).toHaveText("Test sign-in passed as owner@example.org. Save within the hour to use this app.");
    // The secret is never shown again; an empty box keeps it.
    await expect(section.getByLabel("Client secret")).toHaveValue("");
    await expect(section.getByText("Saved, and never shown again. Leave empty to keep it while the tenant and Client ID stay the same.")).toBeVisible();
    await expect(section.getByLabel("Directory (tenant) ID")).toHaveValue(TENANT);
    if (width === 1440) await shot(page, "microsoft-app-tested");
    await section.getByRole("button", { name: "Save and turn on" }).click();
    // The save names the draft the owner looked at.
    await expect.poll(() => state.appSaves).toEqual([{ tenant: TENANT, client_id: CLIENT, updated_at: "2026-12-15T09:00:00Z" }]);
    await expect(section.getByTestId("microsoft-app-live")).toContainText(`Uses your app: ${CLIENT} in ${TENANT}`);
    await expect(page.getByTestId("microsoft-tenant")).toContainText("Your Microsoft Entra app redirects to");
    expect(await page.content()).not.toContain(SECRET);
    await noSidewaysScroll(page);
    await shot(page, `microsoft-app-saved-${width}`);

    // Removing asks first and says what Microsoft sign-in falls back to.
    await section.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Microsoft sign-in goes back to the install's own app.")).toBeVisible();
    await page.getByRole("button", { name: "Remove", exact: true }).last().click();
    await expect.poll(() => state.appRemoves).toBe(1);
    await expect(section.getByTestId("microsoft-app-live")).toHaveCount(0);
  });
}

test("a failed test reads as one sentence, and the draft's values come back with the secret kept", async ({ page }) => {
  const state = await mockSignIn(page, { msApp: { live: null, draft: msAppSetup() } });
  await page.goto("/settings/sign-in/microsoft?microsoft_app_test=failed&reason=token_exchange#app");
  const section = page.getByTestId("microsoft-app-settings");
  await expect(section.getByTestId("microsoft-app-test-failed")).toHaveText(
    "Microsoft didn't accept the client ID and secret. Check both, that the secret hasn't expired, and that the app's redirect URI is the address above.",
  );
  await expect(section.getByRole("button", { name: "Save and turn on" })).toHaveCount(0);
  await expect(section.getByLabel("Client ID")).toHaveValue(CLIENT);
  await section.getByRole("button", { name: "Test sign-in" }).click();
  await expect(page.getByRole("heading", { name: "Microsoft test sign-in" })).toBeVisible();
  // An empty secret box sends no secret: the saved one is kept.
  expect(state.appTests).toHaveLength(1);
  expect(state.appTests[0]).not.toHaveProperty("client_secret");
  // Discarding the draft clears the form back to the live app (none here).
  await page.goto("/settings/sign-in/microsoft#app");
  await section.getByRole("button", { name: "Discard changes" }).click();
  await expect(section.getByRole("button", { name: "Discard changes" })).toHaveCount(0);
});

test("self-hosted with no app anywhere: the app form comes first and the tenant waits for it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await mockSignIn(page, { selfHosted: true, microsoftAvailable: false });
  await page.goto("/settings/sign-in/microsoft");
  const section = page.getByTestId("microsoft-app-settings");
  await expect(section.getByTestId("microsoft-app-fallback")).toHaveText("No Microsoft app yet: Microsoft sign-in is off until you save yours.");
  await expect(section.getByText("Or organizations, for an app any work or school account may use.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("microsoft-unavailable")).toContainText("Add your Microsoft Entra app first");
  await noSidewaysScroll(page);
  await shot(page, "microsoft-app-selfhosted-empty");
});

test("dark: the saved app reads clearly", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await mockSignIn(page, { msApp: { live: msAppSetup({ tested_at: "2026-12-15T09:05:00Z", tested_email: "owner@example.org" }), draft: null } });
  await page.goto("/settings/sign-in/microsoft");
  await expect(page.getByTestId("microsoft-app-live")).toBeVisible();
  await shot(page, "microsoft-app-saved-dark");
});
