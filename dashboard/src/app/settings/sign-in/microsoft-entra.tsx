"use client";

// Settings, Sign-in rules, Microsoft Entra, as one flow in two cards.
//
// 1. Your Microsoft Entra app (optional): the team's (self-hosted: the
//    organization's) own app, set up like Okta. The secret is sealed on the
//    server and never comes back here. Without one, Microsoft sign-in uses the
//    install's own app.
// 2. Require Microsoft for this team: the team's own tenant, its email
//    domains and the switch, for Require single sign-on.
//
// The tenant is asked once. While the team has its own app, the field sits in
// the app card and the tenant card shows it read-only: Test sign-in writes it
// to both and one passed test counts for both. Without an app, the field and
// the Test sign-in sit in the tenant card. There is never a second one.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { api, type MicrosoftAppSettings, type MicrosoftTenantSettings } from "@/lib/api";
import { Code, Field, SettingsSection, Switch } from "@/components/settings";
import { CopyButton } from "@/components/copy-button";
import { MicrosoftMark } from "@/components/brand-icons";
import { StatusDot } from "@/components/list";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { buttonClass, fullWidthOnPhone, linkButton } from "@/components/ui";
import { SELF_HOST_SIGN_IN_DOCS_URL, SIGN_IN_DOCS_URL, SIGN_IN_PAGES, useLandOnHash } from "./shared";

/** The sentence for a tenant Test sign-in that came back failed (`?microsoft_test=failed&reason=`). */
export function microsoftTestFailure(reason: string | null): string {
  switch (reason) {
    case "cancelled":
      return "The test sign-in was cancelled at Microsoft. Run it again and finish signing in.";
    case "expired":
      return "The test took longer than 10 minutes, or finished in another browser. Run it again.";
    case "other_tenant":
      return "That account isn't in this tenant, or is a guest there. Test with your own work account in it.";
    case "no_verified_email":
      return "Microsoft didn't vouch for the account's email. Check the app's optional claims email and xms_edov.";
    case "domain":
      return "The test signed in someone whose email domain isn't in the list. Add the domain, or test with an account at one of them.";
    case "not_yours":
      return "That test link belongs to another session. Run Test sign-in again from this page.";
    case "changed":
    case "no_setup":
      return "The tenant changed during the test. Run Test sign-in again.";
    default:
      return "The test sign-in didn't finish. Run it again.";
  }
}

/** The sentence for an app Test sign-in that came back failed (`?microsoft_app_test=failed&reason=`). */
export function microsoftAppTestFailure(reason: string | null): string {
  switch (reason) {
    case "token_exchange":
      return "Microsoft didn't accept the client ID and secret. Check both, that the secret hasn't expired, and that the app's redirect URI is the address above.";
    case "id_token":
      return "Microsoft's answer didn't pass CoderHelm's checks (issuer, client ID, signature). Check the tenant ID: use the one on your app's Overview.";
    case "no_draft":
      return "These settings changed during the test. Run Test sign-in again.";
    default:
      return microsoftTestFailure(reason);
  }
}

function when(v: string | null | undefined): string {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
}

/** A GUID cut to its ends for a status line: the whole value is on hover and Copy. */
export function shortId(v: string): string {
  return v.length > 14 ? `${v.slice(0, 4)}…${v.slice(-4)}` : v;
}

const isGuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim());

type Outcome = { passed: boolean; reason: string | null } | null;

