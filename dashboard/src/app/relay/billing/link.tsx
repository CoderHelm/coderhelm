"use client";

/**
 * The link page (spec 8.3 step 3, 16.9): which hosted team pays for a
 * self-hosted install's relay. The install is shown first and plainly (its
 * address, CloudFront address, registration date and linked GitHub
 * organizations) so nobody links an install they don't run; then the team,
 * then the code the install shows. A team on Team includes the install at no
 * charge; a Free team goes on to pay for it.
 */

import Link from "next/link";
import { forgetKept } from "@/lib/kept";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { billingDate } from "@/lib/billing";
import { API_ERRORS } from "@/lib/billing-copy";
import { rememberLinked, relayApi, type RelayLinkView, type RelayTeamChoice } from "@/lib/relay-billing";
import { stayOn } from "@/lib/team-changed";
import type { Me } from "@/hooks/use-can";
import { SmallSpinner } from "@/components/billing/order-summary";
import { SuccessCheck } from "@/components/billing/success-check";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Chip, ListError } from "@/components/list";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { Field } from "@/components/settings";
import { buttonClass, focusRing, fullWidthOnPhone } from "@/components/ui";
import { Fact, RelaySkeleton } from "./parts";

const GONE =
  "This link has expired or was used. Start again from the install: Settings, System, Hybrid, then Set up billing.";

type Phase =
  | { kind: "loading" }
  | { kind: "gone" }
  | { kind: "error"; message: string }
  | { kind: "ready"; view: RelayLinkView }
  | { kind: "included"; address: string; team: string };

