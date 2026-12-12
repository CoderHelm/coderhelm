import type { Handler } from "./index";
import { FILE, iso, REPO, REPO_2, SENTENCE, TITLE, TOKEN } from "./long";

// The Learning page: rewards from outcomes, finding categories, behavior
// changes with their evidence, examples, variants and signal weights. The
// variants and default weights match the platform's (common::rewards).
// `learningFixture` is shared with learning.spec.ts, which passes short names.

export const SIGNALS: [string, string, number][] = [
  ["finding_accepted", "Review comment acted on", 1],
  ["finding_dismissed", "Review comment dismissed or argued", -1],
  ["finding_ignored", "Review comment left open at close", -0.25],
  ["rating_up", "Thumbs up", 1],
  ["rating_down", "Thumbs down", -1],
  ["pr_merged_unchanged", "PR merged as written", 1.5],
  ["pr_merged_edited", "PR merged after people's edits", 1],
  ["pr_closed_unmerged", "PR closed without merging", -1],
  ["pr_reverted", "Merged change reverted", -2],
  ["ci_first_try", "CI passed first try", 0.5],
  ["ci_fix_rounds", "CI needed fix rounds", -0.75],
  ["plan_task_approved", "Plan task approved", 0.5],
  ["plan_task_rejected", "Plan task rejected", -0.75],
  ["time_to_merge", "Time to merge", 0.5],
  ["rereview_requested", "Re-review requested", 0],
  ["incident_linked", "Alert tied to a merged change", -2.5],
];

export interface LearningOpts {
  repo: string;
  repo2: string;
  text: string;
  file: string;
  canManage: boolean;
  empty?: boolean;
  /** Ids of changes currently turned off. */
  reverted?: Set<string>;
  pinned?: string;
  weights?: Record<string, number>;
  /** A gateway from before the overview's figures (no weekly, outcomes or cost). */
  legacy?: boolean;
}

const DAY = 24 * 60;

export function learningFixture(o: LearningOpts) {
  const defaults = Object.fromEntries(SIGNALS.map(([k, , w]) => [k, w]));
  const weights = { ...defaults, ...(o.weights ?? {}) };
  const off = o.reverted ?? new Set<string>();
  const trend = o.empty
    ? []
    : Array.from({ length: 14 }).flatMap((_, i) => {
        const date = iso((13 - i) * DAY).slice(0, 10);
        return [
          { date, agent: "reviewer", repo: o.repo, reward: Math.round((0.1 + i * 0.03) * 100) / 100, events: 6 + (i % 3) },
          { date, agent: "coder", repo: o.repo2, reward: Math.round((-0.2 + i * 0.04) * 100) / 100, events: 2 + (i % 2) },
          { date, agent: "planner", repo: o.repo, reward: 0.4, events: 1 },
        ];
      });
  const change = (id: string, repo: string, kind: string, key: string, from: string, to: string, reason: string) => ({
    id,
    repo,
    kind,
    key,
    from,
    to,
    reason,
    evidence: [
      { kind: "finding_dismissed", at: iso(3 * DAY), pr: 12345, run_id: "", detail: o.text },
      { kind: "finding_dismissed", at: iso(2 * DAY), pr: 12346, run_id: "", detail: `${o.file}:120` },
      { kind: "rating_down", at: iso(DAY), pr: 12347, run_id: "01RUN", detail: "" },
    ],
    at: iso(DAY),
    reverted: off.has(id),
    reverted_by: off.has(id) ? "an-admin" : "",
    reverted_at: off.has(id) ? iso(10) : "",
  });
  return {
    days: 30,
    repo: "",
    min_samples: 8,
    can_manage: o.canManage,
    weights,
    default_weights: defaults,
    signals: SIGNALS.map(([kind, label]) => ({ kind, label, weight: weights[kind], count: o.empty ? 0 : kind.length * 3 })),
    totals: o.empty ? { events: 0, reward: 0 } : { events: 312, reward: 0.31 },
    trend,
    agents: o.empty
      ? []
      : [
          { agent: "reviewer", reward: 0.38, events: 210, positive: 150, negative: 40 },
          { agent: "coder", reward: 0.12, events: 80, positive: 40, negative: 22 },
          { agent: "planner", reward: 0.4, events: 22, positive: 14, negative: 2 },
        ],
    repos: o.empty
      ? []
      : [
          { repo: o.repo, reward: 0.35, events: 232, positive: 164, negative: 42 },
          { repo: o.repo2, reward: 0.12, events: 80, positive: 40, negative: 22 },
        ],
    categories: o.empty
      ? []
      : [
          { repo: o.repo, category: "style", accepted: 2, dismissed: 9, ignored: 3, accept_rate: 0.17, adjustment: "suppress", exempt: false, reverted: off.has("chg_style"), reason: "Dismissed 9 of 14 times in this repository" },
          { repo: o.repo, category: "security", accepted: 1, dismissed: 6, ignored: 1, accept_rate: 0.14, adjustment: "none", exempt: true, reverted: false, reason: "Always kept, however often dismissed" },
          { repo: o.repo, category: "tests", accepted: 18, dismissed: 1, ignored: 1, accept_rate: 0.9, adjustment: "raise", exempt: false, reverted: false, reason: "Acted on 18 of 20 times" },
          { repo: o.repo2, category: "naming", accepted: 3, dismissed: 5, ignored: 2, accept_rate: 0.33, adjustment: "downgrade", exempt: false, reverted: false, reason: "Dismissed 5 of 10 times" },
          { repo: o.repo2, category: "correctness", accepted: 11, dismissed: 2, ignored: 0, accept_rate: 0.85, adjustment: "none", exempt: true, reverted: false, reason: "" },
        ],
    changes: o.empty
      ? []
      : [
          change("chg_style", o.repo, "calibration", "style", "none", "suppress", `Dismissed 9 of 14 style comments in this repository (accept rate 17%). ${o.text}`),
          change("chg_tests", o.repo, "calibration", "tests", "none", "raise", "Acted on 18 of 20 test comments in this repository (accept rate 90%)."),
          change("chg_naming", o.repo2, "calibration", "naming", "none", "downgrade", "Dismissed 5 of 10 naming comments in this repository."),
        ],
    exemplars: o.empty ? [] : exemplarsFixture(o),
    ...(o.legacy ? {} : progressFixture(o)),
    bandit: [
      {
        agent: "reviewer",
        pinned: o.pinned ?? "",
        default_arm: "standard",
        exploration_cap: 0.1,
        arms: [
          { key: "standard", label: "Standard", pulls: o.empty ? 0 : 40, mean: 0.31, ucb: 0.52, eligible: true },
          { key: "evidence_first", label: "Evidence first", pulls: o.empty ? 0 : 9, mean: 0.44, ucb: 0.9, eligible: true },
          { key: "focused", label: "Focused", pulls: o.empty ? 0 : 3, mean: -0.1, ucb: 1.1, eligible: false },
        ],
      },
    ],
  };
}

