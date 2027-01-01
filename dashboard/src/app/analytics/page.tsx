"use client";

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, type Analytics, type DeliveryAnalytics, type Stats, type AnalyticsCiOutcomes, type AnalyticsComparison, type AnalyticsCounts, type AnalyticsPeriod } from "@/lib/api";
import { CardSkeleton, ChartSkeleton } from "@/components/skeleton";
import { StatGrid, StatTile } from "@/components/stat-tile";
import { Problem } from "@/components/problem";
import { Tabs } from "@/components/tabs";
import { useSearchParams } from "next/navigation";
import { Segmented } from "@/components/segmented";
import { Callout } from "@/components/callout";
import { inputClass } from "@/components/ui";
import { Page, PageHeader, Section } from "@/components/page";
import { RepoFilter, formatDuration, formatMs } from "@/components/list";
import { ChartCard, ChartTip, SERIES, Table, axis, delta, shortDay } from "@/components/charts";
import { DecisionsSection } from "./decisions";
import { SecuritySection } from "./security";
import { InfraSecuritySection } from "./infra-security";
import { MergedPrCostView } from "./merged-pr-cost";
import { TokenTiles, TokenUseSection } from "./token-use";
import { CHART } from "@/lib/tokens";
import { runHref } from "@/lib/links";

const PERIODS: { value: `${AnalyticsPeriod}`; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "mtd", label: "This month" },
];

const MINUTES_KEY = "coderhelm.analytics.minutesPerPr";

// ── Formatting ─────────────────────────────────────────────────────────────

const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const count = (v: number) => v.toLocaleString();
function hours(v: number | null | undefined) {
  if (v == null) return "—";
  if (v < 1) return `${Math.max(1, Math.round(v * 60))} min`;
  if (v < 48) return `${v.toFixed(v < 10 ? 1 : 0)} h`;
  return `${(v / 24).toFixed(1)} days`;
}
function tokens(v: number) {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(Math.round(v));
}
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
/** All four token parts (new input, cache read, cache write, output), the measure of what CoderHelm used. */
const totalTokens = (s: { tokens?: number; tokens_in: number; tokens_out: number }) => s.tokens ?? s.tokens_in + s.tokens_out;
const perPr = (s: { tokens?: number; tokens_in: number; tokens_out: number; prs_merged: number; tokens_per_merged_pr?: number | null }) =>
  s.tokens_per_merged_pr ?? (s.prs_merged ? Math.round(totalTokens(s) / s.prs_merged) : null);

// ── Pieces ─────────────────────────────────────────────────────────────────

/** One number: the shared stat tile, with the change in neutral ink (the reader judges). */
function Tile({ label, value, change, basis, testId }: { label: string; value: string; change?: string; basis?: string; testId?: string }) {
  return <StatTile testId={testId} label={label} value={value} delta={change ? { text: change, tone: "flat" } : undefined} note={basis} />;
}

/** People's ratings of reviews, as the share rated helpful. */
function RatingsTile({ up, down }: { up: number; down: number }) {
  const rated = up + down;
  if (rated === 0) return <Tile label="Rated helpful" value="—" basis="No ratings yet" />;
  return (
    <Tile
      label="Rated helpful"
      value={pct(up / rated)}
      basis={`${count(up)} of ${plural(rated, "rating")} on the Reviewer page`}
    />
  );
}

function actorLabel(a: string) {
  return ({ reviewer: "Reviewer", planner: "Planner", coder: "Coding agent", people: "People in the dashboard" } as Record<string, string>)[a] ?? a;
}
function stepLabel(s: string) {
  return ({ triage: "Triage", plan: "Planning", implement: "Writing code", test: "Testing", ci_fix: "Fixing CI", review: "Self-review", feedback: "Answering feedback", pr: "Opening the PR", security: "Security check" } as Record<string, string>)[s] ?? s.replace(/_/g, " ");
}
function sourceLabel(s: string) {
  return ({ github: "GitHub issues", jira: "Jira", alert: "Alerts", other: "Other" } as Record<string, string>)[s] ?? s;
}
/** People first, then CoderHelm's own work, then runs that recorded nobody; most runs first inside each. */
function peopleRows(people: Analytics["people"]) {
  const order = (r: Analytics["people"][number]) => (r.kind === "coderhelm" ? 1 : r.kind === "not_recorded" || !r.person ? 2 : 0);
  return [...people].sort((a, b) => order(a) - order(b) || b.runs - a.runs).map((r) => [r.person || "Not recorded", r.runs, r.merged]);
}

/**
 * Calls this month whose tokens are not exactly what the model reported: the
 * reply broke off, so its output was estimated (3 bytes a token), or the usage
 * was written later from the fallback queue. Shown only when there are any.
 */
