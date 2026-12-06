// The overview at three sizes of org, for the layout and screenshot checks:
// a new install with one repo, three open pull requests and no history; a
// medium org (14 repos, about 40 open); and a big one (14 repos, about 300
// open, more than the chart shows). Invented data, from the bookstore.

import type { OverviewDot, PrStage, PrsOverview } from "../src/lib/api";
import { overview } from "./prs-overview-data";

export type Size = "sparse" | "medium" | "big";

const H = 3600;
const D = 86_400;

/** One repo, three open pull requests, no history: the first day of an install. */
function sparse(): PrsOverview {
  const o = overview("empty");
  const repo = "acme/bookstore";
  const mk = (n: number, stage: PrStage, state: string, state_label: string, age: number, who: "person" | "coderhelm" | "bot", title: string): OverviewDot => ({
    key: `${repo}#${n}`,
    repo,
    number: n,
    title,
    stage,
    state,
    state_label,
    age_secs: age,
    coderhelm: who === "coderhelm",
    author_type: who,
    band: null,
    idle: false,
    main_blocked: false,
  });
  const dots = [
    mk(12, "first_review", "needs_review", "Needs review", 40 * 60, "person", "Add the paperback filter to search"),
    mk(11, "in_review", "changes_requested", "Changes requested", 5 * H, "coderhelm", "Round cart totals per currency"),
    mk(9, "approved", "checks_running", "Checks running", 2 * D + 3 * H, "person", "Show stock per warehouse on the book page"),
  ];
  const stages: Partial<Record<PrStage, number>> = { first_review: 1, in_review: 1, approved: 1 };
  o.scope = { ...o.scope, repos: 1, repos_read: 1 };
  o.open = 3;
  o.drafts = 0;
  o.aging = { ...o.aging, dots, shown: 3, total: 3 };
  o.strip = o.strip.map((c) => ({ ...c, count: stages[c.stage as PrStage] ?? 0, delta: null, spark: null, past_p85: 0 }));
  o.turns = { person: 2, coderhelm: 1, machines: 0, nobody: 0 };
  o.thresholds = { ...o.thresholds, cycle: null, first_review: null, external: true };
  o.history = { ...o.history, days: 0, weeks: 0, young: true, merged_90d: 0 };
  o.summary = {
    ...o.summary,
    verdict: { ...o.summary.verdict, state: "quiet", word: "Quiet", parts: [{ t: "3 open pull requests in bookstore, none waiting longer than a couple of days." }] },
    attention: [],
    quiet: { repos: 1, open: 3, parts: [{ t: "Nothing needs you: no pull request is idle or blocked." }] },
    coderhelm: { ...o.summary.coderhelm, parts: [{ t: "One pull request of its own in review; nothing merged yet." }] },
  };
  o.coderhelm = {
    author: { ...o.coderhelm.author, opened: 1, merged: 0, closed_unmerged: 0, open: 1, merge_rate: null, p50_merge_secs: null, waiting_on_people: null },
    fixer: { fixed: 0, merged: 0, closed_unmerged: 0, open: 0 },
    reviewer: { reviewed: 2, findings: null, verified_rate: null, p50_first_look_secs: 4 * 60 },
    runs: null,
    exceptions: { ...o.coderhelm.exceptions, needs_decision: 0, oldest_secs: null, reworked: null, merges: null, cost_per_merged: null },
  };
  o.security = { ...o.security, dependency: null };
  // Opened in the last two days, nothing merged: the trends have nothing to say yet.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  o.trends = {
    flow: Array.from({ length: 84 }, (_, i) => {
      const back = 83 - i;
      const total = back === 0 ? 3 : back <= 2 ? 1 : 0;
      return { day: new Date(today.getTime() - back * D * 1000).toISOString().slice(0, 10), stages: back === 0 ? stages : back <= 2 ? { approved: 1 } : {}, total, unknown: 0 };
    }),
    split_from: new Date(today.getTime() - 83 * D * 1000).toISOString().slice(0, 10),
    merged: [],
    cycle_days: 90,
    flow_days: 84,
  };
  o.stale = { ...o.stale, stale: 0, past_usual: 0, on_author: 0, on_reviewer: 0, abandoned: { count: 0, oldest_secs: null }, zombie: 0, drift: null, draft_p85_secs: null, archive_candidates: 0 };
  o.repos = [{ ...o.repos[0], repo, open: 3, stages, past_p85: 0, health: "healthy", why: "3 open, none past usual.", link: { overview: `repo=${repo}` } }];
  return o;
}

/** About 300 open across 14 repos: the chart shows the oldest it can. */
function big(): PrsOverview {
  const o = overview("bad");
  const base = o.aging.dots;
  const dots: OverviewDot[] = [];
  for (let k = 0; k < 5; k++) {
    for (const d of base) {
      const number = d.number + 1000 * (k + 1);
      dots.push({ ...d, number, key: `${d.repo}#${number}`, age_secs: Math.round(d.age_secs * (0.6 + 0.2 * k)) });
    }
  }
  o.aging = { ...o.aging, dots: dots.slice(0, 200), shown: 200, total: dots.length };
  o.open = dots.length;
  o.strip = o.strip.map((c) => ({ ...c, count: c.count * 5, past_p85: (c.past_p85 ?? 0) * 5 }));
  o.repos = o.repos.map((r) => ({ ...r, open: r.open * 5, past_p85: r.past_p85 * 5 }));
  return o;
}

export function sized(size: Size): PrsOverview {
  if (size === "sparse") return sparse();
  if (size === "big") return big();
  return overview("normal");
}
