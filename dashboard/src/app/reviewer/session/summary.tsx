"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { ReviewSession, SessionCheck } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { formatDuration, StatusDot, StatusText, Time, TONES, type Tone } from "@/components/list";
import { InlineMarkdown, Markdown } from "@/components/markdown";
import { Skeleton } from "@/components/skeleton";
import { CheckIcon, ChevronRightIcon, WarningIcon, XIcon } from "@/components/icons";
import { focusRing, linkButton } from "@/components/ui";
import { FindingBody, FindingChips, FindingPlace, FindingTitle, FindingCard, sentence } from "../finding-card";
import type { Finding } from "../detail/findings";
import {
  checkLook,
  checksLabel,
  costLabel,
  type Decision,
  kindLabel,
  reviewHref,
  pageLook,
  sessionSeconds,
  triggerLabel,
  verificationLine,
} from "./session";
import { ExternalLink } from "./sections";

// The session page's own parts, in the order a person reads them: what was
// decided and why, what holds the merge, the checks that ran, the notes, and
// the run's details beside them.

const BORDER: Partial<Record<Tone, string>> = {
  danger: "border-l-red-400",
  success: "border-l-emerald-400",
  live: "border-l-sky-400",
  waiting: "border-l-amber-400",
  info: "border-l-blue-400",
};

/**
 * The opening card: the decision in a few words with its tone, one sentence
 * on why, what the PR does, and the counts that matter (what holds the merge,
 * the checks). Every state of a session has one.
 */
export function DecisionCard({
  d,
  counts,
  checks,
  summary,
  reviewUrl,
  live,
}: {
  d: Decision;
  /** "1 blocks the merge · 2 notes", or empty. */
  counts: string;
  checks: string;
  summary: string;
  reviewUrl: string;
  live: boolean;
}) {
  const facts = [counts, checks && `Checks: ${checks}`].filter(Boolean);
  return (
    <section
      className={`${cardClass} border-l-4 ${BORDER[d.tone] ?? "border-l-zinc-600"} space-y-2`}
      aria-labelledby="session-decision-title"
      data-testid="session-decision"
      data-tone={d.tone}
    >
      <h2 id="session-decision-title" className={`flex min-w-0 items-center gap-2 text-lg font-semibold ${TONES[d.tone].text}`}>
        <StatusDot tone={d.tone} live={live} className="!h-2.5 !w-2.5" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{d.headline}</span>
      </h2>
      <p className="max-w-prose text-sm leading-relaxed text-zinc-200 [overflow-wrap:anywhere]" data-testid="session-why">
        <InlineMarkdown>{d.why}</InlineMarkdown>
      </p>
      {summary && (
        <p className="max-w-prose text-sm text-zinc-400 [overflow-wrap:anywhere]" data-testid="session-change">
          <span className="text-zinc-300">The change: </span>
          <InlineMarkdown>{summary}</InlineMarkdown>
        </p>
      )}
      {(facts.length > 0 || reviewUrl) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-sm">
          {facts.map((f) => (
            <span key={f} className="text-zinc-300" data-testid="session-fact">
              {f}
            </span>
          ))}
          {reviewUrl && <ExternalLink href={reviewUrl}>See the review on GitHub</ExternalLink>}
        </div>
      )}
    </section>
  );
}

/** What holds the merge, open, each with its place, why it matters and the fix. */
export function BlockingFindings({ list, repo, sha }: { list: Finding[]; repo: string; sha: string }) {
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="session-blocking-title" data-testid="session-blocking">
      <SectionHeading id="session-blocking-title" count={list.length} danger>
        Blocks the merge
      </SectionHeading>
      <p className="mt-0.5 text-sm text-zinc-400">Fix {list.length === 1 ? "this" : "these"} before merging. Each links to the line on GitHub.</p>
      <ul className="mt-3 space-y-3">
        {list.map((f, i) => (
          <FindingCard key={`${f.file}:${f.line}:${i}`} f={f} repo={repo} sha={sha} id={`blocking-${i + 1}`} accent />
        ))}
      </ul>
    </section>
  );
}

/**
 * The findings that don't hold the merge, one line each, most serious first,
 * the whole list folded until opened. A line opens to its reasoning.
 */