function UsageNote({ stats }: { stats: Stats | null }) {
  const estimated = stats?.estimated_calls ?? 0;
  const recovered = stats?.recovered_calls ?? 0;
  if (estimated <= 0 && recovered <= 0) return null;
  const parts = [
    estimated > 0 && {
      key: "estimated",
      text: `${plural(estimated, "call")} estimated`,
      why: "The reply broke off before the model reported its usage, so its output tokens were estimated from the text received (about 3 bytes a token).",
    },
    recovered > 0 && {
      key: "recovered",
      text: `${count(recovered)} recovered late`,
      why: "Saving the usage failed at first, so it was queued and added later. Nothing was lost.",
    },
  ].filter((x): x is { key: string; text: string; why: string } => !!x);
  return (
    <div className="mt-3 text-xs text-fg-muted" data-testid="usage-note">
      <p>
        Token totals this month include{" "}
        {parts.map((x, i) => (
          <span key={x.key}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <span title={x.why} className="cursor-help underline decoration-dotted underline-offset-2">{x.text}</span>
          </span>
        ))}
        .
      </p>
      <ul className="sr-only">
        {parts.map((x) => (
          <li key={x.key}>{`${x.text}: ${x.why}`}</li>
        ))}
      </ul>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

/** The page's views, as tabs: each keeps one subject on screen instead of one 5,000px column. */
const TABS = [
  { value: "overview", label: "Overview" },
  { value: "trends", label: "Compared" },
  { value: "tokens", label: "Token use" },
  { value: "merged-prs", label: "Per merged PR" },
  { value: "reliability", label: "Reliability" },
  { value: "teams", label: "Teams and repos" },
  { value: "security", label: "Security" },
  { value: "lookups", label: "Lookups" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export default function AnalyticsPageRoute() {
  return (
    <Suspense fallback={null}>
      <AnalyticsPage />
    </Suspense>
  );
}

function AnalyticsPage() {
  const params = useSearchParams();
  const asked = params.get("tab");
  const tab: Tab = (TABS.find((t) => t.value === asked)?.value ?? "overview") as Tab;
  const [period, setPeriod] = useState<AnalyticsPeriod>(30);
  const [repo, setRepo] = useState("");
  const [data, setData] = useKept<Analytics | null>(`analytics:${period}:${repo}`, null, { carry: true });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!data);
  const [repoNames, setRepoNames] = useState<string[]>([]);
  // This month's counters, only for the note on estimated and late calls; the page works without them.
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    api
      .getStats()
      .then((r) => setStats(r.month))
      .catch(() => setStats(null));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getAnalytics(period, repo || undefined);
      setData(res);
      // Keep the picker's full list while one repo is shown.
      if (!repo) setRepoNames(res.repo_names);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setLoading(false);
    }
  }, [period, repo]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Page>
      <PageHeader
        title="Analytics"
        lead="What CoderHelm delivered, the tokens it used, and where it struggles. Every number comes from your runs, reviews and lookups."
      />

      <Tabs label="Analytics views" items={TABS.map((t) => ({ value: t.value, label: t.label, href: t.value === "overview" ? "/analytics" : `/analytics?tab=${t.value}` }))} value={tab} />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Segmented label="Period" options={PERIODS} value={`${period}` as `${AnalyticsPeriod}`} onChange={(v) => setPeriod(v === "mtd" ? "mtd" : (Number(v) as AnalyticsPeriod))} />
        <RepoFilter value={repo} onChange={setRepo} repos={repoNames} />
      </div>

      {tab === "overview" && <DeliveriesCard />}
      {tab === "security" && (
        <>
          <SecuritySection days={period === "mtd" ? new Date().getUTCDate() : period} />
          <InfraSecuritySection />
        </>
      )}

      {tab === "merged-prs" && (
        <MergedPrCostView
          period={period}
          repo={repo}
          span={period === "mtd" ? "this month so far" : `the last ${period} days`}
          vs={period === "mtd" ? "vs the same days last month" : `vs previous ${period} days`}
        />
      )}

      {tab === "security" || tab === "merged-prs" ? null : error ? (
        <div className="mt-6">
          <Problem title="Couldn't load analytics" onRetry={() => void load()} details={error}>
            Your data is not affected. Check your connection and try again.
          </Problem>
        </div>
      ) : loading && !data ? (
        <div className="mt-6 space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
          <ChartSkeleton />
        </div>
      ) : data ? (
        <Body data={data} loading={loading} stats={stats} tab={tab} />
      ) : null}
    </Page>
  );
}

