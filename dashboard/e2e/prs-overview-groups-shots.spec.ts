import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockOverview } from "./prs-overview-mock";
import type { Scenario } from "./prs-overview-data";

// Screenshots of the overview's "What to do next" list at 1440 and 390 wide,
// for the normal and the busy team, and with a group's rest opened. Written
// only when E2E_SHOTS_DIR is set (E2E_SHOTS_TAG names them, "after" by default).

const DIR = process.env.E2E_SHOTS_DIR;
const TAG = process.env.E2E_SHOTS_TAG || "after";
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } } as const;

async function snap(page: Page, name: string) {
  const el = page.getByTestId("overview-groups");
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const b = (await el.boundingBox())!;
  const y = b.y + (await page.evaluate(() => window.scrollY));
  const vp = page.viewportSize()!;
  await page.screenshot({ path: path.join(DIR!, `${TAG}-${name}.png`), fullPage: true, clip: { x: Math.max(0, b.x - 24), y: Math.max(0, y - 24), width: Math.min(vp.width, b.width + 48), height: b.height + 48 } });
}

for (const [w, size] of Object.entries(SIZES)) {
  for (const s of ["normal", "big"] as Scenario[]) {
    test(`what to do next, ${s}, at ${w}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      fs.mkdirSync(DIR!, { recursive: true });
      await page.setViewportSize(size);
      await mockOverview(page, s);
      await page.goto("/prs/overview?org=acme");
      await expect(page.getByTestId("overview-body")).toBeVisible();
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await snap(page, `groups-${s}-${w}`);
      if (TAG === "before" || s !== "big") return;
      await page.getByTestId("group-more").first().click();
      await expect(page.getByTestId("group-more").first()).toHaveText("Show fewer");
      await snap(page, `groups-${s}-${w}-more`);
    });
  }
}
