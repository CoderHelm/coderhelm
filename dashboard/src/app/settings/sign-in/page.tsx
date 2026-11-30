"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { StatusDot } from "@/components/list";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection, Switch } from "@/components/settings";
import { MicrosoftMark, OktaMark } from "@/components/brand-icons";
import { api, type SignInSettings, type SsoOption } from "@/lib/api";
import { isSelfHosted } from "@/lib/runtime-config";
import { buttonClass, linkButton } from "@/components/ui";
import { RequireSso } from "./require-sso";
import { SIGN_IN_PAGES, providerPage, useSignInSettings } from "./shared";

export default function SignInSettingsGuarded() {
  return (
    <RoleGuard need="sign_in">
      <SignInSettingsPage />
    </RoleGuard>
  );
}

/** A provider's state in a few words, for its row on the overview. */
function providerState(o: SsoOption, selfHosted: boolean, available: boolean): { words: string; tone: "success" | "attention" | "muted" } {
  if (!available) return { words: "Not available on this install yet", tone: "muted" };
  if (!o.set_up) return { words: "Not set up", tone: "muted" };
  if (!o.enabled) return { words: "Set up, turned off", tone: "muted" };
  if (!selfHosted && !o.domains_verified) return { words: "On, a domain isn't verified", tone: "attention" };
  return { words: "On", tone: "success" };
}

/**
 * Settings, Sign-in: the overview. The rules in force and each way in at a
 * glance, each linking to the page that changes it: a provider's own page
 * for its setup, Members for who has linked what.
 */
