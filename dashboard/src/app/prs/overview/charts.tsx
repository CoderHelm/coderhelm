"use client";

// The overview's charts, drawn as plain SVG on the dashboard's tokens: a
// word-sized sparkline, the stage mix bar, the aging chart (one mark per open
// pull request against the org's own percentile lines), the review queue's
// requests against reviews done, and one repo's flow by stage and merged cycle
// times. Recharts is in the app already, but none of these need it: each is a
// handful of marks whose shape and words matter more than an axis library.
// Every mark carries its meaning in words or shape; colour only repeats it.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { OverviewDot, OverviewPercentiles, PrStage, PrsOverview } from "@/lib/api";
import { focusRing, smallSecondaryButton } from "@/components/ui";
import { CHART } from "@/lib/tokens";
import { dur, durLong, STAGE_FILL, STAGES, stageLook, type Scope, prHref } from "./model";

/** A word-sized line of up to 8 weekly values; nothing when there are fewer than 2. */
export function Sparkline({ values, label, className = "" }: { values: number[] | null | undefined; label: string; className?: string }) {
  if (!values || values.length < 2) return null;
  const w = 56;
  const h = 16;
  const max = Math.max(1, ...values);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 1 - (v / max) * (h - 2)).toFixed(1)}`).join(" ");
  const last = values[values.length - 1];
  return (
    <svg
      role="img"
      aria-label={`${label}: ${values.join(", ")}, oldest first`}
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      className={`shrink-0 overflow-visible ${className}`}
    >
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.25" className="text-fg-muted" vectorEffect="non-scaling-stroke" />
      <circle cx={w} cy={h - 1 - (last / max) * (h - 2)} r="1.75" className="fill-fg" />
    </svg>
  );
}

/** A stacked bar of a repo's open pull requests by stage, each segment named. */
export function MixBar({ stages, open }: { stages: Partial<Record<PrStage, number>>; open: number }) {
  if (open <= 0) return <span className="text-xs text-fg-muted">none open</span>;
  const parts = STAGES.map((s) => ({ s, n: stages[s.stage] ?? 0 })).filter((p) => p.n > 0);
  const words = parts.map((p) => `${p.n} ${p.s.short.toLowerCase()}`).join(", ");
  return (
    <span role="img" aria-label={`Stages: ${words}`} title={words} className="flex h-2.5 w-16 min-w-0 overflow-hidden rounded-sm bg-control 2xl:w-24">
      {parts.map((p) => (
        <span key={p.s.stage} className={`${STAGE_FILL[p.s.stage]} h-full border-r border-canvas last:border-r-0`} style={{ width: `${(p.n / open) * 100}%` }} />
      ))}
    </span>
  );
}

/** The legend for the mix bar's fills, with each stage's words. */
export function MixLegend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted" aria-label="Stage colours">
      {STAGES.map((s) => (
        <li key={s.stage} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${STAGE_FILL[s.stage]}`} />
          {s.short}
        </li>
      ))}
    </ul>
  );
}

/** How close, in px, the pointer must be to a mark for a click or hover to count. */
const HIT = 11;
const HOUR = 3600;
const DAY = 86_400;

/** Log-scaled age axis ticks, in hours and days. */
export const TICKS = [HOUR, 6 * HOUR, DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 90 * DAY];

export function hexPath(cx: number, cy: number, r: number): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  });
  return `M${pts.join("L")}Z`;
}

