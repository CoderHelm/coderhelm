"use client";

// How long the open pull requests have been open: one row per group, in the
// groups' own colours, shapes and order, one mark per pull request. Each mark
// is its group's outline (the legend draws the same one), names its pull
// request on hover and focus and opens it; the dashed line is how long most
// pull requests here take to merge. The time axis starts just under the
// youngest pull request, so the marks spread over the chart instead of
// gathering at its right edge.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { OverviewDot, PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { ShapeIcon, ShapeMark } from "@/components/list";
import { durWords, lookOf, prHref, type Scope } from "./model";

const HOUR = 3600;
const DAY = 86_400;
const TICKS: { at: number; label: string }[] = [
  { at: HOUR, label: "1 hour" },
  { at: 3 * HOUR, label: "3 hours" },
  { at: 6 * HOUR, label: "6 hours" },
  { at: 12 * HOUR, label: "12 hours" },
  { at: DAY, label: "1 day" },
  { at: 2 * DAY, label: "2 days" },
  { at: 7 * DAY, label: "1 week" },
  { at: 14 * DAY, label: "2 weeks" },
  { at: 30 * DAY, label: "1 month" },
  { at: 90 * DAY, label: "3 months" },
  { at: 180 * DAY, label: "6 months" },
  { at: 365 * DAY, label: "1 year" },
];
/** The youngest age the axis may start at. */
const FLOOR = 15 * 60;
const ROW = 28;
const LABEL = 168;
const PAD = 12;

