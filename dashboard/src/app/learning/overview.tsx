"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  api,
  type Learning,
  type LearningChange,
  type LearningCost,
  type LearningOutcome,
  type LearningWeek,
  type OutcomeLesson,
  type StrategyBoard,
  type StrategyRow,
} from "@/lib/api";
import { prUrl } from "@/lib/links";
import { Callout } from "@/components/callout";
import { InlineCode } from "@/components/inline-code";
import { DataTable, type Column } from "@/components/data-table";
import { Segmented } from "@/components/segmented";
import { StatusPill } from "@/components/status-pill";
import { cardClass, Section } from "@/components/page";
import { focusRing } from "@/components/ui";
import { ChevronRightIcon } from "@/components/icons";
import { CHART, TOKENS } from "@/lib/tokens";
import { tokenCount, tokenShort } from "@/lib/token-count";
import { agentLabel, changeSentence, repoShortNames } from "./words";

// The Learning page's overview: is CoderHelm getting better at the team's
// work, at what, what it learned from the team (with the pull requests that
// taught it), what it is trying now and whether that worked, and what it
// costs. Every figure is a count of what people and CI did; the words a
// lead reads come first and the numbers behind them are one hover away.

/** Every agent, in the order a lead looks for them. */
export const AGENT_ORDER = ["reviewer", "coder", "planner", "feedback", "plan_chat", "alert_fix", "security_fix"] as const;

/** What each agent's "landed well" means, in one line. */
const LANDED: Record<string, string> = {
  reviewer: "review comments your team acted on, against ones dismissed or proven missed",
  coder: "pull requests that merged and stayed, against ones closed or reverted",
  planner: "plans whose pull requests merged and stayed, against plans redone or rejected",
  feedback: "follow-up changes that merged and stayed, against ones closed or reverted",
  plan_chat: "answers people acted on or rated up, against ones rated down",
  alert_fix: "alert and log fixes that merged and stayed, against ones closed or reverted",
  security_fix: "security fixes that merged and stayed, against ones closed or reverted",
};

const SERIES = [TOKENS["chart-1"], TOKENS["chart-2"], TOKENS["chart-3"], TOKENS["chart-4"], TOKENS["chart-5"]];
/** A week needs this many outcomes for its point to be drawn; fewer is noise. */
export const MIN_WEEK = 5;
const MAX_REPOS = 4;

