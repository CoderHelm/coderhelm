import type { Page, Route } from "@playwright/test";
import type { BillingSummary, Preview } from "../src/lib/billing";
import type { BillingUsage, InvoiceDetail, InvoiceRow } from "../src/lib/billing-team";
import { CONFIG, ME, freeSummary, mockBilling, type Answer, type BillingBackend } from "./billing-mock";

// The Billing page's half of the mocked billing API (usage, invoices, the
// plan changes, details), layered over billing-mock.ts: routes added here
// answer first and hand everything else to it. Every name, address and
// number is invented: the team is Acme, its people Dana Lee and Sam Ortiz.

export interface PageBackend extends BillingBackend {
  usage: BillingUsage;
  invoices: InvoiceRow[];
  details: Record<string, Partial<InvoiceDetail>>;
  repos: { name: string; enabled: boolean }[];
  intervalPreview: Preview;
  /** Answers for POST /invoices/{id}/pay, in order; after the list, paid. */
  pay: Answer[];
  /** Answers for any route, by "METHOD /path", in order (an error, a 409). */
  once: Record<string, Answer[]>;
  stripe: "ok" | "degraded";
  modelKey: boolean;
  notifications: Record<string, boolean>;
  audit: { id: string; at: string; actor: string; actor_kind: string; action: string; result: string; detail?: string }[];
}

export const DANA = { ...ME };
export const MEMBER = { user_id: "u_lee", team_id: "t_acme", github_login: null, email: "lee@example.com", name: "Lee Park", avatar_url: "", role: "member", capabilities: ["view", "view_team", "own_account", "billing.view", "runs", "plans"], platform_admin: false };
export const VIEWER = { ...MEMBER, user_id: "u_kim", email: "kim@example.com", name: "Kim Reyes", role: "viewer", capabilities: ["view", "view_team", "own_account", "billing.view"] };
/** The revived Billing role: works like a Member and manages billing. */
export const BILLING_ROLE = { ...MEMBER, user_id: "u_ana", email: "ana@example.com", name: "Ana Cruz", role: "billing", capabilities: ["view", "view_team", "own_account", "billing.view", "billing.manage", "runs", "plans"] };
/** A custom "Finance" role: the baseline reads and billing, nothing else. */
export const FINANCE = { ...MEMBER, user_id: "u_fin", email: "ap@example.com", name: "Pat Lin", role: "custom:finance", capabilities: ["view", "view_team", "own_account", "billing.view", "billing.manage"] };

export function freeUsage(over: Partial<BillingUsage> = {}): BillingUsage {
  return {
    month: "2026-12",
    resets_at: "2027-01-01T00:00:00Z",
    plan: "free",
    limits: { runs: 25, reviews: 100, repos: 2, build_minutes: 1000 },
    used: { runs: 12, reviews: 40, repos: 2, build_minutes: 140 },
    runs_by_kind: { ticket: 9, plan: 2, alert: 1, security: 0, tests: 0, plugin: 0 },
    waiting: { runs: 0, reviews: 0 },
    ...over,
  };
}

export function teamUsage(over: Partial<BillingUsage> = {}): BillingUsage {
  return {
    ...freeUsage(),
    plan: "team",
    limits: { runs: null, reviews: null, repos: null, build_minutes: null },
    used: { runs: 142, reviews: 388, repos: 9, build_minutes: 2210 },
    ...over,
  };
}

const CARD = { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 };

/** Acme on Team, monthly, renewing Jan 12, 2027, with its details on file. */
export function teamSummary(over: Partial<BillingSummary> = {}): BillingSummary {
  return freeSummary({
    plan: "team",
    state: "active",
    interval: "month",
    version: 7,
    current_period_end: "2027-01-12T15:00:00Z",
    next_charge: { amount: 10779, at: "2027-01-12T15:00:00Z" },
    default_pm: CARD,
    billing_email: "ap@example.com",
    billing_name: "Acme",
    address: { line1: "100 Example Street", city: "New York", state: "NY", postal_code: "10001", country: "US" },
    tax_ids: [],
    ...over,
  });
}

export const OPEN_INVOICE = { id: "in_TEST_0007", number: "CH-0042-0007", amount_due: 10779, attempt_count: 2, next_attempt_at: "2026-12-15T15:00:00Z", last_error: { message_key: "generic" } };