/** The Monday `weeksAgo` weeks before this week's, as the gateway keys weeks. */
export function mondayOf(weeksAgo: number): string {
  const d = new Date();
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back - 7 * weeksAgo)).toISOString().slice(0, 10);
}

/**
 * The overview's figures, invented: the reviewer clearly better than the
 * period before, the coding agent about the same, the planner with too few
 * outcomes for a verdict, the rest with nothing yet.
 */
export function progressFixture(o: Pick<LearningOpts, "repo" | "repo2" | "empty">) {
  if (o.empty) return { weekly: [], outcomes: [{ agent: "all", now: tally(0, 0, 0), before: tally(0, 0, 0), verdict: "too_early", first_at: "" }], cost: [], verdict_min: 20 };
  // 30 weeks: the first 8 from pull requests only (before outcomes were
  // recorded), then the reviewer and coding agent every week, the planner
  // every third week with a few outcomes, security fixes once.
  const WEEKS = 30;
  const HISTORY_WEEKS = 8;
  const weekly = Array.from({ length: WEEKS }).flatMap((_, i) => {
    const week = mondayOf(WEEKS - 1 - i);
    if (i < HISTORY_WEEKS) {
      return i % 2
        ? []
        : [
            { week, agent: "coder", repo: o.repo2, good: 1, bad: 2, neutral: 0 },
            { week, agent: "planner", repo: o.repo2, good: 1, bad: 2, neutral: 0 },
          ];
    }
    const j = i - HISTORY_WEEKS;
    const rows = [
      { week, agent: "reviewer", repo: o.repo, good: 18 + Math.min(j, 12) * 2, bad: 12 - Math.min(j, 8), neutral: 4 },
      { week, agent: "reviewer", repo: o.repo2, good: 6 + (j % 3), bad: 3, neutral: 1 },
      { week, agent: "coder", repo: o.repo2, good: 5 + (j % 3), bad: 4 - (j % 2), neutral: 2 },
    ];
    if (j % 3 === 0) rows.push({ week, agent: "planner", repo: o.repo, good: 2, bad: 1, neutral: 0 });
    if (i === WEEKS - 2) rows.push({ week, agent: "security_fix", repo: o.repo, good: 2, bad: 1, neutral: 0 });
    return rows;
  });
  const months = new Map<string, { month: string; agent: string; repo: string; good: number; bad: number; neutral: number }>();
  for (const w of weekly) {
    const k = `${w.week.slice(0, 7)}|${w.agent}|${w.repo}`;
    const m = months.get(k) ?? { month: w.week.slice(0, 7), agent: w.agent, repo: w.repo, good: 0, bad: 0, neutral: 0 };
    m.good += w.good;
    m.bad += w.bad;
    m.neutral += w.neutral;
    months.set(k, m);
  }
  const monthly = [...months.values()].sort((x, y) => x.month.localeCompare(y.month));
  return {
    weekly,
    monthly,
    recorded_since: `${mondayOf(WEEKS - 1 - HISTORY_WEEKS)}T09:00:00Z`,
    history_until: `${mondayOf(WEEKS - HISTORY_WEEKS)}T09:00:00Z`,
    outcomes: [
      { agent: "all", now: tally(188, 64, 40), before: tally(150, 98, 38), verdict: "better", first_at: iso(70 * DAY) },
      { agent: "reviewer", now: tally(150, 46, 30), before: tally(118, 78, 30), verdict: "better", first_at: iso(70 * DAY) },
      { agent: "coder", now: tally(32, 15, 10), before: tally(30, 17, 8), verdict: "steady", first_at: iso(70 * DAY) },
      { agent: "planner", now: tally(4, 2, 0), before: tally(0, 0, 0), verdict: "too_early", first_at: iso(12 * DAY) },
      { agent: "security_fix", now: tally(2, 1, 0), before: tally(0, 0, 0), verdict: "too_early", first_at: iso(5 * DAY) },
    ],
    cost: [
      { agent: "coder", tokens: 18_440_000, units: 41, units_tokens: 41, good: 32 },
      { agent: "reviewer", tokens: 9_620_000, units: 120, units_tokens: 96, good: 150 },
      { agent: "planner", tokens: 1_140_000, units: 6, units_tokens: 6, good: 0 },
      // Work with an outcome and no token count yet: left out, never a dash.
      { agent: "security_fix", tokens: 0, units: 2, units_tokens: 0, good: 1 },
    ],
    verdict_min: 20,
  };
}

