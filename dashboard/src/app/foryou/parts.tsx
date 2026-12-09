"use client";

// The For you page's pieces: a section, a row of what needs you, a sprint
// ticket with its fit band, CoderHelm's work, a pull request waiting on
// someone else, and an inline suggestion. The page (page.tsx) arranges them.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AlertCircleIcon, CheckIcon, ChevronRightIcon, CircleDotIcon, ClockIcon, HexagonIcon, InfoIcon, PullRequestIcon, RetryIcon, SendIcon, XIcon } from "@/components/icons";
import { SectionHeading } from "@/components/page";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { PlanSteps } from "./plan";
import { cutAtWord, waited, type ActOp, type DismissReason, type Fit, type MoreAction, type NeedItem, type Note, type Suggestion, type Ticket, type WaitingItem, type WaitingSummary, type UnownedItem, type Withdrawn, type Work } from "@/lib/foryou";
import { runHref } from "@/lib/links";

/** CoderHelm's own mark beside what it does or suggests. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-5 w-5 shrink-0 items-center justify-center text-accent ${className}`}>
      <HexagonIcon />
    </span>
  );
}

const DOT: Record<string, string> = { needs: "bg-warn-solid", working: "bg-accent-solid", sprint: "bg-neutral-solid", waiting: "bg-neutral-solid", later: "bg-neutral-solid" };

export function Section({ id, title, count, lead, children, tone = "sprint", aside }: { id: string; title: string; count?: number; lead?: ReactNode; children: ReactNode; tone?: string; aside?: ReactNode }) {
  return (
    <section aria-labelledby={`h-${id}`} data-section={id} data-testid={`fy-section-${id}`} className="min-w-0">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 translate-y-[-1px] rounded-full ${DOT[tone] ?? DOT.sprint}`} />
        <h2 id={`h-${id}`} className="text-base font-semibold text-fg-strong">
          {title}
        </h2>
        {count !== undefined && <span className="text-sm text-fg-muted">{count}</span>}
        {lead && <span className="text-sm text-fg-muted">{lead}</span>}
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface divide-y divide-line">
      {children}
    </div>
  );
}

export function GroupHead({ title, count, oldest }: { title: ReactNode; count: number; oldest?: string | null }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-line bg-inset px-4 py-2">
      <SectionHeading level={3} count={count} className="items-center">
        <span className="flex items-center gap-2">{title}</span>
      </SectionHeading>
      {oldest && <span className="ml-auto text-xs text-fg-muted">oldest {waited(oldest)}</span>}
    </div>
  );
}

/** Text that may hold `code` (commit ids, commands): the backticks become code, never shown raw. */
const WHY_CUT = 240;

/** A reason cut at a word, with a More link for the rest. */
export function Clamped({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { head, cut } = cutAtWord(text, WHY_CUT);
  if (!cut) return <Inline text={text} />;
  return (
    <>
      <Inline text={open ? text : head} />{" "}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`rounded text-accent underline underline-offset-4 ${focusRing}`} data-testid="fy-more-text">
        {open ? "Less" : "More"}
      </button>
    </>
  );
}

