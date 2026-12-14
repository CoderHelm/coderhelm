"use client";

/**
 * Settings, Billing (`/settings/billing`, spec 16.3): the team's plan, this
 * month's Free usage, the card, the billing details, the invoices and the
 * relay installs it pays for, in one calm column.
 *
 * Like every billing page it exists only where billing does (hosted, a
 * billing config, live or a platform admin testing it); anywhere else it is
 * the app's Page not found, except a self-hosted install, which is told it
 * has nothing to bill. People who can see the plan but not manage billing
 * see the plan, the usage and who manages it, nothing about money.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import NotFound from "@/app/not-found";
import { CardDialog } from "@/components/billing/card-dialog";
import { SmallSpinner } from "@/components/billing/order-summary";
import { CardBrandMark } from "@/components/card-brands";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { MoreMenu } from "@/components/list/list";
import { OwnTitle, Page, PageHeader, Section, cardClass } from "@/components/page";
import { useToast } from "@/components/toast";
import { buttonClass, fullWidthOnPhone, linkButton } from "@/components/ui";
import { useCan, type Me } from "@/hooks/use-can";
import { api } from "@/lib/api";
import { attemptKey, billingApi, billingDate, money, price, useBillingAccess, type BillingConfig, type BillingSummary } from "@/lib/billing";
import { isSelfHosted, siteUrl } from "@/lib/runtime-config";
import {
  billingChanged,
  cardHealth,
  cardName,
  installName,
  managerNames,
  monthlyLimits,
  planChip,
  planPrice,
  planStatus,
  resetWhen,
  STALE_COPY,
  teamBillingApi,
  type BillingUsage,
} from "@/lib/billing-team";
import { CancelDialog, IntervalDialog, PayDialog, StopDialog, refusal } from "./dialogs";
import { DetailsCard } from "./details";
import { Invoices } from "./invoices";
import { Block, Chip, Initials, Meter } from "./parts";

export default function BillingPage() {
  return (
    <Suspense fallback={<BillingSkeleton />}>
      <Billing />
    </Suspense>
  );
}

function Billing() {
  const { ready, me } = useCan();
  const access = useBillingAccess(me, ready);
  if (isSelfHosted()) return <SelfHosted />;
  if (access.kind === "loading") return <BillingSkeleton />;
  if (access.kind === "hidden" || !me) return <Hidden />;
  return <ForTeam me={me} config={access.config} />;
}

type Dialog = null | "cancel" | "annual" | "monthly" | "stop" | "card" | "pay" | "confirm" | "pay-card";

function ForTeam({ me, config }: { me: Me; config: BillingConfig }) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [usage, setUsage] = useState<BillingUsage | null>(null);
  const [degraded, setDegraded] = useState(false);
  const [team, setTeam] = useState("");
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<null | "resume" | "unschedule" | "remove">(null);
  const [flash, setFlash] = useState(false);
  const handled = useRef(false);

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([billingApi.summary(), api.listTeams().catch(() => ({ teams: [] as { org: string; current: boolean }[] }))])
      .then(([s, t]) => {
        setTeam(t.teams.find((x) => x.current)?.org ?? "");
        setSummary(s);
      })
      .catch(() => setFailed(true));
    teamBillingApi.usage().then(setUsage, () => setUsage(null));
    teamBillingApi.status().then((r) => setDegraded(r.stripe === "degraded"), () => {});
  }, []);
  useEffect(load, [load]);

  const stale = useCallback(() => {
    toast(STALE_COPY);
    billingApi.summary().then(setSummary).catch(() => {});
    billingChanged();
  }, [toast]);
  const done = useCallback((s: BillingSummary) => {
    setSummary(s);
    teamBillingApi.usage().then(setUsage, () => {});
  }, []);

  // Links from banners and emails: ?pay=<invoice>, ?confirm=<invoice>, ?keep=1.
  useEffect(() => {
    if (!summary || handled.current) return;
    const pay = params.get("pay");
    const conf = params.get("confirm");
    const keep = params.get("keep");
    if (!pay && !conf && !keep) return;
    handled.current = true;
    if (summary.can_manage && summary.open_invoice && (pay === summary.open_invoice.id || conf === summary.open_invoice.id)) setDialog(conf ? "confirm" : "pay");
    if (keep) window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid="plan-keep"]')?.focus(), 50);
    router.replace("/settings/billing");
  }, [summary, params, router]);

  if (failed) {
    return (
      <Page>
        <PageHeader title="Billing" />
        <div className="mt-6 max-w-3xl">
          <div className={`${cardClass} p-5`} data-testid="billing-error">
            <Callout
              variant="error"
              title="We couldn't load billing."
              actions={
                <button type="button" className={buttonClass("secondary", "sm")} onClick={load}>
                  Try again
                </button>
              }
            >
              <p>Your plan isn&apos;t affected.</p>
            </Callout>
          </div>
        </div>
      </Page>
    );
  }
  if (!summary) return <BillingSkeleton />;
  if (summary.internal || summary.state === "internal") {
    return (
      <Page>
        <PageHeader title="Billing" />
        <div className="mt-6 max-w-3xl">
          <EmptyState title="This team is internal" testId="billing-internal">
            It isn&apos;t billed and has no limits.
          </EmptyState>
        </div>
      </Page>
    );
  }

  const manage = summary.can_manage;
  const resume = async () => {
    setBusy("resume");
    try {
      const s = await teamBillingApi.resume(attemptKey(), summary.version);
      done(s);
      billingChanged();
      toast(`Team will keep renewing${s.current_period_end ? ` on ${billingDate(s.current_period_end)}` : ""}.`);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") stale();
      else toast(why.text, "error");
    } finally {
      setBusy(null);
    }
  };
  const unschedule = async () => {
    setBusy("unschedule");
    try {
      const s = await teamBillingApi.unschedule(attemptKey(), summary.version);
      done(s);
      billingChanged();
      toast("Team stays annual.");
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") stale();
      else toast(why.text, "error");
    } finally {
      setBusy(null);
    }
  };
  const removeCard = async () => {
    const ok = await confirm({ title: "Remove this card?", message: "Nothing is charged to it from now on. You'll add a card again when you upgrade.", confirmLabel: "Remove card", destructive: true });
    if (!ok) return;
    setBusy("remove");
    try {
      const s = await teamBillingApi.removeCard(attemptKey(), summary.version);
      done(s);
      billingChanged();
      toast("Card removed.");
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") stale();
      else toast(why.code === "card_needed" ? "Add another card before removing this one." : why.text, "error");
    } finally {
      setBusy(null);
    }
  };
  const common = { summary, config, onDone: done, onStale: stale };

  return (
    <Page>
      <PageHeader title="Billing" />
      <div className="mt-6 max-w-3xl">
        {degraded && (
          <p className="mb-3 text-sm text-fg-muted" role="status" data-testid="billing-degraded">
            Payments are slow right now. Your plan isn&apos;t affected.
          </p>
        )}
        <PlanCard
          summary={summary}
          config={config}
          team={team}
          me={me}
          busy={busy}
          onDialog={setDialog}
          onResume={() => void resume()}
          onUnschedule={() => void unschedule()}
        />

        {!manage && <Managers summary={summary} />}

        <Section title="Usage this month" id="usage">
          <Usage usage={usage} plan={summary.plan === "team" ? "team" : "free"} manage={manage} />
        </Section>

        {manage && (
          <>
            <Section title="Payment method" id="payment">
              <PaymentCard summary={summary} flash={flash} busy={busy === "remove"} onReplace={() => setDialog(summary.open_invoice ? "pay-card" : "card")} onRemove={() => void removeCard()} />
            </Section>
            <Section title="Billing details" id="details">
              <DetailsCard summary={summary} onDone={done} onStale={stale} />
            </Section>
            <Section
              title="Invoices"
              id="invoices"
              actions={summary.plan === "team" || summary.default_pm || summary.open_invoice ? <ArchiveButton summary={summary} /> : undefined}
            >
              <Invoices
                summary={summary}
                onStale={stale}
                onPay={(id, another) => {
                  if (summary.open_invoice?.id !== id) return;
                  setDialog(another ? "pay-card" : "pay");
                }}
              />
            </Section>
            {(summary.relay_installs?.length ?? 0) > 0 && (
              <Section title="Relay installs" id="relay" description="Self-hosted installs that use CoderHelm's hosted address, GitHub App, Jira app or email, billed to this team.">
                <RelayInstalls summary={summary} config={config} onDone={done} onStale={stale} />
              </Section>
            )}
            <p className="mt-10 text-xs text-fg-muted" data-testid="billing-footer">
              Questions about a charge?{" "}
              <Link href="/support" className={linkButton}>
                Contact support
              </Link>
              . Refunds: annual plans within 14 days of a charge.{" "}
              {siteUrl() && (
                <a href={`${siteUrl()}/terms`} target="_blank" rel="noreferrer" className={linkButton}>
                  Terms
                </a>
              )}
            </p>

            <CancelDialog
              {...common}
              open={dialog === "cancel"}
              onOpenChange={(v) => setDialog(v ? "cancel" : null)}
              usage={usage}
              team={team}
              onSwitchToAnnual={() => setDialog("annual")}
            />
            <IntervalDialog {...common} open={dialog === "annual" || dialog === "monthly"} onOpenChange={(v) => !v && setDialog(null)} to={dialog === "monthly" ? "month" : "year"} />
            <StopDialog summary={summary} onDone={done} onStale={stale} open={dialog === "stop"} onOpenChange={(v) => !v && setDialog(null)} />
            <PayDialog {...common} open={dialog === "pay" || dialog === "confirm"} confirm={dialog === "confirm"} onOpenChange={(v) => !v && setDialog(null)} />
            <CardDialog
              open={dialog === "card" || dialog === "pay-card"}
              onOpenChange={(v) => !v && setDialog(null)}
              config={config}
              summary={summary}
              pay={dialog === "pay-card" && summary.open_invoice ? { invoiceId: summary.open_invoice.id, amount: summary.open_invoice.amount_due } : undefined}
              onDone={(s) => {
                done(s);
                billingChanged();
                setFlash(true);
                window.setTimeout(() => setFlash(false), 600);
              }}
            />
          </>
        )}
      </div>
    </Page>
  );
}

// ── The plan card ───────────────────────────────────────────────────────────

function PlanCard({
  summary: s,
  config,
  team,
  me,
  busy,
  onDialog,
  onResume,
  onUnschedule,
}: {
  summary: BillingSummary;
  config: BillingConfig;
  team: string;
  me: Me;
  busy: null | "resume" | "unschedule" | "remove";
  onDialog: (d: Dialog) => void;
  onResume: () => void;
  onUnschedule: () => void;
}) {
  const manage = s.can_manage;
  const team_ = s.plan === "team" && ["active", "canceling", "past_due"].includes(s.state);
  const name = team_ || s.state === "restricted" ? "Team" : s.state === "disputed" ? "Team" : "Free";
  const chip = planChip(s);
  const p = planPrice(s, config);
  const owed = s.open_invoice ? money(s.open_invoice.amount_due) : null;
  const lockedBy = s.checkout_lock_by && s.checkout_lock_by !== me.name && s.checkout_lock_by !== me.email ? s.checkout_lock_by : null;
  const menu: { label: string; onSelect: () => void; danger?: boolean }[] = [];
  if (manage && s.state === "active" && s.interval === "year" && s.scheduled_interval !== "month") menu.push({ label: "Switch to monthly", onSelect: () => onDialog("monthly") });
  if (manage && s.state === "active") menu.push({ label: "Cancel plan", onSelect: () => onDialog("cancel"), danger: true });
  if (manage && (s.state === "past_due" || s.state === "restricted")) menu.push({ label: "Stop paying for Team", onSelect: () => onDialog("stop"), danger: true });

  let actions: React.ReactNode = null;
  if (manage) {
    if (s.state === "free") {
      actions = (
        <Link href="/settings/billing/upgrade" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`} data-testid="plan-upgrade">
          Upgrade to Team
        </Link>
      );
    } else if (s.state === "checkout_pending") {
      actions = (
        <Link href="/settings/billing/upgrade" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`} data-testid="plan-finish">
          Finish payment
        </Link>
      );
    } else if (s.state === "canceling") {
      actions = (
        <button type="button" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone} gap-2`} onClick={onResume} disabled={busy === "resume"} data-testid="plan-keep">
          {busy === "resume" && <SmallSpinner />}
          Keep Team
        </button>
      );
    } else if (s.state === "past_due") {
      const auth = s.open_invoice?.last_error?.message_key?.startsWith("authentication_required");
      actions = (
        <>
          <button type="button" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`} onClick={() => onDialog("pay-card")} data-testid="plan-update-card">
            Update card
          </button>
          <button type="button" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`} onClick={() => onDialog(auth ? "confirm" : "pay")} data-testid="plan-pay">
            {auth ? "Confirm payment" : "Pay now"}
          </button>
        </>
      );
    } else if (s.state === "restricted") {
      actions = (
        <button type="button" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`} onClick={() => onDialog("pay")} data-testid="plan-restore">
          {owed ? `Pay ${owed} and restore Team` : "Restore Team"}
        </button>
      );
    } else if (s.state === "disputed") {
      actions = (
        <Link href="/support" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`} data-testid="plan-support">
          Contact support
        </Link>
      );
    } else if (s.state === "active" && s.interval !== "year") {
      actions = (
        <span className="flex flex-col items-stretch gap-1 sm:items-end">
          <button type="button" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`} onClick={() => onDialog("annual")} data-testid="plan-annual">
            Switch to annual
          </button>
          <span className="text-center text-xs text-good sm:text-right">Save 20%</span>
        </span>
      );
    } else if (s.state === "active" && s.scheduled_interval === "month") {
      actions = (
        <button type="button" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone} gap-2`} onClick={onUnschedule} disabled={busy === "unschedule"} data-testid="plan-keep-annual">
          {busy === "unschedule" && <SmallSpinner />}
          Keep annual
        </button>
      );
    }
  }
  const showPrice = manage && s.state !== "disputed" && s.state !== "restricted";
  const included =
    name === "Team" ? "Unlimited repositories, runs and reviews. Priority support. Relay included for linked installs." : "Team adds unlimited repositories, runs and reviews, and priority support.";
  const status = manage
    ? planStatus(s, config, team)
    : s.state === "restricted"
      ? `Team is paused for a billing problem. ${managerNames(s)} can fix it.`
      : s.state === "canceling" && s.current_period_end
        ? `Ends ${billingDate(s.current_period_end)}. After that, the Free plan.`
        : name === "Team"
          ? s.current_period_end
            ? `Renews ${billingDate(s.current_period_end)}.`
            : "Team is active for everyone on the team."
          : "2 repositories, 25 runs and 100 pull request reviews a month, with every feature.";

  return (
    <section aria-labelledby="plan-name" className={`${cardClass} grid grid-cols-1 gap-x-6 p-5 sm:grid-cols-[minmax(0,1fr)_auto]`} data-testid="plan-card" data-state={s.state}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="plan-name" className="text-lg font-semibold text-fg-strong" data-testid="plan-name">
            {name}
          </h2>
          {chip && (
            <Chip tone={chip.tone} testId="plan-chip">
              {chip.label}
            </Chip>
          )}
          {s.plan === "team" && s.interval && name === "Team" && <span className="text-sm text-fg-muted">{s.interval === "year" ? "Annual" : "Monthly"}</span>}
        </div>
        {showPrice && (
          <p className="mt-2 flex items-baseline gap-1" data-testid="plan-price">
            <span className="text-3xl font-semibold text-numeric text-fg-strong">{p.amount}</span>
            <span className="text-sm text-fg-muted">{p.per}</span>
          </p>
        )}
        {showPrice && p.under && <p className="text-sm text-fg-muted">{p.under}</p>}
      </div>
      {/* One set of actions: beside the plan's name from sm: up, under everything on a phone. */}
      {(actions || menu.length > 0) && (
        <div className="order-last mt-4 flex flex-col gap-2 sm:order-none sm:col-start-2 sm:row-start-1 sm:mt-0 sm:flex-row sm:items-start" data-testid="plan-actions">
          {actions}
          {menu.length > 0 && (
            <>
              <span className="hidden sm:inline-flex">
                <MoreMenu compact buttonLabel="More plan actions" items={menu} />
              </span>
              {menu.map((m) => (
                <button key={m.label} type="button" className={`${buttonClass(m.danger ? "danger" : "secondary", "md")} ${fullWidthOnPhone} sm:hidden`} onClick={m.onSelect}>
                  {m.label}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      <div className="min-w-0 sm:col-span-2">
        <p className="mt-3 text-body text-fg-secondary" data-testid="plan-status">
          {status}
        </p>
        <p className="mt-1 text-sm text-fg-muted">{included}</p>
        {manage && lockedBy && s.state === "free" && <p className="mt-2 text-sm text-fg-secondary">{lockedBy} is upgrading right now.</p>}
        {manage && s.state === "canceling" && (
          <p className="mt-2 text-sm text-fg-muted" data-testid="plan-undo-line">
            Changed your mind? Keep Team any time before {s.current_period_end ? billingDate(s.current_period_end) : "then"}.
          </p>
        )}
      </div>
    </section>
  );
}

/** For people who can see the plan but not manage billing: who does (spec 16.10). */
function Managers({ summary }: { summary: BillingSummary }) {
  const names = summary.managers.map((m) => m.name).filter(Boolean);
  const list = names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return (
    <div className={`${cardClass} mt-4 flex items-center gap-3`} data-testid="billing-managers">
      {names.length > 0 && <Initials names={names} />}
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{list ? `Billing is managed by ${list}.` : "Billing is managed by your team's owners and admins."}</p>
        <p className="text-sm text-fg-muted">{summary.plan === "team" ? "Ask one of them to change the plan or card." : "Ask one of them to upgrade to Team."}</p>
      </div>
    </div>
  );
}

// ── Usage ───────────────────────────────────────────────────────────────────

function Usage({ usage, plan, manage }: { usage: BillingUsage | null; plan: "free" | "team"; manage: boolean }) {
  if (!usage) {
    return <Block className="h-18 w-full" />;
  }
  if (plan === "team" && usage.plan !== "free") {
    return (
      <p className="text-sm text-fg-secondary" data-testid="usage-team">
        This month: {usage.used.runs.toLocaleString("en-US")} runs, {usage.used.reviews.toLocaleString("en-US")} reviews, {usage.used.repos.toLocaleString("en-US")} repositories.
      </p>
    );
  }
  const reset = `Resets ${resetWhen(usage.resets_at)}`;
  const build = monthlyLimits(usage).find((l) => l.kind === "build_minutes");
  const showBuild = manage && build && build.used >= build.max * 0.8;
  return (
    <div data-testid="usage-free">
      <div className={`grid gap-px overflow-hidden rounded-lg border border-line bg-line [&>*]:bg-surface ${showBuild ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        <Meter label="Runs" used={usage.used.runs} max={usage.limits.runs ?? 25} caption={reset} testId="meter-runs" />
        <Meter label="Reviews" used={usage.used.reviews} max={usage.limits.reviews ?? 100} caption={reset} testId="meter-reviews" />
        <Meter label="Repositories" used={usage.used.repos} max={usage.limits.repos ?? 2} caption="Turned on in Repositories" testId="meter-repos" calm />
        {showBuild && build && <Meter label="Build minutes" used={build.used} max={build.max} caption={reset} testId="meter-build" />}
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        Each run counts once when it starts; each Retry is a new run. A review counts when it starts, even if it finds nothing to say.
      </p>
      {usage.waiting.runs + usage.waiting.reviews > 0 && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="usage-waiting">
          {[usage.waiting.runs ? `${usage.waiting.runs} ${usage.waiting.runs === 1 ? "run" : "runs"}` : "", usage.waiting.reviews ? `${usage.waiting.reviews} ${usage.waiting.reviews === 1 ? "review" : "reviews"}` : ""].filter(Boolean).join(" and ")} waiting for {resetWhen(usage.resets_at)} or Team.
        </p>
      )}
    </div>
  );
}

// ── The card ────────────────────────────────────────────────────────────────

function PaymentCard({ summary: s, flash, busy, onReplace, onRemove }: { summary: BillingSummary; flash: boolean; busy: boolean; onReplace: () => void; onRemove: () => void }) {
  const c = s.default_pm;
  if (!c) {
    return (
      <div className={`${cardClass} text-sm text-fg-secondary`} data-testid="payment-card">
        No card on file. You&apos;ll add one when you upgrade.
      </div>
    );
  }
  const health = cardHealth(c, new Date());
  const removable = (s.state === "canceling" || s.state === "free" || s.state === "restricted") && !s.open_invoice;
  return (
    <div className={`${cardClass} flex min-h-16 flex-wrap items-center justify-between gap-3 transition-colors duration-500 motion-reduce:transition-none ${flash ? "bg-accent-soft" : ""}`} data-testid="payment-card">
      <div className="flex min-w-0 items-center gap-3">
        <CardBrandMark brand={c.brand} />
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg" data-testid="payment-card-name">
            {cardName(c)}
          </p>
          <p className={`text-caption ${health === "expired" ? "text-bad" : health === "expiring" ? "text-warn" : "text-fg-muted"}`} data-testid="payment-card-expiry">
            {health === "expired" ? "Expired" : "Expires"} {String(c.exp_month).padStart(2, "0")}/{c.exp_year}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className={buttonClass("secondary", "sm")} onClick={onReplace} data-testid="replace-card">
          Replace card
        </button>
        <MoreMenu
          compact
          buttonLabel="More card actions"
          items={[
            removable
              ? { label: busy ? "Removing..." : "Remove card", onSelect: onRemove, danger: true, disabled: busy }
              : { label: "Remove card", onSelect: () => {}, disabled: true, note: "Add another card before removing this one." },
          ]}
        />
      </div>
    </div>
  );
}

// ── Invoices: all of them at once ───────────────────────────────────────────

function ArchiveButton({ summary }: { summary: BillingSummary }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await teamBillingApi.archive(attemptKey(), summary.version);
      window.location.assign(r.url);
    } catch (e) {
      toast(refusal(e).text, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={`${buttonClass("ghost", "sm")} gap-2`} onClick={() => void go()} disabled={busy} data-testid="invoices-archive">
      {busy && <SmallSpinner />}
      Download all
    </button>
  );
}

// ── Relay installs ──────────────────────────────────────────────────────────

const RELAY_STATE: Record<string, string> = {
  included: "Included with Team",
  paid: "",
  free_month: "Free month",
  grandfathered: "Free: used the relay before billing started",
  past_due: "Payment due",
  grace: "Stopping soon",
  stopped: "Stopped",
  ended: "Ended",
};

function RelayInstalls({ summary, config, onDone, onStale }: { summary: BillingSummary; config: BillingConfig; onDone: (s: BillingSummary) => void; onStale: () => void }) {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const per = summary.interval === "year" ? `${price(config.prices.relay_year.amount)} a year` : `${price(config.prices.relay_month.amount)} a month`;
  const stop = async (id: string, name: string) => {
    const end = summary.current_period_end ? billingDate(summary.current_period_end) : "the end of this period";
    const ok = await confirm({
      title: `Stop paying for ${name}?`,
      message: `It keeps the relay until ${end}, then has 30 days before the relay stops. Nothing on the install is deleted.`,
      confirmLabel: "Stop paying",
      destructive: true,
    });
    if (!ok) return;
    try {
      const s = await teamBillingApi.stopRelay(id, attemptKey(), summary.version);
      onDone(s);
      billingChanged();
      toast(`${name} stops at ${end}.`);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") onStale();
      else toast(why.text, "error");
    }
  };
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="relay-installs">
      {(summary.relay_installs ?? []).map((i) => {
        const name = installName(i.address);
        return (
          <li key={i.install_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-fg">{i.address}</p>
              <p className="text-xs text-fg-muted">Linked {billingDate(i.since)}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-numeric text-fg-secondary">{i.state === "paid" ? per : (RELAY_STATE[i.state] ?? i.state)}</span>
              {i.state === "paid" && <MoreMenu compact buttonLabel={`More for ${name}`} items={[{ label: "Stop paying for this install", onSelect: () => void stop(i.install_id, name), danger: true }]} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ── The other views ─────────────────────────────────────────────────────────

/** The page's outline at its final size (spec 16.3: plan 168, meters 72, card 64, details 4 by 44, invoices 5 by 48). */
function BillingSkeleton() {
  return (
    <Page>
      <div aria-busy="true" aria-label="Loading billing" data-testid="billing-loading">
        <Block className="h-8 w-32" />
        <div className="mt-6 max-w-3xl">
          <div className={`${cardClass} h-42 p-5`}>
            <Block className="h-6 w-24" />
            <Block className="mt-3 h-10 w-32" />
            <Block className="mt-4 h-4 w-3/4" />
          </div>
          <Block className="mt-10 h-5 w-40" />
          <Block className="mt-3 h-18 w-full" />
          <Block className="mt-10 h-5 w-40" />
          <Block className="mt-3 h-16 w-full" />
          <Block className="mt-10 h-5 w-40" />
          <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex h-11 items-center px-4">
                <Block className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}

/** A self-hosted install: nothing to bill (spec 16.10). */
function SelfHosted() {
  return (
    <Page>
      <PageHeader title="Billing" />
      <div className="mt-6 max-w-3xl">
        <EmptyState
          title="Self-hosted is free"
          testId="billing-self-hosted"
          action={
            <Link href="/settings/system" className={buttonClass("secondary", "md")}>
              Settings, This install
            </Link>
          }
        >
          There&apos;s nothing to bill. No plan, no limits.
        </EmptyState>
      </div>
    </Page>
  );
}

/** Where billing doesn't exist (yet): the app's own Page not found. */
function Hidden() {
  return (
    <>
      <OwnTitle />
      <NotFound />
    </>
  );
}