const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const usd = (v: number) => (v >= 100 ? `$${Math.round(v).toLocaleString()}` : `$${v.toFixed(2)}`);
const day = (at: string) => {
  const d = new Date(at.length === 10 ? `${at}T00:00:00Z` : at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
};
export function rangeWords(days: number): string {
  if (days >= 400) return "everything recorded";
  if (days >= 360) return "the last year";
  if (days >= 175) return "the last 6 months";
  return `the last ${days} days`;
}

// ── Verdicts ───────────────────────────────────────────────────────────────

const VERDICT: Record<string, { label: string; tone: "success" | "error" | "neutral" | "info" }> = {
  better: { label: "Better", tone: "success" },
  worse: { label: "Worse", tone: "error" },
  steady: { label: "No clear change", tone: "neutral" },
  too_early: { label: "Too early to say", tone: "info" },
};

function VerdictPill({ verdict }: { verdict: string }) {
  const v = VERDICT[verdict] ?? VERDICT.too_early;
  return <StatusPill tone={v.tone}>{v.label}</StatusPill>;
}

const signed = (t: LearningOutcome["now"]) => t.good + t.bad;

/** "up from 55%", "down from 70%", "the same as before", or nothing to compare with. */
export function compareWords(o: LearningOutcome): string {
  const a = o.now.landed_well;
  const b = o.before.landed_well;
  if (a == null) return "";
  if (b == null) return "nothing to compare with before";
  const d = Math.round(a * 100) - Math.round(b * 100);
  if (d === 0) return `the same as before (${pct(b)})`;
  return `${d > 0 ? "up" : "down"} from ${pct(b)}`;
}

/** Why a verdict is "too early", in one line: what is missing and since when it is counted. */
export function tooEarlyWords(o: LearningOutcome | undefined, min: number): string {
  const n = o ? signed(o.now) : 0;
  const b = o ? signed(o.before) : 0;
  if (!o || n + b === 0) return "Nothing recorded yet. Outcomes appear as its work merges, closes, is reverted or is rated.";
  const since = o.first_at ? ` since ${day(o.first_at)}` : "";
  if (n < min) return `${plural(n + b, "outcome")}${since}; a verdict needs ${min} this period and ${min} the period before.`;
  return `${plural(b, "outcome")} the period before; a verdict needs ${min} on each side.`;
}

// ── Headline and agents ────────────────────────────────────────────────────

function Headline({ data }: { data: Learning }) {
  const all = data.outcomes?.find((o) => o.agent === "all");
  const words = rangeWords(data.days);
  if (!all || signed(all.now) === 0) {
    return (
      <div className={cardClass} data-testid="learning-headline">
        <p className="text-base text-fg">Nothing to judge yet in {words}.</p>
        <p className="mt-1 text-sm text-fg-muted">
          CoderHelm counts what your team does with its work: review comments acted on or dismissed, pull requests merged, kept, closed or reverted. The first figures appear after its first pull request closes or its first review is answered.
        </p>
      </div>
    );
  }
  const cmp = compareWords(all);
  return (
    <div className={cardClass} data-testid="learning-headline">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 text-lg font-semibold text-fg [overflow-wrap:anywhere]">
          <span className="tabular-nums">{pct(all.now.landed_well)}</span> of CoderHelm&apos;s work landed well in {words}
          {cmp ? <span className="font-normal text-fg-muted">, {cmp}</span> : null}.
        </p>
        <VerdictPill verdict={all.verdict} />
      </div>
      <p className="mt-2 text-sm text-fg-muted" title={`${all.now.good} landed well, ${all.now.bad} landed badly, ${all.now.neutral} said neither way. The period before: ${all.before.good} well, ${all.before.bad} badly.`}>
        {plural(all.now.good, "outcome")} landed well and {all.now.bad.toLocaleString()} badly.
        {all.verdict === "too_early" ? ` ${tooEarlyWords(all, data.verdict_min ?? 20)}` : ""}
      </p>
      <details className="group mt-1 text-xs text-fg-muted" data-testid="what-counts">
        <summary className={`inline-flex cursor-pointer list-none items-center gap-1 rounded hover:text-fg [&::-webkit-details-marker]:hidden ${focusRing}`}>
          <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">
            <ChevronRightIcon />
          </span>
          What counts
        </summary>
        <p className="mt-1">
          Landed well means your team kept it: a review comment acted on, a pull request merged and still in place, a thumbs up. Landed badly means a comment dismissed, a pull request closed or reverted, a thumbs down. Outcomes that say neither, such as a comment left open, are not counted.
        </p>
      </details>
    </div>
  );
}

function AgentCard({ agent, o, min }: { agent: string; o: LearningOutcome | undefined; min: number }) {
  const has = !!o && signed(o.now) > 0;
  return (
    <li className={`${cardClass} flex flex-col gap-2`} data-testid={`agent-${agent}`}>
      <h3 className="min-w-0 text-sm font-medium text-fg">{agentLabel(agent)}</h3>
      <div>
        <VerdictPill verdict={o?.verdict ?? "too_early"} />
      </div>
      {has ? (
        <>
          <p
            className={`text-2xl font-semibold tabular-nums tracking-tight ${o!.verdict === "too_early" ? "text-fg-muted" : "text-fg"}`}
            title={`${o!.now.good} of ${signed(o!.now)} landed well; the period before ${o!.before.good} of ${signed(o!.before)}`}
          >
            {pct(o!.now.landed_well)}
          </p>
          <p className="-mt-1 text-sm text-fg-muted">{compareWords(o!)}</p>
          <p className="text-xs text-fg-muted">
            {o!.now.good} of {signed(o!.now)}: {LANDED[agent] ?? "outcomes that landed well"}.
          </p>
        </>
      ) : null}
      {(!has || o!.verdict === "too_early") && <p className="text-xs text-fg-muted">{tooEarlyWords(o, min)}</p>}
    </li>
  );
}

// ── Weekly chart ───────────────────────────────────────────────────────────

interface WeekRow {
  week: string;
  [series: string]: string | number | null;
}

/** Per week, the share that landed well for each agent (or the busiest repositories); weeks under {@link MIN_WEEK} are left out. */
export function weeklySeries(weekly: LearningWeek[], by: "agent" | "repo", markerWeeks: string[]) {
  const volume = new Map<string, number>();
  for (const w of weekly) volume.set(w[by], (volume.get(w[by]) ?? 0) + w.good + w.bad);
  const ranked = [...volume.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const keep = by === "agent" ? new Set(ranked) : new Set(ranked.slice(0, MAX_REPOS));
  const short = repoShortNames(ranked);
  const name = (k: string) => (keep.has(k) ? (by === "agent" ? agentLabel(k) : short(k)) : "Other repositories");
  const names = [...new Set(ranked.map(name))];
  const weeks = new Map<string, Map<string, { good: number; bad: number }>>();
  for (const w of weekly) {
    const m = weeks.get(w.week) ?? new Map();
    const t = m.get(name(w[by])) ?? { good: 0, bad: 0 };
    t.good += w.good;
    t.bad += w.bad;
    m.set(name(w[by]), t);
    weeks.set(w.week, m);
  }
  for (const wk of markerWeeks) if (!weeks.has(wk)) weeks.set(wk, new Map());
  const counts = new Map<string, Map<string, { good: number; bad: number }>>(weeks);
  const rows: WeekRow[] = [...weeks.keys()]
    .sort()
    .map((week) => {
      const row: WeekRow = { week };
      for (const n of names) {
        const t = weeks.get(week)?.get(n);
        const total = t ? t.good + t.bad : 0;
        row[n] = t && total >= MIN_WEEK ? Math.round((t.good / total) * 100) : null;
      }
      return row;
    });
  return { rows, names, counts };
}

/** The Monday (UTC) of a time's week, as the server keys weeks. */
export function weekOf(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const back = (d.getUTCDay() + 6) % 7;
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back));
  return m.toISOString().slice(0, 10);
}

