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
  /** Share of old ones whose turn-holder is idle; ones blocked by a red main in `hot`. */
  idle?: number;
  mainBlocked?: number;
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
        idle: age > CYCLE.p50 && stage !== "draft" && r() < (shape.idle ?? 0.5),
        main_blocked: stage === "blocked" && repo === shape.hot && r() < (shape.mainBlocked ?? 0),
      });
    }
  }
  return out;
}

type Health = "healthy" | "at_risk" | "slipping" | "quiet";

interface RepoExtra {
  health?: Health;
  flags?: string[];
  main_red_secs?: number;
  reverts?: number;
  security?: { count: number; worst: "critical" | "high" | "medium" | "low" };
  bypasses?: number;
  human?: number;
  flows?: [number, number];
}

function repoRows(ds: OverviewDot[], extra: Record<string, RepoExtra>, seed: number, quiet: string[] = ["acme/docs-site"]): OverviewRepo[] {
  const r = rng(seed);
  const rows: OverviewRepo[] = REPOS.map((repo) => {
    const x = extra[repo] ?? {};
    const mine = ds.filter((d) => d.repo === repo);
    const stages: Partial<Record<PrStage, number>> = {};
    for (const d of mine) stages[d.stage as PrStage] = (stages[d.stage as PrStage] ?? 0) + 1;
    const past = mine.filter((d) => d.band === "p85" || d.band === "p95").length;
    const [arrivals, merges] = x.flows ?? [Math.round(mine.length * 0.6 + r() * 3), Math.round(mine.length * 0.6 + r() * 3)];
    const isQuiet = quiet.includes(repo) || (mine.length === 0 && arrivals === 0 && merges === 0);
    const inflow = arrivals > merges;
    const health: Health = isQuiet ? "quiet" : x.health ?? (past > 3 && inflow ? "at_risk" : "healthy");
    const short = repo.split("/")[1];
    const fewMerges = merges < 10;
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
      reworked: isQuiet ? 0 : x.reverts ?? 0,
      stale: mine.filter((d) => d.idle).length,
      abandoned: mine.filter((d) => d.idle && d.age_secs > 14 * D).length,
      human_reviewed: isQuiet || fewMerges ? null : x.human ?? 0.9 + r() * 0.1,
      human_reviewed_delta: isQuiet || fewMerges ? null : Math.round((r() * 6 - 3)) / 100,
      ci_first_try: isQuiet || mine.length + merges < 10 ? null : 0.64 + r() * 0.25,
      main_red_secs: isQuiet ? 0 : x.main_red_secs ?? 0,
      reverts: isQuiet ? 0 : x.reverts ?? 0,
      large_share: isQuiet || fewMerges ? null : 0.05 + r() * 0.2,
      security_past_sla: x.security ?? null,
      bypasses_unreviewed: x.bypasses ?? 0,
      flags: x.flags ?? [],
      health,
      why: isQuiet
        ? `No pull request activity in ${short} this week.`
        : x.flags?.length
          ? x.flags.join("; ")
          : `Past-p85 count ${past}, inside its 8-week range; arrivals ${arrivals}, merges ${merges}.`,
      inherited: r() < 0.4,
      link: { overview: `repo=${repo}` },
    };
  });
  const rank = (h: string) => ({ slipping: 3, at_risk: 2, healthy: 1, quiet: 0 })[h as Health] ?? 0;
  return rows.sort((a, b) => rank(b.health) - rank(a.health) || b.past_p85 - a.past_p85 || (b.oldest_secs ?? 0) - (a.oldest_secs ?? 0));
}

const n = (v: number, fact: string, link: PrsOverview["needs_decision"]["link"], unit: "count" | "secs" | "share" = "count"): SummaryPart => ({ n: v, unit, fact, link });
const t = (s: string): SummaryPart => ({ t: s });
/** "(usual 31 to 40)": the range's ends are facts too. */
const usual = (lo: number, hi: number, after: string): SummaryPart[] => [t(" (usual "), n(lo, "merges_8w_low", merged("merged:>=2026-01-04")), t(" to "), n(hi, "merges_8w_high", merged("merged:>=2026-01-04")), t(after)];
const merged = (q: string) => ({ github: `https://github.com/pulls?q=${encodeURIComponent(`is:pr org:acme is:merged ${q}`)}` });

const METHOD =
  "Facts are computed from CoderHelm's records of every pull request in the installed repos, people's, CoderHelm's and other bots'. Each is ranked by its effect on the org total; a change is mentioned only when it is at least 2 and 10% of the week before, a wait only past 24 hours, and no rate on fewer than 10 events. Each line is a fixed template over one fact; no number is written that isn't in the facts.";

const RULE =
  "Slipping: any obligation breached (a critical security fix past its SLA, an unreviewed bypass, a high-severity finding merged) or main red now. At risk: a headline number outside its 8-week range in the bad direction. Quiet: merges under a quarter of the 8-week median and nothing past usual. Healthy otherwise. The org takes the worst state of any repo holding 10% or more of open PRs, plus any obligation breach anywhere.";

interface Tiles {
  stale: [number, number | null];
  redSecs: number | null;
  reverts: number;
  reviewed: [number | null, number | null];
}

function tiles(x: Tiles): OverviewSummary["tiles"] {
  return [
    { fact: "stale", label: "Stale: idle past the stage p85", value: x.stale[0], unit: "count", delta: x.stale[1], link: { list: "view=stale" } },
    {
      fact: "failures",
      label: "Failures: main red this week",
      value: x.redSecs,
      unit: "secs",
      delta: null,
      second: { value: x.reverts, unit: "count", label: x.reverts === 1 ? "revert" : "reverts", link: merged("revert in:title merged:>=2026-01-04") },
      link: { list: "state=checks_failing" },
    },
    { fact: "reviewed", label: "Reviewed: human-approved merges", value: x.reviewed[0], unit: "share", delta: x.reviewed[1], link: merged("review:approved merged:>=2026-01-04") },
  ];
}

