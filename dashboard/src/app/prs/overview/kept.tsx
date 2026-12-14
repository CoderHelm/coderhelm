"use client";

// The headline figure: pull requests merged and kept a week (merged, and not
// reverted or fixed by a later pull request within 21 days), the server's
// definition (`common::pr_kept`). The big number, whether it changed past
// the threshold, CoderHelm's share, a weekly chart (people and CoderHelm
// stacked, the newest weeks lighter while they settle), and two supporting
// cards: what was reverted or fixed, and how long merging takes. Every count
// opens its pull requests, each on GitHub in a new tab.

import { useState } from "react";
import type { KeptPr, KeptSide, KeptSpeedSide, OverviewKept, PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { SERIES } from "@/components/charts";
import { dayWords, PrList, Tip, useWidth } from "./bits";
import { durWords, pct } from "./model";

const TONE = {
  better: { words: "Better", cls: "border-good-line bg-good-soft text-good" },
  worse: { words: "Worse", cls: "border-warn-line bg-warn-soft text-warn" },
  steady: { words: "Steady", cls: "border-line-strong bg-hover text-fg-secondary" },
} as const;

function num(v: number): string {
  return v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v));
}

function undoneWords(p: KeptPr): React.ReactNode {
  if (!p.undone) return "kept";
  return (
    <>
      {p.undone.revert ? "reverted by " : "fixed by "}
      <a href={p.undone.url} target="_blank" rel="noreferrer" className={`whitespace-nowrap underline decoration-line-emphasis underline-offset-2 hover:text-fg ${focusRing}`}>
        {p.undone.key}
      </a>
    </>
  );
}

function weekWords(w: OverviewKept["weeks"][number]): string {
  const kept = w.people + w.coderhelm;
  const parts = [`Week of ${dayWords(w.start)}: ${kept} merged and kept`, `${w.people} by people, ${w.coderhelm} by CoderHelm`];
  if (w.undone) parts.push(`${w.undone} reverted or fixed`);
  return `${parts.join(", ")}${w.settled ? "" : ". Still settling"}`;
}

const CH = 168;
const TOP = 10;
const BOTTOM = 24;
const LEFT = 28;