function WeekTip({
  active,
  payload,
  label,
  counts,
  changes,
}: {
  active?: boolean;
  payload?: { name: string; value: number | null; color: string }[];
  label?: string;
  counts: Map<string, Map<string, { good: number; bad: number }>>;
  changes: Map<string, LearningChange[]>;
}) {
  if (!active || !label) return null;
  const went = changes.get(label) ?? [];
  return (
    <div className="max-w-xs rounded-lg border border-line bg-canvas/95 px-3 py-2 shadow-popover">
      <p className="mb-1 text-xs text-fg-muted">Week of {day(label)}</p>
      {(payload ?? []).map((p) => {
        const t = counts.get(label)?.get(p.name);
        return (
          <div key={p.name} className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            <span className="text-fg-muted">{p.name}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums text-fg">
              {p.value == null ? (t && t.good + t.bad > 0 ? `${t.good + t.bad} outcomes, too few` : "none") : `${p.value}% (${t?.good ?? 0} of ${(t?.good ?? 0) + (t?.bad ?? 0)})`}
            </span>
          </div>
        );
      })}
      {went.length > 0 && (
        <div className="mt-2 border-t border-line pt-2 text-xs text-fg-muted">
          <p className="font-medium text-fg">{plural(went.length, "change")} went live</p>
          {went.slice(0, 3).map((c) => (
            <p key={c.id} className="[overflow-wrap:anywhere]">
              {changeSentence(c).now}
            </p>
          ))}
          {went.length > 3 && <p>and {went.length - 3} more</p>}
        </div>
      )}
    </div>
  );
}

const axis = { stroke: "transparent", tick: { fill: CHART.tick, fontSize: CHART.fontSize }, tickLine: false, axisLine: false };

