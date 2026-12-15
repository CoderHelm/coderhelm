"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Modal, modalActions } from "@/components/modal";
import { StatusDot } from "@/components/list";
import { StatusPill } from "@/components/status-pill";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/settings";
import { MicrosoftMark, OktaMark } from "@/components/brand-icons";
import { CheckIcon } from "@/components/icons";
import { api, ApiError, type SignInSettings, type SsoOption, type SsoProvider, type UnlinkedMember } from "@/lib/api";
import { apiBase } from "@/lib/runtime-config";
import { buttonClass, focusRing, fullWidthOnPhone, linkButton, secondaryButton, dangerButton } from "@/components/ui";
import { SIGN_IN_PAGES, SSO_DOCS_URL, memberName, providerPage, providerStatus } from "./shared";

/**
 * Words the server writes name the product too; show them with its one
 * spelling whatever casing they arrive in. Identifiers inside them (a
 * repository or a file name) are left alone.
 */
export function productWords(s: string): string {
  return s.replace(/(?<![\w/.-])coderhelm(?![\w/.-])/gi, "CoderHelm");
}

/** "Ann Lee, dev@example.org and 3 others": never a blank where a member has no name. */
export function names(list: UnlinkedMember[], max = 5): string {
  const words = list.map(memberName);
  if (words.length <= max) return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");
  const rest = words.length - max;
  return `${words.slice(0, max).join(", ")} and ${rest} ${rest === 1 ? "other" : "others"}`;
}

/** The one line an owner reads before requiring a provider: what happens if it is down, and the way back. */
export function recoveryLine(name: string, selfHosted: boolean): string {
  return selfHosted
    ? `If ${name} is down, nobody can sign in until it's back. Only someone with this install's AWS access can turn the rule off.`
    : `If ${name} is down, nobody can sign in until it's back. Only CoderHelm support can turn the rule off, after checking it's an owner.`;
}

function ProviderMark({ provider }: { provider: SsoProvider }) {
  return provider === "okta" ? <OktaMark className="h-5 w-5" /> : <MicrosoftMark className="h-5 w-5" />;
}

/** How many of a provider's requirements are still open. */
function openSteps(o: SsoOption, selfHosted: boolean, microsoftAvailable: boolean): number {
  const on = providerStatus(o, selfHosted, microsoftAvailable).on;
  return [o.is_owner, on, selfHosted || o.domains_verified, o.session_from_provider].filter((ok) => !ok).length;
}

/** "7 people haven't" / "1 person hasn't". */
function peopleHavent(n: number): string {
  return `${n} ${n === 1 ? "person hasn't" : "people haven't"}`;
}

/**
 * Require single sign-on: the state now and one action. Off, the owner picks
 * a provider, sees what turning it on needs (each with its own state and a way
 * to do it), and confirms in a dialog that says once what happens. On, it
 * names the provider, who isn't linked, and the way to stop requiring it.
 * What happens if the provider is down is said where it's decided: beside
 * the button and in the confirm. Setting a provider up is on its own page;
 * who is linked, and the one-time links, are on Members.
 */
