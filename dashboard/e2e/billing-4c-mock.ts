import type { Page, Route } from "@playwright/test";
import { ME, freeSummary, mockBilling, type BillingBackend } from "./billing-mock";
import type { BillingSummary } from "../src/lib/billing";
import type { StaffInstallRow, StaffTeamDetail, StaffTeamRow } from "../src/lib/billing-staff";
import type { InstallRelayBilling, RelayLinkView } from "../src/lib/relay-billing";
import type { SupportTicket } from "../src/lib/api";

// The backend for the staff, support, relay and self-hosted billing screens,
// on top of the checkout's (billing-mock.ts: /api/billing/* and Stripe.js).
// Every team, person, install, address and number is invented: Acme, Globex
// and Initech; Dana Lee and Sam Ortiz; acme-prod.coderhelm.com.

export const STAFF = { ...ME, user_id: "u_staff", email: "staff@example.com", name: "Riley Staff", platform_admin: true };

export const ACME = "TEAM#acme";
export const GLOBEX = "TEAM#globex";
export const INITECH = "TEAM#initech";

export function staffRows(): StaffTeamRow[] {
  return [
    { team_id: ACME, name: "Acme", plan: "team", state: "active", internal: false, interval: "month", monthly_amount: 9900, runs: 142, build_minutes: 310, dispute_block: false },
    { team_id: GLOBEX, plan: "free", state: "free", internal: false, interval: null, monthly_amount: 0, runs: 18, build_minutes: 12, dispute_block: false },
    { team_id: INITECH, plan: "team", state: "internal", internal: true, interval: null, monthly_amount: 0, runs: 51, build_minutes: 40, dispute_block: false },
  ];
}

export function acmeDetail(over: Partial<StaffTeamDetail> = {}): StaffTeamDetail {
  return {
    ...staffRows()[0],
    name: "Acme",
    version: 7,
    current_period_end: "2027-01-12T15:00:00Z",
    cancel_at_period_end: false,
    billing_email: "ap@example.com",
    billing_name: "Acme",
    stripe: { customer_id: "cus_TEST_ACME", subscription_id: "sub_TEST_ACME", dashboard_url: "https://dashboard.stripe.com/test/customers/cus_TEST_ACME" },
    default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
    discount: null,
    invoices: [
      { id: "in_TEST_0003", number: "CH-0042-0003", created: "2026-12-12T15:00:00Z", total: 10779, amount_paid: 10779, refunded: 0, status_chip: "paid", pdf_url: null },
      { id: "in_TEST_0002", number: "CH-0042-0002", created: "2026-11-12T15:00:00Z", total: 10779, amount_paid: 10779, refunded: 4000, status_chip: "partly_refunded", pdf_url: null },
      { id: "in_TEST_0001", number: "CH-0042-0001", created: "2026-10-12T15:00:00Z", total: 10779, amount_paid: 10779, refunded: 10779, status_chip: "refunded", pdf_url: null },
    ],
    events: [
      { id: "evt_TEST_0003", type: "invoice.paid", at: "2026-12-12T15:01:00Z" },
      { id: "evt_TEST_0002", type: "customer.subscription.updated", at: "2026-12-12T15:00:30Z" },
      { id: "evt_TEST_0001", type: "invoice.finalized", at: "2026-12-12T15:00:00Z" },
    ],
    relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "included", since: "2026-12-03T15:00:00Z" }],
    tax: {
      country: "US",
      tax_ids: [],
      exempt: "none",
      certificate: null,
      hold_override: false,
      held_country: null,
    },
    ...over,
  };
}

