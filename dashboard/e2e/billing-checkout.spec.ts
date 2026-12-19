import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  CONFIG,
  callsTo,
  fillAddress,
  freeSummary,
  openCheckout,
  payButton,
  pickCountry,
  pressPay,
  readyCheckout,
  scriptStripe,
  stripeCalls,
  typeCard,
} from "./billing-mock";
import { DECLINES, GENERIC_CODES } from "../src/lib/billing-copy";

// The checkout (spec 16.4, 12.1) against a mocked gateway and the Stripe.js
// stand-in. Test ids are the spec's (23.5): PW-01 to PW-09, PW-32 to PW-40.

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const alert = (page: Page) => page.getByTestId("payment-alert").locator("visible=true").first();

test("PW-01: Free to Team monthly, paid on time", async ({ page }) => {
  const db = await readyCheckout(page);
  await expect(payButton(page)).toHaveText("Pay $107.79 and upgrade");
  await expect(page.getByTestId("summary-tax").last()).toContainText("$8.79");
  await expect(page.getByTestId("charge-line")).toContainText("You'll be charged $107.79 today, then $99.00 plus tax every month");
  await payButton(page).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  await expect(page.getByText("You're on Team.")).toBeVisible();
  await expect(page.getByText("We charged $107.79 to Visa ending 4242.")).toBeVisible();
  await expect(page.getByText("A receipt is on its way to dana@example.com.")).toBeVisible();
  const sub = callsTo(db, "POST", /\/subscribe$/);
  expect(sub).toHaveLength(1);
  expect(sub[0].body).toMatchObject({ interval: "month", expected_total: 10779, billing_email: "dana@example.com", billing_name: "Acme", address: { country: "US", state: "NY", postal_code: "10001" } });
  expect(sub[0].key).toMatch(/^[0-9a-f-]{36}$/);
  expect(sub[0].ifMatch).toBe("3");
  expect(callsTo(db, "POST", /\/subscribe\/confirm$/)).toHaveLength(1);
  const confirm = (await stripeCalls(page)).find((c) => c.fn === "confirmPayment");
  expect(confirm?.args).toMatchObject({
    clientSecret: "pi_TEST_0001_secret_TEST",
    redirect: "if_required",
    confirmParams: { payment_method_data: { billing_details: { name: "Acme", email: "dana@example.com", address: { country: "US", postal_code: "10001" } } } },
  });
});

