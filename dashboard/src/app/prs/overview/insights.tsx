"use client";

// Insights: what changed in how pull requests move, why, and what would help.
// The server works each one out from the history with no model
// (`common::pr_insights`) and says nothing when nothing stands out, so this
// list is short or empty, never padded. Each one opens the pull requests
// behind it in place. The merge rate, merge speed and open count stay one
// click away under "Trends".

import { useId, useState } from "react";
import type { InsightItem, PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { PrList } from "./bits";
import { durWords, type Scope } from "./model";
import { Trends } from "./better";

const SW = 96;
const SH = 28;

/** A small line of the same wait, week by week: the shape of the change, its ends named. */
function Spark({
  points,
  label,
}: {
  points: NonNullable<InsightItem["spark"]>;
  label: string;
}) {
  if (points.length < 3) return null;
  const max = Math.max(...points.map((p) => p.secs), 1);
  const x = (i: number) => 2 + (i / (points.length - 1)) * (SW - 4);
  const y = (v: number) => 3 + (1 - v / max) * (SH - 6);
  const line = points.map((p, i) => `${x(i)},${y(p.secs)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <figure className="hidden shrink-0 sm:block">
      <svg
        width={SW}
        height={SH}
        className="block overflow-visible"
        role="img"
        aria-label={`${label}: ${durWords(first.secs)} in the week of ${first.label}, ${durWords(last.secs)} in the latest week`}
        data-testid="insight-spark"
      >
        <polyline
          points={line}
          fill="none"
          className="stroke-line-emphasis"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={x(points.length - 1)}
          cy={y(last.secs)}
          r={2.5}
          className="fill-accent-solid"
        />
      </svg>
      <figcaption className="mt-1 text-right text-xs text-fg-muted">
        Last {points.length} weeks
      </figcaption>
    </figure>
  );
}

function Insight({ it }: { it: InsightItem }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const n = it.count;
  return (
    <li
      className="py-4 first:pt-0 last:pb-0"
      data-testid="insight"
      data-kind={it.kind}
    >
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p
            className="text-base font-medium text-fg-strong"
            data-testid="insight-headline"
          >
            {it.headline}
          </p>
          <p
            className="mt-1 text-sm text-fg-secondary"
            data-testid="insight-evidence"
          >
            {it.evidence}
          </p>
          {it.help && (
            <p className="mt-1 text-sm text-fg" data-testid="insight-help">
              <span className="text-fg-muted">What would help: </span>
              {it.help}
            </p>
          )}
          {n > 0 && it.prs.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => setOpen(!open)}
              className={`mt-2 text-sm font-medium text-fg underline decoration-line-emphasis underline-offset-2 hover:decoration-fg ${focusRing}`}
              data-testid="insight-toggle"
            >
              {open
                ? "Hide the pull requests"
                : `See the ${n === 1 ? "pull request" : `${n} pull requests`}`}
            </button>
          )}
        </div>
        {it.spark && it.spark.length > 2 && (
          <Spark points={it.spark} label={it.headline} />
        )}
      </div>
      {open && (
        <div
          id={panel}
          className="mt-2 max-h-80 overflow-y-auto rounded-md border border-line bg-canvas px-3 py-1.5"
          data-testid="insight-prs"
        >
          <PrList
            prs={it.prs}
            meta={(p) => p.note}
            label={`Pull requests behind: ${it.headline}`}
            more={it.more}
            testId="insight-pr-list"
          />
        </div>
      )}
    </li>
  );
}

export function Insights({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const ins = o.insights;
  const b = o.better;
  const hasTrends = !!(b.rate || b.speed || b.open);
  // An older server sends no insights: the trends stay where they were, open.
  if (!ins) {
    if (!hasTrends) return null;
    return (
      <section aria-labelledby="insights-title" data-testid="overview-insights">
        <SectionHeading id="insights-title">Trends</SectionHeading>
        <Trends o={o} scope={scope} />
      </section>
    );
  }
  return (
    <section aria-labelledby="insights-title" data-testid="overview-insights">
      <SectionHeading id="insights-title">Insights</SectionHeading>
      <p className="mt-1 text-sm text-fg-muted">
        What changed in the last {ins.days} days against the {ins.days} before,
        why, and what would help.
      </p>
      <div className={`${cardClass} mt-3`}>
        {ins.items.length ? (
          <ul className="divide-y divide-line" data-testid="insight-list">
            {ins.items.map((it) => (
              <Insight key={it.key} it={it} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-secondary" data-testid="insights-empty">
            {ins.empty || `Nothing unusual in the last ${ins.days} days.`}
          </p>
        )}
      </div>
      {hasTrends && <TrendsDisclosure o={o} scope={scope} />}
    </section>
  );
}

/** The merge rate, merge speed and open count, one click away. */
function TrendsDisclosure({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
        className={`flex items-start gap-1.5 text-left text-sm font-medium text-fg-secondary hover:text-fg ${focusRing}`}
        data-testid="trends-toggle"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={`mt-1 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
        >
          <path
            d="M4 2l4 4-4 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Trends: merge rate, time to merge, open pull requests
      </button>
      {open && (
        <div id={panel} className="mt-3" data-testid="trends-panel">
          <Trends o={o} scope={scope} />
        </div>
      )}
    </div>
  );
}