function tally(good: number, bad: number, neutral: number) {
  return { good, bad, neutral, landed_well: good + bad > 0 ? Math.round((good / (good + bad)) * 1000) / 1000 : null };
}

/** One experiment of the trying view, in the server's words (`common::rewards::trying`). */
function experiment(over: Record<string, unknown> & { key: string; label: string }) {
  const gathering = over.state === "gathering";
  return {
    kind: "way",
    model: null,
    model_name: null,
    proposed: false,
    state: "gathering",
    state_label: "Gathering results",
    headline: "",
    sure: gathering ? "" : "Too close to call (55% chance it is better).",
    progress: { have: 3, need: 8 },
    eta: null,
    note: "",
    pinned: false,
    retired: false,
    second: null,
    numbers: { results: 3, settled: 2, kept: 2, kept_rate: 1, tokens_per_result: 210000, tries: 6, chance_better: null, recent_results: 3 },
    actions: { pin: true, unpin: false, stop: true, restore: false },
    ...over,
  };
}

const gatheringRow = (key: string, label: string, have: number, eta: string, over: Record<string, unknown> = {}) =>
  experiment({ key, label, state: "gathering", state_label: "Gathering results", headline: "", progress: { have, need: 8 }, eta, ...over });

/** GET /api/learning/strategies `trying`: a busy team (13 experiments, 8 still gathering) or a new one. */
export function tryingFixture(kind: "heavy" | "sparse" | "empty" = "heavy") {
  const allowed = ["Sonnet 5.5", "Opus 5.5"];
  const second = { enabled: false, daily_tokens: 200000, spent_today_tokens: 0, line: "Off. Experiments are judged on live results only." };
  if (kind === "empty") return { summary: "Nothing is being tried yet.", verdict_needs: 8, agents: [], second_reading: second, settings_link: "/settings/models" };
  const reviewer = {
    agent: "reviewer",
    name: "Reviewer",
    now: "Evidence first on Sonnet 5.5",
    pinned: false,
    standard: { key: "standard", pinned: false, runs_on: "Sonnet 5.5", kept_rate: 0.61, settled: 142, results: 150, tokens_per_result: 48000, line: "The standard way, on Sonnet 5.5, kept 61% of 142 settled results.", actions: { pin: true, unpin: false } },
    ways: [
      experiment({ key: "evidence_first", label: "Evidence first", state: "better", state_label: "Working better", headline: "Kept 74% of 46 settled results, against 61% of 142 for the standard way. 8% fewer tokens per result.", sure: "Very likely better (97% sure).", progress: { have: 8, need: 8 }, numbers: { results: 49, settled: 46, kept: 34, kept_rate: 0.74, tokens_per_result: 44000, tries: 60, chance_better: 0.97, recent_results: 14 } }),
      gatheringRow("focused", "Focused", 3, "A verdict is likely in about 3 weeks at the current pace."),
    ],
    models: [
      gatheringRow("model_stronger", "Stronger model", 5, "A verdict is likely in about 2 weeks at the current pace.", { kind: "model", model: "claude-opus-5-5", model_name: "Opus 5.5", second: kind === "heavy" ? { pull_requests: 9, better: 4, worse: 1, same: 4, line: "Second readings: better on 4 of 9 pull requests, worse on 1." } : null }),
    ],
    allowed_models: allowed,
    gathering: 2,
  };
  if (kind === "sparse") {
    return {
      summary: "2 experiments: 2 still gathering results.",
      verdict_needs: 8,
      agents: [
        {
          ...reviewer,
          now: "The standard way on Sonnet 5.5",
          standard: { ...reviewer.standard, kept_rate: 0.58, settled: 12, results: 14, line: "The standard way kept 58% of 12 settled results." },
          ways: [gatheringRow("evidence_first", "Evidence first", 1, "A verdict is likely in about 7 weeks at the current pace.")],
          models: [gatheringRow("model_stronger", "Stronger model", 0, "No results in the last 4 weeks, so no estimate yet: it needs more of this work.", { kind: "model", model: "claude-opus-5-5", model_name: "Opus 5.5" })],
          gathering: 2,
        },
      ],
      second_reading: second,
      settings_link: "/settings/models",
    };
  }
  const coderRoute = "Sonnet 5.5 for small and medium tickets and Opus 5.5 for large tickets";
  const coder = {
    agent: "coder",
    name: "Coding agent",
    now: `The standard way on ${coderRoute}`,
    pinned: false,
    standard: { key: "standard", pinned: false, runs_on: coderRoute, kept_rate: 0.78, settled: 120, results: 126, tokens_per_result: 520000, line: "The standard way kept 78% of 120 settled results.", actions: { pin: true, unpin: false } },
    ways: [
      experiment({ key: "read_first", label: "Read first", state: "same", state_label: "No clear difference", headline: "Kept 82% of 40 settled results, against 78% of 120 for the standard way. 12% more tokens per result.", sure: "Too close to call (61% chance it is better).", progress: { have: 8, need: 8 }, numbers: { results: 42, settled: 40, kept: 33, kept_rate: 0.82, tokens_per_result: 580000, tries: 44, chance_better: 0.61, recent_results: 9 } }),
      experiment({ key: "smallest_change", label: "Smallest change", state: "stopped", state_label: "Stopped", retired: true, headline: "Stopped: Read first did more of the work that lasted for the tokens it used, over 12 results against 40. 97% sure it is worse.", sure: "", progress: { have: 8, need: 8 }, numbers: { results: 12, settled: 12, kept: 6, kept_rate: 0.5, tokens_per_result: 430000, tries: 14, chance_better: 0.03, recent_results: 0 }, actions: { pin: false, unpin: false, stop: false, restore: true } }),
    ],
    models: [
      experiment({ key: "model_stronger", label: "Stronger model", kind: "model", model: "claude-opus-5-5", model_name: "Opus 5.5", state: "worse", state_label: "Working worse", headline: "Kept 80% of 21 settled results, against 78% of 120 for the standard way. 140% more tokens per result.", sure: "Very likely worse (96% sure).", note: "Tried on small and medium tickets only: the standard way already runs on Opus 5.5 for the rest.", progress: { have: 8, need: 8 }, numbers: { results: 22, settled: 21, kept: 17, kept_rate: 0.8, tokens_per_result: 1250000, tries: 25, chance_better: 0.04, recent_results: 5 } }),
      gatheringRow("model_lighter", "Lighter model", 4, "A verdict is likely in about 4 weeks at the current pace.", { kind: "model", model: "claude-sonnet-5-5", model_name: "Sonnet 5.5", note: "Tried on large tickets only: the standard way already runs on Sonnet 5.5 for the rest." }),
    ],
    allowed_models: allowed,
    gathering: 1,
  };
  const small = (agent: string, name: string, route: string, ways: unknown[], models: unknown[]) => ({
    agent,
    name,
    now: `The standard way on ${route}`,
    pinned: false,
    standard: { key: "standard", pinned: false, runs_on: route, kept_rate: 0.7, settled: 20, results: 22, tokens_per_result: 300000, line: "The standard way kept 70% of 20 settled results.", actions: { pin: true, unpin: false } },
    ways,
    models,
    allowed_models: models.length ? allowed : [],
    gathering: ways.length + models.length,
  });
  return {
    summary: "13 experiments: 1 working better, 1 working worse, 1 with no clear difference, 9 still gathering results, 1 stopped.",
    verdict_needs: 8,
    agents: [
      reviewer,
      coder,
      small("feedback", "Follow-up work", coderRoute, [gatheringRow("read_first", "Read first", 2, "A verdict is likely in about 6 weeks at the current pace."), gatheringRow("smallest_change", "Smallest change", 3, "A verdict is likely in about 5 weeks at the current pace.")], [gatheringRow("model_stronger", "Stronger model", 1, "A verdict is more than 3 months away at the current pace.", { kind: "model", model: "claude-opus-5-5", model_name: "Opus 5.5" })]),
      small("alert_fix", "Alert and log fixes", coderRoute, [gatheringRow("read_first", "Read first", 1, "No results in the last 4 weeks, so no estimate yet: it needs more of this work.")], []),
      small("planner", "Planner", "Sonnet 5.5", [gatheringRow("fewest_tasks", "Fewest tasks", 3, "A verdict is likely in about 4 weeks at the current pace."), gatheringRow("name_every_file", "Name every file", 6, "A verdict is likely within a week at the current pace.")], []),
    ],
    second_reading: { enabled: true, daily_tokens: 200000, spent_today_tokens: 45500, line: "On: up to 200,000 tokens a day; 45,500 used today." },
    settings_link: "/settings/models",
  };
}