export function installRows(): StaffInstallRow[] {
  return [
    { install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", cloudfront: "d111example.cloudfront.net", state: "included", billing_team: ACME, billing_team_name: "Acme", version: "v1.9.0", too_old: false, since: "2026-12-03T15:00:00Z" },
    { install_id: "ins_TEST_STAGE", address: "globex-stage.coderhelm.com", cloudfront: "d222example.cloudfront.net", state: "free_month", billing_team: null, billing_team_name: null, version: "v1.9.0", too_old: false, free_until: "2027-01-10T15:00:00Z" },
    { install_id: "ins_TEST_OLD", address: "initech-ops.coderhelm.com", cloudfront: "d333example.cloudfront.net", state: "stopped", billing_team: null, billing_team_name: null, version: "v1.4.2", too_old: true, since: "2026-11-20T15:00:00Z" },
    { install_id: "ins_TEST_GF", address: "umbrella-dev.coderhelm.com", cloudfront: "d444example.cloudfront.net", state: "grandfathered", billing_team: null, billing_team_name: null, version: "v1.8.0", too_old: false, since: "2026-12-01T15:00:00Z" },
  ];
}

const created = (h: number) => new Date(Date.UTC(2026, 11, 12, 15 - h)).toISOString();

function ticket(id: string, team_id: string, team_name: string, subject: string, plan: { label: string; paid: boolean } | null, hoursAgo: number, status: SupportTicket["status"] = "open"): SupportTicket {
  return {
    id,
    team_id,
    team_name,
    subject,
    status,
    priority: "normal",
    opened_by_id: "u_x",
    opened_by_email: "dana@example.com",
    opened_by_name: "Dana Lee",
    role: "admin",
    context: { page: "/", item: null, user_agent: "" },
    created_at: created(hoursAgo),
    updated_at: created(hoursAgo),
    last_actor: "customer",
    message_count: 1,
    last_snippet: "It stopped after the last update.",
    last_author_name: "Dana Lee",
    ...(plan ? { plan: { ...plan, reply_due_by: new Date(Date.parse(created(hoursAgo)) + (plan.paid ? 24 : 72) * 3_600_000).toISOString() } } : {}),
  };
}

export function tickets(): SupportTicket[] {
  return [
    ticket("tk_free", GLOBEX, "Globex", "Reviews stopped on one repo", { label: "Free", paid: false }, 30),
    ticket("tk_team", ACME, "Acme", "Can't link Jira", { label: "Team", paid: true }, 2),
    ticket("tk_annual", "TEAM#hooli", "Hooli", "Question about a run's plan", { label: "Team, annual", paid: true }, 5),
    ticket("tk_internal", INITECH, "Initech", "Release notes look odd", { label: "Internal", paid: true }, 6),
    ticket("tk_self", "TEAM#umbrella", "Umbrella", "Update failed on our install", { label: "Self-hosted", paid: false }, 50),
    ticket("tk_paused", "TEAM#soylent", "Soylent", "Runs are waiting", { label: "Paused", paid: false }, 8),
  ];
}

export function linkView(over: Partial<RelayLinkView> = {}): RelayLinkView {
  return {
    install: { address: "acme-prod.coderhelm.com", cloudfront: "d111example.cloudfront.net", registered_at: "2026-11-02T15:00:00Z", version: "v1.9.0", github_orgs: ["acme-inc"] },
    teams: [
      { id: ACME, name: "Acme", plan: "team", can_manage: true, shares_github_org: true },
      { id: GLOBEX, name: "Globex", plan: "free", can_manage: true, shares_github_org: false },
      { id: "TEAM#hooli", name: "Hooli", plan: "free", can_manage: false, shares_github_org: false },
    ],
    ...over,
  };
}

export interface Answer {
  status: number;
  body: unknown;
}

export interface Backend4c {
  billing: BillingBackend;
  rows: StaffTeamRow[];
  detail: StaffTeamDetail | null;
  installs: StaffInstallRow[] | null;
  tickets: SupportTicket[];
  supportView: { team_id: string; team_name: string } | null;
  /** Answers for staff POSTs, in order; after them, success. */
  staff: Answer[];
  link: RelayLinkView | null;
  /** Answers for POST /api/relay/link, in order; after them, the plan's answer. */
  linkAnswers: Answer[];
  relaySubscribe: Answer[];
  /** POST /api/relay/preview's answer (fixed, or for a body); none: an older gateway (404). */
  relayPreview: Answer | ((body: Record<string, unknown> | null) => Answer) | null;
  /** The install's own view of its relay billing (self-hosted). */
  install: InstallRelayBilling | null;
  linkStart: Answer | null;
  calls: { method: string; path: string; body: Record<string, unknown> | null; key: string | null }[];
  /** The team the session is on. */
  sessionTeam: string;
}

export interface Init4c {
  me?: Record<string, unknown>;
  selfHosted?: boolean;
  summary?: BillingSummary;
  stub?: Record<string, unknown>;
  rows?: StaffTeamRow[];
  detail?: StaffTeamDetail | null;
  installs?: StaffInstallRow[] | null;
  tickets?: SupportTicket[];
  supportView?: { team_id: string; team_name: string } | null;
  staff?: Answer[];
  link?: RelayLinkView | null;
  linkAnswers?: Answer[];
  relaySubscribe?: Answer[];
  relayPreview?: Answer | ((body: Record<string, unknown> | null) => Answer) | null;
  install?: InstallRelayBilling | null;
  linkStart?: Answer | null;
  enforced?: boolean;
  /** A gateway with no billing config (404). */
  noBilling?: boolean;
  sessionTeam?: string;
}

/** Self-hosted install: Settings, System's own reads. */
function systemAnswer(p: string, method: string): unknown | undefined {
  if (p === "/api/system/version")
    return {
      self_hosted: true,
      current: { version: "v1.9.0", commit: "abc1234", released_at: "2026-12-01T15:00:00Z", config_fingerprint: null },
      latest: null,
      update_available: false,
      running: false,
      settings: { auto: false, channel: "stable", day: "sun", hour: 3, timezone: "UTC", majors: "ask" },
      history: [],
      install: { stage: "acme", region: "us-east-1" },
    };
  if (p === "/api/system/preflight") return { checked_at: "2026-12-12T10:00:00Z", ready: true, current: "v1.9.0", latest: null, blockers: [], checks: [] };
  if (p === "/api/system/domain")
    return {
      available: true,
      status: "skip",
      code: "none",
      domain: { hostname: null, state: "none", mode: null, current: "d111example.cloudfront.net", target: "d111example.cloudfront.net", records: [] },
      check: { key: "domain", group: "Domain", label: "Your own domain", status: "skip", detail: "CoderHelm uses its AWS address.", fix: null },
    };
  if (p === "/api/system/hybrid" && method === "GET")
    return {
      available: true,
      hosted_url: "https://app.coderhelm.com",
      registered: true,
      install_id: "ins_TEST_PROD",
      cloudfront: "d111example.cloudfront.net",
      verified: true,
      name: { name: "acme-prod", hostname: "acme-prod.coderhelm.com", code: "ok", check: null },
      github: { mode: "hosted", links: [{ installation_id: 1, account: "acme-inc", repositories: ["web"] }], app_slug: "coderhelm" },
      integrations: [],
      apps_mode: "coderhelm",
      sharing: { enabled: false, payloads: false },
      checks: [{ id: "hybrid_registered", status: "pass", code: "ok", title: "Registered with CoderHelm", fix: null }],
    };
  return undefined;
}

export async function mock4c(page: Page, init: Init4c = {}): Promise<Backend4c> {
  const billing = await mockBilling(page, {
    me: init.me ?? { ...STAFF },
    selfHosted: init.selfHosted ?? false,
    summary: init.summary ?? freeSummary(),
    stub: init.stub,
    ...(init.noBilling ? { config: null } : {}),
  });
  if (init.enforced === false && billing.config) billing.config = { ...billing.config, enforced: false };
  const db: Backend4c = {
    billing,
    rows: init.rows ?? staffRows(),
    detail: init.detail === undefined ? acmeDetail() : init.detail,
    installs: init.installs === undefined ? installRows() : init.installs,
    tickets: init.tickets ?? tickets(),
    supportView: init.supportView ?? null,
    staff: init.staff ?? [],
    link: init.link === undefined ? linkView() : init.link,
    linkAnswers: init.linkAnswers ?? [],
    relaySubscribe: init.relaySubscribe ?? [],
    relayPreview: init.relayPreview ?? null,
    install: init.install ?? null,
    linkStart: init.linkStart ?? null,
    calls: [],
    sessionTeam: init.sessionTeam ?? ACME,
  };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const staffOnly = () => !(billing.me as { platform_admin?: boolean }).platform_admin;

  // Registered after the checkout's backend, so it answers first and hands on what it doesn't know.
  await page.route(
    (url) => ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/(api|auth)\//.test(url.pathname),
    async (r) => {
      const req = r.request();
      const u = new URL(req.url());
      const p = decodeURIComponent(u.pathname).replace(/\/$/, "");
      const method = req.method();
      let body: Record<string, unknown> | null = null;
      try {
        body = req.postDataJSON();
      } catch {
        body = null;
      }
      const key = req.headers()["idempotency-key"] ?? null;
      const record = () => db.calls.push({ method, path: `${p}${u.search}`, body, key });

      // ── Self-hosted install ──
      if (p.startsWith("/api/system/")) {
        record();
        if (p === "/api/system/hybrid/billing" && method === "GET") return db.install ? json(r, db.install) : json(r, { hybrid: true, billed: false });
        if (p === "/api/system/hybrid/billing/link" && method === "POST") {
          const a = db.linkStart ?? { status: 200, body: { url: "https://app.example.com/relay/billing?l=TEST_TOKEN", code: "482913", expires_at: "2026-12-12T15:58:30Z" } };
          return json(r, a.body, a.status);
        }
        const s = systemAnswer(p, method);
        if (s !== undefined) return json(r, s);
        return json(r, {});
      }
      if (p === "/api/teams" && method === "GET") {
        const names: Record<string, string> = { [ACME]: "Acme", [GLOBEX]: "Globex" };
        return json(r, { teams: Object.entries(names).map(([team_id, org]) => ({ team_id, org, status: "active", current: team_id === db.sessionTeam })) });
      }
      if (p === "/api/teams/switch" && method === "POST") {
        record();
        db.sessionTeam = String(body?.team_id ?? db.sessionTeam);
        return json(r, { team_id: db.sessionTeam });
      }

      // ── Staff ──
      if (p === "/api/admin/teams") {
        record();
        if (staffOnly()) return json(r, { error: "Forbidden" }, 403);
        const team = (team_id: string, name: string, runs: number) => ({
          team_id, name, status: "active", plan: "", created_at: "2026-09-01T15:00:00Z", members: 4, invites: 0, repos: 3, runs_total: runs, runs_month: Math.floor(runs / 3),
          reviews_total: 9, reviews_month: 3, cost_month_usd: 0, tokens_month: 0, last_active_at: "2026-12-12T09:00:00Z", github_org: name.toLowerCase(), has_installation: true, jira_site: "", personal: false, active: true, link: "main",
        });
        const orgs = [
          { name: "Acme", id: ACME, runs: 412 },
          { name: "Globex", id: GLOBEX, runs: 61 },
          { name: "Initech", id: INITECH, runs: 150 },
        ].map((o) => {
          const t = team(o.id, o.name, o.runs);
          return { key: o.id, label: o.name, label_from: "github", domain: "", active: true, team_count: 1, personal_count: 0, members: 4, repos: 3, runs_total: o.runs, runs_month: t.runs_month, reviews_total: 9, reviews_month: 3, cost_month_usd: 0, last_active_at: t.last_active_at, created_at: t.created_at, plan: "", teams: [t] };
        });
        return json(r, { month: "2026-12", orgs, teams: orgs.flatMap((o) => o.teams), counts: { teams: 3, orgs: 3, active_orgs: 3, inactive_orgs: 0 } });
      }
      if (p === "/api/admin/beta-signups") return json(r, { signups: [], counts: { new: 0, invited: 0, joined: 0, total: 0 } });
      if (p === "/api/admin/usage-check") return json(r, { state: "ran", checked_at: "2026-12-12T13:00:00Z", secret: null, day: "2026-12-11", teams: 3, flagged_models: 0, failed_teams: 0 });
      if (p === "/api/admin/sign-in-apps") return json(r, { secret_name: "", apps: [] });
      if (p.startsWith("/api/admin/billing")) {
        record();
        if (staffOnly()) return json(r, { code: "staff_only", message: "Only CoderHelm staff can do this." }, 403);
        if (init.noBilling) return json(r, { code: "not_found", message: "Not found" }, 404);
        if (p === "/api/admin/billing/teams" && method === "GET") {
          const q = u.searchParams.get("q");
          return json(r, { teams: db.rows.filter((t) => !q || t.team_id.includes(q)) });
        }
        if (p === "/api/admin/billing/installs" && method === "GET") {
          return db.installs ? json(r, { installs: db.installs, min_version: "v1.6.0" }) : json(r, { code: "not_found" }, 404);
        }
        const one = p.match(/^\/api\/admin\/billing\/teams\/([^/]+)$/);
        if (one && method === "GET") {
          const id = one[1];
          if (db.detail && db.detail.team_id === id) return json(r, db.detail);
          return json(r, { code: "not_found", message: "Not found" }, 404);
        }
        if (method === "POST") {
          if (!key) return json(r, { code: "bad_request", message: "missing Idempotency-Key" }, 400);
          const a = db.staff.shift();
          if (a) return json(r, a.body, a.status);
          const act = p.match(/\/teams\/[^/]+\/([a-z-]+)$/)?.[1];
          if (db.detail) {
            if (act === "internal") db.detail = { ...db.detail, internal: !!body?.internal, state: body?.internal ? "internal" : "free", plan: body?.internal ? "team" : "free" };
            if (act === "cancel-now") db.detail = { ...db.detail, state: "free", plan: "free", interval: null, monthly_amount: 0 };
            if (act === "coupon") db.detail = { ...db.detail, discount: body?.remove ? null : { coupon_id: String(body?.coupon_id), label: "Non-profit discount, 50%" } };
            if (act === "refund") {
              const inv = db.detail.invoices?.find((i) => i.id === body?.invoice_id);
              if (inv) {
                const amount = typeof body?.amount === "number" ? body.amount : inv.amount_paid - inv.refunded;
                inv.refunded += amount;
                inv.status_chip = inv.refunded >= inv.amount_paid ? "refunded" : "partly_refunded";
              }
            }
          }
          return json(r, { ok: true });
        }
        return json(r, { code: "not_mocked", message: `not mocked: ${method} ${p}` }, 404);
      }
      if (p === "/api/admin/support/tickets") return json(r, { tickets: db.tickets, support_access: {} });
      const tk = p.match(/^\/api\/admin\/support\/tickets\/([^/]+)$/);
      if (tk) {
        const t = db.tickets.find((x) => x.id === tk[1]);
        return t ? json(r, { ticket: t, messages: [{ id: "m1", kind: "message", author: "customer", author_email: "dana@example.com", author_name: "Dana Lee", body: "It stopped after the last update.", created_at: t.created_at }], support_access: { until: null } }) : json(r, { error: "Not found" }, 404);
      }
      if (p === "/api/support/view") {
        return db.supportView ? json(r, { active: true, ...db.supportView, until: "2026-12-12T19:00:00Z", read_only: true }) : json(r, { active: false });
      }

      // ── Relay, hosted ──
      if (p.startsWith("/api/relay/")) {
        record();
        const tok = p.match(/^\/api\/relay\/link\/([^/]+)$/);
        if (tok && method === "GET") return db.link ? json(r, db.link) : json(r, { code: "link_gone", error: "This link has expired or was used." }, 410);
        if (tok && method === "POST") {
          const a = db.linkAnswers.shift();
          if (a) return json(r, a.body, a.status);
          const t = db.link?.teams.find((x) => x.id === body?.team_id);
          if (db.sessionTeam !== body?.team_id) return json(r, { code: "switch_team", error: "Switch to that team first.", team_id: body?.team_id }, 409);
          const included = t?.plan === "team";
          return json(r, { install_id: "ins_TEST_PROD", state: included ? "included" : "free_month", included, checkout_path: included ? null : "/relay/billing?install=ins_TEST_PROD" });
        }
        if (p === "/api/relay/preview" && method === "POST") {
          if (!db.relayPreview) return json(r, { error: "Not found" }, 404);
          const a = typeof db.relayPreview === "function" ? db.relayPreview(body) : db.relayPreview;
          return json(r, a.body, a.status);
        }
        if (p === "/api/relay/subscribe") {
          const a = db.relaySubscribe.shift();
          if (a) return json(r, a.body, a.status);
          db.billing.summary = { ...db.billing.summary, version: db.billing.summary.version + 1 };
          return json(r, { status: "requires_confirmation", client_secret: "pi_TEST_0009_secret_TEST", kind: "payment" });
        }
        if (p === "/api/relay/subscribe/confirm") {
          db.billing.summary = {
            ...db.billing.summary,
            version: db.billing.summary.version + 1,
            default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 },
            relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-12-12T15:00:00Z" }],
          };
          return json(r, { install_id: "ins_TEST_PROD", state: "paid", paid_until: "2027-01-12T15:00:00Z", grace_until: null, checkout_pending: false });
        }
        const del = p.match(/^\/api\/relay\/installs\/([^/]+)$/);
        if (del && method === "DELETE") {
          return json(r, { install_id: del[1], state: "paid", paid_until: "2027-01-12T15:00:00Z", grace_until: "2027-02-11T15:00:00Z", checkout_pending: false });
        }
      }
      return r.fallback();
    },
  );
  return db;
}

/** The summary of a Free team (Globex) whose admin is paying for one install. */
export const globexSummary = (over: Partial<BillingSummary> = {}): BillingSummary =>
  freeSummary({
    billing_name: "Globex",
    billing_email: "billing@example.com",
    // Linked a moment ago, not paid yet: the summary lists it with its free month.
    relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "free_month", since: "2026-12-12T14:55:00Z" }],
    ...over,
  });
