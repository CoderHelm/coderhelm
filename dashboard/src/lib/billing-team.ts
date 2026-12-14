/**
 * The Billing page's half of the billing API (spec 15.1): usage, invoices,
 * the plan changes (cancel, keep, switch interval, stop), billing details,
 * and the pure rules the page, the banners and For you share: which one
 * billing notice matters most, how full each Free limit is, what an invoice
 * row's chip says. The checkout's half is lib/billing.ts (task 4a); both
 * send `Idempotency-Key` and `If-Match` on every change.
 */

import { request } from "@/lib/api";
import {
  billingDate,
  brandName,
  money,
  price,
  type Address,
  type BillingConfig,
  type BillingSummary,
  type Interval,
  type Preview,
  type TaxIdInput,
} from "@/lib/billing";

// ── Types (docs/api/billing.openapi.json) ───────────────────────────────────

export interface UsageCounts {
  runs: number;
  reviews: number;
  repos: number;
  build_minutes?: number | null;
}

export interface UsageLimits {
  runs?: number | null;
  reviews?: number | null;
  repos?: number | null;
  /** Only for `billing.manage` holders (not advertised). */
  build_minutes?: number | null;
}

export interface BillingUsage {
  month: string;
  resets_at: string;
  plan: "free" | "team" | "self_hosted";
  limits: UsageLimits;
  used: UsageCounts;
  runs_by_kind: { ticket: number; plan: number; alert: number; security: number; tests: number; plugin: number };
  waiting: { runs: number; reviews: number };
}

export type InvoiceChip = "paid" | "open" | "void" | "uncollectible" | "draft" | "refunded" | "partly_refunded";

export interface InvoiceRow {
  id: string;
  number?: string | null;
  created: string;
  period_start?: string | null;
  period_end?: string | null;
  status_chip: InvoiceChip | string;
  amount_due: number;
  amount_paid: number;
  total: number;
  tax: number;
  refunded: number;
  pdf_url?: string | null;
}

export interface InvoiceLine {
  description: string;
  plain?: string;
  amount: number;
  quantity?: number;
  period?: { start?: string | null; end?: string | null };
  proration?: boolean;
}

export interface InvoiceDetail extends InvoiceRow {
  lines: InvoiceLine[];
  discount?: { applied?: unknown; label?: string } | null;
  tax_lines: { amount: number; reason?: string | null; label?: string | null }[];
  payment?: { brand?: string | null; last4?: string | null; paid_at?: string | null } | null;
  credit_notes: { number?: string | null; amount: number; refund_amount: number; pdf_url?: string | null; created?: string | null }[];
  attempts: { at?: string | null; message_key: string }[];
}

export type PayResult = { status: "paid" | "requires_action" | "failed"; client_secret?: string | null; message_key?: string | null };

export interface CancelRequest {
  reason?: string;
  comment?: string;
  keep_repos?: string[];
  keep_relay_installs?: string[];
}

// ── The client ──────────────────────────────────────────────────────────────

/** Billing changed (a payment, a cancel, a new card): the shell reads it again. */
export const BILLING_CHANGED = "coderhelm:billing-changed";

export function billingChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BILLING_CHANGED));
}

function change<T>(path: string, body: unknown, key: string, version: number, method = "POST"): Promise<T> {
  return request<T>(path, {
    method,
    body: method === "DELETE" && body === undefined ? undefined : JSON.stringify(body ?? {}),
    headers: { "Idempotency-Key": key, "If-Match": String(version) },
  });
}

const id = (s: string) => encodeURIComponent(s);

