import type { Handler } from "./index";
import { BRANCH, FILE, LONG_URL, ORG, PR_URL, REPO, REPO_2, SENTENCE, SHA, TITLE, TOKEN, iso } from "./long";
import { keepReadyOff } from "../keep-ready-data";

// The Pull requests page: rows and a detail full of long titles, logins,
// branch names, sentences and unbroken tokens.

const LOGIN = "dana-developer-with-a-long-login";

/** A rating whose reasons and blocks name long paths and people. */
function risk(i: number, level: "low" | "medium" | "high", beside: string) {
  return {
    repo: i % 2 ? REPO_2 : REPO, number: 12345 + i, title: `${TITLE} ${TOKEN}`, author: LOGIN, head_sha: SHA, base: BRANCH,
    risk: level, would_approve: level === "low", rated_at: iso(60 * (i + 1)), approved_by_coderhelm: false, beside,
    reasons: [{ about: "touches", level, text: `Touches \`${FILE}\`` }, { about: "owners", level: "low", text: `${SENTENCE} ${TOKEN}` }],
    blocked_by: level === "low" ? [] : [`\`${FILE}\` has code owners. They decide.`],
    policy: { from_file: true, base_sha: SHA, error: `${SENTENCE} ${TOKEN}` },
    people: { approved_by: [LOGIN], changes_by: beside === "people_disagreed" ? [`${TOKEN}-reviewer`] : [], merged: false, closed: false, reverted_by: null },
  };
}

function row(i: number) {
  const repo = i % 2 ? REPO_2 : REPO;
  const number = 12345 + i;
  return {
    key: `${repo}#${number}`, org: ORG, repo, number, title: `${TITLE} ${TOKEN}`, url: `${PR_URL}${i}`,
    author: i === 1 ? { login: "coderhelm[bot]", coderhelm: true } : { login: LOGIN }, for: i === 1 ? LOGIN : null,
    draft: false, base: "main", head: BRANCH, created_at: iso(3000), updated_at: iso(10),
    state: ["needs_review", "coderhelm_working", "checks_failing", "unknown", "merged"][i % 5],
    turn: ["you", "coderhelm", "person", "machines", "done"][i % 5],
    next: { code: "needs_review", text: `${SENTENCE} ${TOKEN}`, from: [`person:${LOGIN}`], since: iso(90), rule: "repo_rule" },
    modifiers: ["stale", "agent_authored", "large", "stacked"],
    people: [{ login: LOGIN, roles: ["reviewer", "commenter", "requested"] }, { login: `${TOKEN}-reviewer`, roles: ["reviewer"] }],
    checks: { total: 120, passed: 100, failed: 18, running: 2, required_failed: [TOKEN], known: true },
    reviews: { approvals: 1, required: 2, changes_requested_by: [LOGIN], requested: [LOGIN], coderhelm_verdict: "REQUEST_CHANGES" },
    conflict: false, open_threads: 3, labels: [TOKEN], size: { additions: 12000, deletions: 3400 },
    last_action: { actor: LOGIN, text: `pushed ${TOKEN}`, at: iso(30) },
    coderhelm: { run_id: "run_wide", session_id: "session_wide", round: 3, working: true, what: "Fixing CI" },
    links: [{ kind: "depends", repo: REPO_2, number: 67890, url: `${PR_URL}9`, state: "needs_review" }],
    waiting_since: iso(90),
  };
}

export const prsData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/prs") {
    const prs = Array.from({ length: 6 }, (_, i) => row(i));
    return {
      prs, total: 6, next: "o:6",
      counts: { turn: { you: 2, coderhelm: 1, person: 1, machines: 1, done: 1 }, state: {}, repo: { [REPO]: 3, [REPO_2]: 3 }, org: { [ORG]: 6, [`${ORG}-with-a-second-long-organization-name`]: 1 }, views: { my_turn: 2, coderhelm_working: 1, needs_decision: 0, ready: 0, stale: 6 } },
      viewer: LOGIN, synced_at: iso(1),
      sources: [{ name: "reconcile", read: "held", detail: `${SENTENCE} ${TOKEN}` }],
      backfill: [
        { owner: ORG, months_read: 9, months_total: 14, done: false, paused_until: iso(-30), paused_why: `${SENTENCE} ${TOKEN}`, repos: { [REPO]: 1212, [REPO_2]: 97 }, updated_at: iso(2) },
        { owner: `${ORG}-with-a-second-long-organization-name`, months_read: 2, months_total: 14, done: false, repos: { [`${ORG}-with-a-second-long-organization-name/${TOKEN}`]: 5 }, updated_at: iso(2) },
      ],
    };
  }
  if (path === "/api/prs/risk/list") {
    return {
      days: 90,
      counts: { rated: 3, would_approve: 1, same: 0, people_disagreed: 1, open: 1, low: 1, medium: 1, high: 1 },
      pull_requests: [risk(0, "low", "people_disagreed"), risk(1, "medium", "open"), risk(2, "high", "left_to_people")],
      modes: { [REPO.toLowerCase()]: "approve", [REPO_2.toLowerCase()]: "off" }, default_mode: "watch",
      policy_path: ".coderhelm/approvals.yml", may_change: true,
    };
  }
  if (keepReadyOff(path)) return keepReadyOff(path);
  // A merged change made worse in production, read by the run page and the pull request panel.
  if (path === "/api/after-deploy") {
    return {
      watch: {
        repo: REPO, pr: 12345, stage: "watching", expected: `${SENTENCE} ${TOKEN}`, hours: 24,
        deployed: { at: iso(120), environment: TOKEN, url: LONG_URL },
        answer_due_at: iso(-600), verdict: "got_worse",
        fixed: { is: "could_not_tell", why: `${SENTENCE} ${TOKEN}` },
        worse: { is: "yes", why: `${SENTENCE} ${TOKEN}` },
        evidence: [`/ecs/${TOKEN}: ${SENTENCE}`],
        missing: [`${SENTENCE} ${TOKEN}`],
        also_changed: [{ what: `${TITLE} ${TOKEN} (#12344)`, url: LONG_URL }],
        asked: [{ op: "fix", by: LOGIN, what: `${SENTENCE} ${TOKEN}`, url: LONG_URL }],
        can_ask: true,
      },
    };
  }
  if (path === "/api/prs/detail") {
    return {
      pr: row(1),
      checklist: [
        { key: "checks", mark: "blocked", text: `Required checks failing: ${TOKEN}`, source: "required_check" },
        { key: "approvals", mark: "waiting", text: `${SENTENCE} @${LOGIN}`, source: "codeowners" },
      ],
      ledger: { open_secs: 400_000, spans: [], totals: [{ who: `person:${LOGIN}`, secs: 200_000 }, { who: "coderhelm", secs: 100_000 }, { who: "nobody", secs: 100_000 }] },
      timeline: [
        { at: iso(5), actor: "coderhelm[bot]", coderhelm: true, kind: "pushed", text: `pushed ${TOKEN}`, run_id: "run_wide" },
        { at: iso(50), actor: `${TOKEN}-reviewer`, kind: "review", text: SENTENCE },
      ],
      runs: [{ run_id: "run_wide", title: `${TITLE} ${TOKEN}`, status: "running", started_at: iso(8), url: "/runs/detail?id=run_wide" }],
      synced_at: iso(1),
    };
  }
  return undefined;
};
