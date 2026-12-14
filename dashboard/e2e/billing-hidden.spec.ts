import { expect, test, type Page } from "@playwright/test";
import { CONFIG, ME, callsTo, freeSummary, mockBilling } from "./billing-mock";

// Billing is off today, and must stay invisible until it is live: the
// checkout and the card page exist only on the hosted service, when the
// gateway has a billing config, and (until `enforced` is on) only for
// platform admins. Everywhere else they are a page that isn't there, and the
// browser never asks Stripe for anything.

const PAGES = ["/settings/billing/upgrade/", "/settings/billing/card/"];

async function expectHidden(page: Page, db: Awaited<ReturnType<typeof mockBilling>>, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByTestId("card-field")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(db.stripeRequests, "no request to stripe.com").toEqual([]);
  expect(await page.evaluate(() => typeof (window as unknown as { Stripe?: unknown }).Stripe)).toBe("undefined");
  expect(callsTo(db, "POST", /^\/api\/billing\//)).toEqual([]);
}

for (const path of PAGES) {
  test(`self-hosted: ${path} isn't there and nothing asks the billing API or Stripe`, async ({ page }) => {
    const db = await mockBilling(page, { selfHosted: true });
    await expectHidden(page, db, path);
    expect(callsTo(db, "GET", /^\/api\/billing\//)).toEqual([]);
  });

  test(`hosted with no billing config (today): ${path} isn't there`, async ({ page }) => {
    const db = await mockBilling(page, { config: null });
    await expectHidden(page, db, path);
  });

  test(`billing not live: a customer's admin doesn't see ${path}`, async ({ page }) => {
    const db = await mockBilling(page, { config: { ...CONFIG, enforced: false } });
    await expectHidden(page, db, path);
  });

  test(`billing not live, an older gateway without the flag: ${path} isn't there`, async ({ page }) => {
    const { enforced: _e, ...older } = CONFIG;
    const db = await mockBilling(page, { config: older as typeof CONFIG });
    await expectHidden(page, db, path);
  });
}

test("billing not live: a platform admin can test the checkout end to end", async ({ page }) => {
  const db = await mockBilling(page, { config: { ...CONFIG, enforced: false }, me: { ...ME, platform_admin: true } });
  await page.goto("/settings/billing/upgrade/");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  expect(db.stripeRequests.every((u) => u.startsWith("https://js.stripe.com/"))).toBe(true);
});

test("Stripe.js loads only on the billing pages: another settings page never asks for it", async ({ page }) => {
  const db = await mockBilling(page);
  await page.goto("/settings/");
  await page.waitForLoadState("networkidle");
  expect(db.stripeRequests).toEqual([]);
});

test("an internal team: the checkout says it isn't billed", async ({ page }) => {
  await mockBilling(page, { summary: freeSummary({ internal: true, state: "internal", plan: "team" }) });
  await page.goto("/settings/billing/upgrade/");
  await expect(page.getByTestId("checkout-internal")).toContainText("This team is internal");
  await expect(page.getByTestId("card-field")).toHaveCount(0);
});

test("a team already on Team goes to Billing with a note", async ({ page }) => {
  await mockBilling(page, { summary: freeSummary({ plan: "team", state: "active" }) });
  // The note is a toast on the Billing page; until that page ships (task 4b)
  // the address is what can be checked here.
  await page.goto("/settings/billing/upgrade/");
  await expect(page).toHaveURL(/\/settings\/billing\/?$/);
});

test("no permission: who manages billing, by name", async ({ page }) => {
  await mockBilling(page, {
    summary: freeSummary({ can_manage: false, managers: [{ name: "Dana Lee" }, { name: "Sam Ortiz" }] }),
    me: { ...ME, name: "Lee Park", email: "lee@example.com", role: "member", capabilities: ["view", "billing.view"] },
  });
  await page.goto("/settings/billing/upgrade/");
  await expect(page.getByTestId("checkout-no-permission")).toContainText("Billing is managed by Dana Lee and Sam Ortiz.");
  await expect(page.getByTestId("card-field")).toHaveCount(0);
});