const CH = { list: "turn=coderhelm" };
const chMerged = merged("author:app/coderhelm merged:>=2026-01-04");

function summary(kind: Scenario): OverviewSummary {
  const window = { from: iso(7 * D), to: iso(0) };
  const computed_at = iso(40);
  const base = { window, computed_at, method: METHOD, more: null, quiet: null };
  switch (kind) {
    case "bad":
      return {
        ...base,
        verdict: {
          state: "slipping",
          word: "Slipping",
          rule: RULE,
          parts: [n(2, "security_past_sla", { list: "repo=acme/payments" }), t(" critical security fixes in payments are past their SLA, and inventory-api main has been red on payments_test since Wednesday. Merges fell to "), n(14, "merges", merged("merged:>=2026-01-04")), ...usual(31, 40, ".")],
        },
        tiles: tiles({ stale: [17, 6], redSecs: 2 * D + 3 * H, reverts: 1, reviewed: [0.85, -0.1] }),
        attention: [
          { rank: 1, fact: "security_past_sla", owner: "payments-team", owner_kind: "team", age_secs: 11 * D, link: { list: "repo=acme/payments" }, parts: [n(2, "security_past_sla", { list: "repo=acme/payments" }), t(" critical security fixes past SLA: payments#311, #318")] },
          { rank: 2, fact: "main_red", owner: "inventory CODEOWNERS", owner_kind: "codeowners", age_secs: 2 * D, link: { list: "repo=acme/inventory-api&state=checks_failing" }, parts: [t("inventory-api main red on payments_test; "), n(9, "blocked_by_main", { list: "repo=acme/inventory-api&state=checks_failing" }), t(" PRs fail behind it")] },
          { rank: 3, fact: "bypass", owner: "infra-owners", owner_kind: "team", age_secs: D, link: { list: "pr=acme/infra#212" }, parts: [t("infra#212 merged through an admin bypass, no review after")] },
          { rank: 4, fact: "no_review", owner: null, owner_note: "no reviewer was requested", age_secs: null, link: merged("repo:acme/web review:none merged:>=2026-01-04"), parts: [n(3, "merged_without_review", merged("repo:acme/web review:none merged:>=2026-01-04")), t(" merges in web with no review event")] },
          { rank: 5, fact: "stale", owner: "checkout CODEOWNERS", owner_kind: "codeowners", age_secs: 4 * D, link: { list: "repo=acme/checkout&past=p85" }, parts: [n(7, "past_p85_repo", { list: "repo=acme/checkout&past=p85" }), t(" checkout PRs past usual with no first review")] },
        ],
        changed: { fact: "check_red", parts: [t("payments_test started failing Wednesday on inventory-api main; the drop in merges follows from it.")] },
        stability: { fact: "rework", parts: [n(1, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" revert this week, in web; merged PRs later reverted or hotfixed: "), n(0.031, "proxy", merged("merged:>=2026-01-04"), "share"), t(" over 30 days.")] },
        coderhelm: { fact: "coderhelm_runs", link: CH, parts: [n(4, "coderhelm_blocked", { list: "turn=coderhelm&stage=blocked" }), t(" of its PRs are blocked on the red main; it has not rerun them, since the failure isn't in their code. Opened "), n(6, "coderhelm_opened", CH), t(", merged "), n(2, "coderhelm_merged", chMerged), t(".")] },
      };
    case "quiet":
      return {
        ...base,
        verdict: { state: "quiet", word: "Quiet", rule: RULE, parts: [n(6, "merges", merged("merged:>=2026-01-04")), t(" PRs merged (usual about "), n(30, "merges_8w_median", merged("merged:>=2026-01-04")), t("), with nothing past usual and nothing failing.")] },
        tiles: tiles({ stale: [0, -2], redSecs: 0, reverts: 0, reviewed: [null, null] }),
        attention: [],
        quiet: {
          repos: 14,
          open: 9,
          parts: [t("Nothing needs you. Checked "), n(14, "repos", { overview: "" }), t(" repos and "), n(9, "open", { list: "" }), t(" open PRs: none stale, main green all week, no reverts, every merge human-reviewed, no security fix past SLA, no bypasses.")],
        },
        changed: { fact: "arrivals", parts: [t("Activity was low all week; no repo got worse.")] },
        stability: { fact: "rework", parts: [t("No reverts or hotfix suspects in 14 days; main stayed green in every repo.")] },
        coderhelm: { fact: "coderhelm_author", link: CH, parts: [n(1, "coderhelm_merged", chMerged), t(" PR merged, a dependency bump. No runs gave up or were stopped.")] },
      };
    case "coderhelm_waiting":
      return {
        ...base,
        verdict: {
          state: "at_risk",
          word: "At risk",
          rule: RULE,
          parts: [t("Work is done but not landing: "), n(7, "coderhelm_waiting", { list: "turn=person&q=coderhelm" }), t(" CoderHelm PRs are green and passed its review, waiting on a person for a median of "), n(Math.round(3.5 * D), "coderhelm_waiting_p50", { list: "turn=person&q=coderhelm" }, "secs"), t(". "), n(29, "merges", merged("merged:>=2026-01-04")), t(" merged"), ...usual(31, 40, ".")],
        },
        tiles: tiles({ stale: [13, 5], redSecs: 0, reverts: 0, reviewed: [0.96, 0.01] }),
        attention: [
          { rank: 1, fact: "coderhelm_waiting", owner: "mara", owner_kind: "person", age_secs: 4 * D, link: { list: "pr=acme/inventory-api#390" }, parts: [t("inventory-api#390: review requested 4 days ago, no response")] },
          { rank: 2, fact: "coderhelm_waiting", owner: "mara", owner_kind: "person", age_secs: 4 * D, link: { list: "pr=acme/inventory-api#394" }, parts: [t("inventory-api#394: review requested 4 days ago, no response")] },
          { rank: 3, fact: "re_review", owner: "theo", owner_kind: "person", age_secs: 2 * D, link: { list: "pr=acme/web#441" }, parts: [t("web#441: CoderHelm pushed the requested change; not re-reviewed yet")] },
          { rank: 4, fact: "needs_decision", owner: "octocat", owner_kind: "person", age_secs: 5 * D, link: { list: "pr=acme/checkout#80" }, parts: [t("checkout#80: CoderHelm needs a decision on the migration order")] },
        ],
        more: { count: 3, link: { list: "turn=person&q=coderhelm" } },
        changed: { fact: "coderhelm_opened", parts: [t("CoderHelm opened "), n(12, "coderhelm_opened", CH), t(" PRs (from 5); reviews done stayed at "), n(24, "reviews_done", { list: "stage=first_review" }), t(".")] },
        stability: { fact: "rework", parts: [t("No reverts in 14 days; "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" hotfix suspect, on a person's PR.")] },
        coderhelm: { fact: "coderhelm_waiting", link: CH, parts: [t("Blocked on people: not starting new work in inventory-api until #390 lands. Opened "), n(12, "coderhelm_opened", CH), t(", merged "), n(5, "coderhelm_merged", chMerged), t("; runs: 10 first-try green, 2 green after fixes.")] },
      };
    case "unstable":
      return {
        ...base,
        verdict: {
          state: "at_risk",
          word: "At risk",
          rule: RULE,
          parts: [t("Checks are flaky: "), n(3, "flaky_new", { list: "state=checks_failing" }), t(" new flaky checks, web main red twice, and "), n(2, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" merges reverted. "), n(27, "merges", merged("merged:>=2026-01-04")), t(" merged"), ...usual(31, 40, ".")],
        },
        tiles: tiles({ stale: [9, 1], redSecs: Math.round(4.5 * H), reverts: 2, reviewed: [0.93, -0.02] }),
        attention: [
          { rank: 1, fact: "flaky", owner: "web-platform", owner_kind: "team", age_secs: 3 * D, link: { list: "repo=acme/web&state=checks_failing" }, parts: [t("e2e/checkout.spec failed then passed on the same commit "), n(12, "flaky_retries", { list: "repo=acme/web&state=checks_failing" }), t(" times in web")] },
          { rank: 2, fact: "main_red", owner: "web CODEOWNERS", owner_kind: "codeowners", age_secs: 2 * D, link: { list: "pr=acme/web#447" }, parts: [t("web main red Tuesday 10:02 to 13:40 and Thursday 16:15 to 17:05; green after web#447")] },
          { rank: 3, fact: "reverts", owner: "theo", owner_kind: "person", age_secs: 2 * D, link: { list: "pr=acme/web#447" }, parts: [t("web#447 reverted web#439 two days after it merged")] },
        ],
        changed: { fact: "flaky_new", parts: [t("Red checks began Monday, after acme/infra#212 changed the CI image (suspect: merged 2h before, same runner).")] },
        stability: { fact: "rework", parts: [n(2, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts and "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" hotfix suspect in 14 days (8-week range 0 to 1).")] },
        coderhelm: { fact: "coderhelm_runs", link: CH, parts: [n(6, "coderhelm_rerun_only", CH), t(" of its "), n(15, "coderhelm_runs", CH), t(" runs went green only on a rerun: flaky, not fixed, and labeled so. Opened "), n(9, "coderhelm_opened", CH), t(", merged "), n(7, "coderhelm_merged", chMerged), t(".")] },
      };
    case "people_only":
      return {
        ...base,
        verdict: { state: "at_risk", word: "At risk", rule: RULE, parts: [n(11, "past_p85", { list: "past=p85" }), t(" open PRs are past usual (up 4), 7 of them in checkout with no first review. "), n(40, "merges", merged("merged:>=2026-01-04")), t(" merged"), ...usual(31, 40, ".")] },
        tiles: tiles({ stale: [11, 4], redSecs: 0, reverts: 1, reviewed: [0.94, 0] }),
        attention: [
          { rank: 1, fact: "stale", owner: "checkout CODEOWNERS", owner_kind: "codeowners", age_secs: 4 * D, link: { list: "repo=acme/checkout&past=p85" }, parts: [n(7, "past_p85_repo", { list: "repo=acme/checkout&past=p85" }), t(" checkout PRs past usual with no first review")] },
          { rank: 2, fact: "oldest", owner: "mara", owner_kind: "person", age_secs: 12 * D, link: { list: "pr=acme/checkout#301" }, parts: [t("checkout#301 waits on a review")] },
          { rank: 3, fact: "dependency", owner: null, owner_note: "a bot's PR with no reviewer", age_secs: 9 * D, link: { list: "pr=acme/web#355" }, parts: [t("web#355, a Dependabot bump, has had no review in 9 days")] },
        ],
        changed: null,
        stability: { fact: "rework", parts: [n(1, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" revert in 14 days, in web; main stayed green.")] },
        coderhelm: { fact: "coderhelm_author", link: CH, parts: [t("No PRs from CoderHelm in this window: opened "), n(0, "coderhelm_opened", CH), t(", reviewed "), n(0, "coderhelm_reviewed", CH), t(". Every number above is people's and other bots' work.")] },
      };
    case "young":
    case "backfilling":
      return {
        ...base,
        verdict: { state: "at_risk", word: "At risk", rule: RULE, parts: [n(9, "past_p85", { list: "past=p85" }), t(" of "), n(41, "open", { list: "" }), t(" open PRs have waited longer than 85% of the merged PRs read so far took. Week-over-week changes need more history.")] },
        tiles: tiles({ stale: [9, null], redSecs: null, reverts: 0, reviewed: [null, null] }),
        attention: [{ rank: 1, fact: "oldest", owner: "theo", owner_kind: "person", age_secs: 9 * D, link: { list: "pr=acme/web#318" }, parts: [t("web#318 waits on a review")] }],
        changed: null,
        stability: { fact: "rework", parts: [n(0, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts seen so far; the usual range needs 8 weeks of history.")] },
        coderhelm: { fact: "coderhelm_author", link: CH, parts: [t("Opened "), n(3, "coderhelm_opened", CH), t(", merged "), n(2, "coderhelm_merged", chMerged), t("; no runs gave up.")] },
      };
    case "empty":
      return {
        ...base,
        verdict: { state: "quiet", word: "Quiet", rule: RULE, parts: [t("No pull requests yet.")] },
        tiles: [],
        attention: [],
        quiet: { repos: 0, open: 0, parts: [t("Nothing to check yet.")] },
        changed: null,
        stability: { fact: "rework", parts: [t("No merges yet.")] },
        coderhelm: { fact: "coderhelm_author", link: CH, parts: [t("No PRs from CoderHelm yet.")] },
      };
    default:
      return {
        ...base,
        verdict: {
          state: "healthy",
          word: "Healthy",
          rule: RULE,
          parts: [n(38, "merges", merged("merged:>=2026-01-04")), t(" PRs merged"), ...usual(31, 40, ", median time to merge "), n(9 * H, "cycle_p50", merged("merged:>=2026-01-04"), "secs"), t(" (was "), n(11 * H, "cycle_p50_before", merged("merged:>=2026-01-04"), "secs"), t("); nothing is past a deadline and main stayed green.")],
        },
        tiles: tiles({ stale: [4, -2], redSecs: 0, reverts: 0, reviewed: [0.97, 0.01] }),
        attention: [
          { rank: 1, fact: "ready_waiting", owner: "theo", owner_kind: "person", age_secs: 26 * H, link: { list: "pr=acme/web#412" }, parts: [t("web#412 is approved and green, waiting on a merge")] },
          { rank: 2, fact: "ready_waiting", owner: "jun", owner_kind: "person", age_secs: 25 * H, link: { list: "pr=acme/inventory-api#388" }, parts: [t("inventory-api#388 is approved and green, waiting on a merge")] },
          { rank: 3, fact: "first_review_wait", owner: null, owner_note: "no reviewer assigned", age_secs: 2 * D, link: { list: "pr=acme/checkout#77" }, parts: [t("checkout#77 has waited 2 days for a first review")] },
        ],
        changed: { fact: "new_repo", parts: [t("mobile came online Tuesday: "), n(4, "arrivals_repo", { list: "repo=acme/mobile" }), t(" PRs there, all merged.")] },
        stability: { fact: "rework", parts: [n(0, "reverts", merged("revert in:title merged:>=2026-01-04")), t(" reverts and "), n(1, "follow_ups", merged("merged:>=2026-01-04")), t(" hotfix suspect in 14 days; main stayed green.")] },
        coderhelm: { fact: "coderhelm_runs", link: CH, parts: [t("Opened "), n(11, "coderhelm_opened", CH), t(", merged "), n(9, "coderhelm_merged", chMerged), t("; runs: 9 first-try green, 2 green after fixes, none gave up.")] },
      };
  }
}

const SHAPES: Record<Scenario, Shape> = {
  normal: { stages: { draft: 8, first_review: 14, in_review: 12, blocked: 4, coderhelm_working: 3, approved: 9 }, old: { first_review: 0.15, in_review: 0.1, blocked: 0.25 }, coderhelmShare: 0.15, botShare: 0.1, idle: 0.3 },
  bad: { stages: { draft: 7, first_review: 21, in_review: 14, blocked: 13, coderhelm_working: 2, approved: 4 }, old: { first_review: 0.4, in_review: 0.2, blocked: 0.6 }, coderhelmShare: 0.15, botShare: 0.08, hot: "acme/inventory-api", idle: 0.6, mainBlocked: 0.9 },
  quiet: { stages: { draft: 1, first_review: 1, in_review: 1, blocked: 0, coderhelm_working: 0, approved: 1 }, old: {}, coderhelmShare: 0.1, botShare: 0.2, idle: 0 },
  coderhelm_waiting: { stages: { draft: 6, first_review: 16, in_review: 10, blocked: 4, coderhelm_working: 2, approved: 7 }, old: { first_review: 0.35, in_review: 0.2 }, coderhelmShare: 0.35, botShare: 0.05, hot: "acme/inventory-api", idle: 0.6 },
  unstable: { stages: { draft: 5, first_review: 10, in_review: 9, blocked: 17, coderhelm_working: 3, approved: 6 }, old: { blocked: 0.35, first_review: 0.1 }, coderhelmShare: 0.2, botShare: 0.08, hot: "acme/web", idle: 0.3, mainBlocked: 0.5 },
  people_only: { stages: { draft: 8, first_review: 21, in_review: 14, blocked: 7, coderhelm_working: 0, approved: 8 }, old: { first_review: 0.35, in_review: 0.15, blocked: 0.2 }, coderhelmShare: 0, botShare: 0.12, hot: "acme/checkout", idle: 0.5 },
  young: { stages: { draft: 4, first_review: 14, in_review: 9, blocked: 6, coderhelm_working: 2, approved: 6 }, old: { first_review: 0.3, blocked: 0.3 }, coderhelmShare: 0.1, botShare: 0.1 },
  backfilling: { stages: { draft: 4, first_review: 14, in_review: 9, blocked: 6, coderhelm_working: 2, approved: 6 }, old: { first_review: 0.3, blocked: 0.3 }, coderhelmShare: 0.1, botShare: 0.1 },
  empty: { stages: { draft: 0, first_review: 0, in_review: 0, blocked: 0, coderhelm_working: 0, approved: 0 }, old: {}, coderhelmShare: 0, botShare: 0 },
};

const EXTRA: Partial<Record<Scenario, Record<string, RepoExtra>>> = {
  bad: {
    "acme/payments": { health: "slipping", security: { count: 2, worst: "critical" }, flags: ["2 critical past SLA"] },
    "acme/inventory-api": { health: "slipping", main_red_secs: 2 * D + 3 * H, flows: [31, 19], flags: ["main red 51h", "9 blocked by main"] },
    "acme/infra": { health: "slipping", bypasses: 1, flags: ["1 bypass, no review after"] },
    "acme/web": { health: "at_risk", reverts: 1, human: 0.71, flags: ["3 no-review merges"] },
    "acme/checkout": { health: "at_risk", flows: [12, 6], flags: ["7 past usual"] },
  },
  coderhelm_waiting: { "acme/inventory-api": { health: "at_risk", flows: [14, 4], flags: ["queue gap +10"] } },
  unstable: {
    "acme/web": { health: "at_risk", main_red_secs: Math.round(4.5 * H), reverts: 2, flags: ["main red 4h 30m", "new flaky check"] },
    "acme/search": { health: "at_risk", flags: ["CI first try 58%"] },
  },
  people_only: { "acme/checkout": { health: "at_risk", flows: [12, 6], flags: ["7 past usual"] } },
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
  const isEmpty = (kind as string) === "empty";
  const young = kind === "young" || kind === "backfilling" || isEmpty;
  const chZero = kind === "people_only";
  const repos = isEmpty
    ? REPOS.map((r) => ({ ...repoRows([], {}, 1)[0], repo: r, open: 0, stages: {}, past_p85: 0, arrivals: 0, merges: 0, spark: null, oldest_secs: null, health: "quiet", why: "No pull request activity.", link: { overview: `repo=${r}` } }))
    : repoRows(all, EXTRA[kind] ?? {}, 99);
  if (repo) all = all.filter((d) => d.repo === repo);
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
  const idle = all.filter((d) => d.idle);
  const scoped = repo ? repos.filter((r) => r.repo === repo) : repos;
  const bad = kind === "bad";
  const unstable = kind === "unstable";
  const missing: PrsOverview["missing"] = [
    { path: "review.concentration.where", reason: "not_recorded", text: "Not recorded yet: CoderHelm doesn't store which paths or CODEOWNERS entries a review covered." },
    { path: "coderhelm.exceptions.cost_per_merged", reason: "not_recorded", text: "Not recorded yet: run cost isn't joined to pull requests." },
  ];
  if (young) {
    for (const s of Object.keys(LABELS)) missing.push({ path: `strip.${s}.delta`, reason: "history", text: "Not enough history yet: the week-over-week change needs a snapshot from 7 days ago." });
    missing.push({ path: "review.flow", reason: "history", text: "Not enough history yet: the weekly flow needs 2 weeks of review logs." });
    missing.push({ path: "review.depth.rubber_stamp", reason: "history", text: "Not enough history yet: the repo's p10 approval time needs 30 approvals." });
    missing.push({ path: "review.rubber_stamp_by_size", reason: "history", text: "Not enough history yet: fewer than 10 qualifying PRs." });
    missing.push({ path: "failures.main_red", reason: "history", text: "Not enough history yet: main's checks are read from this week on." });
    missing.push({ path: "failures.flaky", reason: "history", text: "Not enough history yet: a flaky check needs 10 runs." });
  }
  const o: PrsOverview = {
    scope: { org: "acme", repo: repo ?? null, window: "7d", vs: "8w", repos: 14, repos_read: kind === "backfilling" ? 12 : 14, orgs: ["acme"] },
    synced_at: iso(40),
    generated_at: iso(40),
    history: {
      days: young ? 9 : 400,
      weeks: young ? 1 : 57,
      young,
      merged_90d: isEmpty ? 0 : young ? 47 : 412,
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
      nobody: kind === "quiet" || isEmpty ? 0 : 2,
    },
    conditions: {
      stale: young ? { count: idle.length, delta: null, author: Math.round(idle.length / 3), reviewer: idle.length - Math.round(idle.length / 3) } : { count: idle.length, delta: bad ? 6 : 1, author: Math.round(idle.length / 3), reviewer: idle.length - Math.round(idle.length / 3) },
      abandoned: all.filter((d) => d.idle && d.age_secs > 14 * D).length,
      zombie: kind === "quiet" || isEmpty ? 0 : 2,
      high_drift: young ? null : bad ? 6 : 3,
      blocked_by_main: young ? null : all.filter((d) => d.main_blocked).length,
    },
    needs_decision: { count: decisions.length, oldest_secs: decisions.length ? Math.max(...decisions.map((d) => d.age_secs)) : null, link: { list: "view=needs_decision" } },
    aging: { dots: all, total: all.length, shown: all.length },
    repos: scoped,
    rollup: {
      health: bad ? "slipping" : kind === "quiet" || isEmpty ? "quiet" : kind === "normal" ? "healthy" : "at_risk",
      repo: bad ? "acme/payments" : null,
      rule: RULE,
    },
    review: {
      flow: young ? null : Array.from({ length: 8 }, (_, i) => ({ week: iso((7 - i) * 7 * D).slice(0, 10), requests: 18 + i * (bad ? 2 : 1), done: 19 + (i % 3) - (bad && i > 5 ? 4 : 0) })),
      gap: young ? null : bad ? 12 : kind === "coderhelm_waiting" ? 9 : -1,
      concentration: { top_share: isEmpty ? null : 0.58, reviewers: 23, delta: young ? null : 0.09, where: null },
      depth: { merged_without_review: isEmpty ? null : bad ? 0.09 : 0.03, rubber_stamp: young || isEmpty ? null : 0.06, median_size: isEmpty ? null : 86, median_size_delta: young ? null : 12 },
      coverage: isEmpty ? null : bad ? { merged: 41, human: 35, ai_only: 1, non_owner: 0, bypass: 1, none: 4 } : kind === "quiet" ? { merged: 6, human: 6, ai_only: 0, non_owner: 0, bypass: 0, none: 0 } : { merged: 38, human: 36, ai_only: 1, non_owner: 0, bypass: 0, none: 1 },
      first_review_human: isEmpty ? null : { p50: 6 * H, p85: D },
      first_review_any: isEmpty ? null : { p50: 3 * 60, p85: 40 * 60 },
      rubber_stamp_by_size: young || isEmpty ? null : { small: null, medium: 0.04, large: bad ? 0.09 : 0.05 },
      queue: isEmpty ? null : { under_4h: 6, h4_24: 9, d1_3: 4, over_3d: bad ? 7 : 2 },
      single_reviewer_paths: null,
      funnel: chZero || isEmpty ? null : { raised: 52, acknowledged: 44, changed: 34, verified: 31, incorrect: 5 },
    },
    stale: {
      stale: idle.length,
      past_usual: all.filter((d) => d.band === "p85" || d.band === "p95").length,
      on_author: Math.round(idle.length / 3),
      on_reviewer: idle.length - Math.round(idle.length / 3),
      abandoned: { count: all.filter((d) => d.idle && d.age_secs > 14 * D).length, oldest_secs: 23 * D },
      zombie: kind === "quiet" || isEmpty ? 0 : 2,
      drift: young ? null : [
        { key: "acme/checkout#388", overlapping: 31 },
        { key: "acme/web#402", overlapping: 18 },
        { key: "acme/search#211", overlapping: 12 },
      ],
      draft_p85_secs: 12 * D,
      archive_candidates: kind === "quiet" ? 0 : 5,
    },
    failures: {
      ci_first_try: isEmpty ? null : { share: unstable ? 0.61 : 0.74, lo: 0.71, hi: 0.8, n: 212 },
      ci_fail_rate: isEmpty ? null : { share: unstable ? 0.27 : 0.18, n: 640 },
      flaky: young ? null : { count: unstable ? 5 : 1, new: unstable ? 3 : 0, top: unstable ? [{ check: "e2e/checkout.spec", repo: "acme/web", retries: 12 }, { check: "integration (search)", repo: "acme/search", retries: 5 }, { check: "lint", repo: "acme/web", retries: 3 }] : [{ check: "e2e/cart.spec", repo: "acme/web", retries: 2 }] },
      main_red: young ? null : bad ? { episodes: 1, secs: 2 * D + 3 * H, repo: "acme/inventory-api", mean_to_green_secs: 65 * 60 } : unstable ? { episodes: 2, secs: Math.round(4.5 * H), repo: "acme/web", mean_to_green_secs: 2 * H } : { episodes: 0, secs: 0, repo: null, mean_to_green_secs: 65 * 60 },
      reverts: isEmpty ? null : { count: unstable ? 2 : bad ? 1 : 0, coderhelm: unstable ? 1 : 0, coderhelm_merged: chZero ? 0 : 11, people: unstable ? 1 : bad ? 1 : 0, people_merged: 30 },
      proxy: isEmpty ? null : unstable ? 0.052 : 0.024,
      suspects: unstable ? [{ kind: "incident", target: "acme/infra#212", by: "CI image update", reason: "merged 2h before the first red run, same runner" }] : bad ? [{ kind: "hotfix", target: "acme/web#430", by: "acme/web#436", reason: "web#436 changed the same lines 3 days later, titled as a fix" }] : [],
      queue_p95_secs: 4 * 60,
    },
    security: {
      sla_days: { critical: 7, high: 30, medium: 90, low: 180 },
      open: isEmpty ? null : bad ? { critical: 2, high: 3, medium: 9, low: 4 } : { critical: 0, high: 1, medium: 6, low: 3 },
      past_sla: bad ? [{ key: "acme/payments#311", severity: "critical", age_secs: 11 * D }, { key: "acme/payments#318", severity: "critical", age_secs: 9 * D }] : [],
      bypasses: isEmpty ? null : { count: bad ? 1 : 0, reviewed_after: 0 },
      exempt_by_coderhelm: chZero ? 0 : 0,
      no_human_approval: isEmpty ? null : bad ? { total: 6, person: 4, coderhelm: 0, bot: 2 } : { total: 1, person: 0, coderhelm: 0, bot: 1 },
      sensitive_without_owner: bad ? 1 : 0,
      dependency: [
        { group: "Dependabot", merge_rate: 0.86, superseded: 0.06 },
        { group: "Renovate", merge_rate: null, superseded: null },
        { group: "CoderHelm", merge_rate: chZero ? null : 0.92, superseded: chZero ? null : 0.04 },
      ],
      alerts: isEmpty
        ? null
        : {
            open_without_pr: bad ? { critical: 1, high: 2, medium: 4, low: 0 } : { critical: 0, high: 0, medium: 2, low: 1 },
            past_sla_without_pr: bad ? 1 : 0,
            oldest_secs: bad ? 12 * D : 3 * D,
            dependabot: "on",
            code_scanning: "needs_permission",
            text: bad ? "7 open Dependabot alerts have no pull request; 1 is past its SLA." : "3 open Dependabot alerts have no pull request.",
          },
    },
    events: isEmpty
      ? []
      : bad
        ? [
            { at: iso(2 * D), repo: "acme/infra", kind: "bypass", text: "Bypass merge infra#212 (admin), no review after", link: { list: "pr=acme/infra#212" }, severity: 3 },
            { at: iso(3 * D), repo: "acme/inventory-api", kind: "main_red", text: "Main red on payments_test, still red after 51h", link: { list: "repo=acme/inventory-api&state=checks_failing" }, severity: 3 },
            { at: iso(3 * D + 2 * H), repo: "acme/payments", kind: "sla", text: "Critical security fix payments#311 passed its 7-day SLA", link: { list: "pr=acme/payments#311" }, severity: 3 },
            { at: iso(4 * D), repo: "acme/web", kind: "revert", text: "Revert merged: web#430, 1 day after merge (a person's PR)", link: { list: "pr=acme/web#430" }, severity: 2 },
            { at: iso(5 * D), repo: "acme/web", kind: "codeowners", text: "CODEOWNERS removed (web#428)", link: { list: "pr=acme/web#428" }, severity: 2 },
            { at: iso(6 * D), repo: "acme/shipping", kind: "agent_stopped", text: "CoderHelm gave up on shipping#80: needs a test key only a repo admin can add", link: { list: "pr=acme/shipping#80" }, severity: 2 },
          ]
        : unstable
          ? [
              { at: iso(2 * D), repo: "acme/web", kind: "main_red", text: "Main red 50m on e2e/checkout.spec; green after web#447", link: { list: "pr=acme/web#447" }, severity: 3 },
              { at: iso(2 * D + 4 * H), repo: "acme/web", kind: "revert", text: "Revert merged: web#439, 2 days after merge (CoderHelm's PR)", link: { list: "pr=acme/web#439" }, severity: 2 },
              { at: iso(4 * D), repo: "acme/web", kind: "main_red", text: "Main red 3h 38m on e2e/checkout.spec", link: { list: "repo=acme/web" }, severity: 3 },
              { at: iso(5 * D), repo: "acme/web", kind: "flaky", text: "New flaky check e2e/checkout.spec: 12 passes on retry", link: { list: "repo=acme/web&state=checks_failing" }, severity: 1 },
              { at: iso(6 * D), repo: "acme/infra", kind: "suspect", text: "Suspect: infra#212 changed the CI image 2h before the first red run", link: { list: "pr=acme/infra#212" }, severity: 1 },
            ]
          : kind === "normal"
            ? [{ at: iso(5 * D), repo: "acme/mobile", kind: "online", text: "mobile came online: first PR activity", link: { overview: "repo=acme/mobile" }, severity: 0 }]
            : [],
    coderhelm: {
      author: chZero
        ? { opened: 0, merged: 0, closed_unmerged: 0, open: 0, merge_rate: null, p50_merge_secs: null, waiting_on_people: null, rule: "Merged / (merged + closed unmerged) for PRs resolved in the window; open PRs excluded." }
        : { opened: 14, merged: 11, closed_unmerged: 1, open: 2, merge_rate: 0.92, p50_merge_secs: 7 * H, waiting_on_people: 0.71, rule: "Merged / (merged + closed unmerged) for PRs resolved in the window; open PRs excluded." },
      fixer: chZero ? { fixed: 0, merged: 0, closed_unmerged: 0, open: 0 } : { fixed: 6, merged: 5, closed_unmerged: 0, open: 1 },
      reviewer: chZero ? { reviewed: 0, findings: null, verified_rate: null, p50_first_look_secs: null } : { reviewed: 38, findings: { p0: 3, p1: 9, p2: 21 }, verified_rate: 0.64, p50_first_look_secs: 360 },
      runs: chZero ? { first_try: 0, after_fixes: 0, rerun_only: 0, gave_up: 0, blocked: 0, stopped: 0, reasons: [] } : unstable ? { first_try: 6, after_fixes: 3, rerun_only: 6, gave_up: 0, blocked: 0, stopped: 0, reasons: [{ reason: "flaky check", count: 6 }] } : bad ? { first_try: 2, after_fixes: 1, rerun_only: 0, gave_up: 1, blocked: 4, stopped: 0, reasons: [{ reason: "red main", count: 4 }, { reason: "needs a secret", count: 1 }] } : { first_try: 9, after_fixes: 2, rerun_only: 0, gave_up: 0, blocked: 0, stopped: 0, reasons: [] },
      exceptions: {
        needs_decision: chZero ? 0 : decisions.filter((d) => d.coderhelm).length,
        oldest_secs: decisions.length ? Math.max(...decisions.map((d) => d.age_secs)) : null,
        reworked: chZero ? { coderhelm: 0, people: 1, coderhelm_merged: 0, people_merged: 40 } : { coderhelm: unstable ? 1 : 0, people: 1, coderhelm_merged: 11, people_merged: 31 },
        merges: chZero ? null : { on_approval: 9, own_authority: 2, exempt: 0 },
        cost_per_merged: null,
      },
    },
    facts: [
      { id: "open", kind: "count", scope: "acme", value: open, prev: open - 3, delta: 3, unusual: false, weight: 0.12, link: { list: "" } },
      { id: "past_p85", kind: "count", scope: "acme", value: all.filter((d) => d.band === "p85" || d.band === "p95").length, prev: 7, delta: 4, unusual: true, weight: 0.31, link: { list: "past=p85" } },
      { id: "merges", kind: "count", scope: "acme", value: 38, prev: 31, delta: 7, unusual: false, weight: 0.22, link: merged("merged:>=2026-01-04") },
      { id: "reverts", kind: "count", scope: "acme", value: 0, prev: 1, delta: -1, unusual: false, weight: 0.05, link: merged("revert in:title") },
    ],
    summary: (() => {
      // The Stale tile is the same fact as the Stale panel's top line.
      const sm = summary(kind);
      const tile = sm.tiles.find((x) => x.fact === "stale");
      if (tile) {
        tile.value = idle.length;
        tile.delta = young ? null : bad ? 6 : 1;
      }
      return sm;
    })(),
    missing,
    sources: [{ name: "records", read: "ok", detail: "" }],
  };
  o.trends = isEmpty ? null : trendsOf(kind, repo, young, all);
  return o;
}

/** A normal draw (Box-Muller) from the seeded generator. */
function normal(r: () => number): number {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
}

const STAGE_KEYS: PrStage[] = ["draft", "first_review", "in_review", "blocked", "coderhelm_working", "approved"];

/**
 * The trends as history would give them: merges on weekdays at working
 * hours (a weekend merge now and then), cycle times long-tailed and longer
 * for ones that sat over a weekend, and the open count walking with
 * weekday arrivals and merges. A young org's stage split begins 9 days ago.
 */
function trendsOf(kind: Scenario, repo: string | undefined, young: boolean, open: OverviewDot[]): NonNullable<PrsOverview["trends"]> {
  const r = rng(kind.length * 131 + (repo?.length ?? 0) * 17 + 3);
  const scale = repo ? 0.18 : 1;
  const rate = (kind === "bad" ? 3.2 : kind === "quiet" ? 0.8 : 4.6) * scale;
  const today = new Date(NOW);
  today.setUTCHours(0, 0, 0, 0);
  const dayStart = (back: number) => today.getTime() - back * D * 1000;
  const merged: NonNullable<PrsOverview["trends"]>["merged"] = [];
  let n = 900;
  for (let back = 89; back >= 0; back--) {
    const t0 = dayStart(back);
    const wd = new Date(t0).getUTCDay();
    const weekend = wd === 0 || wd === 6;
    const want = weekend ? (r() < 0.15 * scale + 0.05 ? 1 : 0) : Math.max(0, Math.round(rate + normal(r) * Math.sqrt(rate)));
    for (let k = 0; k < want; k++) {
      const at = t0 + (9 + r() * 10) * H * 1000;
      if (at > NOW) continue;
      let cycle = Math.exp(Math.log(19 * H) + normal(r) * 1.15);
      // Waiting through a weekend adds it.
      if (wd <= 2 && r() < 0.35) cycle += 2 * D;
      cycle = Math.min(40 * D, Math.max(12 * 60, cycle));
      const rp = repo ?? REPOS[Math.floor(r() * 9)];
      const number = n++;
      merged.push({ key: `${rp}#${number}`, repo: rp, number, title: TITLES[Math.floor(r() * TITLES.length)], merged_at: new Date(at).toISOString(), cycle_secs: Math.round(cycle), coderhelm: r() < 0.18 });
    }
  }
  // Open per day: walk back from today's open, weekdays moving, weekends still.
  const nowByStage: Record<string, number> = {};
  for (const d of open) nowByStage[d.stage] = (nowByStage[d.stage] ?? 0) + 1;
  let total = open.length;
  const days: NonNullable<PrsOverview["trends"]>["flow"] = [];
  const split = young ? 9 : 84;
  for (let back = 0; back < 84; back++) {
    const t0 = dayStart(back);
    const wd = new Date(t0).getUTCDay();
    const stages: Partial<Record<PrStage, number>> = {};
    if (back < split) {
      let left = total;
      STAGE_KEYS.forEach((st, i) => {
        const share = (nowByStage[st] ?? 0) / Math.max(1, open.length);
        const v = i === STAGE_KEYS.length - 1 ? left : Math.max(0, Math.min(left, Math.round(total * share + normal(r) * 0.8)));
        stages[st] = v;
        left -= v;
      });
    }
    days.unshift({ day: new Date(t0).toISOString().slice(0, 10), stages: back < split ? stages : {}, total, unknown: back < split ? 0 : total });
    const weekend = wd === 0 || wd === 6;
    if (!weekend) total = Math.max(0, total + Math.round(normal(r) * 2.2 * Math.sqrt(scale) + (kind === "bad" ? -0.6 : 0.1)));
  }
  return {
    flow: days,
    split_from: young ? days[days.length - split].day : days[0].day,
    merged: merged.reverse(),
    cycle_days: 90,
    flow_days: 84,
  };
}

/** Every login the fixtures use for people: none may appear outside a pull request's row or an item's owner. */
export const PEOPLE = ["octocat", "mara", "theo", "jun"];
