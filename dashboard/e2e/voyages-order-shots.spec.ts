import { expect, test } from "@playwright/test";
import path from "node:path";
import { ORDER_FIXTURES } from "./voyages-order-data";
import { mockVoyages } from "./voyages-data";
import { VOYAGE_ID, mockVoyage } from "./voyages-page-data";

// Screenshots of a voyage's Order tab with 3, 7 and 15 items, at 1440 and
// 390. Only when ORDER_SHOTS_DIR is set; voyages-order.spec.ts checks the
// behaviour.

const DIR = process.env.ORDER_SHOTS_DIR;
test.skip(!DIR, "set ORDER_SHOTS_DIR to take the shots");
test.use({ timezoneId: "America/New_York", locale: "en-US" });

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const COUNTS = { none: 3, chain: 7, mixed: 15 } as const;

for (const [kind, make] of Object.entries(ORDER_FIXTURES)) {
  for (const [size, viewport] of Object.entries(SIZES)) {
    test(`order tab, ${COUNTS[kind as keyof typeof COUNTS]} items (${kind}), ${size}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const db = await mockVoyage(page);
      db.voyage = make();
      await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=order`);
      await expect(page.getByTestId("order-node").first()).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(DIR!, `order-${COUNTS[kind as keyof typeof COUNTS]}-${kind}-${size}.png`), fullPage: true });
    });
  }
}

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`the breakdown's order, 12 items in a long chain, ${size}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved&tab=order");
    await expect(page.getByTestId("order-node").first()).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(DIR!, `order-12-breakdown-${size}.png`), fullPage: true });
  });
}