export function pastDue(over: Partial<BillingSummary> = {}): BillingSummary {
  return teamSummary({ state: "past_due", past_due_since: "2026-12-12T15:00:00Z", open_invoice: OPEN_INVOICE, ...over });
}

export function restricted(over: Partial<BillingSummary> = {}): BillingSummary {
  return teamSummary({ plan: "free", state: "restricted", past_due_since: "2026-11-28T15:00:00Z", restricted_at: "2026-12-12T15:00:00Z", restricted_until: "2027-01-11T15:00:00Z", open_invoice: OPEN_INVOICE, next_charge: null, ...over });
}

export function invoiceRows(): InvoiceRow[] {
  const row = (n: number, created: string, start: string, end: string, chip: string, total = 10779, refunded = 0): InvoiceRow => ({
    id: `in_TEST_${String(n).padStart(4, "0")}`,
    number: `CH-0042-${String(n).padStart(4, "0")}`,
    created,
    period_start: start,
    period_end: end,
    status_chip: chip,
    amount_due: total,
    amount_paid: chip === "paid" || chip.includes("refund") ? total : 0,
    total,
    tax: Math.round(total - total / 1.08875),
    refunded,
    pdf_url: `https://files.example.com/invoices/CH-0042-${String(n).padStart(4, "0")}.pdf`,
  });
  return [
    row(6, "2026-12-12T15:00:00Z", "2026-12-12T15:00:00Z", "2027-01-12T15:00:00Z", "paid"),
    row(5, "2026-11-12T15:00:00Z", "2026-11-12T15:00:00Z", "2026-12-12T15:00:00Z", "partly_refunded", 10779, 4000),
    row(4, "2026-10-12T15:00:00Z", "2026-10-12T15:00:00Z", "2026-11-12T15:00:00Z", "refunded"),
    row(3, "2026-09-12T15:00:00Z", "2026-09-12T15:00:00Z", "2026-10-12T15:00:00Z", "void"),
    row(2, "2026-08-12T15:00:00Z", "2026-08-12T15:00:00Z", "2026-09-12T15:00:00Z", "paid"),
    row(1, "2026-07-12T15:00:00Z", "2026-07-12T15:00:00Z", "2026-08-12T15:00:00Z", "paid"),
  ];
}

/** Twelve paid months of 2026: more than one page of ten. */
export function manyInvoices(): InvoiceRow[] {
  const out: InvoiceRow[] = [];
  for (let m = 12; m >= 1; m--) {
    const start = `2026-${String(m).padStart(2, "0")}-12T15:00:00Z`;
    out.push({ ...invoiceRows()[0], id: `in_TEST_${1000 + m}`, number: `CH-0042-${1000 + m}`, created: start, period_start: start, period_end: start });
  }
  return out;
}

export function detailFor(row: InvoiceRow, over: Partial<InvoiceDetail> = {}): InvoiceDetail {
  const sub = row.total - row.tax;
  return {
    ...row,
    lines: [{ description: "1 × Team (at $99.00 / month)", amount: sub, quantity: 1, period: { start: row.period_start, end: row.period_end }, proration: false }],
    discount: null,
    tax_lines: row.tax ? [{ amount: row.tax, reason: "standard_rated", label: "Sales tax (New York) 8.875%" }] : [],
    payment: row.status_chip === "open" ? null : { brand: "visa", last4: "4242", paid_at: row.created },
    credit_notes: row.refunded ? [{ number: "CN-0001", amount: row.refunded, refund_amount: row.refunded, pdf_url: "https://files.example.com/credit-notes/CN-0001.pdf", created: "2026-11-20T15:00:00Z" }] : [],
    attempts: [],
    ...over,
  };
}

