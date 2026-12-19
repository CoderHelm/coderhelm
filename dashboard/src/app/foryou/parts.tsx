"use client";

// Small pieces the For you page's rows share: text that may hold code, file
// paths, notes, a person's initial, one of your pull requests waiting on
// someone else, and the runs nobody owns.

import Link from "next/link";
import { useState } from "react";
import { AlertCircleIcon, CheckIcon, ChevronRightIcon, HexagonIcon, InfoIcon, SendIcon, XIcon } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { buttonClass, focusRing } from "@/components/ui";
import { MoreButton } from "@/components/more-button";
import { cutAtWord, waited, type Fit, type Note, type UnownedItem, type WaitingItem, type WaitingSummary } from "@/lib/foryou";

/** CoderHelm's own mark beside what it does or suggests. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-5 w-5 shrink-0 items-center justify-center text-accent ${className}`}>
      <HexagonIcon />
    </span>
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
export function Avatar({ login, named = false }: { login: string | null | undefined; named?: boolean }) {
  if (!login) return null;
  const letter = login.replace(/^@/, "").charAt(0).toUpperCase();
  return (
    <span title={`@${login}`} aria-hidden={named || undefined} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-control-hover text-xs font-semibold text-fg-strong">
      <span aria-hidden="true">{letter}</span>
      {!named && <span className="sr-only">@{login}</span>}
    </span>
  );
}

/** A file path as code; a long one wraps instead of pushing the page sideways. */
function Path({ p }: { p: string }) {
  return <code className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg [overflow-wrap:anywhere]">{p}</code>;
}

/** Up to `max` paths, then a "2 more files" button that shows the rest. */
export function Paths({ files, max = 3 }: { files: string[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? files : files.slice(0, max);
  return (
    <>
      {shown.map((f, i) => (
        <span key={f}>
          {i > 0 && ", "}
          <Path p={f} />
        </span>
      ))}
      {files.length > max && (
        <>
          {" "}
          <MoreButton hidden={files.length - max} noun="file" open={all} onToggle={() => setAll((v) => !v)} testId="paths-more" />
        </>
      )}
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

export const ago = (since: string | null | undefined) => {
  const w = waited(since);
  return !w ? "" : w === "just now" ? w : `${w} ago`;
};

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
            {ago(new Date(sent.at * 1000).toISOString())}. One a day.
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
    <div data-testid="fy-waiting-summary" data-key={s.key} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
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

/** Runs nobody owns, for an admin: collapsed, each with the reason no one was asked. */
export function UnownedLine({ u }: { u: { count: number; items: UnownedItem[] } }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Unowned" data-testid="fy-unowned" className="rounded-lg border border-line bg-surface">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="fy-unowned-list" className={`flex w-full flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-left ${focusRing}`} data-testid="fy-unowned-toggle">
        <span aria-hidden="true" className={`text-fg-muted transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
        <span className="text-sm font-medium text-fg">{u.count} {u.count === 1 ? "run" : "runs"} with no owner</span>
        <span className="ml-auto text-xs text-fg-muted">Waiting, and nobody started {u.count === 1 ? "it" : "them"}. Only admins see this.</span>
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

/** What CoderHelm could do with a ticket, in plain words. */
export const FIT_WORDS: Record<Fit["band"], string> = { good: "CoderHelm can do it", maybe: "Needs a plan first", not: "Better for you" };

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
          {FIT_WORDS[fit.band] ?? fit.label}
          <span className="sr-only">: why</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-3" data-testid="fy-fit-why">
        <p className="mb-2 flex items-center gap-2 font-semibold text-fg-strong">
          {FIT_WORDS[fit.band] ?? fit.label} <span className="text-fg-muted">{ticket}</span>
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