function Body({ data, loading, stats, tab }: { data: Analytics; loading: boolean; stats: Stats | null; tab: Tab }) {
  const s = data.summary;
  const p = data.previous;
  const d = data.days;
  const mtd = data.basis === "month_to_date";
  /** "the last 30 days", or "this month so far". */
  const span = mtd ? "this month so far" : `the last ${d} days`;
  const vs = mtd ? "vs the same days last month" : `vs previous ${d} days`;
  const nothing = s.runs === 0 && data.reviews.posted === 0 && data.lookups.total === 0;

  if (nothing) {
    return (
      <div className="mt-6 rounded-lg border border-line bg-surface p-6 text-sm text-fg-muted">
        <p className="text-fg">Nothing to show for {span} yet.</p>
        <p className="mt-1">Numbers appear here as CoderHelm works on tickets, reviews pull requests and looks things up. Try a longer period, or another repository.</p>
      </div>
    );
  }

  return (
    <div className={loading ? "opacity-60 transition-opacity" : ""} data-testid={`analytics-${tab}`}>
      {tab === "overview" && (
        <>
      <Section title="Is it worth it" id="worth">
        <StatGrid>
          <Tile testId="tile-merged" label="PRs merged" value={count(s.prs_merged)} change={delta(s.prs_merged, p.prs_merged, "count", vs)} basis={`${plural(s.prs_opened, "PR")} opened, ${count(s.prs_open)} still open`} />
          <Tile testId="tile-merge-rate" label="Merge rate" value={pct(s.merge_rate)} change={delta(s.merge_rate, p.merge_rate, "rate", vs)} basis={s.prs_dropped == null ? "Merged out of opened" : `Merged out of merged and dropped. ${count(s.prs_cleaned_up ?? 0)} old ones cleaned up and ${count(s.prs_replaced ?? 0)} replaced aren't counted.`} />
          <Tile testId="tile-time-to-merge" label="Median time to merge" value={hours(s.median_hours_to_merge)} change={delta(s.median_hours_to_merge, p.median_hours_to_merge, "hours", vs)} basis={s.time_to_merge_known ? `From ${plural(s.time_to_merge_known, "merged PR")}` : "Recorded for PRs merged from now on"} />
          {data.token_use ? (
            <TokenTiles tu={data.token_use} span={span} vs={vs} />
          ) : (
            // An older server: every run's tokens over the merged PRs, the only figure it has.
            <Tile testId="tile-tokens-per-pr" label="Tokens per merged PR" value={perPr(s) == null ? "—" : tokens(perPr(s)!)} change={delta(perPr(s), perPr(p), "count", vs)} basis={`${tokens(totalTokens(s))} tokens across ${plural(s.runs, "run")}, failed and unmerged ones included`} />
          )}
          <Tile testId="tile-untouched" label="Merged as written" value={s.edits_known ? pct(s.merged_untouched / s.edits_known) : "—"} basis={s.edits_known ? `${count(s.merged_untouched)} of ${plural(s.edits_known, "merged PR")} had no commits from people` : "Recorded for PRs merged from now on"} />
          <Tile testId="tile-ci" label="Red CI fixed by CoderHelm" value={pct(data.ci.fix_rate)} basis={data.ci.runs_with_red_ci ? `${count(data.ci.fixed_by_coderhelm)} of ${plural(data.ci.runs_with_red_ci, "run")} went green after its fixes` : "No red CI on CoderHelm's PRs"} />
          <Tile testId="tile-findings" label="Review findings acted on" value={pct(data.reviews.acted_on_rate)} basis={data.reviews.outcomes_known_reviews ? `${count(data.reviews.findings_fixed)} fixed in code, ${count(data.reviews.findings_settled_by_person)} settled by a person` : "Counted from re-reviews from now on"} />
          <Tile testId="tile-failed" label="Failed runs" value={count(s.failed_runs)} change={delta(s.failed_runs, p.failed_runs, "count", vs)} basis={s.runs ? `${pct(s.failure_rate)} of runs${s.failed_then_retried ? `, ${count(s.failed_then_retried)} retried by a person` : ""}${s.closed_runs ? `, ${plural(s.closed_runs, "run")} closed by a person, not counted` : ""}` : undefined} />
        </StatGrid>
        <UsageNote stats={stats} />
      </Section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="PRs opened and merged per day"
          table={<Table label="PRs per day" head={["Day", "Opened", "Merged"]} rows={data.daily.map((r) => [shortDay(r.day), r.prs_opened, r.merged])} empty="No days." />}
        >
          <div className="h-56" role="img" aria-label="Bar chart of pull requests opened and merged per day">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily} barGap={2} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="day" tickFormatter={shortDay} {...axis} minTickGap={24} />
                <YAxis allowDecimals={false} width={28} {...axis} />
                <Tooltip cursor={{ fill: CHART.cursorFill }} content={<ChartTip />} />
                <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} iconType="circle" iconSize={8} />
                <Bar dataKey="prs_opened" name="Opened" fill={SERIES.first} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="merged" name="Merged" fill={SERIES.second} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard
          title={s.cost_basis === "metered" ? "Tokens per day, every model call" : "Tokens per day, runs only"}
          table={<Table label="Tokens per day" head={["Day", "Tokens", "Runs"]} rows={data.daily.map((r) => [shortDay(r.day), tokens(r.tokens ?? 0), r.runs])} empty="No days." />}
        >
          {data.daily.every((r) => !r.tokens) ? (
            <div className="flex h-56 items-center justify-center text-sm text-fg-muted" data-testid="tokens-empty">No AI usage recorded in this period.</div>
          ) : (
          <div className="h-56" role="img" aria-label="Bar chart of tokens used per day">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="day" tickFormatter={shortDay} {...axis} minTickGap={24} />
                <YAxis width={44} tickFormatter={(v: number) => tokens(v)} {...axis} />
                <Tooltip cursor={{ fill: CHART.cursorFill }} content={<ChartTip format={(v) => `${tokens(v)} tokens`} />} />
                <Bar dataKey="tokens" name="Tokens" fill={SERIES.first} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          )}
        </ChartCard>
      </div>

      <TimeSaved merged={s.prs_merged} span={span} />
        </>
      )}

      {tab === "trends" &&
        (data.comparison ? (
          <Comparison c={data.comparison} period={data.period} previous={data.previous_period} mtd={mtd} />
        ) : (
          <p className="mt-10 rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">No comparison for this period yet.</p>
        ))}

      {tab === "tokens" && <TokenUseSection tu={data.token_use} span={span} vs={vs} />}

      {tab === "reliability" && (
        <>
      <Section title="Where it struggles" id="struggles" description="Failed runs grouped by what went wrong, those a person retried included. Open the latest run of a group: its page says what to do next.">
        <FailureTable data={data} span={span} />
        {(data.ci.runs_with_red_ci > 0 || (data.ci.red_on_base_runs ?? 0) > 0) && (
          <p className="mt-3 text-sm text-fg-muted" data-testid="ci-line">
            CI went red on {plural(data.ci.runs_with_red_ci, "run")}
            {(data.ci.red_on_base_runs ?? 0) > 0 && <>, plus {plural(data.ci.red_on_base_runs ?? 0, "run")} red only on failures that aren&apos;t the change&apos;s (a check that already fails on the base branch, or a test its fix round showed fails outside the change)</>}
            . CoderHelm tried {plural(data.ci.fix_attempts, "fix", "fixes")}, pushed {plural(data.ci.fix_commits, "change")}, and {count(data.ci.fixed_by_coderhelm)} ended green after its fixes.
          </p>
        )}
        {data.ci.outcomes && <CiOutcomes ci={data.ci} outcomes={data.ci.outcomes} />}
        {!!((data.ci.ended_wrong?.completed_with_red_ci ?? 0) + (data.ci.ended_wrong?.completed_after_stop ?? 0)) && (
          <p className="mt-3 text-sm text-bad" data-testid="ended-wrong" role="status">
            {(data.ci.ended_wrong?.completed_with_red_ci ?? 0) > 0 && (
              <>
                {plural(data.ci.ended_wrong?.completed_with_red_ci ?? 0, "run")} ended done with its CI still red
                {data.ci.ended_wrong?.completed_red_runs?.[0] && (
                  <> (<Link href={runHref(data.ci.ended_wrong.completed_red_runs[0])} className="underline-offset-2 hover:underline">newest</Link>)</>
                )}
                .{" "}
              </>
            )}
            {(data.ci.ended_wrong?.completed_after_stop ?? 0) > 0 && (
              <>
                {plural(data.ci.ended_wrong?.completed_after_stop ?? 0, "run")} ended done after stopping with work left
                {data.ci.ended_wrong?.completed_after_stop_runs?.[0] && (
                  <> (<Link href={runHref(data.ci.ended_wrong.completed_after_stop_runs[0])} className="underline-offset-2 hover:underline">newest</Link>)</>
                )}
                .{" "}
              </>
            )}
            Neither should happen: tell CoderHelm support.
          </p>
        )}
        {!!data.loops_stopped?.total && <LoopsStopped stopped={data.loops_stopped} />}
        {!!data.waiting?.total && <Waiting waiting={data.waiting} />}
      </Section>

      <DecisionsSection days={d} />

      <Section title="Reviews" id="reviews" description="Pull request reviews CoderHelm posted, and what became of the findings it raised before.">
        <StatGrid>
          <Tile label="Reviews posted" value={count(data.reviews.posted)} change={delta(s.reviews, p.reviews, "count", vs)} basis={`On ${plural(data.reviews.prs_reviewed, "PR")}`} />
          <Tile label="Approved / changes asked / comments" value={`${count(data.reviews.approve)} / ${count(data.reviews.request_changes)} / ${count(data.reviews.comment)}`} />
          <Tile label="Findings raised" value={count(data.reviews.findings)} basis={data.reviews.questions ? `${plural(data.reviews.questions, "question")} answered too` : undefined} />
          <RatingsTile up={data.reviews.thumbs_up} down={data.reviews.thumbs_down} />
        </StatGrid>
      </Section>

        <Section title="Where the work goes" id="steps" description={`Tokens and time by step, over ${d > data.steps_window_days ? `the last ${data.steps_window_days} days` : span} (step details are kept for ${data.steps_window_days} days).`}>
          <Table
            label="By step"
            head={["Step", "Times", "Tokens", "Avg time"]}
            rows={data.steps.map((r) => [stepLabel(r.step), r.count, tokens(r.tokens_in + r.tokens_out), formatDuration(r.avg_seconds)])}
            empty="No step details in this period."
          />
        </Section>

        <Section title="Recently failed" id="failed">
          <Table
            label="Recently failed"
            head={["Run", "Reason"]}
            grow={[1]}
            rows={data.failed_recent.map((r) => [
              <span key={r.run_id} className="block min-w-0">
                <Link href={runHref(r.run_id)} className="text-fg underline-offset-2 hover:underline">{r.title || `Run ${r.run_id}`}</Link>
                <span className="block text-xs text-fg-muted">
                  {r.repo}
                  {r.stage && <>{" · "}{stepLabel(r.stage)}</>}
                  {r.retried && <>{" · "}retried by a person</>}
                </span>
              </span>,
              <span key="reason" className="text-xs text-fg-secondary" title={r.reason}>{r.reason}</span>,
            ])}
            empty={`No failed runs in ${span}.`}
          />
        </Section>
        </>
      )}

      {tab === "teams" && (
        <>
      <Section title="By repository" id="repos">
        <Table
          label="By repository"
          head={["Repository", "Runs", "PRs", "Merged", "Merge rate", "Failed", "Reviews", "Tokens"]}
          rows={data.repos.map((r) => [r.repo || "—", r.runs, r.prs, r.merged, pct(r.merge_rate), r.failed, r.reviews, tokens(r.tokens ?? 0)])}
          empty="No repositories in this period."
        />
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Where tickets come from" id="sources">
          <Table
            label="By ticket source"
            head={["Source", "Runs", "PRs", "Merged", "Merge rate"]}
            rows={data.sources.map((r) => [sourceLabel(r.source), r.runs, r.prs, r.merged, pct(r.merge_rate)])}
            empty="No runs in this period."
          />
        </Section>
        <Section title="Who asks for work" id="people" description="One row per person, however Jira, GitHub or the dashboard named them.">
          <Table
            label="By person"
            head={["Person", "Runs", "Merged"]}
            rows={peopleRows(data.people)}
            empty="No runs in this period."
          />
        </Section>
      </div>

        <Section title="Recently merged" id="merged">
          <Table
            label="Recently merged"
            head={["Pull request", "Time to merge", "People's commits"]}
            rows={data.merged_recent.map((r) => [
              <span key={r.run_id} className="block min-w-0">
                <Link href={runHref(r.run_id)} className="text-fg underline-offset-2 hover:underline">{r.title || `Run ${r.run_id}`}</Link>
                <span className="block text-xs text-fg-muted">
                  {r.repo}
                  {r.pr_url && (
                    <>
                      {" · "}
                      <a href={r.pr_url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">#{r.pr_number}</a>
                    </>
                  )}
                </span>
              </span>,
              hours(r.hours_to_merge),
              r.human_commits == null ? "—" : r.human_commits,
            ])}
            empty={`No merged PRs in ${span}.`}
          />
        </Section>
        </>
      )}

      {tab === "lookups" && (
        <Section title="Data source lookups" id="lookups" description={data.lookups.total ? `${plural(data.lookups.total, "lookup")}: ${count(data.lookups.refused)} refused by the read-only rules, ${count(data.lookups.failed)} failed.` : undefined}>
          <Table
            label="Lookups by source"
            head={["Source", "Lookups", "Refused", "Failed"]}
            rows={data.lookups.by_source.map((r) => [r.source, r.total, r.refused, r.failed])}
            empty="No lookups in this period."
          />
          {data.lookups.by_actor.length > 0 && (
            <div className="mt-6">
              <Table
                label="Lookups by who asked"
                head={["Who looked things up", "Lookups"]}
                rows={data.lookups.by_actor.map((a) => [actorLabel(a.actor), count(a.total)])}
                empty="No lookups in this period."
              />
            </div>
          )}
        </Section>
      )}
    </div>
  );
}

