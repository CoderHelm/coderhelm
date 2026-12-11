"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, type UsageDailyLimit, type UsageSpend, type UsageSpender, type UsageSpendFeature, type UsageSpendModel } from "@/lib/api";
import { prPanelHref, prUrl, reviewSessionHref, runHref } from "@/lib/links";
import { modelName } from "@/lib/models";
import { compareLine, count, dateName, lastMonth, monthName, periodLine, price, shareLabel, sinceOf, thisMonth, usd, usdShort, usdSmall, zoneLine } from "@/lib/spend";
import { formatTokens } from "@/lib/usage";
import { ChevronRightIcon } from "@/components/icons";
import { Disclosure } from "@/components/disclosure";
import { Modal, modalActions } from "@/components/modal";
import { Problem } from "@/components/problem";
import { Segmented } from "@/components/segmented";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { StatusPill } from "@/components/status-pill";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { DAILY_LIMITS_CHANGED } from "@/components/daily-limits";

/** Features shown before the fold: a day can have close to twenty, most of them cents. */
const ROWS = 6;
/** The share of a daily limit from which a row says how close it is. */
const NEAR = 0.8;

type Action = { feature: string; ceiling_usd: number | null } | { feature: string; resume: true };
type State = { at: "loading" | "ready" | "error" | "absent"; data: UsageSpend | null };

/**
 * Where tokens went: one period (today, 7 days, a month) in dollars, what the
 * dollars are worked out from, the features largest first, and the pull
 * requests and tickets that spent most. Admins and owners see it.
 */
