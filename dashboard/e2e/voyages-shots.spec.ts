import { test, type Page } from "@playwright/test";
import { EMPTY_LIST, breakdownVoyage, mockVoyages, type VoyageDb } from "./voyages-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// Pictures of the Voyages list and New voyage screens at 1440 and on a
// phone, from the invented data in voyages-data.ts, to compare with the
// mockups (the dashboard is dark only). Only runs with VOYAGES_SHOTS_DIR set.

const DIR = process.env.VOYAGES_SHOTS_DIR;
test.skip(!DIR, "VOYAGES_SHOTS_DIR not set");

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;
type Size = keyof typeof SIZES;

async function shot(page: Page, name: string, size: Size) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  if (size === "phone") {
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: SIZES.phone.width, height: Math.max(SIZES.phone.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-phone-dark.png` });
    await page.setViewportSize(SIZES.phone);
    return;
  }
  await page.screenshot({ path: `${DIR}/${name}-desktop-dark.png`, fullPage: true });
}

const SCREENS: { name: string; url: string; init?: Partial<VoyageDb>; then?: (page: Page) => Promise<void> }[] = [
  { name: "01-portfolio", url: "/voyages" },
  { name: "02-portfolio-empty", url: "/voyages", init: { list: EMPTY_LIST } },
  {
    name: "03-new-upload",
    url: "/voyages/new?id=v_draft",
    init: { voyages: { v_draft: { ...breakdownVoyage(), id: "v_draft", state: "describing", items: [] } } },
  },
  { name: "03b-new-idea", url: "/voyages/new?id=v_idea" },
  { name: "04-new-reading", url: "/voyages/new?id=v_reading" },
  { name: "04b-new-reading-repo-missing", url: "/voyages/new?id=v_missing" },
  { name: "15-spec-problems", url: "/voyages/new?id=v_problems" },
  {
    name: "05-breakdown-outline",
    url: "/voyages/new?id=v_saved",
    then: async (page) => {
      const row = page.locator('[data-testid="outline-item"][data-n="2.1"]');
      await row.getByTestId("item-check").check();
      await row.getByTestId("item-title").click();
    },
  },
  { name: "06-breakdown-order", url: "/voyages/new?id=v_saved&tab=order" },
  { name: "06b-breakdown-coverage", url: "/voyages/new?id=v_saved&tab=coverage" },
  { name: "07-create-jira", url: "/voyages/new?id=v_saved&step=create", then: async (page) => void (await page.getByTestId("create-step").waitFor()) },
  {
    name: "08-create-jira-partial",
    url: "/voyages/new?id=v_saved&step=create",
    init: { create: "partial" },
    then: async (page) => {
      await page.getByTestId("create-start").click();
      await page.getByTestId("create-partial").waitFor();
    },
  },
];

for (const size of Object.keys(SIZES) as Size[]) {
  test.describe(size, () => {
    test.use({ viewport: SIZES[size], deviceScaleFactor: size === "phone" ? 2 : 1 });
    for (const s of SCREENS) {
      test(s.name, async ({ page }) => {
        await mockVoyages(page, s.init);
        await page.goto(s.url);
        await page.getByTestId("page-header").waitFor();
        if (s.then) await s.then(page);
        await shot(page, s.name, size);
      });
    }
  });
}