export async function mockBillingPage(page: Page, init: Partial<PageBackend> & { stub?: Record<string, unknown> } = {}): Promise<PageBackend> {
  const { usage, invoices, details, repos, intervalPreview, pay, once, stripe, modelKey, notifications, audit, ...rest } = init;
  const base = await mockBilling(page, { summary: teamSummary(), ...rest });
  const db = base as PageBackend;
  db.usage = usage ?? (db.summary.plan === "team" ? teamUsage() : freeUsage());
  db.invoices = invoices ?? (db.summary.plan === "free" && db.summary.state === "free" ? [] : invoiceRows());
  db.details = details ?? {};
  db.repos = repos ?? [
    { name: "acme/web", enabled: true },
    { name: "acme/api", enabled: true },
    { name: "acme/infra", enabled: true },
    { name: "acme/docs", enabled: false },
  ];
  db.intervalPreview = intervalPreview ?? {
    subtotal: 94800,
    tax: 0,
    total: 87612,
    lines: [
      { description: "Team, annual, from Dec 12, 2026 to Dec 12, 2027", amount: 94800 },
      { description: "Unused time on Team, monthly", amount: -7188 },
    ],
    today: 87612,
    then: { amount: 94800, every: "year" },
  };
  db.pay = pay ?? [];
  db.once = once ?? {};
  db.stripe = stripe ?? "ok";
  db.modelKey = modelKey ?? true;
  db.notifications = notifications ?? { email_token_warning: true, email_weekly_summary: true };
  db.audit = audit ?? [];

  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const answer = (r: Route, a: Answer) => ("status" in a && typeof a.status === "number" && "body" in a ? json(r, a.body, a.status as number) : json(r, a));
  const bump = (patch: Partial<BillingSummary> = {}) => {
    db.summary = { ...db.summary, ...patch, version: db.summary.version + 1 };
    return db.summary;
  };

  await page.route(
    (url) => ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/api\//.test(url.pathname),
    async (r) => {
      const req = r.request();
      const url = new URL(req.url());
      const p = url.pathname.replace(/\/$/, "");
      const method = req.method();
      const h = req.headers();
      let body: Record<string, unknown> | null = null;
      try {
        body = req.postDataJSON();
      } catch {
        body = null;
      }
      const record = () => db.calls.push({ method, path: p, body, key: h["idempotency-key"] ?? null, ifMatch: h["if-match"] ?? null });

      if (p === "/api/settings/model-provider") return json(r, { provider: "anthropic", api_key_masked: db.modelKey ? "sk-ant-•••• TEST" : null, primary_model: null, heavy_model: null });
      if (p === "/api/repos") return json(r, { repos: db.repos.map((x) => ({ ...x, ticket_source: "github" })) });
      if (p === "/api/notifications") {
        record();
        if (method === "PUT") {
          db.notifications = { ...db.notifications, ...(body as Record<string, boolean>) };
          return r.fulfill({ status: 200, body: "" });
        }
        return json(r, db.notifications);
      }
      if (p === "/api/plugins/flag") return json(r, { enabled: true });
      if (p === "/api/plugins" || p === "/api/plugins/installed") return json(r, { plugins: [] });
      if (p === "/api/audit") {
        record();
        const action = url.searchParams.get("action");
        return json(r, { events: db.audit.filter((e) => !action || e.action === action || e.action.startsWith(`${action}.`)), next: null });
      }
      if (!p.startsWith("/api/billing") && !p.startsWith("/api/relay")) return r.fallback();
      if (db.selfHosted || (!db.config && p !== "/api/billing/config")) return r.fallback();

      const scripted = db.once[`${method} ${p}`];
      if (scripted?.length) {
        record();
        return answer(r, scripted.shift() as Answer);
      }
      if (p === "/api/billing/usage") return json(r, db.usage);
      if (p === "/api/billing/status") return json(r, { stripe: db.stripe });
      if (p === "/api/billing/invoices" && method === "GET") {
        const cursor = url.searchParams.get("cursor");
        const all = db.invoices;
        const from = cursor ? all.findIndex((x) => x.id === cursor) + 1 : 0;
        const page_ = all.slice(from, from + 24);
        return json(r, { invoices: page_, next_cursor: from + 24 < all.length ? page_[page_.length - 1]?.id : null });
      }
      const one = p.match(/^\/api\/billing\/invoices\/([^/]+)$/);
      if (one && method === "GET") {
        const row = db.invoices.find((x) => x.id === one[1]) ?? (db.summary.open_invoice?.id === one[1] ? { ...invoiceRows()[0], id: one[1], number: db.summary.open_invoice.number, status_chip: "open", amount_paid: 0 } : null);
        if (!row) return json(r, { code: "not_found", message: "No such invoice." }, 404);
        return json(r, detailFor(row, db.details[row.id]));
      }
      if (method === "GET") return r.fallback();

      // Changes: both headers, and the version the page read.
      if (!p.startsWith("/api/billing/preview")) {
        record();
        if (!h["idempotency-key"] || !h["if-match"]) return json(r, { code: "bad_request", message: "missing headers" }, 400);
        if (Number(h["if-match"]) !== db.summary.version) return json(r, { code: "stale", message: "Billing changed a moment ago. Here's the latest." }, 409);
      }
      const payM = p.match(/^\/api\/billing\/invoices\/([^/]+)\/pay$/);
      if (payM) {
        const a = db.pay.shift();
        if (a) return answer(r, a);
        db.invoices = db.invoices.map((x) => (x.id === payM[1] ? { ...x, status_chip: "paid", amount_paid: x.total } : x));
        bump({ state: "active", plan: "team", open_invoice: null, past_due_since: undefined, restricted_at: undefined, restricted_until: undefined, next_charge: { amount: 10779, at: "2027-01-12T15:00:00Z" } });
        return json(r, { status: "paid" });
      }
      if (/^\/api\/billing\/invoices\/[^/]+\/send$/.test(p)) return r.fulfill({ status: 204, body: "" });
      if (p === "/api/billing/invoices/archive") return json(r, { url: "/settings/billing?archive=ready" });
      if (p === "/api/billing/restore/preview")
        return json(r, {
          total: 20678,
          lines: [
            { description: "Unpaid invoice", amount: 10779 },
            { description: "New period from today", amount: 9899 },
          ],
        });
      if (p === "/api/billing/details") return json(r, bump(body as Partial<BillingSummary>));
      if (p === "/api/billing/tax-ids" && method === "POST") {
        const v = String((body as { value?: string }).value ?? "");
        if (!/^[A-Z]{2}\d{8,12}$/.test(v)) return json(r, { code: "tax_id_invalid", message: "That tax ID doesn't look right." }, 422);
        return json(r, bump({ tax_ids: [{ id: "txi_TEST_0001", type: String((body as { type?: string }).type), value_masked: `${v.slice(0, 2)}•••${v.slice(-3)}`, verification: "verified" }] }));
      }
      if (/^\/api\/billing\/tax-ids\/[^/]+$/.test(p) && method === "DELETE") return json(r, bump({ tax_ids: [] }));
      if (p === "/api/billing/card" && method === "DELETE") {
        const s = db.summary;
        if (!["canceling", "free", "restricted"].includes(s.state) || s.open_invoice) return json(r, { code: "card_needed", message: "Add another card before removing this one." }, 409);
        return json(r, bump({ default_pm: undefined }));
      }
      if (p === "/api/billing/cancel") return json(r, bump({ state: "canceling", cancel_at_period_end: true, next_charge: null }));
      if (p === "/api/billing/resume") return json(r, bump({ state: "active", cancel_at_period_end: false, next_charge: { amount: 10779, at: "2027-01-12T15:00:00Z" } }));
      if (p === "/api/billing/interval/preview") return json(r, db.intervalPreview);
      if (p === "/api/billing/interval" && method === "POST") {
        const to = (body as { interval?: string }).interval;
        if (to === "year") {
          db.invoices = [{ ...invoiceRows()[0], id: "in_TEST_0100", number: "CH-0042-0100", total: 87612, amount_paid: 87612, period_end: "2027-12-12T15:00:00Z" }, ...db.invoices];
          return json(r, bump({ interval: "year", current_period_end: "2027-12-12T15:00:00Z", next_charge: { amount: 94800, at: "2027-12-12T15:00:00Z" } }));
        }
        return json(r, bump({ scheduled_interval: "month" }));
      }
      if (p === "/api/billing/interval/scheduled" && method === "DELETE") return json(r, bump({ scheduled_interval: undefined }));
      if (p === "/api/billing/stop") return json(r, bump({ state: "free", plan: "free", open_invoice: null, interval: undefined, next_charge: null, current_period_end: undefined }));
      if (p === "/api/billing/refund-request") return json(r, { ticket_id: "TICKET-TEST-1" });
      const relay = p.match(/^\/api\/relay\/installs\/([^/]+)$/);
      if (relay && method === "DELETE") return json(r, bump());
      return r.fallback();
    },
  );
  return db;
}

export { CONFIG, freeSummary };
