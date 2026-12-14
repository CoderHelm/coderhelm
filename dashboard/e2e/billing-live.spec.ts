import { expect, test } from "@playwright/test";
import { CONFIG, fillAddress, mockBilling, payButton } from "./billing-mock";

// The real Payment Element (spec 23.5, layer b), against Stripe's test mode:
// only when STRIPE_TEST_PUBLISHABLE_KEY is set (the CI-only Stripe test
// account's key, a GitHub Actions secret). The rest of the API is mocked;
// the full pay-and-confirm runs (PW-01, 02, 03, 04, 10, 11) need the local
// gateway from task 1c's harness and BILLING_LIVE_API, and are skipped
// without it. Nothing here ever uses a live key: a key that isn't a test
// key stops the run.

const KEY = process.env.STRIPE_TEST_PUBLISHABLE_KEY ?? "";

test.describe("@stripe live Payment Element", () => {
  test.skip(!KEY, "STRIPE_TEST_PUBLISHABLE_KEY isn't set");
  test.beforeAll(() => {
    if (KEY && !KEY.startsWith("pk_test_")) throw new Error("not a test key");
  });

  test("the real card fields load in our look, take a test card and enable Pay", async ({ page }) => {
    test.setTimeout(120_000);
    await mockBilling(page, { config: { ...CONFIG, publishable_key: KEY } });
    // Let Stripe's own hosts through for this test.
    await page.route((url) => /(^|\.)stripe\.(com|network)$/.test(url.hostname), (r) => r.continue());
    await page.goto("/settings/billing/upgrade/");
    const frame = page.frameLocator('iframe[title*="Secure payment input"]').first();
    await expect.poll(async () => page.getByTestId("card-field").getAttribute("data-ready"), { timeout: 60_000 }).toBe("true");
    await frame.getByLabel(/card number/i).fill("4242 4242 4242 4242");
    await frame.getByLabel(/expiration/i).fill("08 / 34");
    await frame.getByLabel(/security code|cvc/i).fill("123");
    await fillAddress(page);
    await expect(payButton(page)).toHaveAttribute("aria-disabled", "false", { timeout: 30_000 });
    // Our field and Stripe's are the same height.
    const ours = await page.getByLabel("City").evaluate((el) => Math.round(el.getBoundingClientRect().height));
    const theirs = await frame.getByLabel(/card number/i).evaluate((el) => Math.round(el.getBoundingClientRect().height));
    expect(Math.abs(ours - theirs)).toBeLessThanOrEqual(1);
  });
});
