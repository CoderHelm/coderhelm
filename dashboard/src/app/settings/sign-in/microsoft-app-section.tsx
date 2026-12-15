"use client";

// The team's (self-hosted: the organization's) own Microsoft Entra app, set
// up exactly like Okta: the owner enters the tenant, the client ID and secret,
// runs Test sign-in (Microsoft asks for a password, nothing changes for anyone
// else), and only an app whose test the owner passed within the hour can be
// saved. The secret is sealed on the server and never comes back here. Without
// one, Microsoft sign-in uses the install's own app, when it has one.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLandOnHash } from "./shared";
import { api, type MicrosoftAppSettings, type MicrosoftAppSetup } from "@/lib/api";
import { Code, Field, SettingsSection } from "@/components/settings";
import { CopyButton } from "@/components/copy-button";
import { MicrosoftMark } from "@/components/brand-icons";
import { StatusDot } from "@/components/list";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { buttonClass, fullWidthOnPhone } from "@/components/ui";

/** The sentence for a Test sign-in that came back failed (`?microsoft_app_test=failed&reason=`). */
export function microsoftAppTestFailure(reason: string | null): string {
  switch (reason) {
    case "cancelled":
      return "The test sign-in was cancelled at Microsoft. Run it again and finish signing in.";
    case "expired":
      return "The test took longer than 10 minutes, or finished in another browser. Run it again.";
    case "token_exchange":
      return "Microsoft didn't accept the client ID and secret. Check both, that the secret hasn't expired, and that the app's redirect URI is the address above.";
    case "id_token":
      return "Microsoft's answer didn't pass CoderHelm's checks (issuer, client ID, signature). Check the tenant ID: use the one on your app's Overview.";
    case "other_tenant":
      return "That account isn't in the app's tenant, or is a guest there. Test with your own work account in it.";
    case "no_verified_email":
      return "Microsoft didn't vouch for the account's email. Add the email optional claim and xms_edov to the app's token configuration.";
    case "not_yours":
      return "That test link belongs to another admin's session. Run Test sign-in again from this page.";
    case "no_draft":
    case "changed":
      return "These settings changed during the test. Run Test sign-in again.";
    default:
      return "The test sign-in didn't finish. Run it again.";
  }
}

function when(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
}

