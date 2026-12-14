"use client";

/**
 * The Billing page's dialogs (spec 16.7): pay an open invoice, cancel at the
 * end of the period (choosing what stays: repositories, relay installs),
 * switch between monthly and annual, and stop paying while a payment is
 * owed. Each is one screen; the safe button has focus; the words say what
 * happens and when, with the real amounts.
 */

import { useEffect, useId, useRef, useState } from "react";
import { CardDialog } from "@/components/billing/card-dialog";
import { SmallSpinner } from "@/components/billing/order-summary";
import { PaymentAlert, type PaymentProblem } from "@/components/billing/payment-alert";
import { useStripe } from "@/components/billing/use-stripe";
import { Callout } from "@/components/callout";
import { Modal, ModalCancel, modalActions } from "@/components/modal";
import { useToast } from "@/components/toast";
import { buttonClass, inputClass, linkButton } from "@/components/ui";
import { api } from "@/lib/api";
import { attemptKey, billingApi, billingDate, billingError, money, price, type BillingConfig, type BillingSummary, type Preview } from "@/lib/billing";
import { API_ERRORS, fill, knownKey, type DeclineAction } from "@/lib/billing-copy";
import {
  CANCEL_REASONS,
  addDays,
  billingChanged,
  installName,
  resetWhen,
  shortDate,
  STALE_COPY,
  cardName,
  teamBillingApi,
  type BillingUsage,
} from "@/lib/billing-team";
import { checkboxClass, radioClass } from "./parts";

/** The words for a billing API refusal; `stale` reloads the page's billing. */
export function refusal(e: unknown): { code: string; text: string } {
  const err = billingError(e);
  const code = err?.code ?? "";
  if (code === "stale") return { code, text: STALE_COPY };
  if (code === "total_changed") {
    const total = typeof err?.body.total === "number" ? money(err.body.total) : "";
    return { code, text: fill(API_ERRORS.total_changed, { total }).replace(" because of your address", "") };
  }
  if (code === "stripe_unavailable" || err?.status === 503) return { code: "stripe_unavailable", text: "We couldn't reach our payment provider. Nothing changed. Try again in a minute." };
  if (code && API_ERRORS[code]) return { code, text: API_ERRORS[code] };
  const message = typeof err?.body.message === "string" ? err.body.message : "";
  return { code, text: message || "That didn't go through. Nothing changed. Try again in a moment." };
}

interface Common {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: BillingSummary;
  config: BillingConfig;
  /** The summary after the change. */
  onDone: (s: BillingSummary) => void;
  /** Billing moved under the dialog: the page reloads and says so. */
  onStale: () => void;
}

// ── Pay an open invoice (spec 12.5, 12.8) ──────────────────────────────────

/**
 * Pays the open invoice with the saved card, or confirms it with the bank
 * (`confirm`). On a paused team the total is the restore preview: the unpaid
 * invoice and a new period from today, so the paused time isn't billed.
 */
