/**
 * CoderHelm staff's billing tools (spec 15.3, 16.15, 18): the plan chip every
 * staff page shows for a team, the staff billing API, and the second-factor
 * check money and plan actions need.
 *
 * Every route here is for platform admins only and exists only on the hosted
 * service (`/api/admin/*` answers 404 on a self-hosted install). Staff see
 * these pages whether or not billing is live for customers: they are how
 * staff test it.
 */

import { ApiError, request } from "@/lib/api";
import type { Tone } from "@/components/list";
import type { CardView, Interval } from "@/lib/billing";

// ── The plan chip ───────────────────────────────────────────────────────────

/** The words a plan chip can say (18.1). */
export type PlanLabel =
  | "Team"
  | "Team, annual"
  | "Free"
  | "Internal"
  | "Past due"
  | "Paused"
  | "Disputed"
  | "Self-hosted"
  | "Relay paid"
  | "Relay free month"
  | "Grandfathered";

const TONE: Record<PlanLabel, Tone> = {
  Team: "info",
  "Team, annual": "info",
  Free: "neutral",
  Internal: "merged",
  "Past due": "waiting",
  Paused: "danger",
  Disputed: "danger",
  "Self-hosted": "neutral",
  "Relay paid": "info",
  "Relay free month": "neutral",
  Grandfathered: "muted",
};

/** The chip's colour for a label the server sent; an unknown label reads neutral. */
export function planTone(label: string): Tone {
  return TONE[label as PlanLabel] ?? "neutral";
}

/** Labels that count as paid in the queue (18.2). */
export const PAID_LABELS: ReadonlySet<string> = new Set(["Team", "Team, annual", "Internal", "Relay paid"]);

/** Every billing state a staff row can carry. */
export type StaffState =
  | "free"
  | "checkout_pending"
  | "active"
  | "canceling"
  | "past_due"
  | "restricted"
  | "disputed"
  | "internal";

/** One team's line in `GET /api/admin/billing/teams`. */
export interface StaffTeamRow {
  team_id: string;
  /** The team's name (newer gateways). */
  name?: string;
  plan: "free" | "team";
  state: StaffState;
  internal: boolean;
  interval?: Interval | null;
  /** Cents a month (annual divided by 12); 0 when not paying. */
  monthly_amount: number;
  runs: number;
  build_minutes: number;
  dispute_block: boolean;
}

/** The chip for a team's billing row: the most urgent thing first. */
export function planLabel(r: Pick<StaffTeamRow, "plan" | "state" | "internal" | "interval" | "dispute_block">): PlanLabel {
  if (r.internal || r.state === "internal") return "Internal";
  if (r.dispute_block || r.state === "disputed") return "Disputed";
  if (r.state === "restricted") return "Paused";
  if (r.state === "past_due") return "Past due";
  if (r.plan === "team") return r.interval === "year" ? "Team, annual" : "Team";
  return "Free";
}

/** The filter choices the team list offers, in the order a person scans them. */
export const PLAN_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Any plan" },
  { value: "Team", label: "Team" },
  { value: "Team, annual", label: "Team, annual" },
  { value: "Free", label: "Free" },
  { value: "Internal", label: "Internal" },
  { value: "Past due", label: "Past due" },
  { value: "Paused", label: "Paused" },
  { value: "Disputed", label: "Disputed" },
];

// ── A team's billing, as staff read it ──────────────────────────────────────

export interface StaffInvoice {
  id: string;
  number?: string | null;
  created: string;
  total: number;
  amount_paid: number;
  /** Cents already refunded through credit notes. */
  refunded: number;
  /** `paid`, `open`, `past_due`, `void`, `uncollectible`, `refunded`, `partly_refunded` or `draft` (or those words). */
  status_chip: string;
  pdf_url?: string | null;
}

export interface StaffEvent {
  id: string;
  type: string;
  at: string;
}

export interface StaffRelayInstall {
  install_id: string;
  address: string;
  state: RelayState;
  since: string;
}

export interface StaffTax {
  country?: string | null;
  tax_ids: { type: string; value_masked: string; verification?: string }[];
  exempt: "none" | "exempt" | "reverse";
  certificate?: { kind: string; received_at: string; staff: string } | null;
  hold_override: boolean;
  /** The billing country when it is one held for review (10.7); older answers say only true or false. */
  held_country?: string | boolean | null;
}

/** `GET /api/admin/billing/teams/:team`. */
export interface StaffTeamDetail extends StaffTeamRow {
  name?: string;
  version?: number;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  past_due_since?: string | null;
  restricted_until?: string | null;
  billing_email?: string | null;
  billing_name?: string | null;
  /** `dashboard_url`: the customer's page in Stripe's Dashboard, in the row's mode (test or live). */
  stripe?: { customer_id?: string | null; subscription_id?: string | null; dashboard_url?: string | null };
  default_pm?: CardView | null;
  discount?: { coupon_id: string; label: string } | null;
  invoices?: StaffInvoice[];
  events?: StaffEvent[];
  relay_installs?: StaffRelayInstall[];
  tax?: StaffTax;
}

const CHIP_WORDS: Record<string, string> = {
  paid: "Paid",
  open: "Open",
  past_due: "Past due",
  void: "Void",
  uncollectible: "Uncollectible",
  refunded: "Refunded",
  partly_refunded: "Partly refunded",
  draft: "Draft",
};

/** An invoice's chip in words, whether the gateway sent the key or the words. */
export function invoiceChip(chip: string): string {
  return CHIP_WORDS[chip] ?? CHIP_WORDS[chip.toLowerCase().replace(/\s+/g, "_")] ?? chip;
}

