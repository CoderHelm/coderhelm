import type { Handler } from "./index";
import { EMAIL, SENTENCE, TOKEN } from "./long";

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
  // The staff billing pages: a long team name, an unbroken id and every list filled.
  const TEAM = `TEAM#${TOKEN}`;
  const row = { team_id: TEAM, name: NAME, plan: "team", state: "past_due", internal: false, interval: "year", monthly_amount: 7900, runs: 1234567, build_minutes: 7654321, dispute_block: false };
  if (method === "GET" && path === "/api/admin/billing/teams") return { teams: [row] };
  if (method === "GET" && path.startsWith("/api/admin/billing/teams/")) {
    const at = "2026-12-12T15:00:00Z";
    return {
      ...row,
      version: 9,
      current_period_end: "2027-12-12T15:00:00Z",
      cancel_at_period_end: false,
      past_due_since: at,
      restricted_until: "2027-01-25T15:00:00Z",
      billing_email: EMAIL,
      billing_name: NAME,
      stripe: { customer_id: `cus_TEST_${TOKEN}`, subscription_id: `sub_TEST_${TOKEN}`, dashboard_url: `https://dashboard.stripe.com/test/customers/cus_TEST_${TOKEN}` },
      default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
      discount: { coupon_id: TOKEN, label: SENTENCE },
      invoices: [{ id: `in_TEST_${TOKEN}`, number: `CH-${TOKEN}`, created: at, total: 123456789, amount_paid: 123456789, refunded: 4000, status_chip: "partly_refunded", pdf_url: null }],
      events: [{ id: "evt_TEST_0001", type: `customer.subscription.${TOKEN}`, at }],
      relay_installs: [{ install_id: `ins_TEST_${TOKEN}`, address: `${TOKEN}.coderhelm.com`, state: "past_due", since: at }],
      tax: { country: "MX", tax_ids: [{ type: "mx_rfc", value_masked: TOKEN, verification: "pending" }], exempt: "exempt", certificate: { kind: "exempt", received_at: at, staff: EMAIL }, hold_override: false, held_country: "MX" },
    };
  }
  if (method === "GET" && path === "/api/admin/billing/installs") {
    return {
      min_version: "v1.6.0",
      installs: [{ install_id: `ins_TEST_${TOKEN}`, address: `${TOKEN}.coderhelm.com`, cloudfront: `${TOKEN}.cloudfront.net`, state: "stopped", billing_team: TEAM, billing_team_name: NAME, version: "v1.4.2", too_old: true, free_until: null, since: "2026-12-12T15:00:00Z" }],
    };
  }
  return undefined;
};