export function WhereTokensWent({ canEdit }: { canEdit: boolean }) {
  const [period, setPeriod] = useState(() => thisMonth());
  const [state, setState] = useState<State>({ at: "loading", data: null });
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<UsageSpendFeature | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const { toast } = useToast();

  const load = useCallback((p: string) => {
    const mine = ++asked.current;
    setState((s) => ({ ...s, at: "loading" }));
    api
      .getUsageSpend(p, sinceOf(p))
      .then((data) => mine === asked.current && setState({ at: "ready", data }))
      .catch((e) => {
        if (mine !== asked.current) return;
        // A gateway from before this view has nothing to show here.
        const absent = e instanceof ApiError && (e.status === 404 || e.status === 403);
        setState({ at: absent ? "absent" : "error", data: null });
      });
  }, []);
  useEffect(() => {
    if (canEdit) load(period);
  }, [canEdit, load, period]);
  // A limit changed in the daily limits above: the rows say the same.
  useEffect(() => {
    if (!canEdit) return;
    const again = () => load(period);
    window.addEventListener(DAILY_LIMITS_CHANGED, again);
    return () => window.removeEventListener(DAILY_LIMITS_CHANGED, again);
  }, [canEdit, load, period]);

  if (!canEdit || state.at === "absent") return null;
  const { data } = state;
  const now = new Date();

  const save = async (body: Action, done: string) => {
    setBusy(true);
    try {
      await api.updateUsageWatch(body);
      toast(done);
      setEditing(null);
      // The daily limits above read it again, and so does this panel.
      window.dispatchEvent(new Event(DAILY_LIMITS_CHANGED));
    } catch {
      toast("That wasn't saved. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const resume = (f: UsageSpendFeature) => void save({ feature: f.feature, resume: true }, `${f.label} resumed for today`);

  const loading = state.at === "loading";
  return (
    <section aria-labelledby="where-heading" className="rounded-lg border border-line bg-surface" data-testid="where-tokens-went">
      <div className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="where-heading" className="text-section-title text-fg">
            Where tokens went
          </h2>
          <PeriodPicker period={period} months={data?.months ?? []} onChange={setPeriod} />
        </div>

        {state.at === "error" && (
          <div className="mt-4">
            <Problem compact title="Couldn't load this period" onRetry={() => load(period)}>
              Check your connection and try again.
            </Problem>
          </div>
        )}
        {!data && loading && (
          <div className="mt-4 space-y-3" aria-busy="true" aria-label="Loading where tokens went">
            <Skeleton className="h-10 w-40 rounded-md" />
            <Skeleton className="h-5 w-full rounded-md" />
            <Skeleton className="h-32 w-full rounded-md" />
          </div>
        )}

        {data && (
          <div aria-busy={loading} className={`transition-opacity motion-reduce:transition-none ${loading ? "opacity-60" : ""}`}>
            {data.detailed ? (
              <>
                <Total data={data} now={now} />
                <Features data={data} open={all} onOpen={setAll} onLimit={setEditing} onResume={resume} busy={busy} />
                <div className="mt-4">
                  <HowWorkedOut data={data} />
                </div>
              </>
            ) : (
              <TokensOnly data={data} now={now} />
            )}
          </div>
        )}
      </div>
      {data && data.total.usd > 0 && <TopSpenders data={data} dim={loading} />}
      {editing?.daily_limit && (
        <LimitDialog
          feature={editing}
          limit={editing.daily_limit}
          resetsAt={data?.limits_reset_at}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(n) => void save({ feature: editing.feature, ceiling_usd: n }, n === null ? "Daily limit back to the default" : `Daily limit for ${editing.label} saved`)}
          onResume={() => resume(editing)}
        />
      )}
    </section>
  );
}

/** Today, 7 days, this month and last month; earlier months in a list. Only months with tokens are offered. */
function PeriodPicker({ period, months, onChange }: { period: string; months: UsageSpend["months"]; onChange: (p: string) => void }) {
  const [current, last] = [thisMonth(), lastMonth()];
  const has = (m: string) => months.some((x) => x.month === m);
  const options = [
    { value: "today", label: "Today" },
    { value: "week", label: "7 days" },
    { value: current, label: "This month" },
    ...(has(last) ? [{ value: last, label: "Last month" }] : []),
  ];
  const older = months.filter((m) => m.month !== current && m.month !== last).map((m) => ({ value: m.month, label: monthName(m.month, new Date(), true) }));
  return (
    <>
      {/* A phone has no room for the row: one list with every period. */}
      <div className="sm:hidden">
        <Select aria-label="Period" value={period} options={[...options, ...older]} onChange={onChange} />
      </div>
      <div className="hidden flex-wrap items-center gap-2 sm:flex">
        <Segmented label="Period" options={options} value={period} onChange={onChange} />
        {older.length > 0 && <Select aria-label="Earlier months" value={older.some((o) => o.value === period) ? period : ""} placeholder="Earlier" options={older} onChange={onChange} />}
      </div>
    </>
  );
}

function Total({ data, now }: { data: UsageSpend; now: Date }) {
  const compare = compareLine(data, now);
  const zone = zoneLine(data, now);
  return (
    <div className="mt-4">
      <p className="text-xs text-fg-muted" data-testid="where-period">
        {periodLine(data, now)}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-display text-fg-strong" data-testid="where-total">
          {usd(data.total.usd)}
        </span>
        <span className="text-sm tabular-nums text-fg-muted">
          {count(data.total.calls, "model call")} · {formatTokens(data.total.tokens)} tokens
        </span>
      </p>
      {compare && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="where-compare">
          {compare}
        </p>
      )}
      <p className="mt-2 text-xs text-fg-muted" data-testid="where-basis">
        An estimate from Anthropic&apos;s list prices{data.prices.checked ? `, last checked ${dateName(data.prices.checked)}` : ""}. It isn&apos;t your bill.
        {zone ? ` ${zone}` : ""}
      </p>
    </div>
  );
}

/** A month from before calls were counted one by one: its tokens, and why there is no more. */
function TokensOnly({ data, now }: { data: UsageSpend; now: Date }) {
  return (
    <div className="mt-4">
      <p className="text-xs text-fg-muted" data-testid="where-period">
        {periodLine(data, now)}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-display text-fg-strong" data-testid="where-total">
          {formatTokens(data.total.tokens)}
        </span>
        <span className="text-sm text-fg-muted">tokens</span>
      </p>
      <p className="mt-2 max-w-prose text-sm text-fg-muted" data-testid="where-tokens-only">
        This month has only its token total. Spend wasn&apos;t recorded reliably then, so no dollars are shown, and nothing by feature, run or pull request.
      </p>
    </div>
  );
}

/** A thin bar: the row's share of the total. */
function ShareBar({ share, muted }: { share: number; muted: boolean }) {
  return (
    <div aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-control">
      <div className={`h-full rounded-full ${muted ? "bg-fg-disabled" : "bg-accent-solid"}`} style={{ width: `${Math.max(share * 100, share > 0 ? 0.5 : 0)}%` }} />
    </div>
  );
}

/** A limit is about today, so it belongs on Today; a pause that is on right now shows everywhere. */
function limitHere(f: UsageSpendFeature, today: boolean): UsageDailyLimit | null {
  return f.daily_limit && (today || f.daily_limit.paused || f.daily_limit.off) ? f.daily_limit : null;
}

/** Paused, close to its limit or far over a usual day: never behind the fold. */
function needsEyes(l: UsageDailyLimit | null): boolean {
  return !!l && (!!l.off || l.paused || l.over_usual || l.spent_usd >= l.usd * NEAR);
}

function Features({ data, open, onOpen, onLimit, onResume, busy }: { data: UsageSpend; open: boolean; onOpen: (open: boolean) => void; onLimit: (f: UsageSpendFeature) => void; onResume: (f: UsageSpendFeature) => void; busy: boolean }) {
  const { features, total } = data;
  if (total.usd <= 0 && total.calls === 0 && features.length === 0) {
    return (
      <p className="mt-4 border-t border-line pt-4 text-sm text-fg-muted" data-testid="where-empty">
        {data.period === "today" ? "Nothing spent yet today." : "Nothing was spent in this period."}
      </p>
    );
  }
  const today = data.period === "today";
  const folded = features.filter((f, i) => i >= ROWS && !needsEyes(limitHere(f, today)));
  // One or two are shown: a line that opens to one row saves nothing.
  const folds = folded.length > 2;
  const shown = folds && !open ? features.filter((f) => !folded.includes(f)) : features;
  return (
    <>
      <ul className="mt-4 divide-y divide-line border-t border-line" aria-label="Spend by feature">
        {shown.map((f) => (
          <FeatureRow key={f.feature} f={f} limit={limitHere(f, today)} total={total.usd} onLimit={() => onLimit(f)} onResume={() => onResume(f)} busy={busy} />
        ))}
        {data.not_split_usd > 0 && (
          <li className={ROW} data-testid="where-not-split">
            <div className={ROW_LINE}>
              <span className={`${ROW_NAME} text-fg-muted`}>Not split by feature</span>
              <Money usd={data.not_split_usd} total={total.usd} muted />
              <span className="w-full text-xs text-fg-muted sm:order-2 sm:w-auto">Spent before calls were counted by feature</span>
            </div>
            <ShareBar share={data.not_split_usd / total.usd} muted />
          </li>
        )}
      </ul>
      {folds && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => onOpen(!open)}
          className={`flex min-h-10 w-full items-center gap-2 border-t border-line text-left text-sm text-fg-secondary hover:text-fg max-sm:min-h-11 ${focusRing}`}
        >
          <span aria-hidden="true" className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
            <ChevronRightIcon />
          </span>
          {open ? "Show fewer" : `${folded.length} more, ${usdSmall(folded.reduce((n, f) => n + f.usd, 0))} together`}
        </button>
      )}
    </>
  );
}

