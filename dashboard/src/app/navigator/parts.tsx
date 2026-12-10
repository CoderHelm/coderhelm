"use client";

// The pieces of the Navigator page: the forecast, the board's columns and cards,
// the order of work as waves, the suggestion cards and the stuck cards. They
// only draw what GET /api/navigator said; the page (page.tsx) owns the state.

import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Callout } from "@/components/callout";
import { cardClass, SectionHeading } from "@/components/page";
import { FilePath } from "@/components/file-path";
import { ChevronRightIcon } from "@/components/icons";
import { TONES } from "@/components/list/status";
import { buttonClass, focusRing, fullWidthOnPhone } from "@/components/ui";
import {
  barParts,
  courseHref,
  daysLeft,
  endDate,
  KIND_LOOK,
  since,
  STAGES,
  stageInfo,
  waitingOn,
  type CourseData,
  type CourseItem,
  type CourseSuggestion,
  type Evidence,
  type Stuck,
} from "@/lib/navigator";

/** Where a link from the page goes: the same board and view, with a ticket open. */
export type Where = { board?: string; sprint?: string; tab?: string };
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
    <span className="inline-flex min-w-0 max-w-32 items-center whitespace-nowrap rounded-full bg-control px-2 py-0.5 text-xs text-fg-secondary">
      <span className="min-w-0 truncate">{a.name || "A person"}</span>
    </span>
  );
}

export function StageDot({ stage, className = "" }: { stage: string; className?: string }) {
  return <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${stageInfo(stage)?.dot ?? "bg-neutral-solid"} ${className}`} />;
}

// ── Forecast ───────────────────────────────────────────────────────────

export function Forecast({ data, where }: { data: CourseData; where: Where }) {
  const f = data.forecast;
  const kanban = data.board.kind === "kanban";
  const parts = barParts(f.by_stage).filter((p) => p.n > 0);
  const total = parts.reduce((n, p) => n + p.n, 0);
  const words = parts.map((p) => `${p.n} ${p.label}`).join(", ");
  const end = endDate(data.sprint);
  const left = daysLeft(data.sprint);
  const span = data.sprint?.start && data.sprint?.end ? Date.parse(data.sprint.end) - Date.parse(data.sprint.start) : 0;
  const elapsed = span > 0 ? Math.min(100, Math.max(0, Math.round(((Date.now() - Date.parse(data.sprint!.start!)) / span) * 100))) : null;
  const atRisk = f.at_risk ?? [];
  const noForecast = !kanban && f.likely_done == null;
  const shown = atRisk.slice(0, 5);
  return (
    <section aria-label={kanban ? "Flow" : "Sprint forecast"} data-testid="navigator-forecast" className={`${cardClass} flex flex-wrap items-center gap-x-6 gap-y-4`}>
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3">
        {kanban ? (
          <div className="flex flex-wrap items-baseline gap-x-3" data-testid="navigator-throughput">
            {f.throughput ? (
              <>
                <span className="text-display text-fg-strong">{f.throughput.done}</span>{" "}
                <span className="text-sm text-fg-secondary">finished in the last {f.throughput.days} days</span>
              </>
            ) : (
              <span className="text-sm text-fg-secondary">How much finished lately isn&rsquo;t known yet.</span>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1" data-testid="navigator-likely">
            <p className="text-lg font-semibold text-fg-strong" data-testid="navigator-headline">
              {f.total} {f.total === 1 ? "ticket" : "tickets"}
              {left ? `, ${left}` : ""}.
            </p>
            {f.likely_done == null ? (
              <>
                <p className="text-sm text-fg-secondary">Not enough history to forecast yet.</p>
                {elapsed != null && (f.done ?? 0) > 0 && (
                  <p className="text-sm text-fg-secondary" data-testid="navigator-sofar">
                    {f.done} of {f.total} done, with {elapsed}% of the sprint gone.
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-fg-secondary">
                At this team&rsquo;s pace, about <span className="text-numeric font-semibold text-fg-strong">{f.likely_done}</span> should be done{end ? ` by ${end}` : ""}.
              </p>
            )}
            {f.basis && (
              <p className="text-xs text-fg-muted" data-testid="navigator-basis">
                {f.likely_done == null ? f.basis.replace(/^Not enough history to forecast yet: /, "").replace(/^./, (c) => c.toUpperCase()) : f.basis}
              </p>
            )}
          </div>
        )}
        {total > 0 && (
          <>
            <div role="img" aria-label={words} data-testid="navigator-stagebar" className="flex h-2 gap-0.5 overflow-hidden rounded-sm">
              {parts.map((p) => (
                <span key={p.key} className={`basis-0 ${p.swatch}`} style={{ flexGrow: p.n }} />
              ))}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" data-testid="navigator-legend">
              {parts.map((p) => (
                <li key={p.key} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${p.swatch}`} />
                  {p.n} {p.label}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1.5" data-testid="navigator-atrisk">
        {kanban && (
          <p className="text-sm text-fg-secondary" data-testid="navigator-wipage">
            {f.wip_age
              ? [
                  f.wip_age.median_days != null ? `Work in progress is ${f.wip_age.median_days} ${f.wip_age.median_days === 1 ? "day" : "days"} old (median)` : "",
                  f.wip_age.oldest ? `the oldest, ${f.wip_age.oldest.key}, is ${f.wip_age.oldest.days} ${f.wip_age.oldest.days === 1 ? "day" : "days"} old` : "",
                ]
                  .filter(Boolean)
                  .join("; ") + "."
              : "How old work in progress is isn't known yet."}
          </p>
        )}
        <h2 className="text-xs text-fg-muted">At risk</h2>
        {noForecast ? (
          <p className="text-sm text-fg-secondary">Can&rsquo;t say yet, without a forecast.</p>
        ) : atRisk.length === 0 ? (
          <p className="text-sm text-fg-secondary">{kanban ? "Nothing is flagged at risk." : "Nothing is flagged at risk: the forecast covers the sprint."}</p>
        ) : (
          <>
            {!kanban && (
              <p className="text-sm text-fg-secondary" data-testid="navigator-atrisk-count">
                <span className="font-semibold text-warn-strong">{atRisk.length}</span> of {f.total} {atRisk.length === 1 ? "is" : "are"} unlikely to finish by {end || "the end"}:
              </p>
            )}
            <ul className="space-y-1">
              {shown.map((r) => (
                <li key={r.key} className="text-sm text-warn-strong">
                  <Link href={itemLink(where, r.key)} scroll={false} className={`rounded font-medium underline-offset-4 hover:underline ${focusRing}`}>
                    {r.key}
                  </Link>{" "}
                  <span className="text-fg-secondary">{r.reason}</span>
                </li>
              ))}
            </ul>
            {atRisk.length > shown.length && <p className="text-xs text-fg-muted">and {atRisk.length - shown.length} more</p>}
          </>
        )}
      </div>
    </section>
  );
}

