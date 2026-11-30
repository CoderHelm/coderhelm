"use client";

import { useState, type ReactNode } from "react";
import { Modal, modalActions } from "@/components/modal";
import { StatusDot } from "@/components/list";
import { StatusPill } from "@/components/status-pill";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsDisclosure, SettingsSection } from "@/components/settings";
import { MicrosoftMark, OktaMark } from "@/components/brand-icons";
import { CheckIcon } from "@/components/icons";
import { api, ApiError, type SignInSettings, type SsoOption, type SsoProvider, type UnlinkedMember } from "@/lib/api";
import { apiBase } from "@/lib/runtime-config";
import { buttonClass, focusRing, fullWidthOnPhone, linkButton, secondaryButton, smallSecondaryButton, dangerButton } from "@/components/ui";

/**
 * Words the server writes name the product too; show them with its one
 * spelling whatever casing they arrive in. Identifiers inside them (a
 * repository or a file name) are left alone.
 */
export function productWords(s: string): string {
  return s.replace(/(?<![\w/.-])coderhelm(?![\w/.-])/gi, "CoderHelm");
}

const names = (list: UnlinkedMember[]) => list.map((m) => m.name || m.email || "A member").join(", ");

function ProviderMark({ provider }: { provider: SsoProvider }) {
  return provider === "okta" ? <OktaMark className="h-5 w-5" /> : <MicrosoftMark className="h-5 w-5" />;
}

/** How many of a provider's requirements are still open. */
function openSteps(o: SsoOption, selfHosted: boolean): number {
  return [o.is_owner, o.set_up && o.enabled, selfHosted || o.domains_verified, o.session_from_provider].filter((ok) => !ok).length;
}

/**
 * Require single sign-on: the state now and one action. Off, the owner picks
 * a provider, sees what turning it on needs (each with its own state and a way
 * to do it), and confirms in a dialog that says once what happens. On, it
 * names the provider, who isn't linked, and the way to stop requiring it.
 * Recovery and support access are folded into "Details".
 */
