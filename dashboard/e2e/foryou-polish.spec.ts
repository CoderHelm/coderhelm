import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { openForYou } from "./foryou-data";

// For you at every data size (sparse: one repo, a couple of pull requests,
// Jira not linked, no history; medium; big) and width. Each is checked for
// what makes a page look broken: a popover or tooltip open at rest,
// sideways scroll, an empty frame or a row of zeros. Screenshots are saved
// when E2E_SHOTS_DIR is set (foryou-polish-<size>-<width>.png).

const DIR = process.env.E2E_SHOTS_DIR;
const WIDTHS = [1440, 1280, 1024, 375];
const SIZES = [
  ["sparse", "sparse"],
  ["medium", "busy"],
  ["big", "big"],
] as const;

async function atRest(page: Page) {
  const open = await page.locator('[role=tooltip], [data-radix-popper-content-wrapper], [role=dialog], [role=menu]').evaluateAll((els) =>
    els.filter((e) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
    }).length,
  );
  expect(open, "nothing pops up at rest").toBe(0);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, "no sideways scroll").toBe(0);
  // Never a row of zero tiles: a number shown on the rail is a real count.
  const zeros = await page.getByTestId("fy-stats").locator("dd").evaluateAll((els) => els.filter((e) => /^\s*0\s*$/.test(e.textContent ?? "")).length);
  expect(zeros, "no zero tiles on the rail").toBe(0);
}

test.describe.configure({ mode: "parallel" });

for (const [size, state] of SIZES) {
  for (const width of WIDTHS) {
    test(`For you, ${size}, ${width} wide: designed, nothing open at rest`, async ({ page }) => {
      await openForYou(page, state, { width, height: 900 });
      await expect(page.getByTestId("fy-status")).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      await atRest(page);
      if (DIR) await page.screenshot({ path: path.join(DIR, `foryou-polish-${size}-${width}.png`), fullPage: true });
    });
  }
}
