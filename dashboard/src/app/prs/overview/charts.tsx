"use client";

// The overview's charts, drawn as plain SVG on the dashboard's tokens: a
// word-sized sparkline, the stage mix bar, the aging chart (one mark per open
// pull request against the org's own percentile lines), the review queue's
// requests against reviews done, and one repo's flow by stage and merged cycle
// times. Recharts is in the app already, but none of these need it: each is a
// handful of marks whose shape and words matter more than an axis library.
// Every mark carries its meaning in words or shape; colour only repeats it.

import Link from "next/link";
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { OverviewDot, OverviewPercentiles, PrStage, PrsOverview } from "@/lib/api";
import { focusRing } from "@/components/ui";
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
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.25" className="text-zinc-400" vectorEffect="non-scaling-stroke" />
      <circle cx={w} cy={h - 1 - (last / max) * (h - 2)} r="1.75" className="fill-zinc-200" />
    </svg>
  );
}

/** A stacked bar of a repo's open pull requests by stage, each segment named. */
export function MixBar({ stages, open }: { stages: Partial<Record<PrStage, number>>; open: number }) {
  if (open <= 0) return <span className="text-xs text-zinc-400">none open</span>;
  const parts = STAGES.map((s) => ({ s, n: stages[s.stage] ?? 0 })).filter((p) => p.n > 0);
  const words = parts.map((p) => `${p.n} ${p.s.short.toLowerCase()}`).join(", ");
  return (
    <span role="img" aria-label={`Stages: ${words}`} title={words} className="flex h-2.5 w-16 min-w-0 overflow-hidden rounded-sm bg-zinc-800 2xl:w-24">
      {parts.map((p) => (
        <span key={p.s.stage} className={`${STAGE_FILL[p.s.stage]} h-full border-r border-zinc-950 last:border-r-0`} style={{ width: `${(p.n / open) * 100}%` }} />
      ))}
    </span>
  );
}

