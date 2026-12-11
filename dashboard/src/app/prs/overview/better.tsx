"use client";

// Is it getting better: the merge rate (one definition, `common::merge_rate`),
// how fast pull requests merge, and whether open ones pile up. A sentence
// each, the server's; the small charts only show the same numbers. Every
// number that stands for pull requests opens them: a list in the app, or
// each one on GitHub.

import Link from "next/link";
import { useState } from "react";
import type { ClosedPr, MergedPr, OverviewMergeRate, PrsOverview, TrendTone } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { dayWords, PrList, Tip, useWidth } from "./bits";
import { durWords, fateCounts, listHref, pct, type Scope } from "./model";

const TONE: Record<TrendTone, { words: string; cls: string }> = {
  better: { words: "Better", cls: "border-good-line bg-good-soft text-good" },
  worse: { words: "Worse", cls: "border-warn-line bg-warn-soft text-warn" },
  same: { words: "About the same", cls: "border-line-strong bg-hover text-fg-secondary" },
};

function ToneChip({ tone }: { tone: TrendTone }) {
  const t = TONE[tone] ?? TONE.same;
  return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${t.cls}`}>{t.words}</span>;
}

function Card({ title, tone, children, testId }: { title: string; tone?: TrendTone | null; children: React.ReactNode; testId: string }) {
  return (
    <div className={`${cardClass} flex min-w-0 flex-col [overflow-wrap:anywhere]`} data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-fg-muted">{title}</h3>
        {tone && <ToneChip tone={tone} />}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function rateTone(r: OverviewMergeRate): TrendTone | null {
  const a = r.now.rate;
  const b = r.before.rate;
  if (a == null || b == null) return null;
  if (Math.round(a * 100) === Math.round(b * 100) || Math.abs(a - b) < 0.03) return "same";
  return a > b ? "better" : "worse";
}

const FATE_RULE: Record<string, string> = {
  dropped: "Closed without merging while people were still working on it.",
  cleaned_up: "Closed after nobody had touched it for two weeks or more, or by the stale clean-up.",
  replaced: "Closed because the same work merged through another pull request.",
};

function ClosedList({ prs }: { prs: ClosedPr[] }) {
  if (!prs.length) return <p className="mt-2 text-xs text-fg-muted">None in the last 30 days.</p>;
  return (
    <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto" data-testid="closed-list">
      {prs.map((p) => (
        <li key={p.key} className="py-1.5 text-xs">
          <a href={p.url} target="_blank" rel="noreferrer" className={`font-medium text-fg [overflow-wrap:anywhere] hover:underline ${focusRing}`}>
            {p.title}
          </a>
          <p className="text-fg-muted [overflow-wrap:anywhere]">
            {p.key}
            {p.author_type === "coderhelm" ? " · by CoderHelm" : ""} · {p.why}
            {p.by && (
              <>
                {" "}
                (
                <a href={p.by.url} target="_blank" rel="noreferrer" className={`underline decoration-line-emphasis underline-offset-2 hover:text-fg ${focusRing}`}>
                  #{p.by.number}
                </a>
                )
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

const FATE_WORDS: Record<string, (n: number) => string> = {
  dropped: (n) => `${n} ${n === 1 ? "was" : "were"} dropped`,
  cleaned_up: (n) => `${n} old ${n === 1 ? "one was" : "ones were"} cleaned up`,
  replaced: (n) => `${n} ${n === 1 ? "was" : "were"} replaced by another pull request`,
};

/** A count inside the sentence that opens its pull requests below the cards. */
function CountLink({ n, words, fate, open, onOpen }: { n: number; words: string; fate: string; open: string | null; onOpen: (f: string | null) => void }) {
  return (
    <button
      type="button"
      aria-expanded={open === fate}
      aria-controls="closed-panel"
      onClick={() => onOpen(open === fate ? null : fate)}
      className={`font-medium underline decoration-line-emphasis underline-offset-2 hover:decoration-fg ${open === fate ? "text-fg decoration-fg" : "text-fg"} ${focusRing}`}
      data-testid={`fate-${fate}`}
    >
      {words.replace(/^\d+/, String(n))}
    </button>
  );
}

function burstWords(b: { count: number; at: string }): string {
  const d = new Date(b.at);
  const day = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${b.count} closed in one hour${day ? ` on ${day}` : ""}: one clean-up, not a trend.`;
}