/** Mine | Everyone, with the number of tickets each holds. Nothing here is remembered: a page load is Mine. */
export function ViewSwitch({ value, counts, busy, onChange }: { value: "mine" | "everyone"; counts?: { mine: number; everyone: number }; busy: boolean; onChange: (v: "mine" | "everyone") => void }) {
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
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium max-md:h-11 max-md:flex-1 max-md:justify-center ${focusRing} ${value === o.v ? "bg-surface text-fg-strong shadow-sm" : "text-fg-secondary hover:text-fg"}`}
        >
          {o.label}
          {o.n != null && <span className="text-numeric text-xs text-fg-muted">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

/** Tickets with no plan: one line with the count and an action; the keys are behind Show. */
export function UnplannedLine({ keys, count, line, where, onPlan, onOpen }: { keys: string[]; count: number; line: string; where: Where; onPlan?: () => void; onOpen: (el: HTMLElement) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div data-testid="navigator-unplanned" className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64 text-sm text-fg-secondary">{line}</p>
        <div className="flex shrink-0 items-center gap-2">
          {onPlan && (
            <button type="button" onClick={onPlan} data-testid="navigator-unplanned-plan" className={buttonClass("secondary", "sm")}>
              Plan them
            </button>
          )}
          {keys.length > 0 && (
            <button type="button" aria-expanded={shown} aria-controls="navigator-unplanned-keys" onClick={() => setShown((v) => !v)} data-testid="navigator-unplanned-toggle" className={buttonClass("ghost", "sm")}>
              {shown ? "Hide" : "Show"}
              <span className="sr-only"> the {count} tickets</span>
            </button>
          )}
        </div>
      </div>
      {shown && (
        <ul id="navigator-unplanned-keys" data-testid="navigator-unplanned-keys" className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
          {keys.map((k) => (
            <li key={k}>
              <Link href={itemLink(where, k)} scroll={false} onClick={(e) => onOpen(e.currentTarget)} className={`text-data rounded text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
                {k}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What CoderHelm can't see yet, said plainly. */
export function Unknowns({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div data-testid="navigator-unknowns">
      <Callout variant="neutral" title="Not known yet" live={false}>
        <ul className="list-disc space-y-0.5 pl-5 text-fg-secondary">
          {lines.map((l) => (
            <li key={l} className="[overflow-wrap:anywhere]">
              {l}
            </li>
          ))}
        </ul>
      </Callout>
    </div>
  );
}

// ── Cards ──────────────────────────────────────────────────────────────

export const ItemCard = memo(function ItemCard({ item, where, stuck, unplanned = false, onOpen }: { item: CourseItem; where: Where; stuck: boolean; unplanned?: boolean; onOpen: (el: HTMLElement) => void }) {
  return (
    <Link
      href={itemLink(where, item.key)}
      scroll={false}
      onClick={(e) => onOpen(e.currentTarget)}
      data-testid="navigator-card"
      data-key={item.key}
      data-stage={item.stage}
      className={`flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-3 hover:border-line-emphasis ${focusRing}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-data shrink-0 whitespace-nowrap text-fg-muted">{item.key}</span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1">
          {stuck && <Chip tone="severe">Stuck</Chip>}
          <AssigneeChip a={item.assignee} />
        </span>
      </span>
      <span className="text-sm font-medium text-fg text-pretty [overflow-wrap:anywhere]">{item.title}</span>
      <span className="flex items-start gap-1.5 text-xs text-fg-muted">
        <StageDot stage={item.stage} className="mt-1.5" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{item.status_line}</span>
      </span>
      {item.touches && item.touches.length > 0 && (
        <span data-testid="navigator-touches" className="text-xs text-fg-muted [overflow-wrap:anywhere]">
          <span className="font-medium text-fg-secondary">Touches: </span>
          {item.touches.join(", ")}
        </span>
      )}
      {unplanned && (
        <span className="self-start">
          <Chip tone="neutral" testId="navigator-noplan">
            No plan yet
          </Chip>
        </span>
      )}
      {item.waits_on.map((w) => (
        <span
          key={w.rule_id}
          data-testid="navigator-wait"
          data-met={w.met ? "" : undefined}
          className={`rounded-md border px-2 py-1 text-xs [overflow-wrap:anywhere] ${w.met ? "border-info-line bg-info-soft text-info-strong" : "border-warn-line bg-warn-soft text-warn-strong"}`}
        >
          <span className="sr-only">{w.met ? "Met: " : "Waiting: "}</span>
          {w.text}
        </span>
      ))}
    </Link>
  );
});

// ── Board ──────────────────────────────────────────────────────────────

export function columnsOf(items: CourseItem[]) {
  const known = STAGES.filter((s) => s.key !== "done" || items.some((i) => i.stage === "done"));
  const cols = known.map((s) => ({ ...s, items: items.filter((i) => i.stage === s.key) }));
  // A stage this dashboard doesn't know yet still shows its tickets, under its own name.
  const other = items.filter((i) => !STAGES.some((s) => s.key === i.stage));
  if (other.length) cols.push({ key: "other" as never, label: "Other", dot: "bg-neutral-solid", items: other });
  return cols;
}

/**
 * A row that scrolls sideways one screenful at a time: it stops on a column,
 * never in the middle of a card; an edge fade and two arrow buttons show that
 * there is more, and the arrows go dim at either end. `heading` sits on the
 * left of the arrows.
 */
export function HScroll({ label, heading, children, testId, itemClass }: { label: string; heading?: ReactNode; children: ReactNode; testId: string; itemClass: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [edge, setEdge] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const next = { start: el.scrollLeft > 1, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 };
    setEdge((p) => (p.start === next.start && p.end === next.end ? p : next));
  }, []);
  // Accepting or dismissing a card removes a child without changing the
  // scroller's own size and without a scroll event, so the observers are set
  // up again, and the edges measured, whenever the count changes.
  const count = Array.isArray(children) ? children.length : 1;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [measure, count]);
  const by = (dir: 1 | -1) => box.current?.scrollBy({ left: dir * box.current.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const arrow = "inline-flex h-8 w-8 items-center justify-center rounded-md border border-line-strong bg-control text-fg-secondary hover:bg-control-hover disabled:opacity-40 disabled:hover:bg-control";
  return (
    <div data-testid={testId}>
      <div className="mb-2 flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">{heading}</div>
        <div className="flex shrink-0 gap-1">
          <button type="button" aria-label={`Scroll ${label} left`} disabled={!edge.start} onClick={() => by(-1)} data-testid={`${testId}-prev`} className={`${arrow} ${focusRing}`}>
            <span aria-hidden="true" className="rotate-180">
              <ChevronRightIcon />
            </span>
          </button>
          <button type="button" aria-label={`Scroll ${label} right`} disabled={!edge.end} onClick={() => by(1)} data-testid={`${testId}-next`} className={`${arrow} ${focusRing}`}>
            <span aria-hidden="true">
              <ChevronRightIcon />
            </span>
          </button>
        </div>
      </div>
      <div className="relative">
        <div ref={box} role="region" aria-label={label} tabIndex={0} data-testid={`${testId}-scroller`} className={`relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin] ${focusRing}`}>
          {Array.isArray(children) ? children.map((c, i) => <div key={i} className={`shrink-0 snap-start ${itemClass}`}>{c}</div>) : children}
        </div>
        <div aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-canvas to-transparent transition-opacity motion-reduce:transition-none ${edge.start ? "opacity-100" : "opacity-0"}`} />
        <div aria-hidden="true" className={`pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-canvas to-transparent transition-opacity motion-reduce:transition-none ${edge.end ? "opacity-100" : "opacity-0"}`} />
      </div>
    </div>
  );
}

/** Columns as wide as a quarter of the row (a third on a tablet, half on a small one), so whole columns fill it. */
const COLUMN_W = "w-[calc((100%-0.75rem)/2)] md:w-[calc((100%-1.5rem)/3)] xl:w-[calc((100%-2.25rem)/4)]";

/** Cards a column shows before "Show more": a sprint of 100 tickets keeps the page light. */
const FIRST_CARDS = 12;
/** On a phone the list is one column, so a stage starts shorter. */
const PHONE_CARDS = 5;

/** The cards of one column, the first batch and a button for the rest. */
function Cards({ items, where, stuckKeys, unplanned, onOpen, first = FIRST_CARDS }: { first?: number; items: CourseItem[]; where: Where; stuckKeys: Set<string>; unplanned: Set<string>; onOpen: (el: HTMLElement) => void }) {
  const [all, setAll] = useState(false);
  const list = all ? items : items.slice(0, first);
  return (
    <>
      {list.map((i) => (
        <ItemCard key={i.key} item={i} where={where} stuck={stuckKeys.has(i.key)} unplanned={unplanned.has(i.key)} onOpen={onOpen} />
      ))}
      {!all && items.length > first && (
        <button type="button" onClick={() => setAll(true)} data-testid="navigator-show-more" className={`${buttonClass("secondary", "sm")} ${fullWidthOnPhone}`}>
          Show {items.length - first} more
        </button>
      )}
    </>
  );
}

export function Board({ items, where, stuckKeys, unplanned, onOpen }: { items: CourseItem[]; where: Where; stuckKeys: Set<string>; unplanned: Set<string>; onOpen: (el: HTMLElement) => void }) {
  const cols = columnsOf(items);
  return (
    <HScroll label="Board stages" testId="navigator-board" itemClass={COLUMN_W} heading={<p className="text-xs text-fg-muted">{cols.length} stages, scroll sideways for the rest</p>}>
      {cols.map((c) => (
        <section key={c.key} aria-label={c.label} data-testid="navigator-column" data-stage={c.key} className="flex min-w-0 flex-col gap-2">
          <h3 className="flex h-7 items-center justify-between px-1 text-xs font-medium text-fg-secondary">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${c.dot}`} />
              {c.label}
            </span>
            <span className="text-numeric text-fg-muted">
              <span className="sr-only">{c.items.length === 1 ? "1 ticket" : `${c.items.length} tickets`}</span>
              <span aria-hidden="true">{c.items.length}</span>
            </span>
          </h3>
          {c.items.length === 0 ? (
            <p className="px-1 text-xs text-fg-muted">Nothing here.</p>
          ) : (
            <Cards items={c.items} where={where} stuckKeys={stuckKeys} unplanned={unplanned} onOpen={onOpen} />
          )}
        </section>
      ))}
    </HScroll>
  );
}

/** The suggestions as a row of cards above the board, a few at a time. */
export function SuggestionRow({ cards, open }: { cards: ReactNode[]; open: number }) {
  return (
    <aside aria-label="Suggestions from CoderHelm" data-testid="navigator-rail">
      {cards.length === 0 ? (
        <>
          <SectionHeading count={`${open} open`}>Suggestions</SectionHeading>
          <p className="mt-2 text-sm text-fg-muted">Nothing to suggest right now.</p>
        </>
      ) : (
        <HScroll label="suggestions" testId="navigator-suggestion-row" itemClass="w-full md:w-[calc((100%-0.75rem)/2)] xl:w-[calc((100%-1.5rem)/3)]" heading={<SectionHeading count={`${open} open`}>Suggestions</SectionHeading>}>
          {cards}
        </HScroll>
      )}
    </aside>
  );
}

// ── Order of work ──────────────────────────────────────────────────────

export function Waves({ data, where, stuckKeys, unplanned, onOpen, onAddRule }: { data: CourseData; where: Where; stuckKeys: Set<string>; unplanned: Set<string>; onOpen: (el: HTMLElement) => void; onAddRule: () => void }) {
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  return (
    <div data-testid="navigator-waves">
      {data.waves.length === 0 && <p className="text-sm text-fg-muted">No order between tickets yet. Add a rule, or let CoderHelm read the plans to suggest one.</p>}
      <ol className="flex flex-col">
        {data.waves.map((w, n) => {
          const items = w.keys.map((k) => byKey.get(k)).filter((i): i is CourseItem => !!i);
          const first = n === 0;
          return (
            <li key={`${n}-${w.label}`} data-testid="navigator-wave" className="flex gap-4">
              <div aria-hidden="true" className="flex w-7 shrink-0 flex-col items-center">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${first ? "bg-warn-solid text-fg-inverse" : "bg-control text-fg"}`}>{n + 1}</span>
                <span className="min-h-6 w-0.5 flex-1 bg-line" />
              </div>
              <div className="min-w-0 flex-1 pb-6">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h3 className="text-lg font-semibold text-fg-strong [overflow-wrap:anywhere]">
                    <span className="sr-only">{`Step ${n + 1}: `}</span>
                    {w.label}
                  </h3>
                  <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{w.why}</p>
                </div>
                <div className="mt-2.5 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(16rem,100%),1fr))]">
                  {items.map((i) => (
                    <ItemCard key={i.key} item={i} where={where} stuck={stuckKeys.has(i.key)} unplanned={unplanned.has(i.key)} onOpen={onOpen} />
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className={`flex gap-4 ${data.waves.length ? "" : "mt-3"}`}>
        {data.waves.length > 0 && <span aria-hidden="true" className="w-7 shrink-0" />}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={onAddRule} data-testid="navigator-add-rule" className={buttonClass("secondary", "md")}>
            Add an order rule
          </button>
          <span className="text-xs text-fg-muted">A rule that starts one ticket after another also writes a Jira &ldquo;blocks&rdquo; link, when CoderHelm is allowed to.</span>
        </div>
      </div>
    </div>
  );
}

/** Phone: what comes after the first wave, each with the rule it waits on. */
export function NextInOrder({ data, where, onOpen }: { data: CourseData; where: Where; onOpen: (el: HTMLElement) => void }) {
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  const rows = data.waves
    .slice(1)
    .flatMap((w) => w.keys)
    .map((k) => byKey.get(k))
    .filter((i): i is CourseItem => !!i);
  if (rows.length === 0) return <p className="text-sm text-fg-muted">Nothing waits on anything else.</p>;
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="navigator-next">
      {rows.map((i) => (
        <li key={i.key}>
          <Link href={itemLink(where, i.key)} scroll={false} onClick={(e) => onOpen(e.currentTarget)} className={`flex min-h-14 items-center gap-3 px-4 py-2 ${focusRing}`} data-testid="navigator-next-row">
            <span className="text-data text-fg-muted">{i.key}</span>
            <span className="min-w-0 flex-1 text-sm text-fg-secondary [overflow-wrap:anywhere]">{(waitingOn(i) ?? i.waits_on[0])?.text ?? i.status_line}</span>
          </Link>
        </li>
      ))}
    </ol>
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
            {e.repo && e.path && <span aria-hidden="true"> · </span>}
            {e.path && <FilePath path={e.line ? `${e.path}:${e.line}` : e.path} />}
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
        <details className="mt-1 text-xs text-fg-muted">
          <summary className={`inline-block cursor-pointer rounded ${focusRing}`}>{rest.length} more {rest.length === 1 ? "line" : "lines"} of evidence</summary>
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

export function StuckCard({
  st,
  suggestion,
  local,
  where,
  onAccept,
  onUndoDone,
  onOpen,
}: {
  st: Stuck;
  /** The suggestion that performs this row's action, when there is one. */
  suggestion: CourseSuggestion | undefined;
  local: Local | undefined;
  where: Where;
  onAccept: () => void;
  onUndoDone: () => void;
  onOpen: (el: HTMLElement) => void;
}) {
  const for_ = since(st.since);
  const done = local && local.state === "accepted" ? local : null;
  return (
    <article data-testid="navigator-stuck" data-key={st.key} data-kind={st.kind} aria-label={`Stuck: ${st.key}`} className="flex min-w-0 flex-col gap-2 rounded-lg border border-severe-line bg-severe-soft p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={itemLink(where, st.key)} scroll={false} onClick={(e) => onOpen(e.currentTarget)} className={`text-data rounded text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
          {st.key}
        </Link>
        <Chip tone="severe">{stuckWords(st.kind)}</Chip>
        {for_ && <span className="text-xs text-fg-muted">for {for_}</span>}
      </div>
      <p className="text-sm text-fg text-pretty [overflow-wrap:anywhere]">{st.reason}</p>
      {done ? (
        <div role="status" className="flex items-center justify-between gap-2 text-xs">
          <span className="text-good">{done.message}</span>
          {done.undo && (
            <button type="button" onClick={onUndoDone} className={`${buttonClass("ghost", "sm")} text-accent`}>
              Undo
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 max-md:grid max-md:grid-cols-2">
          {suggestion ? (
            <button type="button" onClick={onAccept} data-testid="navigator-stuck-action" className={buttonClass("primary", "sm")}>
              {suggestion.action.label}
            </button>
          ) : null}
          <Link href={itemLink(where, st.key)} scroll={false} onClick={(e) => onOpen(e.currentTarget)} className={`${buttonClass("secondary", "sm")}`}>
            Open {st.key}
          </Link>
          {local?.state === "error" && (
            <p role="alert" className="w-full text-xs text-bad">
              {local.message}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

// ── Phone: the board as a stage list ───────────────────────────────────

export function StageList({ items, where, stuckKeys, unplanned, onOpen }: { items: CourseItem[]; where: Where; stuckKeys: Set<string>; unplanned: Set<string>; onOpen: (el: HTMLElement) => void }) {
  return (
    <div className="space-y-6" data-testid="navigator-stagelist">
      {columnsOf(items)
        .filter((c) => c.items.length > 0)
        .map((c) => (
          <section key={c.key} aria-labelledby={`stage-${c.key}`}>
            <SectionHeading id={`stage-${c.key}`} level={3} count={c.items.length}>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${c.dot}`} />
                {c.label}
              </span>
            </SectionHeading>
            <div className="mt-2 flex flex-col gap-2">
              <Cards items={c.items} where={where} stuckKeys={stuckKeys} unplanned={unplanned} onOpen={onOpen} first={PHONE_CARDS} />
            </div>
          </section>
        ))}
    </div>
  );
}