/** The legend for the mix bar's fills, with each stage's words. */
export function MixLegend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400" aria-label="Stage colours">
      {STAGES.map((s) => (
        <li key={s.stage} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${STAGE_FILL[s.stage]}`} />
          {s.short}
        </li>
      ))}
    </ul>
  );
}

const HOUR = 3600;
const DAY = 86_400;

/** Log-scaled age axis ticks, in hours and days. */
const TICKS = [HOUR, 6 * HOUR, DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 90 * DAY];

function hexPath(cx: number, cy: number, r: number): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  });
  return `M${pts.join("L")}Z`;
}

/** A stable spread inside a column for a key, so dots don't move on every read. */
function jitter(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Which percentile a dot's age is past: its fill steps up one lightness per line. */
const BAND_CLASS: Record<string, string> = {
  none: "fill-zinc-500 stroke-zinc-300",
  p50: "fill-amber-200/70 stroke-amber-100",
  p85: "fill-amber-400 stroke-amber-200",
  p95: "fill-orange-500 stroke-orange-200",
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

/**
 * Vacanti's aging chart: the six stages as columns, each open pull request a
 * mark at its age since ready for review (log scale), a hexagon for
 * CoderHelm's and a circle for people's, with the scope's p50, p85 and p95
 * cycle-time lines. Each mark is a link to the pull request's detail. Drag
 * across the chart (or press "Past p85") to select a cluster and read what
 * it has more of.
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
  const bands = overview.thresholds.external ? overview.thresholds.bands : [];
  const W = 640;
  const H = 300;
  const pad = { l: 34, r: 62, t: 10, b: 26 };
  const maxAge = Math.max(14 * DAY, ...dots.map((d) => d.age_secs), lines?.p95 ?? 0);
  const minAge = HOUR / 2;
  const y = (secs: number) => {
    const v = Math.log(Math.max(minAge, secs)) - Math.log(minAge);
    const top = Math.log(maxAge * 1.15) - Math.log(minAge);
    return pad.t + (H - pad.t - pad.b) * (1 - v / top);
  };
  const colW = (W - pad.l - pad.r) / STAGES.length;
  const x = (stage: string, key: string) => {
    const i = Math.max(0, STAGES.findIndex((s) => s.stage === stage));
    return pad.l + colW * i + colW * (0.18 + 0.64 * jitter(key));
  };
  const placed = useMemo(() => dots.map((d) => ({ d, cx: x(d.stage, d.key), cy: y(d.age_secs) })), [dots]); // eslint-disable-line react-hooks/exhaustive-deps

  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);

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

  const tickLabels = TICKS.filter((t) => t <= maxAge * 1.15);
  const lineDefs = lines
    ? ([
        ["p50", lines.p50],
        ["p85", lines.p85],
        ["p95", lines.p95 ?? null],
      ] as const)
    : [];

  return (
    <div className="min-w-0">
      <svg
        ref={svgRef}
        role="group"
        aria-label={`Age of ${overview.aging.shown} open pull requests by stage${lines ? `, with the p50 ${dur(lines.p50)}, p85 ${dur(lines.p85)} and p95 ${dur(lines.p95)} lines` : ""}`}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-none select-none"
        data-testid="aging-chart"
        onPointerDown={(e) => {
          if ((e.target as Element).closest("a")) return;
          const { px, py } = toLocal(e);
          setDrag({ x0: px, y0: py, x1: px, y1: py });
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const { px, py } = toLocal(e);
          setDrag({ ...drag, x1: px, y1: py });
        }}
        onPointerUp={() => {
          if (!drag) return;
          const [xa, xb] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
          const [ya, yb] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)];
          setDrag(null);
          if (xb - xa < 4 && yb - ya < 4) {
            select(null);
            return;
          }
          select(new Set(placed.filter((p) => p.cx >= xa && p.cx <= xb && p.cy >= ya && p.cy <= yb).map((p) => p.d.key)));
        }}
      >
        {/* Columns */}
        {STAGES.map((s, i) => (
          <g key={s.stage}>
            {i > 0 && <line x1={pad.l + colW * i} x2={pad.l + colW * i} y1={pad.t} y2={H - pad.b} className="stroke-zinc-800" strokeWidth="1" />}
            <text x={pad.l + colW * i + colW / 2} y={H - 8} textAnchor="middle" className="fill-zinc-400 text-xs">
              {s.short}
            </text>
          </g>
        ))}
        {/* Age ticks */}
        {tickLabels.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-zinc-800/70" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="fill-zinc-500 text-xs">
              {dur(t)}
            </text>
          </g>
        ))}
        {/* External context bands, faint and labeled as external */}
        {bands.map((b) => (
          <g key={b.key} data-testid="aging-band">
            <line x1={pad.l} x2={W - pad.r} y1={y(b.secs)} y2={y(b.secs)} className="stroke-sky-400/30" strokeWidth="6" />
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
                className={name === "p85" ? "stroke-zinc-200" : "stroke-zinc-400"}
                strokeWidth={name === "p85" ? 1.5 : 1}
                strokeDasharray={name === "p50" ? "2 3" : name === "p85" ? "6 3" : "10 3"}
              />
              <text x={W - pad.r + 4} y={y(v) + 3} className={`${name === "p85" ? "fill-zinc-100" : "fill-zinc-400"} text-xs`}>
                {`${name} ${dur(v)}`}
              </text>
            </g>
          ),
        )}
        {/* One mark per open pull request */}
        {placed.map(({ d, cx, cy }) => {
          const look = stageLook(d.stage);
          const label = `${d.repo}#${d.number} ${d.title}. ${d.state_label || look.label}, open ${durLong(d.age_secs)}${d.band ? `, past the ${d.band}` : ""}${d.idle ? ", idle" : ""}${d.main_blocked ? ", blocked by a red main" : ""}. ${d.coderhelm ? "CoderHelm's" : d.author_type === "bot" ? "A bot's" : "A person's"} pull request.`;
          // Idle past the stage p85: hollow, keeping its band's outline.
          const cls = `${BAND_CLASS[d.band ?? "none"]} ${d.idle ? "!fill-zinc-950" : ""} ${picked && !picked.has(d.key) ? "opacity-30" : ""}`;
          return (
            <Link key={d.key} href={prHref(d.key, scope)} aria-label={label} className={`aging-dot outline-none ${focusRing}`} data-testid="aging-dot" data-shape={d.coderhelm ? "hexagon" : d.author_type === "bot" ? "square" : "circle"} data-band={d.band ?? ""} data-idle={d.idle ? "true" : undefined} data-main-blocked={d.main_blocked ? "true" : undefined}>
              <title>{label}</title>
              {d.main_blocked && <circle cx={cx} cy={cy} r="8" className="fill-none stroke-red-400" strokeWidth="1.25" />}
              {d.coderhelm ? (
                <path d={hexPath(cx, cy, 5)} className={cls} strokeWidth="1" />
              ) : d.author_type === "bot" ? (
                <rect x={cx - 3.5} y={cy - 3.5} width="7" height="7" className={cls} strokeWidth="1" />
              ) : (
                <circle cx={cx} cy={cy} r="4" className={cls} strokeWidth="1" />
              )}
            </Link>
          );
        })}
        {drag && (
          <rect
            x={Math.min(drag.x0, drag.x1)}
            y={Math.min(drag.y0, drag.y1)}
            width={Math.abs(drag.x1 - drag.x0)}
            height={Math.abs(drag.y1 - drag.y0)}
            className="fill-zinc-100/5 stroke-zinc-300"
            strokeDasharray="3 2"
          />
        )}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" className="fill-zinc-500 stroke-zinc-300" />
          </svg>
          A person&apos;s
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path d={hexPath(6, 6, 5)} className="fill-zinc-500 stroke-zinc-300" />
          </svg>
          CoderHelm&apos;s
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <rect x="1.5" y="1.5" width="7" height="7" className="fill-zinc-500 stroke-zinc-300" />
          </svg>
          Other bots&apos;
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" className="fill-amber-400 stroke-amber-200" />
          </svg>
          Past p85
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" className="fill-orange-500 stroke-orange-200" />
          </svg>
          Past p95
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" className="fill-zinc-950 stroke-zinc-300" />
          </svg>
          Idle
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
            <circle cx="7" cy="7" r="6" className="fill-none stroke-red-400" strokeWidth="1.25" />
            <circle cx="7" cy="7" r="3" className="fill-zinc-500" />
          </svg>
          Blocked by red main
        </span>
        {bands.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-1.5 w-4 rounded-sm bg-sky-400/30" />
            External benchmark
          </span>
        )}
        <button
          type="button"
          className={`ml-auto rounded text-xs text-zinc-300 underline underline-offset-2 hover:text-zinc-100 ${focusRing}`}
          onClick={() => {
            if (picked) select(null);
            else select(new Set(dots.filter((d) => d.band === "p85" || d.band === "p95").map((d) => d.key)));
          }}
          data-testid="aging-select-past"
        >
          {picked ? "Clear selection" : "Select past p85"}
        </button>
      </div>
    </div>
  );
}