/** The merge rate and its one-line comparison, what it leaves out as chips (each opens its pull requests below the cards), merges a week, and people's beside CoderHelm's. */
function MergeRate({ r, open, onOpen }: { r: OverviewMergeRate; open: string | null; onOpen: (f: string | null) => void }) {
  const counts = fateCounts(r.now);
  // An older server sends no merged list: the count stays plain text.
  const merged = r.merged_prs?.length ? r.now.merged : 0;
  return (
    <Card title={`Merge rate, last ${r.days} days`} tone={rateTone(r)} testId="better-rate">
      {r.now.rate != null && (
        <p className="text-3xl font-semibold tabular-nums text-fg-strong" data-testid="rate-number">
          {pct(r.now.rate)}
        </p>
      )}
      <p className="mt-1 text-sm text-fg" data-testid="rate-text">
        {r.text}
      </p>
      {(merged > 0 || counts.length > 0) && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="rate-rest">
          {merged > 0 && (
            <>
              <CountLink n={r.now.merged} words={`${r.now.merged} merged`} fate="merged" open={open} onOpen={onOpen} />
              {counts.length ? ", " : "."}
            </>
          )}
          {counts.map((c, i) => (
            <span key={c.fate}>
              <CountLink n={c.n} words={FATE_WORDS[c.fate](c.n)} fate={c.fate} open={open} onOpen={onOpen} />
              {c.fate === "dropped" ? ` (${r.before.dropped} before)` : ""}
              {i === counts.length - 1 ? "." : i === counts.length - 2 ? " and " : ", "}
            </span>
          ))}
        </p>
      )}
      {r.burst && (
        <p className="mt-2 text-xs text-fg-muted" data-testid="rate-burst">
          {burstWords(r.burst)}
        </p>
      )}
      {r.split && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="rate-split">
          {r.split}
        </p>
      )}
    </Card>
  );
}

function monthWords(label: string): string {
  return label === "Last 30 days" ? "the last 30 days" : label;
}