test("the Payment Element is set up as the spec says: cards, wallets without Link, no name or address fields, our loader", async ({ page }) => {
  await openCheckout(page);
  const calls = await stripeCalls(page);
  const group = calls.find((c) => c.fn === "elements")?.args;
  expect(group).toMatchObject({ mode: "subscription", currency: "usd", paymentMethodTypes: ["card"], loader: "never", locale: "auto", amount: 9900 });
  const pe = calls.find((c) => c.fn === "elements.create")?.args as { type: string; opts: Record<string, unknown> };
  expect(pe.type).toBe("payment");
  expect(pe.opts).toMatchObject({
    layout: { type: "tabs" },
    wallets: { applePay: "auto", googlePay: "auto", link: "never" },
    fields: { billingDetails: { name: "never", email: "never", phone: "never", address: "never" } },
    terms: { card: "never", applePay: "never", googlePay: "never" },
    business: { name: "CoderHelm" },
  });
  expect((pe.opts.applePay as { recurringPaymentRequest: { regularBilling: Record<string, unknown> } }).recurringPaymentRequest.regularBilling).toMatchObject({
    amount: 9900,
    recurringPaymentIntervalUnit: "month",
  });
  // Appearance: solid colours only, our field's size, the night theme.
  const app = await page.evaluate(() => (window as unknown as { __stripeStub: { lastAppearance: { theme: string; variables: Record<string, string> } } }).__stripeStub.lastAppearance);
  expect(app.theme).toBe("night");
  for (const k of ["colorPrimary", "colorBackground", "colorText", "colorDanger", "colorSuccess", "colorWarning"]) expect(app.variables[k], k).toMatch(/^#[0-9a-f]{6}$/);
  expect(app.variables.colorBackground).toBe("#09090b");
  expect(app.variables.fontSizeBase).toBe("15px");
  // Amount follows the previewed total once tax is known.
  await fillAddress(page);
  await expect(page.getByTestId("summary-total").last()).toContainText("$107.79");
  await expect.poll(async () => (await stripeCalls(page)).some((c) => c.fn === "elements.update" && (c.args as { amount?: number })?.amount === 10779)).toBe(true);
});

test("one consent line: ours under Pay, never Stripe's in the card fields", async ({ page }) => {
  await readyCheckout(page);
  await expect(page.getByText(/By providing your card information/i)).toHaveCount(0);
  await expect(page.getByText(/By saving this card, you allow CoderHelm to charge it/).locator("visible=true")).toHaveCount(1);
});

test("PW-02: the bank's check completed", async ({ page }) => {
  await readyCheckout(page, { stub: { confirm: ["3ds"] } });
  await payButton(page).click();
  await expect(page.getByTestId("stub-3ds")).toBeVisible();
  await expect(payButton(page)).toHaveText(/Waiting for your bank|Paying/);
  await expect(page.getByTestId("checkout-form")).toHaveAttribute("inert", "");
  await page.getByRole("button", { name: "Complete" }).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
});

test("PW-03: the bank's check failed: nothing charged, still Free, form kept", async ({ page }) => {
  const db = await readyCheckout(page, { stub: { confirm: ["3ds"] } });
  await payButton(page).click();
  await page.getByRole("button", { name: "Fail" }).click();
  await expect(alert(page)).toContainText(DECLINES.authentication_failed.title);
  await expect(alert(page)).toContainText("Nothing was charged.");
  await expect(alert(page)).toBeFocused();
  expect(callsTo(db, "POST", /\/subscribe\/confirm$/)).toHaveLength(0);
  await expect(page.getByLabel("Card number")).toHaveValue("4242 4242 4242 4242");
  await expect(page.getByLabel("City")).toHaveValue("New York");
});

test("PW-04: a decline, then a good card pays the same invoice", async ({ page }) => {
  const db = await readyCheckout(page, {
    stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "generic_decline" } }, "succeeded"] },
  });
  await payButton(page).click();
  await expect(alert(page)).toContainText(DECLINES.generic.title);
  await expect(alert(page).getByRole("button", { name: "Use a different card" })).toBeVisible();
  await expect(alert(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await alert(page).getByRole("button", { name: "Use a different card" }).click();
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await expect(page.getByLabel("Card number")).toHaveValue("");
  await expect(page.getByLabel("City")).toHaveValue("New York");
  await typeCard(page, "5555 5555 5555 4444");
  await payButton(page).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  // One subscribe: the second press confirmed the same invoice.
  expect(callsTo(db, "POST", /\/subscribe$/)).toHaveLength(1);
  const confirms = (await stripeCalls(page)).filter((c) => c.fn === "confirmPayment");
  expect(confirms.map((c) => c.args.clientSecret)).toEqual(["pi_TEST_0001_secret_TEST", "pi_TEST_0001_secret_TEST"]);
});

for (const [id, decline, key] of [
  ["PW-05", "insufficient_funds", "insufficient_funds"],
  ["PW-06", "expired_card", "expired_card"],
  ["PW-07", "incorrect_cvc", "incorrect_cvc"],
] as const) {
  test(`${id}: ${decline} reads our words`, async ({ page }) => {
    await readyCheckout(page, { stub: { confirm: [{ error: { type: "card_error", code: decline === "insufficient_funds" ? "card_declined" : decline, decline_code: decline === "insufficient_funds" ? decline : undefined } }] } });
    await payButton(page).click();
    await expect(alert(page)).toHaveAttribute("data-key", key);
    await expect(alert(page)).toContainText(DECLINES[key].title);
    await expect(alert(page)).toContainText(DECLINES[key].body);
    await expect(alert(page)).toContainText("Use a different card");
  });
}

