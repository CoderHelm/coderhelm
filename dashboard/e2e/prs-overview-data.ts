// Invented answers for the Pull requests overview: the bookstore's org (acme)
// and its repos, every pull request's author a person (octocat, mara, theo,
// jun), CoderHelm or another bot. Five weeks from the summary research
// (normal, bad, quiet, CoderHelm waiting on people, unstable), plus a
// people-only org, a young install, a backfill in progress and one repo.

import type { OverviewDot, OverviewRepo, OverviewSummary, PrStage, PrsOverview, SummaryPart } from "../src/lib/api";

const H = 3600;
const D = 86_400;
const NOW = Date.now();
const iso = (secsAgo: number) => new Date(NOW - secsAgo * 1000).toISOString();

export type Scenario = "normal" | "bad" | "quiet" | "coderhelm_waiting" | "unstable" | "people_only" | "young" | "backfilling" | "empty";

/** A small seeded generator, so every run draws the same dots. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const REPOS = [
  "acme/checkout",
  "acme/web",
  "acme/inventory-api",
  "acme/mobile",
  "acme/search",
  "acme/catalog",
  "acme/payments",
  "acme/reviews",
  "acme/shipping",
  "acme/admin",
  "acme/emails",
  "acme/infra",
  "acme/recommendations",
  "acme/docs-site",
];

const TITLES = [
  "Round cart totals per currency",
  "Show stock per warehouse on the book page",
  "Cache the bestseller list for an hour",
  "Retry gift card redemption once",
  "Add the paperback filter to search",
  "Bump the image resizer to 4.2",
  "Split the order email into two templates",
  "Fix the wishlist count after sign out",
  "Store the shipping estimate on the order",
  "Paginate the author page",
  "Move the returns form to the new layout",
  "Log slow catalog queries",
];

const STATE_OF: Record<PrStage, [string, string][]> = {
  draft: [["draft", "Draft"]],
  first_review: [
    ["needs_review", "Needs review"],
    ["needs_reviewer", "Needs a reviewer"],
  ],
  in_review: [
    ["changes_requested", "Changes requested"],
    ["re_review", "Re-review needed"],
    ["needs_code_owner", "Needs a code owner"],
    ["open_threads", "Open threads"],
  ],
  blocked: [
    ["checks_failing", "Checks failing"],
    ["conflicts", "Conflicts"],
    ["needs_decision", "Needs a decision"],
  ],
  coderhelm_working: [["coderhelm_working", "CoderHelm working"]],
  approved: [
    ["checks_running", "Checks running"],
    ["ready_to_merge", "Ready to merge"],
    ["ready_auto_merge", "Ready, auto-merge on"],
  ],
};

const CYCLE = { p50: 19 * H, p85: Math.round(3.1 * D), p95: Math.round(6.2 * D) };

interface Shape {
  stages: Record<PrStage, number>;
  /** Share of each stage that is past p85. */
  old: Partial<Record<PrStage, number>>;
  coderhelmShare: number;
  botShare: number;
  /** Where the old ones gather. */
  hot?: string;
}

function dots(shape: Shape, seed: number): OverviewDot[] {
  const r = rng(seed);
  const out: OverviewDot[] = [];
  let n = 100;
  for (const stage of Object.keys(shape.stages) as PrStage[]) {
    const count = shape.stages[stage];
    for (let i = 0; i < count; i++) {
      const isOld = r() < (shape.old[stage] ?? 0);
      const age = isOld ? CYCLE.p85 + r() * 9 * D : 20 * 60 + r() * r() * CYCLE.p85;
      const who = stage === "coderhelm_working" || r() < shape.coderhelmShare ? "coderhelm" : r() < shape.botShare ? "bot" : "person";
      const repo = isOld && shape.hot && r() < 0.65 ? shape.hot : REPOS[Math.floor(r() * 9)];
      const [state, state_label] = STATE_OF[stage][Math.floor(r() * STATE_OF[stage].length)];
      const number = 300 + n++;
      out.push({
        key: `${repo}#${number}`,
        repo,
        number,
        title: who === "bot" ? "Bump the image resizer to 4.2" : TITLES[Math.floor(r() * TITLES.length)],
        stage,
        state,
        state_label,
        age_secs: Math.round(age),
        coderhelm: who === "coderhelm",
        author_type: who as "person" | "coderhelm" | "bot",
        band: age > CYCLE.p95 ? "p95" : age > CYCLE.p85 ? "p85" : age > CYCLE.p50 ? "p50" : null,
      });
    }
  }
  return out;
}

