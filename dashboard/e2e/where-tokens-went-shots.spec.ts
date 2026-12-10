import { expect, test } from "@playwright/test";
import type { UsageSpend } from "../src/lib/api";
import { LONG, MANY, NORMAL, OLD, ONE, SPARSE, TODAY, ZERO } from "./spend-data";
import { mockSpendApi } from "./spend-mock";

// Pictures of "Where tokens went" in each state, on a desktop and a phone.
// Only runs with SPEND_SHOTS_DIR set.

const DIR = process.env.SPEND_SHOTS_DIR;
test.skip(!DIR, "SPEND_SHOTS_DIR not set");
test.use({ timezoneId: "America/New_York", locale: "en-US" });

const STATES: [name: string, data: UsageSpend, pick: string | null][] = [
  ["today", TODAY, "Today"],
  ["seventeen-features", MANY, "Today"],
  ["this-month", NORMAL, null],
  ["sparse", SPARSE, "Today"],
  ["one-feature", ONE, null],
  ["zero", ZERO, null],
  ["long-month", LONG, "Last month"],
  ["tokens-only", OLD, "September 2026"],
];

// Tall enough that the fixed bars never cover the panel.
for (const [size, viewport] of [["1440", { width: 1440, height: 3000 }], ["390", { width: 390, height: 4400 }]] as const) {
  test(`every state at ${size}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let data = NORMAL;
    await mockSpendApi(page, () => data);
    for (const [name, a, pick] of STATES) {
      data = a;
      await page.goto("/settings/budget/");
      const where = page.getByTestId("where-tokens-went");
      await expect(where.getByTestId("where-total")).toBeVisible();
      const earlier = !!pick && /\d/.test(pick);
      if (earlier && size === "1440") {
        await where.getByRole("combobox", { name: "Earlier months" }).click();
        await page.getByRole("option", { name: pick }).click();
      } else if (pick && size === "1440") await where.getByRole("button", { name: pick, exact: true }).click();
      if (pick && size === "390") {
        await where.getByRole("combobox", { name: "Period" }).click();
        await page.getByRole("option", { name: pick }).click();
      }
      await expect(where.locator("[aria-busy=true]")).toHaveCount(0);
      await where.screenshot({ path: `${DIR}/${name}-${size}.png` });
      if (!a.detailed) continue;
      await where.getByText("How this is worked out").click();
      await where.screenshot({ path: `${DIR}/${name}-prices-${size}.png` });
      if (name === "seventeen-features") {
        await where.getByRole("button", { name: /more, .* together/ }).click();
        await where.getByText("How this is worked out").click();
        await where.screenshot({ path: `${DIR}/${name}-open-${size}.png` });
        await where.getByRole("button", { name: "Daily limit $25 for PR reviews" }).click();
        await page.setViewportSize({ width: viewport.width, height: 844 });
        await page.screenshot({ path: `${DIR}/daily-limit-${size}.png` });
        await page.setViewportSize(viewport);
      }
      if (name !== "this-month") continue;
      await page.screenshot({ path: `${DIR}/page-${size}.png`, fullPage: true });
    }
  });
}
