import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockWideApi } from "./wide-data";
import { SAMPLE_QUERY } from "./wide-data/addresses";

// Screenshots of the dashboard on a phone, for a pull request: the bottom bar
// on the main pages, and the Menu sheet, at 375 and 320 wide. Written only
// when E2E_SHOTS_DIR is set; the checks themselves are in phone-nav.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${name}.png`) });
}

test("phone screenshots: the bottom bar and the Menu sheet", async ({ page }) => {
  test.skip(!DIR, "E2E_SHOTS_DIR is not set");
  test.setTimeout(300_000);
  await mockWideApi(page);
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 760 });
    for (const route of ["/", "/reviewer", "/security", "/settings/team", "/runs/detail"]) {
      await page.goto(route + (SAMPLE_QUERY[route] ?? ""));
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await expect(page.getByTestId("phone-bar")).toBeVisible();
      const slug = route === "/" ? "runs" : route.slice(1).replace(/\//g, "-");
      await shot(page, `phone-${slug}-${width}`);
    }
    await page.goto("/");
    await page.getByRole("button", { name: /^Menu/ }).click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await shot(page, `phone-menu-${width}`);
  }
});