// ── Compared with the period before ───────────────────────────────────────

/** Keeps "1–22" together; a narrow column may still put the month above it. */
const JOIN = "\u2060";

/** "Sep 1–22", or "Aug 24 – Sep 22" across months. The end is exclusive. */
function range(start: string, end: string) {
  const a = new Date(start);
  const b = new Date(new Date(end).getTime() - 1);
  const month = (d: Date) => d.toLocaleDateString(undefined, { month: "short", timeZone: "UTC" });
  if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) {
    return a.getUTCDate() === b.getUTCDate() ? `${month(a)} ${a.getUTCDate()}` : `${month(a)} ${a.getUTCDate()}${JOIN}–${JOIN}${b.getUTCDate()}`;
  }
  return `${shortDay(a.toISOString().slice(0, 10))} – ${shortDay(b.toISOString().slice(0, 10))}`;
}

/** Changes smaller than this read as flat: a PR either way is noise. */
const FLAT_PCT = 3;

/** How the current number moved from the previous one: ↑ +12%, ↓ −11%, ↑ ×2.1, Flat, or New. */
function change(cur: number, prev: number): { text: string; tone: "up" | "down" | "flat" } {
  // From a real 0 the change is the count itself.
  if (prev === 0) return cur === 0 ? { text: "Flat", tone: "flat" } : { text: `↑ +${count(cur)}`, tone: "up" };
  const pctChange = ((cur - prev) / prev) * 100;
  if (Math.abs(pctChange) < FLAT_PCT) return { text: "Flat", tone: "flat" };
  if (cur / prev >= 2) return { text: `↑ ×${(cur / prev).toFixed(1)}`, tone: "up" };
  const rounded = Math.round(Math.abs(pctChange));
  return pctChange > 0 ? { text: `↑ +${rounded}%`, tone: "up" } : { text: `↓ −${rounded}%`, tone: "down" };
}

