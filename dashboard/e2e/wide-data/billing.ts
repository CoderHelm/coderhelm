import type { Handler } from "./index";
import { EMAIL, TOKEN } from "./long";

// Billing (the checkout and the card page) with a long name on invoices, a
// long email and an unbroken token in the address, so the order summary and
// the form wrap instead of scrolling. Stripe.js isn't loaded here (every
// other host is refused), so the card field shows its load problem, which
// must fit too.

const NAME = `Acme ${TOKEN}`;

export const billingData: Handler = ({ method, path }) => {
  if (method === "GET" && path === "/api/billing/config") {
    return {
      publishable_key: "pk_TEST_PLACEHOLDER",
      mode: "test",
      enforced: true,
      prices: {
        team_month: { amount: 9900, interval: "month" },
        team_year: { amount: 94800, interval: "year" },
        relay_month: { amount: 1900, interval: "month" },
        relay_year: { amount: 19000, interval: "year" },
      },
    };
  }
  if (method === "GET" && path === "/api/billing/summary") {
    return {
      plan: "free",
      state: "free",
      internal: false,
      version: 1,
      cancel_at_period_end: false,
      next_charge: null,
      managers: [{ name: "Dana Lee", email: EMAIL }],
      checkout_lock_by: null,
      can_manage: true,
      billing_email: EMAIL,
      billing_name: NAME,
      address: { country: "US", line1: `1 ${TOKEN} Street`, city: "New York", state: "NY", postal_code: "10001" },
      default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
      tax_ids: [],
      open_invoice: null,
      relay_installs: [],
      checkout_pending: null,
    };
  }
  if (method === "POST" && path === "/api/billing/preview") {
    return {
      subtotal: 9900,
      tax: 879,
      total: 10779,
      tax_note: "sales_tax",
      lines: [{ description: "Team, monthly", amount: 9900 }],
      today: 10779,
      then: { amount: 9900, every: "month" },
    };
  }
  return undefined;
};