export function NoteFindings({ list, repo, sha, title = "Notes", hint = "These don't hold the merge." }: { list: Finding[]; repo: string; sha: string; title?: string; hint?: string }) {
  if (list.length === 0) return null;
  const severities = [...new Set(list.map((f) => f.severity))];
  return (
    <section className="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/50" aria-labelledby="session-notes-title" data-testid="session-notes">
      <details className="group/notes">
        <summary className={`flex min-w-0 cursor-pointer list-none flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg px-4 py-3 [&::-webkit-details-marker]:hidden ${focusRing}`}>
          <span aria-hidden="true" className="inline-flex shrink-0 self-center text-zinc-400 transition-transform group-open/notes:rotate-90 motion-reduce:transition-none">
            <ChevronRightIcon />
          </span>
          <SectionHeading id="session-notes-title" count={list.length}>
            {title}
          </SectionHeading>
          <span className="text-sm text-zinc-400">
            {hint} {severities.map(sentence).join(", ")}.
          </span>
        </summary>
        <ul className="divide-y divide-zinc-800 border-t border-zinc-800" data-testid="note-list">
          {list.map((f, i) => (
            <li key={`${f.file}:${f.line}:${i}`} className="min-w-0" data-testid="note">
              <details className="group/note">
                <summary className={`flex min-w-0 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm hover:bg-zinc-800/30 [&::-webkit-details-marker]:hidden ${focusRing}`}>
                  <FindingChips f={f} />
                  <span className="min-w-0 flex-1 basis-48 text-zinc-200 [overflow-wrap:anywhere]">
                    <FindingTitle f={f} />
                  </span>
                  {f.file && (
                    <code className="min-w-0 text-xs text-zinc-400 [overflow-wrap:anywhere]">
                      {f.file}
                      {f.line > 0 ? `:${f.line}` : ""}
                    </code>
                  )}
                </summary>
                <div className="space-y-2 px-4 pb-3">
                  <FindingPlace f={f} repo={repo} sha={sha} />
                  <FindingBody f={f} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** The findings while the review is being read. */
export function FindingsLoading() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading the findings" data-testid="findings-loading">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/** The review couldn't be read: the counts stand, and GitHub has it. */
export function FindingsError({ onRetry, reviewUrl }: { onRetry: () => void; reviewUrl: string }) {
  return (
    <div className={`${cardClass} flex flex-wrap items-center gap-x-4 gap-y-2 text-sm`} role="status" data-testid="findings-error">
      <span className="text-zinc-300">Couldn&apos;t load the findings.</span>
      <button type="button" onClick={onRetry} className={linkButton}>
        Try again
      </button>
      {reviewUrl && <ExternalLink href={reviewUrl}>Read them on GitHub</ExternalLink>}
    </div>
  );
}

const RESULT_ICON: Record<string, () => ReactNode> = {
  passed: CheckIcon,
  failed: XIcon,
  couldnt_run: WarningIcon,
};

function CheckRow({ c }: { c: SessionCheck }) {
  const look = checkLook(c.result);
  const Icon = RESULT_ICON[c.result];
  return (
    <li className="flex min-w-0 items-start gap-2.5 py-2 text-sm" data-testid="check" data-result={c.result}>
      <span aria-hidden="true" className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center ${TONES[look.tone].text}`}>
        {Icon ? <Icon /> : <StatusDot tone={look.tone} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <code className="min-w-0 text-[0.8125rem] text-zinc-200 [overflow-wrap:anywhere]">{c.cmd}</code>
          {c.dir && c.dir !== "." && <span className="text-xs text-zinc-400">in {c.dir}</span>}
        </div>
        {c.why && <p className="mt-0.5 text-zinc-400 [overflow-wrap:anywhere]">{sentence(c.why)}.</p>}
      </div>
      <span className="shrink-0 pt-0.5">
        <StatusText look={look} />
      </span>
    </li>
  );
}

/**
 * What CoderHelm ran on the change: one line per command with its result,
 * and a plain reason for anything that didn't pass. "Couldn't run" is
 * CoderHelm's own problem and says so; a failure is the change's.
 */
export function VerificationCard({ session, bodySection }: { session: ReviewSession; bodySection: string }) {
  const v = session.verification;
  if (!v && !bodySection) return null;
  const line = v ? verificationLine(v.outcome) : null;
  const checks = v?.checks ?? [];
  const leftOut = v?.left_out ?? [];
  return (
    <section className={`${cardClass} space-y-2`} aria-labelledby="session-checks-title" data-testid="session-checks" data-outcome={v?.outcome ?? "text"}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <SectionHeading id="session-checks-title">Checks CoderHelm ran</SectionHeading>
        {checks.length > 0 && <span className="text-sm text-zinc-400">{checksLabel(checks)}</span>}
      </div>
      {line?.text && (
        <p className={`text-sm ${TONES[line.tone].text}`} data-testid="checks-line">
          {line.text}
          {v?.outcome === "off" && (
            <>
              {" "}
              <Link href="/reviewer/config" className="text-sky-300 underline-offset-2 hover:underline">
                Reviewer settings
              </Link>
            </>
          )}
        </p>
      )}
      {v?.note && <p className="text-sm text-zinc-300 [overflow-wrap:anywhere]">The run couldn&apos;t start: {v.note}.</p>}
      {checks.length > 0 && (
        <ul className="divide-y divide-zinc-800/70" aria-label="Each check">
          {checks.map((c, i) => (
            <CheckRow key={`${c.cmd}-${i}`} c={c} />
          ))}
        </ul>
      )}
      {leftOut.length > 0 && (
        <div className="border-t border-zinc-800 pt-2 text-sm" data-testid="checks-left-out">
          <p className="text-zinc-400">Left to the pull request&apos;s CI:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-300">
            {leftOut.map((l, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                <InlineMarkdown>{l}</InlineMarkdown>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!v && bodySection && (
        <div className="min-w-0 overflow-x-auto text-sm [&_p:last-child]:mb-0">
          <Markdown>{bodySection}</Markdown>
        </div>
      )}
    </section>
  );
}

function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 py-1.5 text-sm" data-testid={testId}>
      <dt className="shrink-0 text-zinc-400">{label}</dt>
      <dd className="min-w-0 text-right text-zinc-200 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The run's facts beside the review: status, what asked for it, the commit, time, cost, and where to go next. */
export function DetailsPanel({ session, now, canRate }: { session: ReviewSession; now: number; canRate: boolean }) {
  const seconds = sessionSeconds(session, now);
  const sha = session.head_sha;
  const cost = costLabel(session.cost_usd);
  const prUrl = `https://github.com/${session.repo}/pull/${session.pr_number}`;
  return (
    <aside className={`${cardClass} lg:sticky lg:top-20`} aria-labelledby="session-details-title" data-testid="session-facts">
      <h2 id="session-details-title" className="text-sm font-semibold text-zinc-100">
        Details
      </h2>
      <dl className="mt-1 divide-y divide-zinc-800/70">
        <Fact label="Status">
          <span data-testid="session-status">
            <StatusText look={pageLook(session)} />
          </span>
        </Fact>
        <Fact label="Asked for by">{triggerLabel(session.trigger)}</Fact>
        {(session.kind === "question" || session.attempt > 0) && (
          <Fact label="Kind">
            {kindLabel(session.kind)}
            {session.attempt > 0 ? `, try ${session.attempt + 1}` : ""}
          </Fact>
        )}
        {sha && (
          <Fact label="Commit">
            <ExternalLink href={`https://github.com/${session.repo}/commit/${sha}`}>
              <code>{sha.slice(0, 7)}</code>
            </ExternalLink>
          </Fact>
        )}
        <Fact label="Started">{session.started_at ? <Time iso={session.started_at} /> : "Not yet"}</Fact>
        <Fact label={session.in_flight ? "Running for" : "Took"}>
          <span data-testid="session-duration" className="tabular-nums">
            {seconds === null ? "Unknown" : formatDuration(seconds)}
          </span>
        </Fact>
        {cost && (
          <Fact label="Model cost" testId="session-cost">
            <span className="tabular-nums">{cost}</span>
          </Fact>
        )}
      </dl>
      <ul className="mt-3 space-y-1.5 border-t border-zinc-800 pt-3 text-sm">
        <li>
          <ExternalLink href={prUrl}>Pull request on GitHub</ExternalLink>
        </li>
        {session.review_url && (
          <li>
            <ExternalLink href={session.review_url}>The review on GitHub</ExternalLink>
          </li>
        )}
        {session.review_sk && canRate && (
          <li>
            <Link href={reviewHref(session.review_sk)} className="text-sky-300 underline-offset-2 hover:underline" data-testid="session-review-link">
              Rate this review
            </Link>
          </li>
        )}
        <li>
          <Link
            href={`/reviewer/pr?${new URLSearchParams({ repo: session.repo, pr: String(session.pr_number) })}`}
            className="text-sky-300 underline-offset-2 hover:underline"
            data-testid="session-pr-link"
          >
            Every review of this pull request
          </Link>
        </li>
      </ul>
    </aside>
  );
}