/** GET /api/learning/strategies for the overview: tried, too early, stopped and never tried. */
export function strategyBoardFixture(kind: "heavy" | "sparse" | "empty" = "heavy") {
  const row = (key: string, label: string, over: Record<string, unknown> = {}) => ({
    key, label, proposed: false, retired: false, pinned: false, dimension: "way", factor: 1, settled: 20, provisional: 3, tries: 26, kept: 15, kept_of: 20, kept_rate: 0.75, tokens: 9400000, tokens_per_result: 410000, under_sampled: false, why: "", model: null, chance_better: 0.5, verdict: "no_clear_difference", ...over,
  });
  return {
    agents: [
      { agent: "reviewer", frozen: false, strategies: [row("standard", "Standard"), row("evidence_first", "Evidence first", { factor: 1.6, kept: 34, kept_of: 46, kept_rate: 0.74, chance_better: 0.97, verdict: "better", tries: 60 }), row("focused", "Focused", { settled: 2, provisional: 1, tries: 4, under_sampled: true, chance_better: null, verdict: "too_early" })] },
      { agent: "coder", frozen: false, strategies: [row("standard", "Standard"), row("smallest_change", "Smallest change", { tries: 31 }), row("read_first", "Read first", { retired: true, factor: 0.5, verdict: "stopped", chance_better: 0.02, why: "Stopped: Smallest change did more of the work that lasted for the tokens it used, over 14 results against 31. 98% sure it is worse.", tries: 14 }), row("read_callers_first", "Read callers first", { tries: 0, settled: 0, provisional: 0, under_sampled: true, verdict: "too_early", chance_better: null })] },
      { agent: "planner", frozen: false, strategies: [row("standard", "Standard"), row("fewest_tasks", "Fewest tasks", { tries: 0, settled: 0, provisional: 0, under_sampled: true, verdict: "too_early", chance_better: null })] },
    ],
    trying: tryingFixture(kind),
    frozen: false,
    freeze: { change: "", reason: "" },
    can_manage: true,
    check: { judged: 30, checked: 30, disagreed: 3, outranked: 1, contradicted: 0, rate: 0.1, tolerance: 0.25, sample_share: 0.1, judge: { enabled: true, daily_tokens: 133000, spent_today_tokens: 20000, line: "Judged by a separate Claude model in a clean context." } },
    attempts: { off: false, supported: false, lighter: { settled: 0 }, stronger: { settled: 0 }, line: "Two attempts: on when the record supports it. No pair has finished yet.", last: [] },
    rescore: { done: true, changed: 40 },
    proposals: [],
    ranges: { min_factor: 0.5, max_factor: 2 },
  };
}