export const teamBillingApi = {
  usage: () => request<BillingUsage>("/api/billing/usage"),
  status: () => request<{ stripe: "ok" | "degraded" }>("/api/billing/status"),
  invoices: (cursor?: string | null) =>
    request<{ invoices: InvoiceRow[]; next_cursor?: string | null }>(`/api/billing/invoices${cursor ? `?cursor=${id(cursor)}` : ""}`),
  invoice: (invoiceId: string) => request<InvoiceDetail>(`/api/billing/invoices/${id(invoiceId)}`),
  pay: (invoiceId: string, key: string, version: number) => change<PayResult>(`/api/billing/invoices/${id(invoiceId)}/pay`, {}, key, version),
  send: (invoiceId: string, to: string | undefined, key: string, version: number) =>
    change<void>(`/api/billing/invoices/${id(invoiceId)}/send`, to ? { to } : {}, key, version),
  restorePreview: (key: string, version: number) =>
    change<{ total: number; lines: { description: string; amount: number }[] }>("/api/billing/restore/preview", {}, key, version),
  details: (body: { billing_name?: string; billing_email?: string; address?: Address }, key: string, version: number) =>
    change<BillingSummary>("/api/billing/details", body, key, version, "PUT"),
  addTaxId: (body: TaxIdInput, key: string, version: number) => change<BillingSummary>("/api/billing/tax-ids", body, key, version),
  removeTaxId: (taxId: string, key: string, version: number) => change<BillingSummary>(`/api/billing/tax-ids/${id(taxId)}`, undefined, key, version, "DELETE"),
  removeCard: (key: string, version: number) => change<BillingSummary>("/api/billing/card", undefined, key, version, "DELETE"),
  cancel: (body: CancelRequest, key: string, version: number) => change<BillingSummary>("/api/billing/cancel", body, key, version),
  resume: (key: string, version: number) => change<BillingSummary>("/api/billing/resume", {}, key, version),
  intervalPreview: (interval: Interval, key: string, version: number) => change<Preview>("/api/billing/interval/preview", { interval }, key, version),
  interval: (interval: Interval, expectedTotal: number | undefined, key: string, version: number) =>
    change<BillingSummary & { requires_action?: boolean; client_secret?: string }>(
      "/api/billing/interval",
      expectedTotal === undefined ? { interval } : { interval, expected_total: expectedTotal },
      key,
      version,
    ),
  unschedule: (key: string, version: number) => change<BillingSummary>("/api/billing/interval/scheduled", undefined, key, version, "DELETE"),
  stop: (key: string, version: number) => change<BillingSummary>("/api/billing/stop", {}, key, version),
  refundRequest: (invoiceId: string, message: string, key: string, version: number) =>
    change<{ ticket_id: string }>("/api/billing/refund-request", { invoice_id: invoiceId, message }, key, version),
  archive: (key: string, version: number) => change<{ url: string }>("/api/billing/invoices/archive", {}, key, version),
  stopRelay: (installId: string, key: string, version: number) => change<BillingSummary>(`/api/relay/installs/${id(installId)}`, undefined, key, version, "DELETE"),
};

// ── Dates ───────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

/** "January 1" (the reset falls at local midnight), else "Dec 31 at 4:00 PM PST": a UTC month start in the viewer's zone. */
export function resetWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "the 1st";
  if (d.getHours() === 0 && d.getMinutes() === 0) return d.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const day = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  return `${day} at ${time}`;
}

