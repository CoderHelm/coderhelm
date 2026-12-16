import { expect, test } from "@playwright/test";
import { bottomOf, capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { VOYAGE_ID, mockVoyage } from "./voyages-page-data";

// A voyage's page for coderhelm.com, from the made up data of
// voyages-page-data.ts (team acme, ACME tickets, Dana Ortiz and Sam Lee).
// Only runs with LANDING_SHOTS_DIR set (see landing-shots-kit.ts); saved
// light and dark, from the top bar down to the end of the lanes.

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 1600 }, timezoneId: "America/New_York", locale: "en-US" });
test.beforeEach(async ({ page }) => prepare(page));

test("voyage: the forecast, what needs you and the lanes", async ({ page }) => {
  await mockVoyage(page);
  await page.goto(`/voyages/detail?id=${VOYAGE_ID}`);
  await expect(page.getByTestId("forecast-card").first()).toBeVisible();
  await expect(page.getByTestId("lane").first()).toBeVisible();
  const end = await page.getByTestId("lane").evaluateAll((els) => Math.max(...els.map((el) => el.getBoundingClientRect().bottom + window.scrollY)));
  await capture(page, "voyage", undefined, Math.max(end, await bottomOf(page.getByTestId("lane"))) + 24);
});