/**
 * Examples as the gateway sends them: a clean title, a short summary, the
 * reason, uses. `ex_legacy` is one kept before titles were stored (only
 * `text`, with the markup GitHub bodies carry), read by the page the same way.
 */
export function exemplarsFixture(o: Pick<LearningOpts, "repo" | "repo2" | "text" | "file">) {
  const run = "01JRUNEXAMPLE0000000000042";
  const base = [
    {
      id: "ex1", repo: o.repo, kind: "finding", polarity: "good", category: "tests", area: o.file,
      title: o.text, summary: "The retry path in the payments client had **no test**.\n\n- Add a test that fails the first call\n- Assert the second call reuses the `idempotency_key`",
      reason: "The author changed the code it pointed at", text: o.text, reward: 1.6, events: 2, uses: 4, created_at: iso(5 * DAY), pr: 12345,
      last_used_at: iso(DAY / 4), used_by: [{ at: iso(3 * DAY), agent: "reviewer", pr: 12350 }, { at: iso(DAY / 4), agent: "reviewer", pr: 12361 }],
    },
    {
      id: "ex2", repo: o.repo2, kind: "fix", polarity: "good", category: "", area: "services/payments",
      title: "Retry the import once with the same key", summary: "Retries the import once with the same idempotency key, then stops and reports the failure.\n\n```ts\nawait importOnce(key);\n```",
      reason: "CI passed on the first try, merged without changes", text: "Retry the import once with the same key", reward: 1.5, events: 3, uses: 6, created_at: iso(6 * DAY), pr: 12340, run_id: run,
      last_used_at: iso(DAY / 2), used_by: [{ at: iso(DAY / 2), agent: "coder", run_id: "01JRUNUSEDBY00000000000007" }],
    },
    {
      id: "ex3", repo: o.repo, kind: "finding", polarity: "avoid", category: "style", area: "src/app",
      title: "Asked to rename a variable the team names this way on purpose", summary: "The team keeps `ctx` for request context across the app.",
      reason: "The team pushed back and the comment was judged wrong", text: "Asked to rename a variable the team names this way on purpose.", reward: -1.2, events: 1, uses: 2, created_at: iso(7 * DAY), pr: 12330,
    },
    {
      id: "ex_legacy", repo: o.repo2, kind: "fix", polarity: "avoid", category: "", area: "web/checkout",
      text: "fix(checkout): cache the cart: Source ticket: OPS-7\n\n<!-- coderhelm:unverified -->\n> [!WARNING]\n> **Not yet verified**\n<!-- /coderhelm:unverified -->\n\n## Summary\n**Summary** Cache the cart for five minutes.",
      reward: -1.8, uses: 1, created_at: iso(9 * DAY), pr: 12301,
    },
  ];
  // More to follow than one page holds, so "Show more" has work to do.
  const more = Array.from({ length: 11 }, (_, i) => ({
    id: `exm${i}`, repo: i % 2 ? o.repo2 : o.repo, kind: i % 3 ? "finding" : "fix", polarity: "good", category: i % 3 ? "correctness" : "", area: `src/module${i}`,
    title: `Check the return value of step ${i + 1}`, summary: `Step ${i + 1} can fail quietly; the comment asked for the error to be returned.`,
    reason: i % 3 ? "The author changed the code it pointed at" : "Merged after people changed 20% of it", text: `Check the return value of step ${i + 1}`,
    reward: 1 + i / 10, events: 1, uses: i % 4 === 0 ? 0 : 1, created_at: iso((10 + i) * DAY), pr: 12200 + i,
  }));
  return [...base, ...more];
}