/** "Dec 12" (no year): a date inside a sentence that already says the year, or this year's. */
export function shortDate(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function addDays(at: string | Date, days: number): Date {
  const d = typeof at === "string" ? new Date(at) : at;
  return new Date(d.getTime() + days * DAY);
}

// ── The card ────────────────────────────────────────────────────────────────

/** The last moment a card works: the end of its expiry month. */
export function cardEnds(c: { exp_month: number; exp_year: number }): Date {
  return new Date(c.exp_year, c.exp_month, 1, 0, 0, 0, -1);
}

export type CardHealth = "ok" | "expiring" | "expired";

/** Expired after its month; "expiring" from 30 days before that (spec 12.11). */
export function cardHealth(c: { exp_month: number; exp_year: number } | null | undefined, now: Date): CardHealth {
  if (!c || !c.exp_year) return "ok";
  const end = cardEnds(c);
  if (now.getTime() > end.getTime()) return "expired";
  if (end.getTime() - now.getTime() <= 30 * DAY) return "expiring";
  return "ok";
}

/** "Visa ending 4242". */
export function cardName(c: { brand: string; last4: string }): string {
  return `${brandName(c.brand)} ending ${c.last4}`;
}

/** "January": the month a card runs out, for "expires at the end of January". */
export function expiryMonth(c: { exp_month: number; exp_year: number }): string {
  return new Date(c.exp_year, c.exp_month - 1, 1).toLocaleDateString("en-US", { month: "long" });
}

// ── The Free plan's meters ──────────────────────────────────────────────────

export type LimitKind = "runs" | "reviews" | "build_minutes";

export interface LimitUse {
  kind: LimitKind;
  used: number;
  max: number;
  /** 0 to 100, rounded down. */
  pct: number;
}

const LIMIT_WORD: Record<LimitKind | "repos", string> = { runs: "runs", reviews: "reviews", build_minutes: "build minutes", repos: "repositories" };

export function limitWord(kind: LimitKind | "repos"): string {
  return LIMIT_WORD[kind];
}

/** The monthly limits that count on Free (repositories aren't monthly), fullest first. */
export function monthlyLimits(u: BillingUsage | null | undefined): LimitUse[] {
  if (!u || u.plan !== "free") return [];
  const out: LimitUse[] = [];
  for (const kind of ["runs", "reviews", "build_minutes"] as LimitKind[]) {
    const max = u.limits[kind];
    const used = u.used[kind] ?? 0;
    if (!max || max <= 0) continue;
    out.push({ kind, used, max, pct: Math.floor((Math.min(used, max) / max) * 100) });
  }
  return out.sort((a, b) => b.used / b.max - a.used / a.max);
}

/** The fullest limit at or past 80% (spec 7.4), and whether it is used up. */
export function limitNotice(u: BillingUsage | null | undefined): (LimitUse & { reached: boolean }) | null {
  const top = monthlyLimits(u)[0];
  if (!top || top.used < top.max * 0.8) return null;
  return { ...top, reached: top.used >= top.max };
}

// ── The one billing notice (spec 16.8) ──────────────────────────────────────

export type NoticeAction =
  | { kind: "update_card" }
  | { kind: "pay"; label: string }
  | { kind: "confirm_payment" }
  | { kind: "contact_support" }
  | { kind: "keep_team" }
  | { kind: "upgrade" }
  | { kind: "see_usage" };

export interface BillingNotice {
  id: string;
  /** The banner's priority (lower first) among billing notices. */
  rank: number;
  tone: "error" | "warning" | "info";
  title: string;
  detail: string;
  actions: NoticeAction[];
  dismissible: boolean;
  /** For managers only (For you's Needs you shows those). */
  forManagers: boolean;
}

/** "Dana Lee", "Dana Lee or Sam Ortiz": who to ask. */
export function managerNames(s: Pick<BillingSummary, "managers">, joiner = "or"): string {
  const names = s.managers.map((m) => m.name).filter(Boolean);
  if (names.length <= 1) return names[0] ?? "An admin";
  return `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

/**
 * The most urgent billing notice for this person, or null. At most one billing
 * banner shows (priority: restricted, disputed, past due, card expired, Free
 * limit reached, payment action required, card expiring, Free limit near,
 * canceling). Internal teams and self-hosted installs have none.
 */
export function billingNotice(
  s: BillingSummary | null | undefined,
  u: BillingUsage | null | undefined,
  opts: { manager: boolean; team: string; now: Date },
): BillingNotice | null {
  if (!s || s.internal || s.state === "internal") return null;
  const { manager, team, now } = opts;
  const who = team || "This team";
  const all: BillingNotice[] = [];
  const inv = s.open_invoice ?? null;
  const owed = inv ? money(inv.amount_due) : "";
  if (s.state === "restricted") {
    all.push(
      manager
        ? {
            id: `billing-restricted-${inv?.id ?? "x"}`,
            rank: 0,
            tone: "error",
            title: "Team is paused: payment didn't go through",
            detail: `${who} is on the Free plan's limits until the ${owed || "open"} invoice is paid. Nothing is lost.${s.restricted_until ? ` Pay by ${shortDate(s.restricted_until)} to keep the same plan.` : ""}`,
            actions: [{ kind: "pay", label: owed ? `Pay ${owed}` : "Pay now" }],
            dismissible: false,
            forManagers: true,
          }
        : {
            id: "billing-restricted",
            rank: 0,
            tone: "error",
            title: "Team is paused for a billing problem",
            detail: `New work follows the Free plan's limits for now. ${managerNames(s)} can fix it.`,
            actions: [],
            dismissible: false,
            forManagers: false,
          },
    );
  }
  if (s.state === "disputed" && manager) {
    all.push({
      id: "billing-disputed",
      rank: 1,
      tone: "error",
      title: "A charge was disputed",
      detail: `While it's open, ${who} is on the Free plan. Talk to support to sort it out.`,
      actions: [{ kind: "contact_support" }],
      dismissible: false,
      forManagers: true,
    });
  }
  const authNeeded = inv?.last_error?.message_key === "authentication_required" || inv?.last_error?.message_key === "authentication_required_renewal";
  if (s.state === "past_due" && manager && !authNeeded) {
    const pauses = s.past_due_since ? shortDate(addDays(s.past_due_since, 14)) : null;
    const next = inv?.next_attempt_at ? `We'll try again on ${shortDate(inv.next_attempt_at)}. ` : "";
    all.push({
      id: `billing-past-due-${inv?.id ?? "x"}`,
      rank: 2,
      tone: "warning",
      title: "Payment for Team didn't go through",
      detail: `${next}Update the card or pay now to keep Team.${pauses ? ` Team pauses on ${pauses} if it isn't paid.` : ""}`,
      actions: [{ kind: "update_card" }, { kind: "pay", label: "Pay now" }],
      dismissible: false,
      forManagers: true,
    });
  }
  const paying = s.plan === "team" && ["active", "canceling", "past_due"].includes(s.state);
  const card = s.default_pm ?? null;
  const health = cardHealth(card, now);
  if (manager && paying && card && health === "expired" && s.state !== "canceling") {
    all.push({
      id: `billing-card-expired-${card.last4}-${card.exp_year}${card.exp_month}`,
      rank: 3,
      tone: "error",
      title: `Your card ending ${card.last4} has expired`,
      detail: s.next_charge ? `The next charge on ${shortDate(s.next_charge.at)} will fail unless you update it.` : "The next charge will fail unless you update it.",
      actions: [{ kind: "update_card" }],
      dismissible: false,
      forManagers: true,
    });
  }
  const limit = s.plan === "free" || s.state === "restricted" || s.state === "disputed" ? limitNotice(u) : null;
  if (limit && u) {
    const word = limitWord(limit.kind);
    const reset = resetWhen(u.resets_at);
    const act: NoticeAction[] = [manager ? { kind: "upgrade" } : { kind: "see_usage" }];
    if (limit.reached) {
      const what = limit.kind === "runs" ? "New runs wait" : limit.kind === "reviews" ? "Reviews resume" : "Builds resume";
      all.push({
        id: `free-limit-reached-${u.month}-${limit.kind}`,
        rank: 4,
        tone: "error",
        title: `Free plan limit reached: ${limit.max} of ${limit.max} ${word} this month`,
        detail:
          limit.kind === "runs"
            ? `${what} until ${reset}, or start now on Team.`
            : `${what} on ${reset}, or right away on Team.`,
        actions: act,
        dismissible: false,
        forManagers: false,
      });
    } else {
      const Word = word.charAt(0).toUpperCase() + word.slice(1);
      all.push({
        id: `free-limit-near-${u.month}-${limit.kind}`,
        rank: 7,
        tone: "warning",
        title: `You've used ${limit.used} of ${limit.max} ${word} this month on the Free plan`,
        detail: `${Word} reset on ${reset}, or upgrade to Team for unlimited.`,
        actions: act,
        dismissible: true,
        forManagers: false,
      });
    }
  }
  if (s.state === "past_due" && manager && authNeeded) {
    all.push({
      id: `billing-action-required-${inv?.id ?? "x"}`,
      rank: 5,
      tone: "warning",
      title: "Your bank wants to confirm a payment",
      detail: `Confirm the ${owed || "open"} payment for Team to keep it running.`,
      actions: [{ kind: "confirm_payment" }],
      dismissible: false,
      forManagers: true,
    });
  }
  if (manager && paying && card && health === "expiring" && s.state !== "canceling") {
    all.push({
      id: `billing-card-expiring-${card.last4}-${card.exp_year}${card.exp_month}`,
      rank: 6,
      tone: "warning",
      title: `Your card ending ${card.last4} expires at the end of ${expiryMonth(card)}`,
      detail: "Update it to keep Team running.",
      actions: [{ kind: "update_card" }],
      dismissible: false,
      forManagers: true,
    });
  }
  if (s.state === "canceling" && manager && s.current_period_end) {
    all.push({
      id: `billing-canceling-${s.current_period_end.slice(0, 10)}`,
      rank: 8,
      tone: "info",
      title: `Team ends on ${billingDate(s.current_period_end)}`,
      detail: "After that, the Free plan. Nothing is deleted.",
      actions: [{ kind: "keep_team" }],
      dismissible: true,
      forManagers: true,
    });
  }
  all.sort((a, b) => a.rank - b.rank);
  return all[0] ?? null;
}