/** A stable spread inside a column for a key, so dots don't move on every read. */
export function jitter(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Which percentile a dot's age is past: its fill steps up one lightness per line. */
const BAND_CLASS: Record<string, string> = {
  none: "fill-fg-muted stroke-fg",
  p50: "fill-fg-secondary stroke-fg",
  p85: "fill-warn-solid stroke-warn-strong",
  p95: "fill-severe-solid stroke-severe-strong",
};

export interface Brushed {
  dots: OverviewDot[];
  sentence: string;
}

/**
 * What a selection of dots has more of than the page as a whole (repo,
 * stage, author type, size is not on the dot): the BubbleUp sentence.
 */
export function bubbleUp(selected: OverviewDot[], all: OverviewDot[]): string {
  if (selected.length === 0) return "";
  const n = selected.length;
  const top = <K extends string>(f: (d: OverviewDot) => K) => {
    const counts = new Map<K, number>();
    for (const d of selected) counts.set(f(d), (counts.get(f(d)) ?? 0) + 1);
    const allCounts = new Map<K, number>();
    for (const d of all) allCounts.set(f(d), (allCounts.get(f(d)) ?? 0) + 1);
    let best: { k: K; c: number; lift: number } | null = null;
    for (const [k, c] of counts) {
      const lift = c / n - (allCounts.get(k) ?? 0) / Math.max(1, all.length);
      if (!best || lift > best.lift || (lift === best.lift && c > best.c)) best = { k, c, lift };
    }
    return best;
  };
  const repo = top((d) => d.repo);
  const stage = top((d) => d.stage);
  const author = top((d) => (d.coderhelm ? "CoderHelm's" : d.author_type === "bot" ? "bots'" : "people's"));
  const bits: string[] = [];
  if (repo && repo.c > 1 && repo.lift > 0.05) bits.push(`${repo.c} of these ${n} are in ${repo.k}`);
  if (stage && stage.c > 1 && stage.lift > 0.05) bits.push(`${stage.c} are ${stageLook(stage.k).label.toLowerCase()}`);
  if (author && author.c > 1 && author.lift > 0.05) bits.push(`${author.c} are ${author.k}`);
  if (bits.length === 0) return `These ${n} look like the rest: no repo, stage or author type stands out.`;
  const s = bits.join(", ");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

/** Under this many open pull requests the ages read better as a list than a plot. */
export const AGING_LIST_UNDER = 10;

/** The marks a pull request draws with, as words the legend can match. */
function marksOf(d: OverviewDot): string[] {
  const m = [d.coderhelm ? "coderhelm" : d.author_type === "bot" ? "bot" : "person"];
  if (d.band === "p85" || d.band === "p95") m.push(d.band);
  if (d.idle) m.push("idle");
  if (d.main_blocked) m.push("blocked");
  return m;
}

function dotLabel(d: OverviewDot): string {
  const look = stageLook(d.stage);
  return `${d.repo}#${d.number} ${d.title}. ${d.state_label || look.label}, open ${durLong(d.age_secs)}${d.band ? `, past the ${d.band}` : ""}${d.idle ? ", idle" : ""}${d.main_blocked ? ", blocked by a red main" : ""}. ${d.coderhelm ? "CoderHelm's" : d.author_type === "bot" ? "A bot's" : "A person's"} pull request.`;
}

/** One mark's shape, drawn at a point (also the legend's swatches). */
function Mark({ d, cx, cy, cls }: { d: Pick<OverviewDot, "coderhelm" | "author_type" | "main_blocked">; cx: number; cy: number; cls: string }) {
  return (
    <>
      {d.main_blocked && <circle cx={cx} cy={cy} r="7.5" className="fill-none stroke-bad-solid" strokeWidth="1.25" />}
      {d.coderhelm ? (
        <path d={hexPath(cx, cy, 4.5)} className={cls} strokeWidth="1" />
      ) : d.author_type === "bot" ? (
        <rect x={cx - 3.25} y={cy - 3.25} width="6.5" height="6.5" className={cls} strokeWidth="1" />
      ) : (
        <circle cx={cx} cy={cy} r="3.75" className={cls} strokeWidth="1" />
      )}
    </>
  );
}

const LEGEND: { mark: string; label: string; swatch: ReactNode }[] = [
  { mark: "person", label: "A person's", swatch: <circle cx="6" cy="6" r="3.75" className="fill-fg-muted stroke-fg" /> },
  { mark: "coderhelm", label: "CoderHelm's", swatch: <path d={hexPath(6, 6, 4.5)} className="fill-fg-muted stroke-fg" /> },
  { mark: "bot", label: "Other bots'", swatch: <rect x="2.75" y="2.75" width="6.5" height="6.5" className="fill-fg-muted stroke-fg" /> },
  { mark: "p85", label: "Past p85", swatch: <circle cx="6" cy="6" r="3.75" className="fill-warn-solid stroke-warn-strong" /> },
  { mark: "p95", label: "Past p95", swatch: <circle cx="6" cy="6" r="3.75" className="fill-severe-solid stroke-severe-strong" /> },
  { mark: "idle", label: "Idle", swatch: <circle cx="6" cy="6" r="3.75" className="fill-canvas stroke-fg-secondary" /> },
  { mark: "blocked", label: "Blocked by red main", swatch: <><circle cx="6" cy="6" r="5.25" className="fill-none stroke-bad-solid" strokeWidth="1.25" /><circle cx="6" cy="6" r="2.5" className="fill-fg-muted" /></> },
  { mark: "external", label: "External benchmark", swatch: <line x1="0" x2="12" y1="6" y2="6" className="stroke-info-solid/70" strokeDasharray="3 2" /> },
];

/** The key: only the marks that are drawn, wrapping under the title. */
function Legend({ present }: { present: Set<string> }) {
  const items = LEGEND.filter((l) => present.has(l.mark));
  if (items.length < 2) return null;
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted" aria-label="Key" data-testid="aging-legend">
      {items.map((l) => (
        <li key={l.mark} className="inline-flex items-center gap-1.5 whitespace-nowrap" data-mark={l.mark}>
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="shrink-0">
            {l.swatch}
          </svg>
          {l.label}
        </li>
      ))}
    </ul>
  );
}

/** The width an element is drawn at, followed as it changes. */
export function useWidth<T extends Element>(fallback: number): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.max(240, Math.round(el.getBoundingClientRect().width)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * Vacanti's aging chart: the six stages as columns, each open pull request a
 * mark at its age since ready for review (log scale), a hexagon for
 * CoderHelm's and a circle for people's, with the scope's p50, p85 and p95
 * cycle-time lines. Drawn at the width it is given, so its words stay the
 * size of the page's, and only as tall as the ages it shows need. An external
 * benchmark is a thin dashed line, and only while the scope has no lines of
 * its own. Hover or focus a mark to read it; drag across the chart (or use
 * the button) to select a cluster and read what it has more of.
 */
export function AgingChart({
  overview,
  scope,
  onBrush,
}: {
  overview: PrsOverview;
  scope: Scope;
  onBrush: (b: Brushed | null) => void;
}) {
  const dots = overview.aging.dots;
  const lines = overview.thresholds.cycle;
  const bands = !lines && overview.thresholds.external ? overview.thresholds.bands : [];
  const [wrapRef, W] = useWidth<HTMLDivElement>(640);
  const narrow = W < 520;
  const pad = { l: 40, r: lines || bands.length ? 68 : 12, t: 10, b: 24 };

  const ages = dots.map((d) => d.age_secs);
  const refs = [...(lines ? [lines.p50, lines.p85, lines.p95 ?? 0] : []), ...bands.map((b) => b.secs)].filter((v) => v > 0);
  const lo = Math.max(10 * 60, Math.min(...ages, ...refs) / 1.6);
  const hi = Math.max(...ages, ...refs, 2 * HOUR) * 1.3;
  const span10 = Math.log(hi) - Math.log(lo);
  // Height: about 26px per tick the ages cross, between 150 and 260.
  const ticks = TICKS.filter((t) => t >= lo && t <= hi);
  const plotH = Math.min(260, Math.max(150, 26 * (ticks.length + 2)));
  const H = plotH + pad.t + pad.b;
  const inner = { top: pad.t + 6, bottom: pad.t + plotH - 6 };
  const y = (secs: number) => inner.bottom - ((Math.log(Math.max(lo, secs)) - Math.log(lo)) / span10) * (inner.bottom - inner.top);
  const colW = (W - pad.l - pad.r) / STAGES.length;
  const x = (stage: string, key: string) => {
    const i = Math.max(0, STAGES.findIndex((s) => s.stage === stage));
    return pad.l + colW * i + colW * (0.2 + 0.6 * jitter(key));
  };
  const placed = dots.map((d) => ({ d, cx: x(d.stage, d.key), cy: y(d.age_secs) }));

  const svgRef = useRef<SVGSVGElement>(null);
  const router = useRouter();
  const [hot, setHot] = useState(false);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [tip, setTip] = useState<{ d: OverviewDot; cx: number; cy: number } | null>(null);

  // The mark under the pointer, by distance: stacked hit circles would hand a click to whichever mark was drawn last.
  const nearest = (px: number, py: number) => {
    let best: (typeof placed)[number] | null = null;
    let bd = HIT * HIT;
    for (const p of placed) {
      const d2 = (p.cx - px) ** 2 + (p.cy - py) ** 2;
      if (d2 <= bd) {
        bd = d2;
        best = p;
      }
    }
    return best;
  };

  const toLocal = (e: ReactPointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H };
  };
  const select = (keys: Set<string> | null) => {
    setPicked(keys);
    if (!keys || keys.size === 0) {
      onBrush(null);
      return;
    }
    const sel = dots.filter((d) => keys.has(d.key));
    onBrush({ dots: sel, sentence: bubbleUp(sel, dots) });
  };

  const present = new Set(dots.flatMap(marksOf));
  if (bands.length) present.add("external");
  const past = dots.filter((d) => d.band === "p85" || d.band === "p95");
  const lineDefs = lines
    ? ([
        ["p50", lines.p50],
        ["p85", lines.p85],
        ["p95", lines.p95 ?? null],
      ] as const)
    : [];

  return (
    <div className="min-w-0">
      <div className="mb-2 flex min-w-0 items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <Legend present={present} />
        </div>
        {past.length > 0 && (
          <button
            type="button"
            className={`${smallSecondaryButton} shrink-0`}
            aria-pressed={!!picked}
            onClick={() => {
              if (picked) select(null);
              else select(new Set(past.map((d) => d.key)));
            }}
            data-testid="aging-select-past"
          >
            {picked ? "Clear selection" : `Select ${past.length} past p85`}
          </button>
        )}
      </div>
      <div ref={wrapRef} className="relative min-w-0" onPointerLeave={() => { setTip(null); setHot(false); }}>
        <svg
          ref={svgRef}
          role="group"
          aria-label={`Age of ${overview.aging.shown} open pull requests by stage${lines ? `, with the p50 ${dur(lines.p50)}, p85 ${dur(lines.p85)} and p95 ${dur(lines.p95)} lines` : ""}`}
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block max-w-full touch-none select-none"
          data-testid="aging-chart"
          onPointerDown={(e) => {
            // The main button only: a right click opens the browser's menu, a middle click scrolls.
            if (e.button !== 0) return;
            const { px, py } = toLocal(e);
            setDrag({ x0: px, y0: py, x1: px, y1: py });
            (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          }}
          style={{ cursor: hot ? "pointer" : drag ? "crosshair" : undefined }}
          onPointerMove={(e) => {
            const { px, py } = toLocal(e);
            if (!drag) {
              const n = nearest(px, py);
              setHot(!!n);
              setTip(n ? { d: n.d, cx: n.cx, cy: n.cy } : null);
              return;
            }
            setDrag({ ...drag, x1: px, y1: py });
          }}
          onPointerUp={() => {
            if (!drag) return;
            const [xa, xb] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
            const [ya, yb] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)];
            setDrag(null);
            if (xb - xa < 4 && yb - ya < 4) {
              // A click, not a drag: on a mark it opens that pull request.
              const n = nearest(drag.x0, drag.y0);
              if (n) router.push(prHref(n.d.key, scope));
              else select(null);
              return;
            }
            select(new Set(placed.filter((p) => p.cx >= xa && p.cx <= xb && p.cy >= ya && p.cy <= yb).map((p) => p.d.key)));
          }}
        >
          {/* Columns */}
          {STAGES.map((s, i) => (
            <g key={s.stage}>
              {i > 0 && <line x1={pad.l + colW * i} x2={pad.l + colW * i} y1={pad.t} y2={pad.t + plotH} className="stroke-line/80" strokeWidth="1" />}
              <text x={pad.l + colW * i + colW / 2} y={H - 7} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
                {narrow ? s.short.split(" ")[0] : s.short}
              </text>
            </g>
          ))}
          {/* Age ticks */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/60" strokeWidth="1" />
              <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
                {dur(t)}
              </text>
            </g>
          ))}
          {/* External context: a thin dashed line, only without lines of the scope's own */}
          {bands.map((b) => (
            <g key={b.key} data-testid="aging-band" data-marks="external">
              <line x1={pad.l} x2={W - pad.r} y1={y(b.secs)} y2={y(b.secs)} className="stroke-info-solid/60" strokeWidth="1" strokeDasharray="3 3" />
              <text x={W - pad.r + 4} y={y(b.secs) + 3.5} className="fill-info/80" fontSize={CHART.fontSize}>
                {`ext ${dur(b.secs)}`}
              </text>
              <title>{`${b.label}, ${durLong(b.secs)} (external: ${b.source})`}</title>
            </g>
          ))}
          {/* The scope's own percentile lines */}
          {lineDefs.map(([name, v]) =>
            v == null ? null : (
              <g key={name} data-testid={`aging-line-${name}`}>
                <line
                  x1={pad.l}
                  x2={W - pad.r}
                  y1={y(v)}
                  y2={y(v)}
                  className={name === "p85" ? "stroke-fg-secondary" : "stroke-line-emphasis"}
                  strokeWidth="1"
                  strokeDasharray={name === "p50" ? "2 3" : name === "p85" ? "5 3" : "9 3"}
                />
                <text x={W - pad.r + 4} y={y(v) + 3.5} className={name === "p85" ? "fill-fg" : "fill-fg-subtle"} fontSize={CHART.fontSize}>
                  {`${name} ${dur(v)}`}
                </text>
              </g>
            ),
          )}
          {/* One mark per open pull request */}
          {placed.map(({ d, cx, cy }) => {
            // Idle past the stage p85: hollow, keeping its band's outline.
            const cls = `${BAND_CLASS[d.band ?? "none"]} ${d.idle ? "!fill-canvas" : ""} ${picked && !picked.has(d.key) ? "opacity-25" : ""}`;
            const show = () => setTip({ d, cx, cy });
            return (
              <Link
                key={d.key}
                href={prHref(d.key, scope)}
                aria-label={dotLabel(d)}
                className={`aging-dot outline-none ${focusRing}`}
                style={{ pointerEvents: "none" }}
                data-testid="aging-dot"
                data-marks={marksOf(d).join(" ")}
                data-shape={d.coderhelm ? "hexagon" : d.author_type === "bot" ? "square" : "circle"}
                data-band={d.band ?? ""}
                data-idle={d.idle ? "true" : undefined}
                data-main-blocked={d.main_blocked ? "true" : undefined}
                onFocus={show}
                onBlur={() => setTip(null)}
              >
                <Mark d={d} cx={cx} cy={cy} cls={cls} />
              </Link>
            );
          })}
          {drag && (
            <rect
              x={Math.min(drag.x0, drag.x1)}
              y={Math.min(drag.y0, drag.y1)}
              width={Math.abs(drag.x1 - drag.x0)}
              height={Math.abs(drag.y1 - drag.y0)}
              className="fill-fg/5 stroke-fg-secondary"
              strokeDasharray="3 2"
            />
          )}
        </svg>
        {tip && <Tip d={tip.d} cx={tip.cx} cy={tip.cy} width={W} />}
      </div>
    </div>
  );
}

