"use client";

// Insights: what changed in how pull requests move, why, and what would help.
// The server works each one out from the history with no model
// (`common::pr_insights`) and says nothing when nothing stands out, so this
// list is short or empty, never padded.
//
// One row per insight, strongest first, hairlines between rows and no boxes.
// The figure leads (the number now against the one it is set against), with
// a small chart of the same size in every row under it; the words sit beside
// it: the headline, the evidence one step quieter, the action in body ink,
// and the pull requests behind it as a quiet link that opens them in place.
// The trends follow, open.

import { useId, useState } from "react";
import type {
  InsightChart,
  InsightFigure,
  InsightItem,
  PrsOverview,
} from "@/lib/api";
import { SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { SERIES } from "@/components/charts";
import { dayWords, PrList, Tip } from "./bits";
import { durWords, type Scope } from "./model";
import { Trends } from "./better";

/** "45m", "20h", "3d": a duration as a figure. */
export function durShort(secs: number): string {
  const s = Math.max(0, secs);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 48 * 3600) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86_400)}d`;
}

function fig(unit: string, v: number): string {
  return unit === "secs" ? durShort(v) : v.toLocaleString();
}

function inWords(unit: string, v: number): string {
  return unit === "secs" ? durWords(v) : v.toLocaleString();
}

/** The number to read first, and what it is set against. */
function Figure({ f }: { f: InsightFigure }) {
  return (
    <div data-testid="insight-figure">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-display text-fg-strong">
          {fig(f.unit, f.now)}
        </span>
        {f.was != null && (
          <span className="text-lg font-semibold text-numeric text-fg-muted">
            vs {fig(f.unit, f.was)}
          </span>
        )}
      </p>
      <p className="text-xs text-fg-muted">
        {f.now_label}
        {f.was != null && f.was_label ? `, against ${f.was_label}` : ""}
      </p>
    </div>
  );
}

const CW = 232;
const CH = 64;
const PAD_T = 8;
const PAD_B = 4;
const PAD_R = 36;
const COLORS = [SERIES.first, SERIES.second];

/** A small chart, the same size in every row: weekly lines or bars, the last value named, the dates under it, the week and its values on hover. */
export function MiniChart({
  c,
  was,
  label,
}: {
  c: InsightChart;
  was?: number | null;
  label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const series = c.series.slice(0, 2);
  const pts = series[0]?.points ?? [];
  const n = pts.length;
  if (!n) return null;
  const values = series.flatMap((s) =>
    s.points.map((p) => p.value).filter((v): v is number => v != null),
  );
  const max = Math.max(...values, was ?? 0, 1);
  const plotW = CW - PAD_R;
  // Bars by category carry their values above them: leave room for the text.
  const padT = c.kind === "bars" && !/^\d{4}-\d{2}-\d{2}$/.test(pts[0].label) ? 18 : PAD_T;
  const y = (v: number) => padT + (1 - v / max) * (CH - padT - PAD_B);
  const isBars = c.kind === "bars";
  const slot = plotW / n;
  const x = (i: number) =>
    isBars
      ? slot * i + slot / 2
      : n > 1
        ? (i / (n - 1)) * (plotW - 8) + 4
        : plotW / 2;
  const words = (i: number) =>
    series
      .map((s) => {
        const v = s.points[i]?.value;
        return `${series.length > 1 ? `${s.name} ` : ""}${v == null ? "none" : inWords(c.unit, v)}`;
      })
      .join(", ");
  const weekly = /^\d{4}-\d{2}-\d{2}$/.test(pts[0].label);
  const at = (i: number) =>
    weekly ? `Week of ${dayWords(pts[i].label)}` : pts[i].label;
  const summary = `${label}. ${pts.map((_, i) => `${at(i)}: ${words(i)}`).join("; ")}.`;
  const lastIdx = (() => {
    for (let i = n - 1; i >= 0; i--) if (pts[i].value != null) return i;
    return -1;
  })();
  return (
    <div
      className="relative mt-3"
      style={{ width: CW }}
      data-testid="insight-chart"
      data-kind={c.kind}
    >
      <svg
        width={CW}
        height={CH}
        className="block overflow-visible"
        role="img"
        aria-label={summary}
        onMouseLeave={() => setHover(null)}
      >
        <line
          x1={0}
          x2={plotW}
          y1={CH - PAD_B}
          y2={CH - PAD_B}
          className="stroke-line-strong"
          strokeWidth={1}
        />
        {was != null && !isBars && (
          <g data-testid="insight-baseline">
            <line
              x1={0}
              x2={plotW}
              y1={y(was)}
              y2={y(was)}
              className="stroke-fg-subtle"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          </g>
        )}
        {isBars
          ? pts.map((p, i) =>
              p.value ? (
                <rect
                  key={p.label}
                  x={x(i) - Math.min(14, slot * 0.6) / 2}
                  y={y(p.value)}
                  width={Math.min(14, slot * 0.6)}
                  height={CH - PAD_B - y(p.value)}
                  rx={2}
                  fill={COLORS[0]}
                  opacity={hover == null || hover === i ? 1 : 0.5}
                />
              ) : null,
            )
          : series.map((s, k) => {
              // A week with no value breaks the line.
              const segs: string[][] = [];
              let cur: string[] = [];
              s.points.forEach((p, i) => {
                if (p.value == null) {
                  if (cur.length) segs.push(cur);
                  cur = [];
                } else cur.push(`${x(i)},${y(p.value)}`);
              });
              if (cur.length) segs.push(cur);
              return (
                <g key={s.name}>
                  {segs.map((seg, j) =>
                    seg.length > 1 ? (
                      <polyline
                        key={j}
                        points={seg.join(" ")}
                        fill="none"
                        stroke={COLORS[k]}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    ) : (
                      <circle
                        key={j}
                        cx={Number(seg[0].split(",")[0])}
                        cy={Number(seg[0].split(",")[1])}
                        r={1.5}
                        fill={COLORS[k]}
                      />
                    ),
                  )}
                </g>
              );
            })}
        {isBars && !weekly && (
          <g data-testid="insight-last">
            {pts.map((p, i) => (
              <text key={p.label} x={x(i)} y={y(p.value ?? 0) - 4} textAnchor="middle" className="fill-fg text-xs tabular-nums">
                {fig(c.unit, p.value ?? 0)}
              </text>
            ))}
          </g>
        )}
        {(!isBars || weekly) && lastIdx >= 0 && pts[lastIdx].value != null && (
          <g data-testid="insight-last">
            {!isBars && (
              <circle
                cx={x(lastIdx)}
                cy={y(pts[lastIdx].value!)}
                r={3}
                fill={COLORS[0]}
                className="stroke-canvas"
                strokeWidth={1.5}
              />
            )}
            <text
              x={plotW + 6}
              y={Math.min(
                CH - PAD_B,
                Math.max(PAD_T + 8, y(pts[lastIdx].value!) + 4),
              )}
              className="fill-fg text-xs tabular-nums"
            >
              {fig(c.unit, pts[lastIdx].value!)}
            </text>
          </g>
        )}
        {hover != null && !isBars && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={PAD_T - 4}
            y2={CH - PAD_B}
            className="stroke-line-emphasis"
            strokeWidth={1}
          />
        )}
        {pts.map((p, i) => (
          <rect
            key={p.label}
            x={isBars ? slot * i : x(i) - plotW / Math.max(1, n - 1) / 2}
            y={0}
            width={isBars ? slot : plotW / Math.max(1, n - 1)}
            height={CH}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            aria-hidden="true"
            data-testid="insight-chart-hit"
          />
        ))}
      </svg>
      <div
        className="mt-1 flex justify-between text-xs text-fg-muted"
        style={{ width: plotW }}
      >
        {weekly ? (
          <>
            <span>{dayWords(pts[0].label)}</span>
            <span>this week</span>
          </>
        ) : (
          pts.map((p) => (
            <span key={p.label} className="flex-1 text-center">
              {p.label}
            </span>
          ))
        )}
      </div>
      {(series.length > 1 || (was != null && !isBars)) && (
        <p
          className="mt-1 flex flex-wrap gap-x-3 text-xs text-fg-muted"
          data-testid="insight-legend"
        >
          {series.length > 1 &&
            series.map((s, k) => (
              <span key={s.name} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-3 rounded-full"
                  style={{ background: COLORS[k] }}
                  aria-hidden="true"
                />
                {s.name}
              </span>
            ))}
          {was != null && !isBars && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="12" height="2" aria-hidden="true">
                <line
                  x1="0"
                  x2="12"
                  y1="1"
                  y2="1"
                  className="stroke-fg-subtle"
                  strokeDasharray="3 2"
                  strokeWidth={1.5}
                />
              </svg>
              the 30 days before
            </span>
          )}
        </p>
      )}
      {hover != null && (
        <Tip x={x(hover)} y={CH + 4} width={CW} testId="insight-tip">
          <p className="font-medium text-fg">{at(hover)}</p>
          <p className="text-fg-muted">{words(hover)}</p>
        </Tip>
      )}
    </div>
  );
}

function Insight({ it, rank }: { it: InsightItem; rank: number }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const n = it.count;
  const f = it.figure;
  return (
    <li
      className="grid gap-x-10 gap-y-3 py-6 first:pt-0 last:pb-0 md:grid-cols-[16rem_minmax(0,1fr)]"
      data-testid="insight"
      data-kind={it.kind}
      aria-label={`Insight ${rank}`}
    >
      <div className="min-w-0">
        {f && <Figure f={f} />}
        {it.chart && (
          <MiniChart
            c={it.chart}
            was={
              it.chart.kind === "line" && f?.was_label?.includes("before")
                ? f.was
                : null
            }
            label={it.headline}
          />
        )}
      </div>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p
          className="text-base font-medium text-fg-strong"
          data-testid="insight-headline"
        >
          {it.headline}
        </p>
        <p
          className="mt-1.5 text-sm text-fg-muted"
          data-testid="insight-evidence"
        >
          {it.evidence}
        </p>
        {it.help && (
          <p
            className="mt-3 border-l-2 border-accent-line pl-3 text-sm text-fg"
            data-testid="insight-help"
          >
            <span className="block text-xs font-medium text-accent">
              What would help
            </span>
            {it.help}
          </p>
        )}
        {n > 0 && it.prs.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen(!open)}
            className={`mt-3 inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg ${focusRing}`}
            data-testid="insight-toggle"
          >
            {open
              ? "Hide the pull requests"
              : `See the ${n === 1 ? "pull request" : `${n} pull requests`}`}
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              aria-hidden="true"
              className={`transition-transform ${open ? "rotate-90" : ""}`}
            >
              <path
                d="M3 1.5L6.5 5 3 8.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        {open && (
          <div
            id={panel}
            className="mt-2 max-h-80 overflow-y-auto rounded-md bg-inset px-3 py-1.5"
            data-testid="insight-prs"
          >
            <PrList
              prs={it.prs}
              meta={(p) => p.note}
              label={`Pull requests behind: ${it.headline}`}
              more={it.more}
              testId="insight-pr-list"
            />
          </div>
        )}
      </div>
    </li>
  );
}

export function Insights({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const ins = o.insights;
  const b = o.better;
  const hasTrends = !!(b.rate || b.speed || b.open);
  return (
    <>
      {ins && (
        <section
          aria-labelledby="insights-title"
          data-testid="overview-insights"
        >
          <SectionHeading id="insights-title">Insights</SectionHeading>
          <p className="mt-1 text-sm text-fg-muted">
            What changed in the last {ins.days} days against the {ins.days}{" "}
            before, why, and what would help. The biggest first.
          </p>
          <div className="mt-4 border-t border-line pt-6">
            {ins.items.length ? (
              <ol className="divide-y divide-line" data-testid="insight-list">
                {ins.items.map((it, i) => (
                  <Insight key={it.key} it={it} rank={i + 1} />
                ))}
              </ol>
            ) : (
              <p
                className="text-sm text-fg-secondary"
                data-testid="insights-empty"
              >
                {ins.empty || `Nothing unusual in the last ${ins.days} days.`}
              </p>
            )}
          </div>
        </section>
      )}
      {hasTrends && (
        <section aria-labelledby="trends-title" data-testid="overview-trends">
          <SectionHeading id="trends-title">Trends</SectionHeading>
          <div className="mt-3">
            <Trends o={o} scope={scope} />
          </div>
        </section>
      )}
    </>
  );
}
