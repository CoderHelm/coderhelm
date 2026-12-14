/**
 * The billing API (hosted only), as the dashboard calls it. The types mirror
 * `common::billing::api` in the platform repo (its OpenAPI document,
 * docs/api/billing.openapi.json, is the contract). Amounts are cents, USD.
 *
 * Every change sends two headers the gateway requires:
 *  - `Idempotency-Key`: one key per attempt. A resend of the very same body
 *    (a timeout, a double click) reuses it and gets the first answer back;
 *    any change to the body, or a new press after a final answer, takes a
 *    new key (`attemptKey`).
 *  - `If-Match`: the summary's `version`. A 409 `stale` means billing moved
 *    under us: the page reloads the summary and says so, never retrying by
 *    itself.
 */

"use client";

import { useEffect, useState } from "react";
import { ApiError, request } from "@/lib/api";
import { isSelfHosted } from "@/lib/runtime-config";
import { can, type CapabilityHolder } from "@/lib/capabilities";

export type Interval = "month" | "year";
export type Plan = "free" | "team" | "self_hosted";
export type BillingState =
  | "free"
  | "checkout_pending"
  | "active"
  | "canceling"
  | "past_due"
  | "restricted"
  | "disputed"
  | "internal";

export interface Address {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
}

export interface PriceView {
  amount: number;
  interval: Interval;
}

export interface BillingConfig {
  publishable_key: string;
  mode: "test" | "live";
  prices: {
    team_month: PriceView;
    team_year: PriceView;
    relay_month: PriceView;
    relay_year: PriceView;
  };
  /** Billing is live for customers. False (or missing, from an older gateway): platform admins only. */
  enforced?: boolean;
}

export interface CardView {
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
}

export interface TaxIdView {
  /** Stripe's id for the tax id (to remove it); missing from gateways before it was sent. */
  id?: string;
  type: string;
  value_masked: string;
  /** Stripe's verification status: "verified", "pending", "unverified" or "unavailable". */
  verification?: string;
}

export interface OpenInvoice {
  id: string;
  number?: string;
  amount_due: number;
  attempt_count: number;
  next_attempt_at?: string;
  last_error?: { message_key: string };
}

export interface BillingSummary {
  plan: Plan;
  state: BillingState;
  internal: boolean;
  interval?: Interval;
  version: number;
  current_period_end?: string;
  cancel_at_period_end: boolean;
  scheduled_interval?: Interval;
  past_due_since?: string;
  restricted_at?: string;
  restricted_until?: string;
  next_charge: { amount: number; at: string } | null;
  managers: { name: string; email?: string }[];
  checkout_lock_by: string | null;
  can_manage: boolean;
  default_pm?: CardView;
  billing_email?: string;
  billing_name?: string;
  address?: Address;
  tax_ids?: TaxIdView[];
  open_invoice?: OpenInvoice | null;
  relay_installs?: {
    install_id: string;
    address: string;
    state: string;
    since: string;
  }[];
  checkout_pending?: { invoice_id: string } | null;
}

export interface TaxIdInput {
  type: string;
  value: string;
}

export interface Preview {
  subtotal: number;
  tax: number;
  total: number;
  /** "sales_tax", "reverse_charge", or absent when there is no tax. */
  tax_note?: string;
  lines: { description: string; amount: number }[];
  /** What is charged today (after any credit). */
  today: number;
  then: { amount: number; every: Interval };
}

export interface SubscribeRequest {
  interval: Interval;
  expected_total: number;
  billing_name: string;
  billing_email: string;
  address: Address;
  tax_id?: TaxIdInput;
}

export type SubscribeResponse =
  | { status: "active" }
  | { status: "requires_confirmation"; client_secret: string; kind: string }
  | { status: "requires_action"; client_secret: string };

/** A billing API refusal: `{code, message}` plus what the code carries (`by`, `total`, `message_key`). */
export function billingError(
  e: unknown,
): { status: number; code: string; body: Record<string, unknown> } | null {
  if (!(e instanceof ApiError)) return null;
  return { status: e.status, code: e.code ?? "", body: e.body ?? {} };
}

/** A fresh key for one attempt. */
export function attemptKey(): string {
  return crypto.randomUUID();
}

function mutate<T>(
  path: string,
  body: unknown,
  key: string,
  version: number,
  method = "POST",
): Promise<T> {
  return request<T>(path, {
    method,
    body: JSON.stringify(body ?? {}),
    headers: { "Idempotency-Key": key, "If-Match": String(version) },
  });
}

