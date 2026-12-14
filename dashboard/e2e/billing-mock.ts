import { expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { BillingConfig, BillingSummary, Preview, SubscribeResponse } from "../src/lib/billing";

// One mocked backend for the billing screens (checkout, card dialog), and
// the Stripe.js stand-in (e2e/stripe-stub.js) for every js.stripe.com
// request. Nothing reaches a real backend or Stripe. Shared by the billing
// specs of tasks 4a, 4b and 4c. Every name, address and number is invented:
// the team is Acme, its people Dana Lee and Sam Ortiz.

export const STUB = fs.readFileSync(path.join(__dirname, "stripe-stub.js"), "utf8");
export const SHOTS_DIR = process.env.BILLING_SHOTS_DIR || path.join("test-results", "billing-shots");

export const CONFIG: BillingConfig = {
  publishable_key: "pk_TEST_PLACEHOLDER",
  mode: "test",
  prices: {
    team_month: { amount: 9900, interval: "month" },
    team_year: { amount: 94800, interval: "year" },
    relay_month: { amount: 1900, interval: "month" },
    relay_year: { amount: 19000, interval: "year" },
  },
  enforced: true,
};

export function freeSummary(over: Partial<BillingSummary> = {}): BillingSummary {
  return {
    plan: "free",
    state: "free",
    internal: false,
    version: 3,
    cancel_at_period_end: false,
    next_charge: null,
    managers: [{ name: "Dana Lee", email: "dana@example.com" }, { name: "Sam Ortiz", email: "sam@example.com" }],
    checkout_lock_by: null,
    can_manage: true,
    tax_ids: [],
    open_invoice: null,
    relay_installs: [],
    checkout_pending: null,
    ...over,
  };
}

export interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  key: string | null;
  ifMatch: string | null;
}

/** A scripted API answer: a body (200), or `{ status, body }`. */
export type Answer = { status: number; body: unknown } | Record<string, unknown>;

export interface BillingBackend {
  me: Record<string, unknown>;
  selfHosted: boolean;
  /** null: the gateway has no billing (404 on config). */
  config: BillingConfig | null;
  summary: BillingSummary;
  /** Answers for POST /subscribe, in order; after the list, requires_confirmation. */
  subscribe: Answer[];
  /** Answers for POST /preview, in order; after the list, the tax rule below. */
  preview: Answer[];
  /** Verification for a VAT number: the first for POST /tax-ids, then one per summary read after it. */
  vat: string[];
  /** Routes that answer 503. */
  down: Set<string>;
  previewDelayMs: number;
  calls: Call[];
  stripeRequests: string[];
}

/** Tax the way the CI account is set up: New York collects 8.875%, an EU VAT number is reverse charge, elsewhere none. */
export function previewFor(body: { interval: string; address?: Record<string, string>; tax_id?: { type: string } }): Preview {
  const subtotal = body.interval === "year" ? 94800 : 9900;
  const a = body.address;
  const ny = a?.country === "US" && a?.state === "NY";
  const reverse = !!body.tax_id && ["eu_vat", "gb_vat"].includes(body.tax_id.type);
  const tax = ny ? Math.round(subtotal * 0.08875) : 0;
  return {
    subtotal,
    tax,
    total: subtotal + tax,
    tax_note: reverse ? "reverse_charge" : tax > 0 ? "sales_tax" : undefined,
    lines: [{ description: body.interval === "year" ? "Team, annual" : "Team, monthly", amount: subtotal }],
    today: subtotal + tax,
    then: { amount: subtotal, every: body.interval === "year" ? "year" : "month" },
  };
}

export const ME = {
  user_id: "u_dana",
  team_id: "t_acme",
  github_login: null,
  email: "dana@example.com",
  name: "Dana Lee",
  avatar_url: "",
  role: "admin",
  capabilities: ["view", "view_team", "own_account", "billing.view", "billing.manage", "people"],
  platform_admin: false,
};

