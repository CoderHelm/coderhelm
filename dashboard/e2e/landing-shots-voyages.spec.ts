import { expect, test } from "@playwright/test";
import { bottomOf, capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { EMPTY_LIST, mockVoyages } from "./voyages-data";
import { VOYAGE_ID, mockVoyage } from "./voyages-page-data";

// A voyage's page for coderhelm.com, from the made up data of
// voyages-page-data.ts (team acme, ACME tickets, Dana Ortiz and Sam Lee),
// and Voyages with no voyage yet (the docs' first-voyage.png) and New voyage
// shaped by a template, from voyages-data.ts.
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

test("voyages-empty: no voyage yet, an idea first, how it works and the templates", async ({ page }) => {
  await mockVoyages(page, { list: EMPTY_LIST });
  await page.goto("/voyages");
  await expect(page.getByTestId("first-voyage")).toBeVisible();
  await expect(page.getByTestId("templates").getByRole("link")).toHaveCount(3);
  await capture(page, "voyages-empty", undefined, (await bottomOf(page.getByTestId("templates"))) + 32);
});

test("voyage-template: New voyage shaped by a template, from an idea", async ({ page }) => {
  await mockVoyages(page, { list: EMPTY_LIST });
  await page.goto("/voyages/new?way=idea&template=new-endpoint-plus-ui");
  await expect(page.getByTestId("from-template")).toBeVisible();
  await capture(page, "voyage-template", undefined, (await bottomOf(page.getByTestId("idea-conversation"))) + 32);
});

test("voyage-breakdown: the milestones and items, one item open, before anything exists", async ({ page }) => {
  await mockVoyages(page);
  await page.goto("/voyages/new?id=v_saved");
  const row = page.locator('[data-testid="outline-item"][data-n="2.1"]');
  await row.getByTestId("item-title").click();
  await page.waitForTimeout(300);
  // Ends under milestone 2, the open item's own milestone.
  await capture(page, "voyage-breakdown", undefined, (await bottomOf(page.locator('[data-testid="outline-item"][data-n="2.4"]'))) + 24);
});

test("voyage-people: who owes a yes, who declined and what nobody has", async ({ page }) => {
  await mockVoyage(page, "assigning");
  await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=people`);
  await expect(page.getByTestId("people-tab")).toBeVisible();
  await capture(page, "voyage-people", undefined, (await bottomOf(page.getByTestId("people-rows"))) + 32);
});

test("voyage-give: giving the items nobody has to a teammate, on their machine", async ({ page }) => {
  // The panel fills the window's height: a shorter window leaves no empty space under its choices.
  await page.setViewportSize({ width: 1440, height: 960 });
  await mockVoyage(page, "assigning");
  await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=people`);
  await page.getByTestId("people-assign-nobody").click();
  const panel = page.getByTestId("assign-panel");
  await expect(panel).toBeVisible();
  await panel.locator('[data-testid="assign-person"][data-person="u_ana"]').click();
  await panel.getByTestId("how-machine").click();
  await expect(panel.getByTestId("assign-load")).toBeVisible();
  await capture(page, "voyage-give", undefined, page.viewportSize()!.height);
});