/** The Stripe Dashboard's root for these links (test or live), from the customer's page the gateway sent. */
export function stripeRoot(url?: string | null): string {
  if (!url) return "https://dashboard.stripe.com";
  const i = url.indexOf("/customers/");
  return (i >= 0 ? url.slice(0, i) : url).replace(/\/+$/, "");
}

// ── Relay installs ──────────────────────────────────────────────────────────

export type RelayState = "free_month" | "paid" | "included" | "grandfathered" | "past_due" | "grace" | "stopped" | "ended";

/** The words for an install's relay state, and its tone. */
export const RELAY_LOOK: Record<RelayState, { label: string; tone: Tone }> = {
  free_month: { label: "Free month", tone: "neutral" },
  paid: { label: "Paid", tone: "success" },
  included: { label: "Included with Team", tone: "info" },
  grandfathered: { label: "Grandfathered", tone: "muted" },
  past_due: { label: "Billing team past due", tone: "waiting" },
  grace: { label: "Grace", tone: "waiting" },
  stopped: { label: "Stopped", tone: "danger" },
  ended: { label: "Ended", tone: "muted" },
};

export function relayLook(state: string): { label: string; tone: Tone } {
  return RELAY_LOOK[state as RelayState] ?? { label: state, tone: "neutral" };
}

/** One line of `GET /api/admin/billing/installs`. */
export interface StaffInstallRow {
  install_id: string;
  /** Its coderhelm.com address; empty when it has none (then the CloudFront address). */
  address: string;
  cloudfront?: string | null;
  state: RelayState;
  billing_team?: string | null;
  billing_team_name?: string | null;
  version?: string | null;
  /** Below the first release that understands relay billing (RELAY_BILLING_MIN_VERSION). */
  too_old: boolean;
  free_until?: string | null;
  since?: string | null;
}

// ── Actions ─────────────────────────────────────────────────────────────────

/** The staff actions on a team, as their route names them. */
export type TeamAction =
  | "internal"
  | "refund"
  | "cancel-now"
  | "coupon"
  | "clear-dispute"
  | "reconcile"
  | "reissue"
  | "tax-exempt"
  | "tax-hold-override"
  | "restore-from-payment";

/** The actions that need a sign-in with a second factor in the last 15 minutes (15.3). */
export const STEP_UP: ReadonlySet<TeamAction | "install"> = new Set<TeamAction | "install">([
  "internal",
  "refund",
  "cancel-now",
  "coupon",
  "clear-dispute",
  "reissue",
  "tax-exempt",
  "tax-hold-override",
  "restore-from-payment",
  "install",
]);

const team = (id: string) => encodeURIComponent(id);

function post<T>(path: string, body: unknown, key: string): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
    headers: { "Idempotency-Key": key },
  });
}

export const staffApi = {
  teams: (q: { plan?: string; state?: string; q?: string } = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
    const s = p.toString();
    return request<{ teams: StaffTeamRow[] }>(`/api/admin/billing/teams${s ? `?${s}` : ""}`);
  },
  team: (id: string) => request<StaffTeamDetail>(`/api/admin/billing/teams/${team(id)}`),
  installs: () => request<{ installs: StaffInstallRow[]; min_version?: string }>("/api/admin/billing/installs"),
  act: <T = Record<string, unknown>>(id: string, action: TeamAction, body: Record<string, unknown>, key: string) =>
    post<T>(`/api/admin/billing/teams/${team(id)}/${action}`, body, key),
  install: (id: string, body: { state: "grandfathered" | "free_month" | "stopped"; reason: string }, key: string) =>
    post<{ install: string; state: RelayState }>(`/api/admin/billing/installs/${encodeURIComponent(id)}`, body, key),
};

/** The server asked for a fresh second factor. */
export function needsStepUp(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403 && e.code === "step_up_required";
}

/** What a refusal says, in the page's words. */
export function staffError(e: unknown): string {
  if (e instanceof ApiError) {
    const body = e.body ?? {};
    if (e.code === "refund_too_large" && typeof body.refundable === "number")
      return `At most ${dollars(body.refundable)} of this invoice can still be refunded.`;
    if (e.code === "staff_only") return "Only CoderHelm staff can do this.";
    if (e.code === "reason_required") return "Say why: a reason is required.";
    const msg = typeof body.message === "string" ? body.message : typeof body.error === "string" ? body.error : "";
    if (msg) return msg;
    if (e.status === 404) return "Not found. The team or invoice may have changed; reload the page.";
    if (e.status >= 500) return "Something went wrong on our side. Nothing changed. Try again in a moment.";
  }
  return "That didn't go through. Nothing changed. Try again.";
}

/** "$107.79" from cents. */
export function dollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const a = Math.abs(cents);
  return `${sign}$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
}

/** Cents from what a person typed ("40", "40.5", "$40.50"); null when it isn't an amount. */
export function centsOf(typed: string): number | null {
  const t = typed.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

// ── Coming back after signing in again ──────────────────────────────────────

const PENDING_KEY = "coderhelm:staff-billing-pending";
const PENDING_FOR_MS = 20 * 60 * 1000;

/** An action waiting for a fresh second factor: its page, its kind and what was typed. */
export interface PendingAction {
  path: string;
  action: TeamAction | "install";
  target: string;
  fields: Record<string, string>;
  at: number;
}

/** Keeps what was typed while the person signs in again (the reason is never lost). */
export function keepPending(p: Omit<PendingAction, "at">): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...p, at: Date.now() }));
  } catch {
    // private mode: they type it again
  }
}

/** The action left before signing in again, once, if it is for this page and recent. */
export function takePending(path: string): PendingAction | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingAction;
    if (p.path !== path || Date.now() - p.at > PENDING_FOR_MS) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return p;
  } catch {
    return null;
  }
}