function WeeklyChart({ data }: { data: Learning }) {
  const [by, setBy] = useState<"agent" | "repo">("agent");
  const [showTable, setShowTable] = useState(false);
  const weekly = useMemo(() => data.weekly ?? [], [data.weekly]);
  const firstWeek = useMemo(() => weekly.map((w) => w.week).sort()[0] ?? "", [weekly]);
  const changesByWeek = useMemo(() => {
    const m = new Map<string, LearningChange[]>();
    for (const c of data.changes) {
      const wk = weekOf(c.at);
      if (!wk || (firstWeek && wk < firstWeek)) continue;
      m.set(wk, [...(m.get(wk) ?? []), c]);
    }
    return m;
  }, [data.changes, firstWeek]);
  const { rows, names: all, counts } = useMemo(() => weeklySeries(weekly, by, firstWeek ? [...changesByWeek.keys()] : []), [weekly, by, changesByWeek, firstWeek]);
  // A series with no week of enough outcomes has nothing to draw: it is
  // named below the chart instead of sitting in the legend with no line.
  const names = all.filter((n) => rows.some((r) => r[n] != null));
  const thin = all.filter((n) => !names.includes(n));
  const title = "Share that landed well, by week";
  return (
    <div className={cardClass}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-fg">{title}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Show by"
            options={[
              { value: "agent", label: "By agent" },
              { value: "repo", label: "By repository" },
            ]}
            value={by}
            onChange={setBy}
          />
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-label={`${showTable ? "Show chart" : "Show table"}: ${title}`}
            className={`rounded text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}
          >
            {showTable ? "Show chart" : "Show table"}
          </button>
        </div>
      </div>
      {all.length === 0 ? (
        <p className="text-sm text-fg-muted">No week in this period has an outcome yet. A line appears once a week has {MIN_WEEK} outcomes that landed well or badly.</p>
      ) : showTable ? (
        <div>
          <WeekTable rows={rows} names={all} counts={counts} changes={changesByWeek} />
        </div>
      ) : (
        <div className="h-[280px]" data-testid="weekly-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="week" tickFormatter={day} {...axis} minTickGap={24} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} {...axis} width={44} />
              <Tooltip cursor={{ stroke: CHART.cursorLine }} content={<WeekTip counts={counts} changes={changesByWeek} />} />
              <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} />
              {[...changesByWeek.entries()].map(([wk, list]) => (
                <ReferenceLine
                  key={wk}
                  x={wk}
                  stroke={CHART.cursorLine}
                  strokeDasharray="3 3"
                  aria-label={`${plural(list.length, "change")} went live the week of ${day(wk)}`}
                />
              ))}
              {names.map((n, i) => (
                <Line key={n} type="linear" dataKey={n} name={n} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {thin.length > 0 && !showTable && (
        <p className="mt-2 text-xs text-fg-muted" data-testid="chart-thin">
          Too few outcomes a week to draw yet: {thin.join(", ")}.
        </p>
      )}
      <p className="mt-3 text-xs text-fg-muted">Weekly share that landed well. Dashed lines: weeks CoderHelm changed how it works; hover to see what.</p>
    </div>
  );
}

/** Weeks the table shows before "Show earlier weeks". */
export const TABLE_WEEKS = 8;

function WeekTable({
  rows,
  names,
  counts,
  changes,
}: {
  rows: WeekRow[];
  names: string[];
  counts: Map<string, Map<string, { good: number; bad: number }>>;
  changes: Map<string, LearningChange[]>;
}) {
  const [all, setAll] = useState(false);
  // Newest first; the last few weeks unless asked for the rest.
  const newest = [...rows].reverse();
  const shown = all ? newest : newest.slice(0, TABLE_WEEKS);
  const columns: Column<WeekRow>[] = [
    { key: "week", header: "Week of", cell: (r) => day(r.week), width: "fit" },
    ...names.map<Column<WeekRow>>((n) => ({
      key: n,
      header: n,
      align: "right",
      width: "fit",
      // The share over its counts, stacked, so a column stays narrow.
      cell: (r) => {
        const t = counts.get(r.week)?.get(n);
        const total = t ? t.good + t.bad : 0;
        if (total === 0) return "—";
        return (
          <span className="inline-flex flex-col items-end leading-tight">
            <span>{r[n] == null ? "too few" : `${r[n]}%`}</span>
            <span className="text-xs text-fg-muted">
              {t!.good} of {total}
            </span>
          </span>
        );
      },
    })),
    { key: "changes", header: "Changes", align: "right", width: "fit", cell: (r) => String(changes.get(r.week)?.length ?? 0) },
  ];
  return (
    <div>
      <DataTable
        label="Share that landed well, by week"
        columns={columns}
        rows={shown}
        rowKey={(r) => r.week}
        cardsBelow={names.length >= 5 ? "lg" : "sm"}
        wrapHeaders
        empty={<p className="text-sm text-fg-muted">No weeks.</p>}
      />
      {newest.length > TABLE_WEEKS && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className={`mt-2 rounded text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}
        >
          {all ? `Show the last ${TABLE_WEEKS} weeks` : `Show ${plural(newest.length - TABLE_WEEKS, "earlier week")}`}
        </button>
      )}
    </div>
  );
}

// ── What it learned ────────────────────────────────────────────────────────

interface Lesson {
  key: string;
  text: string;
  /** Where it came from, in words. */
  from: string;
  at: string;
  links: { href: string; label: string; title?: string }[];
  more: number;
}