const ROW = "py-2.5";
/** Phone: the name and the money, then calls and buttons, then the note. From `sm:` up it is all one line. */
const ROW_LINE = "flex flex-wrap items-center gap-x-3 gap-y-1";
/** Wide enough on a phone that only the money fits beside it. */
const ROW_NAME = "w-[calc(100%-9.5rem)] text-sm [overflow-wrap:anywhere] sm:w-auto sm:max-w-2/5 sm:shrink-0";

function Money({ usd: dollars, total, muted }: { usd: number; total: number; muted?: boolean }) {
  return (
    <span className="ml-auto flex shrink-0 items-baseline justify-end tabular-nums sm:order-5">
      <span className="text-right text-xs text-fg-muted sm:w-16">{shareLabel(dollars, total)}</span>
      <span className={`min-w-20 text-right text-sm ${muted ? "text-fg-muted" : "font-medium text-fg"}`}>{usdSmall(dollars)}</span>
    </span>
  );
}

/** What a row says about its daily limit: only when it is paused, close, or today is far over a usual day. One the team set is on the row's button. */
function limitNote(l: UsageDailyLimit): string | null {
  if (l.off) return "Turned off";
  if (l.paused) return `Paused at ${usdShort(l.usd)}`;
  if (l.resumed && l.spent_usd >= l.usd) return `Over its ${usdShort(l.usd)} daily limit, resumed for today`;
  if (l.spent_usd >= l.usd * NEAR) return `${usd(l.spent_usd)} of its ${usdShort(l.usd)} daily limit used`;
  if (l.over_usual) return "Over three times a usual day";
  return null;
}

