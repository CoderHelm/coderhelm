/**
 * Billing for CoderHelm's relay (spec 8, 15.2, 16.9): what a self-hosted
 * install borrows from the hosted service (its coderhelm.com address, the
 * GitHub and Jira relays, the integration apps, email) and who pays for it.
 *
 * Two sides:
 *  - on the install, `GET /api/system/hybrid/billing` is what CoderHelm last
 *    said about this install's relay, and `POST /api/system/hybrid/billing/link`
 *    starts linking it to a hosted team (a one-hour link and a 6-digit code);
 *  - on app.coderhelm.com, `/relay/billing` is where a person picks the team
 *    that pays, types the code, and pays when the team is on Free.
 *
 * The install never calls Stripe and never runs a license check; nothing here
 * can lock an install out of its own features.
 */

import { request } from "@/lib/api";
import type { Address, Interval, SubscribeResponse, TaxIdInput } from "@/lib/billing";
import type { RelayState } from "@/lib/billing-staff";

export type { RelayState } from "@/lib/billing-staff";

// ── Install side ────────────────────────────────────────────────────────────

/** `GET /api/system/hybrid/billing`. */
export interface InstallRelayBilling {
  /** The install is registered with CoderHelm (hybrid). */
  hybrid: boolean;
  billing_state?: RelayState | null;
  billing_team_name?: string | null;
  free_until?: string | null;
  /** When the coderhelm.com address stops pointing here (a stopped relay). */
  address_until?: string | null;
  manage_url?: string | null;
  /** CoderHelm keeps a billing record for this install. False while billing isn't live: then there is nothing to show. */
  billed?: boolean;
  checked_at?: string | null;
  /** CoderHelm didn't answer just now: this is the last answer. */
  stale?: boolean;
}

/** `POST /api/system/hybrid/billing/link`. */
export interface RelayLinkStart {
  url: string;
  code: string;
  expires_at: string;
}

export const installRelayApi = {
  status: (refresh = false) => request<InstallRelayBilling>(`/api/system/hybrid/billing${refresh ? "?refresh=1" : ""}`),
  link: () => request<RelayLinkStart>("/api/system/hybrid/billing/link", { method: "POST", body: "{}" }),
};

/** "482 913": the code as the hosted page shows it too, in two groups of three. */
export function groupedCode(code: string): string {
  const d = code.replace(/\D/g, "");
  return d.length === 6 ? `${d.slice(0, 3)} ${d.slice(3)}` : code;
}

/** "58 minutes", "1 minute", or null once it has passed. */
export function minutesLeft(iso: string, now: number = Date.now()): string | null {
  const ms = new Date(iso).getTime() - now;
  if (Number.isNaN(ms) || ms <= 0) return null;
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return `${m} minute${m === 1 ? "" : "s"}`;
}

// ── Hosted side ─────────────────────────────────────────────────────────────

/** `GET /api/relay/link/{token}`. */
export interface RelayLinkView {
  install: {
    address: string;
    cloudfront: string;
    registered_at: string;
    version: string;
    github_orgs: string[];
  };
  teams: RelayTeamChoice[];
}

export interface RelayTeamChoice {
  id: string;
  name: string;
  plan: "free" | "team" | "self_hosted";
  can_manage: boolean;
  shares_github_org: boolean;
}

/** `POST /api/relay/link/{token}`. */
export interface RelayLinkResult {
  install_id: string;
  state: RelayState;
  included: boolean;
  checkout_path: string | null;
}

export interface RelaySubscribeRequest {
  install_id: string;
  interval: Interval;
  expected_total: number;
  billing_name: string;
  billing_email: string;
  address: Address;
  tax_id?: TaxIdInput;
}

/** `POST /api/relay/preview`: what adding the install costs today, tax included. */
export interface RelayPreview {
  /** The team's plan includes the relay: nothing to pay (all amounts 0). */
  included: boolean;
  subtotal: number;
  tax: number;
  total: number;
  tax_note?: "sales_tax" | "reverse_charge";
  lines: { description: string; amount: number }[];
  /** Charged now: the total, with any proration. */
  today: number;
  then: { amount: number; every: "month" | "year" };
}

export interface RelayPreviewRequest {
  install_id: string;
  interval: "month" | "year";
  address?: RelaySubscribeRequest["address"];
  tax_id?: RelaySubscribeRequest["tax_id"];
}

/** `POST /api/relay/subscribe/confirm` and `DELETE /api/relay/installs/{install}`. */
export interface RelayInstallBilling {
  install_id: string;
  state: RelayState;
  paid_until?: string | null;
  grace_until?: string | null;
  checkout_pending?: boolean | null;
}

function mutate<T>(path: string, body: unknown, key: string, version: number, method = "POST"): Promise<T> {
  return request<T>(path, {
    method,
    body: method === "DELETE" ? undefined : JSON.stringify(body ?? {}),
    headers: { "Idempotency-Key": key, "If-Match": String(version) },
  });
}

export const relayApi = {
  view: (token: string) => request<RelayLinkView>(`/api/relay/link/${encodeURIComponent(token)}`),
  link: (token: string, body: { team_id: string; code: string; confirm_address?: string }) =>
    request<RelayLinkResult>(`/api/relay/link/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(body) }),
  /** A read: no Idempotency-Key or If-Match. Older gateways answer 404 (the page then waits for the charge's own check). */
  preview: (body: RelayPreviewRequest) =>
    request<RelayPreview>("/api/relay/preview", { method: "POST", body: JSON.stringify(body) }),
  subscribe: (body: RelaySubscribeRequest, key: string, version: number) => mutate<SubscribeResponse>("/api/relay/subscribe", body, key, version),
  confirm: (installId: string, key: string, version: number) => mutate<RelayInstallBilling>("/api/relay/subscribe/confirm", { install_id: installId }, key, version),
  stop: (installId: string, key: string, version: number) =>
    mutate<RelayInstallBilling>(`/api/relay/installs/${encodeURIComponent(installId)}`, null, key, version, "DELETE"),
};

/** The install a link was for, kept for the checkout that follows it (its address isn't in the team's summary until paid). */
const LINKED_KEY = "coderhelm:relay-linked";

export function rememberLinked(installId: string, address: string): void {
  try {
    sessionStorage.setItem(LINKED_KEY, JSON.stringify({ installId, address }));
  } catch {
    // the checkout then says "this install"
  }
}

export function linkedAddress(installId: string): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(LINKED_KEY) || "null") as { installId: string; address: string } | null;
    return v && v.installId === installId ? v.address : null;
  } catch {
    return null;
  }
}
