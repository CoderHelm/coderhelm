import type { UsageDailyLimit, UsageSpend, UsageSpendFeature, UsageSpendModel, UsageSpender } from "../src/lib/api";

// Invented answers of /api/usage/spend for "Where tokens went". Each adds up
// the way the gateway's does: the models are tokens times price, and the
// features share out the same total.

const PRICES = {
  "claude-opus-5-5": { input: 4, output: 20, cache_read: 0.2, cache_write_5m: 5, cache_write_1h: 8 },
  "claude-sonnet-5-5": { input: 2, output: 10, cache_read: 0.2, cache_write_5m: 2.5, cache_write_1h: 4 },
  "claude-haiku-5-5": {
    input: 0.1, output: 0.5, cache_read: 0.01, cache_write_5m: 0.125, cache_write_1h: 0.2,
    long_prompt: { over_tokens: 100_000, input: 0.5, output: 2.5, cache_read: 0.05, cache_write_5m: 0.625, cache_write_1h: 1 },
  },
  "claude-opus-4-1": { input: 15, output: 75, cache_read: 1.5, cache_write_5m: 18.75, cache_write_1h: 30 },
} as const;

/** Millions of tokens: new input, output, cache read, cache write for 5 minutes and for 1 hour. */
export function model(id: keyof typeof PRICES, calls: number, m: [number, number, number, number, number], over: Partial<UsageSpendModel> = {}): UsageSpendModel {
  const p = PRICES[id];
  const usd = m[0] * p.input + m[1] * p.output + m[2] * p.cache_read + m[3] * p.cache_write_5m + m[4] * p.cache_write_1h;
  const t = m.map((x) => Math.round(x * 1_000_000));
  return {
    model: id, calls, tokens_in: t[0], tokens_out: t[1], cache_read: t[2], cache_write_5m: t[3], cache_write_1h: t[4], cache_write_unsplit: 0,
    usd: Math.round(usd * 1e6) / 1e6, price: p, in_price_list: true, priced_differently: false, ...over,
  };
}

export const limit = (over: Partial<UsageDailyLimit> = {}): UsageDailyLimit => ({ usd: 25, set_by_team: false, spent_usd: 1.2, usual_day_usd: 2.4, paused: false, resumed: false, over_usual: false, ...over });

/** The last feature takes what is left, so the rows add up to the models. */
function shareOut(models: UsageSpendModel[], rows: [feature: string, label: string, share: number, limit?: UsageDailyLimit | null][], rest: number, today = false): UsageSpendFeature[] {
  const total = models.reduce((n, m) => n + m.usd, 0) - rest;
  const calls = models.reduce((n, m) => n + m.calls, 0);
  const weight = rows.reduce((n, r) => n + r[2], 0);
  let [usdLeft, callsLeft] = [total, calls];
  return rows.map(([feature, label, share, l], i) => {
    const last = i === rows.length - 1;
    const usd = last ? usdLeft : Math.round((total * share * 100) / weight) / 100;
    const n = last ? callsLeft : Math.max(1, Math.round((calls * share) / weight));
    usdLeft -= usd;
    callsLeft -= n;
    const daily = l === undefined ? limit() : l;
    // On today's view, what the limit has counted is the row's own dollars.
    if (daily && today) daily.spent_usd = usd;
    return { feature, label, usd: Math.round(usd * 1e6) / 1e6, calls: Math.max(1, n), daily_limit: daily };
  });
}

function spend(over: Partial<UsageSpend>, models: UsageSpendModel[], rows: Parameters<typeof shareOut>[1], notSplit = 0): UsageSpend {
  const sum = models.reduce((n, m) => n + m.usd, 0);
  const tokens = models.reduce((n, m) => n + m.tokens_in + m.tokens_out + m.cache_read + m.cache_write_5m + m.cache_write_1h + m.cache_write_unsplit, 0);
  return {
    period: "2026-12",
    from: "2026-12-01T00:00:00+00:00",
    utc_days: "month",
    month: { days_so_far: 10, days: 31, over: false },
    months: [
      { month: "2026-12", tokens: 339_000_000, detailed: true }, { month: "2026-11", tokens: 2_500_000_000, detailed: true },
      { month: "2026-10", tokens: 410_000_000, detailed: true }, { month: "2026-09", tokens: 52_400_000, detailed: false },
    ],
    detailed: true,
    total: { usd: Math.round((sum + notSplit) * 1e6) / 1e6, calls: models.reduce((n, m) => n + m.calls, 0), tokens },
    compare: { month: "2026-11", days: 10, usd: 150.25 },
    features: shareOut(models, rows, 0, over.period === "today"),
    not_split_usd: notSplit,
    models,
    prices: { source: "https://platform.claude.com/docs/en/about-claude/pricing", checked: "2026-11-30", provider: "anthropic" },
    embeddings_usd: 0.04,
    top: [],
    top_since: null,
    limits_reset_at: "2026-12-11T00:00:00+00:00",
    ...over,
  };
}

