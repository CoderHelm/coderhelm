"use client";

// The overview's two time charts, open pull requests by stage per day and
// every merge's cycle time, with one shared date range: drag across either
// plot to zoom into those dates, or pick 2w, 30d or 90d; "Reset zoom" goes
// back to all of it. The keys under them hide or show a stage or an author
// type. Hover (or tap) reads a day or a merge; a click opens the pull
// request, or the list of pull requests open that day. Plain SVG on the
// dashboard's tokens, like the rest of the overview's charts.

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { OverviewPercentiles, PrStage, PrsOverview } from "@/lib/api";
import { focusRing } from "@/components/ui";
import { CHART } from "@/lib/tokens";
import { ChartTip, countTicks, hexPath, jitter, shortDay, STAGE_SVG_FILL, TICKS, useWidth } from "./charts";
import { dur, durLong, prHref, STAGES, type Scope } from "./model";

const DAY_MS = 86_400_000;
const MIN_SPAN = 2 * DAY_MS;

/** A date range in ms, both ends the start of a UTC day, `to` included. */
export type Range = { from: number; to: number };

type FlowDay = NonNullable<NonNullable<PrsOverview["trends"]>["flow"]>[number];
type Merge = NonNullable<PrsOverview["trends"]>["merged"][number];
export type AuthorType = "person" | "coderhelm" | "bot";

const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const startOfDay = (t: number) => Math.floor(t / DAY_MS) * DAY_MS;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

export function authorOf(m: Merge): AuthorType {
  if (m.coderhelm || m.author_type === "coderhelm") return "coderhelm";
  return m.author_type === "bot" || m.author_type === "other_bot" ? "bot" : "person";
}

/** Date ticks for a span: daily, every 2 days, weekly or fortnightly on Mondays, whichever fits. */
function dateTicks(r: Range, width: number): number[] {
  const days = (r.to - r.from) / DAY_MS + 1;
  const fit = Math.max(2, Math.floor(width / 72));
  const step = [1, 2, 7, 14, 28].find((s) => days / s <= fit) ?? 28;
  const out: number[] = [];
  for (let t = r.from; t <= r.to; t += DAY_MS) {
    const k = Math.round((t - r.from) / DAY_MS);
    const monday = new Date(t).getUTCDay() === 1;
    if (step < 7 ? k % step === 0 : monday && Math.round((t - Date.UTC(2024, 0, 1)) / DAY_MS / 7) % (step / 7) === 0) out.push(t);
  }
  return out;
}

function rangeWords(r: Range): string {
  return `${shortDay(r.from)} to ${shortDay(r.to)}`;
}

/**
 * Drag across the plot (mouse or pen) to pick a date range. A drag shorter
 * than 8px is a click. Touch scrolls the page as usual; zoom there with the
 * range buttons.
 */
function useBrush(left: number, right: number, at: (px: number) => number, onZoom: (r: Range) => void) {
  const [drag, setDrag] = useState<{ x0: number; x1: number } | null>(null);
  const moved = useRef(false);
  const local = (e: ReactPointerEvent) => e.clientX - (e.currentTarget as Element).getBoundingClientRect().left;
  return {
    drag,
    /** True right after a drag ended, so the click that follows it does nothing. */
    wasDrag: () => moved.current,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        moved.current = false;
        if (e.pointerType === "touch" || e.button !== 0) return;
        const x = Math.min(right, Math.max(left, local(e)));
        setDrag({ x0: x, x1: x });
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e: ReactPointerEvent) => {
        if (!drag) return;
        setDrag({ ...drag, x1: Math.min(right, Math.max(left, local(e))) });
      },
      onPointerUp: () => {
        if (!drag) return;
        const [a, b] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
        setDrag(null);
        if (b - a < 8) return;
        moved.current = true;
        const from = startOfDay(at(a));
        const to = Math.max(from + MIN_SPAN - DAY_MS, startOfDay(at(b)));
        onZoom({ from, to });
      },
    },
  };
}