/**
 * GET /api/learning/health: every loop the gateway reports (common::rewards::health),
 * with one quiet (red), some idle and the rest working. `text` goes in the
 * detail lines, so the wide spec gets long strings.
 */
export function learningHealthFixture(o: { repo: string; text: string; quiet?: string[]; idle?: string[]; retrying?: string[]; checks?: Record<string, string>; extra?: boolean }) {
  const quiet = new Set(o.quiet ?? ["pr_outcomes"]);
  const idle = new Set(o.idle ?? ["coder_lessons", "stop_outcomes"]);
  const retrying = new Set(o.retrying ?? []);
  const loop = (key: string, label: string, count: number, expected: number | null, detail: string) => {
    const state = quiet.has(key) ? "quiet" : idle.has(key) ? "idle" : retrying.has(key) ? "retrying" : "ok";
    const check = o.checks?.[key];
    return { key, label, state, last_signal_at: state === "idle" ? "" : iso(state === "quiet" ? 9 * DAY : 90), count: state === "idle" ? 0 : count, expected: state === "idle" && expected !== null ? 0 : expected, detail, ...(check ? { check } : {}) };
  };
  const prDetail = quiet.has("pr_outcomes")
    ? `2 closed pull request(s) were never scored: ${o.repo}#12345, ${o.repo}#67890 ${o.text}`
    : retrying.has("pr_outcomes")
      ? `3 of 5 pull requests that closed were scored; retrying the other 2 automatically, next try at 18:25 UTC (${o.repo} #12345, #67890) ${o.text}`
      : "5 of 5 pull requests that closed were scored";
  const loops = [
    loop("pr_outcomes", "Outcomes of CoderHelm's pull requests", 3, 5, prDetail),
    loop("review_outcomes", "Outcomes of review comments", 4, 6, "4 of 6 reviewed pull request(s) have a comment outcome; comments: 9 acted on, 3 dismissed, 2 left open"),
    loop("calibration", "Reviewer calibration", 4, null, "4 category counter(s) updated; changes: 1 raised, 0 downgraded, 0 suppressed, 0 back to none"),
    loop("reviewer_variants", "Reviewer prompt variants", 4, 6, "4 of 6 pull request(s) have an outcome credited to a variant; 3 arm(s), 41 pull(s) in all"),
    loop("coder_variants", "Coder prompt variants", 2, 5, "2 of 5 pull request(s) have an outcome credited to a variant; 2 arm(s), 9 pull(s) in all"),
    loop("examples", "Good and avoid examples in prompts", 5, null, "5 of 12 example(s) used this window"),
    loop("coder_lessons", "Coder lessons from outcomes", 0, null, "0 setback(s) in 0 area(s); 0 area(s) with enough evidence for a lesson; 0 lesson(s) written or reinforced"),
    loop("review_lessons", "Reviewer lessons from people's pushback", 2, 2, "2 pull request(s) with pushback, 2 judged, 1 lesson(s) learned, 0 stuck"),
    loop("stop_outcomes", "What people did after asks, stops and blocks", 0, 0, "0 ask(s), stop(s) and block(s); 0 with a person's act recorded, 0 shown wrong (the judge is given those)"),
  ];
  // A loop a newer gateway adds, which this dashboard has no title for.
  if (o.extra) loops.push(loop("planner_lessons", "Planner lessons (API name)", 1, 2, "1 of 2 plans with a lesson"));
  const q = loops.filter((l) => l.state === "quiet").map((l) => l.key);
  const r = loops.filter((l) => l.state === "retrying").map((l) => l.key);
  return { window_days: 7, generated_at: iso(0), state: q.length ? "red" : "ok", quiet: q, retrying: r, loops };
}