/** A mark's card, inside the plot: above the mark, or below it near the top. */
function Tip({ d, cx, cy, width }: { d: OverviewDot; cx: number; cy: number; width: number }) {
  const below = cy < 84;
  const left = Math.min(Math.max(cx, 120), width - 120);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 rounded-md border border-line-strong bg-canvas/95 px-2.5 py-1.5 text-xs leading-snug text-fg-secondary shadow-lg"
      style={{ left, top: below ? cy + 12 : cy - 12, transform: `translate(-50%, ${below ? "0" : "-100%"})` }}
      data-testid="aging-tip"
    >
      <span className="block truncate font-medium text-fg">{d.title}</span>
      <span className="block truncate">
        {d.repo.split("/")[1] ?? d.repo}#{d.number} · {d.state_label || stageLook(d.stage).label}
      </span>
      <span className="block tabular-nums">
        open {durLong(d.age_secs)}
        {d.band ? ` · past ${d.band}` : ""}
        {d.idle ? " · idle" : ""}
        {d.main_blocked ? " · red main" : ""}
      </span>
      <span className="mt-0.5 block text-fg-muted" data-testid="aging-tip-go">
        Click or press Enter to open it here, with a link to GitHub
      </span>
    </div>
  );
}

/**
 * A few open pull requests as rows, oldest first: each one's age on a shared
 * scale, with the p85 tick when the scope has one. Used instead of the chart
 * when there are too few to plot.
 */
