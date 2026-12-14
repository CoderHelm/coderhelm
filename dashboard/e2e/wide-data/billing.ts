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
  // The Billing page: the usage meters, Stripe's health and a long invoice list.
  if (method === "GET" && path === "/api/billing/usage") {
    return {
      month: "2026-12",
      resets_at: "2027-01-01T00:00:00Z",
      plan: "free",
      limits: { runs: 25, reviews: 100, repos: 2, build_minutes: 1000 },
      used: { runs: 24, reviews: 99, repos: 2, build_minutes: 990 },
      runs_by_kind: { ticket: 20, plan: 2, alert: 1, security: 1, tests: 0, plugin: 0 },
      waiting: { runs: 12, reviews: 40 },
    };
  }
  if (method === "GET" && path === "/api/billing/status") return { stripe: "degraded" };
  if (method === "GET" && path === "/api/billing/invoices") {
    return {
      invoices: Array.from({ length: 12 }, (_, i) => ({
        id: `in_TEST_${1000 + i}`,
        number: `CH-${TOKEN.slice(0, 24)}-${1000 + i}`,
        created: "2026-12-12T15:00:00Z",
        period_start: "2026-12-12T15:00:00Z",
        period_end: "2027-12-12T15:00:00Z",
        status_chip: i % 3 === 0 ? "partly_refunded" : "paid",
        amount_due: 103214123,
        amount_paid: 103214123,
        total: 103214123,
        tax: 8414123,
        refunded: 4000000,
        pdf_url: `https://files.example.com/${TOKEN}.pdf`,
      })),
      next_cursor: null,
    };
  }
  return undefined;
};
