"use client";

// The small pieces the Navigator page and its ticket drawer share. They only
// draw what GET /api/navigator said; the page (page.tsx) owns the state.

import type { ReactNode } from "react";
import { cardClass } from "@/components/page";
import { FilePath } from "@/components/file-path";
import { ChevronRightIcon } from "@/components/icons";
import { TONES } from "@/components/list/status";
import { buttonClass, focusRing } from "@/components/ui";
import { courseHref, KIND_LOOK, type CourseItem, type CourseSuggestion, type Evidence } from "@/lib/navigator";

/** Where a link from the page goes: the same board and view, with a ticket open. */
export type Where = { board?: string; sprint?: string; tab?: string; show?: string };
export const itemLink = (w: Where, key: string) => courseHref({ ...w, item: key });

// ── Chips ──────────────────────────────────────────────────────────────

const CHIP_TONE = {
  accent: TONES.info.chip,
  warn: TONES.waiting.chip,
  severe: TONES.attention.chip,
  info: TONES.live.chip,
  good: TONES.success.chip,
  bad: TONES.danger.chip,
  neutral: TONES.neutral.chip,
} as const;

export function Chip({ tone, children, testId }: { tone: keyof typeof CHIP_TONE; children: ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className={`inline-flex max-w-full items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${CHIP_TONE[tone]}`}>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/** Who has the ticket: CoderHelm, a person, or nobody yet. */
export function AssigneeChip({ a }: { a: CourseItem["assignee"] }) {
  if (a.kind === "coderhelm") return <Chip tone="accent">CoderHelm</Chip>;
  if (a.kind === "nobody") {
    return <span className="inline-flex items-center whitespace-nowrap rounded-full border border-line-strong px-2 py-0.5 text-xs text-fg-muted">Nobody</span>;
  }
  return (
    <span className="inline-flex min-w-0 max-w-full items-center rounded-full bg-control px-2 py-0.5 text-xs text-fg-secondary">
      <span className="min-w-0 [overflow-wrap:anywhere]">{a.name || "A person"}</span>
    </span>
  );
}

/** Mine | Everyone, with the number of tickets each holds. A count that isn't known is left out, never 0. */
export function ViewSwitch({ value, counts, busy, onChange }: { value: "mine" | "everyone"; counts?: { mine?: number; everyone?: number }; busy: boolean; onChange: (v: "mine" | "everyone") => void }) {
  const opts = [
    { v: "mine" as const, label: "Mine", n: counts?.mine },
    { v: "everyone" as const, label: "Everyone", n: counts?.everyone },
  ];
  return (
    <div role="group" aria-label="Whose work" data-testid="navigator-view" aria-busy={busy} className="inline-flex w-full rounded-lg border border-line-strong bg-control p-0.5 md:w-auto">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={value === o.v}
          onClick={() => value !== o.v && onChange(o.v)}
          data-testid={`navigator-view-${o.v}`}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium max-md:h-11 max-md:flex-1 max-md:justify-center ${focusRing} ${value === o.v ? "bg-inverse text-fg-inverse" : "text-fg-muted hover:text-fg"}`}
        >
          {o.label}
          {o.n != null && <span className="text-numeric text-xs">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

/** "Deploy state is unknown for acme/api: connect ..." is about what comes before the colon. */
function nameOf(line: string): string {
  const cut = line.search(/[:;](\s|$)|\.(\s|$)/);
  return (cut > 0 ? line.slice(0, cut) : line).trim();
}

/** What CoderHelm can't tell, by name; what to do about it opens under it. */
export function Unknowns({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <details data-testid="navigator-unknowns" className="text-xs text-fg-muted">
      <summary className={`inline-block cursor-pointer rounded underline underline-offset-4 hover:text-fg max-md:py-3 ${focusRing}`}>
        {nameOf(lines[0])}
        {lines.length > 1 && `, and ${lines.length - 1} more`}
      </summary>
      <ul className="mt-1 max-w-prose list-disc space-y-1 pl-5 text-fg-secondary">
        {lines.map((l) => (
          <li key={l} className="[overflow-wrap:anywhere]">
            {l}
          </li>
        ))}
      </ul>
    </details>
  );
}

// ── Suggestions ────────────────────────────────────────────────────────

/** What the page remembers about a suggestion the person has just acted on. */
export type Local =
  | { state: "dismissed"; s: CourseSuggestion; index: number }
  | { state: "accepted"; s: CourseSuggestion; index: number; message: string; undo?: () => void }
  | { state: "error"; message: string };

export function EvidenceLines({ lines }: { lines: Evidence[] }) {
  if (lines.length === 0) return null;
  const shown = lines.slice(0, 2);
  const rest = lines.slice(2);
  const line = (e: Evidence, i: number) => (
    <li key={`${i}-${e.text}`} className="flex gap-2 text-xs text-fg-secondary" data-testid="navigator-evidence">
      <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg-subtle" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {e.text}
        {(e.repo || e.path) && (
          <span className="mt-0.5 block text-fg-muted">
            {e.repo && <span className="text-data">{e.repo}</span>}
            {/* A line that names the file already doesn't name it twice. */}
            {e.repo && e.path && !e.text.includes(e.path) && <span aria-hidden="true"> · </span>}
            {e.path && !e.text.includes(e.path) && <FilePath path={e.line ? `${e.path}:${e.line}` : e.path} />}
          </span>
        )}
      </span>
    </li>
  );
  return (
    <div>
      <p className="sr-only">Evidence</p>
      <ul className="space-y-1">{shown.map(line)}</ul>
      {rest.length > 0 && (
        <details className="group mt-1 text-xs text-fg-muted" data-testid="navigator-evidence-more">
          <summary className={`inline-flex min-h-6 cursor-pointer list-none items-center gap-1 rounded text-fg-secondary underline underline-offset-4 hover:text-fg max-md:min-h-11 [&::-webkit-details-marker]:hidden ${focusRing}`}>
            <span aria-hidden="true" className="transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <ChevronRightIcon />
            </span>
            <span className="group-open:hidden">Show {rest.length} more {rest.length === 1 ? "line" : "lines"} of evidence</span>
            <span className="hidden group-open:inline">Hide {rest.length === 1 ? "the last line" : `the last ${rest.length} lines`} of evidence</span>
          </summary>
          <ul className="mt-1 space-y-1">{rest.map((e, i) => line(e, i + 2))}</ul>
        </details>
      )}
    </div>
  );
}

export function SuggestionCard({
  s,
  local,
  onAccept,
  onDismiss,
  onUndo,
  hideKeys = false,
}: {
  s: CourseSuggestion;
  local: Local | undefined;
  onAccept: () => void;
  onDismiss: () => void;
  /** Takes back "Not now" while it is still only on this page. */
  onUndo: () => void;
  hideKeys?: boolean;
}) {
  const look = KIND_LOOK[s.kind] ?? { label: s.kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), tone: "neutral" as const };
  const closed = local && local.state !== "error" ? local : null;
  return (
    <article data-testid="navigator-suggestion" data-kind={s.kind} data-id={s.id} aria-label={`${look.label}: ${s.text}`} className={`${cardClass} flex flex-col gap-2`}>
      <span className="flex flex-wrap items-center gap-2">
        <Chip tone={look.tone}>{look.label}</Chip>
        {!hideKeys && s.keys.length > 0 && <span className="text-data text-fg-muted">{s.keys.join(", ")}</span>}
      </span>
      <p className="text-sm font-medium text-fg text-pretty [overflow-wrap:anywhere]">{s.text}</p>
      <p className="text-xs text-fg-muted text-pretty [overflow-wrap:anywhere]" data-testid="navigator-why">
        {s.why}
      </p>
      <EvidenceLines lines={s.evidence} />
      {closed ? (
        <div role="status" className="flex items-center justify-between gap-2 text-xs" data-testid="navigator-suggestion-done" data-state={closed.state}>
          <span className={closed.state === "accepted" ? "text-good" : "text-fg-muted"}>{closed.state === "accepted" ? closed.message : "Hidden until something changes"}</span>
          {closed.state === "dismissed" ? (
            <UndoButton onClick={onUndo} />
          ) : (
            closed.undo && <UndoButton onClick={closed.undo} />
          )}
        </div>
      ) : (
        <>
          {local?.state === "error" && (
            <p role="alert" className="text-xs text-bad" data-testid="navigator-suggestion-error">
              {local.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-0.5 max-md:grid max-md:grid-cols-2">
            <button type="button" onClick={onAccept} data-testid="navigator-accept" className={buttonClass("primary", "sm")}>
              {s.action.label}
            </button>
            <button type="button" onClick={onDismiss} data-testid="navigator-dismiss" className={buttonClass("secondary", "sm")}>
              Not now
            </button>
          </div>
        </>
      )}
    </article>
  );
}

function UndoButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} data-testid="navigator-undo" className={`${buttonClass("ghost", "sm")} text-accent`}>
      Undo
    </button>
  );
}

// ── Stuck ──────────────────────────────────────────────────────────────

const STUCK_WORDS: Record<string, string> = {
  run_stalled: "Run stalled",
  needs_input: "Waiting for an answer",
  review_waiting: "Waiting for a review",
  checks_red: "Checks failing",
  approved_unmerged: "Approved, not merged",
  merge_queue_failed: "Merge queue failed",
  no_activity: "No work yet",
  chain_at_risk: "Chain at risk",
  blocked_chain: "Blocked by stuck work",
};
export const stuckWords = (kind: string) => STUCK_WORDS[kind] ?? kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

