"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AnalyticsMachineUse } from "@/lib/api";
import { ChartCard, ChartTip, SERIES, Table, axis, delta, shortDay } from "@/components/charts";
import { Section } from "@/components/page";
import { StatGrid, StatTile } from "@/components/stat-tile";
import { CHART, TOKENS } from "@/lib/tokens";
import { tokens } from "./token-use";

const runs = (n: number) => `${n.toLocaleString()} ${n === 1 ? "run" : "runs"}`;

/** "Dec 2026" for `2026-12`. */
function monthLabel(m: string) {
  const d = new Date(`${m}-01T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? m : d.toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Tokens used on people's own Claude plans by runs on their machines. A
 * series of its own: never added to what CoderHelm's cloud used, and never
 * counted toward a limit, a budget or a bill.
 */
export function MachineUseSection({ mu, span, vs }: { mu: AnalyticsMachineUse | undefined; span: string; vs: string }) {
  if (!mu || (mu.tokens === 0 && !mu.monthly.some((m) => m.tokens > 0))) return null;
  const daily = mu.daily.map((d) => ({ day: d.day, cache_read: d.cache_read_tokens, rest: d.input_tokens + d.output_tokens }));
  return (
    <Section
      title="On people's own Claude plans"
      id="machine-use"
      description={`What runs on people's machines used in ${span}. It is their own Claude plan, so none of it is in the numbers above, and it never counts toward a CoderHelm limit, budget or bill.`}
    >
      <div data-testid="machine-use">
        <StatGrid>
          <StatTile
            testId="tile-machine-tokens"
            label="On Claude plans"
            value={tokens(mu.tokens)}
            delta={{ text: delta(mu.tokens, mu.previous_tokens, "count", vs), tone: "flat" }}
            note={`${runs(mu.runs)} on people's machines`}
          />
          <StatTile testId="tile-machine-mine" label="On your Claude plan" value={tokens(mu.mine.tokens)} note={mu.mine.runs ? `${runs(mu.mine.runs)} on your machines` : `None of your machines ran anything in ${span}`} />
        </StatGrid>
        <div className="mt-6 space-y-4">
          <ChartCard
            title="Tokens per day on people's Claude plans"
            table={
              <Table
                label="Tokens per day on people's Claude plans"
                head={["Day", "New input", "Cache read", "Output", "All tokens"]}
                rows={mu.daily.map((d) => [shortDay(d.day), tokens(d.input_tokens), tokens(d.cache_read_tokens), tokens(d.output_tokens), tokens(d.tokens)])}
                empty="No days."
              />
            }
          >
            <div className="h-56" role="img" aria-label="Stacked bar chart of tokens per day on people's Claude plans: cache reads, and new input and output">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily} barCategoryGap="20%">
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="day" tickFormatter={shortDay} {...axis} minTickGap={24} />
                  <YAxis width={44} tickFormatter={(v: number) => tokens(v)} {...axis} />
                  <Tooltip cursor={{ fill: CHART.cursorFill }} content={<ChartTip format={(v) => `${tokens(v)} tokens`} />} />
                  <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} iconType="circle" iconSize={8} />
                  <Bar dataKey="rest" stackId="t" name="New input and output" fill={SERIES.second} stroke={TOKENS.raised} strokeWidth={1} maxBarSize={18} />
                  <Bar dataKey="cache_read" stackId="t" name="Cache reads" fill={SERIES.first} stroke={TOKENS.raised} strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <Table
            label="Tokens by month and place"
            head={["Month", "On people's Claude plans", "In CoderHelm's cloud"]}
            rows={mu.monthly.map((m) => [monthLabel(m.month), tokens(m.tokens), tokens(m.cloud_tokens)])}
            empty="No months."
          />
        </div>
      </div>
    </Section>
  );
}