export async function mockBilling(page: Page, init: Partial<BillingBackend> & { stub?: Record<string, unknown> } = {}): Promise<BillingBackend> {
  const db: BillingBackend = {
    me: { ...ME },
    selfHosted: false,
    config: CONFIG,
    summary: freeSummary(),
    subscribe: [],
    preview: [],
    vat: [],
    down: new Set(),
    previewDelayMs: 0,
    calls: [],
    stripeRequests: [],
    ...init,
  };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const answer = (r: Route, a: Answer) => ("status" in a && typeof a.status === "number" && "body" in a ? json(r, a.body, a.status as number) : json(r, a));
  const bump = () => {
    db.summary = { ...db.summary, version: db.summary.version + 1 };
  };

  await page.addInitScript((s) => {
    (window as unknown as { __stripeStub: unknown }).__stripeStub = s;
  }, init.stub ?? {});
  await page.route((url) => url.pathname === "/runtime-config.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: db.selfHosted ? `window.__CODERHELM_CONFIG__ = ${JSON.stringify({ apiUrl: "", streamUrl: "", selfHosted: true, siteUrl: null })};` : "",
    }),
  );
  // Everything off this machine is refused, except Stripe.js, which is the stub.
  await page.route((url) => !["localhost", "127.0.0.1"].includes(url.hostname), (r) => {
    const u = new URL(r.request().url());
    if (/(^|\.)stripe\.com$/.test(u.hostname)) {
      db.stripeRequests.push(u.toString());
      if (u.hostname === "js.stripe.com") return r.fulfill({ contentType: "text/javascript", body: STUB });
    }
    return r.abort();
  });
  await page.route((url) => ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/(api|auth)\//.test(url.pathname), async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const p = url.pathname.replace(/\/$/, "");
    const method = req.method();
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    const h = req.headers();
    db.calls.push({ method, path: p, body, key: h["idempotency-key"] ?? null, ifMatch: h["if-match"] ?? null });

    if (p === "/api/me") return json(r, db.me);
    if (p === "/api/teams") return json(r, { teams: [{ team_id: "t_acme", org: "Acme", status: "active", current: true }] });
    if (p === "/api/banners") return json(r, { banners: [] });
    if (p === "/api/usage") return json(r, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    // A team with its model key saved (no "Connect your model provider" banner).
    if (p === "/api/settings/model-provider") return json(r, { provider: "anthropic", api_key_masked: "sk-ant-•••• TEST", primary_model: null, heavy_model: null });
    if (!p.startsWith("/api/billing")) return json(r, {});

    if (db.selfHosted) return json(r, { code: "not_found", message: "Not found" }, 404);
    if (db.down.has(p)) return json(r, { code: "stripe_unavailable", message: "We couldn't reach our payment provider. Nothing changed. Try again in a minute." }, 503);
    if (p === "/api/billing/config") return db.config ? json(r, db.config) : json(r, { code: "not_found", message: "Not found" }, 404);
    if (p === "/api/billing/summary") {
      // The VAT answers start once a number has been added (POST /tax-ids).
      const status = db.summary.tax_ids?.length ? db.vat.shift() : undefined;
      if (status) db.summary = { ...db.summary, tax_ids: [{ type: "eu_vat", value_masked: "DE•••789", verification: status }] };
      return json(r, db.summary);
    }
    if (p === "/api/billing/preview") {
      if (db.previewDelayMs) await new Promise((res) => setTimeout(res, db.previewDelayMs));
      const a = db.preview.shift();
      if (a) return answer(r, a);
      return json(r, previewFor(body as never));
    }
    // Every change needs both headers (the gateway answers 400 without them).
    if (method !== "GET" && (!h["idempotency-key"] || !h["if-match"])) return json(r, { code: "bad_request", message: "missing headers" }, 400);
    if (method !== "GET" && Number(h["if-match"]) !== db.summary.version) return json(r, { code: "stale", message: "Billing changed a moment ago. Here's the latest." }, 409);

    if (p === "/api/billing/subscribe") {
      const a = db.subscribe.shift();
      if (a) return answer(r, a);
      bump();
      db.summary = { ...db.summary, state: "checkout_pending", checkout_pending: { invoice_id: "in_TEST_0001" } };
      const res: SubscribeResponse = { status: "requires_confirmation", client_secret: "pi_TEST_0001_secret_TEST", kind: "payment" };
      return json(r, res);
    }
    if (p === "/api/billing/subscribe/confirm") {
      bump();
      if (db.summary.state === "checkout_pending" || db.summary.state === "free") {
        db.summary = {
          ...db.summary,
          plan: "team",
          state: "active",
          interval: "month",
          checkout_pending: null,
          default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
          next_charge: { amount: 10779, at: "2027-01-12T00:00:00Z" },
        };
      }
      return json(r, db.summary);
    }
    if (p === "/api/billing/subscribe/abandon") {
      bump();
      db.summary = { ...db.summary, state: "free", checkout_pending: null, checkout_lock_by: null };
      return json(r, db.summary);
    }
    if (p === "/api/billing/tax-ids") {
      bump();
      db.summary = { ...db.summary, tax_ids: [{ type: "eu_vat", value_masked: "DE•••789", verification: db.vat.shift() ?? "pending" }] };
      return json(r, db.summary);
    }
    if (p === "/api/billing/card/setup") {
      bump();
      return json(r, { client_secret: "seti_TEST_0001_secret_TEST" });
    }
    if (p === "/api/billing/card/default") {
      bump();
      const paid = db.summary.open_invoice ? [db.summary.open_invoice.id] : [];
      db.summary = {
        ...db.summary,
        default_pm: { brand: "mastercard", last4: "4444", exp_month: 3, exp_year: 2030 },
        open_invoice: null,
        state: db.summary.state === "past_due" || db.summary.state === "restricted" ? "active" : db.summary.state,
      };
      return json(r, { ...db.summary, paid_invoices: paid });
    }
    const pi = p.match(/^\/api\/billing\/invoices\/([^/]+)\/pay-intent$/);
    if (pi) return json(r, { client_secret: "pi_TEST_0002_secret_TEST", amount_due: db.summary.open_invoice?.amount_due ?? 10779 });
    return json(r, { code: "not_mocked", message: `not mocked: ${method} ${p}` }, 404);
  });
  return db;
}