const TONE = { up: "text-good", down: "text-bad", flat: "text-fg-muted" };

/** How far the count of earlier deploys got: "12 of 40 repositories" once the first pass reports, and when it resumes while it waits out GitHub's hourly limit. */
function countingProgress(p: AnalyticsComparison["deploys_backfill_progress"]) {
  if (!p || p.total <= 0) return null;
  const done = `${count(p.read)} of ${plural(p.total, "repository", "repositories")}`;
  const at = p.resumes_at ? new Date(p.resumes_at) : null;
  if (!at || Number.isNaN(at.getTime())) return done;
  const hhmm = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${done}, resumes at ${hhmm} after GitHub's hourly limit`;
}

function Change({ cur, prev, comparable = true, counting = false, progress = null }: { cur: number; prev: number; comparable?: boolean; counting?: boolean; progress?: string | null }) {
  if (counting) return <span className="text-fg-subtle">{progress ? `Counting earlier deploys: ${progress}` : "Counting earlier deploys…"}</span>;
  if (!comparable) return <span className="text-fg-subtle">Not comparable</span>;
  const c = change(cur, prev);
  return <span className={`font-medium ${TONE[c.tone]}`}>{c.text}</span>;
}

type Metric = { key: keyof AnalyticsCounts; label: string; sub?: boolean; note?: string; failed?: keyof AnalyticsCounts };

const METRICS: Metric[] = [
  { key: "tickets", label: "Tickets worked on" },
  { key: "runs", label: "Runs (including reruns)" },
  { key: "prs_opened", label: "PRs opened" },
  { key: "prs_merged", label: "PRs merged", note: "merged" },
  { key: "prs_reviewed", label: "PRs reviewed (distinct)" },
  { key: "reviews_posted", label: "Reviews posted" },
  { key: "approvals", label: "Approvals", sub: true },
  { key: "changes_requested", label: "Changes requested", sub: true },
  { key: "comments", label: "Plain comments", sub: true },
  { key: "repos", label: "Repositories covered" },
  { key: "people", label: "People who asked", note: "people" },
  { key: "deploys", label: "Deploys CoderHelm started", note: "deploys" },
  { key: "deploys_preview", label: "To preview", sub: true, note: "deploys", failed: "deploys_preview_failed" },
  { key: "deploys_staging", label: "To staging", sub: true, note: "deploys", failed: "deploys_staging_failed" },
  { key: "deploys_prod", label: "To production", sub: true, note: "deploys", failed: "deploys_prod_failed" },
  { key: "deploys_other", label: "To other environments", sub: true, note: "deploys", failed: "deploys_other_failed" },
  { key: "deploys_succeeded", label: "Succeeded", sub: true, note: "deploys" },
  { key: "deploys_failed", label: "Failed", sub: true, note: "deploys" },
];

