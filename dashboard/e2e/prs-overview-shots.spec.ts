import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockOverview } from "./prs-overview-mock";
import type { Scenario } from "./prs-overview-data";

// Screenshots of the Pull requests overview, first screen and whole page, at
// 1440, 1024 and 390 wide. Written only when E2E_SHOTS_DIR is set; the checks
// are in prs-overview.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;
const SIZES = { 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 }, 390: { width: 390, height: 844 } } as const;

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(DIR!, `${name}-first.png`) });
  const vp = page.viewportSize()!;
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, ...Array.from(document.querySelectorAll("main, main *")).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight)));
  await page.setViewportSize({ width: vp.width, height: Math.min(h + 140, 9000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${name}-full.png`) });
  await page.setViewportSize(vp);
}

for (const [w, size] of Object.entries(SIZES)) {
  for (const s of ["empty", "one", "ready", "normal", "big"] as Scenario[]) {
    test(`overview ${s} at ${w}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      await page.setViewportSize(size);
      await mockOverview(page, s);
      await page.goto("/prs/overview?org=acme");
      await expect(page.getByTestId(s === "empty" ? "overview-empty" : "overview-body")).toBeVisible();
      // The first screen as a person opens it, before anything is clicked.
      fs.mkdirSync(DIR!, { recursive: true });
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(DIR!, `after-overview-${s}-${w}-opened.png`) });
      if (s === "normal") {
        await page.getByTestId("insight-toggle").first().click();
        await page.getByTestId("trends-toggle").click();
        await page.getByTestId("fate-dropped").click();
        await page.getByTestId("overview-details").locator("summary").click();
      }
      await shot(page, `after-overview-${s}-${w}`);
    });
  }
  test(`list opened from a group at ${w}`, async ({ page }) => {
    test.skip(!DIR, "E2E_SHOTS_DIR is not set");
    await page.setViewportSize(size);
    await mockOverview(page, "normal");
    await page.goto("/prs?org=acme&status=conflicts");
    await expect(page.getByTestId("prs-filter-chip")).toBeVisible();
    await shot(page, `after-list-conflicts-${w}`);
  });
}
