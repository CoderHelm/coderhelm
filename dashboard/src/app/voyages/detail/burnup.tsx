"use client";

import type { CurvePoint, Forecast } from "@/lib/voyages";
import { dayMonth, longDay, shortDay } from "./words";

// The burn-up: items merged by working day, the likely path from today on,
// and its band (1 in 10 to 9 in 10). Drawn in SVG with the chart tokens
// (tokens.css --ch-*), so it follows the theme; quiet days are left out of
// the working days, so the line never sits flat over a holiday.

const W = 440;
const H = 170;
const L = 30;
const R = 430;
const TOP = 14;
const BASE = 148;

export function BurnUp({ forecast }: { forecast: Forecast }) {
  const pts = forecast.curve ?? [];
  const total = Math.max(1, forecast.total);
  if (pts.length < 2) return null;
  const x = (i: number) => L + ((R - 20 - L) * i) / (pts.length - 1);
  const y = (v: number) => BASE - ((BASE - TOP) * Math.min(v, total)) / total;
  const past = pts.map((p, i) => ({ p, i })).filter(({ p }) => p.merged != null);
  const ahead = pts.map((p, i) => ({ p, i })).filter(({ p }) => p.likely != null);
  const today = past[past.length - 1];
  const likelyAt = ahead.find(({ p }) => (p.likely ?? 0) >= total && p.date.slice(0, 10) === forecast.likely?.slice(0, 10)) ?? ahead.find(({ p }) => (p.likely ?? 0) >= total);
  const p80At = pts.findIndex((p) => p.date.slice(0, 10) === forecast.p80?.slice(0, 10));
  const line = (xs: { p: CurvePoint; i: number }[], v: (p: CurvePoint) => number) => xs.map(({ p, i }) => `${x(i).toFixed(1)},${y(v(p)).toFixed(1)}`).join(" ");
  const band = ahead.length
    ? `M${line(ahead, (p) => p.high ?? p.likely ?? 0).split(" ").join(" L")} L${line([...ahead].reverse(), (p) => p.low ?? p.likely ?? 0).split(" ").join(" L")} Z`
    : "";
  // The likely line stops where it reaches the total: past that it would only draw along the top.
  const likelyPath = likelyAt ? ahead.filter(({ i }) => i <= likelyAt.i) : ahead;
  const ticks = [0, Math.round(total / 2), total];
  const labels: { i: number; text: string }[] = [{ i: 0, text: dayMonth(pts[0].date) }];
  if (today) labels.push({ i: today.i, text: "Today" });
  if (likelyAt) labels.push({ i: likelyAt.i, text: dayMonth(likelyAt.p.date) });
  if (p80At > 0 && p80At !== likelyAt?.i) labels.push({ i: p80At, text: dayMonth(pts[p80At].date) });
  const summary = `Items merged by working day: ${forecast.merged} of ${forecast.total} so far${forecast.likely ? `; likely all by ${longDay(forecast.likely)}` : ""}${forecast.p80 ? `, 8 in 10 by ${longDay(forecast.p80)}` : ""}`;

  return (
    <figure className="m-0 min-w-0" data-testid="burnup">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <figcaption className="text-xs text-fg-muted">Items merged, by working day</figcaption>
        <p className="flex items-center gap-3 text-xs text-fg-muted" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-chart-1" />
            Merged
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm border border-accent-line bg-accent-soft" />
            Likely range
          </span>
        </p>
      </div>
      <div className="mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={summary}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={R} y1={y(t)} y2={y(t)} stroke="var(--ch-line)" strokeWidth={1} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" fill="var(--ch-fg-muted)" className="text-xs">
                {t}
              </text>
            </g>
          ))}
          {band && <path d={band} fill="var(--ch-accent-soft)" stroke="var(--ch-accent-line)" strokeWidth={0.75} />}
          {likelyPath.length > 1 && (
            <polyline points={line(likelyPath, (p) => p.likely ?? 0)} fill="none" stroke="var(--ch-accent)" strokeWidth={1.5} strokeDasharray="4 4" />
          )}
          <line x1={L} x2={R} y1={y(total)} y2={y(total)} stroke="var(--ch-line-emphasis)" strokeDasharray="2 3" />
          <polyline points={line(past, (p) => p.merged ?? 0)} fill="none" stroke="var(--ch-chart-1)" strokeWidth={2.25} strokeLinejoin="round" />
          {today && <circle cx={x(today.i)} cy={y(today.p.merged ?? 0)} r={3.5} fill="var(--ch-chart-1)" />}
          {labels.map((l) => (
            <text key={`${l.i}-${l.text}`} x={x(l.i)} y={H - 2} textAnchor={l.i === 0 ? "start" : "middle"} fill="var(--ch-fg-muted)" className="text-xs">
              {l.text}
            </text>
          ))}
          {/* Each day's numbers on hover, from the same points. */}
          {pts.map((p, i) => (
            <rect key={p.date} x={x(i) - (R - L) / pts.length / 2} y={TOP} width={(R - L) / pts.length} height={BASE - TOP} fill="transparent">
              <title>
                {p.merged != null ? `${shortDay(p.date)}: ${p.merged} merged` : `${shortDay(p.date)}: likely ${Math.round(p.likely ?? 0)}, between ${Math.floor(p.low ?? 0)} and ${Math.ceil(p.high ?? 0)}`}
              </title>
            </rect>
          ))}
        </svg>
      </div>
    </figure>
  );
}
