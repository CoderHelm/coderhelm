"use client";

import Link from "next/link";
import { focusRing } from "@/components/ui";
import { agentHref, type SkillStats, type SkillUse } from "@/lib/skills";

const READER_LABEL = { planner: "Planner", coder: "Coder", reviewer: "Reviewer" } as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function seconds(ms: number | null): string {
  if (ms === null) return "–";
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`;
}

function shortDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{value}</p>
      {note && <p className="mt-0.5 text-xs text-fg-muted">{note}</p>}
    </div>
  );
}

function ItemName({ s }: { s: SkillUse }) {
  const label = `${s.kind}:${s.name}`;
  if (s.kind !== "agent") return <span className="font-mono text-fg [overflow-wrap:anywhere]">{label}</span>;
  return (
    <Link href={agentHref(s)} className={`font-mono text-fg underline-offset-4 hover:underline rounded [overflow-wrap:anywhere] ${focusRing}`}>
      {label}
    </Link>
  );
}

/** Thirty days of reads and asks, one column per day. */
function DayChart({ days }: { days: SkillStats["days"] }) {
  const peak = Math.max(1, ...days.map((d) => d.reads + d.asks));
  const busiest = days.reduce((a, d) => (d.reads + d.asks > a.reads + a.asks ? d : a), days[0]);
  const summary =
    busiest && busiest.reads + busiest.asks > 0
      ? `Busiest day ${shortDate(busiest.date)}: ${plural(busiest.reads, "read")}, ${plural(busiest.asks, "ask")}.`
      : "No reads or asks in this period.";
  return (
    <figure className="rounded-lg border border-line bg-surface p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
        <span>Per day</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-neutral-solid" /> Reads
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-good-solid" /> Asks
          </span>
        </span>
      </figcaption>
      <div role="img" aria-label={summary} className="mt-3 flex h-24 items-end gap-0.5">
        {days.map((d) => {
          const total = d.reads + d.asks;
          return (
            <div
              key={d.date}
              title={`${shortDate(d.date)}: ${plural(d.reads, "read")}, ${plural(d.asks, "ask")}`}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
            >
              {total === 0 ? (
                <div className="h-px bg-control" />
              ) : (
                <div className="flex flex-col overflow-hidden rounded-sm" style={{ height: `${Math.max(4, (total / peak) * 100)}%` }}>
                  <div className="bg-good-solid" style={{ flexGrow: d.asks }} />
                  <div className="bg-neutral-solid" style={{ flexGrow: d.reads }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-fg-muted">
        <span>{days[0] && shortDate(days[0].date)}</span>
        <span>Today</span>
      </div>
      <p className="mt-2 text-xs text-fg-muted">{summary}</p>
    </figure>
  );
}

export function UsageStats({ stats }: { stats: SkillStats }) {
  const nothing = stats.reads === 0 && stats.asks === 0;
  const readerPeak = Math.max(1, ...stats.by_reader.map((r) => r.reads + r.asks));
  return (
    <section aria-labelledby="usage-heading" className="mt-8">
      <h2 id="usage-heading" className="mb-3 text-section-title text-fg">
        Use in the last {stats.days_covered} days
      </h2>
      {nothing ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">
          CoderHelm hasn&apos;t read a skill or asked an agent yet. Its planner, coder and reviewer pick the ones whose description
          fits the work, so a clear description is what gets an item used.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Reads" value={stats.reads.toLocaleString()} note="skills, briefs, commands" />
            <Tile
              label="Agent asks"
              value={stats.asks.toLocaleString()}
              note={stats.asks ? `${stats.answered} answered${stats.no_answer ? `, ${stats.no_answer} not` : ""}` : "none yet"}
            />
            <Tile label="Typical answer" value={seconds(stats.median_answer_ms)} note="median time" />
            <Tile label="Not used" value={stats.unused_count.toLocaleString()} note={`switched on, idle ${stats.days_covered} days`} />
          </div>

          <DayChart days={stats.days} />

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm font-medium text-fg">Who used them</h3>
              <ul className="mt-3 space-y-3">
                {stats.by_reader.map((r) => (
                  <li key={r.reader}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-fg-secondary">{READER_LABEL[r.reader]}</span>
                      <span className="text-xs tabular-nums text-fg-muted">
                        {plural(r.reads, "read")} · {plural(r.asks, "ask")}
                      </span>
                    </div>
                    <div aria-hidden className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-control">
                      <div className="bg-neutral-solid" style={{ width: `${(r.reads / readerPeak) * 100}%` }} />
                      <div className="bg-good-solid" style={{ width: `${(r.asks / readerPeak) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm font-medium text-fg">Most used</h3>
              {stats.top.length === 0 ? (
                <p className="mt-3 text-sm text-fg-subtle">Nothing yet.</p>
              ) : (
                <ol className="mt-3 space-y-2">
                  {stats.top.map((s) => (
                    <li key={`${s.repo}#${s.path}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                      <ItemName s={s} />
                      <span className="text-xs tabular-nums text-fg-muted">
                        {[
                          s.reads ? plural(s.reads, "read") : "",
                          s.asks ? `${plural(s.asks, "ask")}${s.answered !== s.asks ? `, ${s.answered} answered` : ""}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>

          {stats.unused_count > 0 && (
            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm font-medium text-fg">Switched on but not used</h3>
              <p className="mt-1 text-xs text-fg-muted">
                Nothing read or asked these in {stats.days_covered} days. A sharper description helps the agents pick them;
                otherwise switch them off.
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {stats.unused.map((s) => (
                  <li key={`${s.repo}#${s.path}`} className="rounded border border-line bg-canvas px-2 py-1 text-xs">
                    <ItemName s={s} />
                  </li>
                ))}
                {stats.unused_count > stats.unused.length && (
                  <li className="px-2 py-1 text-xs text-fg-muted">{stats.unused_count - stats.unused.length === 1 ? "1 more isn't listed here." : `${stats.unused_count - stats.unused.length} more aren't listed here.`}</li>
                )}
              </ul>
            </div>
          )}

          <p className="text-xs text-fg-muted">
            {stats.asks > 0 && <>Asks used {(stats.input_tokens + stats.output_tokens).toLocaleString()} tokens. </>}
            {stats.tries > 0 && <>Tries from agent pages ({stats.tries}) aren&apos;t counted here.</>}
          </p>
        </div>
      )}
    </section>
  );
}
