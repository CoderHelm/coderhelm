"use client";

import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ApiError, api, type AnalyticsPeriod, type MergedPrCost, type PersonTouches, type WorkCost } from "@/lib/api";
import { CardSkeleton } from "@/components/skeleton";
import { ChartCard, ChartTip, SERIES, Table, axis, delta, shortDay } from "@/components/charts";
import { Section } from "@/components/page";
import { Problem } from "@/components/problem";
import { StatGrid, StatTile } from "@/components/stat-tile";
import { secondaryButton } from "@/components/ui";
import { CHART, TOKENS } from "@/lib/tokens";
import { PrLink, RunLink, kindLabel, plural, tokens } from "./token-use";

/** "3 commits, 2 requests for changes": what people did, leaving out what they didn't. */
function touchWords(t: PersonTouches) {
  const words = [
    t.commits ? plural(t.commits, "commit") : "",
    t.change_requests ? plural(t.change_requests, "request for changes", "requests for changes") : "",
    t.answers ? plural(t.answers, "answer") : "",
    t.messages ? plural(t.messages, "message") : "",
    t.retries ? plural(t.retries, "retry", "retries") : "",
  ].filter(Boolean);
  return words.join(", ");
}

/** How often people stepped in; "at least" when some pull requests' commits aren't on record. */
const touchCount = (t: PersonTouches) => `${t.prs_not_recorded ? "At least " : ""}${t.total.toLocaleString()}`;

const dayRange = (a: string, b: string) => (a === b ? shortDay(a) : `${shortDay(a)} to ${shortDay(b)}`);

/** What stands where an average would, so a missing one never reads as zero. */
const TOO_FEW = "Too few";

/** The average, or "Too few" while there are too few merged pull requests for one. */
const average = (c: WorkCost) => (c.enough && c.tokens_per_pr != null ? tokens(c.tokens_per_pr) : TOO_FEW);

/**
 * What a merged pull request took, with the attempts that didn't merge
 * counted in. Under 5 merged pull requests it shows counts, never an average
 * or a change.
 */