function repoRows(ds: OverviewDot[], flows: Record<string, [number, number]>, seed: number, quiet: string[] = ["acme/docs-site"]): OverviewRepo[] {
  const r = rng(seed);
  const rows: OverviewRepo[] = REPOS.map((repo) => {
    const mine = ds.filter((d) => d.repo === repo);
    const stages: Partial<Record<PrStage, number>> = {};
    for (const d of mine) stages[d.stage as PrStage] = (stages[d.stage as PrStage] ?? 0) + 1;
    const past = mine.filter((d) => d.band === "p85" || d.band === "p95").length;
    const [arrivals, merges] = flows[repo] ?? [Math.round(mine.length * 0.6 + r() * 3), Math.round(mine.length * 0.6 + r() * 3)];
    const isQuiet = quiet.includes(repo) || (mine.length === 0 && arrivals === 0 && merges === 0);
    const rangeHi = 3;
    const pastHigh = past > rangeHi;
    const inflow = arrivals > merges;
    const health = isQuiet ? "quiet" : pastHigh && inflow ? "stuck" : pastHigh || inflow ? "slowing" : "flowing";
    const short = repo.split("/")[1];
    return {
      repo,
      open: mine.length,
      stages,
      past_p85: past,
      past_p85_delta: past > 0 ? Math.round(r() * 4) - 1 : 0,
      first_review: mine.length ? { p50: Math.round((5 + r() * 18) * H), p85: Math.round((1 + r() * 3) * D) } : null,
      arrivals: isQuiet ? 0 : arrivals,
      merges: isQuiet ? 0 : merges,
      spark: Array.from({ length: 8 }, (_, i) => Math.max(0, Math.round(mine.length * (0.6 + 0.05 * i) + r() * 3 - 1))),
      oldest_secs: mine.length ? Math.max(...mine.map((d) => d.age_secs)) : null,
      reworked: isQuiet ? 0 : r() < 0.15 ? 1 : 0,
      health,
      why: isQuiet
        ? `No pull request activity in ${short} this week.`
        : `Past-p85 count ${past} is ${pastHigh ? "above" : "inside"} its 8-week range (0 to ${rangeHi}); arrivals ${arrivals} ${inflow ? "exceeded" : "did not exceed"} merges ${merges}.`,
      inherited: r() < 0.4,
      link: { overview: `repo=${repo}` },
    };
  });
  const rank = (h: string) => ({ stuck: 3, slowing: 2, flowing: 1, quiet: 0 })[h as "stuck"] ?? 0;
  return rows.sort((a, b) => b.past_p85 - a.past_p85 || (b.oldest_secs ?? 0) - (a.oldest_secs ?? 0) || rank(b.health) - rank(a.health));
}

const n = (v: number, fact: string, link: PrsOverview["needs_decision"]["link"], unit: "count" | "secs" | "share" = "count"): SummaryPart => ({ n: v, unit, fact, link });
const t = (s: string): SummaryPart => ({ t: s });
const merged = (q: string) => ({ github: `https://github.com/pulls?q=${encodeURIComponent(`is:pr org:acme is:merged ${q}`)}` });

const METHOD =
  "Facts are computed from CoderHelm's records of every pull request in the installed repos, people's, CoderHelm's and other bots'. Each is ranked by its effect on the org total; a change is mentioned only when it is at least 2 and 10% of the week before, and a wait only past 24 hours. Each line is a fixed template over one fact; no number is written that isn't in the facts.";