const SOURCE: Record<string, string> = {
  edited: "Learned from your team's own edits on CoderHelm's pull request",
  closed: "Learned from why your team closed CoderHelm's pull request",
  reverted: "Learned from your team reverting a change",
};

/** The few lessons a lead should see: people's own corrections first, then changes with the most evidence. */
export function lessonsOf(lessons: OutcomeLesson[], changes: LearningChange[], max = 6): Lesson[] {
  const out: Lesson[] = [];
  const fromPeople = lessons
    // A rule CoderHelm now follows has a way to check work against it; an
    // entry without one only records what happened, and is not shown here.
    .filter((l) => l.check.trim() !== "" && l.status !== "off" && l.status !== "faded" && l.status !== "contradicted")
    .sort((a, b) => Number(!!b.source) - Number(!!a.source) || b.seen - a.seen);
  for (const l of fromPeople) {
    const links = l.prs
      .map((p) => {
        const [repo, n] = p.split("#");
        const href = prUrl(repo, n);
        return href ? { href, label: `${repo.split("/")[1] ?? repo} #${n}` } : null;
      })
      .filter((x): x is Lesson["links"][number] => !!x);
    out.push({
      key: `l-${l.id}`,
      text: l.text,
      from: `${SOURCE[l.source] ?? `Seen in ${plural(l.seen, "outcome")} on ${l.repo}`}.`,
      at: l.created_at,
      links: links.slice(0, 3),
      more: Math.max(0, links.length - 3),
    });
  }
  const ranked = changes.filter((c) => !c.reverted && c.evidence.length > 0).sort((a, b) => b.evidence.length - a.evidence.length);
  for (const c of ranked) {
    const prs = [...new Map(c.evidence.filter((e) => e.pr).map((e) => [e.pr, e])).values()];
    const links = prs
      .map((e) => {
        const href = prUrl(c.repo, e.pr);
        return href ? { href, label: `${c.repo.split("/")[1] ?? c.repo} #${e.pr}`, title: e.detail } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    out.push({
      key: `c-${c.id}`,
      text: changeSentence(c).now,
      from: c.reason ? `Because ${c.reason.charAt(0).toLowerCase()}${c.reason.slice(1).replace(/[.\s]+$/, "")}.` : `From ${plural(c.evidence.length, "outcome")}.`,
      at: c.at,
      links: links.slice(0, 3),
      more: Math.max(0, links.length - 3),
    });
  }
  return out.slice(0, max);
}

function Learned({ data, lessons }: { data: Learning; lessons: OutcomeLesson[] | null }) {
  const items = useMemo(() => lessonsOf(lessons ?? [], data.changes), [lessons, data.changes]);
  const total = (lessons?.length ?? 0) + data.changes.filter((c) => !c.reverted).length;
  return (
    <Section
      title="What it learned from your team"
      id="learned"
      description="Each lesson with the pull requests that taught it. CoderHelm checks its next work against these."
      actions={
        total > items.length ? (
          <Link href="/learning?view=details&section=changes" className={`text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
            All {total} lessons and changes
          </Link>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">
          Nothing learned yet. The first lesson appears when someone edits, closes or reverts CoderHelm&apos;s work and the reason is clear, or after two pull requests point the same way.
        </p>
      ) : (
        <ul className="space-y-3" data-testid="learned-list">
          {items.map((l) => (
            <li key={l.key} className={cardClass}>
              <p className="text-sm text-fg [overflow-wrap:anywhere]">
                <InlineCode text={l.text} />
              </p>
              <p className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">
                {l.at ? `${day(l.at)}: ` : ""}
                <InlineCode text={l.from} />
              </p>
              {l.links.length > 0 && (
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {l.links.map((x) => (
                    <a key={x.href} href={x.href} target="_blank" rel="noreferrer" title={x.title} className={`text-accent underline underline-offset-2 hover:text-accent-strong ${focusRing}`}>
                      {x.label}
                    </a>
                  ))}
                  {l.more > 0 && <span className="text-fg-muted">and {l.more} more</span>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ── What it is trying ──────────────────────────────────────────────────────

/** A strategy's standing in one word, from the server or (an older gateway) from its counts. */
export function strategyVerdict(s: StrategyRow): string {
  if (s.verdict) return s.verdict;
  if (s.retired) return "stopped";
  return s.under_sampled ? "too_early" : "no_clear_difference";
}

const TRY: Record<string, { label: string; tone: "success" | "error" | "neutral" | "info" }> = {
  better: { label: "Working better", tone: "success" },
  worse: { label: "Working worse", tone: "error" },
  no_clear_difference: { label: "No clear difference", tone: "neutral" },
  too_early: { label: "Too early to say", tone: "info" },
  stopped: { label: "Stopped", tone: "neutral" },
};

export function tryLine(s: StrategyRow, minTrial = 8): string {
  const results = Math.round(s.settled + s.provisional);
  const v = strategyVerdict(s);
  if (v === "stopped") return `Stopped after ${plural(results, "result")}: clearly worse than the other ways.${s.why ? ` ${s.why.replace(/[.\s]+$/, "")}.` : ""}`;
  if (v === "too_early") return `${plural(results, "result")} so far; a verdict needs ${minTrial}.`;
  const than = v === "better" ? "More of your team's work kept per dollar than its other ways" : v === "worse" ? "Less of your team's work kept per dollar than its other ways" : "About the same per dollar as its other ways";
  return `${than}, over ${plural(results, "result")}. ${v === "better" ? "It gets more of the work and budget." : v === "worse" ? "It gets less of the work and budget." : ""}`.trim();
}

function Trying({ board }: { board: StrategyBoard | null }) {
  if (!board) return null;
  const rows = board.agents.flatMap((a) =>
    a.strategies.filter((s) => s.key !== "standard" && (s.tries > 0 || s.retired)).map((s) => ({ agent: a.agent, s })),
  );
  rows.sort((x, y) => y.s.tries - x.s.tries);
  return (
    <Section
      title="What it's trying now"
      id="trying"
      description="Each agent has a standard way of working and a few alternatives, such as reading more before coding or a cheaper model. CoderHelm tries them side by side on real work and gives more of the work to whichever your team keeps more of, per dollar."
      actions={
        <Link href="/learning?view=details&section=strategies" className={`text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
          Every way and its budget
        </Link>
      }
    >
      {rows.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">Nothing is being tried yet. Alternatives start getting work as soon as an agent has done some with its standard way.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="trying-list">
          {rows.map(({ agent, s }) => {
            const v = TRY[strategyVerdict(s)] ?? TRY.too_early;
            const numbers = `${Math.round(s.settled)} settled and ${Math.round(s.provisional)} waiting results, ${plural(s.tries, "try", "tries")}, ${usd(s.dollars)} spent${s.per_dollar != null ? `, ${s.per_dollar.toFixed(1)} value per dollar` : ""}${s.chance_better != null ? `, ${Math.round(s.chance_better * 100)}% chance it beats the others` : ""}`;
            return (
              <li key={`${agent}-${s.key}`} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4" title={numbers}>
                <div className="min-w-0">
                  <p className="text-sm text-fg [overflow-wrap:anywhere]">
                    <span className="font-medium">{agentLabel(agent)}:</span> {s.label}
                  </p>
                  <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{tryLine(s)}</p>
                  <p className="sr-only">{numbers}</p>
                </div>
                <div className="shrink-0">
                  <StatusPill tone={v.tone}>{v.label}</StatusPill>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

// ── What it costs ──────────────────────────────────────────────────────────

/** One agent's tokens this period: only agents whose work has a count. */
type CostRow = LearningCost & { per_good: number | null };

const COST_COLUMNS: Column<CostRow>[] = [
  { key: "agent", header: "Agent", width: "grow", cell: (c) => agentLabel(c.agent) },
  {
    key: "tokens",
    header: "Tokens",
    align: "right",
    cell: (c) => <span className="tabular-nums">{tokenShort(c.tokens)}</span>,
  },
  {
    key: "units",
    header: "Runs and reviews",
    align: "right",
    cell: (c) => (
      <span className="tabular-nums" title={c.units_tokens < c.units ? `Tokens known for ${c.units_tokens} of ${c.units}` : undefined}>
        {c.units_tokens < c.units ? `${c.units_tokens.toLocaleString()} of ${c.units.toLocaleString()}` : c.units.toLocaleString()}
      </span>
    ),
  },
  {
    key: "per_good",
    header: "Per outcome that landed well",
    align: "right",
    cell: (c) => <span className="tabular-nums">{c.per_good == null ? "None landed yet" : tokenShort(c.per_good)}</span>,
  },
];

function Cost({ data }: { data: Learning }) {
  // Agents with no counted tokens are left out rather than shown empty.
  const rows: CostRow[] = (data.cost ?? [])
    .filter((c) => c.units > 0 && (c.units_tokens ?? 0) > 0 && (c.tokens ?? 0) > 0)
    .map((c) => ({ ...c, per_good: c.good > 0 ? Math.round(c.tokens / c.good) : null }))
    .sort((a, b) => b.tokens - a.tokens);
  const total = rows.reduce((n, c) => n + c.tokens, 0);
  return (
    <Section title="What it costs" id="cost" description={`The tokens behind ${rangeWords(data.days)}'s outcomes, each run or review counted once.`}>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">No work with an outcome in this period yet. Each agent&apos;s tokens appear here once its work has one.</p>
      ) : (
        <DataTable label="Tokens by agent" columns={COST_COLUMNS} rows={rows} rowKey={(c) => c.agent} testId="cost-list" />
      )}
      <p className="mt-3 text-xs text-fg-muted">
        {rows.length > 0 ? `${tokenCount(total)} in all where the count is known. ` : ""}
        <Link href="/settings/budget" className={`underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
          Spend in dollars is under Settings, Budget
        </Link>
        .
      </p>
    </Section>
  );
}

// ── The overview ───────────────────────────────────────────────────────────

export function LearningOverview({ data, controls }: { data: Learning; controls: ReactNode }) {
  const [board, setBoard] = useState<StrategyBoard | null>(null);
  const [lessons, setLessons] = useState<OutcomeLesson[] | null>(null);
  const [quiet, setQuiet] = useState(0);
  useEffect(() => {
    let live = true;
    api.getStrategies().then((b) => live && setBoard(b)).catch(() => {});
    api.getLearningHealth().then((h) => live && setQuiet(h.quiet?.length ?? 0)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    api
      .getOutcomeLessons(data.repo || undefined)
      .then((l) => live && setLessons(l.lessons))
      .catch(() => live && setLessons([]));
    return () => {
      live = false;
    };
  }, [data.repo]);
  const min = data.verdict_min ?? 20;
  const byAgent = new Map((data.outcomes ?? []).map((o) => [o.agent, o]));
  const extra = (data.outcomes ?? []).map((o) => o.agent).filter((a) => a !== "all" && !(AGENT_ORDER as readonly string[]).includes(a));
  const any = (a: string) => {
    const o = byAgent.get(a);
    return !!o && signed(o.now) + signed(o.before) > 0;
  };
  const withOutcomes = [...AGENT_ORDER, ...extra].filter(any);
  const without = [...AGENT_ORDER, ...extra].filter((a) => !any(a));

  if (!data.outcomes) {
    return (
      <Callout variant="neutral" title="Update CoderHelm to see the overview" live={false}>
        <p>This install is older than the dashboard. The details below still show everything it recorded.</p>
      </Callout>
    );
  }
  return (
    <div className="space-y-6" data-testid="learning-overview">
      {quiet > 0 && (
        <Callout variant="warning" title={`${plural(quiet, "learning loop")} stopped hearing back`} live={false}>
          <p>
            CoderHelm expected outcomes there and got none this week, so it is not learning from that work.{" "}
            <Link href="/learning?view=details&section=health" className="underline">
              See which and what to check
            </Link>
            .
          </p>
        </Callout>
      )}
      <Headline data={data} />
      {controls}
      <Section title="Is each agent getting better?" id="agents" description={`${data.days >= 400 ? "Everything recorded, against nothing before it" : `${rangeWords(data.days).replace(/^the/, "The")} against the same length of time before`}. Better or worse is said only with ${min} outcomes on each side and a gap larger than chance.`}>
        {withOutcomes.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="agent-cards">
            {withOutcomes.map((a) => (
              <AgentCard key={a} agent={a} o={byAgent.get(a)} min={min} />
            ))}
          </ul>
        )}
        {without.length > 0 && (
          <p className={`${withOutcomes.length > 0 ? "mt-3" : ""} text-sm text-fg-muted`} data-testid="agents-without">
            No outcomes yet: {without.map(agentLabel).join(", ")}. They appear here once their work merges, closes, is reverted or is rated.
          </p>
        )}
        <div className="mt-4">
          <WeeklyChart data={data} />
        </div>
      </Section>
      <Learned data={data} lessons={lessons} />
      <Trying board={board} />
      <Cost data={data} />
    </div>
  );
}
