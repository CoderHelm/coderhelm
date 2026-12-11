import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openForYou, type ForYouState } from "./foryou-data";
import { fullWeek } from "./foryou-week";

// Screenshots of For you, first screen and whole page, at 1440, 1024 and 390 wide.
// Written only when E2E_SHOTS_DIR is set; the checks are in foryou.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;
const SIZES = { 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 }, 390: { width: 390, height: 844 } } as const;

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(DIR!, `${name}-first.png`) });
  // The shell scrolls inside <main>: make the window as tall as the page.
  const vp = page.viewportSize()!;
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, ...Array.from(document.querySelectorAll("main, main *")).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight)));
  await page.setViewportSize({ width: vp.width, height: Math.min(h + 140, 6000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${name}-full.png`) });
  await page.setViewportSize(vp);
}

for (const [w, size] of Object.entries(SIZES)) {
  test(`For you at ${w}`, async ({ page }) => {
    test.skip(!DIR, "E2E_SHOTS_DIR is not set");
    await openForYou(page, "busy", size, [], { mutate: (b) => fullWeek(b, { sizes: true }) });
    await expect(page.getByTestId("fy-section-next")).toBeVisible();
    await shot(page, `foryou-busy-${w}`);
  });
  for (const state of ["quiet", "partial", "nc", "sparse", "loading", "error", "old"] as ForYouState[]) {
    test(`For you, ${state}, at ${w}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      await openForYou(page, state, size);
      if (state === "loading") await expect(page.getByTestId("fy-loading")).toBeVisible();
      else if (state === "error") await expect(page.getByTestId("fy-error")).toBeVisible();
      else await expect(page.getByTestId("fy-status")).toBeVisible();
      await shot(page, `foryou-${state}-${w}`);
    });
  }
}
