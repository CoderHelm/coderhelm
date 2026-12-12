"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Learning, LearningChange } from "@/lib/api";
import { DataTable, type Column } from "@/components/data-table";
import { Segmented } from "@/components/segmented";
import { cardClass } from "@/components/page";
import { focusRing } from "@/components/ui";
import { CHART, TOKENS } from "@/lib/tokens";
import { agentLabel, changeSentence, repoShortNames } from "./words";

// The share of CoderHelm's work that landed well, over the team's whole
// history: by week, or by month for long ranges. Every agent with outcomes
// can be chosen; an agent with only a few outcomes a week is drawn by month
// so its line means something, and a point with few outcomes is hollow with
// its counts on hover. The range, the agents and the grouping live in the
// URL, so a view can be shared.

const SERIES = [TOKENS["chart-1"], TOKENS["chart-2"], TOKENS["chart-3"], TOKENS["chart-4"], TOKENS["chart-5"]];
/** A point with fewer outcomes than this is hollow: read it with its counts. */
export const MIN_POINT = 5;
const MAX_REPOS = 4;
/** Periods the table shows before "Show earlier". */
export const TABLE_ROWS = 8;
/** From this many days, points are months. */
export const MONTHS_FROM_DAYS = 182;
/** The agents' order wherever they are listed. */
const ORDER = ["reviewer", "coder", "planner", "feedback", "plan_chat", "alert_fix", "security_fix"];

export type Grain = "week" | "month";

interface Count {
  good: number;
  bad: number;
  /** Set when this point is a month drawn on a weekly chart. */
  month?: string;
}

