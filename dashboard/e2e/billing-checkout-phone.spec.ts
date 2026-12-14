import { expect, test } from "@playwright/test";
import { freeSummary, mockBilling, payButton, readyCheckout, typeCard } from "./billing-mock";

// PW-80: the checkout and the card form on a phone (390 wide): one column,
// the summary folded into a bar at the top, Pay at the end of the form, the
// card fields at 16px (Safari zooms the page on anything smaller) and as
// tall as our own fields. Runs in Chromium here and in Safari's engine in
// the iphone-webkit project.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("PW-80: checkout on a phone pays", async ({ page }) => {
  await readyCheckout(page);
  await expect(page.getByTestId("summary-bar")).toContainText("Team, monthly. Total $107.79");
  await expect(page.getByTestId("order-summary")).toBeHidden();
  await page.getByTestId("summary-bar").click();
  await expect(page.getByTestId("order-summary-phone")).toBeVisible();
  // Our fields and the card fields share size and height.
  const ours = await page.getByLabel("City").evaluate((el) => ({ size: getComputedStyle(el).fontSize, h: Math.round(el.getBoundingClientRect().height) }));
  const card = await page.getByLabel("Card number").evaluate((el) => ({ size: getComputedStyle(el).fontSize, h: Math.round(el.getBoundingClientRect().height) }));
  expect(ours.size).toBe("16px");
  expect(card.size).toBe("16px");
  expect(card.h).toBe(ours.h);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const box = await payButton(page).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await payButton(page).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
});

test("PW-80: the card form on a phone, with the bank's check", async ({ page }) => {
  await mockBilling(page, {
    summary: freeSummary({ plan: "team", state: "active", address: { country: "US", postal_code: "94107", line1: "1 Example Way", city: "San Francisco", state: "CA" }, default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 } }),
    stub: { setup: ["3ds"] },
  });
  await page.goto("/settings/billing/card/");
  await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
  await typeCard(page, "4000 0027 6000 3184");
  await page.getByTestId("card-dialog-save").click();
  await page.getByRole("button", { name: "Complete" }).click();
  await expect(page.getByText(/Card ending \d{4} saved/)).toBeVisible();
});
