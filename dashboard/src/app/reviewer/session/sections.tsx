"use client";

import type { ReactNode } from "react";
import type { ActivityGroup, OverviewFile, ReviewMovedCode, ReviewOverview, ReviewSession, SessionStep } from "@/lib/api";
import { cardClass } from "@/components/page";
import { formatDate, formatDuration } from "@/components/list";
import { FilePath } from "@/components/file-path";
import { Disclosure } from "@/components/disclosure";
import { ChatIcon, CheckIcon, ChevronRightIcon, EyeIcon, ExternalLinkIcon, LayersIcon, PenIcon, SearchIcon, WrenchIcon, XIcon } from "@/components/icons";
import { InlineMarkdown } from "@/components/markdown";
import { focusRing } from "@/components/ui";
import {
  activityHeading,
  droppedNote,
  offsetLabel,
  OVERVIEW_FOLD_AFTER,
  readingOrder,
  type ReadingGroup,
  sessionSeconds,
  timeline,
} from "./session";

// The session page's parts. Each takes the session and draws one card, so a
// new kind of detail is one more section on the page.

/** A card with a heading; the page stacks these. */
export function SessionCard({ id, title, children, testId }: { id: string; title: string; children: ReactNode; testId?: string }) {
  return (
    <section className={cardClass} aria-labelledby={id} data-testid={testId}>
      <h2 id={id} className="text-sm font-medium text-fg">{title}</h2>
      {children}
    </section>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-info hover:text-info-strong ${focusRing}`}>
      {children}
      <span aria-hidden="true" className="inline-flex"><ExternalLinkIcon /></span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

// ---- What the reviewer did ------------------------------------------------

const GROUP_ICONS: Record<string, () => ReactNode> = {
  search: SearchIcon,
  view: EyeIcon,
  find: LayersIcon,
  lookup: WrenchIcon,
  note: PenIcon,
  comment: ChatIcon,
};

function Offset({ startedAt, at }: { startedAt: string; at: string }) {
  const label = offsetLabel(startedAt, at, formatDuration);
  if (!label) return null;
  return (
    <time dateTime={at} title={formatDate(at, { time: true })} className="ml-auto shrink-0 whitespace-nowrap pl-2 text-xs tabular-nums text-fg-muted">
      {label}
    </time>
  );
}

/** The icon at the start of a row: the kind's icon, or a pulsing dot while it is the one running now. */
function RowMark({ running, children }: { running: boolean; children: ReactNode }) {
  return (
    <span aria-hidden="true" className="inline-flex h-5 w-4 shrink-0 items-center justify-center text-fg-muted">
      {running ? <span className="h-2 w-2 animate-pulse rounded-full bg-info-solid motion-reduce:animate-none" /> : children}
    </span>
  );
}

/** A setup or posting step: one line, its detail behind "More". */
function StepRow({ step, startedAt, running }: { step: SessionStep; startedAt: string; running: boolean }) {
  return (
    <li className="min-w-0" data-testid="timeline-entry" data-kind="step" data-state={running ? "running" : "done"}>
      <div className="flex min-w-0 items-start gap-2 text-sm">
        <RowMark running={running}>
          <CheckIcon />
        </RowMark>
        <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]">
          <InlineMarkdown>{step.text}</InlineMarkdown>
          {running && <span className="sr-only"> (running now)</span>}
        </span>
        <Offset startedAt={startedAt} at={step.at} />
      </div>
      {step.detail && (
        <details className="mt-0.5 pl-6 text-sm">
          <summary className={`w-fit cursor-pointer rounded text-xs text-fg-muted hover:text-fg ${focusRing}`}>More</summary>
          <div className="mt-1 whitespace-pre-wrap rounded border border-line bg-inset p-2 font-mono text-xs text-fg-secondary [overflow-wrap:anywhere]">
            {step.detail}
          </div>
        </details>
      )}
    </li>
  );
}

/**
 * Steps of one kind in a row ("Search 3 times", "View 4 files"): one line
 * that opens to the queries, `path:lines` or comments, in small monospace.
 */
function ToolRow({ group, startedAt, running }: { group: ActivityGroup; startedAt: string; running: boolean }) {
  const Icon = GROUP_ICONS[group.kind] ?? WrenchIcon;
  const failed = group.items.filter((i) => i.failed).length;
  return (
    <li className="min-w-0" data-testid="timeline-entry" data-kind={group.kind} data-state={running ? "running" : "done"}>
      <details className="group/entry text-sm" data-testid="activity-group">
        <summary className={`flex min-w-0 cursor-pointer list-none items-start gap-2 rounded [&::-webkit-details-marker]:hidden ${focusRing}`}>
          <RowMark running={running}>
            <Icon />
          </RowMark>
          <span className="min-w-0 text-fg-secondary group-hover/entry:text-fg">{group.title}</span>
          <span aria-hidden="true" className="inline-flex h-5 shrink-0 items-center text-fg-subtle transition-transform group-open/entry:rotate-90 motion-reduce:transition-none">
            <ChevronRightIcon />
          </span>
          {failed > 0 && <span className="whitespace-nowrap text-xs leading-5 text-bad">{failed} failed</span>}
          {running && <span className="sr-only"> (running now)</span>}
          <Offset startedAt={startedAt} at={group.started_at} />
        </summary>
        <ul className="mt-1 mb-1 ml-2 space-y-0.5 border-l border-line pl-4" data-testid="activity-items">
          {group.items.map((item, i) => (
            <li key={`${item.at}-${i}`} className="min-w-0 text-xs leading-5 text-fg-muted [overflow-wrap:anywhere]">
              {item.detail && group.kind === "lookup" && <span>{item.detail}{item.label ? ": " : ""}</span>}
              {item.label && <span className="font-mono text-fg-secondary">{item.label}</span>}
              {item.detail && group.kind === "comment" && <span> <InlineMarkdown>{item.detail}</InlineMarkdown></span>}
              {item.failed && <span className="text-bad"> (failed)</span>}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** What the timeline draws: a note heads the tool rows that follow it, as Copilot's session log does. */
type Block =
  | { kind: "step"; step: SessionStep; index: number }
  | { kind: "tool"; group: ActivityGroup; index: number }
  | { kind: "section"; note: ActivityGroup; index: number; tools: { group: ActivityGroup; index: number }[] };

function blocks(session: ReviewSession): { list: Block[]; count: number } {
  const list: Block[] = [];
  let open: Extract<Block, { kind: "section" }> | null = null;
  let index = 0;
  for (const e of timeline(session.steps ?? [], session.activity ?? [])) {
    if (e.kind === "step") {
      open = null;
      list.push({ kind: "step", step: e.step, index: index++ });
    } else if (e.group.kind === "note") {
      open = { kind: "section", note: e.group, index: index++, tools: [] };
      list.push(open);
    } else if (open) {
      open.tools.push({ group: e.group, index: index++ });
    } else {
      list.push({ kind: "tool", group: e.group, index: index++ });
    }
  }
  return { list, count: index };
}

/**
 * The review as it happened, in the order it happened: setup steps, then
 * each thing the reviewer set out to check (a bold heading and its reasoning)
 * with what it searched, read and looked up for it as one-line rows, then the
 * comments it kept and the posting. The newest row pulses while it runs.
 */
export function SessionActivity({
  session,
  now,
  defaultOpen = true,
  heading,
}: {
  session: ReviewSession;
  now: number;
  defaultOpen?: boolean;
  /** The heading in place of the one its status gives. */
  heading?: string;
}) {
  const { list, count } = blocks(session);
  const seconds = sessionSeconds(session, now);
  const live = session.in_flight;
  const runningIndex = live ? count - 1 : -1;
  const dropped = droppedNote(session.activity_dropped);
  const start = session.started_at;
  const failed = session.status === "failed" || session.status === "stalled";
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface" aria-labelledby="session-activity-title" data-testid="session-activity">
      <details open={defaultOpen} className="group/activity">
        <summary
          className={`flex min-w-0 cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-3 group-open/activity:rounded-b-none group-open/activity:border-b group-open/activity:border-line group-open/activity:bg-raised [&::-webkit-details-marker]:hidden ${focusRing}`}
        >
          <span aria-hidden="true" className="inline-flex shrink-0 text-fg-muted transition-transform group-open/activity:rotate-90 motion-reduce:transition-none">
            <ChevronRightIcon />
          </span>
          <h2 id="session-activity-title" className="min-w-0 text-sm font-semibold text-fg">
            {heading ?? activityHeading(session.status, session.kind)}
          </h2>
          {live ? (
            <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-info-solid motion-reduce:animate-none" />
          ) : (
            <span aria-hidden="true" className={`inline-flex shrink-0 ${failed ? "text-bad" : "text-good"}`}>
              {failed ? <XIcon /> : <CheckIcon />}
            </span>
          )}
          <span data-testid="activity-elapsed" className="ml-auto whitespace-nowrap font-mono text-xs tabular-nums text-fg-muted">
            {seconds === null ? "" : formatDuration(seconds)}
          </span>
        </summary>
        <div className="px-4 pb-4 pt-3">
          {list.length ? (
            <ol className="space-y-1.5" data-testid="session-timeline">
              {list.map((b) => {
                if (b.kind === "step") return <StepRow key={`s-${b.index}`} step={b.step} startedAt={start} running={b.index === runningIndex} />;
                if (b.kind === "tool") return <ToolRow key={`t-${b.index}`} group={b.group} startedAt={start} running={b.index === runningIndex} />;
                const running = b.index === runningIndex;
                return (
                  <li
                    key={`n-${b.index}`}
                    className="min-w-0 pt-2.5 first:pt-0"
                    data-testid="timeline-entry"
                    data-kind="note"
                    data-state={running ? "running" : "done"}
                  >
                    <div className="flex min-w-0 items-baseline gap-2">
                      <h3 className="min-w-0 text-sm font-semibold text-fg [overflow-wrap:anywhere]"><InlineMarkdown>{b.note.title}</InlineMarkdown></h3>
                      {running && <span className="sr-only"> (running now)</span>}
                      <Offset startedAt={start} at={b.note.started_at} />
                    </div>
                    {b.note.text && <p className="mt-0.5 text-sm leading-relaxed text-fg-secondary [overflow-wrap:anywhere]"><InlineMarkdown>{b.note.text}</InlineMarkdown></p>}
                    {b.tools.length > 0 && (
                      <ul className="mt-1.5 space-y-1" aria-label={`What it did for: ${b.note.title}`}>
                        {b.tools.map((t) => (
                          <ToolRow key={`t-${t.index}`} group={t.group} startedAt={start} running={t.index === runningIndex} />
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-sm text-fg-muted">No steps yet.</p>
          )}
          {dropped && <p className="mt-3 text-xs text-fg-muted" data-testid="activity-dropped">{dropped}</p>}
        </div>
      </details>
    </section>
  );
}

// ---- The overview the review posted ---------------------------------------

/**
 * One row per file: the path as wide as it needs (at most two fifths of the
 * card, then it wraps), the description in the rest, its `code` as code. A
 * grid, not a table layout, so the path column fits its content; on a phone
 * each row stacks the path over its description.
 */
// In the reading order each group has its own table; one fixed split keeps
// their columns lined up down the page, and the group's title stands in for
// the header row.
function FilesTable({ files, label = "Reviewed changes", grouped = false }: { files: OverviewFile[]; label?: string; grouped?: boolean }) {
  const cols = grouped ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "sm:grid-cols-[fit-content(40%)_minmax(0,1fr)]";
  return (
    <div
      role="table"
      aria-label={label}
      data-testid="overview-files"
      className={`grid min-w-0 grid-cols-1 overflow-hidden rounded-lg border border-line bg-surface text-sm ${cols}`}
    >
      {!grouped && (
        <div role="row" className="col-span-full hidden grid-cols-subgrid border-b border-line text-left text-xs text-fg-muted sm:grid">
          <span role="columnheader" className="px-4 py-2.5 font-medium">File</span>
          <span role="columnheader" className="px-4 py-2.5 font-medium">Description</span>
        </div>
      )}
      {files.map((f, i) => (
        <div
          role="row"
          key={f.path}
          className={`col-span-full grid grid-cols-subgrid gap-y-1 px-4 py-2.5 sm:gap-y-0 sm:px-0 ${i > 0 ? "border-t border-line" : ""}`}
        >
          <span role="cell" className="min-w-0 sm:px-4">
            <FilePath path={f.path} />
          </span>
          <span role="cell" className="min-w-0 leading-relaxed text-fg-secondary [overflow-wrap:anywhere] sm:px-4">
            <InlineMarkdown>{f.description}</InlineMarkdown>
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * What the PR does, its changes, and one line per file: the overview the
 * review led with on GitHub. `folded` draws it as one line that opens (the
 * session page, whose opening card already says what the change does).
 */
export function SessionOverview({ session, folded = false }: { session: ReviewSession; folded?: boolean }) {
  const o = session.overview;
  if (!o) return null;
  const files = o.files ?? [];
  const total = o.files_total || files.length;
  if (folded) {
    return (
      <section className="min-w-0 rounded-lg border border-line bg-surface" aria-labelledby="session-overview-title" data-testid="session-overview">
        <details className="group/overview">
          <summary className={`flex min-w-0 cursor-pointer list-none flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg px-4 py-3 [&::-webkit-details-marker]:hidden ${focusRing}`}>
            <span aria-hidden="true" className="inline-flex shrink-0 self-center text-fg-muted transition-transform group-open/overview:rotate-90 motion-reduce:transition-none">
              <ChevronRightIcon />
            </span>
            <h2 id="session-overview-title" className="text-sm font-semibold text-fg">What the pull request changes</h2>
            {total > 0 && <span className="text-sm text-fg-muted">{total === 1 ? "1 file" : `${total} files`}</span>}
          </summary>
          <div className="border-t border-line px-4 pb-4 pt-1">
            <OverviewBody o={o} />
          </div>
        </details>
      </section>
    );
  }
  return (
    <SessionCard id="session-overview-title" title="PR overview" testId="session-overview">
      <OverviewBody o={o} />
    </SessionCard>
  );
}

/** Code moved between files unchanged: already in the repository, so not new code to read. */
function MovedCode({ moves }: { moves: ReviewMovedCode[] }) {
  return (
    <>
      <h3 className="mt-4 text-xs font-medium text-fg-muted">Moved without changes</h3>
      <ul className="mt-1 space-y-1 text-sm text-fg-secondary" data-testid="overview-moves">
        {moves.map((m) => (
          <li key={`${m.from} ${m.to}`} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="tabular-nums">{m.lines === 1 ? "1 line" : `${m.lines} lines`}</span>
            <span>from</span>
            <span className="min-w-0"><FilePath path={m.from} /></span>
            <span>to</span>
            <span className="min-w-0"><FilePath path={m.to} /></span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The files as numbered groups, in the order the reviewer says to read them. */
function ReadingOrder({ groups }: { groups: ReadingGroup[] }) {
  return (
    <ol className="space-y-4" data-testid="overview-groups">
      {groups.map((g, i) => (
        <li key={`${i} ${g.title}`} className="min-w-0" aria-label={`${i + 1}. ${g.title}`}>
          <div className="flex min-w-0 items-baseline gap-2">
            <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-raised text-xs font-medium tabular-nums text-fg-muted">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg [overflow-wrap:anywhere]">{g.title}</p>
              {g.why && <p className="text-sm text-fg-secondary [overflow-wrap:anywhere]"><InlineMarkdown>{g.why}</InlineMarkdown></p>}
            </div>
          </div>
          <div className="mt-2 sm:pl-8">
            <FilesTable files={g.files} label={g.title} grouped />
          </div>
        </li>
      ))}
    </ol>
  );
}

function OverviewBody({ o }: { o: ReviewOverview }) {
  const files = o.files ?? [];
  const changes = o.changes ?? [];
  const moves = o.moves ?? [];
  const groups = readingOrder(o);
  const grouped = groups.length > 0;
  const more = Math.max(0, (o.files_total ?? files.length) - files.length);
  const total = o.files_total || files.length;
  const groupCount = groups.length;
  const list = grouped ? <ReadingOrder groups={groups} /> : <FilesTable files={files} />;
  return (
    <>
      {o.summary && <p className="mt-2 text-sm text-fg [overflow-wrap:anywhere]"><InlineMarkdown>{o.summary}</InlineMarkdown></p>}
      {changes.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-medium text-fg-muted">Changes</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-fg-secondary" data-testid="overview-changes">
            {changes.map((c, i) => (
              <li key={i} className="[overflow-wrap:anywhere]"><InlineMarkdown>{c}</InlineMarkdown></li>
            ))}
          </ul>
        </>
      )}
      {moves.length > 0 && <MovedCode moves={moves} />}
      {files.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-medium text-fg-muted">{grouped ? "Read in this order" : "Reviewed changes"}</h3>
          <p className="mt-0.5 text-xs text-fg-muted">
            {total === 1 ? "1 changed file" : `${total} changed files`}
            {grouped && `, in ${groupCount === 1 ? "1 group" : `${groupCount} groups`}`}
          </p>
          <div className="mt-2">
            {files.length > OVERVIEW_FOLD_AFTER ? (
              <Disclosure summary={grouped ? "Show the files in reading order" : "Show a summary per file"}>{list}</Disclosure>
            ) : (
              list
            )}
          </div>
          {more > 0 && <p className="mt-2 text-xs text-fg-muted">And {more} more {more === 1 ? "file" : "files"}.</p>}
        </>
      )}
    </>
  );
}