function FeatureRow({ f, limit, total, onLimit, onResume, busy }: { f: UsageSpendFeature; limit: UsageDailyLimit | null; total: number; onLimit: () => void; onResume: () => void; busy: boolean }) {
  const muted = f.feature === "other";
  const note = limit && limitNote(limit);
  return (
    <li className={ROW} data-testid={`where-${f.feature}`}>
      <div className={ROW_LINE}>
        <span className={`${ROW_NAME} ${muted ? "text-fg-muted" : "font-medium text-fg"}`}>{f.label}</span>
        <Money usd={f.usd} total={total} muted={muted} />
        <span className="shrink-0 text-xs tabular-nums text-fg-muted sm:order-2">{count(f.calls, "call")}</span>
        {/* Beside the calls on a phone too, so the two buttons below it keep their own line. */}
        {note && limit.paused && (
          <span className="shrink-0 sm:order-3">
            <StatusPill tone="error">{note}</StatusPill>
          </span>
        )}
        {limit && (
          <span className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 max-sm:ml-auto sm:order-4 sm:shrink-0">
            {limit.paused && (
              <button type="button" disabled={busy} onClick={onResume} className={buttonClass("primary", "sm")}>
                Resume today
              </button>
            )}
            <button type="button" onClick={onLimit} aria-label={`${limitButton(limit)} for ${f.label}`} className={buttonClass("secondary", "sm")}>
              {limitButton(limit)}
            </button>
          </span>
        )}
        {note && !limit.paused && <span className="min-w-0 text-xs tabular-nums text-warn max-sm:w-full sm:order-3">{note}</span>}
        <span aria-hidden="true" className="hidden flex-1 sm:order-3 sm:block" />
      </div>
      <ShareBar share={total > 0 ? f.usd / total : 0} muted={muted} />
    </li>
  );
}

/** Every feature that can be limited has a limit, its own or the default, so the button always names it. */
const limitButton = (l: UsageDailyLimit) => `Daily limit ${usdShort(l.usd)}`;

function LimitDialog({
  feature,
  limit,
  resetsAt,
  busy,
  onClose,
  onSave,
  onResume,
}: {
  feature: UsageSpendFeature;
  limit: UsageDailyLimit;
  resetsAt?: string;
  busy: boolean;
  onClose: () => void;
  onSave: (usd: number | null) => void;
  onResume: () => void;
}) {
  const [value, setValue] = useState(limit.set_by_team ? String(limit.usd) : "");
  const [bad, setBad] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (value.trim() === "" || !Number.isFinite(n) || n <= 0) {
      setBad(true);
      return;
    }
    onSave(n);
  };
  const resets = resetsAt ? new Date(resetsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "midnight UTC";
  return (
    <Modal
      open
      sheet
      onOpenChange={(o) => !o && onClose()}
      title={`Daily limit for ${feature.label}`}
      description={`When ${feature.label} reaches this much in a day, its automatic work pauses until ${resets}. It starts again by itself then, or as soon as an admin resumes it.`}
      onSubmit={submit}
      initialFocus="#daily-limit"
      footer={
        <div className={modalActions}>
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          {limit.set_by_team && (
            <button type="button" disabled={busy} onClick={() => onSave(null)} className={buttonClass("secondary")}>
              Use the default
            </button>
          )}
          <button type="submit" disabled={busy} className={buttonClass("primary")}>
            Save limit
          </button>
        </div>
      }
    >
      <label htmlFor="daily-limit" className="text-sm font-medium text-fg">
        Dollars a day
      </label>
      <div className="relative mt-1.5">
        <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">
          $
        </span>
        <input
          id="daily-limit"
          type="number"
          inputMode="decimal"
          min="0"
          step="1"
          value={value}
          placeholder={limit.set_by_team ? "" : limit.usd.toFixed(2)}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? "daily-limit-error daily-limit-help" : "daily-limit-help"}
          onChange={(e) => {
            setValue(e.target.value);
            setBad(false);
          }}
          className={`${inputClass} pl-6`}
        />
      </div>
      {bad && (
        <p id="daily-limit-error" role="alert" className="mt-1.5 text-sm text-bad">
          Enter a number above 0.
        </p>
      )}
      <p id="daily-limit-help" className="mt-2 text-sm text-fg-muted">
        {limit.set_by_team ? "" : `Now the default, ${usd(limit.usd)}: four times a usual day, and at least $25. `}
        {limit.usual_day_usd > 0 ? `A usual day is ${usd(limit.usual_day_usd)}. ` : ""}
        {usd(limit.spent_usd)} spent so far today (UTC).
      </p>
      {limit.paused && (
        <button type="button" disabled={busy} onClick={onResume} className={`${buttonClass("secondary", "sm")} mt-3`}>
          Resume today without changing the limit
        </button>
      )}
    </Modal>
  );
}