/** Keyboard zoom on a chart: + halves the range around the focused date, - doubles it, 0 resets. */
function zoomKeys(e: KeyboardEvent, shown: Range, around: number | null, full: Range, onZoom: (r: Range | null) => void): boolean {
  const span = shown.to - shown.from;
  const mid = around ?? shown.from + span / 2;
  if (e.key === "+" || e.key === "=") {
    const half = Math.max(MIN_SPAN, span / 2) / 2;
    onZoom({ from: startOfDay(mid - half), to: startOfDay(mid + half) });
    return true;
  }
  if (e.key === "-" || e.key === "_") {
    const from = Math.max(full.from, startOfDay(mid - span));
    const to = Math.min(full.to, startOfDay(mid + span));
    onZoom(from <= full.from && to >= full.to ? null : { from, to });
    return true;
  }
  if (e.key === "0") {
    onZoom(null);
    return true;
  }
  return false;
}

/** 2w, 30d, 90d or all, the range both charts show, and Reset zoom. */
export function RangeBar({ range, shown, preset, onPreset, onReset }: { range: Range | null; shown: Range; preset: number | null; onPreset: (days: number | null) => void; onReset: () => void }) {
  const opts: [number | null, string][] = [
    [14, "2w"],
    [30, "30d"],
    [90, "90d"],
    [null, "All"],
  ];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="trend-range">
      <div role="group" aria-label="Date range" className="inline-flex rounded-md border border-line bg-raised p-0.5">
        {opts.map(([d, label]) => {
          const on = d === null ? range === null : preset === d;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => onPreset(d)}
              className={`min-h-9 min-w-11 rounded px-2.5 text-xs font-medium sm:min-h-7 ${on ? "bg-control text-fg-strong" : "text-fg-muted hover:text-fg"} ${focusRing}`}
              data-testid={`trend-preset-${d ?? "all"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <span className="text-xs tabular-nums text-fg-muted" data-testid="trend-shown">
        {rangeWords(shown)}
      </span>
      {range && (
        <button type="button" onClick={onReset} className={`min-h-9 rounded-md border border-line px-2.5 text-xs text-fg-secondary hover:text-fg sm:min-h-7 ${focusRing}`} data-testid="trend-reset">
          Reset zoom
        </button>
      )}
      <span className="hidden text-xs text-fg-muted sm:inline">Drag across a chart to zoom</span>
    </div>
  );
}

/** One key item that hides or shows its series. */
function Toggle({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded px-1.5 text-xs sm:min-h-7 ${on ? "text-fg-secondary" : "text-fg-subtle line-through"} hover:text-fg ${focusRing}`}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

/** The stages under the flow chart; each hides or shows its band. */
export function StageToggles({ hidden, onToggle }: { hidden: Set<PrStage>; onToggle: (s: PrStage) => void }) {
  return (
    <div className="flex flex-wrap gap-x-1 gap-y-0.5" role="group" aria-label="Stages shown">
      {STAGES.map((s) => (
        <Toggle key={s.stage} on={!hidden.has(s.stage)} onClick={() => onToggle(s.stage)} testId={`stage-toggle-${s.stage}`}>
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <rect x="1" y="1" width="8" height="8" rx="2" className={STAGE_SVG_FILL[s.stage]} />
          </svg>
          {s.short}
        </Toggle>
      ))}
    </div>
  );
}

const AUTHOR: Record<AuthorType, { label: string; tip: string; fill: string }> = {
  person: { label: "People's", tip: "A person's", fill: "fill-accent-solid" },
  coderhelm: { label: "CoderHelm's", tip: "CoderHelm's", fill: "fill-info-solid" },
  bot: { label: "Other bots'", tip: "Another bot's", fill: "fill-done-solid" },
};

function AuthorMark({ type, cx, cy, r, className = "", opacity }: { type: AuthorType; cx: number; cy: number; r: number; className?: string; opacity?: number }) {
  const cls = `${AUTHOR[type].fill} ${className}`;
  if (type === "coderhelm") return <path d={hexPath(cx, cy, r + 0.6)} className={cls} fillOpacity={opacity} />;
  if (type === "bot") return <rect x={cx - r * 0.85} y={cy - r * 0.85} width={r * 1.7} height={r * 1.7} className={cls} fillOpacity={opacity} />;
  return <circle cx={cx} cy={cy} r={r} className={cls} fillOpacity={opacity} />;
}

/** The authors under the cycle chart, each a toggle, and the rolling lines' switch. */
export function CycleToggles({ present, hidden, onToggle, rolling, onRolling }: { present: AuthorType[]; hidden: Set<AuthorType>; onToggle: (a: AuthorType) => void; rolling: boolean; onRolling: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
      <div className="flex flex-wrap gap-x-1" role="group" aria-label="Authors shown">
        {present.map((a) => (
          <Toggle key={a} on={!hidden.has(a)} onClick={() => onToggle(a)} testId={`cycle-toggle-${a}`}>
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
              <AuthorMark type={a} cx={5} cy={5} r={3.5} />
            </svg>
            {AUTHOR[a].label}
          </Toggle>
        ))}
      </div>
      <Toggle on={rolling} onClick={onRolling} testId="cycle-toggle-rolling">
        <svg aria-hidden="true" width="14" height="10" viewBox="0 0 14 10">
          <path d="M1 7 L5 4 L9 6 L13 2" className="fill-none stroke-fg" strokeWidth="1.5" />
        </svg>
        Rolling p50 and p85
      </Toggle>
      <span className="text-xs text-fg-muted">Ready for review to merge, log scale</span>
    </div>
  );
}

/** The flow chart's own extent: its first to its last day. */
export function flowExtent(days: FlowDay[]): Range | null {
  return days.length ? { from: dayMs(days[0].day), to: dayMs(days[days.length - 1].day) } : null;
}

/** The merges' own extent: the first to the last day a merge happened. */
export function mergeExtent(merged: Merge[]): Range | null {
  if (!merged.length) return null;
  const ts = merged.map((m) => Date.parse(m.merged_at));
  return { from: startOfDay(Math.min(...ts)), to: startOfDay(Math.max(...ts)) };
}

/**
 * Open pull requests per stage at the end of each day, stacked. Days before
 * the stage split (when CoderHelm began reading each pull request's stage)
 * are the total only, on a shaded ground, and the split is named above the
 * plot, where it can't be cut off.
 */
export function StageTrend({ days, splitFrom, range, hidden, onZoom, dayHref }: { days: FlowDay[]; splitFrom: string | null; range: Range | null; hidden: Set<PrStage>; onZoom: (r: Range | null) => void; dayHref: (day: string) => string }) {
  const router = useRouter();
  const [wrapRef, W] = useWidth<HTMLDivElement>(560);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const full = flowExtent(days)!;
  const shown = range ?? full;
  const pad = { l: 32, r: 10, t: 8, b: 22 };
  const H = 200;
  const plotH = H - pad.t - pad.b;
  const span = Math.max(DAY_MS, shown.to - shown.from);
  const x = (t: number) => pad.l + ((t - shown.from) / span) * (W - pad.l - pad.r);
  const at = (px: number) => shown.from + ((px - pad.l) / (W - pad.l - pad.r)) * span;
  const visible = days.map((d, i) => ({ d, i, t: dayMs(d.day) })).filter((v) => v.t >= shown.from && v.t <= shown.to);
  const splitT = splitFrom ? dayMs(splitFrom) : Infinity;
  const hasSplit = (t: number) => t >= splitT;
  const stacked = (d: FlowDay) => STAGES.filter((s) => !hidden.has(s.stage)).reduce((a, s) => a + (d.stages[s.stage] ?? 0), 0);
  const height = (v: { d: FlowDay; t: number }) => (hasSplit(v.t) ? stacked(v.d) : v.d.total);
  const max = Math.max(1, ...visible.map(height));
  const ticks = countTicks(max);
  // The top tick is never below the tallest day, so nothing is clipped.
  if (ticks.length > 1 && ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + (ticks[1] - ticks[0]));
  const top = ticks[ticks.length - 1] || max;
  const y = (v: number) => pad.t + plotH - (v / top) * plotH;
  const after = visible.filter((v) => hasSplit(v.t));
  const before = visible.filter((v) => !hasSplit(v.t));
  const shownStages = STAGES.filter((s) => !hidden.has(s.stage));
  const layers =
    after.length >= 1
      ? shownStages.map((s, k) => {
          const lower = (d: FlowDay) => shownStages.slice(0, k).reduce((a, p) => a + (d.stages[p.stage] ?? 0), 0);
          // A single day still reads: it is drawn a day wide.
          const pts = after.length === 1 ? [after[0], { ...after[0], t: after[0].t + DAY_MS }] : after;
          const up = pts.map((p) => `${x(p.t).toFixed(1)},${y(lower(p.d) + (p.d.stages[s.stage] ?? 0)).toFixed(1)}`);
          const down = pts.map((p) => `${x(p.t).toFixed(1)},${y(lower(p.d)).toFixed(1)}`).reverse();
          return <path key={s.stage} d={`M${up.join("L")}L${down.join("L")}Z`} className={`${STAGE_SVG_FILL[s.stage]} opacity-85`} data-testid="stage-trend-layer" data-stage={s.stage} />;
        })
      : null;
  // The totals before the split join the first split day, so the two read as one line.
  const totalPts = before.length ? [...before, ...(after[0] ? [after[0]] : [])] : [];
  const totalPath =
    totalPts.length >= 2
      ? `M${totalPts.map((p) => `${x(p.t).toFixed(1)},${y(hasSplit(p.t) ? stacked(p.d) : p.d.total).toFixed(1)}`).join("L")}L${x(totalPts[totalPts.length - 1].t).toFixed(1)},${y(0)}L${x(totalPts[0].t).toFixed(1)},${y(0)}Z`
      : null;
  const shadeTo = Math.min(shown.to + DAY_MS, splitT);
  const shade = splitFrom && shown.from < splitT ? { x0: x(shown.from), x1: Math.min(W - pad.r, x(shadeTo)) } : null;
  const brush = useBrush(pad.l, W - pad.r, at, (r) => onZoom(r));
  const pick = (clientX: number) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r || !visible.length) return;
    const t = at(clientX - r.left);
    let best = visible[0];
    for (const v of visible) if (Math.abs(v.t - t) < Math.abs(best.t - t)) best = v;
    setHover(best.i);
  };
  const h = hover != null ? days[hover] : null;
  const hT = h ? dayMs(h.day) : 0;
  const lastShown = visible[visible.length - 1]?.i ?? null;
  return (
    <div className="min-w-0">
      {splitFrom && (
        <p className="mb-1 flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-fg-muted" data-testid="stage-trend-split">
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" width="12" height="10" viewBox="0 0 12 10">
              <rect x="0.5" y="0.5" width="11" height="9" rx="1.5" className="fill-raised stroke-line-strong" />
              <path d="M2 9 L8 1 M6 9 L11 3" className="stroke-line-emphasis" strokeWidth="1" />
            </svg>
            Stages from {shortDay(splitFrom)}
          </span>
          <span className="text-fg-subtle">Before then, totals only: CoderHelm hadn&apos;t read each pull request&apos;s stage yet</span>
        </p>
      )}
      <div
        ref={wrapRef}
        className={`relative min-w-0 touch-pan-y select-none rounded outline-none ${focusRing}`}
        tabIndex={0}
        role="img"
        aria-label={`Open pull requests by stage per day, ${rangeWords(shown)}; ${days[lastShown ?? days.length - 1]?.total ?? 0} open on the last day shown. Arrow keys move between days, Enter lists the pull requests open that day, plus and minus zoom.`}
        data-from={isoDay(shown.from)}
        data-to={isoDay(shown.to)}
        onPointerMove={(e) => {
          brush.handlers.onPointerMove(e);
          if (!pinned) pick(e.clientX);
        }}
        onPointerDown={brush.handlers.onPointerDown}
        onPointerUp={brush.handlers.onPointerUp}
        onPointerLeave={() => !pinned && setHover(null)}
        onClick={(e) => {
          if (brush.wasDrag()) return;
          const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
          pick(e.clientX);
          if (touch) {
            setPinned(true);
            return;
          }
          const r = wrapRef.current?.getBoundingClientRect();
          if (!r) return;
          const t = at(e.clientX - r.left);
          const v = visible.reduce((b, c) => (Math.abs(c.t - t) < Math.abs(b.t - t) ? c : b), visible[0]);
          if (v) router.push(dayHref(v.d.day));
        }}
        onFocus={(e) => e.target === e.currentTarget && setHover(lastShown)}
        onBlur={(e) => {
          // Focus moving to the card's own link (a tap on it) is not leaving.
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setHover(null);
          setPinned(false);
        }}
        onKeyDown={(e) => {
          const idx = visible.findIndex((v) => v.i === hover);
          if (e.key === "ArrowLeft") setHover(visible[Math.max(0, (idx < 0 ? visible.length : idx) - 1)]?.i ?? null);
          else if (e.key === "ArrowRight") setHover(visible[Math.min(visible.length - 1, idx + 1)]?.i ?? null);
          else if (e.key === "Enter" && h) router.push(dayHref(h.day));
          else if (e.key === "Escape") setPinned(false);
          else if (!zoomKeys(e, shown, h ? hT : null, full, onZoom)) return;
          e.preventDefault();
        }}
        data-testid="stage-trend"
      >
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full">
          <defs>
            <pattern id="prehistory" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" className="stroke-line" strokeWidth="2" />
            </pattern>
          </defs>
          {shade && shade.x1 > shade.x0 && (
            <g data-testid="stage-trend-prehistory">
              <rect x={shade.x0} y={pad.t} width={shade.x1 - shade.x0} height={plotH} fill="url(#prehistory)" className="opacity-70" />
            </g>
          )}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/70" />
              <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
                {t}
              </text>
            </g>
          ))}
          {totalPath && <path d={totalPath} className="fill-line-emphasis/80" data-testid="stage-trend-total" />}
          {layers}
          {splitFrom && splitT > shown.from && splitT <= shown.to && <line x1={x(splitT)} x2={x(splitT)} y1={pad.t} y2={pad.t + plotH} className="stroke-fg-muted" strokeDasharray="3 3" data-testid="stage-trend-split-line" />}
          {dateTicks(shown, W - pad.l - pad.r).map((t) => (
            <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
              {shortDay(t)}
            </text>
          ))}
          {h && <line x1={x(hT)} x2={x(hT)} y1={pad.t} y2={pad.t + plotH} className="stroke-fg-secondary" />}
          {brush.drag && <rect x={Math.min(brush.drag.x0, brush.drag.x1)} y={pad.t} width={Math.abs(brush.drag.x1 - brush.drag.x0)} height={plotH} className="fill-accent-solid/15 stroke-accent-solid" data-testid="trend-brush" />}
        </svg>
        {h && !brush.drag && (
          <ChartTip x={x(hT)} y={y(hasSplit(hT) ? stacked(h) : h.total)} width={W} testId="stage-trend-tip" interactive={pinned}>
            <span className="block font-medium text-fg">
              {new Date(hT).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })} · {h.total} open
            </span>
            {hasSplit(hT) ? (
              STAGES.filter((s) => (h.stages[s.stage] ?? 0) > 0).map((s) => (
                <span key={s.stage} className={`flex justify-between gap-3 tabular-nums ${hidden.has(s.stage) ? "text-fg-subtle" : ""}`}>
                  <span>{s.short}</span>
                  <span>{h.stages[s.stage]}</span>
                </span>
              ))
            ) : (
              <span className="block">Total only: stages from {splitFrom ? shortDay(splitFrom) : "later"}.</span>
            )}
            {pinned ? (
              <a href={dayHref(h.day)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(dayHref(h.day)); }} className="mt-1 block font-medium text-accent-strong underline" data-testid="stage-trend-tip-link">
                Pull requests open that day
              </a>
            ) : (
              <span className="mt-0.5 block text-fg-subtle">Click for the pull requests open that day</span>
            )}
          </ChartTip>
        )}
      </div>
    </div>
  );
}