export function PayDialog({ open, onOpenChange, summary, config, onDone, onStale, confirm = false }: Common & { confirm?: boolean }) {
  const { toast } = useToast();
  const { stripe } = useStripe(open ? config : null);
  const inv = summary.open_invoice;
  const restore = summary.state === "restricted";
  const [total, setTotal] = useState<number | null>(restore ? null : (inv?.amount_due ?? null));
  const [lines, setLines] = useState<{ description: string; amount: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [newCard, setNewCard] = useState(false);
  useEffect(() => {
    if (!open) return;
    setProblem(null);
    if (!restore) {
      setTotal(inv?.amount_due ?? null);
      return;
    }
    setTotal(null);
    teamBillingApi
      .restorePreview(attemptKey(), summary.version)
      .then((r) => {
        setTotal(r.total);
        setLines(r.lines ?? []);
      })
      .catch(() => setTotal(inv?.amount_due ?? null));
  }, [open, restore, inv?.amount_due, summary.version]);
  if (!inv) return null;
  const amount = total ?? inv.amount_due;
  const card = summary.default_pm;
  const label = confirm ? "Confirm payment" : restore ? `Pay ${money(amount)} and restore Team` : `Pay ${money(amount)}`;

  const done = async () => {
    const s = await billingApi.summary();
    onDone(s);
    billingChanged();
    toast(restore ? "Paid. Team is back on." : "Paid. Thanks, you're all set.");
    onOpenChange(false);
  };

  const pay = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await teamBillingApi.pay(inv.id, attemptKey(), summary.version);
      if (r.status === "paid") return await done();
      if (r.status === "requires_action" && r.client_secret) {
        if (!stripe) return setProblem({ key: "our_error", at: Date.now() });
        const next = await stripe.handleNextAction({ clientSecret: r.client_secret });
        if (next.error) return setProblem({ key: "authentication_failed", at: Date.now() });
        return await done();
      }
      setProblem({ key: knownKey(r.message_key), at: Date.now() });
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onOpenChange(false);
        return;
      }
      const err = billingError(e);
      if (err?.code === "payment_failed") return setProblem({ key: knownKey(err.body.message_key), at: Date.now() });
      setProblem({ title: why.text, at: Date.now() });
    } finally {
      setBusy(false);
    }
  };

  const onAction = (a: DeclineAction) => {
    if (a === "different_card") {
      onOpenChange(false);
      setNewCard(true);
    } else void pay();
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={(v) => !busy && onOpenChange(v)}
        title={confirm ? `Confirm the ${money(amount)} payment` : restore ? "Restore Team" : `Pay ${money(amount)}`}
        sheet
        testId="pay-dialog"
        initialFocus="[data-pay]"
        footer={
          <div className={modalActions}>
            <ModalCancel disabled={busy} />
            <button type="button" data-pay="" data-testid="pay-confirm" disabled={busy || total === null} aria-busy={busy} onClick={() => void pay()} className={`${buttonClass("primary", "md")} gap-2`}>
              {busy && <SmallSpinner />}
              {busy ? (confirm ? "Waiting for your bank" : "Paying...") : label}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-sm" inert={busy}>
          <p className="text-fg-secondary">
            {confirm
              ? "Your bank asked to confirm this payment. It opens a window from your bank; confirm there and Team keeps running."
              : restore
                ? "This pays the unpaid invoice and starts a new period today, so the paused days aren't billed. Team is back on at once."
                : "This pays the open invoice now. Team keeps running and nothing else changes."}
          </p>
          {restore && lines.length > 0 && (
            <dl className="divide-y divide-line rounded-lg border border-line" data-testid="pay-lines">
              {lines.map((l) => (
                <div key={l.description} className="flex justify-between gap-3 px-3 py-2">
                  <dt className="text-fg-secondary">{l.description === "Unpaid invoice" ? "The unpaid invoice" : l.description === "New period from today" ? `A new period from today, to ${billingDate(addDays(new Date(), summary.interval === "year" ? 365 : 30))}` : l.description}</dt>
                  <dd className="text-numeric text-fg">{money(l.amount)}</dd>
                </div>
              ))}
            </dl>
          )}
          {card && (
            <p className="text-fg-secondary" data-testid="pay-card">
              We&apos;ll charge {cardName(card)}.{" "}
              <button
                type="button"
                className={linkButton}
                onClick={() => {
                  onOpenChange(false);
                  setNewCard(true);
                }}
              >
                Use another card
              </button>
            </p>
          )}
          {problem && <PaymentAlert problem={problem} onAction={onAction} without={["billing_history"]} />}
        </div>
      </Modal>
      <CardDialog
        open={newCard}
        onOpenChange={setNewCard}
        config={config}
        summary={summary}
        pay={{ invoiceId: inv.id, amount: inv.amount_due }}
        onDone={(s) => {
          onDone(s);
          billingChanged();
        }}
      />
    </>
  );
}

// ── Cancel at the end of the period (spec 12.6) ─────────────────────────────

interface RepoChoice {
  name: string;
}

