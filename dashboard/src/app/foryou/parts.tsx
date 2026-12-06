"use client";

// The For you page's pieces: a section, a row of what needs you, a sprint
// ticket with its fit band, CoderHelm's work, a pull request waiting on
// someone else, and an inline suggestion. The page (page.tsx) arranges them.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AlertCircleIcon, CheckIcon, ChevronRightIcon, CircleDotIcon, ClockIcon, HexagonIcon, InfoIcon, PullRequestIcon, RetryIcon, SendIcon, XIcon } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { waited, type DismissReason, type Fit, type NeedItem, type Suggestion, type Ticket, type WaitingItem, type Withdrawn, type Work } from "@/lib/foryou";

/** CoderHelm's own mark beside what it does or suggests. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-5 w-5 shrink-0 items-center justify-center text-sky-300 ${className}`}>
      <HexagonIcon />
    </span>
  );
}

const DOT: Record<string, string> = { needs: "bg-amber-400", working: "bg-sky-400", sprint: "bg-zinc-500", waiting: "bg-zinc-500", later: "bg-zinc-500" };

export function Section({ id, title, count, lead, children, tone = "sprint", aside }: { id: string; title: string; count?: number; lead?: ReactNode; children: ReactNode; tone?: string; aside?: ReactNode }) {
  return (
    <section aria-labelledby={`h-${id}`} data-section={id} data-testid={`fy-section-${id}`} className="min-w-0">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 translate-y-[-1px] rounded-full ${DOT[tone] ?? DOT.sprint}`} />
        <h2 id={`h-${id}`} className="text-base font-semibold text-zinc-100">
          {title}
        </h2>
        {count !== undefined && <span className="text-sm text-zinc-400">{count}</span>}
        {lead && <span className="text-sm text-zinc-400">{lead}</span>}
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="min-w-0 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/50 divide-y divide-zinc-800">
      {children}
    </div>
  );
}

export function GroupHead({ title, count, oldest }: { title: ReactNode; count: number; oldest?: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-zinc-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
      <span className="flex items-center gap-2">{title}</span>
      <span className="font-normal">{count}</span>
      {oldest && <span className="ml-auto font-normal normal-case tracking-normal text-zinc-400">oldest {waited(oldest)}</span>}
    </div>
  );
}

/** A person's initial. `named` when their name is written beside it, so it isn't read twice. */
function Avatar({ login, named = false }: { login: string | null | undefined; named?: boolean }) {
  if (!login) return null;
  const letter = login.replace(/^@/, "").charAt(0).toUpperCase();
  return (
    <span title={`@${login}`} aria-hidden={named || undefined} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-xs font-semibold text-zinc-100">
      <span aria-hidden="true">{letter}</span>
      {!named && <span className="sr-only">@{login}</span>}
    </span>
  );
}

const LABEL_TONE: Record<string, string> = {
  reviews: "text-amber-300",
  returned: "text-amber-300",
  asks: "text-sky-300",
  failing: "text-red-300",
  not_requested: "text-zinc-400",
};