export function MicrosoftAppSection({
  selfHosted,
  isOwner,
  onChange,
}: {
  selfHosted: boolean;
  isOwner: boolean;
  /** The live app changed: what depends on it (the tenant below) reads again. */
  onChange?: () => void;
}) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [data, setData] = useState<MicrosoftAppSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [tenant, setTenant] = useState("");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The outcome of a Test sign-in, read once from the address it came back to.
  const [result, setResult] = useState<{ passed: boolean; reason: string | null } | null>(null);

  const fill = useCallback((d: MicrosoftAppSettings) => {
    const from: MicrosoftAppSetup | null = d.draft ?? d.live;
    setTenant(from?.tenant ?? d.tenant_id ?? "");
    setClientId(from?.client_id ?? "");
    setSecret("");
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    api.microsoftApp().then(
      (d) => {
        setData(d);
        fill(d);
      },
      () => setFailed(true),
    );
  }, [fill]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("microsoft_app_test");
    if (outcome) {
      setResult({ passed: outcome === "passed", reason: params.get("reason") });
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    }
    load();
  }, [load]);

  useLandOnHash(!!data || failed);

  const draft = data?.draft ?? null;
  const live = data?.live ?? null;
  const hasSecret = !!(draft?.has_secret || live?.has_secret);

  const test = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api.microsoftAppTest({
        tenant: tenant.trim(),
        client_id: clientId.trim(),
        client_secret: secret.trim() || undefined,
      });
      // Microsoft asks for a password, then comes back to this page with the outcome.
      window.location.assign(r.test_url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start the test. Try again.");
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      if (!draft) return;
      const d = await api.microsoftAppSave({ tenant: draft.tenant, client_id: draft.client_id, updated_at: draft.updated_at });
      setData(d);
      fill(d);
      setResult(null);
      onChange?.();
      toast("Microsoft sign-in uses your app");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't save. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: "Remove your Microsoft Entra app?",
      message: data?.deployment_app
        ? "This removes the app's settings and secret. Microsoft sign-in goes back to the install's own app."
        : "This removes the app's settings and secret. Microsoft sign-in stops until an app is added again; people sign in another way meanwhile.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const d = await api.microsoftAppRemove();
      setData(d);
      fill(d);
      setResult(null);
      onChange?.();
      toast("Microsoft Entra app removed");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't remove it. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    setBusy(true);
    try {
      const d = await api.microsoftAppDiscardDraft();
      setData(d);
      fill(d);
      setResult(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't discard the changes. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const description = selfHosted
    ? "Sign people in with your organization's own Microsoft Entra app, from the sign-in page and through your tenant below. Without one, Microsoft sign-in uses the install's app, if it has one. Only the owner can save it."
    : "Sign people in through this team's tenant with your own Microsoft Entra app. Without one, CoderHelm's Microsoft app is used. Only the owner can save it.";

  return (
    <SettingsSection id="app" title="Microsoft Entra app" description={description}>
      <div className="space-y-5 px-4 py-4" data-testid="microsoft-app-settings">
        {failed ? (
          <Problem title="Couldn't load the Microsoft Entra app" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </Problem>
        ) : !data ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            {live && (
              <div className="flex min-w-0 items-start justify-between gap-4" data-testid="microsoft-app-live">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium text-fg">
                    <MicrosoftMark />
                    Sign in with Microsoft
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-sm">
                    <StatusDot tone="success" />
                    <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]">
                      Uses your app: {live.client_id} in {live.tenant}
                    </span>
                  </p>
                </div>
                <button type="button" onClick={remove} disabled={busy || !isOwner} className={buttonClass("ghost", "sm")}>
                  Remove
                </button>
              </div>
            )}
            {!live && (
              <p className="flex items-center gap-2 text-sm text-fg-muted" data-testid="microsoft-app-fallback">
                <StatusDot tone="muted" />
                {data.deployment_app
                  ? selfHosted
                    ? "Microsoft sign-in uses the install's own app until you save yours."
                    : "Microsoft sign-in uses CoderHelm's app until you save yours."
                  : "No Microsoft app yet: Microsoft sign-in is off until you save yours."}
              </p>
            )}

            <div className="space-y-1.5">
              <p className="text-sm font-medium text-fg">Redirect URI</p>
              <p className="text-sm text-fg-muted">
                In the Microsoft Entra admin center, register an app: platform Web. Put this address in its Redirect URIs.
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 text-sm" data-testid="microsoft-app-redirect">
                  <Code>{data.redirect_uri}</Code>
                </span>
                <CopyButton text={data.redirect_uri} label="Copy" />
              </div>
            </div>

            {result?.passed && draft?.tested_at && (
              <div role="status" className="rounded-lg border border-good-line bg-good-soft px-4 py-3 text-sm text-good" data-testid="microsoft-app-test-passed">
                <p className="[overflow-wrap:anywhere]">
                  Test sign-in passed{draft.tested_email ? ` as ${draft.tested_email}` : ""}. Save within the hour to use this app.
                </p>
              </div>
            )}
            {result && !result.passed && (
              <div role="alert" className="rounded-lg border border-bad-line bg-bad-soft px-4 py-3 text-sm text-bad" data-testid="microsoft-app-test-failed">
                {microsoftAppTestFailure(result.reason)}
              </div>
            )}

            <form onSubmit={test} id="app-setup" className="scroll-mt-6 space-y-4" aria-label="Microsoft Entra app settings">
              <Field
                id="ms-app-tenant"
                label="Directory (tenant) ID"
                help={
                  selfHosted
                    ? "From your app's Overview, such as 00000000-0000-0000-0000-000000000000. Or organizations, for an app any work or school account may use."
                    : "From your app's Overview, such as 00000000-0000-0000-0000-000000000000."
                }
                value={tenant}
                onChange={(e) => setTenant(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
                mono
              />
              <Field
                id="ms-app-client-id"
                label="Client ID"
                help="The Application (client) ID from your app's Overview."
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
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
                required={!hasSecret}
              />
              {error && (
                <p role="alert" className="text-sm text-bad" data-testid="microsoft-app-error">
                  {error}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <button type="submit" disabled={busy || !tenant.trim() || !clientId.trim() || (!hasSecret && !secret.trim())} className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}>
                  {busy ? "Working…" : "Test sign-in"}
                </button>
                {draft?.tested_at && (
                  <button type="button" onClick={save} disabled={busy || !isOwner} className={`${buttonClass("primary")} ${fullWidthOnPhone}`}>
                    Save and turn on
                  </button>
                )}
                {draft && (
                  <button type="button" onClick={discard} disabled={busy} className={`${buttonClass("ghost")} ${fullWidthOnPhone}`}>
                    Discard changes
                  </button>
                )}
              </div>
              <p className="text-sm text-fg-muted">
                Test sign-in opens Microsoft and asks you to sign in. Nothing changes for anyone else until your own test passes and you save within the hour.
                {draft?.tested_at ? ` Last test passed ${when(draft.tested_at)}.` : ""}
              </p>
              {!isOwner && <p className="text-sm text-fg-muted">Only the owner can save or remove the app.</p>}
            </form>
          </>
        )}
      </div>
    </SettingsSection>
  );
}
