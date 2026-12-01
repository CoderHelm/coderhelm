"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { StatusDot } from "@/components/list";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection, Switch } from "@/components/settings";
import { MicrosoftMark, OktaMark } from "@/components/brand-icons";
import { api } from "@/lib/api";
import { isSelfHosted } from "@/lib/runtime-config";
import { buttonClass, linkButton } from "@/components/ui";
import { RequireSso } from "./require-sso";
import { SIGN_IN_PAGES, providerPage, providerStatus, useMicrosoftAvailable, useSignInSettings } from "./shared";
import { whoMayJoinWords } from "./who-may-join";

export default function SignInSettingsGuarded() {
  return (
    <RoleGuard need="sign_in">
      <SignInSettingsPage />
    </RoleGuard>
  );
}

/** One line of the overview: what it is, its state, and the link that changes it. */
function SummaryRow({ title, testId, children, link }: { title: string; testId: string; children: ReactNode; link: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3" data-testid={testId}>
      <p className="w-40 shrink-0 text-sm font-medium text-zinc-100">{title}</p>
      <p className="min-w-0 flex-1 basis-64 text-sm text-zinc-400 [overflow-wrap:anywhere]">{children}</p>
      <span className="shrink-0 text-sm">{link}</span>
    </div>
  );
}

/**
 * Settings, Sign-in rules: the overview. The rules in force and each way in
 * at a glance, each linking to the page that changes it: a provider's own
 * page for its setup, Members for who is in and how each person signs in.
 */