export function LinkInstall({ token, me }: { token: string; me: Me }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [team, setTeam] = useState("");
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; field?: "code" | "address" } | null>(null);
  const [tried, setTried] = useState(false);

  const load = async () => {
    setPhase({ kind: "loading" });
    try {
      const view = await relayApi.view(token);
      setPhase({ kind: "ready", view });
      // The team the person is on, when it can pay; else the first that can.
      const first = view.teams.find((t) => t.id === me.team_id && t.can_manage) ?? view.teams.find((t) => t.can_manage) ?? view.teams[0];
      setTeam((cur) => cur || first?.id || "");
    } catch (e) {
      if (e instanceof ApiError && (e.status === 410 || e.code === "link_gone")) setPhase({ kind: "gone" });
      else setPhase({ kind: "error", message: e instanceof Error ? e.message : "The request failed." });
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const view = phase.kind === "ready" ? phase.view : null;
  const chosen = useMemo(() => view?.teams.find((t) => t.id === team) ?? null, [view, team]);
  const digits = code.replace(/\D/g, "");
  const needsAddress = !!chosen && !chosen.shares_github_org;
  const codeError = digits.length === 6 ? null : "Enter the 6-digit code the install shows.";
  const addressError = !needsAddress || typed.trim() ? null : "Type the install's address to continue.";

  if (phase.kind === "loading") return <RelaySkeleton />;
  if (phase.kind === "gone") {
    return (
      <Page>
        <PageHeader title="Link a self-hosted install" />
        <div className="mt-6 max-w-xl" data-testid="relay-link-gone">
          <EmptyState title="This link has run out">{GONE}</EmptyState>
        </div>
      </Page>
    );
  }
  if (phase.kind === "error") {
    return (
      <Page>
        <PageHeader title="Link a self-hosted install" />
        <div className="mt-6 max-w-xl">
          <ListError title="Couldn't load this link" onRetry={() => void load()}>
            {phase.message}
          </ListError>
        </div>
      </Page>
    );
  }
  if (phase.kind === "included") return <Included address={phase.address} team={phase.team} />;
  if (!view) return null;

  const submit = async (retried = false): Promise<void> => {
    setTried(true);
    if (!chosen || codeError || addressError || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await relayApi.link(token, {
        team_id: chosen.id,
        code: digits,
        ...(needsAddress ? { confirm_address: typed.trim() } : {}),
      });
      rememberLinked(r.install_id, view.install.address);
      if (r.included || !r.checkout_path) {
        setPhase({ kind: "included", address: view.install.address, team: chosen.name });
        return;
      }
      router.push(r.checkout_path);
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      const body = err?.body ?? {};
      if (err?.code === "switch_team" && !retried) {
        // The session moves to the chosen team, then the same request again.
        try {
          const to = typeof body.team_id === "string" ? body.team_id : chosen.id;
          await api.switchTeam(to);
          stayOn(me.user_id, to);
          forgetKept();
          setBusy(false);
          return submit(true);
        } catch {
          setProblem({ text: `We couldn't switch to ${chosen.name}. Reload the page and try again.` });
        }
      } else if (err?.code === "wrong_code") {
        const left = typeof body.tries_left === "number" ? body.tries_left : null;
        if (left === 0) setPhase({ kind: "gone" });
        else {
          setProblem({
            text: `That code doesn't match the one the install shows.${left !== null ? ` ${left} ${left === 1 ? "try" : "tries"} left.` : ""}`,
            field: "code",
          });
          document.getElementById("relay-code")?.focus();
        }
      } else if (err?.status === 410 || err?.code === "link_gone") {
        setPhase({ kind: "gone" });
      } else if (err?.code === "confirm_address") {
        setProblem({ text: "That isn't this install's address. Type it exactly as shown above.", field: "address" });
      } else if (err?.code === "paid_by_another_team") {
        setProblem({ text: "Another team already pays for this install. An admin of that team stops paying for it first, on that team's Billing page." });
      } else if (err?.code === "billing_forbidden" || err?.status === 403) {
        setProblem({ text: `${API_ERRORS.billing_forbidden} You can't link it to ${chosen.name}.` });
      } else if (err?.status === 429 || err?.code === "rate_limited") {
        setProblem({ text: "Too many tries. Wait an hour, or start again from the install." });
      } else {
        setProblem({ text: "Something went wrong on our side. Nothing changed. Try again in a moment." });
      }
    } finally {
      setBusy(false);
    }
  };

  const i = view.install;
  const free = chosen && chosen.plan !== "team";
  return (
    <Page>
      <PageHeader
        title="Link a self-hosted install"
        lead="Choose the CoderHelm team that pays for this install's use of CoderHelm's relay, then type the code the install shows."
      />
      <div className="mt-6 max-w-3xl">
        <section aria-labelledby="install-heading" className={`${cardClass} p-5`} data-testid="relay-install">
          <p className="text-xs text-fg-muted">The install</p>
          <h2 id="install-heading" className="mt-0.5 text-lg font-semibold text-fg-strong [overflow-wrap:anywhere]">
            {i.address}
          </h2>
          <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            <Fact term="CloudFront address">{i.cloudfront || "Not known"}</Fact>
            <Fact term="Registered with CoderHelm">{i.registered_at ? billingDate(i.registered_at) : "Not known"}</Fact>
            <Fact term="Release">{i.version || "Not known"}</Fact>
            <Fact term="GitHub organizations linked to it">
              {i.github_orgs.length ? (
                <span className="flex flex-wrap gap-1.5 pt-0.5" data-testid="relay-install-orgs">
                  {i.github_orgs.map((o) => (
                    <Chip key={o} tone="neutral">
                      {o}
                    </Chip>
                  ))}
                </span>
              ) : (
                "None"
              )}
            </Fact>
          </dl>
        </section>

        <Section title="Team that pays" id="team" description="Only teams where you can manage billing can pay for it.">
          {view.teams.length === 0 ? (
            <EmptyState title="You aren't on a team yet">Sign in with the account you use for your team, then open the link again from the install.</EmptyState>
          ) : (
            <div role="radiogroup" aria-labelledby="team-heading" className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="relay-teams">
              {view.teams.map((t) => (
                <TeamOption key={t.id} t={t} checked={t.id === team} disabled={busy} onChoose={() => setTeam(t.id)} />
              ))}
            </div>
          )}
        </Section>

        {needsAddress && (
          <div className="mt-6 space-y-3" data-testid="relay-no-shared-org">
            <Callout variant="error" title="This install isn't connected to any GitHub organization your team uses">
              <p>Only continue if you run it. Type its address to show it is yours.</p>
            </Callout>
            <Field
              id="relay-confirm-address"
              label="The install's address"
              mono
              placeholder={i.address}
              value={typed}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
              error={tried && addressError ? addressError : problem?.field === "address" ? problem.text : undefined}
              autoComplete="off"
              spellCheck={false}
              controlClassName="sm:w-96"
            />
          </div>
        )}

        <Section title="Confirmation code" id="code">
          <Field
            id="relay-code"
            label="Code from the install"
            help="The 6-digit code on the install's Settings, System, Hybrid."
            value={code}
            disabled={busy}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
            error={tried && codeError ? codeError : problem?.field === "code" ? problem.text : undefined}
            controlClassName="font-mono text-base tracking-wide sm:w-40"
          />
        </Section>

        <div className="mt-8 space-y-3" data-testid="relay-link-footer">
          {chosen && (
            <p className="text-sm text-fg-secondary" data-testid="relay-link-what">
              {free ? (
                <>
                  Relay for <span className="font-medium text-fg">{i.address}</span>: $19 a month, or $190 a year, plus tax where it applies. You pay on the next step.
                </>
              ) : (
                <>Included with your Team plan. {chosen.name} pays nothing more for it.</>
              )}
            </p>
          )}
          {problem && !problem.field && (
            <Callout variant="error" testId="relay-link-problem">
              <p>{problem.text}</p>
            </Callout>
          )}
          <button
            type="button"
            data-testid="relay-link-submit"
            disabled={busy || !chosen || !chosen.can_manage}
            onClick={() => void submit()}
            className={`${buttonClass("primary", "md")} ${fullWidthOnPhone} gap-2`}
          >
            {busy && <SmallSpinner />}
            {free ? "Continue to payment" : "Link install"}
          </button>
        </div>
      </div>
    </Page>
  );
}

function TeamOption({ t, checked, disabled, onChoose }: { t: RelayTeamChoice; checked: boolean; disabled: boolean; onChoose: () => void }) {
  const id = `relay-team-${t.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <label
      htmlFor={id}
      className={`flex min-h-11 cursor-pointer items-start gap-3 px-4 py-3 ${checked ? "bg-hover" : ""} ${!t.can_manage ? "cursor-not-allowed" : ""}`}
      data-testid="relay-team"
      data-team={t.id}
    >
      <input
        id={id}
        type="radio"
        name="relay-team"
        checked={checked}
        disabled={disabled || !t.can_manage}
        onChange={onChoose}
        className={`mt-1 h-4 w-4 shrink-0 accent-good-solid ${focusRing}`}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={`text-sm font-medium ${t.can_manage ? "text-fg" : "text-fg-muted"}`}>{t.name}</span>
          <Chip tone={t.plan === "team" ? "info" : "neutral"}>{t.plan === "team" ? "Team" : "Free"}</Chip>
        </span>
        <span className="mt-0.5 block text-sm text-fg-muted">
          {t.can_manage ? "You can manage its billing." : "You can't manage its billing. Ask an owner or admin of it."}{" "}
          {t.shares_github_org ? "Uses a GitHub organization linked to this install." : "No GitHub organization in common with this install."}
        </span>
      </span>
    </label>
  );
}

function Included({ address, team }: { address: string; team: string }) {
  return (
    <Page>
      <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center" data-testid="relay-included">
        <SuccessCheck />
        <h2 className="mt-5 text-xl font-semibold text-fg-strong">Linked</h2>
        <p className="mt-2 text-sm text-fg-secondary">
          {address} is included with {team}&apos;s Team plan. The install shows it within a few minutes.
        </p>
        <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Link href="/settings/billing" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`}>
            Go to billing
          </Link>
          <Link href="/" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`}>
            Back to work
          </Link>
        </div>
      </div>
    </Page>
  );
}
