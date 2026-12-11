"use client";

// Is it getting better: the merge rate (one definition, `common::merge_rate`),
// how fast pull requests merge, and whether open ones pile up. A sentence
// each, the server's; the small charts only show the same numbers.

import { useState } from "react";
import type { ClosedPr, OverviewMergeRate, PrsOverview, TrendTone } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { durWords, fateCounts, pct } from "./model";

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
      <div className="mt-2 flex-1">{children}</div>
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

function burstWords(b: { count: number; at: string }): string {
  const d = new Date(b.at);
  const day = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${b.count} closed in one hour${day ? ` on ${day}` : ""}: one clean-up, not a trend.`;
}

/** The merge rate and its one-line comparison, what it leaves out as chips (each opens its pull requests below the cards), merges a week, and people's beside CoderHelm's. */
function MergeRate({ r, open, onOpen }: { r: OverviewMergeRate; open: string | null; onOpen: (f: string | null) => void }) {
  const counts = fateCounts(r.now);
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
      {r.rest && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="rate-rest">
          {r.rest}
        </p>
      )}
      {counts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Closed without merging: open the list">
          {counts.map((c) => (
            <button
              key={c.fate}
              type="button"
              aria-expanded={open === c.fate}
              aria-controls="closed-panel"
              onClick={() => onOpen(open === c.fate ? null : c.fate)}
              className={`rounded-md border px-2 py-1 text-xs ${open === c.fate ? "border-line-emphasis bg-hover text-fg" : "border-line-strong text-fg-secondary hover:bg-hover"} ${focusRing}`}
              data-testid={`fate-${c.fate}`}
            >
              <span className="tabular-nums">{c.n}</span> {c.words}
            </button>
          ))}
        </div>
      )}
      {r.burst && (
        <p className="mt-2 text-xs text-fg-muted" data-testid="rate-burst">
          {burstWords(r.burst)}
        </p>
      )}
      {r.weekly && (
        <p className="mt-2 text-sm text-fg-secondary" data-testid="rate-weekly">
          {r.weekly}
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

/** How fast half of pull requests merge, month by month. */
function Speed({ s }: { s: NonNullable<PrsOverview["better"]["speed"]> }) {
  const max = Math.max(...s.series.map((x) => x.secs), 1);
  return (
    <Card title="How fast pull requests merge" tone={s.tone} testId="better-speed">
      <p className="text-sm text-fg" data-testid="speed-text">
        {s.text}
      </p>
      {s.series.length > 1 && (
        <ul className="mt-3 space-y-1" aria-label="Half merge within, by month">
          {s.series.map((x, i) => (
            <li key={x.label} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 text-xs">
              <span className={i === s.series.length - 1 ? "text-fg" : "text-fg-muted"}>{x.label}</span>
              <span className="h-2 rounded-full bg-hover">
                <span className={`block h-2 rounded-full ${i === s.series.length - 1 ? "bg-accent-solid" : "bg-line-emphasis"}`} style={{ width: `${Math.max(3, (x.secs / max) * 100)}%` }} />
              </span>
              <span className="text-right tabular-nums text-fg-secondary">{durWords(x.secs)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** How many were open, week by week. */
function Pile({ p }: { p: NonNullable<PrsOverview["better"]["open"]> }) {
  const w = 240;
  const h = 56;
  const max = Math.max(...p.series.map((x) => x.open), 1);
  const pts = p.series.map((x, i) => [p.series.length > 1 ? (i / (p.series.length - 1)) * w : w / 2, h - 4 - (x.open / max) * (h - 8)] as const);
  return (
    <Card title="Open pull requests" tone={p.tone} testId="better-open">
      <p className="text-sm text-fg" data-testid="open-text">
        {p.text}
      </p>
      {pts.length > 1 && (
        <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-14 w-full" preserveAspectRatio="none" role="img" aria-label={`Open each week for ${p.weeks} weeks: ${p.series.map((x) => x.open).join(", ")}`}>
          <polyline points={pts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" className="stroke-accent-solid" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </Card>
  );
}

export function Better({ o }: { o: PrsOverview }) {
  const b = o.better;
  const [open, setOpen] = useState<string | null>(null);
  if (!b.rate && !b.speed && !b.open) return null;
  return (
    <section aria-labelledby="better-title" data-testid="overview-better">
      <SectionHeading id="better-title">Is it getting better</SectionHeading>
      <div className="mt-3 grid items-stretch gap-4 lg:grid-cols-3">
        {b.rate && <MergeRate r={b.rate} open={open} onOpen={setOpen} />}
        {b.speed && <Speed s={b.speed} />}
        {b.open && <Pile p={b.open} />}
      </div>
      {b.rate && open && (
        <div id="closed-panel" className={`${cardClass} mt-4`} data-testid={`fate-list-${open}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm text-fg-secondary">{FATE_RULE[open]}</p>
            <button type="button" onClick={() => setOpen(null)} className={`text-xs text-fg-muted hover:text-fg ${focusRing}`}>
              Close
            </button>
          </div>
          <ClosedList prs={b.rate.closed.filter((c) => c.fate === open)} />
        </div>
      )}
    </section>
  );
}