/** Review requests against reviews done per week, the gap between them shaded. */
export function QueueFlow({ weeks }: { weeks: { week: string; requests: number; done: number }[] }) {
  const W = 260;
  const H = 70;
  const max = Math.max(1, ...weeks.flatMap((w) => [w.requests, w.done]));
  const step = weeks.length > 1 ? W / (weeks.length - 1) : W;
  const yv = (v: number) => H - 4 - (v / max) * (H - 10);
  const pts = (k: "requests" | "done") => weeks.map((w, i) => `${(i * step).toFixed(1)},${yv(w[k]).toFixed(1)}`);
  const area = `M${pts("requests").join("L")}L${pts("done").reverse().join("L")}Z`;
  return (
    <svg role="img" aria-label={`Review requests and reviews done per week: ${weeks.map((w) => `${w.requests} asked, ${w.done} done`).join("; ")}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-16 w-full" data-testid="queue-flow">
      <path d={area} className="fill-amber-400/15" />
      <polyline points={pts("requests").join(" ")} fill="none" className="stroke-amber-300" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <polyline points={pts("done").join(" ")} fill="none" className="stroke-sky-300" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** One repo's open pull requests by stage per day, stacked. */
export function StageFlow({ days }: { days: { day: string; stages: Partial<Record<PrStage, number>> }[] }) {
  const W = 520;
  const H = 140;
  const totals = days.map((d) => STAGES.reduce((a, s) => a + (d.stages[s.stage] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const step = days.length > 1 ? W / (days.length - 1) : W;
  const layers: string[] = [];
  const base = days.map(() => 0);
  for (const s of STAGES) {
    const lower = base.slice();
    days.forEach((d, i) => (base[i] += d.stages[s.stage] ?? 0));
    const up = days.map((_, i) => `${(i * step).toFixed(1)},${(H - (base[i] / max) * H).toFixed(1)}`);
    const down = days.map((_, i) => `${(i * step).toFixed(1)},${(H - (lower[i] / max) * H).toFixed(1)}`).reverse();
    layers.push(`M${up.join("L")}L${down.join("L")}Z`);
  }
  const fills = ["fill-zinc-600", "fill-amber-400", "fill-orange-400", "fill-red-400", "fill-sky-400", "fill-emerald-400"];
  return (
    <svg role="img" aria-label={`Open pull requests by stage per day over ${days.length} days; latest ${totals[totals.length - 1] ?? 0}`} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" data-testid="stage-flow">
      {layers.map((d, i) => (
        <path key={STAGES[i].stage} d={d} className={`${fills[i]} opacity-80`} />
      ))}
    </svg>
  );
}

/** Merged pull requests' cycle times, with the same percentile lines. */
export function CycleScatter({ merged, lines }: { merged: { key: string; merged_at: string; cycle_secs: number; coderhelm: boolean; title: string }[]; lines: OverviewPercentiles | null }) {
  const W = 520;
  const H = 160;
  const times = merged.map((m) => new Date(m.merged_at).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times, t0 + 1);
  const maxC = Math.max(DAY, ...merged.map((m) => m.cycle_secs), lines?.p95 ?? 0) * 1.1;
  const yv = (s: number) => H - 6 - (Math.log(Math.max(600, s)) - Math.log(600)) / (Math.log(maxC) - Math.log(600)) * (H - 12);
  const xv = (t: number) => 4 + ((t - t0) / (t1 - t0)) * (W - 70);
  return (
    <svg role="img" aria-label={`Cycle time of ${merged.length} merged pull requests over 90 days${lines ? `; p85 ${durLong(lines.p85)}` : ""}`} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" data-testid="cycle-scatter">
      {lines &&
        (["p50", "p85", "p95"] as const).map((k) => {
          const v = lines[k];
          if (v == null) return null;
          return (
            <g key={k}>
              <line x1={0} x2={W - 66} y1={yv(v)} y2={yv(v)} className={k === "p85" ? "stroke-zinc-200" : "stroke-zinc-500"} strokeDasharray={k === "p50" ? "2 3" : "6 3"} />
              <text x={W - 62} y={yv(v) + 3} className="fill-zinc-400 text-xs">{`${k} ${dur(v)}`}</text>
            </g>
          );
        })}
      {merged.map((m, i) =>
        m.coderhelm ? (
          <path key={m.key} d={hexPath(xv(times[i]), yv(m.cycle_secs), 4)} className="fill-zinc-400 stroke-zinc-200">
            <title>{`${m.key} ${m.title}: ${durLong(m.cycle_secs)}, CoderHelm's`}</title>
          </path>
        ) : (
          <circle key={m.key} cx={xv(times[i])} cy={yv(m.cycle_secs)} r="3" className="fill-zinc-400 stroke-zinc-200">
            <title>{`${m.key} ${m.title}: ${durLong(m.cycle_secs)}, a person's`}</title>
          </circle>
        ),
      )}
    </svg>
  );
}
