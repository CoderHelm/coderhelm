import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { callsTo, freeSummary, mockBilling, scriptStripe, stripeCalls, typeCard } from "./billing-mock";
import { DECLINES } from "../src/lib/billing-copy";

// The card form (spec 16.5, 12.2, 12.3) on its page, /settings/billing/card,
// the same form Billing opens as a dialog. PW-10 to PW-12.

const activeTeam = (over = {}) =>
  freeSummary({
    plan: "team",
    state: "active",
    interval: "month",
    billing_name: "Acme",
    billing_email: "ap@example.com",
    address: { country: "US", postal_code: "94107", line1: "1 Example Way", city: "San Francisco", state: "CA" },
    default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
    ...over,
  });

async function open(page: Page, init: Parameters<typeof mockBilling>[1] = {}) {
  const db = await mockBilling(page, { summary: activeTeam(), ...init });
  await page.goto("/settings/billing/card/");
  await expect(page.getByTestId("card-page")).toBeVisible();
  await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
  return db;
}

const save = (page: Page) => page.getByTestId("card-dialog-save");

test("PW-10: replace the card: set up, saved, made the one charged", async ({ page }) => {
  const db = await open(page);
  await expect(page.getByRole("heading", { name: "Replace card", level: 1 })).toBeVisible();
  await expect(page.getByTestId("dialog-address")).toContainText("Billing address: United States, 94107.");
  await expect(save(page)).toHaveText("Save card");
  // One consent line, ours: Stripe's own is turned off.
  await expect(page.getByTestId("card-consent")).toContainText("By saving this card, you allow CoderHelm to charge it");
  await expect(page.getByText(/By providing your card information/i)).toHaveCount(0);
  await typeCard(page, "5555 5555 5555 4444");
  await save(page).click();
  await expect(page.getByText("Card ending 4444 saved. We'll charge it from now on.")).toBeVisible();
  expect(callsTo(db, "POST", /\/card\/setup$/)).toHaveLength(1);
  expect(callsTo(db, "POST", /\/card\/default$/)[0].body).toEqual({ payment_method: "pm_TEST_VISA" });
  const calls = await stripeCalls(page);
  expect(calls.find((c) => c.fn === "elements")?.args).toMatchObject({ mode: "setup", currency: "usd", paymentMethodTypes: ["card"] });
  expect(calls.find((c) => c.fn === "confirmSetup")?.args).toMatchObject({
    clientSecret: "seti_TEST_0001_secret_TEST",
    redirect: "if_required",
    confirmParams: { payment_method_data: { billing_details: { name: "Acme", email: "ap@example.com", address: { postal_code: "94107", country: "US" } } } },
  });
});

test("PW-11: the bank's check when saving, then saved", async ({ page }) => {
  await open(page, { stub: { setup: ["3ds"] } });
  await typeCard(page, "4000 0027 6000 3184");
  await save(page).click();
  await expect(page.getByTestId("stub-3ds")).toBeVisible();
  await page.getByRole("button", { name: "Complete" }).click();
  await expect(page.getByText(/Card ending \d{4} saved/)).toBeVisible();
});

test("PW-12: declined on save: our words under the field, nothing saved, the old card unchanged", async ({ page }) => {
  const db = await open(page, { stub: { setup: [{ error: { type: "card_error", code: "card_declined", decline_code: "generic_decline" } }] } });
  await typeCard(page, "4000 0000 0000 0002");
  await save(page).click();
  const alert = page.getByTestId("payment-alert");
  await expect(alert).toHaveAttribute("data-key", "generic");
  await expect(alert).toContainText(DECLINES.generic.title);
  await expect(alert).toBeFocused();
  expect(callsTo(db, "POST", /\/card\/default$/)).toHaveLength(0);
  expect(db.summary.default_pm?.last4).toBe("4242");
  await expect(page.getByLabel("Card number")).toHaveValue("4000 0000 0000 0002");
  const r = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});

test("update card and pay: the open invoice is paid with the new card, then it's the default", async ({ page }) => {
  const db = await open(page, {
    summary: activeTeam({ state: "past_due", open_invoice: { id: "in_TEST_0007", number: "CH-0042-0007", amount_due: 10779, attempt_count: 2 } }),
  });
  await expect(page.getByRole("heading", { name: "Update card and pay $107.79", level: 1 })).toBeVisible();
  await expect(save(page)).toHaveText("Save card and pay $107.79");
  await typeCard(page);
  await save(page).click();
  await expect(page.getByText("Paid. Thanks, you're all set.")).toBeVisible();
  expect(callsTo(db, "POST", /\/invoices\/in_TEST_0007\/pay-intent$/)).toHaveLength(1);
  const calls = await stripeCalls(page);
  expect(calls.find((c) => c.fn === "elements")?.args).toMatchObject({ mode: "payment", amount: 10779, setupFutureUsage: "off_session" });
  expect(calls.find((c) => c.fn === "confirmPayment")?.args.clientSecret).toBe("pi_TEST_0002_secret_TEST");
  expect(callsTo(db, "POST", /\/card\/default$/)).toHaveLength(1);
});

test("update card and pay: a decline keeps the dialog open with our words", async ({ page }) => {
  await open(page, {
    summary: activeTeam({ state: "past_due", open_invoice: { id: "in_TEST_0007", amount_due: 10779, attempt_count: 2 } }),
    stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "insufficient_funds" } }] },
  });
  await typeCard(page);
  await save(page).click();
  await expect(page.getByTestId("payment-alert")).toHaveAttribute("data-key", "insufficient_funds");
  await expect(page.getByTestId("card-page")).toBeVisible();
});

test("two admins: a stale card change says another admin changed it", async ({ page }) => {
  await open(page);
  await typeCard(page);
  await scriptStripe(page, { setup: ["succeeded"] });
  // The other admin's change lands between the setup and the default.
  await page.route("**/api/billing/card/default", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "stale", message: "x" }) }));
  await save(page).click();
  await expect(page.getByTestId("payment-alert")).toContainText("Another admin changed the card a moment ago.");
});

test("someone who can't manage billing sees who can, and no card form", async ({ page }) => {
  await mockBilling(page, { summary: activeTeam({ can_manage: false }), me: { user_id: "u2", email: "lee@example.com", name: "Lee", role: "member", capabilities: ["view", "billing.view"], platform_admin: false } });
  await page.goto("/settings/billing/card/");
  await expect(page.getByTestId("card-no-permission")).toContainText("Billing is managed by Dana Lee and Sam Ortiz.");
  await expect(page.getByTestId("dialog-card-field")).toHaveCount(0);
});