export function MicrosoftEntra({ selfHosted, isOwner, linked, members }: { selfHosted: boolean; isOwner: boolean; linked: number; members: number }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [app, setApp] = useState<MicrosoftAppSettings | null>(null);
  const [ten, setTen] = useState<MicrosoftTenantSettings | null>(null);
  const [failed, setFailed] = useState(false);
  // The one tenant field, and the app's own fields.
  const [tenant, setTenant] = useState("");
  // Only for a multi-tenant app (organizations): the team's own tenant GUID.
  const [tenantOwn, setTenantOwn] = useState("");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [domains, setDomains] = useState("");
  const [appError, setAppError] = useState("");
  const [tenantError, setTenantError] = useState("");
  const [busy, setBusy] = useState(false);
  const [appResult, setAppResult] = useState<Outcome>(null);
  const [tenantResult, setTenantResult] = useState<Outcome>(null);

  const fill = useCallback((a: MicrosoftAppSettings, t: MicrosoftTenantSettings) => {
    const from = a.draft ?? a.live;
    setTenant(from?.tenant ?? t.setup?.tenant_id ?? "");
    setTenantOwn(t.setup?.tenant_id ?? "");
    setClientId(from?.client_id ?? "");
    setSecret("");
    setDomains((t.setup?.domains ?? []).join(", "));
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([api.microsoftApp(), api.microsoftTenant()]).then(
      ([a, t]) => {
        setApp(a);
        setTen(t);
        fill(a, t);
      },
      () => setFailed(true),
    );
  }, [fill]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const a = params.get("microsoft_app_test");
    const t = params.get("microsoft_test");
    if (a) setAppResult({ passed: a === "passed", reason: params.get("reason") });
    if (t) setTenantResult({ passed: t === "passed", reason: params.get("reason") });
    if (a || t) window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    load();
  }, [load]);

  useLandOnHash(!!(app && ten) || failed);

  if (failed) {
    return (
      <Problem title="Couldn't load the Microsoft Entra settings" onRetry={load}>
        Nothing has changed. Check your connection and try again.
      </Problem>
    );
  }
  if (!app || !ten) {
    return (
      <div aria-busy="true" aria-label="Loading">
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const live = app.live;
  const draft = app.draft;
  const hasSecret = !!(draft?.has_secret || live?.has_secret);
  // The app card holds the tenant field once the team has (or is adding) its own app.
  // With no Microsoft app anywhere, adding one is the first step.
  const appInUse = !!(live || draft || clientId.trim()) || !ten.available;
  // A multi-tenant app names no tenant: the tenant card then asks for its own.
  const shared = appInUse && tenant.trim().toLowerCase() !== "organizations";
  // What the tenant card saves: the shared field, or its own for a multi-tenant app.
  const multiTenant = appInUse && !shared;
  const tenantValue = multiTenant ? tenantOwn : tenant;
  const setup = ten.setup;
  const org = selfHosted ? "the organization" : "this team";

  const run = async (f: () => Promise<void>, onError: (m: string) => void) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    const [a, t] = await Promise.all([api.microsoftApp(), api.microsoftTenant()]);
    setApp(a);
    setTen(t);
    fill(a, t);
  };
  const domainList = () => domains.split(/[\s,]+/).map((d) => d.trim()).filter(Boolean);

  // The one Test sign-in while the app card is in use: it saves the app draft
  // (and moves the team's tenant with it), and a pass counts for both.
  const testApp = (e: FormEvent) => {
    e.preventDefault();
    setAppError("");
    run(async () => {
      const r = await api.microsoftAppTest({
        tenant: tenant.trim(),
        client_id: clientId.trim(),
        client_secret: secret.trim() || undefined,
        with_tenant: !!setup && isGuid(tenant) && tenant.trim().toLowerCase() !== setup.tenant_id,
      });
      window.location.assign(r.test_url);
    }, setAppError);
  };

  const saveApp = () =>
    run(async () => {
      if (!draft) return;
      const a = await api.microsoftAppSave({ tenant: draft.tenant, client_id: draft.client_id, updated_at: draft.updated_at });
      setApp(a);
      setAppResult(null);
      await reload();
      toast("Microsoft sign-in uses your app");
    }, (m) => toast(m, "error"));

  const discardApp = () =>
    run(async () => {
      await api.microsoftAppDiscardDraft();
      setAppResult(null);
      await reload();
    }, (m) => toast(m, "error"));

  const removeApp = async () => {
    const ok = await confirm({
      title: "Remove your Microsoft Entra app?",
      message: app.deployment_app
        ? "This removes the app's settings and secret. Microsoft sign-in goes back to the install's own app."
        : "This removes the app's settings and secret. Microsoft sign-in stops until an app is added again; people sign in another way meanwhile.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    run(async () => {
      await api.microsoftAppRemove();
      setAppResult(null);
      await reload();
      toast("Microsoft Entra app removed");
    }, (m) => toast(m, "error"));
  };

  const saveTenant = (e: FormEvent) => {
    e.preventDefault();
    setTenantError("");
    run(async () => {
      setTen(await api.microsoftTenantSave(tenantValue.trim(), domainList()));
      toast(shared ? "Saved. Run Test sign-in above, then turn it on." : "Saved. Run Test sign-in, then turn it on.");
    }, setTenantError);
  };

  // Without an app of the team's own, the tenant card's own Test sign-in.
  const testTenant = () =>
    run(async () => {
      const r = await api.microsoftTenantTest();
      window.location.assign(r.test_url);
    }, setTenantError);

  const toggle = (on: boolean) =>
    run(async () => {
      setTen(await api.microsoftTenantEnabled(on));
      toast(on ? "Required sign-in through your tenant is on" : "Your tenant is off");
    }, (m) => toast(m, "error"));

  const removeTenant = async () => {
    const ok = await confirm({
      title: "Remove your Microsoft tenant?",
      message: "Every member's link to it is dropped. Sign in with Microsoft keeps working as before.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (ok)
      run(async () => {
        setTen(await api.microsoftTenantRemove());
        toast("Tenant removed");
      }, (m) => toast(m, "error"));
  };

  const editTenant = () => {
    const el = document.getElementById("ms-tenant");
    el?.scrollIntoView({ block: "center" });
    el?.focus();
  };

  const tenantField = (
    <Field
      id="ms-tenant"
      label="Tenant ID"
      help={
        selfHosted
          ? "From your app's Overview in the Microsoft Entra admin center, such as 00000000-0000-0000-0000-000000000000. Or organizations, for an app any work or school account may use."
          : "From the Overview in the Microsoft Entra admin center, such as 00000000-0000-0000-0000-000000000000."
      }
      value={tenant}
      onChange={(e) => setTenant(e.target.value)}
      autoComplete="off"
      spellCheck={false}
      required
      mono
    />
  );

  return (
    <div className="space-y-6">
      <SettingsSection
        id="app"
        title="Your Microsoft Entra app (optional)"
        description={
          selfHosted
            ? "Sign people in with the organization's own Entra app, from the sign-in page and through your tenant below. Only the owner can save it."
            : "Sign people in through this team's tenant with your own Entra app instead of CoderHelm's. Only the owner can save it."
        }
      >
        <div className="space-y-5 px-4 py-4" data-testid="microsoft-app-settings">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="microsoft-app-status">
            <MicrosoftMark />
            <StatusDot tone={live ? "success" : app.deployment_app ? "muted" : "attention"} />
            {live ? (
              <>
                <span className="text-fg" data-testid="microsoft-app-live">
                  Uses your app · Client ID{" "}
                  <span className="font-mono" title={live.client_id}>
                    {shortId(live.client_id)}
                  </span>
                </span>
                <CopyButton text={live.client_id} label="Copy" />
              </>
            ) : (
              <span className="text-fg-muted" data-testid="microsoft-app-fallback">
                {app.deployment_app
                  ? selfHosted
                    ? "Uses the install's own app until you save yours."
                    : "Uses CoderHelm's app until you save yours."
                  : "No Microsoft app yet: Microsoft sign-in is off until you save yours."}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium text-fg">Redirect URI</p>
            <p className="text-sm text-fg-muted">In the Microsoft Entra admin center, register an app: platform Web. Put this address in its Redirect URIs.</p>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="min-w-0 text-sm [overflow-wrap:anywhere]" data-testid="microsoft-app-redirect">
                <Code>{app.redirect_uri}</Code>
              </span>
              <CopyButton text={app.redirect_uri} label="Copy" />
            </div>
          </div>

          {appResult?.passed && draft?.tested_at && (
            <div role="status" className="rounded-lg border border-good-line bg-good-soft px-4 py-3 text-sm text-good" data-testid="microsoft-app-test-passed">
              <p className="[overflow-wrap:anywhere]">Test sign-in passed{draft.tested_email ? ` as ${draft.tested_email}` : ""}. Save within the hour to use this app.</p>
            </div>
          )}
          {appResult && !appResult.passed && (
            <div role="alert" className="rounded-lg border border-bad-line bg-bad-soft px-4 py-3 text-sm text-bad" data-testid="microsoft-app-test-failed">
              {microsoftAppTestFailure(appResult.reason)}
            </div>
          )}

          <form onSubmit={testApp} id="app-setup" className="scroll-mt-6 space-y-4" aria-label="Microsoft Entra app settings">
            <Field
              id="ms-app-client-id"
              label="Client ID"
              help="The Application (client) ID from your app's Overview."
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              mono
            />
            <Field
              id="ms-app-client-secret"
              label="Client secret"
              type="password"
              help={hasSecret ? "Saved, and never shown again. Leave empty to keep it while the tenant and Client ID stay the same." : "Kept encrypted. Never shown again."}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="new-password"
            />
            {appInUse && tenantField}
            {appError && (
              <p role="alert" className="text-sm text-bad" data-testid="microsoft-app-error">
                {appError}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              {appInUse && (
              <button
                type="submit"
                disabled={busy || !tenant.trim() || !clientId.trim() || (!hasSecret && !secret.trim())}
                className={`${buttonClass(draft?.tested_at ? "secondary" : "primary")} ${fullWidthOnPhone}`}
                data-testid="microsoft-test"
              >
                {busy ? "Working…" : "Test sign-in"}
              </button>
              )}
              {draft?.tested_at && (
                <button type="button" onClick={saveApp} disabled={busy || !isOwner} className={`${buttonClass("primary")} ${fullWidthOnPhone}`}>
                  Save and turn on
                </button>
              )}
              {(draft || live) && (
                <span className="flex flex-wrap items-center gap-1 sm:ml-auto">
                  {draft && (
                    <button type="button" onClick={discardApp} disabled={busy} className={buttonClass("ghost", "sm")}>
                      Discard changes
                    </button>
                  )}
                  {live && (
                    <button type="button" onClick={removeApp} disabled={busy || !isOwner} className={buttonClass("ghost", "sm")}>
                      Remove app
                    </button>
                  )}
                </span>
              )}
            </div>
            <p className="text-sm text-fg-muted">
              {appInUse ? "Test sign-in opens Microsoft and asks you to sign in. At your tenant, it also tests the tenant below." : "Enter your app's Client ID and secret to use it instead."} Nothing changes for anyone else until your own test passes and you save within the hour.
              {draft?.tested_at ? ` Last test passed ${when(draft.tested_at)}.` : ""}
              {!isOwner ? " Only the owner can save or remove the app." : ""}
            </p>
          </form>
        </div>
      </SettingsSection>

      <SettingsSection
        id="microsoft"
        title={`Require Microsoft for ${selfHosted ? "the organization" : "this team"}`}
        description={`For Require single sign-on with Microsoft: only accounts in ${org}'s own tenant count, never personal accounts or other companies' tenants.`}
      >
        <div className="space-y-4 px-4 py-4" data-testid="microsoft-tenant">
          <p className="text-sm text-fg-muted" data-testid="linked-count-microsoft">
            {linked} of {members} {members === 1 ? "member has" : "members have"} linked their Microsoft account in Settings, Security.{" "}
            <Link href={`${SIGN_IN_PAGES.members}?provider=microsoft`} className={linkButton}>
              See who in Members
            </Link>
          </p>
          {!ten.available ? (
            <div className="space-y-2 text-sm" id="setup" data-testid="microsoft-unavailable">
              <p className="font-medium text-fg">Add your Microsoft Entra app first</p>
              <p className="text-fg-muted">There is no Microsoft app to sign in through yet. Enter yours above, test it and save it; then set the email domains and turn this on here.</p>
              <a href={selfHosted ? SELF_HOST_SIGN_IN_DOCS_URL : SIGN_IN_DOCS_URL} target="_blank" rel="noreferrer" className={linkButton} data-testid="microsoft-app-docs">
                How to register the Microsoft Entra app
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          ) : (
            <>
              {setup && (
                <div id="turn-on" className="flex min-w-0 scroll-mt-6 flex-wrap items-center justify-between gap-3">
                  <p className="flex min-w-0 items-center gap-2 text-sm">
                    <StatusDot tone={setup.enabled ? "success" : "muted"} />
                    <span id="ms-tenant-label" className="text-fg">
                      {setup.enabled ? "On" : "Off"}
                      {setup.tested_at ? `, tested ${when(setup.tested_at)}` : ", not tested yet"}
                    </span>
                  </p>
                  <Switch checked={setup.enabled} onChange={toggle} labelledBy="ms-tenant-label" disabled={busy || !isOwner} testId="microsoft-tenant-enabled" />
                </div>
              )}
              {tenantResult?.passed && <p role="status" className="text-sm text-good">Test sign-in passed. Turn it on within the hour.</p>}
              {tenantResult && !tenantResult.passed && (
                <p role="alert" className="text-sm text-bad" data-testid="microsoft-test-failed">
                  {microsoftTestFailure(tenantResult.reason)}
                </p>
              )}
              <form onSubmit={saveTenant} className="scroll-mt-6 space-y-3" id="setup" aria-label="Your tenant">
                {shared ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm" data-testid="microsoft-tenant-shared">
                    <span className="text-fg-muted">Tenant</span>
                    <Code>{tenant.trim() || "not set yet"}</Code>
                    <button type="button" onClick={editTenant} className={linkButton}>
                      Edit
                    </button>
                  </div>
                ) : multiTenant ? (
                  <Field
                    id="ms-tenant-own"
                    label="Your tenant ID"
                    help="Your app takes any work or school account, so enter the one tenant whose accounts count here: a GUID from the Overview."
                    value={tenantOwn}
                    onChange={(e) => setTenantOwn(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    mono
                  />
                ) : (
                  tenantField
                )}
                {!selfHosted && (
                  <Field
                    id="ms-domains"
                    label="Email domains"
                    help="The domains your people sign in with, such as example.com. Each is proven with the DNS TXT record shown below."
                    value={domains}
                    onChange={(e) => setDomains(e.target.value)}
                  />
                )}
                {tenantError && <p role="alert" className="text-sm text-bad">{tenantError}</p>}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <button type="submit" disabled={busy || !isOwner || !isGuid(tenantValue)} className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}>
                    Save
                  </button>
                  {/* Its own test only without an app to test (or for a multi-tenant app, which names no tenant). */}
                  {setup && (!appInUse || multiTenant) && (
                    <button type="button" onClick={testTenant} disabled={busy || !isOwner} className={`${buttonClass("primary")} ${fullWidthOnPhone}`} data-testid="microsoft-test">
                      Test sign-in
                    </button>
                  )}
                  {setup && (
                    <button type="button" onClick={removeTenant} disabled={busy || !isOwner} className={`${buttonClass("ghost", "sm")} sm:ml-auto`}>
                      Remove tenant
                    </button>
                  )}
                </div>
                <p className="text-sm text-fg-muted">
                  {shared
                    ? "Turning it on needs your own Test sign-in above within the hour."
                    : "Turning it on needs your own Test sign-in through the tenant within the hour."}
                  {!isOwner ? " Only the owner can change it." : ""}
                </p>
              </form>
              {(ten.domains ?? []).length > 0 && (
                <div id="domains" className="scroll-mt-6 space-y-2">
                  <ul className="space-y-2">
                    {ten.domains.map((d) => (
                      <li key={d.domain} className="min-w-0 rounded-md border border-line px-3 py-2 text-sm" data-testid="microsoft-domain">
                        <p className="flex min-w-0 items-center gap-2">
                          <StatusDot tone={d.failing_since ? "attention" : d.verified_at ? "success" : "muted"} />
                          <span className="text-fg [overflow-wrap:anywhere]">{d.domain}</span>
                          <span className="text-fg-muted">{d.verified_at ? `Verified ${when(d.verified_at)}` : d.other_team ? "Verified by another team" : "Not verified"}</span>
                        </p>
                        {!d.verified_at && (
                          <p className="mt-1 text-fg-muted [overflow-wrap:anywhere]">
                            TXT <Code>{d.txt_name}</Code> = <Code>{d.txt_value}</Code>
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => run(async () => { await api.oktaVerifyDomains(); await reload(); toast("Domains checked"); }, (m) => toast(m, "error"))}
                    disabled={busy}
                    className={`${buttonClass("secondary", "sm")} ${fullWidthOnPhone}`}
                    data-testid="microsoft-verify-domains"
                  >
                    Verify domains
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </SettingsSection>
    </div>
  );
}