/** p-th percentile of sorted values. */
function pct(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

/** Each day's p50 and p85 over the merges of the trailing window (a week when zoomed to a month or less, else two). */
export function rolling(points: { t: number; secs: number }[], shown: Range): { t: number; p50: number; p85: number }[] {
  const win = (shown.to - shown.from <= 31 * DAY_MS ? 7 : 14) * DAY_MS;
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const out: { t: number; p50: number; p85: number }[] = [];
  for (let t = shown.from; t <= shown.to; t += DAY_MS) {
    const end = t + DAY_MS;
    const vals = sorted.filter((p) => p.t < end && p.t >= end - win).map((p) => p.secs).sort((a, b) => a - b);
    if (vals.length >= 5) out.push({ t: t + DAY_MS / 2, p50: pct(vals, 50), p85: pct(vals, 85) });
  }
  return out;
}

/**
 * One mark per merged pull request: when it merged against how long it took
 * from ready for review (log scale), by author type in shape and colour,
 * translucent so piles read darker. The x range fits the merges (or the
 * chosen range). A rolling p50 and p85 follow the merges over time; turned
 * off, the scope's flat lines show instead.
 */
export function CycleTrend({ merged, lines, range, hidden, rolling: showRolling, onZoom, scope }: { merged: Merge[]; lines: OverviewPercentiles | null; range: Range | null; hidden: Set<AuthorType>; rolling: boolean; onZoom: (r: Range | null) => void; scope: Scope }) {
  const router = useRouter();
  const [wrapRef, W] = useWidth<HTMLDivElement>(560);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const fullRaw = mergeExtent(merged)!;
  // A day either side, so the first and last merges aren't on the frame.
  const full = { from: fullRaw.from - DAY_MS, to: fullRaw.to + DAY_MS };
  const shown = range ?? full;
  const t0 = shown.from;
  const t1 = shown.to + DAY_MS;
  const all = useMemo(() => merged.map((m) => ({ m, t: Date.parse(m.merged_at), a: authorOf(m) })), [merged]);
  const inRange = all.filter((p) => p.t >= t0 && p.t < t1);
  const visible = inRange.filter((p) => !hidden.has(p.a));
  const flat = !showRolling && lines;
  const pad = { l: 36, r: flat || showRolling ? 62 : 10, t: 8, b: 22 };
  const H = 220;
  const plotH = H - pad.t - pad.b;
  const secs = (visible.length ? visible : inRange.length ? inRange : all).map((p) => p.m.cycle_secs);
  const refs = flat ? [lines.p50, lines.p85, lines.p95 ?? 0].filter((v) => v > 0) : [];
  const lo = Math.max(5 * 60, Math.min(...secs, ...refs) / 1.6);
  const hi = Math.max(...secs, ...refs, 2 * 3600) * 1.25;
  const y = (s: number) => pad.t + plotH - ((Math.log(Math.max(lo, s)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * plotH;
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const at = (px: number) => t0 + ((px - pad.l) / (W - pad.l - pad.r)) * (t1 - t0);
  // Wider marks when zoomed in; fewer pixels per day means more overlap, so more see-through.
  const perDay = (W - pad.l - pad.r) / ((t1 - t0) / DAY_MS);
  const r = perDay > 30 ? 4 : 3;
  const opacity = visible.length > 300 && perDay < 30 ? 0.35 : 0.55;
  const pts = visible.map((p) => ({ ...p, cx: x(p.t) + (jitter(p.m.key) - 0.5) * Math.min(6, perDay * 0.6), cy: y(p.m.cycle_secs) + (jitter(`${p.m.key}y`) - 0.5) * 3 }));
  // The window looks back before the left edge, so it uses every shown author type
  // outside the range too.
  const roll = showRolling ? rolling(all.filter((p) => !hidden.has(p.a)).map((p) => ({ t: p.t, secs: p.m.cycle_secs })), shown) : [];
  const yTicks = TICKS.filter((t) => t >= lo && t <= hi);
  const brush = useBrush(pad.l, W - pad.r, at, (rg) => onZoom(rg));
  const nearest = (clientX: number, clientY: number, reach = 14) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return -1;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = -1;
    let bd = reach * reach;
    pts.forEach((p, i) => {
      const dd = (p.cx - px) ** 2 + (p.cy - py) ** 2;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    return best;
  };
  const order = pts.map((_, i) => i).sort((a, b) => pts[a].cx - pts[b].cx);
  const hp = hover != null ? pts[hover] : null;
  const href = (m: Merge) => prHref(m.key, scope);
  const line = (k: "p50" | "p85") => (roll.length >= 2 ? `M${roll.map((p) => `${x(p.t).toFixed(1)},${y(p[k]).toFixed(1)}`).join("L")}` : null);
  const lastRoll = roll[roll.length - 1];
  return (
    <div
      ref={wrapRef}
      className={`relative min-w-0 touch-pan-y select-none rounded outline-none ${focusRing}`}
      tabIndex={0}
      role="img"
      aria-label={`Cycle time of ${visible.length} merged pull requests, ${rangeWords(shown)}${lastRoll ? `; lately p50 ${durLong(lastRoll.p50)}, p85 ${durLong(lastRoll.p85)}` : ""}. Arrow keys move between merges, Enter opens one, plus and minus zoom.`}
      data-from={isoDay(shown.from)}
      data-to={isoDay(shown.to)}
      onPointerMove={(e) => {
        brush.handlers.onPointerMove(e);
        if (!pinned) {
          const i = nearest(e.clientX, e.clientY);
          setHover(i >= 0 ? i : null);
        }
      }}
      onPointerDown={brush.handlers.onPointerDown}
      onPointerUp={brush.handlers.onPointerUp}
      onPointerLeave={() => !pinned && setHover(null)}
      onClick={(e) => {
        if (brush.wasDrag()) return;
        const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
        const i = nearest(e.clientX, e.clientY, touch ? 22 : 14);
        if (i < 0) {
          setPinned(false);
          setHover(null);
          return;
        }
        if (touch) {
          setHover(i);
          setPinned(true);
          return;
        }
        router.push(href(pts[i].m));
      }}
      onFocus={(e) => e.target === e.currentTarget && setHover(order[order.length - 1] ?? null)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setHover(null);
        setPinned(false);
      }}
      onKeyDown={(e) => {
        const k = hover == null ? order.length - 1 : order.indexOf(hover);
        if (e.key === "ArrowLeft") setHover(order[Math.max(0, k - 1)] ?? null);
        else if (e.key === "ArrowRight") setHover(order[Math.min(order.length - 1, k + 1)] ?? null);
        else if (e.key === "Enter" && hp) router.push(href(hp.m));
        else if (e.key === "Escape") setPinned(false);
        else if (!zoomKeys(e, shown, hp ? hp.t : null, full, onZoom)) return;
        e.preventDefault();
      }}
      data-testid="cycle-trend"
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full">
        <defs>
          <clipPath id="cycle-plot">
            <rect x={pad.l} y={0} width={W - pad.l - pad.r} height={H} />
          </clipPath>
        </defs>
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/70" />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
              {dur(t)}
            </text>
          </g>
        ))}
        {dateTicks(shown, W - pad.l - pad.r).map((t) => (
          <text key={t} x={x(t + DAY_MS / 2)} y={H - 6} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
            {shortDay(t)}
          </text>
        ))}
        <g clipPath="url(#cycle-plot)">
          {pts.map((p, i) => (
            <g key={p.m.key} data-testid="cycle-point" data-author={p.a} data-key={p.m.key}>
              <AuthorMark type={p.a} cx={p.cx} cy={p.cy} r={r} opacity={hover === i ? 1 : opacity} className={hover === i ? "stroke-fg" : ""} />
            </g>
          ))}
          {(["p50", "p85"] as const).map((k) => {
            const d = line(k);
            return d ? <path key={k} d={d} className={`fill-none ${k === "p85" ? "stroke-fg" : "stroke-fg-secondary"}`} strokeWidth={k === "p85" ? 1.75 : 1.25} strokeDasharray={k === "p50" ? "4 3" : undefined} data-testid={`cycle-rolling-${k}`} /> : null;
          })}
        </g>
        {lastRoll &&
          (["p50", "p85"] as const).map((k) => {
            const other = k === "p50" ? lastRoll.p85 : lastRoll.p50;
            const gap = Math.abs(y(lastRoll[k]) - y(other));
            const nudge = gap < 12 ? (k === "p50" ? (12 - gap) / 2 : -(12 - gap) / 2) : 0;
            return (
              <text key={k} x={W - pad.r + 4} y={y(lastRoll[k]) + 3.5 + nudge} className={k === "p85" ? "fill-fg" : "fill-fg-subtle"} fontSize={CHART.fontSize}>
                {`${k} ${dur(lastRoll[k])}`}
              </text>
            );
          })}
        {flat &&
          (["p50", "p85", "p95"] as const).map((k) => {
            const v = lines[k];
            if (v == null) return null;
            return (
              <g key={k} data-testid={`cycle-line-${k}`}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={k === "p85" ? "stroke-fg-secondary" : "stroke-line-emphasis"} strokeDasharray={k === "p50" ? "2 3" : k === "p85" ? "5 3" : "9 3"} />
                <text x={W - pad.r + 4} y={y(v) + 3.5} className={k === "p85" ? "fill-fg" : "fill-fg-subtle"} fontSize={CHART.fontSize}>
                  {`${k} ${dur(v)}`}
                </text>
              </g>
            );
          })}
        {brush.drag && <rect x={Math.min(brush.drag.x0, brush.drag.x1)} y={pad.t} width={Math.abs(brush.drag.x1 - brush.drag.x0)} height={plotH} className="fill-accent-solid/15 stroke-accent-solid" data-testid="trend-brush" />}
      </svg>
      {hp && !brush.drag && (
        <ChartTip x={hp.cx} y={hp.cy} width={W} testId="cycle-trend-tip" interactive={pinned}>
          <span className="block truncate font-medium text-fg">{hp.m.title}</span>
          <span className="block truncate">
            {hp.m.repo ?? hp.m.key.split("#")[0]} #{hp.m.number}
          </span>
          <span className="block truncate">
            {AUTHOR[hp.a].tip}
          </span>
          <span className="block tabular-nums">
            {durLong(hp.m.cycle_secs)} · merged {shortDay(hp.t)}
          </span>
          {pinned ? (
            <a href={href(hp.m)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(href(hp.m)); }} className="mt-1 block font-medium text-accent-strong underline" data-testid="cycle-trend-tip-link">
              Open the pull request
            </a>
          ) : (
            <span className="mt-0.5 block text-fg-subtle">Click to open it</span>
          )}
        </ChartTip>
      )}
    </div>
  );
}