function SignInSettingsPage() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const router = useRouter();
  const { data, setData, failed, load } = useSignInSettings();
  const [domainError, setDomainError] = useState("");
  const [saving, setSaving] = useState(false);
  // Whether this install has Microsoft's app, so a tenant can be added at all.
  const [microsoftAvailable, setMicrosoftAvailable] = useState(true);
  useEffect(() => {
    api.microsoftTenant().then((m) => setMicrosoftAvailable(m.available), () => {});
  }, []);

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
            ? "This install is for one organization. Admins add people, choose whether everyone must use two-factor sign-in, and can require single sign-on with Okta or Microsoft Entra."
            : "Choose whether everyone on this team must use two-factor sign-in, see who has it set up, and require single sign-on with Okta or Microsoft Entra."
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
  const required = !!data.require_2fa;
  const withFactor = people.filter((p) => p.two_factor).length;
  const without = data.without_2fa ?? people.length - withFactor;
  const everyone = selfHosted ? "everyone" : "everyone on this team";

  const saveDomains = async (next: string[]) => {
    setSaving(true);
    setDomainError("");
    try {
      const r = await api.updateSignInSettings({ domains: next });
      setData({ ...data, domains: r.domains });
      toast(r.domains.length ? "Allowed domains saved" : "Only people you invite can join now");
    } catch (e) {
      setDomainError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const removeDomain = async (d: string) => {
    const ok = await confirm({
      title: `Stop letting people at ${d} join?`,
      message: "People already in the organization stay. New people at this domain will need an invite.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (ok) saveDomains(domains.filter((x) => x !== d));
  };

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

  return (
    <Page>
      {header}
      <div className="max-w-3xl space-y-8">
        {selfHosted && (
          <SettingsSection
            id="who-may-join"
            title="Who may join"
            description="Nobody can sign up on their own. An admin adds each person in Team, and they get an invite email with the link to set up their account."
          >
            <div className="space-y-4 px-4 py-4">
              <p className="text-sm text-zinc-300">
                {data.pending_invites
                  ? `${data.pending_invites} ${data.pending_invites === 1 ? "invite is" : "invites are"} waiting. `
                  : ""}
                <Link href="/settings/team" className={linkButton}>
                  Invite people in Team
                </Link>
              </p>
              {domains.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-zinc-200">Email domains from your install&apos;s setup</h3>
                  <p className="mt-1 text-sm text-zinc-400">
                    People with an email at these domains can also join. Remove one to make joining invite-only for it.
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2" data-testid="domains">
                    {domains.map((d) => (
                      <li key={d} className="flex min-w-0 items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/60 py-0.5 pl-3 pr-1 text-sm text-zinc-200">
                        <span className="[overflow-wrap:anywhere]">{d}</span>
                        <button
                          type="button"
                          onClick={() => removeDomain(d)}
                          disabled={saving}
                          aria-label={`Remove ${d}`}
                          className={buttonClass("ghost", "sm")}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                  {domainError && <p className="mt-2 text-sm text-red-400" role="alert">{domainError}</p>}
                </div>
              )}
            </div>
          </SettingsSection>
        )}

        <SettingsSection
          id="two-factor"
          title="Two-factor sign-in"
          description="Everyone signs in with a code from an authenticator app too: after their password, and after Google, GitHub, Microsoft or Okta."
        >
          <div className="space-y-3 px-4 py-4">
            <div className="flex min-w-0 items-start justify-between gap-4">
              <div className="min-w-0">
                <p id="require-2fa-label" className="text-sm font-medium text-zinc-100">
                  {selfHosted ? "Require two-factor sign-in" : "Require two-factor sign-in for this team"}
                </p>
                <p id="require-2fa-help" className="mt-0.5 text-sm text-zinc-400">
                  {required
                    ? `Required${data.require_2fa_since ? ` since ${new Date(data.require_2fa_since).toLocaleDateString()}` : ""}. People without it see a setup screen and nothing else.`
                    : "Off: each person chooses for themselves in Settings, Security."}
                </p>
                <p className="mt-1.5 flex items-center gap-2 text-sm" data-testid="without-2fa">
                  <StatusDot tone={without === 0 ? "success" : required ? "attention" : "muted"} />
                  <span className={without === 0 ? "text-zinc-300" : "text-zinc-200"}>
                    {without === 0
                      ? "Everyone has set it up."
                      : `${without} of ${people.length} ${people.length === 1 ? "person" : "people"} ${without === 1 ? "hasn't" : "haven't"} set it up yet.`}
                  </span>
                </p>
                <Link href={without > 0 ? `${SIGN_IN_PAGES.members}?filter=no-2fa` : SIGN_IN_PAGES.members} className={`${linkButton} mt-1 inline-block text-sm`} data-testid="two-factor-members">
                  {without > 0 ? "See who in Members" : "See everyone in Members"}
                </Link>
              </div>
              <Switch
                checked={required}
                onChange={setRequired}
                labelledBy="require-2fa-label"
                describedBy="require-2fa-help"
                disabled={saving || (!required && !canTurnOn)}
                testId="require-2fa"
              />
            </div>
            {!required && !canTurnOn && (
              <p className="text-sm text-amber-300" data-testid="set-up-yours-first">
                Set it up for yourself first in{" "}
                <Link href="/settings/security" className={linkButton}>
                  Settings, Security
                </Link>
                , then sign out and sign in again with your code. Then you can require it for {everyone}.
              </p>
            )}
          </div>
        </SettingsSection>

        {data.is_org !== false && options.length > 0 && (
          <SettingsSection
            id="providers"
            title="Single sign-on providers"
            description={`Sign-in through ${selfHosted ? "the organization's" : "this team's"} own identity provider. Each has its own page to set it up, test it and turn it on.`}
          >
            <ul className="divide-y divide-zinc-800" data-testid="sso-providers">
              {options.map((o) => {
                const available = o.provider !== "microsoft" || microsoftAvailable;
                const st = providerState(o, selfHosted, available);
                const linked = people.filter((p) => (o.provider === "okta" ? p.okta_linked : p.microsoft_linked)).length;
                return (
                  <li key={o.provider} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid={`provider-${o.provider}`}>
                    <span className="shrink-0">{o.provider === "okta" ? <OktaMark className="h-5 w-5" /> : <MicrosoftMark className="h-5 w-5" />}</span>
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="text-sm font-medium text-zinc-100">{o.name}</p>
                      <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <StatusDot tone={st.tone} />
                          <span data-testid={`provider-state-${o.provider}`}>{st.words}</span>
                        </span>
                        {o.set_up && (
                          <span>
                            · {linked} of {people.length} linked
                          </span>
                        )}
                        {data.require_sso === o.provider && <span className="text-emerald-300">· Required</span>}
                      </p>
                    </div>
                    <Link
                      href={`${providerPage(o.provider)}${o.set_up ? "" : "#setup"}`}
                      className={buttonClass("secondary", "sm")}
                      data-testid={`provider-open-${o.provider}`}
                      aria-label={`${o.set_up ? "Manage" : "Set up"} ${o.name}`}
                    >
                      {o.set_up ? "Manage" : "Set up"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </SettingsSection>
        )}

        {data.is_org !== false && (
          <RequireSso data={data} setData={setData} load={load} selfHosted={selfHosted} everyone={everyone} microsoftAvailable={microsoftAvailable} />
        )}

        <SettingsSection
          id="api-keys"
          title="API keys"
          description="API keys aren't people: a key never signs in, so two-factor sign-in doesn't hold it back. Keys made before the rule may have been made without a second factor; revoke any you don't recognize or need."
        >
          <div className="space-y-2 px-4 py-4">
            {keys.length === 0 ? (
              <p className="text-sm text-zinc-400">No API keys.</p>
            ) : (
              <ul className="space-y-1 text-sm text-zinc-300" data-testid="api-keys">
                {keys.map((k) => (
                  <li key={k.id} className="[overflow-wrap:anywhere]">
                    {k.name}
                    {k.created_by && <span className="text-zinc-400">, made by {k.created_by}</span>}
                    {k.made_before_rule && (
                      <span className="text-amber-300" data-testid="key-review">
                        {" "}
                        (made before two-factor sign-in was required
                        {k.maker_on_team === false
                          ? ", by someone no longer on the team"
                          : !k.maker_two_factor
                            ? ", by someone who still has no second factor"
                            : ""}
                        )
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data.is_org !== false && (
              <p className="max-w-prose text-sm text-zinc-400" data-testid="require-sso-keys">
                While single sign-on is required, a key works only while the member who made it is on the team and linked to the provider.
                Others are suspended, not deleted, and work again once their maker links.
              </p>
            )}
            <Link href="/settings/api-keys" className={linkButton}>
              Manage API keys
            </Link>
          </div>
        </SettingsSection>
      </div>
    </Page>
  );
}
