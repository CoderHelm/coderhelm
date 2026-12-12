import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockOverview } from "./prs-overview-mock";

// Screenshots of the "From ready for review to merged" card at 1440 and 390
// wide. Written only when E2E_SHOTS_DIR is set (E2E_SHOTS_TAG names them).

const DIR = process.env.E2E_SHOTS_DIR;
const TAG = process.env.E2E_SHOTS_TAG || "after";
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } } as const;

for (const [w, size] of Object.entries(SIZES)) {
  test(`ready to merged card at ${w}`, async ({ page }) => {
    test.skip(!DIR, "E2E_SHOTS_DIR is not set");
    fs.mkdirSync(DIR!, { recursive: true });
    await page.setViewportSize(size);
    await mockOverview(page, "normal");
    await page.goto("/prs/overview?org=acme");
    await expect(page.getByTestId("overview-body")).toBeVisible();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    const el = page.getByTestId("kept-speed");
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await el.screenshot({ path: path.join(DIR!, `${TAG}-speed-${w}.png`) });
  });
}