export const billingApi = {
  config: () => request<BillingConfig>("/api/billing/config"),
  summary: () => request<BillingSummary>("/api/billing/summary"),
  preview: (body: {
    interval: Interval;
    address?: Address;
    tax_id?: TaxIdInput;
  }) =>
    request<Preview>("/api/billing/preview", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  subscribe: (body: SubscribeRequest, key: string, version: number) =>
    mutate<SubscribeResponse>("/api/billing/subscribe", body, key, version),
  confirm: (key: string, version: number) =>
    mutate<BillingSummary>("/api/billing/subscribe/confirm", {}, key, version),
  abandon: (key: string, version: number) =>
    mutate<BillingSummary>("/api/billing/subscribe/abandon", {}, key, version),
  addTaxId: (body: TaxIdInput, key: string, version: number) =>
    mutate<BillingSummary>("/api/billing/tax-ids", body, key, version),
  cardSetup: (key: string, version: number) =>
    mutate<{ client_secret: string }>(
      "/api/billing/card/setup",
      {},
      key,
      version,
    ),
  cardDefault: (paymentMethod: string, key: string, version: number) =>
    mutate<
      BillingSummary & {
        paid_invoices?: string[];
        requires_action?: string | null;
        payment_error?: { message_key: string };
      }
    >(
      "/api/billing/card/default",
      { payment_method: paymentMethod },
      key,
      version,
    ),
  payIntent: (invoiceId: string, key: string, version: number) =>
    mutate<{ client_secret: string; amount_due: number }>(
      `/api/billing/invoices/${encodeURIComponent(invoiceId)}/pay-intent`,
      {},
      key,
      version,
    ),
};

// ── Money and dates ─────────────────────────────────────────────────────────

/** "$107.79" (always two decimals: an amount owed is exact). */
export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

/** "$99" for a whole price, "$79.50" otherwise: prices in headings. */
export function price(cents: number): string {
  return cents % 100 === 0
    ? `$${(cents / 100).toLocaleString("en-US")}`
    : money(cents);
}

/** "Jan 12, 2027" in the viewer's own time zone. */
export function billingDate(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "12th": the day of the month a plan renews on. */
export function ordinalDay(d: Date): string {
  const n = d.getDate();
  const s =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** "Visa", "Mastercard", "American Express" from Stripe's brand key. */
export function brandName(brand: string): string {
  const names: Record<string, string> = {
    visa: "Visa",
    mastercard: "Mastercard",
    amex: "American Express",
    discover: "Discover",
    diners: "Diners Club",
    jcb: "JCB",
    unionpay: "UnionPay",
  };
  return names[brand.toLowerCase()] ?? "Card";
}

// ── Who may see billing at all ──────────────────────────────────────────────

export type BillingAccess =
  /** Still asking. */
  | { kind: "loading" }
  /** Billing doesn't exist here: self-hosted, not configured, or not live and this person isn't staff. Show nothing. */
  | { kind: "hidden" }
  | { kind: "on"; config: BillingConfig };

interface AccessMe extends CapabilityHolder {
  platform_admin?: boolean;
}

/**
 * Whether billing shows for this person, decided once from the config:
 *  - never on a self-hosted install (and nothing is even asked: no request
 *    to the billing API, none to Stripe);
 *  - not when the gateway has no billing (its config answers 404: no prices
 *    or keys yet, which is today's state);
 *  - while billing isn't live for customers (`enforced` off), only for the
 *    install's own admins, who test it end to end on a team of their own;
 *  - and only for someone who may see the plan (`billing.view`).
 */
export function billingVisible(
  config: BillingConfig | null,
  me: AccessMe | null | undefined,
): boolean {
  if (isSelfHosted() || !config || !me) return false;
  if (!config.publishable_key) return false;
  if (!config.enforced && !me.platform_admin) return false;
  return can(me, "billing.view") || !!me.platform_admin;
}

let configLoad: Promise<BillingConfig | null> | null = null;

/** Remembered for the browser session when the gateway says it has no billing (404), so that isn't asked on every page load. */
const NO_CONFIG = "coderhelm.billing.no-config";

function knownAbsent(): boolean {
  try {
    return sessionStorage.getItem(NO_CONFIG) === "1";
  } catch {
    return false;
  }
}

/**
 * The billing config, asked once per page load; null when there is none.
 * Never asked on a self-hosted install, and not again in the same browser
 * session once the gateway answered that it has none.
 */
export function loadBillingConfig(): Promise<BillingConfig | null> {
  if (isSelfHosted() || knownAbsent()) return Promise.resolve(null);
  if (!configLoad) {
    configLoad = billingApi.config().catch((e) => {
      configLoad = null;
      if (e instanceof ApiError && e.status === 404) {
        try {
          sessionStorage.setItem(NO_CONFIG, "1");
        } catch {
          /* private mode: ask again next load */
        }
      }
      return null;
    });
  }
  return configLoad;
}

/** The billing config when billing shows for `me`; `hidden` otherwise. */
export function useBillingAccess(
  me: AccessMe | null,
  meReady: boolean,
): BillingAccess {
  const [access, setAccess] = useState<BillingAccess>({ kind: "loading" });
  useEffect(() => {
    if (!meReady) return;
    if (isSelfHosted() || !me) {
      setAccess({ kind: "hidden" });
      return;
    }
    let live = true;
    loadBillingConfig().then((config) => {
      if (!live) return;
      setAccess(
        config && billingVisible(config, me)
          ? { kind: "on", config }
          : { kind: "hidden" },
      );
    });
    return () => {
      live = false;
    };
  }, [me, meReady]);
  return access;
}