interface Row {
  key: string;
  [series: string]: string | number | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const day = (at: string) => {
  const d = new Date(at.length === 10 ? `${at}T00:00:00Z` : at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
};
const shortDay = (at: string) => {
  const d = new Date(`${at}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
};
const monthWords = (m: string, long = false) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? m : d.toLocaleDateString(undefined, { month: long ? "long" : "short", year: "numeric", timeZone: "UTC" });
};

/** The Monday (UTC) of a time's week, as the server keys weeks. */
export function weekOf(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

export const monthOf = (at: string) => at.slice(0, 7);

/** Months of the data: the server's, or (an older gateway) the weeks added up by the month they start in. */
function monthsOf(data: Learning) {
  if (data.monthly) return data.monthly.map((m) => ({ key: m.month, agent: m.agent, repo: m.repo, good: m.good, bad: m.bad }));
  return (data.weekly ?? []).map((w) => ({ key: monthOf(w.week), agent: w.agent, repo: w.repo, good: w.good, bad: w.bad }));
}

/** Every agent with an outcome in the period, busiest first after the usual order. */
export function agentsWithOutcomes(data: Learning): string[] {
  const n = new Map<string, number>();
  for (const w of data.weekly ?? []) n.set(w.agent, (n.get(w.agent) ?? 0) + w.good + w.bad);
  return [...n.entries()]
    .filter(([, v]) => v > 0)
    .map(([a]) => a)
    .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
}

/**
 * The chart's rows and series. On a weekly chart, a series with fewer than
 * {@link MIN_POINT} outcomes in most of its weeks is drawn by month instead,
 * each month placed on its first week, so a few outcomes a week still make a
 * readable line.
 */
export function trendSeries(data: Learning, by: "agent" | "repo", grain: Grain, chosen: string[], markerKeys: string[]) {
  const weekly = (data.weekly ?? []).map((w) => ({ key: w.week, agent: w.agent, repo: w.repo, good: w.good, bad: w.bad }));
  const monthly = monthsOf(data);
  const base = grain === "week" ? weekly : monthly;
  const volume = new Map<string, number>();
  for (const w of base) volume.set(w[by], (volume.get(w[by]) ?? 0) + w.good + w.bad);
  const ranked = [...volume.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const keep = by === "agent" ? new Set(chosen.filter((a) => volume.get(a))) : new Set(ranked.slice(0, MAX_REPOS));
  const short = repoShortNames(ranked);
  const name = (k: string) => (by === "agent" ? agentLabel(k) : keep.has(k) ? short(k) : "Other repositories");
  const included = (k: string) => (by === "agent" ? keep.has(k) : true);
  const names = [...new Set((by === "agent" ? ORDER.concat(ranked) : ranked).filter((k) => volume.get(k) && included(k)).map(name))];

  const counts = new Map<string, Map<string, Count>>();
  const add = (key: string, n: string, c: Count) => {
    const m = counts.get(key) ?? new Map<string, Count>();
    const t = m.get(n) ?? { good: 0, bad: 0, month: c.month };
    t.good += c.good;
    t.bad += c.bad;
    m.set(n, t);
    counts.set(key, m);
  };

  // Which series are too sparse for weeks (weekly charts only).
  const sparse = new Set<string>();
  if (grain === "week") {
    const perWeek = new Map<string, Map<string, number>>();
    for (const w of weekly) {
      if (!included(w[by])) continue;
      const n = name(w[by]);
      const m = perWeek.get(n) ?? new Map<string, number>();
      m.set(w.key, (m.get(w.key) ?? 0) + w.good + w.bad);
      perWeek.set(n, m);
    }
    for (const [n, m] of perWeek) {
      const vals = [...m.values()].filter((v) => v > 0);
      const few = vals.filter((v) => v < MIN_POINT).length;
      if (vals.length > 0 && few * 2 > vals.length) sparse.add(n);
    }
  }

  const keys = new Set<string>(markerKeys);
  for (const w of base) if (included(w[by]) && w.good + w.bad > 0) keys.add(w.key);
  if (grain === "week") {
    for (const w of weekly) {
      if (!included(w[by])) continue;
      const n = name(w[by]);
      if (!sparse.has(n)) add(w.key, n, { good: w.good, bad: w.bad });
    }
    // A sparse series' months, each on its first week with data.
    const weeksByMonth = new Map<string, string>();
    for (const k of [...keys].sort()) if (!weeksByMonth.has(monthOf(k))) weeksByMonth.set(monthOf(k), k);
    for (const m of monthly) {
      if (!included(m[by])) continue;
      const n = name(m[by]);
      if (!sparse.has(n) || m.good + m.bad === 0) continue;
      const anchor = weeksByMonth.get(m.key) ?? `${m.key}-01`;
      keys.add(anchor);
      add(anchor, n, { good: m.good, bad: m.bad, month: m.key });
    }
  } else {
    for (const m of monthly) if (included(m[by])) add(m.key, name(m[by]), { good: m.good, bad: m.bad });
  }

  const rows: Row[] = [...keys].sort().map((key) => {
    const row: Row = { key };
    for (const n of names) {
      const t = counts.get(key)?.get(n);
      const total = t ? t.good + t.bad : 0;
      row[n] = total > 0 ? Math.round((t!.good / total) * 100) : null;
    }
    return row;
  });
  return { rows, names, counts, sparse };
}

function Tip({
  active,
  payload,
  label,
  grain,
  counts,
  changes,
}: {
  active?: boolean;
  payload?: { name: string; value: number | null; color: string }[];
  label?: string;
  grain: Grain;
  counts: Map<string, Map<string, Count>>;
  changes: Map<string, LearningChange[]>;
}) {
  if (!active || !label) return null;
  const went = changes.get(label) ?? [];
  return (
    <div className="max-w-xs rounded-lg border border-line bg-canvas/95 px-3 py-2 shadow-popover">
      <p className="mb-1 text-xs text-fg-muted">{grain === "week" ? `Week of ${shortDay(label)}` : monthWords(label, true)}</p>
      {(payload ?? []).map((p) => {
        const t = counts.get(label)?.get(p.name);
        if (!t || t.good + t.bad === 0) return null;
        return (
          <div key={p.name} className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            <span className="text-fg-muted">
              {p.name}
              {t.month ? ` (${monthWords(t.month)})` : ""}
            </span>
            <span className="ml-auto pl-3 font-medium tabular-nums text-fg">
              {Math.round((t.good / (t.good + t.bad)) * 100)}% ({t.good} of {t.good + t.bad} landed well)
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

/** The view's state from the URL: `by`, `agents` (comma-separated) and `table`. */
function useTrendParams(available: string[]) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // The address last written, with the addresses it was built from: until the
  // page reads it back, quick clicks build on each other instead of on an
  // address not yet updated. Any other address (back, a link) wins.
  const [written, setWritten] = useState<{ q: string; from: string[] } | null>(null);
  const shown = params.toString();
  const latest = written && written.q !== shown && written.from.includes(shown) ? written.q : shown;
  const current = new URLSearchParams(latest);
  const by = current.get("by") === "repo" ? "repo" : "agent";
  const chosenIn = (q: URLSearchParams) => {
    const raw = q.get("agents");
    return raw == null ? available : raw.split(",").filter((a) => available.includes(a));
  };
  const chosen = chosenIn(current);
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(latest);
    if (v == null) next.delete(k);
    else next.set(k, v);
    setWritten({ q: next.toString(), from: [...(written && written.from.includes(shown) ? written.from : [shown]), latest] });
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return {
    by: by as "agent" | "repo",
    chosen,
    setBy: (v: "agent" | "repo") => set("by", v === "agent" ? null : v),
    toggle: (agent: string) => {
      const next = chosen.includes(agent) ? chosen.filter((a) => a !== agent) : [...chosen, agent];
      set("agents", next.length === available.length ? null : next.join(","));
    },
    all: () => set("agents", null),
  };
}

/**
 * Says what is drawn: by week or by month, naming the agents drawn by month
 * when the rest are drawn by week.
 */
export function trendTitle(grain: Grain, names: string[], sparse: Set<string>): string {
  const monthly = names.filter((n) => sparse.has(n));
  if (grain === "month" || (names.length > 0 && monthly.length === names.length)) return "Share that landed well, by month";
  if (monthly.length === 0) return "Share that landed well, by week";
  return `Share that landed well, by week; ${monthly.join(", ")} by month`;
}

/** A small flag on the date axis for a week CoderHelm changed how it works. */
function ChangeFlag({ viewBox }: { viewBox?: { x?: number; y?: number; height?: number } }) {
  if (viewBox?.x == null || viewBox.y == null || viewBox.height == null) return null;
  const x = viewBox.x;
  const base = viewBox.y + viewBox.height;
  return (
    <path
      d={`M${x},${base} L${x},${base - 12} L${x + 7},${base - 9} L${x},${base - 6}`}
      stroke={CHART.legend}
      strokeWidth={1.5}
      fill={CHART.legend}
      fillOpacity={0.6}
      data-testid="change-flag"
    />
  );
}

export function TrendChart({ data }: { data: Learning }) {
  const grain: Grain = data.days >= MONTHS_FROM_DAYS ? "month" : "week";
  const available = useMemo(() => agentsWithOutcomes(data), [data]);
  const { by, chosen, setBy, toggle, all } = useTrendParams(available);
  const [showTable, setShowTable] = useState(false);
  const keyOf = grain === "week" ? weekOf : monthOf;
  const firstKey = useMemo(() => {
    const keys = (grain === "week" ? (data.weekly ?? []).map((w) => w.week) : monthsOf(data).map((m) => m.key)).sort();
    return keys[0] ?? "";
  }, [data, grain]);
  const changesByKey = useMemo(() => {
    const m = new Map<string, LearningChange[]>();
    for (const c of data.changes) {
      const k = keyOf(c.at);
      if (!k || (firstKey && k < firstKey)) continue;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  }, [data.changes, firstKey, keyOf]);
  const { rows, names, counts, sparse } = useMemo(
    () => trendSeries(data, by, grain, chosen, firstKey ? [...changesByKey.keys()] : []),
    [data, by, grain, chosen, changesByKey, firstKey],
  );
  const title = trendTitle(grain, names, sparse);
  const monthly = grain === "month" || (names.length > 0 && names.every((n) => sparse.has(n)));
  const tick = (k: string) => (grain === "week" ? shortDay(k) : monthWords(k));
  // An agent keeps its color whichever others are shown; repositories take
  // theirs in order.
  const palette = by === "agent" ? available.map(agentLabel) : names;
  const color = (n: string) => SERIES[Math.max(0, palette.indexOf(n)) % SERIES.length];

  return (
    <div className={cardClass} data-testid="trend">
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

      {by === "agent" && available.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Agents to show" data-testid="agent-chips">
          {available.map((a) => {
            const on = chosen.includes(a);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(a)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs ${
                  on ? "border-line-strong bg-raised text-fg" : "border-line text-fg-muted hover:text-fg"
                } ${focusRing}`}
              >
                {on && <span className="h-2 w-2 rounded-full" style={{ background: color(agentLabel(a)) }} aria-hidden="true" />}
                {agentLabel(a)}
              </button>
            );
          })}
          {chosen.length < available.length && (
            <button type="button" onClick={all} className={`rounded text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
              Show all
            </button>
          )}
        </div>
      )}

      {rows.length === 0 || names.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {by === "agent" && available.length > 0 && chosen.length === 0
            ? "Choose an agent above to draw its line."
            : "Nothing to draw in this period yet. A point appears once a week has an outcome that landed well or badly."}
        </p>
      ) : showTable ? (
        <TrendTable rows={rows} names={names} counts={counts} changes={changesByKey} grain={grain} label={title} />
      ) : (
        <div className="h-[280px]" data-testid="trend-chart" data-grain={grain}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 16, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="key" tickFormatter={tick} {...axis} minTickGap={24} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} {...axis} width={44} />
              <Tooltip cursor={{ stroke: CHART.cursorLine }} content={<Tip grain={grain} counts={counts} changes={changesByKey} />} />
              <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} itemSorter={(item) => names.indexOf(String(item.value))} />
              {[...changesByKey.entries()].map(([k, list]) => (
                <ReferenceLine
                  key={k}
                  x={k}
                  stroke="none"
                  label={<ChangeFlag />}
                  aria-label={`${plural(list.length, "change")} went live, ${tick(k)}`}
                />
              ))}
              {names.map((n) => (
                <Line
                  key={n}
                  type="linear"
                  dataKey={n}
                  name={n}
                  stroke={color(n)}
                  strokeWidth={2}
                  strokeDasharray={sparse.has(n) ? "4 3" : undefined}
                  connectNulls
                  isAnimationActive={false}
                  dot={(p: { cx?: number; cy?: number; payload?: Row; index?: number }) => {
                    const key = String(p.payload?.key ?? "");
                    const t = counts.get(key)?.get(n);
                    const total = t ? t.good + t.bad : 0;
                    if (p.cx == null || p.cy == null || total === 0) return <g key={`${n}-${p.index}`} />;
                    const few = total < MIN_POINT;
                    return (
                      <circle
                        key={`${n}-${p.index}`}
                        cx={p.cx}
                        cy={p.cy}
                        r={few ? 3.5 : 3}
                        stroke={color(n)}
                        strokeWidth={1.5}
                        fill={few ? TOKENS.canvas : color(n)}
                        data-few={few ? "yes" : "no"}
                      />
                    );
                  }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="mt-3 space-y-1 text-xs text-fg-muted" data-testid="trend-notes">
        <p>
          {monthly ? "Monthly" : "Weekly"} share that landed well. Hollow points have fewer than {MIN_POINT} outcomes; hover one for its counts. Flags on the date axis mark {grain === "week" ? "weeks" : "months"} CoderHelm changed how it works; hover to see what.
        </p>
        {sparse.size > 0 && <p data-testid="trend-by-month">Dashed lines are drawn by month, with too few outcomes a week: {[...sparse].join(", ")}.</p>}
        {data.history_until ? (
          <p data-testid="trend-history">
            Outcomes are recorded since {day(data.recorded_since ?? "")}. Before that, a point counts only CoderHelm&apos;s pull requests: merged, or closed without merging.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function TrendTable({
  rows,
  names,
  counts,
  changes,
  grain,
  label,
}: {
  rows: Row[];
  names: string[];
  label: string;
  counts: Map<string, Map<string, Count>>;
  changes: Map<string, LearningChange[]>;
  grain: Grain;
}) {
  const [all, setAll] = useState(false);
  const newest = [...rows].reverse();
  const shown = all ? newest : newest.slice(0, TABLE_ROWS);
  const columns: Column<Row>[] = [
    { key: "key", header: grain === "week" ? "Week of" : "Month", cell: (r) => (grain === "week" ? shortDay(r.key) : monthWords(r.key)), width: "fit" },
    ...names.map<Column<Row>>((n) => ({
      key: n,
      header: n,
      align: "right",
      width: "fit",
      cell: (r) => {
        const t = counts.get(r.key)?.get(n);
        const total = t ? t.good + t.bad : 0;
        if (total === 0) return "—";
        return (
          <span className="inline-flex flex-col items-end leading-tight">
            <span>{Math.round((t!.good / total) * 100)}%</span>
            <span className="text-xs text-fg-muted">
              {t!.good} of {total}
              {t!.month ? `, ${monthWords(t!.month)}` : ""}
            </span>
          </span>
        );
      },
    })),
    { key: "changes", header: "Changes", align: "right", width: "fit", cell: (r) => String(changes.get(r.key)?.length ?? 0) },
  ];
  return (
    <div>
      <DataTable label={label} columns={columns} rows={shown} rowKey={(r) => r.key} cardsBelow={names.length >= 5 ? "lg" : "sm"} wrapHeaders empty={<p className="text-sm text-fg-muted">Nothing yet.</p>} />
      {newest.length > TABLE_ROWS && (
        <button type="button" onClick={() => setAll((v) => !v)} className={`mt-2 rounded text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
          {all ? `Show the last ${TABLE_ROWS}` : `Show ${plural(newest.length - TABLE_ROWS, grain === "week" ? "earlier week" : "earlier month")}`}
        </button>
      )}
    </div>
  );
}
