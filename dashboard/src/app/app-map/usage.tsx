"use client";

// The App map's Usage tab: how the map has been used by CoderHelm's planner,
// coder, reviewer, plan chat and follow-ups, by Chat, by apps through MCP and
// by Navigator, and what it caused (a plan sent back, places a plan lists,
// breaking changes the reviewer raised, Navigator orders). Worked out by the
// API from kept rows only (90 days), never from the map.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type AppMapUsage } from "@/lib/api";
import { shortAgo } from "@/lib/data-sources";
import { cardClass, Section } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { MapIcon } from "@/components/icons";
import { linkButton } from "@/components/ui";

const AGENTS: [string, string][] = [
  ["planner", "Planner"],
  ["coder", "Coder"],
  ["reviewer", "Reviewer"],
  ["plan_chat", "Plan chat"],
  ["follow_up", "Follow-ups"],
  ["chat", "Chat"],
  ["mcp", "MCP"],
  ["navigator", "Navigator"],
];

const errText = (e: unknown) => (e instanceof Error ? e.message : "The request failed.");

export function UsageTab() {
  const [data, setData] = useState<AppMapUsage | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    api
      .getAppMapUsage()
      .then(setData)
      .catch((e) => setError(errText(e)));
  }, []);
  useEffect(load, [load]);

  if (error && !data) {
    return (
      <div className="mt-4" data-testid="app-map-usage">
        <Problem title="Usage couldn't be loaded" onRetry={load} details={error}>
          Nothing has changed. Try again in a moment.
        </Problem>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mt-4 space-y-3" data-testid="app-map-usage-loading">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (data.empty) {
    return (
      <div className="mt-4" data-testid="app-map-usage">
        <EmptyState icon={<MapIcon />} title="The map hasn't been used yet" testId="app-map-usage-empty">
          It&apos;s used when CoderHelm plans, codes or reviews.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-10" data-testid="app-map-usage">
      <Summary d={data} />
      <Outcomes d={data} />
      <Most d={data} />
      <Recent d={data} />
      <p className="text-sm text-fg-muted">Uses are kept for {data.kept_days} days.</p>
    </div>
  );
}

function Summary({ d }: { d: AppMapUsage }) {
  const rows = AGENTS.filter(([k]) => (d.month[k] ?? 0) > 0 || (d.week[k] ?? 0) > 0);
  return (
    <Section title="Lookups" description="How often each part of CoderHelm looked something up on the map.">
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className={cardClass} data-testid="usage-week-total">
          <p className="text-2xl font-semibold text-fg">{d.week_total}</p>
          <p className="text-sm text-fg-muted">Last 7 days</p>
        </div>
        <div className={cardClass} data-testid="usage-month-total">
          <p className="text-2xl font-semibold text-fg">{d.month_total}</p>
          <p className="text-sm text-fg-muted">Last 30 days</p>
        </div>
      </div>
      {rows.length > 0 && (
        <div className={`${cardClass} mt-3 overflow-x-auto`}>
          <table className="w-full text-left text-sm" data-testid="usage-by-agent">
            <thead>
              <tr className="text-fg-muted">
                <th scope="col" className="py-1 pr-4 font-medium">Who</th>
                <th scope="col" className="py-1 pr-4 text-right font-medium">7 days</th>
                <th scope="col" className="py-1 text-right font-medium">30 days</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([k, label]) => (
                <tr key={k} className="border-t border-line">
                  <th scope="row" className="py-1.5 pr-4 font-normal text-fg">{label}</th>
                  <td className="py-1.5 pr-4 text-right tabular-nums">{d.week[k] ?? 0}</td>
                  <td className="py-1.5 text-right tabular-nums">{d.month[k] ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Outcomes({ d }: { d: AppMapUsage }) {
  const m = d.outcomes_month;
  const w = d.outcomes_week;
  const items: { key: string; label: string; month: number; week: number; note?: string }[] = [
    { key: "plan_sent_back", label: "Plans sent back for missing something the map showed", month: m.plan_sent_back ?? 0, week: w.plan_sent_back ?? 0 },
    { key: "affected_elsewhere", label: "Plans with an Affected elsewhere section", month: m.affected_elsewhere ?? 0, week: w.affected_elsewhere ?? 0 },
    {
      key: "breaking_change",
      label: "Breaking changes the reviewer raised from the map",
      month: m.breaking_change ?? 0,
      week: w.breaking_change ?? 0,
      note: `${d.breaking_acted_on} acted on, ${d.breaking_open} still open`,
    },
    {
      key: "navigator",
      label: "Navigator orders suggested from the map",
      month: d.navigator_suggested,
      week: w.navigator_suggested ?? 0,
      note: `${d.navigator_accepted} accepted`,
    },
  ];
  return (
    <Section title="What the map caused" description="Where the map changed what happened. Counts are for the last 30 days, with the last 7 beside them.">
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="usage-outcomes">
        {items.map((i) => (
          <li key={i.key} className={cardClass} data-testid={`usage-outcome-${i.key}`}>
            <p className="text-2xl font-semibold text-fg">{i.month}</p>
            <p className="text-sm text-fg">{i.label}</p>
            <p className="text-sm text-fg-muted">
              {i.week} in the last 7 days{i.note ? `; ${i.note}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Top({ title, rows, testId }: { title: string; rows: { name: string; n: number }[]; testId: string }) {
  return (
    <div className={cardClass} data-testid={testId}>
      <h3 className="text-sm font-medium text-fg">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-fg-muted">None looked up yet.</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {rows.map((r) => (
            <li key={r.name} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere] text-fg">{r.name}</span>
              <span className="shrink-0 tabular-nums text-fg-muted">{r.n}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Most({ d }: { d: AppMapUsage }) {
  return (
    <Section title="Most looked up" description="What your team's work keeps touching, in the last 30 days.">
      <div className="grid gap-3 md:grid-cols-3">
        <Top title="Parts" rows={d.top_parts} testId="usage-top-parts" />
        <Top title="Files and endpoints" rows={d.top_files} testId="usage-top-files" />
        <Top title="Journeys" rows={d.top_journeys} testId="usage-top-journeys" />
      </div>
    </Section>
  );
}

function Recent({ d }: { d: AppMapUsage }) {
  return (
    <Section title="Recent uses">
      <ul className={`${cardClass} divide-y divide-line !p-0`} data-testid="usage-recent">
        {d.recent.map((r, i) => (
          <li key={`${r.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3" data-testid="usage-row">
            <p className="min-w-0 flex-1 basis-72 text-sm text-fg [overflow-wrap:anywhere]">
              {r.text}
              {r.who && <span className="text-fg-muted"> Asked by {r.who}.</span>}
            </p>
            <p className="flex shrink-0 items-baseline gap-3 text-xs text-fg-muted">
              {r.href &&
                (r.href.startsWith("http") ? (
                  <a className={linkButton} href={r.href} target="_blank" rel="noreferrer">
                    {r.work || "Open"}
                  </a>
                ) : (
                  <Link className={linkButton} href={r.href}>
                    {r.work || "Open"}
                  </Link>
                ))}
              <span>{shortAgo(r.at)}</span>
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