/** One scope's numbers on GET /api/learning/scorecard (common::scorecard::row). */
function scoreRow(opened: number, merged: number, closed: number, extra: Record<string, number | null> = {}) {
  const finished = merged + closed;
  return {
    opened,
    merged,
    closed_unmerged: closed,
    open: opened - finished,
    reverted: 1,
    merge_rate: finished ? Math.round((merged / finished) * 1000) / 1000 : null,
    revert_rate: merged ? Math.round((1 / merged) * 1000) / 1000 : null,
    human_edited: 4,
    human_edited_rate: merged ? Math.round((4 / merged) * 1000) / 1000 : null,
    merged_as_written: Math.max(0, merged - 4),
    open_items: 3,
    open_items_rate: finished ? Math.round((3 / finished) * 1000) / 1000 : null,
    reviewed: merged,
    first_pass: Math.max(0, merged - 5),
    avg_review_rounds: 0.6,
    avg_hours_to_merge: 9.5,
    median_hours_to_merge_at_most: 8,
    median_past_hours: null,
    ...extra,
  };
}

/** GET /api/learning/scorecard: the team's counters and each repository's; `empty` is an install nothing was counted on yet. */
export function scorecardFixture(o: { repo: string; repo2: string; months?: number; only?: string; empty?: boolean }) {
  const none = { ...scoreRow(0, 0, 0), reverted: 0, human_edited: 0, merged_as_written: 0, open_items: 0, reviewed: 0, first_pass: 0, revert_rate: null, human_edited_rate: null, avg_review_rounds: null, avg_hours_to_merge: null, median_hours_to_merge_at_most: null };
  if (o.empty) return { months: o.months ?? 3, repo: o.only ?? "", since: null, team: none, repos: [], trend: [] };
  const a = { repo: o.repo, ...scoreRow(18, 12, 3) };
  const b = { repo: o.repo2, ...scoreRow(6, 4, 1, { avg_review_rounds: null, reviewed: 0, first_pass: 0 }) };
  const repos = o.only ? [a, b].filter((r) => r.repo === o.only) : [a, b];
  const team = o.only ? scoreRow(repos[0]?.opened ?? 0, repos[0]?.merged ?? 0, repos[0]?.closed_unmerged ?? 0) : { ...scoreRow(24, 16, 4), reverted: 2 };
  return { months: o.months ?? 3, repo: o.only ?? "", since: "2026-01", team, repos, trend: [{ month: "2026-01", ...scoreRow(24, 16, 4) }] };
}

/** GET /api/learning/lessons: one lesson in each state, and a guide pull request waiting for review. */
export function outcomeLessonsFixture(o: { repo: string; text: string; file: string; empty?: boolean }) {
  if (o.empty) return { lessons: [], guide_prs: [], guide_min_seen: 2 };
  const lesson = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
    id,
    repo: o.repo,
    text: `Build image addresses with the shared \`imageUrl\` helper, never from \`image.asset.url\`. ${o.text}`.trim(),
    check: `Search the diff under ${o.file || "apps/web/src"} for \`asset.url\`: there should be none.`,
    applies_to: "apps/web",
    source: "edited",
    seen: 2,
    contradicted: 0,
    prs: [`${o.repo}#12345`, `${o.repo}#12399`],
    evidence: [
      "PR #12345: people edited it before merging (`apps/web/src/blocks/card.tsx`)",
      `PR #12345 in people's words: "Use the shared image builder" ${o.text}`.trim(),
      "PR #12345 people's change:\napps/web/src/blocks/card.tsx\n-  const src = p.image.asset.url\n+  const src = imageUrl(p.image)",
    ],
    created_at: iso(20 * DAY),
    last_seen_at: iso(2 * DAY),
    status,
    guide_declined: false,
    guide_ready: status === "recalled",
    ...extra,
  });
  return {
    lessons: [
      lesson("les_ready", "recalled"),
      lesson("les_guide", "in_guide", { text: "Name migration files `NNNN_what.sql`.", check: "The new file under `db/migrations` starts with four digits.", source: "closed", seen: 3 }),
      lesson("les_against", "contradicted", { text: "Keep feature flags in `flags.ts`.", contradicted: 2, guide_declined: true }),
      lesson("les_area", "recalled", { text: "In `apps/web`: PR #12001 was closed without merging.", check: "", source: "", guide_ready: false, evidence: [] }),
    ],
    guide_prs: [{ repo: o.repo, pr: 12400, url: `https://github.com/${o.repo}/pull/12400`, state: "open", path: "AGENTS.md", lessons: 1, at: iso(DAY) }],
    guide_min_seen: 2,
  };
}