test("fraud, lost and stolen cards read word for word as a plain decline", async ({ page }) => {
  const codes = ["fraudulent", "lost_card", "stolen_card", "merchant_blacklist", "do_not_honor", "a_code_from_next_year"];
  await readyCheckout(page, { stub: { confirm: codes.map((c) => ({ error: { type: "card_error", code: "card_declined", decline_code: c } })) } });
  for (const _ of codes) {
    await payButton(page).click();
    await expect(alert(page)).toHaveAttribute("data-key", "generic");
    expect((await alert(page).textContent())?.startsWith(DECLINES.generic.title)).toBe(true);
  }
  expect(GENERIC_CODES).toEqual(expect.arrayContaining(["fraudulent", "lost_card", "stolen_card", "merchant_blacklist"]));
});

test("PW-08: tab closed mid-check: Finish payment completes the waiting upgrade", async ({ page }) => {
  const db = await openPending(page, "requires_action", ["succeeded"]);
  await page.getByRole("button", { name: "Finish payment" }).click();
  await expect(page.getByText("You're on Team.")).toBeVisible();
  expect(callsTo(db, "POST", /\/invoices\/in_TEST_0001\/pay-intent$/)).toHaveLength(1);
  expect((await stripeCalls(page)).map((c) => c.fn)).toContain("handleNextAction");
});

test("PW-08: Start again abandons the waiting upgrade and opens a fresh checkout", async ({ page }) => {
  const db = await openPending(page, "requires_action", []);
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  expect(callsTo(db, "POST", /\/subscribe\/abandon$/)).toHaveLength(1);
});

async function openPending(page: Page, retrieve: string, confirm: unknown[]) {
  const { mockBilling } = await import("./billing-mock");
  const db = await mockBilling(page, {
    summary: freeSummary({ state: "checkout_pending", checkout_pending: { invoice_id: "in_TEST_0001" }, billing_name: "Acme", billing_email: "dana@example.com" }),
    stub: { retrieve, confirm },
  });
  await page.goto("/settings/billing/upgrade/");
  await expect(page.getByTestId("checkout-pending")).toBeVisible();
  await expect(page.getByText("Your upgrade is waiting for your bank's check.")).toBeVisible();
  return db;
}

test("PW-09: a team paying for the relay upgrades and is declined: the relay is untouched, still Free", async ({ page }) => {
  const db = await readyCheckout(page, {
    summary: freeSummary({ relay_installs: [{ install_id: "i1", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-11-03T00:00:00Z" }] }),
    stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "insufficient_funds" } }] },
  });
  await payButton(page).click();
  await expect(alert(page)).toHaveAttribute("data-key", "insufficient_funds");
  expect(db.summary.plan).toBe("free");
  expect(db.summary.relay_installs?.[0].state).toBe("paid");
  expect(callsTo(db, "POST", /\/subscribe\/(confirm|abandon)$/)).toHaveLength(0);
});

test("PW-32: a double click pays once", async ({ page }) => {
  const db = await readyCheckout(page, { stub: { delayMs: 400 } });
  await payButton(page).dblclick();
  await payButton(page).click({ force: true }).catch(() => {});
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  expect(callsTo(db, "POST", /\/subscribe$/)).toHaveLength(1);
  expect((await stripeCalls(page)).filter((c) => c.fn === "confirmPayment")).toHaveLength(1);
});