/** Every model's tokens times its price, down to the total above. */
function HowWorkedOut({ data }: { data: UsageSpend }) {
  const { prices, models, not_split_usd } = data;
  const changed = models.some((m) => m.priced_differently);
  return (
    <Disclosure summary="How this is worked out">
      <div className="space-y-3" data-testid="where-how">
        <p>
          Each call is priced when it is made: its tokens times the list price of the model that answered. New input, output, cache reads and cache writes each have their own price. Prices are Anthropic&apos;s{" "}
          {prices.source ? (
            <a href={prices.source} target="_blank" rel="noopener noreferrer" className={`rounded-sm text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
              published list
            </a>
          ) : (
            "published list"
          )}
          {prices.checked ? `, last checked ${dateName(prices.checked)}` : ""}.
        </p>
        <p>
          {prices.provider === "bedrock"
            ? "Your models run on Amazon Bedrock, so your AWS bill can differ: Bedrock sets its own prices, and discounts or commitments aren't counted here."
            : "The bill from your model provider can differ: discounts, credits and commitments aren't counted here."}
          {data.embeddings_usd > 0 ? ` Search embeddings (${usdSmall(data.embeddings_usd)}) are counted apart and aren't in the total.` : ""}
        </p>
        {models.length > 0 && (
          <table className="w-full text-xs tabular-nums" aria-label="Cost by model">
            <thead className="text-fg-muted">
              <tr>
                <th scope="col" className="py-1.5 pr-2 text-left font-medium">
                  Model
                </th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">
                  Tokens
                </th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">
                  <span className="sm:hidden">Per 1M</span>
                  <span className="max-sm:hidden">Price per million</span>
                </th>
                <th scope="col" className="py-1.5 pl-2 text-right font-medium">
                  Cost
                </th>
              </tr>
            </thead>
            {models.map((m) => (
              <ModelRows key={m.model} m={m} />
            ))}
            <tbody className="border-t border-line">
              {not_split_usd > 0 && (
                <tr data-testid="model-not-split">
                  <td colSpan={3} className="py-1.5 pr-2">
                    Spent before calls were counted by model
                  </td>
                  <td className="py-1.5 pl-2 text-right">{usd(not_split_usd)}</td>
                </tr>
              )}
              <tr className="font-medium text-fg" data-testid="model-total">
                <td colSpan={3} className="py-1.5 pr-2">
                  Total
                </td>
                <td className="py-1.5 pl-2 text-right">{usd(data.total.usd)}</td>
              </tr>
            </tbody>
          </table>
        )}
        {changed && <p>Prices shown are today&apos;s. Where they have changed since, or a long prompt was charged more, a model&apos;s cost is what its calls came to when they were made.</p>}
      </div>
    </Disclosure>
  );
}

function ModelRows({ m }: { m: UsageSpendModel }) {
  const p = m.price;
  const all: [string, number, number][] = [
    ["New input", m.tokens_in, p.input],
    ["Output", m.tokens_out, p.output],
    ["Cache read", m.cache_read, p.cache_read],
    ["Cache write (5 min)", m.cache_write_5m, p.cache_write_5m],
    ["Cache write (1 hour)", m.cache_write_1h, p.cache_write_1h],
    ["Cache write (either)", m.cache_write_unsplit, p.cache_write_5m],
  ];
  const parts = all.filter(([, n]) => n > 0);
  const long = p.long_prompt;
  return (
    <tbody className="border-t border-line" data-testid={`model-${m.model}`}>
      <tr className="text-fg">
        <th scope="rowgroup" colSpan={3} className="pb-1 pr-2 pt-2.5 text-left font-medium">
          {modelName(m.model)} <span className="font-normal text-fg-muted">· {count(m.calls, "call")}</span>
        </th>
        <td className="pb-1 pl-2 pt-2.5 text-right font-medium" data-testid="model-cost">
          {usdSmall(m.usd)}
        </td>
      </tr>
      {parts.map(([label, tokens, per]) => (
        <tr key={label}>
          <td className="py-0.5 pr-2">{label}</td>
          <td className="px-2 py-0.5 text-right" title={tokens.toLocaleString()}>
            {formatTokens(tokens)}
          </td>
          <td className="px-2 py-0.5 text-right">{price(per)}</td>
          <td className="py-0.5 pl-2 text-right">{usdSmall((tokens * per) / 1_000_000)}</td>
        </tr>
      ))}
      {(m.priced_differently || !m.in_price_list || long) && (
        <tr>
          <td colSpan={4} className="pb-2 pt-1 text-fg-muted">
            {!m.in_price_list && "This model isn't in the price list yet, so it is counted at the highest price in it. "}
            {long && `A prompt over ${formatTokens(long.over_tokens)} tokens costs more: ${price(long.input)} input, ${price(long.output)} output. `}
            {m.priced_differently && `These parts at today's prices don't add up to ${usdSmall(m.usd)}, which is what the calls cost when they were made.`}
          </td>
        </tr>
      )}
      <tr aria-hidden="true">
        <td colSpan={4} className="pb-1.5" />
      </tr>
    </tbody>
  );
}

/** A spender's name and the page it opens, in CoderHelm when there is one. */
function spenderName(s: UsageSpender): { name: string; href: string | null; outside: boolean } {
  if (s.kind === "pull_request") {
    if (!s.repo || !s.number) return { name: "A pull request in a repository that is no longer connected", href: null, outside: false };
    const inside = s.session_id ? reviewSessionHref(s.session_id) : prPanelHref(s.repo, s.number);
    return { name: `${s.repo} #${s.number}`, href: inside ?? prUrl(s.repo, s.number), outside: !inside };
  }
  const name = s.ticket || (s.run_id ? "A run without a ticket" : "A run that is no longer kept");
  return { name, href: s.run_id ? runHref(s.run_id) : null, outside: false };
}

function TopSpenders({ data, dim }: { data: UsageSpend; dim: boolean }) {
  return (
    <div className={`border-t border-line p-4 transition-opacity motion-reduce:transition-none ${dim ? "opacity-60" : ""}`}>
      <h3 className="text-section-title text-fg">Top runs and pull requests</h3>
      {data.top_since && (
        <p className="mt-1 text-xs text-fg-muted" data-testid="where-top-since">
          {data.top.length > 0 ? `From ${dateName(data.top_since)}. Spend by run and pull request wasn't kept before that.` : ""}
        </p>
      )}
      {data.top.length === 0 ? (
        <p className="mt-2 text-sm text-fg-muted">None to show: spend by run and pull request wasn&apos;t kept for this period, or none of it belonged to one.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line" aria-label="Top spenders">
          {data.top.map((s, i) => {
            const { name, href, outside } = spenderName(s);
            const link = `rounded-sm font-medium text-fg underline-offset-4 hover:underline ${focusRing}`;
            return (
              <li key={`${name}-${i}`} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p>
                    {href && outside && (
                      <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
                        {name}
                      </a>
                    )}
                    {href && !outside && (
                      <Link href={href} className={link}>
                        {name}
                      </Link>
                    )}
                    {!href && <span className="text-fg-secondary">{name}</span>}
                    {s.title && <span className="text-fg-secondary"> {s.title}</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    {s.features.join(", ")}
                    {s.days > 1 ? ` · on ${s.days} days` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-fg">{usdSmall(s.usd)}</p>
                  <p className="mt-0.5 text-xs text-fg-muted">{count(s.calls, "call")}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
