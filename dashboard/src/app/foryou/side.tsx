"use client";

// The right column (under the rest on a phone): what CoderHelm is doing for
// you, your sprint, your numbers, and one line about your accounts.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CheckIcon, InfoIcon, XIcon } from "@/components/icons";
import { EmptyState } from "@/components/empty-state";
import { MoreMenu } from "@/components/list/list";
import { SectionHeading } from "@/components/page";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { Problem } from "@/components/problem";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { identityWhy, jiraIdentityOf, duration, forYouChanged, type Fit, type ForYou, type Sprint, type Suggestion, type Ticket, type Work } from "@/lib/foryou";
import { runHref } from "@/lib/links";
import { ASSIGNED_TO_YOU } from "@/lib/ticket-words";
import { api } from "@/lib/api";
import { courseHref } from "@/lib/navigator";
import { changeStart } from "@/lib/start";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { SuggestionAnswer, SuggestionWhy, type SuggestionActions, type SuggestionSaid } from "./moves";
import { FIT_WORDS, Inline } from "./parts";
import { PlanSteps } from "./plan";

/** A titled block of the column: its heading, one quiet line, then the card. */
export function SideSection({ id, title, count, lead, children }: { id: string; title: string; count?: number; lead?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`h-${id}`} data-testid={`fy-section-${id}`} className="min-w-0">
      <SectionHeading id={`h-${id}`} count={count}>
        {title}
      </SectionHeading>
      {lead && <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">{lead}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

// ── CoderHelm is working for you ──────────────────────────────────────

const STEPS = ["Plan", "Code", "Checks", "Your answer", "Ready"];
const STEP_OF: Record<Work["stage"], number> = { planning: 0, coding: 1, ci: 2, waiting: 3, pr_ready: 4 };

/** "CI round 2" in plain words. */
const stageWords = (w: Work) => (w.stage_label || STEPS[STEP_OF[w.stage] ?? 0]).replace(/^CI round (\d+)$/i, "Checks, round $1").replace(/^CI$/, "Checks");

/** One run: what it is, how far along, and the one sentence on what happens now. */
function WorkRow({ w }: { w: Work }) {
  const at = STEP_OF[w.stage] ?? 0;
  const paused = w.stage === "waiting";
  const held = w.waiting_for;
  return (
    <li data-testid="fy-work" data-run={w.run_id} className="px-4 py-3">
      <Link href={w.href} className={`rounded text-sm font-medium text-fg-strong hover:underline [overflow-wrap:anywhere] ${focusRing}`}>
        <Inline text={w.title} />
      </Link>
      <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-fg-muted">
        {w.ticket && <span className="whitespace-nowrap">{w.ticket}</span>}
        <span className="[overflow-wrap:anywhere]">{w.repo}</span>
        {w.pr && (
          <a href={w.pr.url} target="_blank" rel="noreferrer" className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`}>
            Pull request #{w.pr.number}
          </a>
        )}
      </p>
      {/* A bar, not a list: the sentence under it says the same in words. */}
      <div className="mt-2.5 grid grid-cols-5 gap-1" aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s} className={`h-1 rounded-full ${held ? (i === 0 ? "border-t-4 border-dotted border-warn-solid" : "bg-control") : i < at ? "bg-accent-solid" : i === at ? (paused ? "bg-warn-solid" : "bg-accent") : "bg-control"}`} />
        ))}
      </div>
      {held ? (
        <>
          <p className="mt-2 text-xs text-fg-secondary [overflow-wrap:anywhere]" data-testid="fy-work-now">
            <span className="font-medium text-warn-strong">Waiting for {held.what}, then CoderHelm starts.</span> {w.note}
          </p>
          {held.by_order && w.ticket && <WaitActions ticket={w.ticket} />}
        </>
      ) : (
        <p className={`mt-2 text-xs [overflow-wrap:anywhere] ${paused ? "text-warn" : "text-fg-secondary"}`} data-testid="fy-work-now" aria-label={`Step ${at + 1} of 5`}>
          <span className={`font-medium ${paused ? "" : "text-fg"}`}>{paused ? "Paused" : stageWords(w)}.</span> {w.note}
        </p>
      )}
      {!held && !paused && w.stage !== "planning" && <PlanSteps run={w.run_id} />}
    </li>
  );
}

/** A ticket waiting for another one: start it now, change what it waits for (in Navigator), or cancel. */
export function WaitActions({ ticket }: { ticket: string }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      toast(await fn());
      forYouChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn't be done. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    const ok = await confirm({ title: `Cancel ${ticket}?`, message: `CoderHelm won't start ${ticket}, and it goes back to you. Its order rules stay.`, confirmLabel: "Cancel it", cancelLabel: "Keep waiting" });
    if (ok) await act(async () => (await api.courseGiveBack(ticket))?.message || `Cancelled: CoderHelm won't start ${ticket}.`);
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="fy-wait-actions">
      <button type="button" disabled={busy} onClick={() => void act(() => changeStart(ticket, { kind: "now" }))} className={buttonClass("secondary", "sm")} data-testid="fy-start-now-btn">
        Start now
      </button>
      <Link href={courseHref({ item: ticket })} className={buttonClass("ghost", "sm")} data-testid="fy-start-change">
        Change
      </Link>
      <button type="button" disabled={busy} onClick={() => void cancel()} className={buttonClass("ghost", "sm")} data-testid="fy-start-cancel">
        Cancel
      </button>
    </div>
  );
}

export function WorkCard({ working }: { working: Work[] }) {
  const [all, setAll] = useState(false);
  const shown = all || working.length <= 4 ? working : working.slice(0, 3);
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface" data-testid="fy-working">
      <ul className="divide-y divide-line">
        {shown.map((w) => (
          <WorkRow key={w.run_id} w={w} />
        ))}
      </ul>
      {working.length > 4 && <ShowMore all={all} rest={working.length - 3} onToggle={() => setAll((v) => !v)} />}
    </div>
  );
}

function ShowMore({ all, rest, onToggle }: { all: boolean; rest: number; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={all} className={`block w-full border-t border-line px-4 py-2 text-left text-sm text-accent hover:bg-hover ${focusRing}`}>
      {all ? "Show fewer" : `Show ${rest} more`}
    </button>
  );
}

// ── Your sprint ───────────────────────────────────────────────────────

type Part = "done" | "merged" | "review" | "progress" | "todo";
const PARTS: { key: Part; label: string; color: string }[] = [
  { key: "done", label: "done", color: "bg-done-solid" },
  { key: "merged", label: "merged", color: "bg-chart-1" },
  { key: "review", label: "in review", color: "bg-chart-3" },
  { key: "progress", label: "in progress", color: "bg-chart-5" },
  { key: "todo", label: "not started", color: "bg-neutral-solid" },
];

/** "acme/api#480 merged": the pull request, when it has merged and Jira hasn't moved the ticket yet. */
const mergedNote = (t: Ticket) => (!t.delegated && t.status_category !== "done" ? /^(\S+#\d+) merged$/i.exec(t.note ?? "")?.[1] ?? null : null);

function partOf(t: Ticket): Part {
  if (t.status_category === "done") return "done";
  // The server's own word, the one Navigator shows, wins over reading the status here.
  if (t.stage === "in_review") return "review";
  if (t.stage === "merged" || t.stage === "deployed") return "merged";
  if (t.stage === "building") return "progress";
  if (mergedNote(t)) return "merged";
  if (t.delegated) return t.delegated.stage === "pr_ready" ? "review" : "progress";
  if (t.status_category === "indeterminate") return /\b(review|qa|test|testing|uat)\b/i.test(t.status) ? "review" : "progress";
  return "todo";
}

/** What CoderHelm could do with a ticket, why, and the button that starts it. */
function FitLine({ t, s, onGive, onPlanFirst, a }: { t: Ticket; s: Suggestion | null; onGive: () => void; onPlanFirst: () => void; a: SuggestionActions }) {
  const fit = t.fit as Fit;
  const [open, setOpen] = useState(false);
  const why = fit.why ?? [];
  const missing = fit.missing ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" data-testid="fy-fit" data-band={fit.band} className={`min-h-6 rounded text-left underline decoration-line-emphasis underline-offset-4 hover:text-fg ${fit.band === "good" ? "text-accent" : "text-fg-secondary"} ${focusRing}`}>
          {FIT_WORDS[fit.band] ?? fit.label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-4" data-testid="fy-fit-why">
        <p className="text-sm font-semibold text-fg-strong">
          {FIT_WORDS[fit.band] ?? fit.label} <span className="font-normal text-fg-muted">{t.key}</span>
        </p>
        <ul className="mt-2 space-y-1 text-xs text-fg-secondary">
          {why.map((w) => (
            <li key={w} className="flex gap-2">
              <span aria-hidden="true" className="mt-0.5 text-good">
                <CheckIcon />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
            </li>
          ))}
          {missing.map((w) => (
            <li key={w} className="flex gap-2">
              <span aria-hidden="true" className={`mt-0.5 ${fit.band === "not" ? "text-fg-muted" : "text-warn"}`}>
                {fit.band === "not" ? <XIcon /> : <InfoIcon />}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
            </li>
          ))}
        </ul>
        {fit.band !== "not" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            {fit.band === "good" ? (
              <button type="button" onClick={() => { setOpen(false); onGive(); }} className={buttonClass("secondary", "sm")} data-testid="fy-give">
                Give to CoderHelm
              </button>
            ) : (
              <button type="button" onClick={() => { setOpen(false); onPlanFirst(); }} className={buttonClass("secondary", "sm")} data-testid="fy-plan-first">
                Draft a plan first
              </button>
            )}
            {s && (
              <button type="button" onClick={() => { setOpen(false); a.onDismiss(s); }} className={buttonClass("ghost", "sm")} data-testid="fy-sug-dismiss">
                Not useful
              </button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function TicketLine({ t, s, said, onGive, onPlanFirst, a }: { t: Ticket; s: Suggestion | null; said: SuggestionSaid | null; onGive: () => void; onPlanFirst: () => void; a: SuggestionActions }) {
  const part = partOf(t);
  const d = t.delegated;
  // Every sprint ticket here is assigned to the person; assigning it in Jira started nothing.
  const assigned = !d && part === "todo";
  return (
    <li data-testid="fy-ticket" data-ticket={t.key} className="px-4 py-2.5">
      {t.url ? (
        <a href={t.url} target="_blank" rel="noreferrer" className={`rounded text-sm text-fg hover:underline [overflow-wrap:anywhere] ${focusRing}`}>
          <Inline text={t.title} />
        </a>
      ) : (
        <span className="text-sm text-fg [overflow-wrap:anywhere]"><Inline text={t.title} /></span>
      )}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-muted">
        <span className="whitespace-nowrap">{t.key}</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${PARTS.find((p) => p.key === part)?.color}`} />
          {d ? (d.waiting_for ? `Waiting for ${d.waiting_for.what}, then CoderHelm starts` : d.stage === "not_started" ? d.label : "CoderHelm is on it") : part === "merged" ? `Merged, Jira still says ${t.status}` : part === "todo" ? (assigned ? ASSIGNED_TO_YOU : "Not started") : t.status}
        </span>
        {assigned && (
          <button type="button" onClick={onGive} className={`min-h-6 rounded text-accent underline underline-offset-4 hover:text-fg ${focusRing}`} data-testid="fy-assigned-give">
            Give to CoderHelm
          </button>
        )}
        {d?.run_id && (
          <Link href={runHref(d.run_id)} className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`} data-testid="fy-delegated">
            Open the run
          </Link>
        )}
        {!d && t.fit && <FitLine t={t} s={s} onGive={onGive} onPlanFirst={onPlanFirst} a={a} />}
        {/* The note may only repeat the status; a repository of the team's own needs no owner here. */}
        {!d && !t.fit && t.note && !/^in progress$|#\d+ closed$/i.test(t.note) && <span className="[overflow-wrap:anywhere]">{(mergedNote(t) ?? t.note).replace(/\b[\w.-]+\/([\w.-]+#\d+)/g, "$1")}</span>}
      </div>
      {s && said && (
        <div className="mt-2">
          <SuggestionAnswer s={s} said={said} a={a} />
        </div>
      )}
    </li>
  );
}

/** The sprint in one bar, one offer, and the tickets that show nowhere else on the page. */
export function SprintCard({
  sprint,
  shownAbove,
  gives,
  said,
  a,
  onGive,
  link,
}: {
  sprint: Sprint;
  /** Ticket keys the page already shows (a question, a run at work). */
  shownAbove: Set<string>;
  gives: Suggestion[];
  said: Record<string, SuggestionSaid>;
  a: SuggestionActions;
  onGive: (keys: string[], planFirst: boolean) => void;
  /** The "Is this you in Jira?" card, while the account isn't linked. */
  link: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState(false);
  if (sprint.state === "not_linked") return <>{link}</>;
  if (sprint.state === "unavailable")
    return (
      <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-muted" data-testid="fy-sprint-problem">
        {sprint.detail || "Your sprint isn’t here yet."} It arrives with the next update.
      </p>
    );
  if (sprint.state !== "ok")
    return (
      <Problem tone="warning" title={sprint.state === "app_old" ? "Your Jira app is older" : "Your sprint couldn't be read"} testId="fy-sprint-problem">
        {sprint.detail}
      </Problem>
    );
  if (!sprint.tickets.length)
    return (
      <EmptyState compact title="No open tickets in your sprint" testId="fy-sprint-empty">
        Tickets assigned to you in an open sprint show here.
      </EmptyState>
    );
  const counts = PARTS.map((p) => ({ ...p, n: sprint.tickets.filter((t) => partOf(t) === p.key).length })).filter((p) => p.n > 0);
  const rows = sprint.tickets.filter((t) => !shownAbove.has(t.key) && t.status_category !== "done");
  const elsewhere = sprint.tickets.filter((t) => shownAbove.has(t.key)).length;
  const offer = gives.filter((s) => !said[s.key]);
  const offerKeys = offer.map((s) => s.key.replace(/^give:/, ""));
  const shown = all || rows.length <= 7 ? rows : rows.slice(0, 6);
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface" data-testid="fy-sprint">
      <div className="px-4 py-3">
        <div className="flex h-2 gap-px overflow-hidden rounded-full" aria-hidden="true">
          {counts.map((p) => (
            <span key={p.key} className={p.color} style={{ flexGrow: p.n, flexBasis: 0 }} />
          ))}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" data-testid="fy-sprint-counts">
          {counts.map((p) => (
            <li key={p.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${p.color}`} />
              {p.n} {p.label}
            </li>
          ))}
        </ul>
      </div>
      {offer.length > 0 && (
        <div className="border-t border-line bg-accent-soft px-4 py-3" data-testid="fy-offer">
          <p className="text-sm text-fg">
            CoderHelm can do {offer.length === 1 ? offerKeys[0] : `${offer.length} of your tickets`}. You see what it will do before anything starts.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onGive(offerKeys, false)} className={buttonClass("secondary", "sm")} data-testid="fy-batch">
              Give {offer.length === 1 ? "it" : offer.length} to CoderHelm
            </button>
            <MoreMenu
              compact
              buttonLabel="More about this offer"
              items={[
                { label: why ? "Hide why" : `Why ${offer.length === 1 ? "this one" : "these"}`, onSelect: () => setWhy((v) => !v) },
                { label: "Not today", note: "Back tomorrow at 9:00 if it still applies", onSelect: () => offer.forEach((s) => a.onSnooze(s, "tomorrow")) },
              ]}
            />
          </div>
          {why && (
            <div className="mt-3 space-y-2">
              {offer.map((s) => (
                <div key={s.key}>
                  <p className="mb-1 text-xs font-medium text-fg">{s.key.replace(/^give:/, "")}</p>
                  <SuggestionWhy s={s} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((t) => {
            const s = gives.find((x) => x.target === `ticket:${t.key}`) ?? null;
            return <TicketLine key={t.key} t={t} s={s} said={s ? said[s.key] ?? null : null} a={a} onGive={() => onGive([t.key], false)} onPlanFirst={() => onGive([t.key], true)} />;
          })}
        </ul>
      )}
      {rows.length > 7 && <ShowMore all={all} rest={rows.length - 6} onToggle={() => setAll((v) => !v)} />}
      {elsewhere > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-fg-muted" data-testid="fy-sprint-above">
          {elsewhere} more {elsewhere === 1 ? "is" : "are"} shown above.
        </p>
      )}
    </div>
  );
}

// ── Your numbers, and your accounts ───────────────────────────────────

export function NumbersCard({ stats }: { stats: ForYou["stats"] }) {
  const mine = stats.review_turnaround;
  const team = stats.team_review;
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="fy-stats">
      {mine ? (
        <dl className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="text-sm text-fg-secondary">Your first review, usually within</dt>
          <dd className="text-lg font-semibold text-numeric text-fg-strong" data-testid="fy-stat-turnaround">
            {duration(mine.median_secs)}
          </dd>
        </dl>
      ) : (
        <p className="text-sm text-fg-secondary" data-testid="fy-stat-turnaround">
          No reviews were asked of you in the last 28 days.
        </p>
      )}
      <p className="mt-1 text-xs text-fg-muted">
        {mine && `${mine.reviews} ${mine.reviews === 1 ? "review" : "reviews"} in the last ${mine.days} days. `}
        {mine && team && <span data-testid="fy-stat-team">Your team usually takes {duration(team.median_secs)}. </span>}
        Only you see this.
      </p>
    </div>
  );
}

/** Both accounts in one line; Manage opens the sheet that links, changes and unlinks them. */
export function AccountsLine({ accounts, onManage }: { accounts: ForYou["accounts"]; onManage: () => void }) {
  const jira = accounts.jira;
  const identity = jiraIdentityOf(jira);
  const guessed = jira.state === "linked" && identity !== "linked";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted" data-testid="fy-accounts-line">
      <span className="[overflow-wrap:anywhere]">GitHub: {accounts.github.login ? `@${accounts.github.login}` : "not linked"}</span>
      <span className="[overflow-wrap:anywhere]">
        Jira: {jira.state === "linked" ? `${jira.name || "linked"}${guessed ? ` (not confirmed: ${identityWhy(identity) || "confirm it"})` : ""}` : jira.state === "not_connected" ? "not connected for your team" : "not linked"}
      </span>
      <button type="button" onClick={onManage} className={`${linkButton} text-xs`} data-testid="fy-accounts-open">
        Manage
      </button>
    </div>
  );
}
