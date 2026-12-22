import { test, expect, type Page } from "@playwright/test";
import { mockMachinePage, type Shape } from "./machine-page-data";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Your machine, the whole page, from the invented install in
// machine-page-data.ts (six repos under one org, nineteen suggestions from
// the person's Claude settings, nothing run yet, the token limit reached),
// and from a sparse and a heavy one. Dark, at 1440, 1280 and on a phone.
// Only runs with MACHINE_SHOTS_DIR set.

const DIR = process.env.MACHINE_SHOTS_DIR;
test.skip(!DIR, "MACHINE_SHOTS_DIR not set");

const SIZES = { d1440: { width: 1440, height: 900 }, d1280: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } } as const;
type Size = keyof typeof SIZES;

async function shot(page: Page, name: string, size: Size) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  if (size === "phone") {
    // The fixed tab bar sits where the screen ends: grow the screen to the page.
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: SIZES.phone.width, height: Math.max(SIZES.phone.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
    await page.setViewportSize(SIZES.phone);
    return;
  }
  await page.screenshot({ path: `${DIR}/${name}-${size}.png`, fullPage: true });
}

for (const size of Object.keys(SIZES) as Size[]) {
  for (const shape of ["real", "sparse", "heavy"] as Shape[]) {
    test(`your machine, ${shape}, ${size}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(SIZES[size]);
      await page.emulateMedia({ colorScheme: "dark" });
      await mockMachinePage(page, shape);
      await page.goto("/machine");
      await expect(page.getByTestId("control-centre")).toBeVisible();
      await shot(page, `machine-${shape}`, size);
      // The person's Claude settings opened: by tool, with what was left out.
      const review = page.getByTestId("can-do-review");
      if (DIR?.includes("after") && (await review.count())) {
        await review.click();
        await expect(page.getByTestId("can-do-by-tool")).toBeVisible();
        await page.getByTestId("what-runs-can-do").screenshot({ path: `${DIR}/machine-${shape}-review-${size}.png` });
      }
    });
  }
}

// The docs' picture of Repos (docs/public/images/local-runs/what-runs-can-do.png):
// the section alone at 2x, with the person's Claude settings opened.
test.describe("docs", () => {
  test.use({ viewport: { width: 1440, height: 3200 }, deviceScaleFactor: 2, colorScheme: "dark" });
  test("repos, review open", async ({ page }) => {
    await mockMachinePage(page);
    await page.goto("/machine");
    await page.getByTestId("can-do-review").click();
    await expect(page.getByTestId("can-do-by-tool")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await partPicture(page, page.getByTestId("what-runs-can-do"), `${DIR}/docs-what-runs-can-do.png`);
  });
});
