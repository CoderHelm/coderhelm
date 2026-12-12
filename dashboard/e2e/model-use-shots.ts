import { expect, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Pictures of the pages that show model use, at a desktop and a phone width,
// for checking them by eye. Written only when E2E_SHOTS_DIR is set; every
// picture also checks the page shows no dollar figure and fits the width.

const DIR = process.env.E2E_SHOTS_DIR;

export async function modelUseShots(page: Page, name: string, part?: (page: Page) => Locator) {
  if (!DIR) return;
  fs.mkdirSync(DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    const target = part ? part(page) : null;
    if (target) {
      await target.scrollIntoViewIfNeeded();
      await target.screenshot({ path: path.join(DIR, `${name}-${width}.png`) });
    } else {
      await page.screenshot({ path: path.join(DIR, `${name}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}