export const callsTo = (db: BillingBackend, method: string, re: RegExp) => db.calls.filter((c) => c.method === method && re.test(c.path));

/** The stub's record of Stripe.js calls. */
export async function stripeCalls(page: Page): Promise<{ fn: string; args: Record<string, unknown> }[]> {
  await page.waitForLoadState();
  // Kept in the tab's session storage, so calls made before a page change still count.
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("__stripeStubCalls") || "[]"));
}

/** Scripts the next Stripe.js answers from a test, after the page has loaded. */
export async function scriptStripe(page: Page, s: { confirm?: unknown[]; setup?: unknown[]; retrieve?: string; delayMs?: number }) {
  await page.evaluate((x) => Object.assign((window as unknown as { __stripeStub: Record<string, unknown> }).__stripeStub, x), s);
}

/** Types a card into the stub's fields (whichever card field is on the page). */
export async function typeCard(page: Page, number = "4242 4242 4242 4242", scope = page.locator("body")) {
  await scope.getByLabel("Card number").fill(number);
  await scope.getByLabel("Expiration date").fill("08 / 28");
  await scope.getByLabel("Security code").fill("123");
}

/** A full New York billing address (the CI account collects tax there). */
export async function fillAddress(page: Page, a: { line1?: string; city?: string; state?: string; zip?: string } = {}) {
  await page.getByLabel("Address", { exact: true }).fill(a.line1 ?? "100 Example Street");
  await page.getByLabel("City").fill(a.city ?? "New York");
  if (a.state !== "") {
    await page.getByTestId("billing-state").click();
    await page.getByRole("option", { name: a.state ?? "New York", exact: true }).click();
  }
  await page.getByLabel("ZIP code").fill(a.zip ?? "10001");
}

/** Picks a country in the country picker. */
export async function pickCountry(page: Page, name: string) {
  await page.getByTestId("billing-country").click();
  await page.getByPlaceholder("Search countries").fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

/** Opens the checkout with a backend, and waits for the card fields to be ready. */
export async function openCheckout(page: Page, init: Parameters<typeof mockBilling>[1] = {}, q = "") {
  const db = await mockBilling(page, init);
  await page.goto(`/settings/billing/upgrade/${q}`);
  await expect(page.getByRole("heading", { name: "Upgrade to Team", level: 1 })).toBeVisible();
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  return db;
}

/** A filled, ready checkout: NY address (tax $8.79), card typed. */
export async function readyCheckout(page: Page, init: Parameters<typeof mockBilling>[1] = {}) {
  const db = await openCheckout(page, init);
  await fillAddress(page);
  await typeCard(page);
  await expect(page.getByTestId("summary-total").last()).toContainText("$107.79");
  await expect(payButton(page)).toHaveAttribute("aria-disabled", "false");
  return db;
}

/** Presses Pay while it says it won't pay (aria-disabled): it shows what's missing. */
export const pressPay = (page: Page) => payButton(page).click({ force: true });

/** The Pay button that is showing (the summary's on a wide screen, the form's on a phone). */
export const payButton = (page: Page) => page.getByTestId("pay").locator("visible=true").first();
