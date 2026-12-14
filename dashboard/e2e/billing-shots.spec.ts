import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SHOTS_DIR, fillAddress, freeSummary, mockBilling, payButton, pickCountry, typeCard, type BillingBackend } from "./billing-mock";

// The design gate's pictures (spec 16.16): every state of the checkout and
// the card form, at 1440x900, 1280x800 and 390x844, dark (the dashboard has
// one theme), with the Stripe.js stand-in and invented data. Each state is
// also checked with axe and its accessibility tree compared with the one
// committed next to this file. Tasks 4b and 4c add their screens' rows.
//
//   BILLING_SHOTS_DIR=/some/dir npx playwright test e2e/billing-shots.spec.ts
//   (add --update-snapshots after a deliberate change to the words or structure)

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

const declined = { error: { type: "card_error", code: "card_declined", decline_code: "generic_decline" } };

interface State {
  name: string;
  path?: string;
  init?: Parameters<typeof mockBilling>[1];
  /** Brings the page to the state; returns when it shows. */
  go: (page: Page, db: BillingBackend) => Promise<void>;
  /** Stays on screen mid-action: no tree or axe comparison (Stripe's 3DS window, a spinner). */
  transient?: boolean;
}

const ready = async (page: Page) => expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
const filled = async (page: Page) => {
  await ready(page);
  await fillAddress(page);
  await typeCard(page);
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "false");
};
const pay = async (page: Page) => payButton(page).click();
const germany = async (page: Page) => {
  await ready(page);
  await pickCountry(page, "Germany");
  await page.getByLabel("Address", { exact: true }).fill("Beispielstrasse 1");
  await page.getByLabel("City").fill("Berlin");
  await page.getByLabel("Postal code").fill("10115");
  await typeCard(page);
  await page.getByLabel("VAT number").fill("DE123456789");
  await page.getByLabel("VAT number").blur();
};
const cardTeam = (over = {}) =>
  freeSummary({
    plan: "team",
    state: "active",
    billing_name: "Acme",
    billing_email: "ap@example.com",
    address: { country: "US", postal_code: "94107", line1: "1 Example Way", city: "San Francisco", state: "CA" },
    default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
    ...over,
  });

/** Every state the gate looks at. A state missing here fails the count below. */
export const STATES: State[] = [
  {
    name: "checkout-loading",
    go: async (page) => {
      await expect(page.getByTestId("checkout-loading")).toBeVisible();
    },
    init: { summaryDelayMs: 60_000 } as never,
    transient: true,
  },
  { name: "checkout-empty", go: ready },
  { name: "checkout-filled", go: filled },
  {
    name: "checkout-field-errors",
    go: async (page) => {
      await ready(page);
      await page.getByLabel("Billing email").fill("dana@");
      await payButton(page).click({ force: true });
      await expect(page.getByText("Enter the street address")).toBeVisible();
    },
  },
  {
    name: "checkout-recomputing-tax",
    go: async (page, db) => {
      await filled(page);
      db.previewDelayMs = 60_000;
      await page.getByLabel("ZIP code").fill("10002");
      await expect(payButton(page)).toHaveAttribute("aria-disabled", "true");
    },
    transient: true,
  },
  {
    name: "checkout-paying",
    init: { stub: { delayMs: 60_000 } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(payButton(page)).toContainText(/Paying|Waiting for your bank/);
    },
    transient: true,
  },
  {
    name: "checkout-3ds",
    init: { stub: { confirm: ["3ds"] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("stub-3ds")).toBeVisible();
      await expect(payButton(page)).toContainText("Waiting for your bank");
    },
    transient: true,
  },
  {
    name: "checkout-3ds-failed",
    init: { stub: { confirm: ["3ds"] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await page.getByRole("button", { name: "Fail" }).click();
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "checkout-declined",
    init: { stub: { confirm: [declined] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "checkout-declined-insufficient-funds",
    init: { stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "insufficient_funds" } }] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "checkout-stripe-down",
    init: { subscribe: [{ status: 503, body: { code: "stripe_unavailable", message: "x" } }] },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "checkout-rate-limited",
    init: { subscribe: [{ status: 429, body: { code: "too_many_attempts", message: "x" } }] },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "checkout-total-changed",
    init: { subscribe: [{ status: 409, body: { code: "total_changed", message: "x", total: 10800 } }] },
    go: async (page, db) => {
      await filled(page);
      db.preview.push({ subtotal: 9900, tax: 900, total: 10800, tax_note: "sales_tax", lines: [], today: 10800, then: { amount: 9900, every: "month" } });
      await pay(page);
      await expect(payButton(page)).toHaveText("Pay $108.00 and upgrade");
    },
  },
  {
    name: "checkout-vat-checking",
    init: { vat: ["pending", "pending", "pending", "pending", "pending", "pending", "pending", "pending", "pending", "pending"] },
    go: async (page) => {
      await germany(page);
      await expect(page.getByTestId("tax-status")).toContainText("Checking your VAT number");
    },
    transient: true,
  },
  {
    name: "checkout-vat-verified",
    init: { vat: ["verified"] },
    go: async (page) => {
      await germany(page);
      await expect(page.getByTestId("tax-status")).toContainText("Verified");
      await expect(page.getByTestId("summary-tax").last()).toContainText("Reverse charge");
    },
  },
  {
    name: "checkout-vat-unverified",
    init: { vat: ["unverified"] },
    go: async (page) => {
      await germany(page);
      await expect(page.getByText("We couldn't verify this VAT number.")).toBeVisible();
    },
  },
  {
    name: "checkout-held-country",
    init: { subscribe: [{ status: 422, body: { code: "country_held", message: "x" } }] },
    go: async (page) => {
      await ready(page);
      await pickCountry(page, "Mexico");
      await page.getByLabel("Address", { exact: true }).fill("Calle Ejemplo 1");
      await page.getByLabel("City").fill("Ciudad de Mexico");
      await page.getByLabel("Postal code").fill("01000");
      await typeCard(page);
      await pay(page);
      await expect(page.getByTestId("country-held")).toBeVisible();
    },
  },
  {
    name: "checkout-annual",
    go: async (page) => {
      await ready(page);
      await page.getByTestId("interval-year").click();
      await fillAddress(page);
      await typeCard(page);
      await expect(payButton(page)).toContainText("$1,032.14");
    },
  },
  {
    name: "checkout-success",
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("checkout-success")).toBeVisible();
    },
  },
  {
    name: "checkout-pending",
    init: { summary: freeSummary({ state: "checkout_pending", checkout_pending: { invoice_id: "in_TEST_0001" } }) },
    go: async (page) => {
      await expect(page.getByTestId("checkout-pending")).toBeVisible();
    },
  },
  {
    name: "checkout-someone-else-upgrading",
    init: { summary: freeSummary({ checkout_lock_by: "Sam Ortiz" }) },
    go: async (page) => {
      await expect(page.getByTestId("checkout-locked")).toBeVisible();
    },
  },
  {
    name: "checkout-no-permission",
    init: {
      summary: freeSummary({ can_manage: false, managers: [{ name: "Dana Lee" }, { name: "Sam Ortiz" }] }),
      me: { user_id: "u_lee", team_id: "t_acme", email: "lee@example.com", name: "Lee Park", role: "member", capabilities: ["view", "billing.view"], platform_admin: false },
    },
    go: async (page) => {
      await expect(page.getByTestId("checkout-no-permission")).toBeVisible();
    },
  },
  {
    name: "checkout-internal",
    init: { summary: freeSummary({ internal: true, state: "internal", plan: "team" }) },
    go: async (page) => {
      await expect(page.getByTestId("checkout-internal")).toBeVisible();
    },
  },
  {
    name: "card-replace",
    path: "/settings/billing/card/",
    init: { summary: cardTeam() },
    go: async (page) => {
      await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
      await typeCard(page, "5555 5555 5555 4444");
    },
  },
  {
    name: "card-declined",
    path: "/settings/billing/card/",
    init: { summary: cardTeam(), stub: { setup: [declined] } },
    go: async (page) => {
      await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
      await typeCard(page, "4000 0000 0000 0002");
      await page.getByTestId("card-dialog-save").click();
      await expect(page.getByTestId("payment-alert")).toBeVisible();
    },
  },
  {
    name: "card-3ds",
    path: "/settings/billing/card/",
    init: { summary: cardTeam(), stub: { setup: ["3ds"] } },
    go: async (page) => {
      await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
      await typeCard(page, "4000 0027 6000 3184");
      await page.getByTestId("card-dialog-save").click();
      await expect(page.getByTestId("stub-3ds")).toBeVisible();
    },
    transient: true,
  },
  {
    name: "card-update-and-pay",
    path: "/settings/billing/card/",
    init: { summary: cardTeam({ state: "past_due", open_invoice: { id: "in_TEST_0007", number: "CH-0042-0007", amount_due: 10779, attempt_count: 2 } }) },
    go: async (page) => {
      await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
      await typeCard(page);
    },
  },
];