export const spender = (over: Partial<UsageSpender>): UsageSpender => ({
  kind: "pull_request", repo: "acme/storefront", number: 412, ticket: null, title: "Round cart totals once, at the end",
  run_id: null, session_id: "rs_cart", features: ["PR reviews"], usd: 12.4, calls: 160, days: 1, ...over,
});

const TOP: UsageSpender[] = [
  spender({ kind: "run", repo: null, number: null, ticket: "SHOP-118", title: "Let shoppers save a delivery note", run_id: "01JEXAMPLERUN0000000000001", session_id: null, features: ["Ticket runs", "Memory"], usd: 21.63, calls: 412, days: 3 }),
  spender({}),
  spender({ repo: "acme/warehouse-sync", number: 88, title: "", session_id: null, usd: 6.1, calls: 74 }),
  spender({ kind: "run", repo: null, number: null, title: "", session_id: null, features: ["Ticket runs"], usd: 2.2, calls: 30 }),
];

/** A month that is still going: a paused feature, one near its limit, one with the team's own. */
export const NORMAL = spend(
  { top: TOP, top_since: "2026-12-04" },
  [model("claude-opus-5-5", 2310, [4.2, 2.1, 190, 8.4, 1.1]), model("claude-sonnet-5-5", 880, [1.6, 0.7, 41, 2.2, 0]), model("claude-haiku-5-5", 1404, [22, 1.9, 60, 4, 0])],
  [
    ["run", "Ticket runs", 44, limit({ usd: 40, set_by_team: true, spent_usd: 6.1, usual_day_usd: 8.2 })],
    ["review", "PR reviews", 27, limit({ spent_usd: 21.4, usual_day_usd: 5.5 })],
    ["app_map", "App map", 14, limit({ spent_usd: 25.3, paused: true })],
    ["navigator", "Navigator", 8, limit({ spent_usd: 13.1, usual_day_usd: 1.1, over_usual: true })],
    ["reward_judge", "Reward judge", 6],
    ["chat", "Plan chat", 4, null],
    ["other", "Other", 0.05, null],
  ],
);

/** An ordinary day so far, in the viewer's own hours. */
export const TODAY = spend(
  {
    period: "today", from: "2026-12-10T05:00:00+00:00", utc_days: null, month: null, compare: null,
    top: [
      spender({ usd: 5.9, calls: 71 }),
      spender({ kind: "run", repo: null, number: null, ticket: "SHOP-118", title: "Let shoppers save a delivery note", run_id: "01JEXAMPLERUN0000000000001", session_id: null, features: ["Ticket runs", "Memory"], usd: 5.2, calls: 96 }),
    ],
  },
  [model("claude-opus-5-5", 188, [0.4, 0.21, 16, 0.9, 0.1]), model("claude-sonnet-5-5", 61, [0.1, 0.05, 3.1, 0.2, 0])],
  [["review", "PR reviews", 48, limit({ spent_usd: 7, usual_day_usd: 5.5 })], ["run", "Ticket runs", 37, limit({ usd: 40, set_by_team: true, spent_usd: 5.2 })], ["memory", "Memory", 6], ["navigator", "Navigator", 5], ["reward_judge", "Reward judge", 4]],
);

/** The website's picture: the app map paused at its limit, ticket runs on the team's own. */
export const SITE = spend(
  {
    period: "today", from: "2026-12-10T05:00:00+00:00", utc_days: null, month: null, compare: null,
    top: [
      spender({ repo: "acme/web", usd: 4.8, calls: 64 }),
      spender({ kind: "run", repo: null, number: null, ticket: "ACME-123", title: "Let shoppers save a delivery note", run_id: "01JEXAMPLERUN0000000000001", session_id: null, features: ["Ticket runs"], usd: 4.2, calls: 81 }),
    ],
  },
  [model("claude-opus-5-5", 612, [1.3, 0.65, 48, 2.6, 0.3]), model("claude-sonnet-5-5", 148, [0.2, 0.1, 5, 0.36, 0])],
  [["app_map", "App map", 25.1, limit({ paused: true })], ["review", "PR reviews", 9.8], ["run", "Ticket runs", 8.2, limit({ usd: 40, set_by_team: true })], ["feedback", "PR follow-ups", 2.1], ["alert", "Alerts", 1.3]],
);

