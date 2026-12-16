import { test, type Page } from "@playwright/test";
import { mockGaps } from "./voyages-gaps-data";
import { VOYAGE_ID } from "./voyages-page-data";

// Pictures of the scope review and the drop question, at 1440 and on a
// phone, from invented data. Only runs with VOYAGES_SHOTS_DIR set.

const DIR = process.env.VOYAGES_SHOTS_DIR;
test.skip(!DIR, "VOYAGES_SHOTS_DIR not set");

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;
type Size = keyof typeof SIZES;

async function shot(page: Page, name: string, size: Size) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${DIR}/${name}-${size}-dark.png` });
}

for (const size of Object.keys(SIZES) as Size[]) {
  test.describe(size, () => {
    test.use({ viewport: SIZES[size], deviceScaleFactor: size === "phone" ? 2 : 1 });

    test("scope review", async ({ page }) => {
      await mockGaps(page);
      await page.goto(`/voyages/detail?id=${VOYAGE_ID}`);
      await page.locator('[data-testid="need"][data-kind="scope_proposal"]').getByTestId("review-proposal").click();
      await page.getByTestId("scope-review").getByTestId("proposal").first().waitFor();
      await shot(page, "17-scope-review", size);
      await page.getByTestId("scope-review").locator('[data-item="t524"]').getByTestId("accept-one").click();
      await page.getByTestId("proposal-state").first().waitFor();
      await shot(page, "17b-scope-review-one-added", size);
    });

    test("needs-you card", async ({ page }) => {
      await mockGaps(page);
      await page.goto(`/voyages/detail?id=${VOYAGE_ID}`);
      const card = page.locator('[data-testid="need"][data-kind="scope_proposal"]');
      await card.scrollIntoViewIfNeeded();
      await shot(page, "17c-scope-needs-card", size);
    });

    test("drop question", async ({ page }) => {
      await mockGaps(page);
      await page.goto(`/voyages/detail?id=${VOYAGE_ID}`);
      const risks = page.getByTestId(size === "phone" ? "phone-risks" : "rail-risks");
      await risks.locator('[data-kind="spec_removed"]').getByTestId("risk-action").click();
      await page.getByRole("alertdialog").waitFor();
      await shot(page, "18-risk-drop-confirm", size);
    });
  });
}