/** One thing waiting on you: what it is, why it is your turn, how long it waited, and its action. */
export function NeedRow({
  item,
  focused,
  onSnooze,
  onDone,
  children,
}: {
  item: NeedItem;
  focused: boolean;
  onSnooze: () => void;
  onDone: () => void;
  children?: ReactNode;
}) {
  const tone = item.kind === "checks_failing" ? LABEL_TONE.failing : item.kind === "not_requested" ? LABEL_TONE.not_requested : LABEL_TONE[item.group];
  const external = item.action?.href.startsWith("http");
  return (
    <div
      data-fy-row=""
      data-key={item.key}
      data-testid="fy-need"
      data-group={item.group}
      data-kind={item.kind}
      tabIndex={-1}
      className={`px-4 py-3 outline-none ${focused ? "bg-zinc-800/60 ring-1 ring-inset ring-zinc-600" : ""}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className={`font-medium ${tone}`}>{item.label}</span>
        <span className="min-w-0 text-zinc-400 [overflow-wrap:anywhere]">{item.where}</span>
        {item.since && (
          <span className="ml-auto whitespace-nowrap text-zinc-400">
            {item.suggested ? "opened" : "waiting"} <b className="font-semibold text-zinc-200">{waited(item.since)}</b>
          </span>
        )}
      </div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 sm:flex-nowrap">
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <div className="text-sm font-medium text-zinc-100">
            {item.href ? (
              <a href={item.href} className={`rounded hover:underline ${focusRing}`} {...(item.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
                {item.title}
              </a>
            ) : (
              item.title
            )}
          </div>
          {item.why && <p className={`mt-0.5 text-sm ${item.suggested ? "text-zinc-400" : tone}`}>{item.why}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {item.by_coderhelm && !item.suggested ? <Mark /> : <Avatar login={item.who} />}
          {item.action &&
            (external ? (
              <a
                href={item.action.href}
                data-testid="fy-need-action"
                data-primary=""
                className={`${buttonClass(item.group === "asks" ? "secondary" : "primary", "sm")} whitespace-nowrap`}
                target="_blank"
                rel="noreferrer"
              >
                {item.action.label}
              </a>
            ) : (
              <Link href={item.action.href} data-testid="fy-need-action" data-primary="" className={`${buttonClass(item.group === "asks" ? "secondary" : "primary", "sm")} whitespace-nowrap`}>
                {item.action.label}
              </Link>
            ))}
          {!item.suggested && (
            <>
              <button type="button" onClick={onSnooze} className={buttonClass("ghost", "sm")} aria-label={`Snooze ${item.where} until tomorrow 9:00`} title="Snooze until tomorrow 9:00 (H)" data-testid="fy-snooze">
                <ClockIcon />
              </button>
              <button type="button" onClick={onDone} className={buttonClass("ghost", "sm")} aria-label={`Mark ${item.where} done`} title="Mark done (D)" data-testid="fy-done">
                <CheckIcon />
              </button>
            </>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

const BAND_TONE: Record<string, string> = {
  good: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  maybe: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  not: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
};

/** The fit band, with its reasons and what is missing one click away. */
export function FitBadge({ ticket, fit }: { ticket: string; fit: Fit }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" data-testid="fy-fit" data-band={fit.band} className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium max-md:min-h-11 ${BAND_TONE[fit.band]} ${focusRing}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {fit.label}
          <span className="sr-only">: why</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-3" data-testid="fy-fit-why">
        <p className="mb-2 flex items-center gap-2 font-semibold text-zinc-100">
          {fit.label} <span className="text-zinc-400">{ticket}</span>
        </p>
        {fit.why.length > 0 && (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Why</p>
            <ul className="mb-2 mt-1 space-y-1">
              {fit.why.map((w) => (
                <li key={w} className="flex gap-2">
                  <span aria-hidden="true" className="mt-0.5 text-emerald-400">
                    <CheckIcon />
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {fit.missing.length > 0 && (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">{fit.band === "not" ? "Why not" : "What's missing"}</p>
            <ul className="mt-1 space-y-1">
              {fit.missing.map((w) => (
                <li key={w} className="flex gap-2">
                  <span aria-hidden="true" className={`mt-0.5 ${fit.band === "not" ? "text-zinc-400" : "text-amber-300"}`}>
                    {fit.band === "not" ? <XIcon /> : <InfoIcon />}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 border-t border-zinc-800 pt-2 text-xs text-zinc-400">
          Bands, not scores. Agent pull requests for docs, CI and small fixes merge most often; security, performance and work across repositories merge least.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function StatusDot({ category }: { category: string }) {
  const tone = category === "indeterminate" ? "text-amber-300" : category === "done" ? "text-emerald-300" : "text-zinc-400";
  return (
    <span aria-hidden="true" className={tone}>
      <CircleDotIcon />
    </span>
  );
}

/** One sprint ticket: its status, points and repositories, its fit, and what CoderHelm is doing with it. */
export function TicketRow({
  t,
  focused,
  suggestionShown,
  onGive,
  onPlanFirst,
  children,
}: {
  t: Ticket;
  focused: boolean;
  /** A suggestion under the row already offers Give: the row's own button hides. */
  suggestionShown: boolean;
  onGive: () => void;
  onPlanFirst: () => void;
  children?: ReactNode;
}) {
  const d = t.delegated;
  return (
    <div data-fy-row="" data-key={`ticket:${t.key}`} data-testid="fy-ticket" data-ticket={t.key} tabIndex={-1} className={`px-4 py-3 outline-none ${focused ? "bg-zinc-800/60 ring-1 ring-inset ring-zinc-600" : ""}`}>
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <span className="w-20 shrink-0 pt-0.5 text-xs text-zinc-400">{t.key}</span>
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-sm font-medium text-zinc-100">
            {t.url ? (
              <a href={t.url} target="_blank" rel="noreferrer" className={`rounded hover:underline ${focusRing}`}>
                {t.title}
              </a>
            ) : (
              t.title
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
            {d ? (
              <span className="flex items-center gap-1 text-sky-300">
                <StatusDot category="new" /> Delegated to CoderHelm
              </span>
            ) : (
              <span className={`flex items-center gap-1 ${t.status_category === "indeterminate" ? "text-amber-300" : ""}`}>
                <StatusDot category={t.status_category} /> {t.status}
              </span>
            )}
            {t.points != null && <span className="rounded border border-zinc-700 px-1.5">{t.points} pt</span>}
            {t.repos.length > 0 && <span className="[overflow-wrap:anywhere]">{t.repos.join(", ")}</span>}
            {d && <span>You own it</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {d ? (
            <span data-testid="fy-delegated" data-stage={d.stage} className={`flex items-center gap-1.5 text-xs ${d.waiting_on_you ? "text-amber-300" : d.stage === "not_started" ? "text-red-300" : "text-sky-300"}`}>
              <Mark />
              {d.waiting_on_you ? "waiting on you" : d.label}
              {d.run_id && (
                <Link href={`/runs/detail?id=${encodeURIComponent(d.run_id)}`} className={linkButton}>
                  <span className="sr-only">Open the run for {t.key}</span>
                  <ChevronRightIcon />
                </Link>
              )}
            </span>
          ) : t.note ? (
            <span className="text-xs text-zinc-400">{t.note}</span>
          ) : null}
          {t.fit && <FitBadge ticket={t.key} fit={t.fit} />}
          {t.fit?.band === "good" && !d && !suggestionShown && (
            <button type="button" onClick={onGive} data-testid="fy-give" data-primary="" className={`${buttonClass("secondary", "sm")} gap-1.5 border-sky-400/40 text-sky-200`}>
              <Mark className="h-4 w-4" />
              Give to CoderHelm
            </button>
          )}
          {t.fit?.band === "maybe" && !d && (
            <button type="button" onClick={onPlanFirst} data-testid="fy-plan-first" data-primary="" className={buttonClass("secondary", "sm")}>
              Draft a plan first
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

const STAGES: { key: Work["stage"]; label: string }[] = [
  { key: "planning", label: "Planning" },
  { key: "coding", label: "Coding" },
  { key: "ci", label: "CI" },
  { key: "waiting", label: "Waiting on you" },
  { key: "pr_ready", label: "PR ready" },
];

/** One run CoderHelm is doing for you, with its stage on a bar. */
export function WorkCard({ w, started }: { w: Work; started: string }) {
  const at = STAGES.findIndex((s) => s.key === w.stage);
  return (
    <div data-testid="fy-work" data-run={w.run_id} className="px-4 py-4">
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        <Mark className="mt-0.5" />
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap gap-x-2 text-xs text-zinc-400">
            {w.ticket && <span>{w.ticket}</span>}
            <span>{w.repo}</span>
            <span>started {started}</span>
          </div>
          <div className="text-sm font-medium text-zinc-100">{w.title}</div>
          <div className="text-xs text-zinc-400">Assigned by you · you stay the owner, CoderHelm is the delegate</div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${w.waiting_on_you ? "border-amber-400/40 bg-amber-400/10 text-amber-200" : "border-sky-400/40 bg-sky-400/10 text-sky-200"}`}>
          {w.stage_label}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-1" aria-label={`Stage: ${w.stage_label}`}>
        {STAGES.map((s, i) => (
          <li key={s.key} className="min-w-0">
            <span aria-hidden="true" className={`block h-1 rounded ${i < at ? "bg-sky-700" : i === at ? (w.waiting_on_you ? "bg-amber-400" : "bg-sky-400") : "bg-zinc-800"}`} />
            <span className={`mt-1 block truncate text-xs ${i === at ? (w.waiting_on_you ? "font-medium text-amber-300" : "font-medium text-sky-300") : "text-zinc-400"}`} aria-current={i === at ? "step" : undefined}>
              {s.label}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="min-w-0 flex-1 basis-56 text-zinc-300">{w.waiting_on_you ? "It waits on you: the question or approval is in Needs you now." : w.note}</p>
        <Link href={w.href} className={linkButton}>
          Open run
        </Link>
        {w.pr ? (
          <a href={w.pr.url} target="_blank" rel="noreferrer" className={linkButton}>
            <PullRequestIcon /> <span className="ml-1">#{w.pr.number}</span>
          </a>
        ) : (
          <span className="text-xs text-zinc-400">no PR yet</span>
        )}
        {w.plan_first && <span className="text-xs text-zinc-400">Plan first: it waits for your OK before coding</span>}
      </div>
    </div>
  );
}

/** One of your pull requests where someone else has the turn. */
export function WaitingRow({ w }: { w: WaitingItem }) {
  return (
    <div data-testid="fy-waiting" data-key={w.key} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span>{w.where}</span>
          {w.by_coderhelm && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 px-2 text-sky-200">
              <Mark className="h-4 w-4" /> by CoderHelm for you
            </span>
          )}
        </div>
        <a href={w.href} target="_blank" rel="noreferrer" className={`mt-0.5 block rounded text-sm font-medium text-zinc-100 hover:underline ${focusRing}`}>
          {w.title}
        </a>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span>Next:</span>
          {w.next.who ? (
            <>
              <Avatar login={w.next.who} named />
              <span className="text-zinc-200">@{w.next.who}</span>
            </>
          ) : (
            <span className="text-zinc-200">{w.next.turn === "coderhelm" ? "CoderHelm" : w.next.turn === "machines" ? "checks" : "someone"}</span>
          )}
          <span>· {w.next.what}</span>
          {w.since && <span>· {waited(w.since)}</span>}
        </div>
      </div>
      {w.next.who && (
        <a href={w.nudge_href ?? w.href} target="_blank" rel="noreferrer" className={`${buttonClass("ghost", "sm")} gap-1.5`} aria-label={`Nudge @${w.next.who} on ${w.where}`} title="Opens the pull request so you can ping them">
          <SendIcon /> Nudge
        </a>
      )}
    </div>
  );
}

type Local = { state: "reasons" } | { state: "said"; msg: string; undo?: () => void } | null;

/**
 * A suggestion, under the row it acts on: what accepting does, the one
 * signal on the line, effort and deadline, Why? with every signal and when
 * it was read, Snooze and a one-click dismiss that then offers reasons.
 */
export function SuggestionBlock({
  s,
  local,
  onAccept,
  onDismiss,
  onReason,
  onSnooze,
  onUndo,
}: {
  s: Suggestion;
  local: Local;
  onAccept: () => void;
  onDismiss: () => void;
  onReason: (r: DismissReason) => void;
  onSnooze: (when: "later_today" | "tomorrow" | "after_sprint") => void;
  onUndo: () => void;
}) {
  const [why, setWhy] = useState(false);
  const box = "mt-3 rounded-r-lg border-l-2 border-dashed border-sky-400/40 bg-sky-400/5 px-4 py-3";
  if (local?.state === "reasons") {
    return (
      <div className={`${box} flex flex-wrap items-center gap-2 text-sm`} role="group" aria-label="Suggestion hidden" data-testid="fy-sug-reasons" data-key={s.key}>
        <Mark />
        <span className="text-zinc-300">Hidden. Tell CoderHelm why, if you like:</span>
        <span className="flex flex-wrap gap-2">
          {s.dismiss_reasons.map((r) => (
            <button key={r.code} type="button" onClick={() => onReason(r)} data-testid="fy-reason" data-reason={r.code} className={`${buttonClass("secondary", "sm")} rounded-full`}>
              {r.code === "dont_suggest_kind" ? "Don’t suggest this kind" : r.label}
            </button>
          ))}
        </span>
        <button type="button" onClick={onUndo} className={`${buttonClass("ghost", "sm")} ml-auto`} data-testid="fy-sug-undo">
          Undo
        </button>
      </div>
    );
  }
  if (local?.state === "said") {
    return (
      <div className={`${box} flex flex-wrap items-center gap-2 text-sm`} role="status" data-testid="fy-sug-said" data-key={s.key}>
        <span aria-hidden="true" className="text-emerald-400">
          <CheckIcon />
        </span>
        <span className="min-w-0 flex-1 text-zinc-300">{local.msg}</span>
        {local.undo && (
          <button type="button" onClick={local.undo} className={buttonClass("ghost", "sm")} data-testid="fy-sug-undo">
            Undo
          </button>
        )}
      </div>
    );
  }
  const meta = [s.effort, s.deadline].filter(Boolean).join(" · ");
  return (
    <div className={box} role="group" aria-label={`Suggested by CoderHelm: ${s.text}`} data-testid="fy-suggestion" data-key={s.key} data-kind={s.kind} id={`sg-${s.key.replace(/[^a-zA-Z0-9-]/g, "-")}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-sky-300">
              <Mark className="h-4 w-4" />
              Suggested
            </span>
            <span className="font-medium text-zinc-100">{s.text}</span>
          </p>
          {s.back_because && <p className="mt-0.5 text-xs text-sky-200">{s.back_because}</p>}
          <p className="mt-0.5 text-sm text-zinc-200" data-testid="fy-sug-reason">
            {s.reason}
          </p>
          {meta && <p className="mt-0.5 text-xs text-zinc-400">{meta}</p>}
        </div>
        <button type="button" onClick={onDismiss} aria-label={`Dismiss: ${s.text}`} data-testid="fy-sug-dismiss" className={buttonClass("ghost", "sm")}>
          <XIcon />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onAccept} data-testid="fy-sug-accept" data-primary="" className={`${buttonClass("secondary", "sm")} border-sky-400/40 text-sky-200`}>
          {s.action}
        </button>
        <button type="button" onClick={() => setWhy((v) => !v)} aria-expanded={why} data-testid="fy-sug-why" className={buttonClass("ghost", "sm")}>
          Why?
        </button>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={`${buttonClass("ghost", "sm")} gap-1`} data-testid="fy-sug-snooze">
              <RetryIcon /> Snooze
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-60 p-1" data-testid="fy-snooze-menu">
            {(
              [
                ["later_today", "Later today", "Back in 4 hours"],
                ["tomorrow", "Tomorrow", "Back at 9:00"],
                ["after_sprint", "After the sprint", "Back when it ends"],
              ] as const
            ).map(([k, l, h]) => (
              <button key={k} type="button" onClick={() => onSnooze(k)} data-when={k} className={`flex w-full flex-col items-start rounded px-3 py-2 text-left hover:bg-zinc-800 ${focusRing}`}>
                <span className="text-sm text-zinc-100">{l}</span>
                <span className="text-xs text-zinc-400">{h}</span>
              </button>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {why && (
        <div className="mt-3 rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-sm" data-testid="fy-sug-why-panel">
          <p className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-zinc-100">Why CoderHelm suggested this</span>
            <span className="text-xs text-zinc-400">as of {new Date(s.as_of).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
          </p>
          <ul className="mt-2 space-y-1">
            {s.evidence.map((e) => (
              <li key={e.text} className="flex gap-2 text-zinc-300">
                <span aria-hidden="true" className="mt-0.5 text-emerald-400">
                  <CheckIcon />
                </span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {e.href ? (
                    <a href={e.href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                      {e.text}
                    </a>
                  ) : (
                    e.text
                  )}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 border-t border-zinc-800 pt-2 sm:grid-cols-[8rem_1fr]">
            <dt className="text-zinc-400">If you accept</dt>
            <dd className="text-zinc-200">{s.effect}</dd>
            <dt className="text-zinc-400">Shown because</dt>
            <dd className="text-zinc-200">It is new or changed since you last looked. CoderHelm withdraws it by itself if that changes.</dd>
          </dl>
        </div>
      )}
    </div>
  );
}

/** A suggestion taken back since you saw it, said once, until OK. */
export function WithdrawnRow({ w, onOk }: { w: Withdrawn; onOk: () => void }) {
  const picked = w.withdrawn_reason.startsWith("Someone else picked it up");
  const head = picked ? "No longer suggested: someone else picked it up." : `No longer suggested: ${w.text}.`;
  const rest = picked ? w.withdrawn_reason.replace(/^Someone else picked it up:\s*/, "") : w.withdrawn_reason;
  return (
    <div role="status" data-testid="fy-withdrawn" data-key={w.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm text-zinc-400">
      <Mark />
      <span className="min-w-0 flex-1 basis-56">
        <b className="font-medium text-zinc-200">{head}</b> {rest && `${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`}
      </span>
      <button type="button" onClick={onOk} className={buttonClass("ghost", "sm")}>
        OK
      </button>
    </div>
  );
}

export function SourceProblem({ name, detail }: { name: string; detail: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-amber-200" data-testid="fy-source-problem">
      <span aria-hidden="true" className="mt-0.5">
        <AlertCircleIcon />
      </span>
      <span>
        {name} couldn&rsquo;t be read: {detail}
      </span>
    </p>
  );
}