/** A busy day: seventeen features, most of them cents, one near its limit and a small one paused. */
export const MANY = spend(
  {
    period: "today", from: "2026-12-10T05:00:00+00:00", utc_days: null, month: null, compare: null,
    top: [spender({ usd: 8.4, calls: 103 }), spender({ kind: "run", repo: null, number: null, ticket: "SHOP-118", title: "Let shoppers save a delivery note", run_id: "01JEXAMPLERUN0000000000001", session_id: null, features: ["Ticket runs", "Memory"], usd: 7.9, calls: 140 })],
  },
  [model("claude-opus-5-5", 914, [1.6, 0.8, 60, 3.4, 0.5]), model("claude-sonnet-5-5", 310, [0.3, 0.15, 8, 0.5, 0])],
  [
    ["app_map", "App map", 21.4], ["review", "PR reviews", 18.2], ["run", "Ticket runs", 9.2, limit({ usd: 40, set_by_team: true })], ["feedback", "PR follow-ups", 3.1],
    ["alert", "Alerts", 2.4], ["memory", "Memory", 1.4], ["log_analysis", "Log analysis", 1.02, limit({ usd: 1, set_by_team: true, paused: true })], ["navigator", "Navigator", 0.8],
    ["infra", "Infrastructure analysis", 0.7], ["plan", "Plan tasks", 0.55], ["chat", "Plan chat", 0.5, null], ["brain", "Chat", 0.4, null], ["reward_judge", "Reward judge", 0.3],
    ["release_notes", "Release notes", 0.2], ["security", "Security checks", 0.1], ["tests", "Test results", 0.05], ["other", "Other", 0.03, null],
  ],
);

/** The viewer's own days, with little in them. */
export const SPARSE = spend(
  { period: "today", from: "2026-12-10T05:00:00+00:00", utc_days: null, month: null, compare: null, embeddings_usd: 0, top: [spender({ usd: 0.31, calls: 1 })] },
  [model("claude-sonnet-5-5", 3, [0.06, 0.02, 0, 0, 0])],
  [["review", "PR reviews", 98], ["memory", "Memory", 2]],
);

export const ONE = spend(
  { compare: null, months: [{ month: "2026-12", tokens: 2_820_000, detailed: true }], embeddings_usd: 0, top: [spender({ usd: 3.1, calls: 24 })] },
  [model("claude-opus-5-5", 24, [0.2, 0.08, 2.5, 0.04, 0])],
  [["review", "PR reviews", 1]],
);

export const ZERO: UsageSpend = { ...spend({ compare: { month: "2026-11", days: 10, usd: 150.25 }, embeddings_usd: 0 }, [], []), features: [] };

/** A whole month that is over, with every kind of work and spend from before it was split. */
export const LONG = spend(
  {
    period: "2026-11", from: "2026-11-01T00:00:00+00:00", month: { days_so_far: 30, days: 30, over: true }, compare: { month: "2026-10", days: 31, usd: null },
    top: [...TOP, ...Array.from({ length: 6 }, (_, i) => spender({ number: 300 + i, title: `Move the order export to the new queue, part ${i + 1} of 6, with its tests and the old path removed`, usd: 5.4 - i * 0.7, calls: 60 - i * 7, days: i + 1 }))],
    top_since: "2026-11-06",
    prices: { source: "https://platform.claude.com/docs/en/about-claude/pricing", checked: "2026-11-30", provider: "bedrock" },
  },
  [
    model("claude-opus-5-5", 18_240, [30, 14, 1400, 61, 9]),
    model("claude-sonnet-5-5", 7_105, [11, 5.2, 330, 18, 0], { priced_differently: true, usd: 139.5, cache_write_unsplit: 2_400_000 }),
    model("claude-opus-4-1", 12, [0.1, 0.02, 0, 0.05, 0]),
    model("claude-haiku-5-5", 9_900, [160, 14, 410, 31, 0]),
  ],
  (
    [
      ["run", "Ticket runs", 310], ["review", "PR reviews", 240], ["feedback", "PR follow-ups", 130], ["app_map", "App map", 61], ["security_fix", "Security fix runs", 44],
      ["log_analysis", "Log analysis", 30], ["infra", "Infrastructure analysis", 21], ["chat", "Plan chat", 18], ["brain", "Chat", 15], ["plan", "Plan tasks", 12],
      ["memory", "Memory", 9], ["onboard", "Onboarding", 7], ["navigator", "Navigator", 5], ["security", "Security checks", 4], ["reward_judge", "Reward judge", 3],
      ["alert", "Alerts", 2], ["release_notes", "Release notes", 1], ["tests", "Test results", 0.6], ["skill_run", "Scheduled skills", 0.4], ["other", "Other", 0.2],
    ] as [string, string, number][]
  ).map(([f, l, s]) => [f, l, s, null]),
  14.35,
);

/** A month from before calls were counted one by one. */
export const OLD: UsageSpend = {
  ...spend({ period: "2026-09", from: "2026-09-01T00:00:00+00:00", month: { days_so_far: 30, days: 30, over: true }, compare: null, detailed: false, embeddings_usd: 0 }, [], []),
  features: [], total: { usd: 0, calls: 0, tokens: 52_400_000 },
};
