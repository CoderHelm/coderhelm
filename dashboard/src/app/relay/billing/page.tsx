"use client";

/**
 * `/relay/billing` on app.coderhelm.com (spec 8.3, 16.9): where a self-hosted
 * install's relay gets a hosted team to pay for it.
 *
 *  - `?l=<token>`: the link page the install opened. Shows the install (its
 *    address, CloudFront address, registration date and the GitHub
 *    organizations linked to it), the person's teams, and the 6-digit code
 *    the install shows. A team on Team includes it; a Free team goes on to
 *    pay for it.
 *  - `?install=<id>`: paying for a linked install (the relay checkout, with
 *    the checkout's own parts), or, once it is paid, stopping it.
 *
 * Hosted only. Like every billing page it exists only where billing does,
 * and until billing is live for customers only CoderHelm's platform admins
 * see it.
 */

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import NotFound from "@/app/not-found";
import { OwnTitle, Page, PageHeader } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { useCan, type Me } from "@/hooks/use-can";
import { loadBillingConfig, type BillingConfig } from "@/lib/billing";
import { isSelfHosted } from "@/lib/runtime-config";
import { LinkInstall } from "./link";
import { RelayForInstall } from "./checkout";
import { RelaySkeleton } from "./parts";

export default function RelayBillingPage() {
  return (
    <Suspense fallback={<RelaySkeleton />}>
      <Relay />
    </Suspense>
  );
}

/** Billing for the relay shows where billing exists, and while it isn't live, to platform admins only. */
function useRelayAccess(): { kind: "loading" } | { kind: "hidden" } | { kind: "on"; config: BillingConfig; me: Me } {
  const { ready, me } = useCan();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "hidden" } | { kind: "on"; config: BillingConfig; me: Me }>({ kind: "loading" });
  useEffect(() => {
    if (!ready) return;
    if (isSelfHosted() || !me) return setState({ kind: "hidden" });
    let live = true;
    loadBillingConfig().then((config) => {
      if (!live) return;
      const staff = !!(me as Me & { platform_admin?: boolean }).platform_admin;
      setState(config && config.publishable_key && (config.enforced || staff) ? { kind: "on", config, me } : { kind: "hidden" });
    });
    return () => {
      live = false;
    };
  }, [ready, me]);
  return state;
}

function Relay() {
  const params = useSearchParams();
  const access = useRelayAccess();
  if (access.kind === "loading") return <RelaySkeleton />;
  if (access.kind === "hidden") {
    return (
      <>
        <OwnTitle />
        <NotFound />
      </>
    );
  }
  const token = params.get("l");
  const install = params.get("install");
  if (token) return <LinkInstall token={token} me={access.me} />;
  if (install) return <RelayForInstall installId={install} config={access.config} me={access.me} />;
  return (
    <Page>
      <PageHeader title="Relay billing" />
      <div className="mt-6 max-w-xl" data-testid="relay-no-link">
        <EmptyState title="Start from the install">
          {"Open this page from your self-hosted install: Settings, System, Hybrid, then Set up billing. It opens here with the install and a code."}
        </EmptyState>
      </div>
    </Page>
  );
}