function WeeklyChart({ k }: { k: OverviewKept }) {
  const [ref, width] = useWidth(720);
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const weeks = k.weeks;
  const n = weeks.length;
  if (!n) return null;
  const max = Math.max(...weeks.map((w) => w.people + w.coderhelm), 1);
  const top = Math.max(2, Math.ceil((max * 1.1) / 2) * 2);
  const plot = Math.max(120, width - LEFT - 4);
  const slot = plot / n;
  const bar = Math.max(2, Math.min(22, slot * 0.7));
  const h = CH - TOP - BOTTOM;
  const y = (v: number) => TOP + (1 - v / top) * h;
  const x = (i: number) => LEFT + i * slot + slot / 2;
  const firstOpen = weeks.findIndex((w) => !w.settled);
  const ticks = Array.from(new Set(n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1]));
  const pick = (i: number) => setPicked(picked === i ? null : i);
  const w = picked != null ? weeks[picked] : null;
  return (
    <div>
      <div className="relative mt-4" ref={ref}>
        <svg width={width} height={CH} className="block overflow-visible" role="group" aria-label="Pull requests merged and kept, each week" data-testid="kept-chart" onMouseLeave={() => setHover(null)}>
          {[0, top / 2, top].map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={LEFT + plot} y1={y(v)} y2={y(v)} className={v === 0 ? "stroke-line-strong" : "stroke-line"} strokeWidth={1} strokeDasharray={v === 0 ? undefined : "3 3"} />
              <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" className="fill-fg-subtle text-xs tabular-nums">
                {v}
              </text>
            </g>
          ))}
          {firstOpen >= 0 && (
            <g data-testid="kept-settling">
              <line x1={LEFT + firstOpen * slot} x2={LEFT + firstOpen * slot} y1={TOP - 8} y2={y(0)} className="stroke-line-strong" strokeDasharray="3 3" strokeWidth={1} />
              <text x={LEFT + plot} y={TOP - 2} textAnchor="end" className="fill-fg-muted text-xs">
                still settling
              </text>
            </g>
          )}
          {weeks.map((wk, i) => {
            const people = wk.people;
            const ch = wk.coderhelm;
            const op = wk.settled ? 1 : 0.55;
            const sel = picked === i || hover === i;
            return (
              <g key={wk.start}>
                <rect x={x(i) - bar / 2} y={y(people)} width={bar} height={y(0) - y(people)} fill={SERIES.first} fillOpacity={op} stroke={wk.settled ? "none" : SERIES.first} strokeDasharray="2 2" rx={1.5} />
                <rect x={x(i) - bar / 2} y={y(people + ch)} width={bar} height={y(people) - y(people + ch)} fill={SERIES.second} fillOpacity={op} stroke={wk.settled ? "none" : SERIES.second} strokeDasharray="2 2" rx={1.5} />
                {sel && <rect x={x(i) - bar / 2 - 2} y={y(people + ch) - 2} width={bar + 4} height={y(0) - y(people + ch) + 2} fill="none" className="stroke-fg" strokeWidth={1} rx={2} />}
              </g>
            );
          })}
          {ticks.map((i) => (
            <text key={i} x={x(i)} y={CH - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-fg-subtle text-xs" data-testid="kept-tick">
              {dayWords(weeks[i].start, i === 0)}
            </text>
          ))}
          {weeks.map((wk, i) => (
            <rect
              key={wk.start}
              x={LEFT + i * slot}
              y={0}
              width={slot}
              height={CH - BOTTOM}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${weekWords(wk)}. Show its merged pull requests`}
              aria-pressed={picked === i}
              className="cursor-pointer outline-none focus-visible:fill-hover"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => pick(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(i);
                }
              }}
              data-testid="kept-week"
            />
          ))}
        </svg>
        {hover != null && (
          <Tip x={x(hover)} y={CH - BOTTOM + 4} width={width} testId="kept-tip">
            <p className="font-medium text-fg">Week of {dayWords(weeks[hover].start)}: {weeks[hover].people + weeks[hover].coderhelm} kept</p>
            <p className="text-fg-secondary">
              {weeks[hover].people} by people, {weeks[hover].coderhelm} by CoderHelm
            </p>
            {weeks[hover].undone > 0 && <p className="text-fg-muted">{weeks[hover].undone} reverted or fixed</p>}
            {!weeks[hover].settled && <p className="text-fg-muted">Still settling: a fix can still come</p>}
          </Tip>
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-hidden="true">
        {/* Square keys, drawn like the bars they explain. */}
        <li className="inline-flex items-center gap-1.5" data-testid="kept-key">
          <span className="h-2.5 w-2.5 shrink-0" style={{ background: SERIES.first }} /> People
        </li>
        <li className="inline-flex items-center gap-1.5" data-testid="kept-key">
          <span className="h-2.5 w-2.5 shrink-0" style={{ background: SERIES.second }} /> CoderHelm
        </li>
        {firstOpen >= 0 && (
          <li className="inline-flex items-center gap-1.5" data-testid="kept-key">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
              <rect x="0.5" y="0.5" width="9" height="9" fill={SERIES.first} fillOpacity={0.55} stroke={SERIES.first} strokeDasharray="2 2" />
            </svg>
            Still settling, the last {k.window_days} days
          </li>
        )}
        {n < 61 && <li data-testid="kept-measured">Not measured before {dayWords(k.measured_from, true)}</li>}
      </ul>
      {w && (
        <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2" data-testid="kept-week-panel">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-fg-muted">
              Merged in the week of {dayWords(w.start)}
              {w.settled ? "" : ", still settling"}. Reverted or fixed first:
            </p>
            <button type="button" onClick={() => setPicked(null)} className={`shrink-0 text-xs text-fg-muted hover:text-fg ${focusRing}`}>
              Close
            </button>
          </div>
          {w.prs.length ? (
            <PrList prs={w.prs} meta={(p) => <>{p.coderhelm ? "CoderHelm · " : ""}{undoneWords(p)}</>} label={`Merged in the week of ${dayWords(w.start)}`} more={w.more} testId="kept-week-prs" />
          ) : (
            <p className="py-1.5 text-xs text-fg-muted">Nothing merged that week.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Count({ side, who, open, onOpen }: { side: KeptSide; who: string; open: boolean; onOpen: () => void }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-fg-secondary">{who}</span>
      <span className="text-right tabular-nums">
        {side.undone > 0 ? (
          <button type="button" aria-expanded={open} onClick={onOpen} className={`font-medium text-fg underline decoration-line-emphasis underline-offset-2 hover:decoration-fg ${focusRing}`} data-testid={`rework-${who === "People" ? "people" : "coderhelm"}`}>
            {side.undone} of {side.merged}
          </button>
        ) : (
          <span className="text-fg">
            {side.undone} of {side.merged}
          </span>
        )}
        <span className="ml-2 text-fg-muted">{side.rate != null ? pct(side.rate) : ""}</span>
      </span>
    </div>
  );
}

function Rework({ r }: { r: NonNullable<OverviewKept["rework"]> }) {
  const [open, setOpen] = useState<"people" | "coderhelm" | null>(null);
  const side = open ? r[open] : null;
  return (
    <div className={cardClass} data-testid="kept-rework">
      <h3 className="text-sm font-medium text-fg-muted">Reverted or fixed within 21 days</h3>
      <p className="mt-1 text-sm text-fg" data-testid="rework-text">
        {r.text}
      </p>
      <div className="mt-2 divide-y divide-line">
        <Count side={r.people} who="People" open={open === "people"} onOpen={() => setOpen(open === "people" ? null : "people")} />
        <Count side={r.coderhelm} who="CoderHelm" open={open === "coderhelm"} onOpen={() => setOpen(open === "coderhelm" ? null : "coderhelm")} />
      </div>
      {side && (
        <div className="mt-2 rounded-md border border-line bg-canvas px-2.5 py-1.5" data-testid="rework-list">
          <PrList prs={side.prs} meta={undoneWords} label={`Reverted or fixed, ${open === "people" ? "by people" : "by CoderHelm"}`} more={Math.max(0, side.undone - side.prs.length)} testId="rework-prs" />
        </div>
      )}
      <p className="mt-2 text-xs text-fg-muted">
        {dayWords(r.from)} to {dayWords(r.to)}. A fix is a later pull request whose title says it fixes something and that names this one or its ticket.
      </p>
    </div>
  );
}

function SpeedRow({ who, s, max, color, days }: { who: string; s: KeptSpeedSide | null; max: number; color: string; days: number }) {
  if (!s || s.half_secs == null) {
    return (
      <div className="py-2 text-sm">
        <p className="text-fg-secondary">{who}</p>
        <p className="text-xs text-fg-muted">Too few merged to say.</p>
      </div>
    );
  }
  const first = s.first_review_secs ?? null;
  // The lighter part of the bar: the wait for a person's first review, never wider than the bar itself.
  const lighter = first != null ? Math.min(first, s.half_secs) : null;
  return (
    <div className="py-2" data-testid={`speed-${who === "People" ? "people" : "coderhelm"}`}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-fg-secondary">{who}</span>
        <span className="tabular-nums text-fg">{durWords(s.half_secs)}</span>
      </div>
      <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-hover" style={{ width: `${Math.max(6, (s.half_secs / max) * 100)}%` }} aria-hidden="true">
        {lighter != null && <span className="h-full border-r-2 border-surface" style={{ width: `max(10px, ${(lighter / s.half_secs) * 100}%)`, background: color, opacity: 0.4 }} data-testid="speed-first" />}
        <span className="h-full flex-1" style={{ background: color }} />
      </div>
      <div className="mt-1 space-y-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="speed-words">
        <p>
          Usually merged within <span className="text-fg-secondary">{durWords(s.half_secs)}</span> (the middle pull request). Most (9 in 10) within {durWords(s.p90_secs)}.
        </p>
        <p>
          {first != null
            ? `First review by a person: usually within ${durWords(first)} (the lighter part of the bar).`
            : s.first_review_of != null
              ? "Too few were reviewed by a person to say how long that takes."
              : ""}
        </p>
        <p>
          Out of {s.merged} merged in the last {days} days.
        </p>
      </div>
    </div>
  );
}

function Speed({ s }: { s: NonNullable<OverviewKept["speed"]> }) {
  const max = Math.max(s.people?.half_secs ?? 0, s.coderhelm?.half_secs ?? 0, 1);
  return (
    <div className={cardClass} data-testid="kept-speed">
      <h3 className="text-sm font-medium text-fg-muted">From ready for review to merged</h3>
      <div className="mt-1 divide-y divide-line">
        <SpeedRow who="People" s={s.people} max={max} color={SERIES.first} days={s.days} />
        <SpeedRow who="CoderHelm" s={s.coderhelm} max={max} color={SERIES.second} days={s.days} />
      </div>
    </div>
  );
}

export function Kept({ o }: { o: PrsOverview }) {
  const k = o.kept;
  if (!k) return null;
  const tone = k.tone ? TONE[k.tone] : null;
  return (
    <section aria-labelledby="kept-title" data-testid="overview-kept">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <SectionHeading id="kept-title">Merged and kept</SectionHeading>
        <details className="group text-xs text-fg-muted" data-testid="kept-what">
          <summary className={`cursor-pointer list-none underline decoration-line-emphasis underline-offset-2 hover:text-fg ${focusRing}`}>What counts</summary>
          <p className="mt-1 max-w-prose text-fg-secondary" data-testid="kept-text">
            {k.avg != null ? `${k.text} ` : `Merged and not reverted or fixed within ${k.window_days} days, the average of the last 4 weeks that have settled. `}
            Reverts and dependency bots are left out.
          </p>
        </details>
      </div>
      <div className={`${cardClass} mt-3`}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            {k.avg != null && (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-4xl font-semibold tabular-nums text-fg-strong" data-testid="kept-number">
                  {num(k.avg)}
                </span>
                <span className="text-base text-fg-secondary">pull requests a week, merged and kept</span>
              </p>
            )}
            {k.avg == null && (
              <p className="max-w-prose text-sm text-fg-secondary" data-testid="kept-empty">
                {k.text}
              </p>
            )}
            {k.change && (
              <p className="mt-1 text-sm text-fg" data-testid="kept-change">
                {k.change}
              </p>
            )}
            {k.ai && (
              <p className="mt-1 text-sm text-fg" data-testid="kept-ai">
                <span className="mr-1.5 inline-block h-2 w-2 align-middle" style={{ background: SERIES.second }} aria-hidden="true" />
                {k.ai.text}
              </p>
            )}
          </div>
          {tone && (
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${tone.cls}`} data-testid="kept-tone">
              {tone.words}
            </span>
          )}
        </div>
        <WeeklyChart k={k} />
      </div>
      {(k.rework || k.speed) && (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          {k.rework && <Rework r={k.rework} />}
          {k.speed && <Speed s={k.speed} />}
        </div>
      )}
      {k.detail && (
        <div className="mt-3 space-y-0.5 text-xs text-fg-muted" data-testid="kept-detail">
          {k.detail.split(/(?<=\.) (?=[A-Z0-9])/).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
    </section>
  );
}