export function RequireSso({
  data,
  setData,
  load,
  selfHosted,
  everyone,
  microsoftAvailable = true,
}: {
  data: SignInSettings;
  setData: (d: SignInSettings) => void;
  load: () => void;
  selfHosted: boolean;
  everyone: string;
  /** The install has Microsoft's app registration, so a tenant can be added. */
  microsoftAvailable?: boolean;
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
  const org = selfHosted ? "the organization" : "this team";

  // The provider whose checklist shows: the person's pick, else the readiest one.
  const [picked, setPicked] = useState<SsoProvider | null>(null);
  const readiest = [...options].sort((a, b) => openSteps(a, selfHosted, microsoftAvailable) - openSteps(b, selfHosted, microsoftAvailable))[0] ?? null;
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
                {since && <span className="text-sm text-fg-muted">since {since}</span>}
              </>
            ) : (
              <>
                <StatusPill tone="neutral">Off</StatusPill>
                <span className="text-sm text-fg-muted">People sign in any way this CoderHelm offers.</span>
              </>
            )}
          </div>
          {inUse && !inUse.is_owner && (
            <p className="text-sm text-fg-muted" data-testid="require-sso-off-reason">
              Only the owner can stop requiring it.
            </p>
          )}
          {inUse && (
            <p className="max-w-prose text-sm text-fg-muted" data-testid="sso-recovery">
              {recoveryLine(inUse.name, selfHosted)}{" "}
              <a href={SSO_DOCS_URL} target="_blank" rel="noreferrer" className={linkButton}>
                Learn more
                <span className="sr-only"> about requiring single sign-on (opens in a new tab)</span>
              </a>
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
        <div className="space-y-3 px-4 py-4">
          <fieldset className="min-w-0">
            <legend className="sr-only">Provider</legend>
            <div role="radiogroup" aria-label="Provider" className="grid gap-2 sm:grid-cols-2">
              {options.map((o) => {
                const on = o.provider === chosen.provider;
                const left = openSteps(o, selfHosted, microsoftAvailable);
                return (
                  <button
                    key={o.provider}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(o.provider)}
                    data-testid={`sso-choose-${o.provider}`}
                    className={`flex min-h-12 min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors motion-reduce:transition-none ${focusRing} ${
                      on ? "border-fg-muted bg-hover" : "border-line hover:border-line-emphasis hover:bg-hover"
                    }`}
                  >
                    <ProviderMark provider={o.provider} />
                    <span className="min-w-0 flex-1 text-sm font-medium text-fg">{o.name}</span>
                    <span className={`flex shrink-0 items-center gap-1.5 text-xs ${left === 0 ? "text-good" : "text-fg-muted"}`}>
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
            microsoftAvailable={microsoftAvailable}
            onRequire={() => setConfirming(chosen)}
          />
        </div>
      )}

      {inUse && (
        <div className="min-w-0 space-y-1 px-4 py-3 text-sm" data-testid={`sso-unlinked-${inUse.provider}`}>
          <p className="text-fg-muted">
            {inUse.unlinked.length === 0 ? (
              `Everyone has linked ${inUse.name}.`
            ) : (
              <>
                {peopleHavent(inUse.unlinked.length)} linked {inUse.name}, so they can&apos;t sign in.{" "}
                <Link href={`${SIGN_IN_PAGES.members}?provider=${inUse.provider}`} className={linkButton} data-testid="unlinked-see-all">
                  Give them one-time links in Members
                </Link>
              </>
            )}
          </p>
          {inUse.keys_unread && (
            <p className="text-warn" data-testid="keys-unread">
              CoderHelm couldn&apos;t read the team&apos;s keys, so it can&apos;t say which are suspended. Try again in a minute.
            </p>
          )}
          {!inUse.keys_unread && (inUse.suspended_keys ?? []).length > 0 && (
            <p className="text-warn" data-testid={`suspended-keys-${inUse.provider}`}>
              Suspended now: {(inUse.suspended_keys ?? []).map((k) => k.name).join(", ")}
            </p>
          )}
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

/** The chosen provider's checklist and the Require button, with why it can't be pressed yet. */
function ChosenProvider({
  o,
  selfHosted,
  org,
  selfEmail,
  teamId,
  saving,
  microsoftAvailable,
  onRequire,
}: {
  o: SsoOption;
  selfHosted: boolean;
  org: string;
  selfEmail: string;
  teamId: string;
  saving: boolean;
  microsoftAvailable: boolean;
  onRequire: () => void;
}) {
  // The same state the provider's row on the overview shows.
  const { available, on } = providerStatus(o, selfHosted, microsoftAvailable);
  // Each step links to the part of the provider's own page that does it.
  const page = providerPage(o.provider);
  // Without an Entra app to sign in through, the first step is adding one.
  const setupHref = `${page}#${!available ? "app-setup" : o.set_up ? "turn-on" : "setup"}`;
  const left = openSteps(o, selfHosted, microsoftAvailable);
  const total = selfHosted ? 3 : 4;
  const ready = o.ready && available;
  const keys = o.suspended_keys ?? [];
  const reason = !o.is_owner
    ? "Only the owner can turn this on."
    : left > 0
      ? `Finish the ${left === 1 ? "step" : `${left} steps`} first.`
      : "";

  return (
    <div className="space-y-3" data-testid={`sso-option-${o.provider}`}>
      <Checks allDone={left === 0} done={total - left} total={total} provider={o.provider} name={o.name}>
          <Need ok={o.is_owner} testId={`need-owner-${o.provider}`} title="You're the owner">
            {o.is_owner ? null : "Only the owner can turn single sign-on on or off. Ask them to do it here."}
          </Need>
          <Need ok={on} testId={`need-on-${o.provider}`} title={`${o.name} is set up and turned on for ${org}`}>
            {on ? null : (
              <span className="flex flex-wrap items-baseline gap-x-2">
                {!available && <span className="text-fg-muted">Add your Microsoft Entra app first.</span>}
                <Link href={setupHref} className={linkButton} data-testid={`go-setup-${o.provider}`}>
                  {!available ? "Add the app" : o.set_up ? `Turn on ${o.name} sign-in` : `Set up ${o.name}`}
                </Link>
              </span>
            )}
          </Need>
          {!selfHosted && (
            <Need ok={o.domains_verified} testId={`need-domains-${o.provider}`} title={`Every email domain of the ${o.name} setup is verified`}>
              {o.domains_verified ? null : (
                <Link href={`${page}#domains`} className={linkButton} data-testid={`go-domains-${o.provider}`}>
                  Verify the domains in DNS
                </Link>
              )}
            </Need>
          )}
          <Need ok={o.session_from_provider} testId={`need-session-${o.provider}`} title={`You're signed in with ${o.name}, as the account you linked`}>
            {o.session_from_provider ? null : !on ? (
              <span className="text-fg-muted">Once {o.name} is on, sign in with it so you know it works for you.</span>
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
              <span className="text-fg-muted">Sign in with {o.name} so you know it works for you.</span>
            )}
          </Need>
      </Checks>

      <div className="space-y-1 text-sm" data-testid={`sso-unlinked-${o.provider}`}>
        <p className="text-fg-muted" data-testid={`sso-impact-${o.provider}`}>
          {o.unlinked.length === 0 ? `Everyone has linked ${o.name}.` : `${peopleHavent(o.unlinked.length)} linked ${o.name} yet.`}
          {o.keys_unread ? null : keys.length > 0 ? ` ${keys.length} ${keys.length === 1 ? "key" : "keys"} would be suspended.` : null}{" "}
          {o.unlinked.length > 0 && (
            <Link href={`${SIGN_IN_PAGES.members}?provider=${o.provider}`} className={linkButton} data-testid="unlinked-see-all">
              See who
            </Link>
          )}
        </p>
        {o.keys_unread && (
          <p className="text-warn" data-testid="keys-unread">
            CoderHelm couldn&apos;t read the team&apos;s keys, so it can&apos;t say which would be suspended. Try again in a minute.
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onRequire}
          disabled={saving || !ready}
          aria-describedby={reason ? `require-sso-reason-${o.provider}` : undefined}
          className={`${buttonClass("primary")} ${fullWidthOnPhone}`}
          data-testid={`require-sso-${o.provider}`}
        >
          Require {o.name}
        </button>
        {!ready && (
          <p id={`require-sso-reason-${o.provider}`} className="text-sm text-fg-muted" data-testid="require-sso-reason">
            {reason || `${o.name} isn't ready yet. Reload the page and try again.`}
          </p>
        )}
      </div>
      <p className="max-w-prose text-sm text-fg-muted" data-testid={`sso-recovery-${o.provider}`}>
        {recoveryLine(o.name, selfHosted)}{" "}
        <a href={SSO_DOCS_URL} target="_blank" rel="noreferrer" className={linkButton}>
          Learn more
          <span className="sr-only"> about requiring single sign-on (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}

/**
 * What turning it on needs. While any step is open the list shows, each with
 * how to do it; once every step is done it folds to one line.
 */
function Checks({ allDone, done, total, provider, name, children }: { allDone: boolean; done: number; total: number; provider: string; name: string; children: ReactNode }) {
  if (allDone) {
    return (
      <details className="group min-w-0 text-sm" data-testid={`sso-checks-${provider}`}>
        <summary className={`flex cursor-pointer list-none items-center gap-2 rounded text-fg [&::-webkit-details-marker]:hidden ${focusRing}`}>
          <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-solid text-fg-inverse">
            <span className="scale-75">
              <CheckIcon />
            </span>
          </span>
          <span data-testid={`sso-checks-summary-${provider}`}>
            Ready: {done} of {total} checks
          </span>
          <span className="text-fg-muted group-open:hidden">Show</span>
          <span className="hidden text-fg-muted group-open:inline">Hide</span>
        </summary>
        <ol className="mt-3 space-y-3">{children}</ol>
      </details>
    );
  }
  return (
    <div className="min-w-0" data-testid={`sso-checks-${provider}`}>
      <h3 className="text-sm font-medium text-fg">
        Before you require {name}: {done} of {total} done
      </h3>
      <ol className="mt-2 space-y-3">{children}</ol>
    </div>
  );
}

/** One thing turning it on needs: a check when done, else what to do. */
function Need({ ok, testId, title, children }: { ok: boolean; testId: string; title: string; children?: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-3" data-testid={testId} data-ok={ok ? "yes" : "no"}>
      {ok ? (
        <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-solid text-fg-inverse">
          <span className="scale-75">
            <CheckIcon />
          </span>
        </span>
      ) : (
        <span aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-line-emphasis" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className={ok ? "text-fg-muted" : "text-fg"}>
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
        <Consequence title={`If ${o.name} is down`} testId="consequence-recovery">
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
        <p className="font-medium text-fg">{title}</p>
        <p className="text-fg-secondary">{children}</p>
      </div>
    </li>
  );
}