export function AgingList({ overview, scope }: { overview: PrsOverview; scope: Scope }) {
  const dots = [...overview.aging.dots].sort((a, b) => b.age_secs - a.age_secs);
  const lines = overview.thresholds.cycle;
  const ages = dots.map((d) => d.age_secs);
  const lo = Math.max(10 * 60, Math.min(...ages) / 2);
  const hi = Math.max(...ages, lines?.p95 ?? 0, DAY) * 1.25;
  const at = (s: number) => `${(((Math.log(Math.max(lo, s)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * 100).toFixed(1)}%`;
  return (
    <ul className="divide-y divide-line/80" data-testid="aging-list">
      {dots.map((d) => {
        const look = stageLook(d.stage);
        const old = d.band === "p85" || d.band === "p95";
        return (
          <li key={d.key}>
            <Link
              href={prHref(d.key, scope)}
              aria-label={dotLabel(d)}
              className={`grid min-w-0 grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded py-2 hover:bg-raised/60 sm:grid-cols-[0.75rem_minmax(0,1fr)_7rem_3.5rem] ${focusRing}`}
              data-testid="aging-row"
              data-marks={marksOf(d).join(" ")}
            >
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
                <Mark d={{ ...d, main_blocked: false }} cx={6} cy={6} cls={`${BAND_CLASS[d.band ?? "none"]} ${d.idle ? "!fill-canvas" : ""}`} />
              </svg>
              <span className="min-w-0">
                <span className="block truncate text-sm text-fg">{d.title}</span>
                <span className="block truncate text-xs text-fg-muted">
                  {d.repo.split("/")[1] ?? d.repo}#{d.number} · {d.state_label || look.label}
                  {d.coderhelm ? " · CoderHelm's" : ""}
                  {old ? <span className="text-warn"> · past {d.band}</span> : null}
                </span>
              </span>
              <span aria-hidden="true" className="relative hidden h-1 rounded-full bg-control sm:block">
                {lines && <span className="absolute -top-1 h-3 w-px bg-neutral-solid" style={{ left: at(lines.p85) }} title={`p85 ${dur(lines.p85)}`} />}
                <span className={`absolute -top-0.5 h-2 w-2 -translate-x-1/2 rounded-full ${old ? "bg-warn-solid" : "bg-fg-secondary"}`} style={{ left: at(d.age_secs) }} />
              </span>
              <span className="text-right text-sm tabular-nums text-fg-secondary">{dur(d.age_secs)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Review requests asked against reviews done, per week: a titled line chart
 * with a count axis (labelled), a date axis, the gap shaded between the
 * lines, hover or focus values and a legend that says what each line is.
 */
export function QueueFlow({ weeks }: { weeks: { week: string; requests: number; done: number }[] }) {
  const [wrapRef, W] = useWidth<HTMLDivElement>(320);
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 30, r: 10, t: 8, b: 22 };
  const H = 140;
  const plotH = H - pad.t - pad.b;
  const max = Math.max(1, ...weeks.flatMap((w) => [w.requests, w.done]));
  const ticks = countTicks(max);
  const top = ticks[ticks.length - 1] || max;
  const xw = (W - pad.l - pad.r) / Math.max(1, weeks.length - 1);
  const x = (i: number) => pad.l + i * xw;
  const y = (v: number) => pad.t + plotH - (v / top) * plotH;
  const pts = (k: "requests" | "done") => weeks.map((w, i) => `${x(i).toFixed(1)},${y(w[k]).toFixed(1)}`);
  const area = `M${pts("requests").join("L")}L${pts("done").reverse().join("L")}Z`;
  const labels = spaced(weeks.map((w, i) => ({ w, i, at: x(i) })), pad.l, W - pad.r);
  const pick = (clientX: number) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setHover(Math.min(weeks.length - 1, Math.max(0, Math.round((clientX - r.left - pad.l) / xw))));
  };
  const h = hover != null ? weeks[hover] : null;
  return (
    <figure className="min-w-0" data-testid="queue-flow-figure">
      <figcaption className="mb-1 text-xs font-medium text-fg-secondary">Review requests asked and reviews done, per week</figcaption>
      <div
        ref={wrapRef}
        className={`relative min-w-0 rounded outline-none ${focusRing}`}
        tabIndex={0}
        role="img"
        aria-label={`Review requests and reviews done per week: ${weeks.map((w) => `week of ${shortDay(w.week)} ${w.requests} asked, ${w.done} done`).join("; ")}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(weeks.length - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? weeks.length - 1) - 1));
          if (e.key === "ArrowRight") setHover((v) => Math.min(weeks.length - 1, (v ?? 0) + 1));
        }}
        data-testid="queue-flow"
      >
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/70" />
              <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
                {t}
              </text>
            </g>
          ))}
          <path d={area} className="fill-warn-solid/15" />
          <polyline points={pts("requests").join(" ")} fill="none" className="stroke-warn" strokeWidth="2" />
          <polyline points={pts("done").join(" ")} fill="none" className="stroke-info" strokeWidth="2" strokeDasharray="5 3" />
          {labels.map(({ w, i }) => (
            <text key={w.week} x={x(i)} y={H - 6} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
              {shortDay(w.week)}
            </text>
          ))}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + plotH} className="stroke-fg-secondary" />
              <circle cx={x(hover)} cy={y(weeks[hover].requests)} r="3.5" className="fill-warn-solid" />
              <circle cx={x(hover)} cy={y(weeks[hover].done)} r="3.5" className="fill-info-solid" />
            </g>
          )}
        </svg>
        {h && hover != null && (
          <ChartTip x={x(hover)} y={Math.min(y(h.requests), y(h.done))} width={W} testId="queue-flow-tip">
            <span className="block font-medium text-fg">Week of {shortDay(h.week)}</span>
            <span className="flex justify-between gap-3 tabular-nums">
              <span>Review requests asked</span>
              <span>{h.requests}</span>
            </span>
            <span className="flex justify-between gap-3 tabular-nums">
              <span>Reviews done</span>
              <span>{h.done}</span>
            </span>
          </ChartTip>
        )}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="18" height="4" viewBox="0 0 18 4">
            <line x1="0" x2="18" y1="2" y2="2" className="stroke-warn" strokeWidth="2" />
          </svg>
          Review requests asked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="18" height="4" viewBox="0 0 18 4">
            <line x1="0" x2="18" y1="2" y2="2" className="stroke-info" strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          Reviews done
        </span>
        <span>Count per week</span>
      </p>
    </figure>
  );
}

export const STAGE_SVG_FILL: Record<string, string> = {
  draft: "fill-line-emphasis",
  first_review: "fill-warn-solid",
  in_review: "fill-severe-solid",
  blocked: "fill-bad-solid",
  coderhelm_working: "fill-info-solid",
  approved: "fill-good-solid",
};

/** "Nov 10", in UTC like the days it labels. */
export function shortDay(d: string | number): string {
  const t = typeof d === "number" ? d : Date.parse(`${d}T00:00:00Z`);
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Axis labels inside [lo, hi], at least 52px apart, so narrow charts drop some instead of overlapping. */
function spaced<T extends { at: number }>(ticks: T[], lo: number, hi: number): T[] {
  const out: T[] = [];
  for (const t of [...ticks].sort((a, b) => a.at - b.at)) {
    if (t.at < lo || t.at > hi) continue;
    if (out.length && t.at - out[out.length - 1].at < 52) continue;
    out.push(t);
  }
  return out;
}

/** Round count ticks for an axis from 0 to `max`, about four of them. */
export function countTicks(max: number): number[] {
  const raw = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v));
  return out;
}

/** A small card over a chart, placed beside the hovered day or point and kept inside it. */
export function ChartTip({ x, y, width, children, testId, interactive = false }: { x: number; y: number; width: number; children: ReactNode; testId: string; interactive?: boolean }) {
  const left = Math.min(Math.max(x, 110), width - 110);
  const below = y < 80;
  return (
    <div
      role="tooltip"
      // A tap on the card's link must not blur the chart that shows it (that would unpin and remove the link before the click).
      onMouseDown={interactive ? (e) => e.preventDefault() : undefined}
      className={`${interactive ? "pointer-events-auto" : "pointer-events-none"} absolute z-10 w-52 -translate-x-1/2 rounded-md border border-line-strong bg-canvas/95 px-2.5 py-1.5 text-xs leading-snug text-fg-secondary shadow-lg`}
      style={{ left, top: below ? y + 14 : y - 14, transform: `translate(-50%, ${below ? "0" : "-100%"})` }}
      data-testid={testId}
    >
      {children}
    </div>
  );
}

type FlowDay = { day: string; stages: Partial<Record<PrStage, number>>; total: number; unknown: number };

/**
 * Open pull requests per stage at the end of each day, stacked, from
 * history. Days before `splitFrom` (when the stage change log begins) are
 * drawn as the total only, in grey, and labeled. Hover or focus a day to
 * read it.
 */
export function StageTrend({ days, splitFrom }: { days: FlowDay[]; splitFrom: string | null }) {
  const [wrapRef, W] = useWidth<HTMLDivElement>(560);
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 32, r: 10, t: 8, b: 22 };
  const H = 180;
  const plotH = H - pad.t - pad.b;
  const max = Math.max(1, ...days.map((d) => d.total));
  const ticks = countTicks(max);
  const top = ticks[ticks.length - 1] || max;
  const xw = (W - pad.l - pad.r) / Math.max(1, days.length - 1);
  const x = (i: number) => pad.l + i * xw;
  const y = (v: number) => pad.t + plotH - (v / top) * plotH;
  // The first day with a complete split; a split date after the last day
  // means no day has one, so the chart is totals only.
  const from = splitFrom ? days.findIndex((d) => d.day >= splitFrom) : -1;
  const split = from === -1 ? days.length : from;
  // Stacked layers over the days with a complete split.
  const layers = STAGES.map((s, k) => {
    const lower = (d: FlowDay) => STAGES.slice(0, k).reduce((a, p) => a + (d.stages[p.stage] ?? 0), 0);
    const pts = days.map((d, i) => ({ i, lo: lower(d), hi: lower(d) + (d.stages[s.stage] ?? 0) })).filter((p) => p.i >= split);
    if (pts.length < 2) return null;
    const up = pts.map((p) => `${x(p.i).toFixed(1)},${y(p.hi).toFixed(1)}`);
    const down = pts.map((p) => `${x(p.i).toFixed(1)},${y(p.lo).toFixed(1)}`).reverse();
    return <path key={s.stage} d={`M${up.join("L")}L${down.join("L")}Z`} className={`${STAGE_SVG_FILL[s.stage]} opacity-85`} data-testid="stage-trend-layer" />;
  });
  const before = days.map((d, i) => ({ i, t: d.total })).filter((p) => p.i <= split);
  const beforePath =
    before.length >= 2 ? `M${before.map((p) => `${x(p.i).toFixed(1)},${y(p.t).toFixed(1)}`).join("L")}L${x(before[before.length - 1].i).toFixed(1)},${y(0)}L${x(before[0].i).toFixed(1)},${y(0)}Z` : null;
  // A date label every two weeks, on Mondays.
  const dateTicks = days.map((d, i) => ({ d, i })).filter(({ d }, k) => new Date(`${d.day}T00:00:00Z`).getUTCDay() === 1 && k % 14 < 7);
  const pick = (clientX: number) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.round((clientX - r.left - pad.l) / xw);
    setHover(Math.min(days.length - 1, Math.max(0, i)));
  };
  const h = hover != null ? days[hover] : null;
  return (
    <div className="min-w-0">
      <div
        ref={wrapRef}
        className={`relative min-w-0 rounded outline-none ${focusRing}`}
        tabIndex={0}
        role="img"
        aria-label={`Open pull requests by stage per day over ${days.length} days; today ${days[days.length - 1]?.total ?? 0} open${splitFrom ? `; stage split from ${shortDay(splitFrom)}` : ""}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(days.length - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? days.length - 1) - 1));
          if (e.key === "ArrowRight") setHover((v) => Math.min(days.length - 1, (v ?? 0) + 1));
        }}
        data-testid="stage-trend"
      >
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/70" />
              <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
                {t}
              </text>
            </g>
          ))}
          {beforePath && <path d={beforePath} className="fill-line-strong/70" data-testid="stage-trend-total" />}
          {layers}
          {splitFrom && split > 0 && split < days.length && (
            <g data-testid="stage-trend-split">
              <line x1={x(split)} x2={x(split)} y1={pad.t} y2={pad.t + plotH} className="stroke-fg-muted" strokeDasharray="3 3" />
              <text x={x(split) + 4} y={pad.t + 10} className="fill-fg-muted" fontSize={CHART.fontSize}>
                {`stage split from ${shortDay(splitFrom)}`}
              </text>
            </g>
          )}
          {spaced(dateTicks.map((d) => ({ ...d, at: x(d.i) })), pad.l + 16, W - pad.r - 16).map(({ d, i }) => (
            <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
              {shortDay(d.day)}
            </text>
          ))}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + plotH} className="stroke-fg-secondary" />}
        </svg>
        {h && hover != null && (
          <ChartTip x={x(hover)} y={y(h.total)} width={W} testId="stage-trend-tip">
            <span className="block font-medium text-fg">
              {new Date(`${h.day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })} · {h.total} open
            </span>
            {hover >= split ? (
              STAGES.filter((s) => (h.stages[s.stage] ?? 0) > 0).map((s) => (
                <span key={s.stage} className="flex justify-between gap-3 tabular-nums">
                  <span>{s.short}</span>
                  <span>{h.stages[s.stage]}</span>
                </span>
              ))
            ) : (
              <span className="block">Stage split from {splitFrom ? shortDay(splitFrom) : "later"}; total only before.</span>
            )}
          </ChartTip>
        )}
      </div>
    </div>
  );
}

type MergedPoint = { key: string; number?: number; title: string; merged_at: string; cycle_secs: number; coderhelm: boolean };

/**
 * One point per merged pull request: when it merged (date) against how long
 * it took from ready for review (log time), with the percentile lines
 * labeled small inside the plot. Points that share a spot spread a little
 * and draw translucent, so a pile reads darker. Hover or focus to read one.
 */
export function CycleTrend({ merged, lines, days = 90, now = Date.now() }: { merged: MergedPoint[]; lines: OverviewPercentiles | null; days?: number; now?: number }) {
  const [wrapRef, W] = useWidth<HTMLDivElement>(560);
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 36, r: lines ? 68 : 10, t: 8, b: 22 };
  const H = 200;
  const plotH = H - pad.t - pad.b;
  const t1 = now;
  const t0 = t1 - days * DAY * 1000;
  const secs = merged.map((m) => m.cycle_secs);
  const refs = lines ? [lines.p50, lines.p85, lines.p95 ?? 0] : [];
  const lo = Math.max(10 * 60, Math.min(...secs, ...refs.filter((v) => v > 0)) / 1.6);
  const hi = Math.max(...secs, ...refs, 2 * HOUR) * 1.25;
  const y = (s: number) => pad.t + plotH - ((Math.log(Math.max(lo, s)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * plotH;
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const pts = merged.map((m) => {
    const t = Date.parse(m.merged_at);
    // A stable sideways nudge, so same-day merges don't stack on one pixel.
    return { m, cx: x(t) + (jitter(m.key) - 0.5) * 4, cy: y(m.cycle_secs) + (jitter(`${m.key}y`) - 0.5) * 3 };
  });
  const yTicks = TICKS.filter((t) => t >= lo && t <= hi);
  const xTicks: number[] = [];
  for (let k = 0; k <= days; k += 14) {
    const d = new Date(t1 - k * DAY * 1000);
    d.setUTCHours(0, 0, 0, 0);
    xTicks.push(d.getTime());
  }
  const pick = (clientX: number, clientY: number) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = clientX - r.left;
    const py = clientY - r.top;
    let best = -1;
    let bd = 12 * 12;
    pts.forEach((p, i) => {
      const dd = (p.cx - px) ** 2 + (p.cy - py) ** 2;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    setHover(best >= 0 ? best : null);
  };
  const order = pts.map((_, i) => i).sort((a, b) => pts[a].cx - pts[b].cx);
  // Percentile labels closer than a line of text apart move apart.
  const labelNudge = { p50: 0, p85: 0, p95: 0 };
  if (lines) {
    const gap = (a: number, b: number) => Math.abs(y(a) - y(b));
    if (lines.p95 != null && gap(lines.p95, lines.p85) < 12) labelNudge.p95 = -(12 - gap(lines.p95, lines.p85));
    if (gap(lines.p85, lines.p50) < 12) labelNudge.p50 = 12 - gap(lines.p85, lines.p50);
  }
  const hp = hover != null ? pts[hover] : null;
  return (
    <div
      ref={wrapRef}
      className={`relative min-w-0 rounded outline-none ${focusRing}`}
      tabIndex={0}
      role="img"
      aria-label={`Cycle time of ${merged.length} merged pull requests over ${days} days${lines ? `; p50 ${durLong(lines.p50)}, p85 ${durLong(lines.p85)}` : ""}`}
      onPointerMove={(e) => pick(e.clientX, e.clientY)}
      onPointerLeave={() => setHover(null)}
      onFocus={() => setHover(order[order.length - 1] ?? null)}
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        const at = hover == null ? order.length - 1 : order.indexOf(hover);
        if (e.key === "ArrowLeft") setHover(order[Math.max(0, at - 1)] ?? null);
        if (e.key === "ArrowRight") setHover(order[Math.min(order.length - 1, at + 1)] ?? null);
      }}
      data-testid="cycle-trend"
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full">
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line/70" />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle" fontSize={CHART.fontSize}>
              {dur(t)}
            </text>
          </g>
        ))}
        {spaced(xTicks.map((t) => ({ t, at: x(t) })), pad.l + 16, W - pad.r - 16).map(({ t }) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="fill-fg-subtle" fontSize={CHART.fontSize}>
            {shortDay(t)}
          </text>
        ))}
        {lines &&
          (["p50", "p85", "p95"] as const).map((k) => {
            const v = lines[k];
            if (v == null) return null;
            return (
              <g key={k} data-testid={`cycle-line-${k}`}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={k === "p85" ? "stroke-fg-secondary" : "stroke-line-emphasis"} strokeDasharray={k === "p50" ? "2 3" : k === "p85" ? "5 3" : "9 3"} />
                <text x={W - pad.r + 4} y={y(v) + 3.5 + labelNudge[k]} className={k === "p85" ? "fill-fg" : "fill-fg-subtle"} fontSize={CHART.fontSize}>
                  {`${k} ${dur(v)}`}
                </text>
              </g>
            );
          })}
        {pts.map(({ m, cx, cy }, i) =>
          m.coderhelm ? (
            <path key={m.key} d={hexPath(cx, cy, 3.5)} className={`fill-info/70 stroke-info-strong/60 ${hover === i ? "!fill-info-strong" : ""}`} strokeWidth="0.75" data-testid="cycle-point" />
          ) : (
            <circle key={m.key} cx={cx} cy={cy} r="3" className={`fill-fg-secondary/60 stroke-fg/50 ${hover === i ? "!fill-fg" : ""}`} strokeWidth="0.75" data-testid="cycle-point" />
          ),
        )}
      </svg>
      {hp && (
        <ChartTip x={hp.cx} y={hp.cy} width={W} testId="cycle-trend-tip">
          <span className="block truncate font-medium text-fg">{hp.m.title}</span>
          <span className="block truncate">
            {hp.m.key.split("/")[1] ?? hp.m.key}
            {hp.m.coderhelm ? " · CoderHelm's" : ""}
          </span>
          <span className="block tabular-nums">
            {durLong(hp.m.cycle_secs)} · merged {shortDay(Date.parse(hp.m.merged_at))}
          </span>
        </ChartTip>
      )}
    </div>
  );
}

/** The key under the cycle-time chart. */
export function CycleKey({ coderhelm }: { coderhelm: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted" aria-label="Key">
      <li className="inline-flex items-center gap-1.5">
        <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
          <circle cx="5" cy="5" r="3" className="fill-fg-secondary/60 stroke-fg/50" />
        </svg>
        A person&apos;s or a bot&apos;s
      </li>
      {coderhelm && (
        <li className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <path d={hexPath(5, 5, 3.5)} className="fill-info/70 stroke-info-strong/60" />
          </svg>
          CoderHelm&apos;s
        </li>
      )}
      <li>Time from ready for review to merge, log scale</li>
    </ul>
  );
}