test("PW-33: the payment provider is down: our words, the form kept, a retry resends with the same key", async ({ page }) => {
  const db = await readyCheckout(page, { subscribe: [{ status: 503, body: { code: "stripe_unavailable", message: "x" } }] });
  await payButton(page).click();
  await expect(alert(page)).toContainText("We couldn't reach our payment provider.");
  await expect(alert(page)).toContainText("Nothing was charged. Try again in a minute.");
  await expect(page.getByLabel("City")).toHaveValue("New York");
  await alert(page).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  const keys = callsTo(db, "POST", /\/subscribe$/).map((c) => c.key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

test("PW-34: tax before paying where it's collected: the button total is the summary total", async ({ page }) => {
  await readyCheckout(page);
  await expect(page.getByTestId("summary-tax").last()).toContainText("Sales tax");
  await expect(page.getByTestId("summary-tax").last()).toContainText("$8.79");
  await expect(payButton(page)).toContainText("$107.79");
});

test("PW-35: no tax where it isn't collected: $99.00", async ({ page }) => {
  await openCheckout(page);
  await fillAddress(page, { line1: "1 Fernway Lane", city: "Austin", state: "Texas", zip: "73301" });
  await typeCard(page);
  await expect(page.getByTestId("summary-tax").last()).toContainText("$0.00");
  await expect(payButton(page)).toHaveText("Pay $99.00 and upgrade");
});

test("recomputing tax: old numbers dim, Pay waits", async ({ page }) => {
  const db = await readyCheckout(page);
  db.previewDelayMs = 1500;
  await page.getByLabel("ZIP code").fill("10002");
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByTestId("summary-total").last().locator("dd")).toHaveClass(/text-fg-muted/);
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "false", { timeout: 5000 });
});

test("PW-36: an EU business with a verified VAT number: reverse charge, then pays", async ({ page }) => {
  const db = await openCheckout(page, { vat: ["pending", "verified"] });
  await pickCountry(page, "Germany");
  await page.getByLabel("Address", { exact: true }).fill("Beispielstrasse 1");
  await page.getByLabel("City").fill("Berlin");
  await page.getByLabel("Postal code").fill("10115");
  await expect(page.getByLabel("VAT number")).toBeVisible();
  await page.getByLabel("VAT number").fill("DE123456789");
  await page.getByLabel("VAT number").blur();
  await expect(page.getByTestId("tax-status")).toContainText(/Checking your VAT number|Verified/);
  await expect(page.getByTestId("tax-status")).toContainText("Verified", { timeout: 10_000 });
  await typeCard(page);
  await expect(page.getByTestId("summary-tax").last()).toContainText("Reverse charge");
  await expect(payButton(page)).toHaveText("Pay $99.00 and upgrade");
  expect(callsTo(db, "POST", /\/tax-ids$/)[0].body).toEqual({ type: "eu_vat", value: "DE123456789" });
});

test("PW-37: an EU address with no VAT number, or one that can't be verified: Pay waits, and says why", async ({ page }) => {
  await openCheckout(page, { vat: ["unverified"] });
  await pickCountry(page, "France");
  await page.getByLabel("Address", { exact: true }).fill("1 rue Exemple");
  await page.getByLabel("City").fill("Paris");
  await page.getByLabel("Postal code").fill("75001");
  await typeCard(page);
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "true");
  await pressPay(page);
  await expect(page.getByText("Enter your VAT number")).toBeVisible();
  await page.getByLabel("VAT number").fill("FR00000000000");
  await page.getByLabel("VAT number").blur();
  await expect(page.getByText("We couldn't verify this VAT number. Check the number, or contact support.")).toBeVisible();
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "true");
});

test("PW-38: a held country (Mexico): the payment panel says so, with Contact support", async ({ page }) => {
  const db = await openCheckout(page, {
    subscribe: [{ status: 422, body: { code: "country_held", message: "We can't take payments from MX online yet." } }],
  });
  await pickCountry(page, "Mexico");
  await page.getByLabel("Address", { exact: true }).fill("Calle Ejemplo 1");
  await page.getByLabel("City").fill("Ciudad de México");
  await page.getByLabel("Postal code").fill("01000");
  await typeCard(page);
  await payButton(page).click();
  await expect(page.getByTestId("country-held")).toHaveText("We can't take payments from Mexico online yet. Contact support and we'll set it up with you.");
  await expect(page.getByRole("link", { name: "Contact support" })).toBeVisible();
  await expect(page.getByTestId("payment-panel")).toHaveCount(0);
  expect((await stripeCalls(page)).filter((c) => c.fn === "confirmPayment")).toHaveLength(0);
  expect(callsTo(db, "POST", /\/subscribe$/)).toHaveLength(1);
});