test("every state of the checkout and the card form has a picture", () => {
  // Spec 16.16: empty, filled, errors, decline, 3DS, success, VAT, held country, loading, and the rest.
  const need = ["checkout-loading", "checkout-empty", "checkout-filled", "checkout-field-errors", "checkout-declined", "checkout-3ds", "checkout-3ds-failed", "checkout-success", "checkout-vat-checking", "checkout-vat-verified", "checkout-vat-unverified", "checkout-held-country", "card-replace", "card-declined", "card-3ds", "card-update-and-pay"];
  const names = STATES.map((s) => s.name);
  for (const n of need) expect(names, n).toContain(n);
  expect(new Set(names).size).toBe(names.length);
  expect(STATES.length).toBe(27);
});

for (const state of STATES) {
  test(`shot: ${state.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    for (const vp of WIDTHS) {
      // A fresh browser context per width: nothing carries over between pictures.
      const ctx = await browser.newContext({ viewport: vp, reducedMotion: "reduce", hasTouch: vp.width < 500 });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
      const db = await mockBilling(page, structuredClone({ ...(state.init ?? {}) }) as Parameters<typeof mockBilling>[1]);
      if ((state.init as { summaryDelayMs?: number } | undefined)?.summaryDelayMs) await page.route("**/api/billing/summary", () => new Promise(() => {}));
      await page.goto(state.path ?? "/settings/billing/upgrade/");
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await state.go(page, db);
      // The picture starts at the top of the page, wherever the last step scrolled to.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.querySelectorAll("main, [data-scroll-root]").forEach((el) => el.scrollTo?.(0, 0));
      });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${state.name} scrolls sideways at ${vp.width}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(SHOTS_DIR, `${state.name}-${vp.width}.png`), fullPage: !state.transient });
      if (vp.width === 1280 && !state.transient) {
        const r = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        await expect(page.locator("main")).toMatchAriaSnapshot({ name: `${state.name}.aria.yml` });
      }
      await ctx.close();
    }
  });
}

test("shot: checkout-phone-summary-open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
  await mockBilling(page);
  await page.goto("/settings/billing/upgrade/");
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await filled(page);
  await page.getByTestId("summary-bar").click();
  await expect(page.getByTestId("order-summary-phone")).toBeVisible();
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, "checkout-phone-summary-open-390.png"), fullPage: true });
});