export function Inline({ text }: { text: string }) {
  const parts = text.split(/`([^`\n]+)`/g);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <code key={i} className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg">
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  );
}

/** A person's initial. `named` when their name is written beside it, so it isn't read twice. */
function Avatar({ login, named = false }: { login: string | null | undefined; named?: boolean }) {
  if (!login) return null;
  const letter = login.replace(/^@/, "").charAt(0).toUpperCase();
  return (
    <span title={`@${login}`} aria-hidden={named || undefined} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-control-hover text-xs font-semibold text-fg-strong">
      <span aria-hidden="true">{letter}</span>
      {!named && <span className="sr-only">@{login}</span>}
    </span>
  );
}

const LABEL_TONE: Record<string, string> = {
  fix: "text-bad",
  reviews: "text-warn",
  returned: "text-warn",
  asks: "text-accent",
  failing: "text-bad",
  not_requested: "text-fg-muted",
  ready: "text-good",
};

/** A file path as code; a long one wraps instead of pushing the page sideways. */
function Path({ p }: { p: string }) {
  return <code className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg [overflow-wrap:anywhere]">{p}</code>;
}

/** Up to `max` paths, then how many more. */
function Paths({ files, max = 3 }: { files: string[]; max?: number }) {
  const shown = files.slice(0, max);
  return (
    <>
      {shown.map((f, i) => (
        <span key={f}>
          {i > 0 && ", "}
          <Path p={f} />
        </span>
      ))}
      {files.length > max && <span>{` and ${files.length - max} more`}</span>}
    </>
  );
}

/** Muted lines under a row (a flaky failure, say). A note is never a task of its own. */
export function Notes({ notes }: { notes?: Note[] }) {
  if (!notes?.length) return null;
  return (
    <ul className="mt-2 space-y-1" data-testid="fy-notes">
      {notes.map((n) => (
        <li key={n.text} data-testid="fy-note" className="flex min-w-0 items-start gap-1.5 text-xs text-fg-muted">
          <span aria-hidden="true" className="mt-px shrink-0">
            <InfoIcon />
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {n.href ? (
              <a href={n.href} target="_blank" rel="noreferrer" className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`}>
                <Inline text={n.text} />
              </a>
            ) : (
              <Inline text={n.text} />
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

const ago = (since: string | null | undefined) => {
  const w = waited(since);
  return !w ? "" : w === "just now" ? w : `${w} ago`;
};

/** One thing waiting on you: what it is, why it is your turn, how long it waited, and its action. */
export function NeedRow({
  item,
  focused,
  onSnooze,
  onDone,
  onOpenPlan,
  onAct,
  acting = null,
  onGive,
  primary = false,
  children,
}: {
  item: NeedItem;
  focused: boolean;
  /** The one row whose action is the page's primary button (the top of the list). */
  primary?: boolean;
  onSnooze: () => void;
  onDone: () => void;
  /** A plan waiting for the person's OK opens here, in the plan sheet. */
  onOpenPlan?: (run: string) => void;
  /** A secondary op (Ask CoderHelm to fix, Revert, Merge), posted to the act route. */
  onAct?: (op: ActOp) => void;
  /** The op in flight on this row, if any. */
  acting?: ActOp | null;
  /** A sprint ticket at risk whose primary is Give to CoderHelm opens the Give preview here. */
  onGive?: () => void;
  children?: ReactNode;
}) {
  const tone =
    item.kind === "checks_failing" ? LABEL_TONE.failing : item.kind === "not_requested" ? LABEL_TONE.not_requested : item.kind === "ready_to_merge" ? LABEL_TONE.ready : LABEL_TONE[item.group];
  // Someone already started a fix: their fix is the primary, and the row's own action steps down to a secondary.
  const onIt = item.on_it ?? null;
  const action = onIt ? { label: "Open their fix", href: onIt.href } : item.action;
  const more: MoreAction[] = [...(onIt && item.action ? [{ label: item.action.label, href: item.action.href }] : []), ...(item.more ?? [])].filter((m) => m.href || (m.op && onAct));
  const external = action?.href.startsWith("http");
  // Revert and Merge ask once more before they post.
  const [confirm, setConfirm] = useState<ActOp | null>(null);
  const give = !onIt && item.kind === "sprint_risk" && !!onGive && /give/i.test(item.action?.label ?? "");
  return (
    <div
      data-fy-row=""
      data-key={item.key}
      data-testid="fy-need"
      data-group={item.group}
      data-kind={item.kind}
      data-on-it={onIt ? "" : undefined}
      tabIndex={-1}
      className={`px-4 py-3 outline-none ${focused ? "bg-hover ring-1 ring-inset ring-line-emphasis" : ""}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className={`font-medium ${tone}`}>{item.label}</span>
        <span className="min-w-0 text-fg-muted [overflow-wrap:anywhere]">{item.where}</span>
        {item.admin && (
          <span className="rounded-sm border border-line-strong px-1.5 text-fg-muted" data-testid="fy-admin">
            Team admin
          </span>
        )}
        {item.since && (
          <span className="ml-auto whitespace-nowrap text-fg-muted">
            {item.suggested ? "opened" : "waiting"} <b className="font-semibold text-fg">{waited(item.since)}</b>
          </span>
        )}
      </div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 lg:flex-nowrap">
        <div className="min-w-0 flex-1 max-lg:basis-full">
          <div className="text-sm font-medium text-fg-strong">
            {item.href ? (
              <a href={item.href} className={`rounded hover:underline ${focusRing}`} {...(item.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
                <Inline text={item.title} />
              </a>
            ) : (
              <Inline text={item.title} />
            )}
          </div>
          {item.why && (
            <p className={`mt-0.5 text-sm ${item.suggested ? "text-fg-muted" : tone}`}>
              <Clamped text={item.why} />
            </p>
          )}
          {onIt && (
            <p className="mt-1 flex min-w-0 items-start gap-1.5 text-xs text-fg-secondary" data-testid="fy-on-it">
              {onIt.who === "CoderHelm" ? <Mark className="h-4 w-4" /> : <Avatar login={onIt.who} named />}
              <span className="min-w-0 leading-5 [overflow-wrap:anywhere]">
                Someone&rsquo;s on it: <span className="font-medium text-fg">{onIt.who}</span>,{" "}
                <a href={onIt.href} target="_blank" rel="noreferrer" className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`}>
                  {onIt.what}
                </a>
                {onIt.since && <span className="whitespace-nowrap">, {ago(onIt.since)}</span>}
              </span>
            </p>
          )}
          {item.changed && (
            <p className="mt-1 text-xs leading-5 text-fg-muted" data-testid="fy-changed">
              Changed since you looked: {item.changed.commits} {item.changed.commits === 1 ? "commit" : "commits"}
              {item.changed.files.length > 0 && (
                <>
                  {" in "}
                  <Paths files={item.changed.files} />
                </>
              )}
              {item.changed.since_review_at && <span className="whitespace-nowrap">, you reviewed {ago(item.changed.since_review_at)}</span>}
            </p>
          )}
          {item.files && item.files.length > 0 && (
            <p className="mt-1 text-xs leading-5 text-fg-muted" data-testid="fy-files">
              {item.files.length === 1 ? "File" : "Files"}: <Paths files={item.files} max={4} />
            </p>
          )}
          {more.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="fy-more-actions">
              {more.map((m) =>
                m.op && confirm === m.op ? (
                  <span key={`op:${m.op}`} className="flex flex-wrap items-center gap-2 text-xs text-fg-secondary" data-testid="fy-confirm">
                    {m.op === "revert" ? "Open a revert pull request? It is never merged for you." : "Merge this pull request now?"}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirm(null);
                        onAct?.(m.op as ActOp);
                      }}
                      data-testid="fy-confirm-yes"
                      className={`${buttonClass("primary", "sm")} whitespace-nowrap`}
                    >
                      {m.op === "revert" ? "Open revert" : "Merge"}
                    </button>
                    <button type="button" onClick={() => setConfirm(null)} data-testid="fy-confirm-no" className={`${buttonClass("ghost", "sm")} whitespace-nowrap`}>
                      Cancel
                    </button>
                  </span>
                ) : m.op ? (
                  <button
                    key={`op:${m.op}`}
                    type="button"
                    onClick={() => (m.op === "revert" || m.op === "merge" ? setConfirm(m.op) : onAct?.(m.op as ActOp))}
                    disabled={!!acting}
                    aria-busy={acting === m.op || undefined}
                    data-testid="fy-act"
                    data-op={m.op}
                    className={`${buttonClass("secondary", "sm")} whitespace-nowrap`}
                  >
                    {acting === m.op ? `${m.label}…` : m.label}
                  </button>
                ) : (
                  <a
                    key={`href:${m.href}`}
                    href={m.href}
                    data-testid="fy-more-link"
                    className={`${buttonClass("secondary", "sm")} whitespace-nowrap`}
                    {...(m.href?.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                  >
                    {m.label}
                  </a>
                ),
              )}
            </div>
          )}
          <Notes notes={item.notes} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {item.by_coderhelm && !item.suggested ? <Mark /> : <Avatar login={item.who} />}
          {action &&
            (give ? (
              <button type="button" onClick={onGive} data-testid="fy-need-action" data-primary="" className={`${buttonClass(primary ? "primary" : "secondary", "sm")} whitespace-nowrap`}>
                {action.label}
              </button>
            ) : item.kind === "plan" && item.run_id && onOpenPlan ? (
              <button type="button" onClick={() => onOpenPlan(item.run_id as string)} data-testid="fy-need-action" data-primary="" className={`${buttonClass(primary ? "primary" : "secondary", "sm")} whitespace-nowrap`}>
                {action.label}
              </button>
            ) : external ? (
              <a
                href={action.href}
                data-testid="fy-need-action"
                data-primary=""
                className={`${buttonClass(primary ? "primary" : "secondary", "sm")} whitespace-nowrap`}
                target="_blank"
                rel="noreferrer"
              >
                {action.label}
              </a>
            ) : (
              <Link href={action.href} data-testid="fy-need-action" data-primary="" className={`${buttonClass(primary ? "primary" : "secondary", "sm")} whitespace-nowrap`}>
                {action.label}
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
  good: "border-good-line bg-good-soft text-good",
  maybe: "border-done-line bg-done-soft text-done",
  not: "border-line-strong bg-hover text-fg-secondary",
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
        <p className="mb-2 flex items-center gap-2 font-semibold text-fg-strong">
          {fit.label} <span className="text-fg-muted">{ticket}</span>
        </p>
        {fit.why.length > 0 && (
          <>
            <p className="text-section-title text-fg">Why</p>
            <ul className="mb-2 mt-1 space-y-1">
              {fit.why.map((w) => (
                <li key={w} className="flex gap-2">
                  <span aria-hidden="true" className="mt-0.5 text-good">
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
            <p className="text-section-title text-fg">{fit.band === "not" ? "Why not" : "What's missing"}</p>
            <ul className="mt-1 space-y-1">
              {fit.missing.map((w) => (
                <li key={w} className="flex gap-2">
                  <span aria-hidden="true" className={`mt-0.5 ${fit.band === "not" ? "text-fg-muted" : "text-warn"}`}>
                    {fit.band === "not" ? <XIcon /> : <InfoIcon />}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 border-t border-line pt-2 text-xs text-fg-muted">
          Bands, not scores. Agent pull requests for docs, CI and small fixes merge most often; security, performance and work across repositories merge least.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function StatusDot({ category }: { category: string }) {
  const tone = category === "indeterminate" ? "text-warn" : category === "done" ? "text-good" : "text-fg-muted";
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
    <div data-fy-row="" data-key={`ticket:${t.key}`} data-testid="fy-ticket" data-ticket={t.key} tabIndex={-1} className={`px-4 py-3 outline-none ${focused ? "bg-hover ring-1 ring-inset ring-line-emphasis" : ""}`}>
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <span className="w-20 shrink-0 pt-0.5 text-xs text-fg-muted">{t.key}</span>
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-sm font-medium text-fg-strong">
            {t.url ? (
              <a href={t.url} target="_blank" rel="noreferrer" className={`rounded hover:underline ${focusRing}`}>
                {t.title}
              </a>
            ) : (
              t.title
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
            {d ? (
              <span className="flex items-center gap-1 text-accent">
                <StatusDot category="new" /> Delegated to CoderHelm
              </span>
            ) : (
              <span className={`flex items-center gap-1 ${t.status_category === "indeterminate" ? "text-warn" : ""}`}>
                <StatusDot category={t.status_category} /> {t.status}
              </span>
            )}
            {t.points != null && <span className="rounded border border-line-strong px-1.5">{t.points} pt</span>}
            {t.repos.length > 0 && <span className="[overflow-wrap:anywhere]">{t.repos.join(", ")}</span>}
            {d && <span>You own it</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {d ? (
            <span data-testid="fy-delegated" data-stage={d.stage} className={`flex items-center gap-1.5 text-xs ${d.waiting_on_you ? "text-warn" : d.stage === "not_started" ? "text-bad" : "text-accent"}`}>
              <Mark />
              {d.waiting_on_you ? "waiting on you" : d.label}
              {d.run_id && (
                <Link href={runHref(d.run_id)} className={linkButton}>
                  <span className="sr-only">Open the run for {t.key}</span>
                  <ChevronRightIcon />
                </Link>
              )}
            </span>
          ) : t.note ? (
            <span className="text-xs text-fg-muted">{t.note}</span>
          ) : null}
          {t.fit && <FitBadge ticket={t.key} fit={t.fit} />}
          {t.fit?.band === "good" && !d && !suggestionShown && (
            <button type="button" onClick={onGive} data-testid="fy-give" data-primary="" className={`${buttonClass("secondary", "sm")} gap-1.5 border-accent-line text-accent`}>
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
          <div className="flex flex-wrap gap-x-2 text-xs text-fg-muted">
            {w.ticket && <span>{w.ticket}</span>}
            <span>{w.repo}</span>
            <span>started {started}</span>
          </div>
          <div className="text-sm font-medium text-fg-strong">{w.title}</div>
          <div className="text-xs text-fg-muted">Assigned by you · you stay the owner, CoderHelm is the delegate</div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${w.waiting_on_you ? "border-warn-line bg-warn-soft text-warn" : "border-accent-line bg-accent-soft text-accent"}`}>
          {w.stage_label}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-1" aria-label={`Stage: ${w.stage_label}`}>
        {STAGES.map((s, i) => (
          <li key={s.key} className="min-w-0">
            <span aria-hidden="true" className={`block h-1 rounded ${i < at ? "bg-accent-soft" : i === at ? (w.waiting_on_you ? "bg-warn-solid" : "bg-accent-solid") : "bg-control"}`} />
            <span className={`mt-1 block truncate text-xs ${i === at ? (w.waiting_on_you ? "font-medium text-warn" : "font-medium text-accent") : "text-fg-muted"}`} aria-current={i === at ? "step" : undefined}>
              {s.label}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="min-w-0 flex-1 basis-56 text-fg-secondary">{w.waiting_on_you ? "It waits on you: the question or approval is in Needs you now." : w.note}</p>
        <Link href={w.href} className={linkButton}>
          Open run
        </Link>
        {w.pr ? (
          <a href={w.pr.url} target="_blank" rel="noreferrer" className={linkButton}>
            <PullRequestIcon /> <span className="ml-1">#{w.pr.number}</span>
          </a>
        ) : (
          <span className="text-xs text-fg-muted">no PR yet</span>
        )}
        {w.plan_first && <span className="text-xs text-fg-muted">Plan first: it waits for your OK before coding</span>}
      </div>
      {w.stage !== "planning" && <PlanSteps run={w.run_id} />}
    </div>
  );
}

/** One of your pull requests where someone else has the turn. */
export function WaitingRow({ w, onNudge, onUnnudge }: { w: WaitingItem; onNudge?: (w: WaitingItem) => void; onUnnudge?: (w: WaitingItem) => void }) {
  const sent = w.nudge?.sent ?? null;
  const to = w.nudge ? w.nudge.to : w.next.who;
  return (
    <div data-testid="fy-waiting" data-key={w.key} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <span>{w.where}</span>
          {w.by_coderhelm && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent-line px-2 text-accent">
              <Mark className="h-4 w-4" /> by CoderHelm for you
            </span>
          )}
        </div>
        <a href={w.href} target="_blank" rel="noreferrer" className={`mt-0.5 block rounded text-sm font-medium text-fg-strong hover:underline ${focusRing}`}>
          {w.title}
        </a>
        <div className="mt-1 flex min-w-0 items-start gap-2 text-xs text-fg-muted">
          {w.next.who && <Avatar login={w.next.who} named />}
          <p className="min-w-0 flex-1 leading-5">
            Next: <span className="text-fg">{w.next.who ? `@${w.next.who}` : w.next.turn === "coderhelm" ? "CoderHelm" : w.next.turn === "machines" ? "checks" : "someone"}</span>
            {", "}
            {w.next.what}
            {w.since && <span className="whitespace-nowrap">{`, waiting ${waited(w.since)}`}</span>}
          </p>
        </div>
        <Notes notes={w.notes} />
      </div>
      {sent ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted" data-testid="fy-nudged">
          <span>
            {sent.mine ? "You nudged" : `@${sent.by} nudged`}{" "}
            <a href={sent.comment_url} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-4">
              @{sent.to}
            </a>{" "}
            {(() => {
              const ago = waited(new Date(sent.at * 1000).toISOString());
              return ago === "just now" ? ago : `${ago} ago`;
            })()}{" "}
            · one a day
          </span>
          {sent.mine && onUnnudge && (
            <button type="button" onClick={() => onUnnudge(w)} className={buttonClass("ghost", "sm")} data-testid="fy-unnudge">
              Undo
            </button>
          )}
        </div>
      ) : (
        to &&
        w.pr &&
        onNudge && (
          <button type="button" onClick={() => onNudge(w)} className={`${buttonClass("ghost", "sm")} gap-1.5`} aria-label={`Nudge @${to} on ${w.where}`} title={`Comments on the pull request, asking @${to} politely, from you. One a day; you can undo it.`} data-testid="fy-nudge">
            <SendIcon /> Nudge
          </button>
        )
      )}
    </div>
  );
}

/** A red main that blocks some of your PRs, one line at the top of Waiting on others. */
export function WaitingSummaryRow({ s }: { s: WaitingSummary }) {
  return (
    <div data-testid="fy-waiting-summary" data-key={s.key} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 bg-inset px-4 py-3">
      <p className="flex min-w-0 flex-1 basis-56 items-start gap-2 text-sm text-fg">
        <span aria-hidden="true" className="mt-0.5 shrink-0 text-bad">
          <AlertCircleIcon />
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{s.text}</span>
      </p>
      <Link href={s.href} className={`${buttonClass("ghost", "sm")} whitespace-nowrap`} aria-label={`See your PRs in ${s.repo}`}>
        See them
      </Link>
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
  const box = "mt-3 rounded-r-lg border-l-2 border-dashed border-accent-line bg-accent-soft px-4 py-3";
  if (local?.state === "reasons") {
    return (
      <div className={`${box} flex flex-wrap items-center gap-2 text-sm`} role="group" aria-label="Suggestion hidden" data-testid="fy-sug-reasons" data-key={s.key}>
        <Mark />
        <span className="text-fg-secondary">Hidden. Tell CoderHelm why, if you like:</span>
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
        <span aria-hidden="true" className="text-good">
          <CheckIcon />
        </span>
        <span className="min-w-0 flex-1 text-fg-secondary">{local.msg}</span>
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
            <span className="flex items-center gap-1 text-xs font-semibold text-info">
              <Mark className="h-4 w-4" />
              Suggested
            </span>
            <span className="font-medium text-fg-strong">{s.text}</span>
          </p>
          {s.back_because && <p className="mt-0.5 text-xs text-accent">{s.back_because}</p>}
          <p className="mt-0.5 text-sm text-fg" data-testid="fy-sug-reason">
            {s.reason}
          </p>
          {meta && <p className="mt-0.5 text-xs text-fg-muted">{meta}</p>}
        </div>
        <button type="button" onClick={onDismiss} aria-label={`Dismiss: ${s.text}`} data-testid="fy-sug-dismiss" className={buttonClass("ghost", "sm")}>
          <XIcon />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onAccept} data-testid="fy-sug-accept" data-primary="" className={`${buttonClass("secondary", "sm")} border-accent-line text-accent`}>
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
              <button key={k} type="button" onClick={() => onSnooze(k)} data-when={k} className={`flex w-full flex-col items-start rounded px-3 py-2 text-left hover:bg-control ${focusRing}`}>
                <span className="text-sm text-fg-strong">{l}</span>
                <span className="text-xs text-fg-muted">{h}</span>
              </button>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {why && (
        <div className="mt-3 rounded-lg border border-line-strong bg-inset p-3 text-sm" data-testid="fy-sug-why-panel">
          <p className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-fg-strong">Why CoderHelm suggested this</span>
            <span className="text-xs text-fg-muted">as of {new Date(s.as_of).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
          </p>
          <ul className="mt-2 space-y-1">
            {s.evidence.map((e) => (
              <li key={e.text} className="flex gap-2 text-fg-secondary">
                <span aria-hidden="true" className="mt-0.5 text-good">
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
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 border-t border-line pt-2 sm:grid-cols-[8rem_1fr]">
            <dt className="text-fg-muted">If you accept</dt>
            <dd className="text-fg">{s.effect}</dd>
            <dt className="text-fg-muted">Shown because</dt>
            <dd className="text-fg">It is new or changed since you last looked. CoderHelm withdraws it by itself if that changes.</dd>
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
    <div role="status" data-testid="fy-withdrawn" data-key={w.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm text-fg-muted">
      <Mark />
      <span className="min-w-0 flex-1 basis-56">
        <b className="font-medium text-fg">{head}</b> {rest && `${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`}
      </span>
      <button type="button" onClick={onOk} className={buttonClass("ghost", "sm")}>
        OK
      </button>
    </div>
  );
}

export function SourceProblem({ name, detail }: { name: string; detail: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-warn" data-testid="fy-source-problem">
      <span aria-hidden="true" className="mt-0.5">
        <AlertCircleIcon />
      </span>
      <span>
        {name} couldn&rsquo;t be read: {detail}
      </span>
    </p>
  );
}

/** Runs nobody owns, for an admin: collapsed, each with the reason no one was asked. */
export function UnownedLine({ u }: { u: { count: number; items: UnownedItem[] } }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Unowned" data-testid="fy-unowned" className="rounded-lg border border-line bg-surface">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="fy-unowned-list" className={`flex w-full flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-left ${focusRing}`} data-testid="fy-unowned-toggle">
        <span aria-hidden="true" className={`text-fg-muted transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
        <span className="font-semibold text-fg-strong">Unowned ({u.count})</span>
        <span className="ml-auto text-xs text-fg-muted">Runs waiting that nobody started and no ticket owner claims. Only admins see this.</span>
      </button>
      {open && (
        <ul id="fy-unowned-list" className="divide-y divide-line border-t border-line">
          {u.items.map((i) => (
            <li key={i.key} data-testid="fy-unowned-item" className="px-4 py-2.5 text-sm">
              <a href={i.href} className={`rounded font-medium text-fg-strong hover:underline ${focusRing}`}>
                {i.title}
              </a>
              <p className="text-xs text-fg-muted">
                {i.where} · {i.reason}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