function summary(kind: Scenario): OverviewSummary {
  const window = { from: iso(7 * D), to: iso(0) };
  const computed_at = iso(40);
  const chLink = { list: "turn=coderhelm" };
  switch (kind) {
    case "bad":
      return {
        window,
        computed_at,
        verdict: {
          state: "slipping",
          word: "Slipping",
          parts: [t("Merges fell to "), n(14, "merges", merged("merged:>=2026-01-04")), t(" (from 33), and "), n(9, "shared_failing_check", { list: "repo=acme/inventory-api&state=checks_failing" }), t(" PRs in inventory-api fail the same required check, payments_test, since Wednesday.")],
        },
        tiles: [
          { fact: "merges", label: "merged", value: 14, unit: "count", delta: -19, link: merged("merged:>=2026-01-04") },
          { fact: "first_review_p50", label: "median wait for first review", value: 31 * H, unit: "secs", delta: 23 * H, link: { list: "stage=first_review" } },
          { fact: "blocked", label: "blocked", value: 13, unit: "count", delta: 9, link: { list: "stage=blocked" } },
        ],
        attention: [
          { rank: 1, fact: "shared_failing_check", owner: null, age_secs: 2 * D, link: { list: "repo=acme/inventory-api&state=checks_failing" }, parts: [t("payments_test fails on "), n(9, "shared_failing_check", { list: "repo=acme/inventory-api&state=checks_failing" }), t(" open PRs in inventory-api")] },
          { rank: 2, fact: "oldest_blocked", owner: "jun", age_secs: 3 * D, link: { list: "pr=acme/inventory-api#402" }, parts: [t("inventory-api#402, the oldest of them, waits on its author")] },
          { rank: 3, fact: "merged_without_review", owner: null, age_secs: null, link: merged("review:none merged:>=2026-01-04"), parts: [n(3, "merged_without_review", merged("review:none merged:>=2026-01-04")), t(" PRs merged with no human review, above 0 the week before")] },
          { rank: 4, fact: "review_gap", owner: null, age_secs: 31 * H, link: { list: "stage=first_review" }, parts: [t("Review requests outpaced reviews done, "), n(31, "review_requests", { list: "stage=first_review" }), t(" to "), n(19, "reviews_done", { list: "stage=first_review" })] },
        ],
        more: null,
        quiet: null,
        changed: { fact: "check_red", parts: [t("payments_test started failing Wednesday; the drop in merges follows from it.")] },
        stability: { fact: "rework", parts: [n(1, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" revert this week, in web; checks went red "), n(38, "check_red", { list: "state=checks_failing" }), t(" times (8-week range 9 to 15).")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [n(4, "coderhelm_blocked", { list: "turn=coderhelm&stage=blocked" }), t(" of its PRs fail the same check; it has not retried them, since the failure isn't in their code. Opened "), n(6, "coderhelm_opened", chLink), t(", merged "), n(2, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(", failed runs "), n(0, "coderhelm_failed_runs", { list: "turn=coderhelm" }), t(".")] },
        method: METHOD,
      };
    case "quiet":
      return {
        window,
        computed_at,
        verdict: { state: "ok", word: "Quiet", parts: [t("Quiet and clean. "), n(6, "merges", merged("merged:>=2026-01-04")), t(" PRs merged (a usual week is 27 to 34), with nothing stuck and nothing failing.")] },
        tiles: [
          { fact: "merges", label: "merged", value: 6, unit: "count", delta: -24, link: merged("merged:>=2026-01-04") },
          { fact: "open", label: "open", value: 4, unit: "count", delta: -3, link: { list: "" } },
        ],
        attention: [],
        more: null,
        quiet: { repos: 14, open: 4, parts: [t("Nothing needs you. Checked "), n(14, "repos", { overview: "" }), t(" repos and "), n(4, "open", { list: "" }), t(" open PRs: none waiting over 24 hours, none failing checks, none waiting on a reviewer.")] },
        changed: { fact: "arrivals", parts: [t("Activity was low all week; no repo got worse.")] },
        stability: { fact: "rework", parts: [t("No reverts or follow-up fixes in 14 days; checks went red "), n(2, "check_red", { list: "state=checks_failing" }), t(" times, inside the usual range.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [n(1, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(" PR merged, a dependency bump. Nothing pending, failed runs "), n(0, "coderhelm_failed_runs", chLink), t(".")] },
        method: METHOD,
      };
    case "coderhelm_waiting":
      return {
        window,
        computed_at,
        verdict: {
          state: "at_risk",
          word: "At risk",
          parts: [t("Work is done but not landing. CoderHelm has "), n(7, "coderhelm_waiting", { list: "turn=person&q=coderhelm" }), t(" PRs with checks green and its own review passed, waiting on a person for a median of "), n(Math.round(3.5 * D), "coderhelm_waiting_p50", { list: "turn=person&q=coderhelm" }, "secs"), t(".")],
        },
        tiles: [
          { fact: "coderhelm_waiting", label: "CoderHelm PRs waiting on people", value: 7, unit: "count", delta: 5, link: { list: "turn=person&q=coderhelm" } },
          { fact: "first_review_p50", label: "median wait for first review", value: 26 * H, unit: "secs", delta: 14 * H, link: { list: "stage=first_review" } },
          { fact: "merges", label: "merged", value: 29, unit: "count", delta: -2, link: merged("merged:>=2026-01-04") },
        ],
        attention: [
          { rank: 1, fact: "coderhelm_waiting", owner: "mara", age_secs: 4 * D, link: { list: "pr=acme/inventory-api#390" }, parts: [t("inventory-api#390: review requested 4 days ago, no response")] },
          { rank: 2, fact: "coderhelm_waiting", owner: "mara", age_secs: 4 * D, link: { list: "pr=acme/inventory-api#394" }, parts: [t("inventory-api#394: review requested 4 days ago, no response")] },
          { rank: 3, fact: "re_review", owner: "theo", age_secs: 2 * D, link: { list: "pr=acme/web#441" }, parts: [t("web#441: changes requested, CoderHelm pushed a fix, not re-reviewed yet")] },
          { rank: 4, fact: "needs_decision", owner: "octocat", age_secs: 5 * D, link: { list: "pr=acme/checkout#80" }, parts: [t("checkout#80: waiting on a product decision since Tuesday")] },
        ],
        more: { count: 3, link: { list: "turn=person&q=coderhelm" } },
        quiet: null,
        changed: { fact: "coderhelm_opened", parts: [t("CoderHelm opened "), n(12, "coderhelm_opened", chLink), t(" PRs (from 5); reviews done stayed at "), n(24, "reviews_done", { list: "stage=first_review" }), t(".")] },
        stability: { fact: "rework", parts: [t("No reverts in 14 days; "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" follow-up fix, to a person's PR.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [t("Waiting on people, not starting new work in inventory-api until #390 lands. Opened "), n(12, "coderhelm_opened", chLink), t(", merged "), n(5, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(", failed runs "), n(1, "coderhelm_failed_runs", chLink), t(".")] },
        method: METHOD,
      };
    case "unstable":
      return {
        window,
        computed_at,
        verdict: {
          state: "at_risk",
          word: "Unstable",
          parts: [t("Checks went red "), n(41, "check_red", { list: "state=checks_failing" }), t(" times on "), n(17, "check_red_prs", { list: "state=checks_failing" }), t(" PRs this week (8-week range 9 to 14), and "), n(2, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" merges were reverted.")],
        },
        tiles: [
          { fact: "check_red", label: "times checks went red", value: 41, unit: "count", delta: 29, link: { list: "state=checks_failing" } },
          { fact: "reverts", label: "reverted", value: 2, unit: "count", delta: 2, link: merged("revert in:title merged:>=2026-01-04") },
          { fact: "merges", label: "merged", value: 27, unit: "count", delta: -4, link: merged("merged:>=2026-01-04") },
        ],
        attention: [
          { rank: 1, fact: "shared_failing_check", owner: null, age_secs: 3 * D, link: { list: "repo=acme/web&state=checks_failing" }, parts: [t("e2e/checkout.spec went red and then green on the same commit on "), n(12, "flaky_check", { list: "repo=acme/web&state=checks_failing" }), t(" PRs in web")] },
          { rank: 2, fact: "reverts", owner: "theo", age_secs: 2 * D, link: { list: "pr=acme/web#447" }, parts: [t("web#447 reverted web#439 two days after it merged")] },
          { rank: 3, fact: "checks_failing", owner: "jun", age_secs: 30 * H, link: { list: "pr=acme/search#212" }, parts: [t("search#212 has failed checks for 30 hours")] },
        ],
        more: null,
        quiet: null,
        changed: { fact: "check_red", parts: [t("Red checks began Monday, after acme/infra#212 changed the CI image.")] },
        stability: { fact: "rework", parts: [n(2, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts and "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" follow-up fix in 14 days (8-week range 0 to 1).")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [n(6, "coderhelm_failed_runs", chLink), t(" of its "), n(15, "coderhelm_runs", chLink), t(" runs failed on the same check; it retried each once and marked them as failing outside their code. Opened "), n(9, "coderhelm_opened", chLink), t(", merged "), n(7, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(".")] },
        method: METHOD,
      };
    case "people_only":
      return {
        window,
        computed_at,
        verdict: { state: "at_risk", word: "At risk", parts: [n(11, "past_p85", { list: "past=p85" }), t(" of "), n(58, "open", { list: "" }), t(" open PRs have waited longer than 85% of the last 90 days' merged PRs took (up 4); 7 of them in checkout.")] },
        tiles: [
          { fact: "past_p85", label: "past p85", value: 11, unit: "count", delta: 4, link: { list: "past=p85" } },
          { fact: "merges", label: "merged", value: 40, unit: "count", delta: 1, link: merged("merged:>=2026-01-04") },
          { fact: "first_review_p50", label: "median wait for first review", value: 19 * H, unit: "secs", delta: 3 * H, link: { list: "stage=first_review" } },
        ],
        attention: [
          { rank: 1, fact: "concentration_repo", owner: null, age_secs: 4 * D, link: { list: "repo=acme/checkout&past=p85" }, parts: [n(7, "past_p85_repo", { list: "repo=acme/checkout&past=p85" }), t(" PRs past p85 in checkout, 6 with no first review")] },
          { rank: 2, fact: "oldest", owner: "mara", age_secs: 12 * D, link: { list: "pr=acme/checkout#301" }, parts: [t("checkout#301 waits on a review")] },
        ],
        more: null,
        quiet: null,
        changed: null,
        stability: { fact: "rework", parts: [n(1, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" revert in 14 days, in web.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [t("No PRs from CoderHelm in this window: opened "), n(0, "coderhelm_opened", chLink), t(", reviewed "), n(0, "coderhelm_reviewed", chLink), t(". Every number above is people's and other bots' work.")] },
        method: METHOD,
      };
    case "young":
    case "backfilling":
      return {
        window,
        computed_at,
        verdict: { state: "at_risk", word: "At risk", parts: [n(9, "past_p85", { list: "past=p85" }), t(" of "), n(41, "open", { list: "" }), t(" open PRs have waited longer than 85% of the merged PRs CoderHelm has seen took. Week-over-week changes need more history.")] },
        tiles: [
          { fact: "open", label: "open", value: 41, unit: "count", delta: null, link: { list: "" } },
          { fact: "past_p85", label: "past p85", value: 9, unit: "count", delta: null, link: { list: "past=p85" } },
        ],
        attention: [{ rank: 1, fact: "oldest", owner: "theo", age_secs: 9 * D, link: { list: "pr=acme/web#318" }, parts: [t("web#318 waits on a review")] }],
        more: null,
        quiet: null,
        changed: null,
        stability: { fact: "rework", parts: [n(0, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts seen so far; the usual range needs 8 weeks of history.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [t("Opened "), n(3, "coderhelm_opened", chLink), t(", merged "), n(2, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(", failed runs "), n(0, "coderhelm_failed_runs", chLink), t(".")] },
        method: METHOD,
      };
    case "empty":
      return {
        window,
        computed_at,
        verdict: { state: "ok", word: "Quiet", parts: [t("No pull requests yet.")] },
        tiles: [],
        attention: [],
        more: null,
        quiet: { repos: 0, open: 0, parts: [t("Nothing to check yet.")] },
        changed: null,
        stability: { fact: "rework", parts: [t("No merges yet.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [t("No PRs from CoderHelm yet.")] },
        method: METHOD,
      };
    default:
      return {
        window,
        computed_at,
        verdict: {
          state: "ok",
          word: "Healthy",
          parts: [t("Healthy week. "), n(38, "merges", merged("merged:>=2026-01-04")), t(" PRs merged (up from 31); median time to merge "), n(9 * H, "cycle_p50", merged("merged:>=2026-01-04"), "secs"), t(" (was 11h).")],
        },
        tiles: [
          { fact: "merges", label: "merged", value: 38, unit: "count", delta: 7, link: merged("merged:>=2026-01-04") },
          { fact: "cycle_p50", label: "median time to merge", value: 9 * H, unit: "secs", delta: -2 * H, link: merged("merged:>=2026-01-04") },
          { fact: "past_p85", label: "past p85", value: 4, unit: "count", delta: -2, link: { list: "past=p85" } },
        ],
        attention: [
          { rank: 1, fact: "ready_waiting", owner: "theo", age_secs: 26 * H, link: { list: "pr=acme/web#412" }, parts: [t("web#412 is approved and green, waiting on a merge")] },
          { rank: 2, fact: "ready_waiting", owner: "jun", age_secs: 25 * H, link: { list: "pr=acme/inventory-api#388" }, parts: [t("inventory-api#388 is approved and green, waiting on a merge")] },
          { rank: 3, fact: "first_review_wait", owner: "mara", age_secs: 2 * D, link: { list: "pr=acme/checkout#77" }, parts: [t("checkout#77 has waited 2 days for a first review")] },
        ],
        more: null,
        quiet: null,
        changed: { fact: "new_repo", parts: [t("mobile came online Tuesday: "), n(4, "arrivals_repo", { list: "repo=acme/mobile" }), t(" PRs there, all merged.")] },
        stability: { fact: "rework", parts: [n(0, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts and "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" follow-up fix in 14 days; checks failing on "), n(2, "checks_failing", { list: "state=checks_failing" }), t(" open PRs.")] },
        coderhelm: { fact: "coderhelm_author", link: chLink, parts: [t("Opened "), n(11, "coderhelm_opened", chLink), t(", merged "), n(9, "coderhelm_merged", merged("author:app/coderhelm merged:>=2026-01-04")), t(", "), n(2, "coderhelm_open", chLink), t(" in review, failed runs "), n(0, "coderhelm_failed_runs", chLink), t(".")] },
        method: METHOD,
      };
  }
}

const SHAPES: Record<Scenario, Shape> = {
  normal: { stages: { draft: 8, first_review: 14, in_review: 12, blocked: 4, coderhelm_working: 3, approved: 9 }, old: { first_review: 0.15, in_review: 0.1, blocked: 0.25 }, coderhelmShare: 0.15, botShare: 0.1 },
  bad: { stages: { draft: 7, first_review: 21, in_review: 14, blocked: 13, coderhelm_working: 2, approved: 4 }, old: { first_review: 0.4, in_review: 0.2, blocked: 0.6 }, coderhelmShare: 0.15, botShare: 0.08, hot: "acme/inventory-api" },
  quiet: { stages: { draft: 1, first_review: 1, in_review: 1, blocked: 0, coderhelm_working: 0, approved: 1 }, old: {}, coderhelmShare: 0.1, botShare: 0.2 },
  coderhelm_waiting: { stages: { draft: 6, first_review: 16, in_review: 10, blocked: 4, coderhelm_working: 2, approved: 7 }, old: { first_review: 0.35, in_review: 0.2 }, coderhelmShare: 0.35, botShare: 0.05, hot: "acme/inventory-api" },
  unstable: { stages: { draft: 5, first_review: 10, in_review: 9, blocked: 17, coderhelm_working: 3, approved: 6 }, old: { blocked: 0.35, first_review: 0.1 }, coderhelmShare: 0.2, botShare: 0.08, hot: "acme/web" },
  people_only: { stages: { draft: 8, first_review: 21, in_review: 14, blocked: 7, coderhelm_working: 0, approved: 8 }, old: { first_review: 0.35, in_review: 0.15, blocked: 0.2 }, coderhelmShare: 0, botShare: 0.12, hot: "acme/checkout" },
  young: { stages: { draft: 4, first_review: 14, in_review: 9, blocked: 6, coderhelm_working: 2, approved: 6 }, old: { first_review: 0.3, blocked: 0.3 }, coderhelmShare: 0.1, botShare: 0.1 },
  backfilling: { stages: { draft: 4, first_review: 14, in_review: 9, blocked: 6, coderhelm_working: 2, approved: 6 }, old: { first_review: 0.3, blocked: 0.3 }, coderhelmShare: 0.1, botShare: 0.1 },
  empty: { stages: { draft: 0, first_review: 0, in_review: 0, blocked: 0, coderhelm_working: 0, approved: 0 }, old: {}, coderhelmShare: 0, botShare: 0 },
};

const LABELS: Record<PrStage, string> = {
  draft: "Draft",
  first_review: "Waiting for first review",
  in_review: "In review",
  blocked: "Blocked",
  coderhelm_working: "CoderHelm working",
  approved: "Approved, not merged",
};

/** A whole overview answer for a scenario; `repo` scopes it to one repo. */
export function overview(kind: Scenario = "normal", repo?: string): PrsOverview {
  const shape = SHAPES[kind];
  let all = dots(shape, kind.length * 7919 + 17);
  const flows: Record<string, [number, number]> =
    kind === "bad" ? { "acme/inventory-api": [31, 19], "acme/checkout": [12, 6] } : kind === "coderhelm_waiting" ? { "acme/inventory-api": [14, 4] } : {};
  const repos = kind === "empty" ? REPOS.map((r) => ({ ...repoRows([], {}, 1)[0], repo: r, open: 0, stages: {}, past_p85: 0, arrivals: 0, merges: 0, spark: null, oldest_secs: null, health: "quiet", why: "No pull request activity.", link: { overview: `repo=${r}` } })) : repoRows(all, flows, 99);
  if (repo) all = all.filter((d) => d.repo === repo);
  const isEmpty = (kind as string) === "empty";
  const young = kind === "young" || kind === "backfilling" || isEmpty;
  const stagesCount = (s: PrStage) => all.filter((d) => d.stage === s).length;
  const strip = (Object.keys(LABELS) as PrStage[]).map((stage, i) => ({
    stage,
    label: LABELS[stage],
    count: stagesCount(stage),
    delta: young ? null : [2, 6, -2, kind === "bad" ? 9 : 1, 0, -1][i],
    spark: young ? null : Array.from({ length: 8 }, (_, w) => Math.max(0, stagesCount(stage) - 3 + ((w * 7 + i * 3) % 5))),
    past_p85: all.filter((d) => d.stage === stage && (d.band === "p85" || d.band === "p95")).length,
    link: { list: `stage=${stage}` },
  }));
  const open = all.filter((d) => d.stage !== "draft").length;
  const decisions = all.filter((d) => d.state === "needs_decision");
  const scoped = repo ? repos.filter((r) => r.repo === repo) : repos;
  const missing: PrsOverview["missing"] = [
    { path: "review.concentration.where", reason: "not_recorded", text: "Not recorded yet: CoderHelm doesn't store which paths or CODEOWNERS entries a review covered." },
    { path: "coderhelm.exceptions.cost_per_merged", reason: "not_recorded", text: "Not recorded yet: run cost isn't joined to pull requests." },
  ];
  if (young) {
    for (const s of Object.keys(LABELS)) missing.push({ path: `strip.${s}.delta`, reason: "history", text: "Not enough history yet: the week-over-week change needs a snapshot from 7 days ago." });
    missing.push({ path: "review.flow", reason: "history", text: "Not enough history yet: the weekly flow needs 2 weeks of review logs." });
    missing.push({ path: "review.depth.rubber_stamp", reason: "history", text: "Not enough history yet: the repo's p10 approval time needs 30 approvals." });
    missing.push({ path: "repo_view.flow", reason: "history", text: "Not enough history yet: the flow by stage needs 2 nightly snapshots." });
  }
  const chZero = kind === "people_only";
  const o: PrsOverview = {
    scope: { org: "acme", repo: repo ?? null, window: "7d", vs: "8w", repos: 14, repos_read: kind === "backfilling" ? 12 : 14, orgs: ["acme"] },
    synced_at: iso(40),
    generated_at: iso(40),
    history: {
      days: young ? 9 : 400,
      weeks: young ? 1 : 57,
      young,
      merged_90d: kind === "empty" ? 0 : young ? 47 : 412,
      since: iso(young ? 9 * D : 400 * D),
      backfill: kind === "backfilling" ? { repos: 40, repos_read: 12, done: false, days: 90 } : { repos: 14, repos_read: 14, done: true, days: 400 },
    },
    thresholds: {
      scope: repo ? "repo" : "org",
      inherited: !!repo && repo !== "acme/checkout",
      min_merged: 30,
      min_weeks: 8,
      external: young,
      cycle: isEmpty ? null : CYCLE,
      first_review: isEmpty ? null : { p50: 6 * H, p85: 2 * D },
      bands: [
        { key: "linearb_elite_cycle", label: "LinearB elite cycle time (p75)", secs: 25 * H, source: "LinearB benchmarks" },
        { key: "google_review", label: "Google whole review (median)", secs: 4 * H, source: "Sadowski et al." },
      ],
      rule: "p85 of ready-to-merge over 90 days; a repo with fewer than 30 merges uses the org's; before 8 weeks of history the external bands stand beside it, labeled as external.",
    },
    open,
    drafts: stagesCount("draft"),
    strip,
    turns: {
      person: all.filter((d) => ["first_review", "in_review"].includes(d.stage) || d.state === "needs_decision").length,
      coderhelm: all.filter((d) => d.stage === "coderhelm_working").length,
      machines: all.filter((d) => d.stage === "approved").length,
      nobody: kind === "quiet" || kind === "empty" ? 0 : 2,
    },
    needs_decision: { count: decisions.length, oldest_secs: decisions.length ? Math.max(...decisions.map((d) => d.age_secs)) : null, link: { list: "view=needs_decision" } },
    aging: { dots: all, total: all.length, shown: all.length },
    repos: scoped,
    rollup: {
      health: kind === "bad" ? "stuck" : kind === "quiet" || kind === "empty" ? "quiet" : kind === "normal" ? "flowing" : "slowing",
      repo: kind === "bad" ? "acme/inventory-api" : null,
      rule: "Stuck: past-p85 count above the repo's own 8-week range and arrivals above merges. Slowing: one of the two. Quiet: no PR activity in the window. The org takes the most severe state of any repo holding 10% or more of open PRs.",
    },
    review: {
      flow: young ? null : Array.from({ length: 8 }, (_, i) => ({ week: iso((7 - i) * 7 * D).slice(0, 10), requests: 18 + i * (kind === "bad" ? 2 : 1), done: 19 + (i % 3) - (kind === "bad" && i > 5 ? 4 : 0) })),
      gap: young ? null : kind === "bad" ? 12 : kind === "coderhelm_waiting" ? 9 : -1,
      concentration: { top_share: isEmpty ? null : 0.58, reviewers: 23, delta: young ? null : 0.09, where: null },
      depth: { merged_without_review: isEmpty ? null : kind === "bad" ? 0.09 : 0.03, rubber_stamp: young || isEmpty ? null : 0.06, median_size: isEmpty ? null : 86, median_size_delta: young ? null : 12 },
    },
    coderhelm: {
      author: chZero
        ? { opened: 0, merged: 0, closed_unmerged: 0, open: 0, merge_rate: null, p50_merge_secs: null, waiting_on_people: null, rule: "Merged / (merged + closed unmerged) for PRs resolved in the window; open PRs excluded." }
        : { opened: 14, merged: 11, closed_unmerged: 1, open: 2, merge_rate: 0.92, p50_merge_secs: 7 * H, waiting_on_people: 0.71, rule: "Merged / (merged + closed unmerged) for PRs resolved in the window; open PRs excluded." },
      fixer: chZero ? { fixed: 0, merged: 0, closed_unmerged: 0, open: 0 } : { fixed: 6, merged: 5, closed_unmerged: 0, open: 1 },
      reviewer: chZero ? { reviewed: 0, findings: null, verified_rate: null, p50_first_look_secs: null } : { reviewed: 38, findings: { p0: 3, p1: 9, p2: 21 }, verified_rate: 0.64, p50_first_look_secs: 360 },
      exceptions: {
        needs_decision: chZero ? 0 : decisions.filter((d) => d.coderhelm).length,
        oldest_secs: decisions.length ? Math.max(...decisions.map((d) => d.age_secs)) : null,
        reworked: chZero ? { coderhelm: 0, people: 1, coderhelm_merged: 0, people_merged: 40 } : { coderhelm: 0, people: 1, coderhelm_merged: 11, people_merged: 31 },
        merges: chZero ? null : { on_approval: 9, own_authority: 2 },
        cost_per_merged: null,
      },
    },
    facts: [
      { id: "open", kind: "count", scope: "acme", value: open, prev: open - 3, delta: 3, unusual: false, weight: 0.12, link: { list: "" } },
      { id: "past_p85", kind: "count", scope: "acme", value: all.filter((d) => d.band === "p85" || d.band === "p95").length, prev: 7, delta: 4, unusual: true, weight: 0.31, link: { list: "past=p85" } },
      { id: "merges", kind: "count", scope: "acme", value: 38, prev: 31, delta: 7, unusual: false, weight: 0.22, link: merged("merged:>=2026-01-04") },
      { id: "reverts", kind: "count", scope: "acme", value: 0, prev: 1, delta: -1, unusual: false, weight: 0.05, link: merged("revert in:title") },
    ],
    summary: summary(kind),
    missing,
    sources: [{ name: "records", read: "ok", detail: "" }],
  };
  if (repo) {
    const days = young ? 1 : 84;
    o.repo_view = {
      flow: young
        ? null
        : Array.from({ length: days }, (_, i) => ({
            day: iso((days - i) * D).slice(0, 10),
            stages: { draft: 1 + (i % 3 === 0 ? 1 : 0), first_review: 3 + Math.round(4 * Math.sin(i / 9) ** 2) + Math.floor(i / 20), in_review: 3 + (i % 5 === 0 ? 1 : 0), blocked: 1 + Math.floor(i / 30), coderhelm_working: i % 4 === 0 ? 1 : 0, approved: 2 },
          })),
      merged: Array.from({ length: 34 }, (_, i) => {
        const r = rng(i + 5);
        const ch = i % 4 === 0;
        return { key: `${repo}#${200 + i}`, number: 200 + i, title: TITLES[i % TITLES.length], cycle_secs: Math.round((1 + r() * r() * 120) * H), merged_at: iso((90 - i * 2.5) * D), coderhelm: ch };
      }),
    };
  }
  return o;
}

/** Every login the fixtures use for people: none may appear outside a pull request's row or an item's owner. */
export const PEOPLE = ["octocat", "mara", "theo", "jun"];