export function MergedPrCostView({ period, repo, span, vs }: { period: AnalyticsPeriod; repo: string; span: string; vs: string }) {
  const [data, setData] = useState<MergedPrCost | null>(null);
  const [error, setError] = useState<{ text: string; old: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    api
      .getMergedPrCost(period, repo || undefined)
      .then((d) => live && setData(d))
      .catch((e) => live && setError({ text: e instanceof Error ? e.message : "The request failed.", old: e instanceof ApiError && e.status === 404 }))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [period, repo, again]);

  const download = useCallback(async () => {
    setSaving(true);
    setSaveError("");
    try {
      const url = URL.createObjectURL(new Blob([await api.downloadMergedPrCost(period, repo || undefined)], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `merged-pull-requests-${period === "mtd" ? "this-month" : `${period}-days`}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "The download failed.");
    } finally {
      setSaving(false);
    }
  }, [period, repo]);

  if (error?.old) {
    return <p className="mt-6 text-sm text-fg-muted">This server doesn&apos;t report this yet. Update CoderHelm to see it.</p>;
  }
  if (error) {
    return (
      <div className="mt-6">
        <Problem title="Couldn't load what merged pull requests took" onRetry={() => setAgain((n) => n + 1)} details={error.text}>
          Your data is not affected. Check your connection and try again.
        </Problem>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
      </div>
    );
  }

  const t = data.total;
  const was = data.previous;
  const out = data.not_counted;
  const change = (now: number | null, before: number | null | undefined) =>
    was
      ? { text: delta(now, before ?? null, "count", vs), tone: "flat" as const }
      : data.not_compared === "run_records_were_partial" && t.enough
        ? { text: "Not compared: older runs kept only part of their tokens", tone: "flat" as const }
        : undefined;
  const merged = plural(t.merged_prs, "merged PR");
  const people = touchWords(t.touches);
  const unknown = t.touches.prs_not_recorded;
  const weeks = data.weeks.filter((w) => w.cost.enough);
  const onPlans = t.claude_plan_tokens > 0;

  const costHead = ["Merged PRs", "Tokens per PR", "All tokens", "On attempts that didn't merge", ...(onPlans ? ["On Claude plans"] : []), "Times a person stepped in"];
  const costCells = (c: WorkCost) => [
    c.merged_prs.toLocaleString(),
    average(c),
    tokens(c.tokens),
    tokens(c.unmerged_tokens),
    ...(onPlans ? [tokens(c.claude_plan_tokens)] : []),
    touchCount(c.touches),
  ];

  return (
    <div className={loading ? "opacity-60 transition-opacity" : ""} data-testid="merged-pr-cost">
      <Section
        title="What it took to get a pull request merged"
        id="merged-pr-cost"
        description={`Work started in ${span} that has finished, with failed runs and closed pull requests counted in. Reviews, chat and reading logs aren't tied to one pull request, so they aren't here.`}
        actions={
          <button type="button" className={secondaryButton} onClick={() => void download()} disabled={saving || t.runs === 0} data-testid="merged-pr-csv">
            {saving ? "Downloading…" : "Download CSV"}
          </button>
        }
      >
        {saveError && <p role="alert" className="mb-3 text-sm text-bad">{saveError}</p>}
        {t.runs === 0 ? (
          <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">No work started in {span} has finished yet.</p>
        ) : (
          <StatGrid>
            {t.enough ? (
              <StatTile testId="tile-cost-tokens" label="Tokens per merged PR" value={average(t)} delta={change(t.tokens_per_pr, was?.tokens_per_pr)} note={`${tokens(t.tokens)} tokens over ${merged}`} />
            ) : (
              <StatTile testId="tile-cost-tokens" label="Tokens used" value={tokens(t.tokens)} note={`${t.merged_prs ? `On ${merged}` : "Nothing merged yet"}. The average shows from 5.`} />
            )}
            <StatTile
              testId="tile-cost-unmerged"
              label="On attempts that didn't merge"
              value={tokens(t.unmerged_tokens)}
              delta={change(t.unmerged_tokens, was?.unmerged_tokens)}
              note={t.unmerged_runs ? `${plural(t.unmerged_runs, "run")} failed or had the pull request closed` : "Every attempt merged"}
            />
            <StatTile
              testId="tile-cost-people"
              label={t.enough ? "Times a person stepped in, per PR" : "Times a person stepped in"}
              value={t.enough ? `${unknown ? "At least " : ""}${t.touches_per_pr}` : touchCount(t.touches)}
              delta={unknown || was?.touches.prs_not_recorded ? undefined : change(t.touches_per_pr, was?.touches_per_pr)}
              note={[people, unknown ? `Commits and reviews aren't on record for ${plural(unknown, "PR")}` : ""].filter(Boolean).join(". ") || "Nobody had to"}
            />
            {onPlans && (
              <StatTile
                testId="tile-cost-plans"
                label="On people's Claude plans"
                value={tokens(t.enough && t.claude_plan_tokens_per_pr != null ? t.claude_plan_tokens_per_pr : t.claude_plan_tokens)}
                delta={change(t.claude_plan_tokens_per_pr, was?.claude_plan_tokens_per_pr)}
                note={`${t.enough ? "Per merged PR. " : ""}Used on their own machines, not in the other numbers`}
              />
            )}
          </StatGrid>
        )}
        {out.open_runs + out.no_change_runs > 0 && (
          <p className="mt-3 text-sm text-fg-muted" data-testid="cost-not-counted">
            Not counted:{" "}
            {[
              out.open_runs ? `${plural(out.open_runs, "run")} still open (${tokens(out.open_tokens)} tokens so far)` : "",
              out.no_change_runs ? `${plural(out.no_change_runs, "run")} that needed no change (${tokens(out.no_change_tokens)} tokens)` : "",
            ].filter(Boolean).join("; ")}
            .
          </p>
        )}
      </Section>

      {t.runs > 0 && (
        <>
          {data.weeks.length > 0 && (
            <Section title="By week" id="cost-weeks" description="Each pull request is in the week its first run started, with everything it took. A week with fewer than 5 merged pull requests is marked too few: it has no average.">
              {weeks.length >= 3 ? (
                <ChartCard title="Tokens per merged PR, by week" table={<WeekTable data={data} head={costHead} cells={costCells} />}>
                  <div className="h-56" role="img" aria-label={`Bar chart of tokens per merged pull request by week. ${plural(data.weeks.length - weeks.length, "week")} marked too few for an average.`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.weeks.map((w) => ({ week: w.start, value: w.cost.enough ? w.cost.tokens_per_pr : null, few: w.cost.enough ? null : 0, merged: w.cost.merged_prs }))} barCategoryGap="20%">
                        <CartesianGrid vertical={false} stroke={CHART.grid} />
                        <XAxis dataKey="week" tickFormatter={shortDay} {...axis} minTickGap={24} />
                        <YAxis width={44} tickFormatter={(v: number) => tokens(v)} {...axis} />
                        <Tooltip cursor={{ fill: CHART.cursorFill }} content={WeekTip} />
                        <Bar dataKey="value" stackId="week" name="Per merged PR" fill={SERIES.first} stroke={TOKENS.raised} strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={36} />
                        <Bar dataKey="few" stackId="week" maxBarSize={36} isAnimationActive={false}>
                          <LabelList dataKey="few" content={(p) => <TooFewMark {...(p as MarkAt)} upright={data.weeks.length > 6} />} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              ) : (
                <WeekTable data={data} head={costHead} cells={costCells} />
              )}
            </Section>
          )}

          {!repo && data.by_repo.length > 1 && (
            <Section title="By repository" id="cost-repos">
              <Table label="What merged pull requests took, by repository" head={["Repository", ...costHead]} rows={data.by_repo.map((r) => [r.name || "No repository picked", ...costCells(r.cost)])} empty="No repositories." />
            </Section>
          )}

          <Section title="By kind of work" id="cost-kinds">
            <Table label="What merged pull requests took, by kind of work" head={["Kind of work", ...costHead]} rows={data.by_kind.map((r) => [kindLabel(r.name), ...costCells(r.cost)])} empty="No work." />
          </Section>

          {data.heaviest.length > 0 && (
            <Section title="Took the most" id="cost-heaviest" description="Each with the attempts before it on the same ticket, and why.">
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="cost-heaviest-list">
                {data.heaviest.map((h) => (
                  <li key={`${h.repo}#${h.pr_number}`} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-72">
                      <RunLink id={h.run_id} title={h.title} sub={<>{h.repo}<PrLink url={h.pr_url} number={h.pr_number} />{" · "}{kindLabel(h.kind)}</>} />
                      <p className="mt-1 text-sm text-fg-muted">{h.why.join(" ")}</p>
                    </div>
                    <dl className="flex shrink-0 gap-6 text-sm">
                      <Fact label="Tokens" value={tokens(h.tokens)} />
                      {onPlans && <Fact label="Claude plan" value={tokens(h.claude_plan_tokens)} />}
                      <Fact label="Stepped in" value={touchCount(h.touches)} title={touchWords(h.touches)} />
                    </dl>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

type MarkAt = { x?: number | string; y?: number | string; width?: number | string; value?: unknown };

/** Marks a week without an average on the chart's baseline; upright where the weeks are too narrow for a line of text. */
function TooFewMark({ x, y, width, value, upright }: MarkAt & { upright: boolean }) {
  if (value !== 0) return null;
  const cx = Number(x) + Number(width) / 2;
  const by = Number(y) - 8;
  if (!Number.isFinite(cx) || !Number.isFinite(by)) return null;
  return (
    <text
      x={cx}
      y={by}
      fill={CHART.tick}
      fontSize={CHART.fontSize}
      textAnchor={upright ? "start" : "middle"}
      dominantBaseline={upright ? "middle" : "auto"}
      transform={upright ? `rotate(-90 ${cx} ${by})` : undefined}
      data-testid="cost-week-too-few"
    >
      {TOO_FEW}
    </text>
  );
}

type WeekPoint = { value: number | null; merged: number };

function WeekTip({ active, payload, label }: { active?: boolean; payload?: readonly { payload?: WeekPoint }[]; label?: string | number }) {
  const at = payload?.[0]?.payload;
  if (!at) return null;
  const enough = at.value != null;
  return (
    <ChartTip
      active={active}
      label={String(label ?? "")}
      labelFormat={(d) => `Week of ${shortDay(d)}`}
      payload={[enough ? { name: "Per merged PR", value: at.value as number, color: SERIES.first } : { name: "Merged PRs, too few for an average", value: at.merged, color: CHART.tick }]}
      format={enough ? (v) => `${tokens(v)} tokens` : undefined}
    />
  );
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title || undefined}>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="tabular-nums text-fg">{value}</dd>
    </div>
  );
}

function WeekTable({ data, head, cells }: { data: MergedPrCost; head: string[]; cells: (c: WorkCost) => string[] }) {
  return <Table label="What merged pull requests took, by week" head={["Week", ...head]} rows={data.weeks.map((w) => [dayRange(w.start, w.end), ...cells(w.cost)])} empty="No weeks." />;
}