/** Where a notice's action goes, and its words. */
export function noticeLink(a: NoticeAction, s: BillingSummary | null | undefined): { href: string; label: string } {
  const inv = s?.open_invoice?.id;
  switch (a.kind) {
    case "update_card":
      return { href: "/settings/billing/card", label: "Update card" };
    case "pay":
      return { href: inv ? `/settings/billing?pay=${encodeURIComponent(inv)}` : "/settings/billing", label: a.label };
    case "confirm_payment":
      return { href: inv ? `/settings/billing?confirm=${encodeURIComponent(inv)}` : "/settings/billing", label: "Confirm payment" };
    case "contact_support":
      return { href: "/support", label: "Contact support" };
    case "keep_team":
      return { href: "/settings/billing?keep=1", label: "Keep Team" };
    case "upgrade":
      return { href: "/settings/billing/upgrade", label: "Upgrade to Team" };
    case "see_usage":
      return { href: "/settings/billing#usage", label: "See usage" };
  }
}

// ── Invoices ────────────────────────────────────────────────────────────────

export type ChipTone = "good" | "info" | "bad" | "neutral" | "done";

/** An invoice row's chip (spec 16.6): its words and tone. "Past due" is the open invoice after a failed try. */
export function invoiceChip(row: Pick<InvoiceRow, "id" | "status_chip" | "refunded">, s?: BillingSummary | null): { label: string; tone: ChipTone } {
  const open = s?.open_invoice;
  switch (row.status_chip) {
    case "paid":
      return { label: "Paid", tone: "good" };
    case "open":
      return open && open.id === row.id && open.attempt_count > 0 ? { label: "Past due", tone: "bad" } : { label: "Open", tone: "info" };
    case "void":
      return { label: "Void", tone: "neutral" };
    case "uncollectible":
      return { label: "Uncollectible", tone: "bad" };
    case "refunded":
      return { label: "Refunded", tone: "done" };
    case "partly_refunded":
      return { label: `Partly refunded ${money(row.refunded)}`, tone: "done" };
    case "draft":
      return { label: "Draft", tone: "neutral" };
    default:
      return { label: String(row.status_chip).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), tone: "neutral" };
  }
}