test("PW-39: the total changed between preview and pay: the new total, nothing charged", async ({ page }) => {
  const db = await readyCheckout(page, { subscribe: [{ status: 409, body: { code: "total_changed", message: "x", total: 10800 } }] });
  db.preview.push({ ...{ subtotal: 9900, tax: 900, total: 10800, tax_note: "sales_tax", lines: [], today: 10800, then: { amount: 9900, every: "month" } } });
  await payButton(page).click();
  await expect(alert(page)).toContainText("The total changed to $108.00 because of your address. Check it and pay again.");
  await expect(payButton(page)).toHaveText("Pay $108.00 and upgrade");
  expect((await stripeCalls(page)).filter((c) => c.fn === "confirmPayment")).toHaveLength(0);
  await payButton(page).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  const subs = callsTo(db, "POST", /\/subscribe$/);
  expect(subs.map((c) => c.body?.expected_total)).toEqual([10779, 10800]);
  expect(subs[0].key).not.toBe(subs[1].key);
});

test("PW-40: Free to Team annual: $948 plus tax, renews a year out", async ({ page }) => {
  const db = await openCheckout(page);
  await page.getByTestId("interval-year").click();
  await fillAddress(page);
  await typeCard(page);
  await expect(page.getByTestId("summary-total").last()).toContainText("$1,032.14");
  await expect(page.getByTestId("charge-line")).toContainText("then $948.00 plus tax every year on");
  await expect(page.getByText("Save 20%")).toBeVisible();
  await payButton(page).click();
  await expect(page.getByTestId("checkout-success")).toBeVisible();
  expect(callsTo(db, "POST", /\/subscribe$/)[0].body).toMatchObject({ interval: "year", expected_total: 103214 });
});

test("the period choice is a radio group the arrow keys move", async ({ page }) => {
  await openCheckout(page);
  const group = page.getByRole("radiogroup", { name: "Billing period" });
  await group.getByRole("radio", { name: /Monthly/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: /Annual/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /Annual/ })).toBeFocused();
});

test("a stale summary: our words and the latest state, no retry by itself", async ({ page }) => {
  const db = await readyCheckout(page);
  db.summary = { ...db.summary, version: 9 };
  await payButton(page).click();
  await expect(alert(page)).toContainText("Billing changed a moment ago. Here's the latest.");
  expect(callsTo(db, "POST", /\/subscribe$/)).toHaveLength(1);
});

test("too many tries: our words", async ({ page }) => {
  await readyCheckout(page, { subscribe: [{ status: 429, body: { code: "too_many_attempts", message: "x" } }] });
  await payButton(page).click();
  await expect(alert(page)).toContainText(DECLINES.rate_limited.title);
});

test("someone else is upgrading: no second checkout", async ({ page }) => {
  const { mockBilling } = await import("./billing-mock");
  await mockBilling(page, { summary: freeSummary({ checkout_lock_by: "Sam Ortiz" }) });
  await page.goto("/settings/billing/upgrade/");
  await expect(page.getByTestId("checkout-locked")).toContainText("Sam Ortiz is upgrading right now.");
  await expect(page.getByTestId("card-field")).toHaveCount(0);
});

test("missing fields: Pay says what's missing and each field its error, after a press", async ({ page }) => {
  await openCheckout(page);
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Enter your card to pay.").locator("visible=true")).toBeVisible();
  await page.getByLabel("Billing email").fill("dana@");
  await pressPay(page);
  await expect(page.getByText("Enter an email like name@company.com")).toBeVisible();
  await expect(page.getByText("Enter the street address")).toBeVisible();
  expect((await stripeCalls(page)).filter((c) => c.fn === "confirmPayment")).toHaveLength(0);
  await axe(page);
});

test("the checkout passes axe when ready and after a decline", async ({ page }) => {
  await readyCheckout(page, { stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "generic_decline" } }] } });
  await axe(page);
  await payButton(page).click();
  await expect(alert(page)).toBeVisible();
  await axe(page);
});

test("the config's prices drive every amount: no price is written in the page", async ({ page }) => {
  await openCheckout(page, { config: { ...CONFIG, prices: { ...CONFIG.prices, team_month: { amount: 12900, interval: "month" }, team_year: { amount: 123600, interval: "year" } } } });
  await expect(page.getByTestId("interval-month")).toHaveText("Monthly $129");
  await expect(page.getByTestId("interval-year")).toHaveText("Annual $103/mo");
});
