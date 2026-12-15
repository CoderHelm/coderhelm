"use client";

import Link from "next/link";
import { useState } from "react";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { isSelfHosted } from "@/lib/runtime-config";
import { linkButton } from "@/components/ui";
import type { SsoProvider } from "@/lib/api";
import { OktaSection } from "./okta-section";
import { MicrosoftSection } from "./microsoft-section";
import { MicrosoftAppSection } from "./microsoft-app-section";
import { SIGN_IN_PAGES, useSignInSettings } from "./shared";

const LEAD: Record<SsoProvider, { title: string; hosted: string; selfHosted: string }> = {
  okta: {
    title: "Okta",
    hosted: "Connect this team's Okta in three steps: create the app in Okta, test a sign-in as yourself, then turn it on. Members link their own Okta account in Settings, Security.",
    selfHosted: "Connect the organization's Okta in three steps: create the app in Okta, test a sign-in as yourself, then turn it on. Members link their own Okta account in Settings, Security.",
  },
  microsoft: {
    title: "Microsoft Entra",
    hosted: "Add this team's own Microsoft Entra app if you want, then record the team's tenant, test a sign-in through it as yourself, and turn it on. Only accounts in that tenant count for Require single sign-on.",
    selfHosted: "Add the organization's own Microsoft Entra app, then record its tenant, test a sign-in through it as yourself, and turn it on. Only accounts in that tenant count for Require single sign-on.",
  },
};

/** One provider's own page under Settings, Sign-in: its setup, start to finish. */
export function ProviderPage({ provider }: { provider: SsoProvider }) {
  return (
    <RoleGuard need="sign_in">
      <ProviderPageInner provider={provider} />
    </RoleGuard>
  );
}

function ProviderPageInner({ provider }: { provider: SsoProvider }) {
  const { data, failed, load } = useSignInSettings();
  const selfHosted = data ? data.self_hosted : isSelfHosted();
  const lead = LEAD[provider];
  const people = data?.people ?? [];
  const linked = people.filter((p) => (provider === "okta" ? p.okta_linked : p.microsoft_linked)).length;
  const isOwner = (data?.sso_options ?? []).some((o) => o.is_owner);
  // A saved or removed Entra app changes whether a tenant can be added.
  const [appVersion, setAppVersion] = useState(0);

  return (
    <Page>
      <div className="mb-6">
        <PageHeader title={lead.title} lead={selfHosted ? lead.selfHosted : lead.hosted} />
      </div>
      <div className="max-w-3xl space-y-6">
        {failed ? (
          <Problem title="Couldn't load the sign-in settings" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </Problem>
        ) : !data ? (
          <Skeleton className="h-6 w-64" />
        ) : data.is_org === false ? (
          <p className="text-sm text-fg-muted">Single sign-on is set up from the organization&apos;s own team.</p>
        ) : (
          <>
            <p className="text-sm text-fg-muted" data-testid={`linked-count-${provider}`}>
              {linked} of {people.length} {people.length === 1 ? "member has" : "members have"} linked {lead.title}.{" "}
              <Link href={`${SIGN_IN_PAGES.members}?provider=${provider}`} className={linkButton}>
                See who in Members
              </Link>
            </p>
            {provider === "okta" ? (
              <OktaSection selfHosted={selfHosted} />
            ) : (
              <>
                <MicrosoftAppSection selfHosted={selfHosted} isOwner={isOwner} onChange={() => setAppVersion((v) => v + 1)} />
                <MicrosoftSection key={appVersion} selfHosted={selfHosted} isOwner={isOwner} />
              </>
            )}
          </>
        )}
      </div>
    </Page>
  );
}