/** "Team, monthly, Dec 12 to Jan 12": the plan and the period it pays for. */
export function invoiceDescription(row: Pick<InvoiceRow, "period_start" | "period_end">): string {
  const a = row.period_start ? new Date(row.period_start) : null;
  const b = row.period_end ? new Date(row.period_end) : null;
  if (!a || !b || b.getTime() - a.getTime() < DAY) return "Team";
  const days = (b.getTime() - a.getTime()) / DAY;
  const kind = days > 60 ? "annual" : "monthly";
  // A month is clear from the row's date; a year names its years.
  const from = days > 60 ? billingDate(a) : shortDate(a);
  const to = days > 60 ? billingDate(b) : shortDate(b);
  return `Team, ${kind}, ${from} to ${to}`;
}

/** A line in plain words: proration lines say what they credit or charge (spec 16.6). */
export function lineWords(l: InvoiceLine): string {
  const start = l.period?.start ? new Date(l.period.start) : null;
  const end = l.period?.end ? new Date(l.period.end) : null;
  const desc = l.description || l.plain || "";
  const relay = /relay/i.test(desc);
  const what = relay ? "the relay" : /annual|year/i.test(desc) ? "Team, annual" : /month/i.test(desc) ? "Team, monthly" : "Team";
  if (l.proration && start && end) {
    const days = (end.getTime() - start.getTime()) / DAY;
    const span = days > 60 ? `${billingDate(start)} to ${billingDate(end)}` : `${shortDate(start)} to ${shortDate(end)}`;
    return l.amount < 0 ? `Unused time on ${what}, from ${span}` : `${what}, from ${span}`;
  }
  if (start && end && end.getTime() - start.getTime() > DAY) {
    const days = (end.getTime() - start.getTime()) / DAY;
    const span = days > 60 ? `${billingDate(start)} to ${billingDate(end)}` : `${shortDate(start)} to ${shortDate(end)}`;
    return `${relay ? "Relay" : what}${relay && (l.quantity ?? 1) > 1 ? ` for ${l.quantity} installs` : ""}, ${span}`;
  }
  return desc;
}

// ── The plan card's words ───────────────────────────────────────────────────

/** The headline price and the line under it, from the config's prices. */
export function planPrice(s: BillingSummary, c: BillingConfig): { amount: string; per: string; under?: string } {
  if (s.plan !== "team") return { amount: "$0", per: " a month" };
  if (s.interval === "year") {
    const year = c.prices.team_year.amount;
    return { amount: price(year), per: " a year", under: `${price(Math.round(year / 12))} a month, billed yearly` };
  }
  return { amount: price(c.prices.team_month.amount), per: " a month" };
}