/** How fast half of pull requests merge, month by month; each month opens its slowest. */
function Speed({ s }: { s: NonNullable<PrsOverview["better"]["speed"]> }) {
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(...s.series.map((x) => x.secs), 1);
  const last = s.series[s.series.length - 1];
  const lastPrs = !!last?.prs?.length;
  return (
    <Card title="How fast pull requests merge" tone={s.tone} testId="better-speed">
      <p className="text-sm text-fg" data-testid="speed-text">
        {s.text}
      </p>
      {s.series.length > 1 && (
        <ul className="mt-3 space-y-0.5" aria-label="Half merge within, by month">
          {s.series.map((x, i) => {
            const now = i === s.series.length - 1;
            const has = !!x.prs?.length;
            const isOpen = open === x.label;
            const row = (
              <>
                <span className={now ? "text-fg" : "text-fg-muted"}>{x.label}</span>
                <span className="h-2 rounded-full bg-hover">
                  <span className={`block h-2 rounded-full ${now ? "bg-accent-solid" : "bg-line-emphasis"}`} style={{ width: `${Math.max(3, (x.secs / max) * 100)}%` }} />
                </span>
                <span className="text-right tabular-nums text-fg-secondary">{durWords(x.secs)}</span>
              </>
            );
            return (
              <li key={x.label}>
                {has ? (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : x.label)}
                    className={`grid w-full grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 rounded px-1 py-1 text-left text-xs hover:bg-hover ${isOpen ? "bg-hover" : ""} ${focusRing}`}
                    aria-label={`${x.label}: half merged within ${durWords(x.secs)}, ${x.merged} merged. Show the slowest`}
                    data-testid="speed-month"
                  >
                    {row}
                  </button>
                ) : (
                  <div className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 px-1 py-1 text-xs">{row}</div>
                )}
                {isOpen && x.prs && (
                  <div className="mb-2 mt-1 rounded-md border border-line bg-canvas px-2.5 py-1.5">
                    <p className="text-xs text-fg-muted">
                      {x.merged} merged in {monthWords(x.label)}. The slowest {x.prs.length === 1 ? "one" : x.prs.length}, from ready for review to merged:
                    </p>
                    <PrList prs={x.prs} meta={(p: MergedPr) => durWords(p.secs)} label={`Slowest merged in ${monthWords(x.label)}`} testId="speed-prs" />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lastPrs && open == null && (
        <p className="mt-2 text-xs text-fg-muted">Open a month to see its slowest pull requests.</p>
      )}
    </Card>
  );
}

/** The sentence's first part ("46 are open") as the link to the open list. */
function OpenText({ text, href }: { text: string; href: string }) {
  const m = /^(\d+ (?:is|are) open)(.*)$/.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      <Link href={href} className={`font-medium text-fg underline decoration-line-emphasis underline-offset-2 hover:decoration-fg ${focusRing}`} data-testid="open-link">
        {m[1]}
      </Link>
      {m[2]}
    </>
  );
}

const PH = 132;
const TOP = 22;
const BOTTOM = 24;
const SIDE = 14;

/** How many were open, week by week: a small line chart, each week named on hover and focus, and opening who was open then. */
function Pile({ p, scope }: { p: NonNullable<PrsOverview["better"]["open"]>; scope: Scope }) {
  const [ref, width] = useWidth(320);
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const s = p.series;
  const n = s.length;
  const max = Math.max(...s.map((x) => x.open), 1);
  const plot = Math.max(80, width - SIDE * 2);
  const x = (i: number) => SIDE + (n > 1 ? (i / (n - 1)) * plot : plot / 2);
  const y = (v: number) => TOP + (1 - v / (max * 1.1)) * (PH - TOP - BOTTOM);
  const base = y(0);
  const line = s.map((v, i) => `${x(i)},${y(v.open)}`).join(" ");
  const area = n > 1 ? `M${x(0)},${base} L${s.map((v, i) => `${x(i)},${y(v.open)}`).join(" L")} L${x(n - 1)},${base} Z` : "";
  const ticks = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1];
  const has = s.some((w) => w.prs?.length);
  const words = (i: number) => `Week of ${dayWords(s[i].day)}: ${s[i].open} open`;
  const href = listHref(scope);
  const shown = picked ?? null;
  const step = n > 1 ? plot / (n - 1) : plot;
  return (
    <Card title="Open pull requests" tone={p.tone} testId="better-open">
      <p className="text-sm text-fg" data-testid="open-text">
        <OpenText text={p.text} href={href} />
      </p>
      {n > 1 && (
        <div className="relative mt-3" ref={ref}>
          <svg width={width} height={PH} className="block overflow-visible" role="group" aria-label={`Open pull requests each week for ${p.weeks} weeks`} data-testid="open-chart" onMouseLeave={() => setHover(null)}>
            <line x1={SIDE} x2={SIDE + plot} y1={base} y2={base} className="stroke-line-strong" strokeWidth={1} />
            <line x1={SIDE} x2={SIDE + plot} y1={y(max)} y2={y(max)} className="stroke-line" strokeDasharray="3 3" strokeWidth={1} />
            <path d={area} className="fill-accent-solid" fillOpacity={0.08} />
            <polyline points={line} fill="none" className="stroke-accent-solid" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {[0, n - 1].map((i) => (
              <g key={i} data-testid="open-end">
                <circle cx={x(i)} cy={y(s[i].open)} r={3.5} className="fill-accent-solid stroke-surface" strokeWidth={1.5} />
                <text x={x(i)} y={y(s[i].open) - 8} textAnchor={i === 0 ? "start" : "end"} className="fill-fg text-xs font-medium tabular-nums">
                  {s[i].open}
                </text>
              </g>
            ))}
            {ticks.map((i) => (
              <text key={i} x={x(i)} y={PH - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-fg-subtle text-xs" data-testid="open-tick">
                {dayWords(s[i].day)}
              </text>
            ))}
            {hover != null && <line x1={x(hover)} x2={x(hover)} y1={TOP - 6} y2={base} className="stroke-line-strong" strokeWidth={1} />}
            {hover != null && hover !== 0 && hover !== n - 1 && <circle cx={x(hover)} cy={y(s[hover].open)} r={3} className="fill-accent-solid" />}
            {s.map((w, i) => {
              const canOpen = !!w.prs?.length;
              return (
                <rect
                  key={w.day}
                  x={x(i) - step / 2}
                  y={0}
                  width={step}
                  height={PH - BOTTOM + 4}
                  fill="transparent"
                  tabIndex={0}
                  role={canOpen ? "button" : "img"}
                  aria-label={canOpen ? `${words(i)}. Show who was open` : words(i)}
                  aria-pressed={canOpen ? picked === i : undefined}
                  className={`outline-none focus-visible:fill-hover ${canOpen ? "cursor-pointer" : ""}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onClick={() => canOpen && setPicked(picked === i ? null : i)}
                  onKeyDown={(e) => {
                    if (canOpen && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setPicked(picked === i ? null : i);
                    }
                  }}
                  data-testid="open-week"
                />
              );
            })}
          </svg>
          {hover != null && (
            <Tip x={x(hover)} y={y(s[hover].open) + 12} width={width} testId="open-tip">
              <p className="font-medium text-fg">{words(hover)}</p>
              {s[hover].prs?.length ? <p className="text-fg-muted">Click to see who was open</p> : null}
            </Tip>
          )}
        </div>
      )}
      {shown != null && s[shown]?.prs && (
        <div className="mt-2 rounded-md border border-line bg-canvas px-2.5 py-1.5" data-testid="open-week-panel">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-fg-muted">
              {s[shown].open} open in the week of {dayWords(s[shown].day)}, the oldest first:
            </p>
            <button type="button" onClick={() => setPicked(null)} className={`shrink-0 text-xs text-fg-muted hover:text-fg ${focusRing}`}>
              Close
            </button>
          </div>
          <PrList
            prs={s[shown].prs!}
            meta={(q) => `${durWords(q.open_secs)} open${q.still_open ? "" : ", closed since"}`}
            label={`Open in the week of ${dayWords(s[shown].day)}`}
            more={s[shown].more}
            testId="open-week-prs"
          />
        </div>
      )}
      {n > 1 && has && shown == null && <p className="mt-1 text-xs text-fg-muted">Pick a week to see who was open.</p>}
    </Card>
  );
}

export function Better({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const b = o.better;
  const [open, setOpen] = useState<string | null>(null);
  if (!b.rate && !b.speed && !b.open) return null;
  return (
    <section aria-labelledby="better-title" data-testid="overview-better">
      <SectionHeading id="better-title">Is it getting better</SectionHeading>
      <div className="mt-3 grid items-start gap-4 lg:grid-cols-3">
        {b.rate && <MergeRate r={b.rate} open={open} onOpen={setOpen} />}
        {b.speed && <Speed s={b.speed} />}
        {b.open && <Pile p={b.open} scope={scope} />}
      </div>
      {b.rate && open && (
        <div id="closed-panel" className={`${cardClass} mt-4`} data-testid={`fate-list-${open}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm text-fg-secondary">
              {open === "merged"
                ? `Merged in the last ${b.rate.days} days, the newest first${(b.rate.merged_prs?.length ?? 0) < b.rate.now.merged ? `: the ${b.rate.merged_prs?.length} newest of ${b.rate.now.merged}` : ""}.`
                : FATE_RULE[open]}
            </p>
            <button type="button" onClick={() => setOpen(null)} className={`text-xs text-fg-muted hover:text-fg ${focusRing}`}>
              Close
            </button>
          </div>
          {open === "merged" ? (
            <div className="mt-2 max-h-72 overflow-y-auto">
              <PrList prs={b.rate.merged_prs ?? []} meta={(p) => (p.secs != null ? durWords(p.secs) : "")} label="Merged" testId="merged-list" />
            </div>
          ) : (
            <ClosedList prs={b.rate.closed.filter((c) => c.fate === open)} />
          )}
        </div>
      )}
    </section>
  );
}