/** GET /api/learning/reviewers: one reviewer with an ask in use and one seen once, and a second reviewer. */
export function reviewerAsksFixture(o: { repo: string; text: string; canManage: boolean; forgotten?: Set<string>; empty?: boolean }) {
  const gone = o.forgotten ?? new Set<string>();
  if (o.empty) return { min_seen: 2, can_manage: o.canManage, reviewers: [] };
  const ask = (id: string, text: string, category: string, seen: number) => ({ id, text, category, seen, prs: Array.from({ length: seen }, (_, i) => `${o.repo}#${12345 + i}`), last_seen_at: iso(2 * DAY), given: seen >= 2 });
  const reviewers = [
    { login: "a-reviewer", asks: [ask("ask_tests", `Add a test for the empty state of every new block. ${o.text}`.trim(), "tests", 3), ask("ask_errors", "Return typed errors from the client layer", "error_handling", 1)] },
    { login: "another-reviewer", asks: [ask("ask_names", "Name handlers after the route they serve", "naming", 2)] },
  ]
    .filter((r) => !gone.has(r.login))
    .map((r) => ({ ...r, asks: r.asks.filter((a) => !gone.has(a.id)) }));
  return { min_seen: 2, can_manage: o.canManage, reviewers };
}

/** GET /api/learning/strategies: every agent's strategies, with a long reason to test wrapping. */
function strategiesFixture(o: { text: string }) {
  const row = (key: string, label: string, over: Record<string, unknown> = {}) => ({
    key,
    label,
    proposed: false,
    retired: false,
    pinned: false,
    factor: 1.35,
    dimension: "way",
    settled: 24,
    provisional: 3,
    tries: 31,
    kept: 18,
    kept_of: 24,
    kept_rate: 0.75,
    tokens: 9400000,
    tokens_per_result: 410000,
    under_sampled: false,
    why: o.text,
    ...over,
  });
  const agents = ["coder", "reviewer", "planner", "plan_chat", "feedback", "alert_fix", "security_fix"].map((agent) => ({
    agent,
    frozen: false,
    strategies: [row("standard", "Standard"), row("focused", "Focused", { retired: true, factor: 0.5 })],
  }));
  return {
    agents,
    frozen: false,
    freeze: { change: "", reason: "" },
    can_manage: true,
    check: { judged: 12, checked: 12, disagreed: 1, contradicted: 0, rate: 0.08, tolerance: 0.25, sample_share: 0.1 },
    rescore: { done: true, changed: 218 },
    proposals: [],
    ranges: { min_factor: 0.5, max_factor: 2 },
  };
}

export const learningData: Handler = ({ method, path }) => {
  if (path === "/api/learning/strategies" && method === "GET") return strategiesFixture({ text: `${SENTENCE} ${TOKEN}` });
  if (path === "/api/learning/health" && method === "GET") return learningHealthFixture({ repo: REPO, text: `${SENTENCE} ${TOKEN}` });
  if (path === "/api/learning/scorecard" && method === "GET") return scorecardFixture({ repo: REPO, repo2: REPO_2 });
  if (path === "/api/learning/lessons" && method === "GET") return outcomeLessonsFixture({ repo: REPO, text: `${SENTENCE} ${TOKEN}`, file: FILE });
  if (path === "/api/learning/reviewers" && method === "GET") return reviewerAsksFixture({ repo: REPO, text: `${SENTENCE} ${TOKEN}`, canManage: true });
  if (path === "/api/learning/reviewers/forget" && method === "POST") return { forgotten: 1 };
  if (path === "/api/settings/guide-prs") return { enabled: true, repos: { [REPO_2]: false }, can_manage: true };
  if (path === "/api/learning" && method === "GET") {
    return learningFixture({ repo: REPO, repo2: REPO_2, text: `${TITLE} ${SENTENCE} ${TOKEN}`, file: FILE, canManage: true });
  }
  if (path === "/api/learning/pin" && method === "POST") return { ok: true };
  if (path === "/api/learning/revert" && method === "POST") return { reverted: 1 };
  if (path === "/api/learning/restore" && method === "POST") return { ok: true };
  if (path === "/api/learning/weights" && method === "PUT") return { weights: Object.fromEntries(SIGNALS.map(([k, , w]) => [k, w])) };
  return undefined;
};
