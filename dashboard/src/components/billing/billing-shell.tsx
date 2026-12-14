"use client";

/**
 * Billing as the whole app sees it: whether it exists for this person, the
 * team's plan (summary) and this month's Free usage, read once by the shell
 * and again whenever billing changes (`BILLING_CHANGED`). The settings menu,
 * the banners, For you and the role editor ask it instead of each reading
 * the billing API.
 *
 * It stays empty (and reads nothing) on a self-hosted install, when the
 * gateway has no billing config, and while billing isn't live for anyone
 * but platform admins: exactly the checkout's gating (lib/billing.ts).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { billingApi, useBillingAccess, type BillingConfig, type BillingSummary } from "@/lib/billing";
import { BILLING_CHANGED, teamBillingApi, type BillingUsage } from "@/lib/billing-team";
import { can, type CapabilityHolder } from "@/lib/capabilities";

export interface ShellBilling {
  /** Billing exists for this person (hosted, configured, live or staff). */
  on: boolean;
  config: BillingConfig | null;
  summary: BillingSummary | null;
  usage: BillingUsage | null;
  /** The team is internal: billing exists but this team is never billed. */
  internal: boolean;
  /** The team has no model key (hosted needs one; Bedrock installs never do). */
  modelKeyMissing: boolean;
  reload: () => void;
  setSummary: (s: BillingSummary) => void;
}

const EMPTY: ShellBilling = {
  on: false,
  config: null,
  summary: null,
  usage: null,
  internal: false,
  modelKeyMissing: false,
  reload: () => {},
  setSummary: () => {},
};

const Ctx = createContext<ShellBilling>(EMPTY);

/** The app's billing, from the shell. Outside the shell: nothing. */
export function useShellBilling(): ShellBilling {
  return useContext(Ctx);
}

interface Who extends CapabilityHolder {
  platform_admin?: boolean;
}

/** The shell's billing state for `user` (the shell calls it once and passes it to <BillingContext>). */
export function useBillingState(user: Who | null): ShellBilling {
  // Only someone the gateway gives `billing.view` (a gateway with billing) is
  // asked about it at all: older gateways and installs without billing see
  // no extra request on any page.
  const asks = !!user && Array.isArray(user.capabilities) && user.capabilities.includes("billing.view");
  const access = useBillingAccess(asks ? user : null, !!user);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [usage, setUsage] = useState<BillingUsage | null>(null);
  const [modelKeyMissing, setModelKeyMissing] = useState(false);
  const on = access.kind === "on";
  const read = useCallback(() => {
    if (!on) return;
    billingApi.summary().then(setSummary).catch(() => {});
    teamBillingApi.usage().then(setUsage).catch(() => {});
    if (can(user, "view")) {
      api
        .getModelProvider()
        .then((m) => setModelKeyMissing(m.deployment_provider !== "bedrock" && !m.api_key_masked))
        .catch(() => setModelKeyMissing(false));
    }
  }, [on, user]);
  useEffect(read, [read]);
  useEffect(() => {
    window.addEventListener(BILLING_CHANGED, read);
    return () => window.removeEventListener(BILLING_CHANGED, read);
  }, [read]);
  const value = useMemo<ShellBilling>(() => {
    if (!on) return EMPTY;
    const internal = !!summary && (summary.internal || summary.state === "internal");
    return {
      on: true,
      config: access.config,
      summary,
      usage,
      internal,
      modelKeyMissing: !internal && modelKeyMissing,
      reload: read,
      setSummary,
    };
  }, [on, access, summary, usage, modelKeyMissing, read]);
  return value;
}

export function BillingContext({ value, children }: { value: ShellBilling; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Whether the Billing page is listed: billing exists and the team is billed (an internal team isn't). */
export function billingListed(b: ShellBilling): boolean {
  return b.on && !!b.summary && !b.internal;
}