/** The status line under the price (Apple's one sentence per state). */
export function planStatus(s: BillingSummary, c: BillingConfig, team: string): string {
  const card = s.default_pm ? cardName(s.default_pm) : null;
  const end = s.current_period_end ? billingDate(s.current_period_end) : null;
  const owed = s.open_invoice ? money(s.open_invoice.amount_due) : null;
  switch (s.state) {
    case "free":
      return "2 repositories, 25 runs and 100 pull request reviews a month, with every feature.";
    case "checkout_pending":
      return "Your upgrade is waiting for your bank's check. Finish it or start again.";
    case "canceling":
      return end ? `Ends ${end}. After that, the Free plan.` : "Ends at the end of this period. After that, the Free plan.";
    case "past_due": {
      const next = s.open_invoice?.next_attempt_at ? ` We'll try again on ${shortDate(s.open_invoice.next_attempt_at)}.` : "";
      return `The ${owed ?? "renewal"} payment didn't go through.${next} Team keeps running for now.`;
    }
    case "restricted":
      return `Team is paused until the ${owed ?? "open"} invoice is paid: ${team || "this team"} follows the Free plan's limits.${s.restricted_until ? ` Pay by ${billingDate(s.restricted_until)} to keep the same plan.` : ""}`;
    case "disputed":
      return `A charge was disputed. While it's open, ${team || "this team"} is on the Free plan.`;
    default: {
      if (s.scheduled_interval === "month" && end) return `Moves to monthly (${price(c.prices.team_month.amount)} a month) on ${end}.`;
      if (s.next_charge && end) return `Renews ${end}. Next charge ${money(s.next_charge.amount)}${card ? ` to ${card}` : ""}.`;
      return end ? `Renews ${end}.` : "Renews automatically.";
    }
  }
}

/** The plan's chip, when the state isn't plainly active (spec 16.3). */
export function planChip(s: BillingSummary): { label: string; tone: ChipTone } | null {
  switch (s.state) {
    case "canceling":
      return s.current_period_end ? { label: `Ends ${billingDate(s.current_period_end)}`, tone: "info" } : { label: "Ending", tone: "info" };
    case "past_due":
      return { label: "Past due", tone: "bad" };
    case "restricted":
      return { label: "Paused", tone: "bad" };
    case "disputed":
      return { label: "Disputed", tone: "bad" };
    case "checkout_pending":
      return { label: "Waiting for the bank", tone: "info" };
    default:
      return s.scheduled_interval === "month" ? { label: "Moves to monthly", tone: "info" } : null;
  }
}

/** The tax id types' names. */
export const TAX_ID_NAMES: Record<string, string> = {
  eu_vat: "VAT",
  gb_vat: "VAT",
  au_abn: "ABN",
  ca_bn: "Business number",
  ca_gst_hst: "GST/HST",
  in_gst: "GSTIN",
  nz_gst: "GST",
  ch_vat: "VAT",
  no_vat: "VAT",
  us_ein: "EIN",
};

export function taxIdName(type: string): string {
  return TAX_ID_NAMES[type] ?? "Tax ID";
}

/** The verification chip on a tax id. */
export function taxChip(v?: string | null): { label: string; tone: ChipTone } | null {
  if (v === "verified") return { label: "Verified", tone: "good" };
  if (v === "pending") return { label: "Checking", tone: "info" };
  if (v === "unverified") return { label: "Not verified", tone: "bad" };
  return null;
}

/** The short name of a relay install ("acme-prod" from "acme-prod.coderhelm.com"). */
export function installName(address: string): string {
  return address.replace(/^https?:\/\//, "").split(/[./]/)[0] || address;
}

/** The cancel dialog's reasons (spec 12.6), in order, with no default. */
export const CANCEL_REASONS = [
  { value: "too_expensive", label: "Too expensive" },
  { value: "not_using", label: "Not using it enough" },
  { value: "missing_feature", label: "Missing something we need" },
  { value: "self_hosted", label: "Switching to self-hosted" },
  { value: "other_tool", label: "Switching to another tool" },
  { value: "other", label: "Something else" },
] as const;

/** "Billing changed a moment ago (by Dana Lee). Here's the latest." */
export const STALE_COPY = "Billing changed a moment ago. Here's the latest.";
