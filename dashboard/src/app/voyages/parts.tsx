// The small pieces every Voyages screen shares: the voyage's status pill
// (health while it runs), an item's state pill, the readiness dot, where an
// item runs, its ticket, its key and title, and the progress bar by state.
// The list and the breakdown (dashboard builder 1) and the voyage page
// (dashboard builder 2) draw them from here, so a state reads the same
// everywhere. Words and colours follow the mockups in the Voyages spec.

import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon, CloudIcon, InfoIcon, LaptopIcon, MergeIcon, WarningIcon, XIcon } from "@/components/icons";
import { TONES, type Tone } from "@/components/list/status";
import type { Health, Item, ItemState, Readiness, RunWhere, Runner, Size, StateCounts, TicketLink, VoyageState } from "@/lib/voyages";

// ── Icons only Voyages draws ─────────────────────────────────────────

const s = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** A person: an item someone does by hand, the People capacity. */
export const PersonIcon = ({ size = 16 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></svg>;
/** Six dots: drag to reorder. */
export const GripIcon = ({ size = 14 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" /></svg>;
/** One line forking in two: split an item. */
export const SplitIcon = ({ size = 14 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M12 3v6" /><path d="M12 9l-6 6v6" /><path d="M12 9l6 6v6" /></svg>;
/** An arrow up out of a tray. */
export const UploadIcon = ({ size = 16 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M5 20h14" /></svg>;
/** A page with a folded corner. */
export const FileIcon = ({ size = 16 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></svg>;
/** Figma's shape, drawn in lines. */
export const FigmaIcon = ({ size = 16 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M9 3h3v6H9a3 3 0 010-6z" /><path d="M12 3h3a3 3 0 010 6h-3z" /><path d="M9 9h3v6H9a3 3 0 010-6z" /><circle cx="15" cy="12" r="3" /><path d="M9 15h3v3a3 3 0 11-3-3z" /></svg>;
/** A spark: ask CoderHelm. */
export const SparkleIcon = ({ size = 14 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></svg>;
/** A plus. */
export const PlusIcon = ({ size = 14 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M12 5v14" /><path d="M5 12h14" /></svg>;
/** A chevron; rotate it with a class. */
export const ChevronIcon = ({ size = 14, className = "" }: { size?: number; className?: string }) => <svg {...s} width={size} height={size} className={className} aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;
/** A shield with a tick: a gate. */
export const GateIcon = ({ size = 12 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></svg>;
/** A half dial: tokens this week. */
export const GaugeIcon = ({ size = 13 }: { size?: number }) => <svg {...s} width={size} height={size} aria-hidden="true"><path d="M4 18a8 8 0 1116 0" /><path d="M12 18l4-6" /></svg>;

// ── The pill ─────────────────────────────────────────────────────────

/**
 * A status in a pill: a dot (pulsing while something moves) or a small
 * icon, then the words. Never colour alone.
 */
export function Pill({ tone, icon, pulse = false, children, testId }: { tone: Tone; icon?: ReactNode; pulse?: boolean; children: ReactNode; testId?: string }) {
  const look = TONES[tone];
  return (
    <span data-testid={testId} className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${look.chip}`}>
      {icon ? (
        <span aria-hidden="true" className="-ml-0.5 inline-flex shrink-0 [&_svg]:h-3 [&_svg]:w-3">{icon}</span>
      ) : (
        <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${look.dot} ${pulse ? "animate-pulse motion-reduce:animate-none" : ""}`} />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

const TONE_ICON: Partial<Record<Tone, ReactNode>> = {
  danger: <XIcon />,
  waiting: <WarningIcon />,
  attention: <WarningIcon />,
  info: <InfoIcon />,
  merged: <MergeIcon />,
};

// ── A voyage's status ────────────────────────────────────────────────

interface Look {
  label: string;
  tone: Tone;
  icon?: boolean;
  pulse?: boolean;
}

/** What a voyage's state and health say, in words and a tone. */
export function voyageLook(state: VoyageState, health?: Health): Look {
  switch (state) {
    case "describing":
      return { label: "Draft", tone: "neutral" };
    case "reading":
      return { label: "Reading", tone: "live", pulse: true };
    case "breakdown":
      return { label: "Breakdown ready", tone: "info", icon: true };
    case "creating":
      return { label: "Creating tickets", tone: "live", pulse: true };
    case "paused":
      return { label: "Paused", tone: "neutral" };
    case "over_budget":
      return { label: "Over budget", tone: "attention", icon: true };
    case "done":
      return { label: "Done", tone: "merged", icon: true };
    case "archived":
      return { label: "Archived", tone: "muted" };
    case "abandoned":
      return { label: "Abandoned", tone: "muted" };
    case "running":
    default:
      if (health === "on_track") return { label: "On track", tone: "success" };
      if (health === "at_risk") return { label: "At risk", tone: "waiting", icon: true };
      if (health === "off_track") return { label: "Off track", tone: "danger", icon: true };
      return { label: "Running", tone: "live", pulse: true };
  }
}

/** The voyage's pill: its health while it runs ("On track", "At risk"), else its state ("Paused"). */
export function HealthPill({ state, health, testId = "voyage-health" }: { state: VoyageState; health?: Health; testId?: string }) {
  const l = voyageLook(state, health);
  return (
    <Pill tone={l.tone} icon={l.icon ? TONE_ICON[l.tone] : undefined} pulse={l.pulse} testId={testId}>
      {l.label}
    </Pill>
  );
}

// ── An item's state ──────────────────────────────────────────────────

/** An item's state: the words, the pill's tone and the bar's colour. */
export const ITEM_STATE: Record<ItemState, { label: string; tone: Tone; bar: string; icon?: boolean; pulse?: boolean }> = {
  merged: { label: "Done", tone: "merged", bar: "bg-done-solid", icon: true },
  running: { label: "In progress", tone: "live", bar: "bg-info-solid", pulse: true },
  in_review: { label: "In review", tone: "info", bar: "bg-accent-solid", icon: true },
  stuck: { label: "Stuck", tone: "attention", bar: "bg-severe-solid", icon: true },
  failed: { label: "Failed", tone: "danger", bar: "bg-bad-solid", icon: true },
  needs_answer: { label: "Needs answer", tone: "waiting", bar: "bg-warn-solid", icon: true },
  awaiting_approval: { label: "Plan to approve", tone: "waiting", bar: "bg-warn-solid", icon: true },
  waiting: { label: "Waiting", tone: "muted", bar: "bg-line-emphasis" },
  ready: { label: "Ready", tone: "muted", bar: "bg-line-strong" },
  not_started: { label: "Not started", tone: "muted", bar: "bg-line-strong" },
  draft: { label: "Draft", tone: "neutral", bar: "bg-line-strong" },
  dropped: { label: "Dropped", tone: "muted", bar: "bg-line" },
  reverted: { label: "Reverted", tone: "attention", bar: "bg-severe-solid", icon: true },
};

/** An item's state pill. `label` replaces the words ("Waits on 2.3"). */
export function ItemStatePill({ state, label, testId }: { state: ItemState; label?: string; testId?: string }) {
  const l = ITEM_STATE[state] ?? ITEM_STATE.not_started;
  return (
    <Pill tone={l.tone} icon={l.icon ? TONE_ICON[l.tone] : undefined} pulse={l.pulse} testId={testId}>
      {label ?? l.label}
    </Pill>
  );
}

// ── Readiness ────────────────────────────────────────────────────────

export const READINESS: Record<Readiness, { label: string; dot: string }> = {
  ready: { label: "Ready to run", dot: "bg-good-solid" },
  needs_answer: { label: "Needs an answer", dot: "bg-warn-solid" },
  for_person: { label: "For a person", dot: "bg-line-emphasis" },
};

/** Whether an item can start: a dot and the words. */
export function ReadinessDot({ readiness = "ready" }: { readiness?: Readiness }) {
  const r = READINESS[readiness];
  return (
    <span className="inline-flex items-center gap-1.5" data-testid="readiness" data-readiness={readiness}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${r.dot}`} />
      {r.label}
    </span>
  );
}

export const SIZE_LABEL: Record<Size, string> = { small: "Small", medium: "Medium", large: "Large" };

// ── Chips ────────────────────────────────────────────────────────────

const CHIP_TONE = {
  neutral: "border-line-strong bg-inset text-fg-secondary",
  accent: "border-accent-line bg-accent-soft text-accent-strong",
  warn: "border-warn-line bg-warn-soft text-warn",
  good: "border-good-line bg-good-soft text-good",
  bad: "border-bad-line bg-bad-soft text-bad",
  done: "border-done-line bg-done-soft text-done",
} as const;

/** A small square chip: "after 1.1", a repo, "Made". */
export function Chip({ tone = "neutral", icon, children, testId, title }: { tone?: keyof typeof CHIP_TONE; icon?: ReactNode; children: ReactNode; testId?: string; title?: string }) {
  return (
    <span data-testid={testId} title={title} className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 text-xs ${CHIP_TONE[tone]}`}>
      {icon && <span aria-hidden="true" className="inline-flex shrink-0 [&_svg]:h-3 [&_svg]:w-3">{icon}</span>}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/** "Dana's machine" from "Dana Ortiz": the machine a person runs items on. */
export function machineName(person?: string): string {
  const first = (person || "").trim().split(/\s+/)[0];
  return first ? `${first}’s machine` : "Their machine";
}

/** Where an item runs, as a kind and the words for it. */
export function runPlace(item: Pick<Item, "run_where" | "runner" | "assignee">): { kind: "cloud" | "machine" | "person" | "ask"; label: string } {
  if (item.runner) {
    const k = item.runner.kind === "machine" || item.runner.kind === "person" ? item.runner.kind : "cloud";
    return { kind: k, label: k === "cloud" ? "Cloud" : item.runner.label };
  }
  const w: RunWhere = item.run_where ?? "cloud";
  if (w === "cloud") return { kind: "cloud", label: "Cloud" };
  if (w === "person") return { kind: "person", label: item.assignee || "A person" };
  if (w === "machine" || w === "assignee") return item.assignee ? { kind: "machine", label: machineName(item.assignee) } : { kind: "cloud", label: "Cloud" };
  return { kind: "ask", label: "Ask" };
}

/** The icon for a place an item runs. */
export function RunIcon({ kind, size = 12 }: { kind: "cloud" | "machine" | "person" | "ask"; size?: number }) {
  const box = { width: size, height: size };
  if (kind === "machine") return <span aria-hidden="true" className="inline-flex [&_svg]:h-full [&_svg]:w-full" style={box}><LaptopIcon /></span>;
  if (kind === "person") return <PersonIcon size={size} />;
  if (kind === "ask") return <span aria-hidden="true" className="inline-flex [&_svg]:h-full [&_svg]:w-full" style={box}><InfoIcon /></span>;
  return <span aria-hidden="true" className="inline-flex [&_svg]:h-full [&_svg]:w-full" style={box}><CloudIcon /></span>;
}

/**
 * Where an item runs: CoderHelm's cloud, a person's MacBook, or a person by
 * hand. `pill` draws the round chip the voyage page's lanes use; the default
 * is the square chip of the breakdown.
 */
export function RunPlaceChip({ item, runner, pill = false }: { item?: Pick<Item, "run_where" | "runner" | "assignee">; runner?: Runner | null; pill?: boolean }) {
  const p = runner ? runPlace({ runner }) : runPlace(item ?? {});
  const label = p.kind === "cloud" ? "Cloud" : p.label;
  if (pill) {
    return (
      <span data-testid="run-place" data-kind={p.kind} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-inset px-2 py-0.5 text-xs font-medium text-fg-secondary">
        <span className="shrink-0 text-fg-muted"><RunIcon kind={p.kind} size={13} /></span>
        {label}
      </span>
    );
  }
  return (
    <span data-testid="run-place" data-kind={p.kind}>
      <Chip icon={<RunIcon kind={p.kind} />}>{label}</Chip>
    </span>
  );
}

/** An item's ticket: "FWY-517" (Jira), "fernway/checkout-web#212" (GitHub) or its CoderHelm key. Links out when there is one. */
export function TrackerChip({ ticket, fallbackKey }: { ticket?: TicketLink | null; fallbackKey?: string }) {
  if (!ticket) {
    return fallbackKey ? <Chip testId="tracker-chip">{fallbackKey}</Chip> : null;
  }
  const words = ticket.tracker === "github" ? "GitHub" : ticket.tracker === "jira" ? "Jira" : ticket.tracker;
  return (
    <a
      href={ticket.url}
      target="_blank"
      rel="noreferrer"
      data-testid="tracker-chip"
      aria-label={`${ticket.key} in ${words}${ticket.linked ? ", linked" : ""} (opens in a new tab)`}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm border border-line-strong bg-inset px-1.5 text-xs text-fg-secondary hover:border-line-emphasis hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
    >
      {ticket.key}
      {ticket.linked && <span className="text-fg-muted">linked</span>}
    </a>
  );
}

/** An item's key (or its breakdown number) and its title on one line; the title links when `href` is given. */
export function KeyTitle({ item, href, useNumber = false, className = "" }: { item: Pick<Item, "key" | "n" | "title">; href?: string; useNumber?: boolean; className?: string }) {
  const key = useNumber ? item.n : item.key;
  return (
    <span className={`flex min-w-0 items-baseline gap-2 ${className}`.trim()}>
      <span className="shrink-0 text-xs text-fg-muted text-numeric">{key}</span>
      {href ? (
        <Link href={href} className="min-w-0 text-sm font-medium text-fg [overflow-wrap:anywhere] hover:underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg rounded">
          {item.title}
        </Link>
      ) : (
        <span className="min-w-0 text-sm font-medium text-fg [overflow-wrap:anywhere]">{item.title}</span>
      )}
    </span>
  );
}

// ── Progress by state ────────────────────────────────────────────────

/** The bar's order, left to right: done first (however it got done), not started last. */
export const COUNT_ORDER: { key: keyof StateCounts; state: ItemState; word: (n: number) => string }[] = [
  { key: "merged", state: "merged", word: () => "done" },
  { key: "running", state: "running", word: () => "in progress" },
  { key: "stuck", state: "stuck", word: () => "stuck" },
  { key: "needs_answer", state: "needs_answer", word: (n) => (n === 1 ? "needs an answer" : "need an answer") },
  { key: "waiting", state: "waiting", word: () => "waiting" },
  { key: "not_started", state: "not_started", word: () => "not started" },
];

/** A bar split by item state. Nothing yet: a dashed outline. */
export function StateBar({ counts, total, className = "h-2" }: { counts: StateCounts; total: number; className?: string }) {
  if (!total) return <div aria-hidden="true" data-testid="state-bar-empty" className={`w-full rounded-full bg-control ${className}`} />;
  return (
    <div aria-hidden="true" data-testid="state-bar" className={`flex w-full gap-0.5 overflow-hidden rounded-full bg-control ${className}`}>
      {COUNT_ORDER.map(({ key, state }) => {
        const n = counts[key] ?? 0;
        if (!n) return null;
        return <span key={key} data-state={state} className={`h-full ${ITEM_STATE[state].bar}`} style={{ width: `${(n / total) * 100}%` }} />;
      })}
    </div>
  );
}

/** The bar's legend: "7 done", "1 needs an answer"; the states that need a look can link. */
export function StateLegend({ counts, hrefFor, mergedWord }: { counts: StateCounts; hrefFor?: (state: ItemState) => string | undefined; mergedWord?: string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm" data-testid="state-legend">
      {COUNT_ORDER.map(({ key, state, word }) => {
        const n = counts[key] ?? 0;
        if (!n) return null;
        const dot = <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${ITEM_STATE[state].bar}`} />;
        const text = (
          <>
            <span className="font-medium text-fg text-numeric">{n}</span> {key === "merged" && mergedWord ? mergedWord : word(n)}
          </>
        );
        const href = hrefFor?.(state);
        return (
          <li key={key} className="inline-flex items-center gap-1.5 text-fg-secondary">
            {href ? (
              <Link href={href} className="inline-flex items-center gap-1.5 rounded text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg">
                {dot}
                {text}
              </Link>
            ) : (
              <>
                {dot}
                {text}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A check mark in a list ("Done when", "Before it creates anything"). */
export function CheckMark({ ok = true }: { ok?: boolean }) {
  return <span aria-hidden="true" className={`inline-flex shrink-0 [&_svg]:h-3.5 [&_svg]:w-3.5 ${ok ? "text-good" : "text-bad"}`}>{ok ? <CheckIcon /> : <XIcon />}</span>;
}

// ── Numbers and words ────────────────────────────────────────────────

/** Tokens as people say them: 2.4M, 214k, 900. Model cost is always tokens, never money. */
export function tokensText(n?: number | null): string {
  const v = Math.max(0, Math.round(n ?? 0));
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
}

/** "Fri 4 Dec": a day as people say it. */
export function dayText(at: string): string {
  const d = new Date(at.length === 10 ? `${at}T12:00:00` : at);
  if (Number.isNaN(d.getTime())) return at;
  const wd = d.toLocaleDateString("en-GB", { weekday: "short" });
  const mo = d.toLocaleDateString("en-GB", { month: "short" });
  return `${wd} ${d.getDate()} ${mo}`;
}

/** "1.2, 1.3 and 3.3". */
export function andList(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Where a voyage's page is: the review while it's being written, the voyage page after (and for one brought in from a Jira epic). */
export function voyageHref(id: string, state: VoyageState, fromJira = false): string {
  const planning = !fromJira && (state === "describing" || state === "reading" || state === "breakdown" || state === "creating");
  return planning ? `/voyages/new?id=${encodeURIComponent(id)}` : `/voyages/detail?id=${encodeURIComponent(id)}`;
}