function SignInSettingsPage() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const router = useRouter();
  const { data, setData, failed, load } = useSignInSettings();
  const [saving, setSaving] = useState(false);
  // Whether this install has Microsoft's app, so a tenant can be added at all.
  const microsoftAvailable = useMicrosoftAvailable();

  // Addresses from before the provider pages had their own (#okta,
  // #microsoft, #who-has-it) still land on what they meant. A Test sign-in
  // comes back here with its outcome (?okta_test=passed#okta); the outcome
  // goes along to the provider's page, which shows it.
  useEffect(() => {
    const h = window.location.hash.replace(/^#/, "");
    const search = window.location.search;
    const to: Record<string, string> = {
      okta: SIGN_IN_PAGES.okta,
      microsoft: SIGN_IN_PAGES.microsoft,
      "who-has-it": SIGN_IN_PAGES.members,
    };
    if (!to[h]) return;
    const page = to[h];
    router.replace(page === SIGN_IN_PAGES.members ? page : search ? `${page}${search}` : `${page}#setup`);
  }, [router]);

  // A self-hosted install is one organization (who may join, and one rule);
  // on hosted each team has its own rule.
  const selfHosted = data ? data.self_hosted : isSelfHosted();
  const header = (
    <div className="mb-6">
      <PageHeader
        title="Sign-in rules"
        lead={
          selfHosted
            ? "This install is for one organization. How people in it sign in, each line linking to where it changes."
            : "How people on this team sign in. Each line links to where it changes."
        }
      />
    </div>
  );

  if (failed) {
    return (
      <Page>
        {header}
        <div className="max-w-3xl">
          <Problem title="Couldn't load the sign-in settings" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </Problem>
        </div>
      </Page>
    );
  }
  if (!data) {
    return (
      <Page>
        {header}
        <div className="max-w-3xl space-y-4" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      </Page>
    );
  }
  const domains = data.domains ?? [];
  const people = data.people ?? [];
  const keys = data.api_keys ?? [];
  const oldKeys = keys.filter((k) => k.made_before_rule).length;
  const required = !!data.require_2fa;
  const withFactor = people.filter((p) => p.two_factor).length;
  const without = data.without_2fa ?? people.length - withFactor;
  const everyone = selfHosted ? "everyone" : "everyone on this team";

  const setRequired = async (on: boolean) => {
    if (on) {
      const ok = await confirm({
        title: `Require two-factor sign-in for ${everyone}?`,
        message:
          without > 0
            ? `${without} ${without === 1 ? "person hasn't" : "people haven't"} set it up yet. We'll email ${without === 1 ? "them" : "each of them"} now. At their next request they'll see a setup screen, and nothing else works until they finish. API keys keep working.`
            : "Everyone has set it up. Anyone who joins later sets it up at their first sign-in. API keys keep working.",
        confirmLabel: "Require it",
      });
      if (!ok) return;
    } else {
      const ok = await confirm({
        title: "Stop requiring two-factor sign-in?",
        message: "People who set it up keep it. Others can sign in with only a password, Google, GitHub, Microsoft or Okta.",
        confirmLabel: "Stop requiring it",
        destructive: true,
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const r = await api.updateSignInSettings({ require_2fa: on });
      setData({ ...data, require_2fa: r.require_2fa, require_2fa_since: r.require_2fa_since });
      toast(
        !on
          ? "Two-factor sign-in is no longer required"
          : r.notified
            ? `Two-factor sign-in is required. Emailed ${r.notified} ${r.notified === 1 ? "person who hasn't" : "people who haven't"} set it up.`
            : "Two-factor sign-in is required",
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  const canTurnOn = !!data.your_session_has_2fa;

  const options = data.sso_options ?? [];

  const twoFactorWords = required
    ? `Required${data.require_2fa_since ? ` since ${new Date(data.require_2fa_since).toLocaleDateString()}` : ""}.`
    : "Not required: each person chooses in Settings, Security.";

  return (
    <Page>
      {header}
      <div className="max-w-3xl space-y-8">
        <SettingsSection id="summary" title="At a glance">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid="two-factor-summary">
            <p className="w-40 shrink-0 text-sm font-medium text-zinc-100">Two-factor sign-in</p>
            <div className="min-w-0 flex-1 basis-64 text-sm">
              <p id="require-2fa-label" className="text-zinc-300">
                <span className="sr-only">Require two-factor sign-in{selfHosted ? "" : " for this team"}. </span>
                {twoFactorWords}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-zinc-400">
                <StatusDot tone={without === 0 ? "success" : required ? "attention" : "muted"} />
                <span data-testid="without-2fa">
                  {without === 0
                    ? "Everyone has set it up."
                    : `${without} of ${people.length} ${people.length === 1 ? "person" : "people"} ${without === 1 ? "hasn't" : "haven't"} set it up yet.`}
                </span>
                <Link href={without > 0 ? `${SIGN_IN_PAGES.members}?filter=no-2fa` : SIGN_IN_PAGES.members} className={linkButton} data-testid="two-factor-members">
                  See who
                </Link>
              </p>
              {!required && !canTurnOn && (
                <p className="mt-1 text-amber-300" data-testid="set-up-yours-first">
                  Set it up for yourself first in{" "}
                  <Link href="/settings/security" className={linkButton}>
                    Settings, Security
                  </Link>
                  , then sign out and sign in again with your code. Then you can require it for {everyone}.
                </p>
              )}
            </div>
            <Switch
              checked={required}
              onChange={setRequired}
              labelledBy="require-2fa-label"
              disabled={saving || (!required && !canTurnOn)}
              testId="require-2fa"
            />
          </div>

          {data.is_org !== false &&
            options.map((o) => {
              const st = providerStatus(o, selfHosted, microsoftAvailable);
              const linked = people.filter((p) => (o.provider === "okta" ? p.okta_linked : p.microsoft_linked)).length;
              return (
                <div key={o.provider} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3" data-testid={`provider-${o.provider}`}>
                  <p className="flex w-40 shrink-0 items-center gap-2 text-sm font-medium text-zinc-100">
                    {o.provider === "okta" ? <OktaMark className="h-4 w-4" /> : <MicrosoftMark className="h-4 w-4" />}
                    {o.name}
                  </p>
                  <p className="flex min-w-0 flex-1 basis-64 flex-wrap items-center gap-x-2 text-sm text-zinc-400">
                    <StatusDot tone={st.tone} />
                    <span data-testid={`provider-state-${o.provider}`}>{st.words}</span>
                    {st.on && (
                      <span>
                        · {linked} of {people.length} linked
                      </span>
                    )}
                    {data.require_sso === o.provider && <span className="text-emerald-300">· Required</span>}
                  </p>
                  <Link
                    href={`${providerPage(o.provider)}${st.available && o.set_up ? "" : "#setup"}`}
                    className={buttonClass("secondary", "sm")}
                    data-testid={`provider-open-${o.provider}`}
                    aria-label={`${!st.available ? "See what it needs for" : o.set_up ? "Manage" : "Set up"} ${o.name}`}
                  >
                    {!st.available ? "See what it needs" : o.set_up ? "Manage" : "Set up"}
                  </Link>
                </div>
              );
            })}

          {selfHosted && data.is_org !== false && (
            <SummaryRow
              title="Who may join"
              testId="who-may-join-summary"
              link={
                <Link href={`${SIGN_IN_PAGES.members}#who-may-join`} className={linkButton}>
                  Invites and domains
                </Link>
              }
            >
              {whoMayJoinWords(domains)}
              {data.pending_invites ? ` ${data.pending_invites} ${data.pending_invites === 1 ? "invite is" : "invites are"} waiting.` : ""}
            </SummaryRow>
          )}

          <SummaryRow
            title="API keys"
            testId="api-keys-summary"
            link={
              <Link href="/settings/api-keys" className={linkButton}>
                Manage API keys
              </Link>
            }
          >
            {keys.length === 0
              ? "None. A key never signs in, so these rules don't hold one back."
              : `${keys.length} ${keys.length === 1 ? "key" : "keys"}${oldKeys > 0 ? `, ${oldKeys} made before two-factor sign-in was required` : ""}. Keys never sign in; while single sign-on is required, a key works only while its maker is linked.`}
          </SummaryRow>
        </SettingsSection>

        {data.is_org !== false && (
          <RequireSso data={data} setData={setData} load={load} selfHosted={selfHosted} everyone={everyone} microsoftAvailable={microsoftAvailable} />
        )}
      </div>
    </Page>
  );
}