/** Both charts, their range bar and their keys, sharing one date range. */
export function TrendCharts({ flow, splitFrom, merged, lines, flowWeeks, cycleDays, scope, header }: { flow: FlowDay[] | null; splitFrom: string | null; merged: Merge[]; lines: OverviewPercentiles | null; flowWeeks: number; cycleDays: number; scope: Scope; header: (args: { id: string; testId: string; title: string; aside: string; children: ReactNode }) => ReactNode }) {
  const [range, setRange] = useState<Range | null>(null);
  const [preset, setPreset] = useState<number | null>(null);
  const [hiddenStages, setHiddenStages] = useState<Set<PrStage>>(new Set());
  const [hiddenAuthors, setHiddenAuthors] = useState<Set<AuthorType>>(new Set());
  const [showRolling, setShowRolling] = useState(true);
  const extents = [flow ? flowExtent(flow) : null, mergeExtent(merged)].filter((r): r is Range => !!r);
  const end = Math.max(...extents.map((r) => r.to));
  const start = Math.min(...extents.map((r) => r.from));
  const zoom = (r: Range | null) => {
    setPreset(null);
    setRange(r && { from: Math.max(start - DAY_MS, r.from), to: Math.min(end + DAY_MS, r.to) });
  };
  const pickPreset = (days: number | null) => {
    setPreset(days);
    setRange(days == null ? null : { from: Math.max(start, end - (days - 1) * DAY_MS), to: end });
  };
  const toggle = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  const dayHref = (day: string) => {
    const q = new URLSearchParams();
    if (scope.repo) q.set("repo", scope.repo);
    else if (scope.org) q.set("org", scope.org);
    q.set("open_on", day);
    return `/prs?${q.toString()}`;
  };
  const authors = (["person", "coderhelm", "bot"] as const).filter((a) => merged.some((m) => authorOf(m) === a));
  const shown = range ?? { from: start, to: end };
  return (
    <div className="mt-4 min-w-0" data-testid="overview-trends">
      <RangeBar range={range} shown={shown} preset={preset} onPreset={pickPreset} onReset={() => zoom(null)} />
      <div className={`mt-2 grid min-w-0 gap-4 ${flow && merged.length ? "lg:grid-cols-2" : ""}`}>
        {flow &&
          header({
            id: "flow",
            testId: "trend-flow",
            title: `Open PRs by stage${range ? "" : `, ${flowWeeks} weeks`}`,
            aside: "Count at the end of each day",
            children: (
              <>
                <StageTrend days={flow} splitFrom={splitFrom} range={range} hidden={hiddenStages} onZoom={zoom} dayHref={dayHref} />
                <div className="mt-2">
                  <StageToggles hidden={hiddenStages} onToggle={(s) => setHiddenStages((h) => toggle(h, s))} />
                </div>
              </>
            ),
          })}
        {merged.length > 0 &&
          header({
            id: "cycle",
            testId: "trend-cycle",
            title: `Cycle time of merged PRs${range ? "" : `, ${cycleDays} days`}`,
            aside: `${merged.length} merged`,
            children: (
              <>
                <CycleTrend merged={merged} lines={lines} range={range} hidden={hiddenAuthors} rolling={showRolling} onZoom={zoom} scope={scope} />
                <div className="mt-2">
                  <CycleToggles present={[...authors]} hidden={hiddenAuthors} onToggle={(a) => setHiddenAuthors((h) => toggle(h, a))} rolling={showRolling} onRolling={() => setShowRolling((v) => !v)} />
                </div>
              </>
            ),
          })}
      </div>
    </div>
  );
}