function useWidth(fallback: number): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * Each mark's place within its row: on the row's line unless another mark is
 * already there, then just above or below it, whichever is clearest; when all
 * three are taken, a step to the right of the last one (to the left of the
 * first, at the chart's right edge). Marks of the same age
 * (a pile of forgotten ones) sit apart instead of on top of each other, and
 * the same pull requests always land in the same places.
 */
function lanes(xs: { key: string; x: number }[], right: number): Map<string, { lane: number; x: number }> {
  const GAP = 13;
  const out = new Map<string, { lane: number; x: number }>();
  const placed: { x: number; lane: number }[] = [];
  for (const m of [...xs].sort((a, b) => a.x - b.x || a.key.localeCompare(b.key))) {
    let best = 0;
    let room = -1;
    for (const lane of [0, -1, 1]) {
      const near = placed.filter((p) => p.lane === lane).reduce((min, p) => Math.min(min, Math.abs(p.x - m.x)), Infinity);
      if (near >= GAP) {
        best = lane;
        room = Infinity;
        break;
      }
      if (near > room) {
        room = near;
        best = lane;
      }
    }
    const inLane = placed.filter((p) => p.lane === best).map((p) => p.x);
    const after = Math.max(m.x, Math.max(...inLane) + GAP);
    const at = room >= GAP ? m.x : after <= right ? after : Math.min(...inLane) - GAP;
    placed.push({ x: at, lane: best });
    out.set(m.key, { lane: best, x: at });
  }
  return out;
}

export function Ages({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [ref, width] = useWidth(720);
  const [tip, setTip] = useState<{ d: OverviewDot; x: number; y: number } | null>(null);
  const router = useRouter();
  const dots = o.ages.dots;
  if (!dots.length) return null;
  const order = [...o.groups.map((g) => ({ code: g.code, label: g.label })), ...(o.forgotten ? [{ code: "forgotten", label: o.forgotten.label }] : [])];
  const rows = order.filter((r) => dots.some((d) => d.status === r.code));
  const phone = width < 520;
  const labelW = phone ? 0 : LABEL;
  const max = Math.max(...dots.map((d) => d.age_secs), o.ages.usual?.most_secs ?? 0, 2 * DAY);
  // From a little under the youngest pull request (and the usual line), never
  // under 15 minutes, to a little over the oldest.
  const min = Math.min(...dots.map((d) => d.age_secs), o.ages.usual?.most_secs ?? Infinity);
  const start = Math.max(FLOOR, min / 1.8);
  const lo = Math.log(start);
  const hi = Math.log(max * 1.15);
  const plot = Math.max(120, width - labelW - PAD * 2);
  const x = (secs: number) => labelW + PAD + ((Math.log(Math.max(secs, start)) - lo) / (hi - lo)) * plot;
  const top = phone ? 18 : 6;
  const rowH = phone ? ROW + 26 : ROW;
  // A lane's step: marks just above or below the line, inside their row. On
  // a phone the group's name sits over its row, so the lanes sit under it.
  const step = phone ? 12 : 8;
  const h = top + rows.length * rowH + 28;
  const most = o.ages.usual?.most_secs ?? null;
  // Labels at least 64px apart, so a narrow chart drops some instead of overlapping.
  const ticks = TICKS.filter((t) => t.at >= start && t.at <= max * 1.15).reduce<typeof TICKS>((out, t) => {
    const last = out[out.length - 1];
    return !last || x(t.at) - x(last.at) >= 64 ? [...out, t] : out;
  }, []);
  // Every dot's place, so the pointer picks the nearest one: dots that sit
  // on top of each other never swallow a hover or a click.
  const spot = new Map<string, { lane: number; x: number }>();
  for (const r of rows) for (const [k, v] of lanes(dots.filter((d) => d.status === r.code).map((d) => ({ key: d.key, x: x(d.age_secs) })), labelW + PAD + plot)) spot.set(k, v);
  const rowY = (i: number) => top + i * rowH + rowH / 2 + (phone ? 12 : 0);
  const markX = (d: OverviewDot) => spot.get(d.key)?.x ?? x(d.age_secs);
  const markY = (d: OverviewDot, i: number) => rowY(i) + (spot.get(d.key)?.lane ?? 0) * step;
  const placed = rows.flatMap((r, i) => dots.filter((d) => d.status === r.code).map((d) => ({ d, x: markX(d), y: markY(d, i) })));
  const nearest = (e: React.MouseEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - b.left;
    const py = e.clientY - b.top;
    let best: (typeof placed)[number] | null = null;
    let dist = 11 * 11 + 1;
    for (const p of placed) {
      const d2 = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d2 < dist) {
        dist = d2;
        best = p;
      }
    }
    return best;
  };
  return (
    <section aria-labelledby="ages-title" data-testid="overview-ages">
      <SectionHeading id="ages-title">How long they have been open</SectionHeading>
      {o.ages.text && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="ages-text">
          {o.ages.text}
        </p>
      )}
      <div className={`${cardClass} relative mt-3`} ref={ref} data-testid="ages-card">
        <svg
          width={width}
          height={h}
          className={`block overflow-visible ${tip ? "cursor-pointer" : ""}`}
          onMouseMove={(e) => {
            const p = nearest(e);
            setTip(p ? { d: p.d, x: p.x, y: p.y } : null);
          }}
          onMouseLeave={() => setTip(null)}
          onClick={(e) => {
            if (e.button !== 0) return;
            const p = nearest(e);
            if (p) router.push(prHref(p.d.key, scope));
          }}
          data-testid="ages-chart" role="group" aria-label="Open pull requests by how long they have been open, one row per group">
          {ticks.map((t) => (
            <g key={t.at}>
              <line x1={x(t.at)} x2={x(t.at)} y1={top - 4} y2={h - 22} className="stroke-line" strokeWidth={1} />
              <text x={x(t.at)} y={h - 6} textAnchor="middle" className="fill-fg-subtle text-xs">
                {t.label}
              </text>
            </g>
          ))}
          {most != null && (
            <g data-testid="ages-usual">
              <line x1={x(most)} x2={x(most)} y1={top - 4} y2={h - 22} className="stroke-fg-muted" strokeDasharray="4 3" strokeWidth={1.5} />
              <title>{`Most pull requests here merge within ${durWords(most)}`}</title>
            </g>
          )}
          {rows.map((r, i) => {
            const cy = rowY(i);
            const look = lookOf(r.code);
            return (
              <g key={r.code}>
                {phone ? (
                  <text x={PAD} y={cy - 22} className="fill-fg-muted text-xs">
                    {r.label}
                  </text>
                ) : (
                  <text x={0} y={cy + 4} className="fill-fg-secondary text-xs">
                    {r.label}
                  </text>
                )}
                <line x1={labelW + PAD} x2={labelW + PAD + plot} y1={cy} y2={cy} className="stroke-line" strokeWidth={1} />
                {dots
                  .filter((d) => d.status === r.code)
                  .map((d) => {
                    const cx = markX(d);
                    const y = markY(d, i);
                    const label = `${d.title}, ${d.key}, open ${durWords(d.age_secs)}, ${d.label}`;
                    return (
                      <Link
                        key={d.key}
                        href={prHref(d.key, scope)}
                        aria-label={label}
                        onClick={(e) => e.preventDefault()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") router.push(prHref(d.key, scope));
                        }}
                        onFocus={() => setTip({ d, x: cx, y })}
                        onBlur={() => setTip(null)}
                        className="outline-none [&:focus-visible>g]:text-fg"
                        data-testid="age-dot"
                        data-status={d.status}
                      >
                        <ShapeMark shape={look.shape} tone={look.tone} x={cx} y={y} scale={d.coderhelm ? 1.15 : 1} strokeWidth={d.coderhelm ? 2 : 1.6} />
                      </Link>
                    );
                  })}
              </g>
            );
          })}
        </svg>
        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 max-w-xs rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-xs shadow-lg"
            style={{ left: Math.min(Math.max(8, tip.x - 40), width - 240), top: tip.y + 22 }}
            data-testid="age-tip"
          >
            <p className="font-medium text-fg [overflow-wrap:anywhere]">{tip.d.title}</p>
            <p className="text-fg-muted">
              {tip.d.key} · open {durWords(tip.d.age_secs)}
            </p>
            <p className="text-fg-secondary">{tip.d.label}</p>
          </div>
        )}
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-fg-muted" aria-hidden="true" data-testid="ages-legend">
          {rows.map((r) => (
            <li key={r.code} className="inline-flex items-center gap-1.5" data-legend-status={r.code}>
              <ShapeIcon shape={lookOf(r.code).shape} tone={lookOf(r.code).tone} />
              {r.label}
            </li>
          ))}
          {most != null && (
            <li className="inline-flex items-center gap-1.5">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
                <line x1="6" x2="6" y1="0" y2="12" className="stroke-fg-muted" strokeDasharray="4 3" strokeWidth={1.5} />
              </svg>
              Most merge within {durWords(most)}
            </li>
          )}
          {dots.length < o.total && <li>The {o.ages.shown} oldest of {o.total}</li>}
        </ul>
      </div>
    </section>
  );
}