export function RequireSso({
  data,
  setData,
  load,
  selfHosted,
  everyone,
  onClaimUrl,
}: {
  data: SignInSettings;
  setData: (d: SignInSettings) => void;
  load: () => void;
  selfHosted: boolean;
  everyone: string;
  onClaimUrl: (c: { who: string; url: string }) => void;
}) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<SsoOption | null>(null);

  const people = data.people ?? [];
  const selfEmail = people.find((p) => p.is_self)?.email ?? "";
  const teamId = data.team_id ?? "";
  const options = data.sso_options ?? [];
  const inUse = options.find((o) => o.provider === (data.require_sso ?? null)) ?? null;
  const claims = data.claim_links ?? [];
  const org = selfHosted ? "the organization" : "this team";

  // The provider whose checklist shows: the person's pick, else the readiest one.
  const [picked, setPicked] = useState<SsoProvider | null>(null);
  const readiest = [...options].sort((a, b) => openSteps(a, selfHosted) - openSteps(b, selfHosted))[0] ?? null;
  const chosen = options.find((o) => o.provider === picked) ?? readiest;

  const sendRequireSso = async (to: SsoProvider | "", acknowledge: boolean) => {
    const r = await api.updateSignInSettings(to ? { require_sso: to, acknowledge_unlinked: acknowledge } : { require_sso: "" });
    toast(to ? "Single sign-on is required. Sessions on this team from any other way in ended." : "Single sign-on is no longer required");
    setData({ ...data, require_sso: r.require_sso ?? null, require_sso_since: r.require_sso_since ?? null });
    load();
  };

  const turnOn = async (o: SsoOption) => {
    setConfirming(null);
    setSaving(true);
    try {
      await sendRequireSso(o.provider, true);
    } catch (e) {
      if (e instanceof ApiError && e.code === "unlinked_members") {
        const list = Array.isArray(e.body?.unlinked) ? (e.body.unlinked as UnlinkedMember[]) : [];
        const again = await confirm({
          title: `Some people haven't linked ${o.name}`,
          message: `${names(list)} can't sign in while single sign-on is required, until an admin gives them a one-time link. Require it anyway?`,
          confirmLabel: `Require ${o.name}`,
          destructive: true,
        });
        if (again) {
          try {
            await sendRequireSso(o.provider, true);
          } catch (e2) {
            toast(e2 instanceof Error ? e2.message : "Couldn't save. Try again.", "error");
          }
        }
      } else {
        toast(e instanceof Error ? e.message : "Couldn't save. Try again.", "error");
      }
      load();
    } finally {
      setSaving(false);
    }
  };

  const turnOff = async () => {
    const ok = await confirm({
      title: "Stop requiring single sign-on?",
      message: "People can sign in with their password, Google, GitHub, Microsoft or Okta again.",
      confirmLabel: "Stop requiring it",
      destructive: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      await sendRequireSso("", false);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Try again.", "error");
      load();
    } finally {
      setSaving(false);
    }
  };

  const makeClaim = async (m: UnlinkedMember) => {
    try {
      const r = await api.issueClaimLink(m.user_id);
      onClaimUrl({ who: m.name || m.email, url: r.url });
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make the link. Try again.", "error");
    }
  };
  const revokeClaim = async (userId: string) => {
    try {
      await api.revokeClaimLink(userId);
      toast("Link revoked");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't revoke it. Try again.", "error");
    }
  };

  const shown = inUse ?? chosen;
  const since = data.require_sso_since ? new Date(data.require_sso_since).toLocaleDateString() : "";

  return (
    <SettingsSection
      id="require-sso"
      title="Require single sign-on"
      description={`${everyone[0].toUpperCase()}${everyone.slice(1)} signs in only through ${selfHosted ? "the organization's" : "this team's"} Okta or Microsoft Entra. Passwords, Google, GitHub and other Microsoft accounts stop working${selfHosted ? "" : " here"}.`}
    >
      {/* The state now, and the one action that changes it. */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="require-sso-state">
            {inUse ? (
              <>
                <StatusPill tone="success">Required: {inUse.name}</StatusPill>
                {since && <span className="text-sm text-zinc-400">since {since}</span>}
              </>
            ) : (
              <>
                <StatusPill tone="neutral">Off</StatusPill>
                <span className="text-sm text-zinc-400">People sign in any way this CoderHelm offers.</span>
              </>
            )}
          </div>
          {inUse && !inUse.is_owner && (
            <p className="text-sm text-zinc-400" data-testid="require-sso-off-reason">
              Only the owner can stop requiring it.
            </p>
          )}
        </div>
        {inUse && (
          <button
            type="button"
            onClick={turnOff}
            disabled={saving || !inUse.is_owner}
            className={`${buttonClass("danger", "sm")} ${fullWidthOnPhone}`}
            data-testid="require-sso-off"
          >
            Stop requiring single sign-on
          </button>
        )}
      </div>

      {!inUse && options.length > 0 && chosen && (
        <div className="space-y-4 px-4 py-4">
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium text-zinc-200">Provider</legend>
            <div role="radiogroup" aria-label="Provider" className="mt-2 grid gap-2 sm:grid-cols-2">
              {options.map((o) => {
                const on = o.provider === chosen.provider;
                const left = openSteps(o, selfHosted);
                return (
                  <button
                    key={o.provider}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(o.provider)}
                    data-testid={`sso-choose-${o.provider}`}
                    className={`flex min-h-12 min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors motion-reduce:transition-none ${focusRing} ${
                      on ? "border-zinc-400 bg-zinc-800/70" : "border-zinc-800 hover:border-zinc-600 hover:bg-zinc-800/40"
                    }`}
                  >
                    <ProviderMark provider={o.provider} />
                    <span className="min-w-0 flex-1 text-sm font-medium text-zinc-100">{o.name}</span>
                    <span className={`flex shrink-0 items-center gap-1.5 text-xs ${left === 0 ? "text-emerald-300" : "text-zinc-400"}`}>
                      <StatusDot tone={left === 0 ? "success" : "muted"} />
                      {left === 0 ? "Ready" : `${left} ${left === 1 ? "step" : "steps"} left`}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <ChosenProvider
            o={chosen}
            selfHosted={selfHosted}
            org={org}
            selfEmail={selfEmail}
            teamId={teamId}
            saving={saving}
            onRequire={() => setConfirming(chosen)}
          />
        </div>
      )}

      {shown && (
        <div className="space-y-2 px-4 py-4" data-testid={`sso-unlinked-${shown.provider}`}>
          <h3 className="text-sm font-medium text-zinc-200">
            {shown.unlinked.length === 0 ? `Everyone has linked ${shown.name}` : `Not linked to ${shown.name} yet (${shown.unlinked.length})`}
          </h3>
          {shown.unlinked.length > 0 && (
            <>
              <p className="text-sm text-zinc-400">
                {inUse
                  ? `They can't sign in until they're linked. CoderHelm never links anyone by email: an admin gives each of them a one-time link, good for 72 hours, that works only through ${shown.name} with exactly their own email. The owners are emailed when one is made and when it is used.`
                  : `They link ${shown.name} in Settings, Security. Once it's required, they can't sign in until an admin gives them a one-time link.`}
              </p>
              <ul className="space-y-2 text-sm text-zinc-200" data-testid="unlinked-list">
                {shown.unlinked.map((m) => {
                  const claim = claims.find((c) => c.user_id === m.user_id && !c.used);
                  return (
                    <li key={m.user_id} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <StatusDot tone={inUse ? "attention" : "muted"} />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {m.name || m.email}
                        {m.name && m.email && <span className="text-zinc-400"> {m.email}</span>}
                      </span>
                      {inUse && m.role !== "owner" && (
                        claim ? (
                          <span className="text-zinc-400">
                            Link sent, good until {claim.expires_at ? new Date(claim.expires_at).toLocaleString() : "soon"}.{" "}
                            <button type="button" onClick={() => revokeClaim(m.user_id)} className={linkButton} data-testid="revoke-claim">
                              Revoke
                            </button>{" "}
                            <button type="button" onClick={() => makeClaim(m)} className={linkButton}>
                              Make a new one
                            </button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => makeClaim(m)} className={smallSecondaryButton} data-testid="make-claim">
                            Make a one-time link
                          </button>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {inUse && inUse.keys_unread && (
            <p className="text-sm text-amber-300" data-testid="keys-unread">
              CoderHelm couldn&apos;t read the team&apos;s keys, so it can&apos;t say which are suspended. Try again in a minute.
            </p>
          )}
          {inUse && !inUse.keys_unread && (inUse.suspended_keys ?? []).length > 0 && (
            <p className="text-sm text-amber-300" data-testid={`suspended-keys-${inUse.provider}`}>
              Suspended now: {(inUse.suspended_keys ?? []).map((k) => k.name).join(", ")}
            </p>
          )}
        </div>
      )}

      {shown && (
        <div className="px-4 py-4">
          <SettingsDisclosure summary={`If ${shown.name} is down, and other details`}>
            <Detail title={`If ${shown.name} is down`}>
              <span data-testid={inUse ? "sso-recovery" : `sso-recovery-${shown.provider}`}>{productWords(shown.recovery)}</span>
            </Detail>
            <Detail title="API and knowledge keys">
              <span data-testid="require-sso-keys">
                While single sign-on is required, a key works only while the member who made it is on the team and linked to the provider.
                Others are suspended, not deleted, and work again once their maker links.
              </span>
            </Detail>
            <Detail title="CoderHelm support">
              <span data-testid="require-sso-support">
                Support can open a read-only view of this team only with the support access you grant, from a session of theirs that passed a
                second factor. It is never a session in your team, and every page they read goes in your audit log.
              </span>
            </Detail>
          </SettingsDisclosure>
        </div>
      )}

      {confirming && (
        <ConfirmRequire
          o={confirming}
          everyone={everyone}
          busy={saving}
          onCancel={() => setConfirming(null)}
          onConfirm={() => turnOn(confirming)}
        />
      )}
    </SettingsSection>
  );
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5 text-sm">
      <p className="font-medium text-zinc-200">{title}</p>
      <p className="text-zinc-400">{children}</p>
    </div>
  );
}

/** The chosen provider's checklist and the Require button, with why it can't be pressed yet. */
function ChosenProvider({
  o,
  selfHosted,
  org,
  selfEmail,
  teamId,
  saving,
  onRequire,
}: {
  o: SsoOption;
  selfHosted: boolean;
  org: string;
  selfEmail: string;
  teamId: string;
  saving: boolean;
  onRequire: () => void;
}) {
  const on = o.set_up && o.enabled;
  const setupHref = `#${o.provider}`;
  const left = openSteps(o, selfHosted);
  const keys = o.suspended_keys ?? [];
  const reason = !o.is_owner
    ? "Only the owner can turn this on."
    : left > 0
      ? `Finish the ${left === 1 ? "step" : `${left} steps`} above first.`
      : "";

  return (
    <div className="space-y-4" data-testid={`sso-option-${o.provider}`}>
      <div>
        <h3 className="text-sm font-medium text-zinc-200">Before you require {o.name}</h3>
        <ol className="mt-2 space-y-3">
          <Need ok={o.is_owner} testId={`need-owner-${o.provider}`} title="You're the owner">
            {o.is_owner ? null : "Only the owner can turn single sign-on on or off. Ask them to do it here."}
          </Need>
          <Need ok={on} testId={`need-on-${o.provider}`} title={`${o.name} is set up and turned on for ${org}`}>
            {on ? null : (
              <a href={setupHref} className={linkButton} data-testid={`go-setup-${o.provider}`}>
                {o.set_up ? `Turn on ${o.name} sign-in` : `Set up ${o.name}`}
              </a>
            )}
          </Need>
          {!selfHosted && (
            <Need ok={o.domains_verified} testId={`need-domains-${o.provider}`} title={`Every email domain of the ${o.name} setup is verified`}>
              {o.domains_verified ? null : (
                <a href={setupHref} className={linkButton}>
                  Verify the domains in DNS
                </a>
              )}
            </Need>
          )}
          <Need ok={o.session_from_provider} testId={`need-session-${o.provider}`} title={`You're signed in with ${o.name}, as the account you linked`}>
            {o.session_from_provider ? null : !on ? (
              <span className="text-zinc-400">Once {o.name} is on, sign in with it so you know it works for you.</span>
            ) : o.provider === "okta" && selfEmail ? (
              <form method="post" action={`${apiBase()}/auth/okta`}>
                <input type="hidden" name="email" value={selfEmail} />
                <button type="submit" className={linkButton} data-testid="sign-in-with-okta">
                  Sign in with Okta
                </button>
              </form>
            ) : o.provider === "microsoft" ? (
              <a href={`${apiBase()}/auth/microsoft?team_id=${encodeURIComponent(teamId)}`} className={linkButton} data-testid="sign-in-with-microsoft">
                Sign in with Microsoft
              </a>
            ) : (
              <span className="text-zinc-400">Sign in with {o.name} so you know it works for you.</span>
            )}
          </Need>
        </ol>
      </div>

      <div className="space-y-1 text-sm" data-testid={`sso-impact-${o.provider}`}>
        <p className="text-zinc-400">
          {o.unlinked.length === 0
            ? `Everyone has linked ${o.name}.`
            : `${o.unlinked.length} ${o.unlinked.length === 1 ? "person hasn't" : "people haven't"} linked ${o.name} yet.`}{" "}
          {o.keys_unread
            ? null
            : keys.length === 0
              ? "No keys would be suspended."
              : `${keys.length} ${keys.length === 1 ? "key" : "keys"} would be suspended.`}
        </p>
        {o.keys_unread && (
          <p className="text-amber-300" data-testid="keys-unread">
            CoderHelm couldn&apos;t read the team&apos;s keys, so it can&apos;t say which would be suspended. Try again in a minute.
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onRequire}
          disabled={saving || !o.ready}
          aria-describedby={reason ? `require-sso-reason-${o.provider}` : undefined}
          className={`${buttonClass("primary")} ${fullWidthOnPhone}`}
          data-testid={`require-sso-${o.provider}`}
        >
          Require {o.name}
        </button>
        {!o.ready && (
          <p id={`require-sso-reason-${o.provider}`} className="text-sm text-zinc-400" data-testid="require-sso-reason">
            {reason || `${o.name} isn't ready yet. Reload the page and try again.`}
          </p>
        )}
      </div>
    </div>
  );
}

/** One thing turning it on needs: a check when done, else what to do. */
function Need({ ok, testId, title, children }: { ok: boolean; testId: string; title: string; children?: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-3" data-testid={testId} data-ok={ok ? "yes" : "no"}>
      {ok ? (
        <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-emerald-950">
          <span className="scale-75">
            <CheckIcon />
          </span>
        </span>
      ) : (
        <span aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-zinc-600" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className={ok ? "text-zinc-400" : "text-zinc-100"}>
          <span className="sr-only">{ok ? "Done: " : "To do: "}</span>
          {title}
        </p>
        {children && <div className="mt-0.5">{children}</div>}
      </div>
    </li>
  );
}

/** What happens the moment it is turned on, said once. */
function ConfirmRequire({
  o,
  everyone,
  busy,
  onCancel,
  onConfirm,
}: {
  o: SsoOption;
  everyone: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const keys = o.suspended_keys ?? [];
  return (
    <Modal
      open
      sheet
      role="alertdialog"
      onOpenChange={(v) => !v && onCancel()}
      title={`Require ${o.name} for ${everyone}?`}
      description="This happens as soon as you confirm."
      testId="require-sso-confirm"
      initialFocus="[data-confirm-cancel]"
      footer={
        <div className={modalActions}>
          <button type="button" data-confirm-cancel onClick={onCancel} className={secondaryButton}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className={dangerButton} data-testid="require-sso-confirm-yes">
            Require {o.name}
          </button>
        </div>
      }
    >
      <ul className="space-y-3 text-sm" data-testid="require-sso-consequences">
        <Consequence title="Everyone is signed out" testId="consequence-sessions">
          Every session and app connection on this team from any other way in ends now, the owner&apos;s included, and stays ended if you
          turn this off later.
        </Consequence>
        <Consequence title={o.unlinked.length ? "Some people can't sign in" : "Everyone can sign in"} testId="consequence-unlinked">
          {o.unlinked.length > 0
            ? `${names(o.unlinked)} ${o.unlinked.length === 1 ? "hasn't" : "haven't"} linked ${o.name} and can't sign in until an admin gives them a one-time link.`
            : `Everyone on the team has linked ${o.name}.`}
        </Consequence>
        <Consequence title="Keys" testId="consequence-keys">
          {o.keys_unread
            ? "CoderHelm couldn't read the team's keys, so it can't say which would be suspended. Try again in a minute."
            : keys.length > 0
              ? `These keys are suspended until their maker links ${o.name}: ${keys.map((k) => k.name).join(", ")}.`
              : `No keys are suspended: every key's maker has linked ${o.name}.`}
        </Consequence>
        <Consequence title={`If ${o.name} breaks`} testId="consequence-recovery">
          {productWords(o.recovery)}
        </Consequence>
      </ul>
    </Modal>
  );
}

function Consequence({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3" data-testid={testId}>
      <span className="mt-1.5">
        <StatusDot tone="attention" />
      </span>
      <div className="min-w-0">
        <p className="font-medium text-zinc-100">{title}</p>
        <p className="text-zinc-300">{children}</p>
      </div>
    </li>
  );
}
