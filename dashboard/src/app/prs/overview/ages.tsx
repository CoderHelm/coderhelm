"use client";

// How long the open pull requests have been open: one row per group, in the
// groups' own colours and order, one dot per pull request. A dot names its
// pull request on hover and focus and opens it; the dashed line is how long
// most pull requests here take to merge.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { OverviewDot, PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { ShapeIcon } from "@/components/list";
import { durWords, lookOf, prHref, type Scope } from "./model";

const HOUR = 3600;
const DAY = 86_400;
const TICKS: { at: number; label: string }[] = [
  { at: HOUR, label: "1 hour" },
  { at: DAY, label: "1 day" },
  { at: 7 * DAY, label: "1 week" },
  { at: 30 * DAY, label: "1 month" },
  { at: 90 * DAY, label: "3 months" },
  { at: 365 * DAY, label: "1 year" },
];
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

/** A fixed place within its row from its key, so dots don't jump on each read. */
function jitter(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 1000) / 1000 - 0.5) * 0.6;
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
  const lo = Math.log(15 * 60);
  const hi = Math.log(max * 1.15);
  const plot = Math.max(120, width - labelW - PAD * 2);
  const x = (secs: number) => labelW + PAD + ((Math.log(Math.max(secs, 15 * 60)) - lo) / (hi - lo)) * plot;
  const top = phone ? 18 : 6;
  const rowH = phone ? ROW + 14 : ROW;
  const h = top + rows.length * rowH + 28;
  const most = o.ages.usual?.most_secs ?? null;
  // Labels at least 64px apart, so a narrow chart drops some instead of overlapping.
  const ticks = TICKS.filter((t) => t.at <= max * 1.15).reduce<typeof TICKS>((out, t) => {
    const last = out[out.length - 1];
    return !last || x(t.at) - x(last.at) >= 64 ? [...out, t] : out;
  }, []);
  // Every dot's place, so the pointer picks the nearest one: dots that sit
  // on top of each other never swallow a hover or a click.
  const placed = rows.flatMap((r, i) => {
    const cy = top + i * rowH + rowH / 2 + (phone ? 6 : 0);
    return dots.filter((d) => d.status === r.code).map((d) => ({ d, x: x(d.age_secs), y: cy + jitter(d.key) * (rowH - 10) }));
  });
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
      <div className={`${cardClass} relative mt-3`} ref={ref}>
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
            const cy = top + i * rowH + rowH / 2 + (phone ? 6 : 0);
            const look = lookOf(r.code);
            return (
              <g key={r.code}>
                {phone ? (
                  <text x={PAD} y={cy - 12} className="fill-fg-muted text-xs">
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
                    const cx = x(d.age_secs);
                    const y = cy + jitter(d.key) * (rowH - 10);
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
                        className="outline-none [&:focus-visible>circle]:stroke-fg [&:focus-visible>circle]:stroke-2"
                        data-testid="age-dot"
                        data-status={d.status}
                      >
                        <circle cx={cx} cy={y} r={d.coderhelm ? 5 : 4.5} className={`${look.fill} ${d.coderhelm ? "stroke-canvas" : ""}`} strokeWidth={d.coderhelm ? 1.5 : 0} fillOpacity={0.9} />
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
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-hidden="true">
          {rows.map((r) => (
            <li key={r.code} className="inline-flex items-center gap-1.5">
              <ShapeIcon shape={lookOf(r.code).shape} tone={lookOf(r.code).tone} />
              {r.label}
            </li>
          ))}
          {most != null && <li>Dashed line: most merge within {durWords(most)}</li>}
          {dots.length < o.total && <li>The {o.ages.shown} oldest of {o.total}</li>}
        </ul>
      </div>
    </section>
  );
}