export function CancelDialog({
  open,
  onOpenChange,
  summary,
  config,
  onDone,
  onStale,
  usage,
  team,
  onSwitchToAnnual,
}: Common & { usage: BillingUsage | null; team: string; onSwitchToAnnual: () => void }) {
  const { toast } = useToast();
  const ids = useId();
  const [repos, setRepos] = useState<RepoChoice[] | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [relayKeep, setRelayKeep] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loaded = useRef(false);
  useEffect(() => {
    if (!open) {
      loaded.current = false;
      return;
    }
    if (loaded.current) return;
    loaded.current = true;
    setReason("");
    setComment("");
    setRelayKeep([]);
    setError("");
    api
      .listRepos()
      .then((r) => {
        const on = r.repos.filter((x) => x.enabled).map((x) => ({ name: x.name }));
        setRepos(on);
        setKeep(on.slice(0, 2).map((x) => x.name));
      })
      .catch(() => setRepos([]));
  }, [open]);

  const end = summary.current_period_end ? billingDate(summary.current_period_end) : "the end of this period";
  const relayLimit = 2;
  const choose = (repos?.length ?? 0) > relayLimit;
  const installs = (summary.relay_installs ?? []).filter((i) => ["included", "paid"].includes(i.state));
  const relayPrice = summary.interval === "year" ? config.prices.relay_year : config.prices.relay_month;
  const per = summary.interval === "year" ? "a year" : "a month";
  const graceEnd = summary.current_period_end ? shortDate(addDays(summary.current_period_end, 30)) : "30 days after Team ends";
  // Only when Team ends before this month's count resets does this month's use count toward Free (spec 7.6).
  const endsThisMonth = !!usage && !!summary.current_period_end && new Date(summary.current_period_end).getTime() < new Date(usage.resets_at).getTime();
  const runsOver = endsThisMonth && usage && usage.used.runs > 25 ? usage.used.runs : 0;
  const ready = !choose || keep.length === relayLimit;
  const action = relayKeep.length > 0 ? `Cancel Team, keep relay (${price(relayPrice.amount * relayKeep.length)} ${per})` : "Cancel at end of period";

  const submit = async () => {
    if (!ready) return setError(`Choose the ${relayLimit} repositories that stay on.`);
    setBusy(true);
    setError("");
    try {
      const s = await teamBillingApi.cancel(
        {
          reason: reason || undefined,
          comment: comment.trim() || undefined,
          keep_repos: choose ? keep.map((n) => `REPO#${n}`) : undefined,
          keep_relay_installs: relayKeep.length ? relayKeep : undefined,
        },
        attemptKey(),
        summary.version,
      );
      onDone(s);
      billingChanged();
      toast(`Team ends on ${end}. Changed your mind? Keep Team any time before then.`);
      onOpenChange(false);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onOpenChange(false);
        return;
      }
      setError(why.text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title="Cancel Team?"
      wide="md"
      testId="cancel-dialog"
      initialFocus='[data-testid="cancel-keep"]'
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} testId="cancel-keep">
            Keep Team
          </ModalCancel>
          <button type="button" data-testid="cancel-confirm" disabled={busy} onClick={() => void submit()} className={`${buttonClass("danger", "md")} gap-2`}>
            {busy && <SmallSpinner />}
            {busy ? "Canceling..." : action}
          </button>
        </div>
      }
    >
      <div className="space-y-6 text-sm" inert={busy}>
        <p className="text-fg-secondary" data-testid="cancel-what">
          {team || "Your team"} keeps Team until {end}. After that it moves to the Free plan: 2 repositories, 25 runs and 100 reviews a month. Nothing is deleted.
        </p>
        {runsOver > 0 && usage && (
          <p className="text-fg-secondary">
            This month&apos;s {runsOver} runs count toward Free&apos;s 25, so after {end} new runs wait until {resetWhen(usage.resets_at)}.
          </p>
        )}

        {choose && repos && (
          <fieldset data-testid="cancel-repos">
            <legend className="flex w-full items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-fg">Choose the 2 repositories that stay on</span>
              <span className={`text-xs text-numeric ${keep.length === relayLimit ? "text-fg-muted" : "text-warn"}`} aria-live="polite" data-testid="cancel-repos-count">
                {keep.length} of {relayLimit} chosen
              </span>
            </legend>
            <p className="mt-1 text-xs text-fg-muted">The others are switched off when Team ends, with their settings kept. They come back on if you upgrade again.</p>
            <ul className="mt-3 max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {repos.map((r) => {
                const on = keep.includes(r.name);
                const full = !on && keep.length >= relayLimit;
                return (
                  <li key={r.name}>
                    <label className={`flex items-center gap-3 px-3 py-2.5 ${full ? "text-fg-muted" : "cursor-pointer hover:bg-hover"}`}>
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        checked={on}
                        disabled={full || busy}
                        onChange={() => setKeep((k) => (on ? k.filter((x) => x !== r.name) : [...k, r.name]))}
                      />
                      <span className="min-w-0 truncate text-data text-fg">{r.name}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}

        {installs.length > 0 && (
          <fieldset data-testid="cancel-relay">
            <legend className="text-sm font-semibold text-fg">Self-hosted installs on the relay</legend>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
              {installs.map((i) => {
                const on = relayKeep.includes(i.install_id);
                const name = installName(i.address);
                return (
                  <li key={i.install_id} className="px-3 py-2.5">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        checked={on}
                        onChange={() => setRelayKeep((k) => (on ? k.filter((x) => x !== i.install_id) : [...k, i.install_id]))}
                        aria-describedby={`${ids}-relay-${i.install_id}`}
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-fg">
                          Keep the relay for {name} ({price(relayPrice.amount)} {per} plus tax)
                        </span>
                        <span id={`${ids}-relay-${i.install_id}`} className="block text-xs text-fg-muted">
                          {on ? `${name} keeps using CoderHelm's relay after Team ends.` : `${name} stops using CoderHelm's relay on ${graceEnd}.`}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}

        <fieldset>
          <legend className="text-sm font-semibold text-fg">
            Why are you canceling? <span className="font-normal text-fg-muted">Optional</span>
          </legend>
          <div className="mt-2 grid gap-1 sm:grid-cols-2" role="radiogroup" aria-label="Why are you canceling?">
            {CANCEL_REASONS.map((r) => (
              <label key={r.value} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-hover">
                <input type="radio" name={`${ids}-reason`} value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className={radioClass} />
                <span className="text-sm text-fg">{r.label}</span>
              </label>
            ))}
          </div>
          {reason === "too_expensive" && summary.interval !== "year" && (
            <p className="mt-3 text-sm text-fg-secondary" data-testid="cancel-winback">
              Annual is {price(Math.round(config.prices.team_year.amount / 12))} a month.{" "}
              <button
                type="button"
                className={linkButton}
                onClick={() => {
                  onOpenChange(false);
                  onSwitchToAnnual();
                }}
              >
                Switch to annual instead
              </button>
            </p>
          )}
          {reason === "self_hosted" && (
            <p className="mt-3 text-sm text-fg-secondary" data-testid="cancel-selfhost">
              Self-hosted is free.{" "}
              <a href="https://docs.coderhelm.com/self-host" target="_blank" rel="noreferrer" className={linkButton}>
                Install guide
              </a>
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor={`${ids}-comment`} className="text-sm font-semibold text-fg">
            Anything else? <span className="font-normal text-fg-muted">Optional</span>
          </label>
          <textarea
            id={`${ids}-comment`}
            maxLength={500}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className={`${inputClass} mt-1.5 resize-y`}
          />
          <p className="mt-1 text-right text-xs text-numeric text-fg-muted">{comment.length} of 500</p>
        </div>

        {error && (
          <Callout variant="error" testId="cancel-error">
            <p>{error}</p>
          </Callout>
        )}
      </div>
    </Modal>
  );
}

// ── Monthly and annual (spec 12.9) ─────────────────────────────────────────

/**
 * Monthly to annual is now, paid today with the unused monthly time taken
 * off (the preview's exact amounts); annual to monthly waits for the end of
 * the annual term.
 */
export function IntervalDialog({ open, onOpenChange, summary, config, onDone, onStale, to }: Common & { to: "year" | "month" }) {
  const { toast } = useToast();
  const { stripe } = useStripe(open && to === "year" ? config : null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const end = summary.current_period_end ? billingDate(summary.current_period_end) : "the end of your annual term";

  const load = () => {
    setPreview(null);
    setFailed("");
    teamBillingApi
      .intervalPreview("year", attemptKey(), summary.version)
      .then(setPreview)
      .catch((e) => setFailed(refusal(e).text));
  };
  useEffect(() => {
    if (!open) return;
    setProblem(null);
    if (to === "year") load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, to]);

  const credit = preview ? -preview.lines.filter((l) => l.amount < 0).reduce((a, l) => a + l.amount, 0) : 0;
  const yearly = preview?.then.amount ?? config.prices.team_year.amount;
  const renewDay = shortDate(new Date());

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await teamBillingApi.interval(to, to === "year" ? preview?.today : undefined, attemptKey(), summary.version);
      if (r.requires_action && r.client_secret) {
        if (!stripe) return setProblem({ key: "our_error", at: Date.now() });
        const next = await stripe.handleNextAction({ clientSecret: r.client_secret });
        if (next.error) return setProblem({ key: "authentication_failed", at: Date.now() });
      }
      const s = r.requires_action ? await billingApi.summary() : r;
      onDone(s);
      billingChanged();
      toast(to === "year" ? "You're on Team, annual." : `Team moves to monthly on ${end}.`);
      onOpenChange(false);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onOpenChange(false);
        return;
      }
      const err = billingError(e);
      if (err?.code === "payment_failed") return setProblem({ key: knownKey(err.body.message_key), at: Date.now() });
      if (why.code === "total_changed") load();
      setProblem({ title: why.text, at: Date.now() });
    } finally {
      setBusy(false);
    }
  };

  const label = to === "year" ? (preview ? `Switch and pay ${money(preview.today)}` : "Switch to annual") : `Switch to monthly on ${summary.current_period_end ? shortDate(summary.current_period_end) : "renewal"}`;
  return (
    <Modal
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title={to === "year" ? "Switch to annual" : "Switch to monthly"}
      sheet
      testId="interval-dialog"
      initialFocus='[data-testid="interval-cancel"]'
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} testId="interval-cancel">
            Keep {to === "year" ? "monthly" : "annual"}
          </ModalCancel>
          <button type="button" data-testid="interval-confirm" disabled={busy || (to === "year" && !preview)} onClick={() => void submit()} className={`${buttonClass("primary", "md")} gap-2`}>
            {busy && <SmallSpinner />}
            {busy ? (to === "year" ? "Paying..." : "Saving...") : label}
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm" inert={busy}>
        {to === "year" ? (
          preview ? (
            <>
              <p className="text-fg-secondary" data-testid="interval-words">
                You&apos;ll pay {money(preview.today)} today ({money(yearly)} for a year from today{credit > 0 ? `, minus ${money(credit)} unused on your monthly plan` : ""}). Then {money(yearly)} plus tax every {renewDay}.
              </p>
              <dl className="divide-y divide-line rounded-lg border border-line" data-testid="interval-lines">
                {preview.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-3 px-3 py-2">
                    <dt className="text-fg-secondary">{l.amount < 0 ? "Unused time on your monthly plan" : l.description}</dt>
                    <dd className="text-numeric text-fg">{money(l.amount)}</dd>
                  </div>
                ))}
                {preview.tax > 0 && (
                  <div className="flex justify-between gap-3 px-3 py-2">
                    <dt className="text-fg-secondary">Tax</dt>
                    <dd className="text-numeric text-fg">{money(preview.tax)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3 px-3 py-2">
                  <dt className="font-semibold text-fg-strong">Total today</dt>
                  <dd className="text-numeric font-semibold text-fg-strong">{money(preview.today)}</dd>
                </div>
              </dl>
              <p className="text-xs text-fg-muted">Charged to the card on file. Annual is {price(Math.round(yearly / 12))} a month, billed yearly.</p>
            </>
          ) : failed ? (
            <Callout variant="error" title="We couldn't work out the amount">
              <p>{failed}</p>
            </Callout>
          ) : (
            <p className="flex items-center gap-2 text-fg-muted" aria-busy="true">
              <SmallSpinner /> Working out today&apos;s amount
            </p>
          )
        ) : (
          <p className="text-fg-secondary" data-testid="interval-words">
            Your annual plan runs until {end}. Then Team is {price(config.prices.team_month.amount)} a month plus tax, charged on the {summary.current_period_end ? new Date(summary.current_period_end).getDate() : "same day"}
            {summary.current_period_end ? ordinal(new Date(summary.current_period_end).getDate()) : ""}. You can undo this any time before then.
          </p>
        )}
        {problem && <PaymentAlert problem={problem} onAction={() => void submit()} without={["billing_history", "different_card"]} />}
      </div>
    </Modal>
  );
}

function ordinal(n: number): string {
  return n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
}

// ── Stop paying while a payment is owed (spec 12.5) ────────────────────────

export function StopDialog({ open, onOpenChange, summary, onDone, onStale }: Omit<Common, "config">) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const owed = summary.open_invoice ? money(summary.open_invoice.amount_due) : null;
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const s = await teamBillingApi.stop(attemptKey(), summary.version);
      onDone(s);
      billingChanged();
      toast("Team ended. You're on the Free plan.");
      onOpenChange(false);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onOpenChange(false);
        return;
      }
      setError(why.text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title="Stop paying for Team?"
      role="alertdialog"
      sheet
      testId="stop-dialog"
      initialFocus='[data-testid="stop-keep"]'
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} testId="stop-keep">
            Keep Team
          </ModalCancel>
          <button type="button" data-testid="stop-confirm" disabled={busy} onClick={() => void submit()} className={`${buttonClass("danger", "md")} gap-2`}>
            {busy && <SmallSpinner />}
            {busy ? "Stopping..." : "Stop paying for Team"}
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-fg-secondary" data-testid="stop-words">
          Team ends now{owed ? ` and the unpaid ${owed} invoice is cancelled` : ""}. Your team moves to the Free plan. Nothing is deleted.
        </p>
        {error && (
          <Callout variant="error">
            <p>{error}</p>
          </Callout>
        )}
      </div>
    </Modal>
  );
}
