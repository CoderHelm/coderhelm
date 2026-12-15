"use client";

import Link from "next/link";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { isSelfHosted } from "@/lib/runtime-config";
import { linkButton } from "@/components/ui";
import type { SsoProvider } from "@/lib/api";
import { OktaSection } from "./okta-section";
import { MicrosoftEntra } from "./microsoft-entra";
import { SIGN_IN_PAGES, useSignInSettings } from "./shared";

const LEAD: Record<SsoProvider, { title: string; hosted: string; selfHosted: string }> = {
  okta: {
    title: "Okta",
    hosted: "Connect this team's Okta in three steps: create the app in Okta, test a sign-in as yourself, then turn it on. Members link their own Okta account in Settings, Security.",
    selfHosted: "Connect the organization's Okta in three steps: create the app in Okta, test a sign-in as yourself, then turn it on. Members link their own Okta account in Settings, Security.",
  },
  microsoft: {
    title: "Microsoft Entra",
    hosted: "Use your own Entra app if you want, then require Microsoft for this team: one tenant, one Test sign-in as yourself, and the switch.",
    selfHosted: "Add the organization's own Entra app, then require Microsoft if you want: one tenant, one Test sign-in as yourself, and the switch.",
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
            {provider === "okta" ? (
              <>
                <p className="text-sm text-fg-muted" data-testid="linked-count-okta">
                  {linked} of {people.length} {people.length === 1 ? "member has" : "members have"} linked {lead.title}.{" "}
                  <Link href={`${SIGN_IN_PAGES.members}?provider=okta`} className={linkButton}>
                    See who in Members
                  </Link>
                </p>
                <OktaSection selfHosted={selfHosted} />
              </>
            ) : (
              <MicrosoftEntra selfHosted={selfHosted} isOwner={isOwner} linked={linked} members={people.length} />
            )}
          </>
        )}
      </div>
    </Page>
  );
}