/** Short toggle labels so the four fit side by side on a phone; the title names the metric in full. */
const CHART_METRICS = [
  { value: "prs_reviewed", label: "Reviewed", title: "PRs reviewed" },
  { value: "prs_opened", label: "Opened", title: "PRs opened" },
  { value: "tickets", label: "Tickets", title: "Tickets" },
  { value: "deploys", label: "Deploys", title: "Deploys CoderHelm started" },
] as const;
type ChartMetric = (typeof CHART_METRICS)[number]["value"];

function CompareTip({ active, payload, rows }: { active?: boolean; payload?: { name: string; value: number | null; color: string; payload: AnalyticsComparison["daily"][number] }[]; rows: AnalyticsComparison["daily"] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const day = (d: string | null) => (d ? shortDay(d) : "—");
  return (
    <div className="rounded-lg border border-line bg-canvas/95 px-3 py-2 shadow-popover">
      <p className="mb-1 text-xs text-fg-muted">Day {row.offset + 1} of {rows.length}</p>
      {payload.map((p, i) => (
        <div key={p.name} className="flex items-center gap-2 text-xs">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
          <span className="text-fg-muted">{i === 0 ? day(row.day) : day(row.previous_day)}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-fg">{p.value == null ? "—" : count(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** A count, with how many of its deploys failed when any did. */
function withFailed(x: AnalyticsCounts, m: Metric) {
  const failed = m.failed ? (x[m.failed] ?? 0) : 0;
  return failed > 0 ? `${count(x[m.key] ?? 0)} (${count(failed)} failed)` : count(x[m.key] ?? 0);
}

/** This period against the one before it: each thing counted once, from the records. */
function Comparison({ c, period, previous, mtd }: { c: AnalyticsComparison; period: { start: string; end: string }; previous: { start: string; end: string }; mtd: boolean }) {
  const [metric, setMetric] = useState<ChartMetric>("prs_reviewed");
  const cur = range(period.start, period.end);
  const prev = range(previous.start, previous.end);
  const full = c.previous_full && c.previous_full_period ? c.previous_full : null;
  const fullLabel = c.previous_full_period
    ? `All of ${new Date(c.previous_full_period.start).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" })}`
    : "";
  const label = CHART_METRICS.find((m) => m.value === metric)!.title;
  const prevKey = `previous_${metric}` as const;

  const notes: string[] = [];
  if (c.current.prs_open > 0) {
    notes.push(`PRs merged counts merges so far: ${plural(c.current.prs_open, "PR")} from ${cur} ${c.current.prs_open === 1 ? "is" : "are"} still open, so the latest period catches up as they merge.`);
  }
  const share = (x: AnalyticsCounts) => (x.reviews_posted ? x.comments / x.reviews_posted : 0);
  if (c.previous.reviews_posted > 0 && share(c.previous) - share(c.current) >= 0.2) {
    notes.push(`More reviews in ${prev} were posted as plain comments (${pct(share(c.previous))}, against ${pct(share(c.current))} now), before reviews approved or asked for changes. Compare reviews posted, not the split.`);
  }
  if (!c.people_comparable) {
    const recorded = (x: AnalyticsCounts, when: string) => `${count(x.runs_with_requester)} of ${plural(x.runs, "run")} in ${when}`;
    notes.push(`Who asked was recorded on ${recorded(c.previous, prev)} and ${recorded(c.current, cur)}, so people who asked is not compared: a jump from runs that recorded nobody would not be real.`);
  }
  const deployState = c.deploys_previous_state ?? (c.deploys_comparable ? "known" : "counting");
  notes.push(
    "Deploys CoderHelm started counts GitHub Actions deploy runs its app triggered (a deploy label it added, a push to its PR, a merge it made, a tag or release it created), by the environment the run deployed to. Runs a person starts or re-runs are not counted.",
  );
  const progress = countingProgress(c.deploys_backfill_progress);
  if (deployState === "counting") {
    notes.push(
      `Earlier deploys are still being read from GitHub's run history${progress ? ` (${progress} read so far)` : ""}, so ${prev} is not counted yet and ${cur} shows only what has been read so far. Both fill in as the rest is read.`,
    );
  } else if (deployState === "before_records") {
    const since = c.deploys_since ? new Date(c.deploys_since).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : "";
    notes.push(`Deploys are known from ${since}, so deploys are not compared: ${prev} started before that.`);
  }
  if (c.deploys_no_access?.length) {
    notes.push(
      `CoderHelm can't read workflow runs in ${plural(c.deploys_no_access.length, "repository", "repositories")} (${c.deploys_no_access.join(", ")}), so deploys there are not counted. Grant the app Actions: read on them.`,
    );
  }
  if (c.deploys_source_note) {
    notes.push(c.deploys_source_note);
  }
  if (c.deploys_not_read?.length) {
    notes.push(
      `CoderHelm could not read earlier deploys in ${plural(c.deploys_not_read.length, "repository", "repositories")} (${c.deploys_not_read.map((r) => (r.reason ? `${r.repo}: ${r.reason}` : r.repo)).join("; ")}), so deploys there before webhooks recorded them are not counted.`,
    );
  }

  // Phones keep the change in view; all of last month shows from the sm breakpoint.
  const cell = "px-1.5 py-2.5 text-right tabular-nums sm:px-4";
  const wide = "hidden sm:table-cell";

  return (
    <Section
      title="Compared with the period before"
      id="compare"
      description={`${cur} against ${prev}${mtd ? ", the same time into the month" : ""}. Each thing is counted once: a ticket with three runs is one ticket, a PR reviewed five times is one PR reviewed and five reviews.`}
    >
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-sm" aria-label="Compared with the period before">
          <thead>
            <tr className="border-b border-line text-xs text-fg-muted">
              <th scope="col" className="px-3 py-2.5 text-left font-medium sm:px-4">Metric</th>
              <th scope="col" className={`${cell} font-medium`}>{prev}</th>
              <th scope="col" className={`${cell} font-medium`}>{cur}</th>
              <th scope="col" className={`${cell} font-medium`}>Change</th>
              {full && <th scope="col" className={`${cell} ${wide} font-medium`}>{fullLabel}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {METRICS.map((m) => (
              <tr key={m.key}>
                <th scope="row" className={`min-w-0 px-3 py-2.5 text-left font-normal sm:px-4 ${m.sub ? "pl-6 text-fg-muted sm:pl-8" : "text-fg"}`}>
                  {m.sub ? "·\u00a0" : ""}
                  {m.label}
                </th>
                <td className={`${cell} text-fg-secondary`}>
                  {m.note === "deploys" && deployState === "counting" ? <span className="text-fg-subtle">Counting…</span> : withFailed(c.previous, m)}
                </td>
                <td className={`${cell} text-fg-secondary`}>
                  {withFailed(c.current, m)}
                  {m.note === "deploys" && deployState === "counting" && <span className="text-fg-subtle"> so far</span>}
                </td>
                <td className={cell}>
                  {m.note === "deploys" && deployState === "counting" ? (
                    m.sub ? <span className="text-fg-subtle">Counting…</span> : <Change cur={0} prev={0} counting progress={progress} />
                  ) : (
                    <Change cur={c.current[m.key]} prev={c.previous[m.key]} comparable={(m.note !== "people" || c.people_comparable) && (m.note !== "deploys" || deployState === "known")} />
                  )}
                </td>
                {full && <td className={`${cell} ${wide} text-fg-secondary`}>{m.note === "deploys" && deployState === "counting" ? "…" : withFailed(full, m)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {full && <p className="mt-2 text-xs text-fg-muted sm:hidden">{fullLabel} shows on a wider screen.</p>}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-fg-muted" data-testid="compare-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <ChartCard
          title={`${label} so far, ${cur} against ${prev}`}
          actions={<Segmented label="Chart metric" options={CHART_METRICS.map(({ value, label: l }) => ({ value, label: l }))} value={metric} onChange={(v) => setMetric(v)} />}
          table={
            <Table
              label={`${label} so far by day`}
              head={["Day", prev, cur]}
              rows={c.daily.map((r) => [`Day ${r.offset + 1}`, r[prevKey] == null ? "—" : count(r[prevKey]!), count(r[metric])])}
              empty="No days."
            />
          }
        >
          <div className="h-56" role="img" aria-label={`Line chart of ${label} so far by day, ${cur} against ${prev}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={c.daily}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="offset" tickFormatter={(o: number) => `Day ${o + 1}`} {...axis} minTickGap={24} />
                <YAxis allowDecimals={false} width={32} {...axis} />
                <Tooltip cursor={{ stroke: CHART.cursorLine }} content={<CompareTip rows={c.daily} />} />
                <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} iconType="circle" iconSize={8} />
                <Line type="monotone" dataKey={metric} name={cur} stroke={SERIES.first} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey={prevKey} name={prev} stroke={SERIES.second} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>
    </Section>
  );
}

/** Time saved is an estimate, so it only appears with the reader's own
 *  assumption, and the formula is shown beside the number. */
/** How each run whose CI went red ended up: every red run is in one row. */
function CiOutcomes({ ci, outcomes }: { ci: Analytics["ci"]; outcomes: AnalyticsCiOutcomes }) {
  const reasons = ci.gave_up_reasons ?? [];
  const gaveUp: ReactNode[][] = reasons.length
    ? reasons.map((r) => [`Gave up: ${r.reason}`, r.count])
    : [["Gave up", outcomes.gave_up]];
  const rows: ReactNode[][] = [
    ["Green after a CoderHelm fix", outcomes.green_after_fix],
    ["Green without a CoderHelm fix", outcomes.green_without_fix],
    ["Flaky: green on a re-run", outcomes.flaky],
    ["Red, not the change's: fails on the base branch or outside the change", outcomes.red_on_base],
    ...gaveUp,
    ["Still running", outcomes.running],
  ];
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-sm font-medium text-fg">CI outcomes</h3>
      <Table label="CI outcomes" head={["How red CI ended", "Runs"]} rows={rows} empty="No red CI." />
    </div>
  );
}

/** Failed runs by reason, with the step they failed in and how many a person retried. */
function FailureTable({ data, span }: { data: Analytics; span: string }) {
  const more = data.failures_more;
  const rows: ReactNode[][] = data.failures.map((f) => [
    <span key="reason" className="block min-w-0 text-fg" title={f.reason}>{f.reason}</span>,
    f.stage ? stepLabel(f.stage) : "—",
    f.count,
    f.retried == null ? "—" : f.retried,
    <Link key={f.last_run_id} href={runHref(f.last_run_id)} className="text-fg underline-offset-2 hover:underline">Open run</Link>,
  ]);
  if (more && more.reasons > 0) {
    rows.push([
      <span key="more" className="text-fg-muted">{`${plural(more.reasons, "other reason")}`}</span>,
      "—",
      more.runs,
      "—",
      "",
    ]);
  }
  return <Table label="Failures by reason" head={["Reason", "Step", "Runs", "Retried", "Latest"]} rows={rows} empty={`No failed runs in ${span}.`} />;
}

/** Runs that stopped for a person and still wait: what each waits for. */
function Waiting({ waiting }: { waiting: NonNullable<Analytics["waiting"]> }) {
  const rows: ReactNode[][] = waiting.reasons.map((r) => [
    r.reason === "Nothing recorded" ? (
      <span key="reason" className="text-warn" title="The run stopped for a person without saying what for. Open it, read its last notes, then retry or close it.">
        Nothing recorded: open the run, then retry or close it
      </span>
    ) : (
      r.reason
    ),
    r.count,
    <Link key={r.last_run_id} href={runHref(r.last_run_id)} className="text-fg underline-offset-2 hover:underline">Open run</Link>,
  ]);
  return (
    <div className="mt-4" data-testid="waiting">
      <h3 className="mb-2 text-sm font-medium text-fg">Waiting on a person ({count(waiting.total)})</h3>
      <Table label="Runs waiting on a person" head={["Waiting for", "Runs", "Latest"]} rows={rows} empty="None." />
    </div>
  );
}

/** Runs CoderHelm stopped for making no progress, handing them to a person. */
function LoopsStopped({ stopped }: { stopped: NonNullable<Analytics["loops_stopped"]> }) {
  const rows: ReactNode[][] = stopped.reasons.map((r) => [r.reason, r.count]);
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-sm font-medium text-fg">Runs stopped for no progress</h3>
      <Table label="Runs stopped for no progress" head={["Why", "Runs"]} rows={rows} empty="None." />
    </div>
  );
}

function TimeSaved({ merged, span }: { merged: number; span: string }) {
  const [minutes, setMinutes] = useState<string>("");
  useEffect(() => {
    try {
      setMinutes(window.localStorage.getItem(MINUTES_KEY) ?? "");
    } catch {
      /* storage unavailable: start empty */
    }
  }, []);
  const save = (v: string) => {
    setMinutes(v);
    try {
      window.localStorage.setItem(MINUTES_KEY, v);
    } catch {
      /* not remembered, still shown */
    }
  };
  const perPr = Number(minutes);
  const valid = minutes !== "" && Number.isFinite(perPr) && perPr > 0 && perPr <= 10_000;
  const total = useMemo(() => (valid ? (merged * perPr) / 60 : 0), [merged, perPr, valid]);
  return (
    <Section title="Time saved (your estimate)" id="saved" description="CoderHelm doesn't guess how long work would have taken you. Enter your own figure to see an estimate; it's remembered on this device.">
      <div className="rounded-lg border border-line bg-surface p-4 text-sm">
        <label htmlFor="minutes-per-pr" className="block text-sm font-medium text-fg">
          Minutes a person would spend on one pull request
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            id="minutes-per-pr"
            type="number"
            inputMode="numeric"
            min={1}
            value={minutes}
            onChange={(e) => save(e.target.value)}
            placeholder="e.g. 90"
            className={`${inputClass} !w-32`}
          />
          <span className="text-fg-muted">minutes</span>
        </div>
        {valid && (
          <p className="mt-3 text-fg" data-testid="time-saved">
            About <span className="font-semibold">{hours(total)}</span> of work in {span}.
            <span className="block text-xs text-fg-muted">{count(merged)} merged PRs × {perPr} minutes ÷ 60. An estimate from your number, not a measurement.</span>
          </p>
        )}
      </div>
    </Section>
  );
}

/**
 * The last 24 hours of deliveries (GitHub, the relay, Jira, alerts, email),
 * for admins: the Deliveries overview's numbers, linking there. Anyone who
 * can't open Settings, Deliveries sees nothing, and a failed read hides it.
 */
function DeliveriesCard() {
  const [d, setD] = useState<DeliveryAnalytics | null>(null);
  useEffect(() => {
    let live = true;
    api
      .getDeliveryAnalytics({ period: "24h" })
      .then((r) => live && setD(r))
      .catch(() => live && setD(null));
    return () => {
      live = false;
    };
  }, []);
  // Anyone who can't open Deliveries gets a refusal: show nothing then.
  if (!d?.summary) return null;
  const s = d.summary;
  const rate = s.success_rate == null ? "None yet" : `${(s.success_rate * 100).toFixed(s.success_rate >= 0.9995 ? 0 : 1)}%`;
  const tone = s.success_rate == null ? "neutral" : s.success_rate >= 0.95 ? "success" : s.success_rate >= 0.8 ? "warning" : "danger";
  return (
    <Section
      title="Deliveries"
      id="deliveries"
      description="Events in and messages out in the last 24 hours: GitHub, the relay, Jira, alerts and email."
      actions={
        <Link href="/settings/deliveries/" className="rounded text-sm text-fg-secondary underline-offset-2 hover:text-fg hover:underline" data-testid="deliveries-card-link">
          Open Deliveries
        </Link>
      }
    >
      <div data-testid="insights-deliveries">
        <StatGrid>
          <StatTile testId="deliveries-rate" label="Success rate" value={rate} tone={tone} note={s.deliveries ? `${count(s.handled + s.ignored)} of ${count(s.deliveries)} went fine` : "No deliveries yet"} href="/settings/deliveries/" />
          <StatTile testId="deliveries-failed" label="Failures" value={count(s.failed)} tone={s.failed > 0 ? "danger" : "neutral"} href="/settings/deliveries/?status=failed" />
          <StatTile testId="deliveries-p95" label="Slowest 5% took" value={s.p95_ms == null ? "Not timed" : formatMs(s.p95_ms)} note={s.p50_ms != null ? `Typical ${formatMs(s.p50_ms)}` : undefined} />
        </StatGrid>
      </div>
    </Section>
  );
}
