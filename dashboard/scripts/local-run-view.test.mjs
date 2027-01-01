// Unit tests for the run page's local run states: one per state, each
// checking the headline, the badge, at most two actions with one filled, and
// where the run is. `node --test scripts/local-run-view.test.mjs` (Node 22.18
// or newer reads the TypeScript module as it is).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_RUN_STATES, checkPlaceOf, detailFrom, localRunView, planOf, setNow, setPronouns, stripOf } from "../src/lib/local-run-view.ts";

const NOW = Date.parse("2026-12-14T15:31:00Z");
setNow(() => NOW);
setPronouns({ Dana: "her" });
const clock = (iso) => iso.slice(11, 16);
const at = (hm) => `2026-12-14T${hm}:00Z`;

function base(state, extra = {}) {
  return {
    run_id: "run-1", state, ticket: "ACME-412", title: "Let shoppers save a cart for later", repo: "acme/web",
    assignee: { name: "Dana Ortiz", first: "Dana" }, viewer_is_assignee: true,
    machine: { id: "dev-1", name: "Dana's MacBook", status: "online" },
    fallback_minutes: 10, started_at: at("15:15"), minutes: 16, tokens_local: 41000, tokens_team: 0,
    tasks: ["Add the saved_carts table", "Add the Save for later button", "Show saved carts on the account page", "Test saving and restoring a cart", "Update the cart docs"],
    tasks_done: 1, current_task: 2, updated_at: at("15:30"), events: [], files: [], commits: 2,
    ...extra,
  };
}

const EXPECT = {
  awaiting_start: ["Start ACME-412 on your Mac?", "Needs you", { cloud_at: at("15:40") }],
  planning: ["CoderHelm is writing the plan", "Planning"],
  offered: ["Waiting for your Mac to pick it up", "Starting"],
  waiting_machine: ["Waiting for your Mac: asleep or off", "Waiting", { cloud_at: at("15:39"), waited_minutes: 2, offline_since: at("15:10") }],
  queued: ["Next on your Mac, after ACME-405", "Queued", { ahead: { ticket: "ACME-405", minutes_left: 6 } }],
  running: ["Running on your Mac", "Running"],
  stalled: ["Your Mac stopped reporting", "No updates", { cloud_at: at("15:41"), heard_at: at("15:25"), updated_at: at("15:25") }],
  needs_answer: ["Claude has a question for you", "Needs you", { question: { text: "Which prices?", asked_at: at("15:28"), task: 3, options: [] } }],
  asleep: ["Your Mac went to sleep", "Waiting", { cloud_at: at("15:42"), heard_at: at("15:24") }],
  moved_to_cloud: ["Moved to CoderHelm's cloud at 15:28", "Running", { moved_at: at("15:28"), tasks_done: 2 }],
  woke_after_move: ["Your Mac stopped; the cloud finished this", "PR open", { pr: { number: 1287, url: "https://github.com/acme/web/pull/1287" }, woke_at: at("15:30") }],
  cloud_to_local: ["Running in CoderHelm's cloud", "Running"],
  blocked_command: ["Claude needed a command that isn't allowed here", "Stopped", { blocked: [{ at: at("15:29"), kind: "Network access (curl)", command: "curl" }] }],
  missing_toolchain: ["Your Mac is missing pnpm 9", "Not started", { toolchain: { tool: "pnpm 9", need: "pnpm 9.12", fix: "corepack enable" } }],
  runner_too_old: ["Running in the cloud: your runner is out of date", "Running", { runner: { version: "0.3.1", min_version: "0.4.0", fix: "coderhelm update" } }],
  claude_signed_out: ["Claude Code is signed out on your Mac", "Waiting"],
  repo_not_allowed: ["Running in the cloud: acme/web stays off laptops", "Running"],
  device_removed: ["Your Mac was removed from the team", "Stopped", { removed: { by: "Priya Nair", at: at("15:20") } }],
  team_paused: ["Local runs are paused for the team", "Running", { team_paused: { by: "Priya Nair", at: at("15:05") } }],
  plan_limit: ["Your Claude plan hit its limit", "Paused", { limit: { resets_at: at("18:00"), since: at("15:10"), est_tokens: 30000 } }],
  recheck_failed: ["Tests failed on CoderHelm", "Checks failed", { checks: [{ name: "End to end", local: "passed", cloud: "failed" }] }],
  review_fixes: ["Fixing 2 review findings on your Mac", "Fixing", { fix_round: { n: 1, kind: "review", items: [{ title: "Add an index", done: true }, { title: "Keep the gift note", done: false }] } }],
  ci_fix: ["Fixing a failed CI check in the cloud", "Fixing", { fix_round: { n: 1, kind: "ci", items: [{ title: "lint: 2 unused imports", done: false }] }, fix_place: "cloud" }],
  conflict: ["#1287 conflicts with main", "Conflict", { pr: { number: 1287, url: "u" }, conflict: { by_ticket: "ACME-398", file: "CartPage.tsx", since: at("15:11") } }],
  finished: ["PR #1287 opened", "PR open", { pr: { number: 1287, url: "u" } }],
  closed_unmerged: ["#1287 was closed without merging", "Closed", { pr: { number: 1287, url: "u" }, closed: { by: "Sam Lee", at: at("15:10"), reason: "Not now" } }],
  reverted: ["#1287 was merged, then reverted", "Reverted", { pr: { number: 1287, url: "u" }, reverted: { by: "Sam Lee", pr: 1302, reason: "restored carts lost their gift notes" } }],
  reassigned: ["Reassigned to Sam Lee while running", "Running", { reassigned: { to: "Sam Lee", at: at("15:20"), by: "Priya Nair" } }],
  not_set_up: ["Running in CoderHelm's cloud", "Running", { machine: null }],
  assigned_elsewhere: ["Running in CoderHelm's cloud", "Running", { assigned_by: "Sam Lee" }],
  uploading: ["Sending the work to CoderHelm", "Sending"],
  checking: ["Checking the work on CoderHelm", "Checking"],
  held_files: ["This change also edits a file the plan didn't name", "Needs you", { held: [{ path: "web/src/theme.css", message: "Not in the plan." }] }],
  taken_over: ["You took this over", "With you"],
  interrupted: ["You interrupted this", "Interrupted"],
  planning_here: ["Planning on your Mac", "Planning", { tasks: ["Read the ticket and the code", "Write the plan", "Hand the plan to CoderHelm"], tasks_done: 1, current_task: 2, plan_round: true }],
  plan_waiting: ["Waiting for your Mac to plan", "Waiting", { plan_round: true }],
  followup_asleep: ["Review findings are waiting for your Mac", "Waiting", { pr: { number: 1287, url: "u" }, follow: { goes_to: "origin_machine", origin_executor: "local", machine: "Dana's MacBook", machine_state: "asleep", if_off: "wait_then_cloud", if_off_minutes: 10, max_hold_hours: 16, busy_wait_minutes: 30, pr_rounds_today: 2, max_pr_rounds: 3, person_rounds_today: 4, max_person_rounds: 10, can_act: true, pending: { round: 2, kind: "review_fix", state: "waiting_for_machine", what: "2 review findings", asked_at: at("15:25"), cloud_at: at("15:35") } } }],
  followup_busy: ["Next on your Mac, after ACME-415", "Queued", { pr: { number: 1287, url: "u" }, follow: { goes_to: "origin_machine", origin_executor: "local", machine: "Dana's MacBook", machine_state: "busy", if_off: "wait_then_cloud", if_off_minutes: 10, max_hold_hours: 16, busy_wait_minutes: 30, pr_rounds_today: 2, max_pr_rounds: 3, person_rounds_today: 4, max_person_rounds: 10, can_act: true, pending: { round: 2, kind: "human_review", state: "queued_behind", what: "@coderhelm ask from Sam Lee", asked_at: at("15:28"), cloud_at: at("15:58"), after_ticket: "ACME-415", ahead: 1 } } }],
  refused: ["CoderHelm didn't accept this change", "Not accepted", { refused: [{ path: ".github/workflows/ci.yml", message: "It edits .github/workflows/ci.yml, which runs can't change." }] }],
  ci_reproducing: ["Reproducing the failed check on your Mac", "Fixing", { pr: { number: 1287, url: "u" }, fix_round: { n: 2, kind: "ci", items: [] }, repro: { check: "test (node 22)", job: "test", reproducible: "partly" } }],
  ci_checking: ["Fixed on your Mac. CoderHelm's CI is checking it", "Checking", { pr: { number: 1287, url: "u" }, evidence: [{ round: 2, items: [{ item: { kind: "ci_repro", id: "ev_1", produced_by: "runner", verdict: "reproduced_then_passed" }, trust: "recorded_by_runner", received_at: at("15:29"), content_sha256: "x" }] }] }],
  ci_from_log: ["This check can't run on a laptop, so Claude works from the log", "Fixing", { pr: { number: 1287, url: "u" }, repro: { check: "preview-deploy", job: "preview-deploy", reproducible: "no", needs: { secrets: ["VERCEL_TOKEN"], oidc: true, github_token: false } } }],
  ci_differs: ["Passed on your Mac, failed in CI", "Checks failed", { pr: { number: 1287, url: "u" }, differs: { round: 2, check: "test (node 22)", test: "restores the gift note", local: { os: "macos-15", arch: "arm64", tz: "America/New_York", locale: "", tools: {}, services: [] }, ci: { os: "ubuntu-24.04", arch: "x64", tz: "UTC", locale: "", tools: {}, services: [] }, local_passed: 3, local_runs: 3, ci_failed: 1, ci_runs: 1, likeliest: "the time zone", likeliest_row: "tz" } }],
};

test("every state has an expectation", () => {
  assert.deepEqual([...LOCAL_RUN_STATES].sort(), Object.keys(EXPECT).sort());
});

for (const state of LOCAL_RUN_STATES) {
  test(`state ${state}`, () => {
    const [headline, pill, extra] = EXPECT[state];
    const v = localRunView(base(state, extra), clock);
    assert.equal(v.outcome.headline, headline);
    assert.equal(v.pill.label, pill);
    assert.ok(v.outcome.why.length > 10, "one sentence of why");
    assert.ok(v.outcome.actions.length <= 2, "at most two actions");
    assert.ok(v.outcome.actions.filter((a) => a.primary).length <= 1, "one filled action at most");
    assert.equal(v.stages.length, 4);
    assert.deepEqual(v.stages.map((s) => s.name), ["Plan", "Code", "Check", "Pull request"]);
    assert.ok(v.whyHere.length > 0);
    const words = JSON.stringify(v);
    assert.doesNotMatch(words, /[→⇒➜]/, "no arrow glyphs");
    assert.doesNotMatch(words, /\bphase\b/i);
    assert.doesNotMatch(words, /\$\d/, "model cost is tokens, never dollars");
  });
}

// Who reads it: the machine's own person, or a teammate.
for (const state of LOCAL_RUN_STATES) {
  test(`state ${state}, by who reads it`, () => {
    const extra = EXPECT[state][2];
    const said = (v) => JSON.stringify([v.outcome.headline, v.outcome.why, v.outcome.who, v.outcome.actions, v.outcome.extras, v.stages, v.whyHere, v.progress]);
    // The person whose machine it is: never by their own name, never "my machine".
    const mine = said(localRunView(base(state, extra), clock));
    assert.doesNotMatch(mine, /Dana/);
    assert.doesNotMatch(mine, /my machine/i);
    // A teammate: nothing of it is "your Mac", "your machine" or "your Claude plan", and no button acts on Dana's machine as theirs.
    const other = localRunView(base(state, { ...extra, viewer_is_assignee: false }), clock);
    assert.doesNotMatch(said(other), /\b(?:your|my) (?:Mac|machine|Claude plan|runner)\b/i);
    const ids = other.outcome.actions.map((a) => a.id);
    for (const id of ["take_over", "pause", "local", "start", "accept", "fix_local", "wait", "settings", "retry", "two_at_once", "pick_machine", "give_back"]) assert.ok(!ids.includes(id), id);
  });
}

test("no state counts tasks it doesn't have", () => {
  for (const state of LOCAL_RUN_STATES) {
    const words = JSON.stringify(localRunView(base(state, { ...EXPECT[state][2], tasks: [], tasks_done: 0, current_task: null, commits: 0 }), clock));
    assert.doesNotMatch(words, /\b0 tasks|of 0\b|\btask 1\b/i, state);
  }
});

test("a person with two machines still reads your Mac", () => {
  const v = localRunView(base("running", { machine: { id: "d1", name: "Dana's MacBook", status: "online", several: true } }), clock);
  assert.equal(v.outcome.headline, "Running on your Mac");
  assert.equal(v.stages[1].places[0].label, "Your Mac");
});

test("the machine that isn't a Mac is your machine", () => {
  const v = localRunView(base("running", { machine: { id: "d1", name: "dana-thinkpad", status: "online", kind: "machine" } }), clock);
  assert.equal(v.outcome.headline, "Running on your machine");
});

test("the check's place comes from the record", () => {
  assert.equal(localRunView(base("running"), clock).stages[2].places[0].place, "cloud");
  assert.equal(localRunView(base("running", { check_place: "local" }), clock).stages[2].places[0].place, "local");
});

test("work someone else assigned says who, and that it waits for the assignee", () => {
  // The assignee reads "you" and gets their Accept as the main button.
  const v = localRunView(base("assigned_elsewhere", { assigned_by: "Sam Lee" }), clock);
  assert.equal(v.outcome.why, "Assigned by Sam Lee, so it runs in CoderHelm's cloud until you accept.");
  assert.equal(v.whyHere, v.outcome.why);
  assert.deepEqual(v.outcome.actions[0], { id: "accept", label: "Accept and run on my Mac", primary: true, icon: "laptop" });
  assert.equal(v.side.held_in_cloud, true);
  assert.equal(v.side.reach, false);
  // Anyone else reads the assignee's name, and has nothing to accept.
  const o = localRunView(base("assigned_elsewhere", { assigned_by: "Sam Lee", viewer_is_assignee: false }), clock);
  assert.equal(o.outcome.why, "Assigned by Sam Lee, so it runs in CoderHelm's cloud until Dana accepts.");
  assert.ok(!o.outcome.actions.some((a) => a.id === "accept" || a.id === "local"));
});

test("the stalled run counts the minutes since the last update", () => {
  const v = localRunView(base("stalled", { updated_at: at("15:25"), cloud_at: at("15:41"), heard_at: at("15:25") }), clock);
  assert.equal(v.progress?.foot.text, "No update for 6 min");
  assert.match(v.outcome.why, /Last heard at 15:25/);
});

test("the progress card leaves tokens to their own line, and the plan is named by whose it is", () => {
  const v = localRunView(base("moved_to_cloud", { tokens_local: 44000, tokens_team: 12000, moved_at: at("15:28"), tasks_done: 2 }), clock);
  // The time is the strip's, said once.
  assert.equal(v.progress.right, "");
  assert.equal(planOf(base("running")), "your Claude plan");
  const o = localRunView(base("moved_to_cloud", { tokens_local: 44000, tokens_team: 0, moved_at: at("15:28"), tasks_done: 2, viewer_is_assignee: false }), clock);
  assert.equal(planOf(base("running", { viewer_is_assignee: false })), "Dana's Claude plan");
  assert.match(o.stages[1].places[0].label, /Dana's MacBook/);
});

// From the gateway's answer.
const FACTS = { title: "Let shoppers save a cart for later", ticket: "ACME-412", repo: "acme/web", status: "running", created_at: at("15:15"), tasks: base("running").tasks };
const ME = { team: { policy_on: true, paused: false, fallback_minutes: 10 }, machines: [{ device_id: "d1", machine_name: "Dana's MacBook", state: "ready", readiness: [], repos: [], runner_version: "0.4.2", claude_version: "2.4.0", last_seen: at("15:30") }] };
const local = (o) => ({ run_id: "run-1", executor: "local", route_reason: "assignee_runner", person_name: "Dana Ortiz", machine_name: "Dana's MacBook", round: 0, epoch: 1, progress: [], gate: [], rounds: [], can_choose_local: true, ...o });

test("work that was handed over is finished once its pull request is there", () => {
  const state = (over) => detailFrom(local({ state: "pushed" }), { ...FACTS, ...over }, ME, NOW).state;
  assert.equal(state({ status: "running" }), "checking");
  assert.equal(state({ status: "running", pr: { number: 1287, url: "u" } }), "finished");
  assert.equal(state({ status: "awaiting_ci", pr: { number: 1287, url: "u" } }), "finished");
});

test("a running round counts the tasks and the tokens from its summaries", () => {
  const d = detailFrom(local({ state: "running", progress: [
    { seq: 1, at: at("15:15"), kind: "started", claude_version: "2.4.0", model: "m", only_coderhelm_mcp: true },
    { seq: 2, at: at("15:24"), kind: "plan_task", task_id: "1", status: "done" },
    { seq: 3, at: at("15:25"), kind: "plan_task", task_id: "2", status: "started" },
    { seq: 4, at: at("15:28"), kind: "editing", paths: ["a.ts"], count: 3 },
    { seq: 5, at: at("15:29"), kind: "tests", passed: 212, failed: 2, skipped: 0, ok: false },
    { seq: 6, at: at("15:30"), kind: "usage", input_tokens: 30000, output_tokens: 11000, turns: 9, minutes: 16 },
  ] }), FACTS, ME, NOW);
  assert.equal(d.state, "running");
  assert.equal(d.tasks_done, 1);
  assert.equal(d.current_task, 2);
  assert.equal(d.activity, "Editing 3 files · Running tests: 212 passed, 2 failed");
  assert.equal(d.tokens_local, 41000);
  const v = localRunView(d, clock);
  assert.equal(v.outcome.headline, "Running on your Mac");
  assert.equal(v.progress?.heading, "Task 2 of 5");
});

test("contract states map to the page's states", () => {
  const map = {
    awaiting_start: "awaiting_start", queued: "queued", offered: "offered", waiting_for_machine: "waiting_machine", uploading: "uploading", checking: "checking",
    check_failed: "recheck_failed", needs_answer: "needs_answer", limit: "plan_limit", stopped_reporting: "stalled",
    held_files: "held_files", refused: "refused", moved_to_cloud: "moved_to_cloud", pushed: "checking",
  };
  for (const [from, to] of Object.entries(map)) {
    const d = detailFrom(local({ state: from, executor: from === "moved_to_cloud" ? "cloud" : "local", progress: [{ seq: 1, at: at("15:20"), kind: "plan_task", task_id: "1", status: "done" }] }), FACTS, ME, NOW);
    assert.equal(d.state, to, from);
  }
});

test("an interrupted run whose work was sent offers the cloud first, and says that a start begins again", () => {
  const seen = (extra) => localRunView(detailFrom(local({ state: "awaiting_start", ...extra }), FACTS, ME, NOW), clock).outcome;
  const kept = seen({ work_sent: true, end_code: "R-INTERRUPTED" });
  assert.equal(kept.headline, "ACME-412 was interrupted on your Mac");
  assert.doesNotMatch(kept.why, /No answer by/);
  assert.deepEqual(kept.actions.map((a) => [a.id, !!a.primary]), [["cloud", true], ["begin_again", false]]);
  assert.match(kept.why, /goes on from that work/);
  assert.match(kept.why, /begins again without that work\. CoderHelm keeps that work until your Mac sends something newer/);
  assert.match(kept.actions[1].label, /^Begin again on my /);
  assert.equal(kept.extras[0].command, "coderhelm update");
  // It stopped at the plan's limit: nobody interrupted it, and the cloud has a time.
  const limit = seen({ work_sent: true, end_code: "R-PLAN-LIMIT", fallback_at: at("15:40") });
  assert.equal(limit.headline, "Start ACME-412 on your Mac?");
  assert.match(limit.why, /goes on from that work/);
  assert.match(limit.why, /No answer by 15:40/);
  assert.deepEqual(limit.actions.map((a) => a.id), ["cloud", "begin_again"]);
  // The team's token limit is reached: the machine comes first, and the cloud says from when.
  const used = seen({ work_sent: true, end_code: "R-SENT-CLASHES", stays_because: "the team's monthly limit for new tokens is reached", stays_until: new Date(NOW + 864e5).toISOString() });
  assert.deepEqual(used.actions.map((a) => [a.id, !!a.primary]), [["begin_again", true]]);
  assert.match(used.why, /limit for new tokens is reached until .+, so the cloud can't take it before then\./);
  // A teammate reads whom it waits for.
  assert.equal(seen({ work_sent: true, can_choose_local: false }).who, "Waiting for Dana");
  // Nothing was sent: Start stays first.
  assert.equal(seen({}).actions[0].id, "start");
});

test("a repo kept off laptops, and a person with no machine", () => {
  assert.equal(detailFrom(local({ executor: "cloud", route_reason: "policy_denied", state: "moved_to_cloud" }), FACTS, ME, NOW).state, "repo_not_allowed");
  assert.equal(detailFrom(local({ executor: "cloud", route_reason: "no_runner", machine_name: "" }), FACTS, { ...ME, machines: [] }, NOW).state, "not_set_up");
});

test("a run local runs never touched has no local view", () => {
  assert.equal(detailFrom(local({ executor: "cloud", route_reason: "coderhelm_assignee" }), FACTS, ME, NOW), null);
  assert.equal(detailFrom(local({ executor: "cloud", route_reason: "local_runs_off" }), FACTS, ME, NOW), null);
});

test("a signed out machine gets its own state while the run waits", () => {
  const me = { ...ME, machines: [{ ...ME.machines[0], state: "not_ready", readiness: ["claude_signed_out"] }] };
  assert.equal(detailFrom(local({ state: "waiting_for_machine", fallback_at: at("15:40") }), FACTS, me, NOW).state, "claude_signed_out");
});

test("a CI fix round with a repro brief reproduces first; one that can't works from the log", () => {
  const round = { round: 2, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:20") };
  const repro = { check: "test (node 22)", job: "test", reproducible: "partly", failing_tests: ["a.test.ts > b"] };
  let d = detailFrom(local({ state: "running", round: 2, rounds: [round], repro }), { ...FACTS, pr: { number: 1287, url: "u" } }, ME, NOW);
  assert.equal(d.state, "ci_reproducing");
  d = detailFrom(local({ state: "running", round: 2, rounds: [round], repro: { ...repro, reproducible: "no", needs: { secrets: ["VERCEL_TOKEN"], oidc: false, github_token: false } } }), FACTS, ME, NOW);
  assert.equal(d.state, "ci_from_log");
  assert.match(localRunView(d, clock).outcome.why, /never reaches a laptop/);
  // Without a brief, the round reads as before.
  d = detailFrom(local({ state: "running", round: 2, rounds: [round] }), FACTS, ME, NOW);
  assert.equal(d.state, "ci_fix");
});

test("a pushed CI fix with evidence waits on CI; a contradicted one shows both sides", () => {
  const round = { round: 2, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "done", started_at: at("15:20") };
  const evidence = [{ round: 2, items: [{ item: { kind: "ci_repro", id: "ev_1", produced_by: "runner", verdict: "reproduced_then_passed" }, trust: "recorded_by_runner", received_at: at("15:29"), content_sha256: "x" }] }];
  let d = detailFrom(local({ state: "pushed", round: 2, rounds: [round], evidence }), FACTS, ME, NOW);
  assert.equal(d.state, "ci_checking");
  const v = localRunView(d, clock);
  assert.equal(v.stages[2].state, "now");
  assert.doesNotMatch(JSON.stringify(v), /\bpassed\b.*\bverified\b/i);
  const differs = EXPECT.ci_differs[2].differs;
  d = detailFrom(local({ state: "pushed", round: 2, rounds: [round], evidence, differs }), FACTS, ME, NOW);
  assert.equal(d.state, "ci_differs");
  assert.deepEqual(localRunView(d, clock).outcome.extras, [{ kind: "differs" }]);
});

test("a follow-up waiting for an asleep machine: a countdown, the person's two choices, the cloud time", () => {
  const d = detailFrom(local({ state: "pushed", follow: EXPECT.followup_asleep[2].follow }), { ...FACTS, status: "awaiting_ci", pr: { number: 1287, url: "u" } }, ME, NOW);
  assert.equal(d.state, "followup_asleep");
  assert.ok(d.events.some((e) => e.text === "Offered to your Mac. It is asleep"));
  const v = localRunView(d, clock);
  assert.equal(v.outcome.who, "Cloud in 4 min");
  assert.match(v.outcome.why, /2 review findings came in at 15:25\. Your Mac is asleep\. If it doesn't wake by 15:35, the cloud fixes them\./);
  assert.deepEqual(v.outcome.actions.map((a) => a.label), ["Run in cloud now", "Wait for my Mac"]);
  assert.match(v.whyHere, /This run started on your Mac\. Your choice when it's off: wait 10 minutes, then the cloud\./);
  assert.equal(v.side.where, false);
});

test("a follow-up behind another ticket, and nothing to press for someone else's run", () => {
  const f = { ...EXPECT.followup_busy[2].follow, can_act: false };
  const d = detailFrom(local({ state: "pushed", follow: f }), { ...FACTS, status: "awaiting_ci", pr: { number: 1287, url: "u" } }, ME, NOW);
  assert.equal(d.state, "followup_busy");
  const v = localRunView(d, clock);
  assert.equal(v.outcome.who, "1 ahead");
  assert.match(v.outcome.why, /Your Mac is busy with ACME-415\./);
  assert.equal(v.outcome.actions.length, 0);
});

test("a round that ended for a reason says the reason, not that the machine went quiet", () => {
  const plain = localRunView(base("moved_to_cloud", { moved_at: at("15:28"), tasks_done: 2 }));
  assert.match(plain.outcome.why, /stopped reporting/);
  for (const [code, words] of [
    ["R-CLAUDE-SIGNED-OUT", /Claude is signed out on your Mac.*coderhelm claude-login/],
    ["R-PRODUCTION-ENV", /looks like production/],
    ["R-SECRET-IN-CHANGE", /nothing was uploaded.*coderhelm logs names the file/],
    ["R-CLAUDE-CHANGED", /changed version/],
  ]) {
    const v = localRunView(base("moved_to_cloud", { moved_at: at("15:28"), tasks_done: 2, end_code: code }));
    assert.match(v.outcome.why, words, code);
    assert.doesNotMatch(v.outcome.why, /stopped reporting/, code);
  }
  // A code with nothing to add keeps the plain words.
  const other = localRunView(base("moved_to_cloud", { moved_at: at("15:28"), tasks_done: 2, end_code: "R-EPOCH-MOVED" }));
  assert.match(other.outcome.why, /stopped reporting/);
});

test("the end code reaches the run page's detail", () => {
  const FACTS2 = { ticket: "ACME-412", title: "t", repo: "acme/web", status: "running", created_at: at("15:15"), tasks: ["a", "b"] };
  const d = detailFrom({ run_id: "run-1", executor: "cloud", route_reason: "runner_not_ready", state: "moved_to_cloud", round: 1, epoch: 2, progress: [{ seq: 1, at: at("15:16"), kind: "started", claude_version: "2.1.400", only_coderhelm_mcp: true }], gate: [], rounds: [], end_code: "R-CLAUDE-SIGNED-OUT", can_choose_local: false }, FACTS2, null, NOW);
  assert.equal(d.end_code, "R-CLAUDE-SIGNED-OUT");
});

test("a round that ended for a reason doesn't say the machine slept", () => {
  const v = localRunView(base("moved_to_cloud", { moved_at: at("15:28"), tasks_done: 2, end_code: "R-CLAUDE-SIGNED-OUT" }));
  assert.doesNotMatch(v.whyHere ?? "", /asleep/);
  assert.match(v.whyHere ?? "", /Claude was signed out there/);
  assert.notEqual(v.side?.machine, "asleep");
});

test("a plan on the machine ticks its own steps, live, and never the code's tasks", () => {
  const rounds = [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:16") }];
  const progress = [
    { seq: 1, at: at("15:16"), kind: "started", claude_version: "2.4.0", model: "claude-opus-5-5", only_coderhelm_mcp: true },
    { seq: 2, at: at("15:20"), kind: "plan_task", task_id: "1", status: "done" },
    { seq: 3, at: at("15:21"), kind: "plan_task", task_id: "2", status: "started" },
    { seq: 4, at: at("15:22"), kind: "usage", input_tokens: 9000, output_tokens: 3000, turns: 4, minutes: 6 },
  ];
  const d = detailFrom(local({ state: "running", round: 0, rounds, progress }), { ...FACTS, tasks: [] }, ME, NOW);
  assert.equal(d.state, "planning_here");
  assert.deepEqual(d.tasks, ["Read the ticket and the code", "Write the plan", "Hand the plan to CoderHelm"]);
  assert.equal(d.tasks_done, 1);
  assert.equal(d.current_task, 2);
  assert.equal(d.tokens_local, 12000);
  assert.equal(d.minutes, 6);
  const v = localRunView(d, clock);
  assert.equal(v.outcome.headline, "Planning on your Mac");
  assert.equal(v.progress?.title, "Planning");
  assert.equal(v.progress?.heading, "Step 2 of 3");
  assert.equal(v.progress?.mode, "live");
  assert.equal(v.stages[0].places[0].place, "local");
  // Waiting for the machine: no checklist yet.
  const w = detailFrom(local({ state: "offered", round: 0, rounds, progress: [] }), { ...FACTS, tasks: [] }, ME, NOW);
  assert.equal(w.state, "plan_waiting");
  // The coding round after it: the plan's steps never tick the code's tasks, and the Plan stage says the machine wrote it.
  const after = detailFrom(local({ state: "running", round: 1, rounds: [{ ...rounds[0], state: "done" }, { round: 1, kind: "initial", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:24") }], progress: [...progress, { seq: 5, at: at("15:25"), kind: "plan_task", task_id: "1", status: "started" }] }), FACTS, ME, NOW);
  assert.equal(after.state, "running");
  assert.equal(after.tasks_done, 0);
  assert.equal(after.current_task, 1);
  assert.equal(after.planned_here, true);
  assert.equal(localRunView(after, clock).stages[0].places[0].place, "local");
});

test("the plan round's one step, plan, ticks the checklist; once it's back, CoderHelm checks it", async () => {
  const rounds = [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:16") }];
  const started = { seq: 1, at: at("15:16"), kind: "started", claude_version: "2.4.0", model: "claude-opus-5-5", only_coderhelm_mcp: true };
  const facts = { ...FACTS, tasks: [] };
  const reading = detailFrom(local({ state: "running", round: 0, rounds, progress: [started] }), facts, ME, NOW);
  assert.equal(reading.tasks_done, 0);
  assert.equal(reading.current_task, 1);
  const writing = detailFrom(local({ state: "running", round: 0, rounds, progress: [started, { seq: 2, at: at("15:20"), kind: "plan_task", task_id: "plan", status: "started" }] }), facts, ME, NOW);
  assert.equal(writing.tasks_done, 1);
  assert.equal(writing.current_task, 2);
  const handed = detailFrom(local({ state: "running", round: 0, rounds, progress: [started, { seq: 3, at: at("15:24"), kind: "plan_task", task_id: "plan", status: "done" }] }), facts, ME, NOW);
  assert.equal(handed.tasks_done, 2);
  assert.equal(handed.current_task, 3);
  const checking = detailFrom(local({ state: "checking", round: 0, rounds, progress: [started] }), facts, ME, NOW);
  assert.equal(checking.state, "planning_here");
  assert.equal(checking.tasks_done, 3);
  assert.equal(checking.current_task, null);
  assert.equal(localRunView(checking, clock).outcome.headline, "CoderHelm checks the plan");
});

test("a run waiting for the machine under the default says why, with the two ways out", () => {
  const v = localRunView(base("waiting_machine", { cloud_at: null, wait_reason: "not ready: disk encryption" }), clock);
  assert.equal(v.outcome.headline, "Waiting for your Mac: not ready: disk encryption");
  assert.deepEqual(v.outcome.actions.map((a) => [a.id, a.label]), [["cloud", "Run in the cloud now"], ["pick_machine", "Pick another machine"]]);
  assert.match(v.outcome.why, /Nothing moves to the cloud on its own/);
  assert.equal(v.outcome.who, "Waiting for your Mac");
});

test("the wait reason reads the machine", async () => {
  const { waitReason } = await import("../src/lib/local-run-view.ts");
  assert.equal(waitReason(undefined), "asleep or off");
  assert.equal(waitReason({ state: "offline", readiness: [] }), "asleep or off");
  assert.equal(waitReason({ state: "paused", readiness: [] }), "paused");
  assert.equal(waitReason({ state: "ready", readiness: ["disk_not_encrypted"] }), "not ready: disk encryption");
});

// Every place, state and kind a plan can be in: the strip says where the work is now.
test("the four steps follow where the plan is", () => {
  const strip = (o, f) => {
    const d = detailFrom(local(o), { ...FACTS, tasks: [], ...f }, ME, NOW);
    const v = localRunView(d, clock);
    assert.doesNotMatch(JSON.stringify(v), /\b0 tasks|of 0\b/);
    return v.stages.slice(0, 2).map((s) => `${s.name} ${s.state} ${s.places[0].place}`);
  };
  const plan = [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:16") }];
  const code = [{ round: 1, kind: "initial", executor: "local", route_reason: "assignee_runner", state: "working", started_at: at("15:24") }];
  const here = ["Plan now local", "Code next local"];
  // The run says the plan is on the machine; its round may not have reported yet.
  for (const pass of ["plan", "triage", "plan:draft", null, undefined]) {
    for (const rounds of [[], plan]) {
      assert.deepEqual(strip({ state: "running", rounds }, { current_pass: pass, plan_where: { on: "mac", state: "running" } }), here, `${pass} ${rounds.length}`);
    }
    assert.deepEqual(strip({ state: "offered", rounds: [] }, { current_pass: pass, plan_where: { on: "mac", state: "waiting" } }), ["Plan wait local", "Code next local"]);
  }
  // An older server says nothing about the place: the round does.
  assert.deepEqual(strip({ state: "running", rounds: plan }, { current_pass: "plan" }), here);
  // The cloud plans for a run whose code goes to the machine.
  assert.deepEqual(strip({ state: "offered", rounds: [] }, { current_pass: "plan", plan_where: { on: "cloud", state: "running" } }), ["Plan now cloud", "Code next local"]);
  // Past the plan: coding, wherever it was planned, and whatever an old field still says.
  assert.deepEqual(strip({ state: "running", round: 1, rounds: code }, { tasks: ["a", "b"], current_pass: "implement", plan_where: { on: "mac", state: "done" } }), ["Plan done local", "Code now local"]);
  assert.deepEqual(strip({ state: "running", round: 1, rounds: code }, { tasks: ["a", "b"], current_pass: "implement", plan_where: { on: "mac", state: "running" } }).slice(1), ["Code now local"]);
  assert.deepEqual(strip({ state: "running", round: 1, rounds: code }, { tasks: ["a", "b"], current_pass: "implement", plan_where: { on: "cloud", state: "done" } }), ["Plan done cloud", "Code now local"]);
  assert.deepEqual(strip({ state: "running", round: 1, rounds: code }, { current_pass: "implement" }).slice(1), ["Code now local"]);
});

// The strip: one line for now and where, one count, a place mark only where
// the place changes, and the check's place only from the server.
const strip = (state, extra = {}) => { const d = base(state, extra); return stripOf(localRunView(d, clock), d); };
const marks = (st) => st.steps.map((s) => `${s.name}:${s.state}${s.current ? "*" : ""}${s.marks.map((m) => `@${m.label}`).join("")}`).join(" ");

test("the strip says what happens now and where, with one count", () => {
  const st = strip("running");
  assert.equal(st.line, "Running on your Mac, task 2 of 5, 16 min.");
  assert.equal(marks(st), "Plan:done@Cloud Code:now*@Your Mac Check:next Pull request:next@Cloud");
  assert.ok(st.why.length > 0);
  // Numbers appear once: in the line, never on the parts.
  assert.equal((JSON.stringify(st.steps).match(/\d/g) ?? []).length, 0);
});

test("the place of Check comes from the server's trust tag", () => {
  assert.equal(checkPlaceOf("checked_in_fresh_copy"), "local");
  assert.equal(checkPlaceOf("checked_on_machine_only"), "local");
  assert.equal(checkPlaceOf("verified_on_coderhelm"), "cloud");
  assert.equal(checkPlaceOf(""), undefined);
  // Every finished part says where it ran, even where the place didn't change.
  assert.equal(marks(strip("finished", { check_place: "local", tasks_done: 5, current_task: null, pr: { number: 1287, url: "u" } })), "Plan:done@Cloud Code:done@Your Mac Check:done@Your Mac Pull request:done@Cloud");
  assert.equal(marks(strip("finished", { check_place: "cloud", tasks_done: 5, current_task: null, pr: { number: 1287, url: "u" } })), "Plan:done@Cloud Code:done@Your Mac Check:done@Cloud Pull request:done@Cloud");
  // Unknown is left out, never guessed.
  assert.equal(marks(strip("finished", { tasks_done: 5, current_task: null, pr: { number: 1287, url: "u" } })), "Plan:done@Cloud Code:done@Your Mac Check:done Pull request:done@Cloud");
});

test("the strip in every kind of moment", () => {
  assert.equal(strip("finished", { tasks_done: 5, current_task: null, pr: { number: 1287, url: "u" } }).line, "Done: pull request #1287 is open.");
  assert.match(strip("waiting_machine", { cloud_at: at("15:39"), waited_minutes: 2 }).line, /^Waiting for your Mac\.$/);
  const ask = strip("needs_answer", { question: { text: "Which prices?", asked_at: at("15:28"), task: 3, options: [] } });
  assert.ok(ask.steps.find((s) => s.current), marks(ask));
  assert.doesNotMatch(ask.line, /undefined/);
  const moved = strip("moved_to_cloud", { moved_at: at("15:28"), tasks_done: 2 });
  assert.match(moved.line, /^Moved to CoderHelm's cloud at 15:28, 16 min\.$/, moved.line);
  assert.match(marks(moved), /Code:now\*@Your Mac@Cloud/);
  const cancelled = strip("running", { ended: "cancelled" });
  assert.equal(cancelled.line, "Cancelled while coding on your Mac.");
  assert.equal(marks(cancelled), "Plan:done@Cloud Code:stop*@Your Mac Check:next Pull request:next@Cloud");
  assert.match(strip("running", { ended: "failed" }).line, /^Failed while coding on your Mac/);
  assert.match(strip("recheck_failed", { tasks_done: 5, check_place: "cloud" }).line, /^Failed while checking the change in the cloud/);
  // The reason only while it runs or waits for the machine.
  assert.ok(strip("running").why.length > 0);
  assert.ok(strip("waiting_machine", { heard_at: at("15:10") }).why.includes("last seen at 15:10"));
  for (const st of [cancelled, strip("recheck_failed", { tasks_done: 5 }), strip("finished", { tasks_done: 5, current_task: null })]) assert.equal(st.why, "", st.line);
  assert.equal(ask.line, "Waiting on you: a question about task 3.");
  assert.equal(ask.why, "");
  // A plan's own steps are never counted in the line.
  assert.equal(strip("planning_here", { plan_round: true, tasks: ["Read", "Write", "Hand over"], tasks_done: 0, current_task: 1 }).line, "Planning on your Mac, 16 min.");
  assert.equal(strip("planning").line, "CoderHelm is writing the plan, 16 min.");
  // A teammate reads the machine's own name.
  assert.match(marks(strip("running", { viewer_is_assignee: false })), /@Dana's MacBook/);
});

test("every state draws a strip with one current part, or none when all is done", () => {
  for (const state of LOCAL_RUN_STATES) {
    const st = strip(state);
    assert.ok(st.line.length > 3 && !/undefined|NaN|\.\./.test(st.line), `${state}: ${st.line}`);
    assert.ok(st.steps.filter((s) => s.current).length <= 1, `${state}: ${marks(st)}`);
  }
});

test("a quiet run has no box: nothing to do and nothing wrong", async () => {
  const { quietOutcome } = await import("../src/lib/local-run-view.ts");
  assert.equal(quietOutcome(localRunView(base("running"), clock)), true);
  assert.equal(quietOutcome(localRunView(base("planning"), clock)), true);
  for (const s of ["waiting_machine", "needs_answer", "recheck_failed", "awaiting_start"]) assert.equal(quietOutcome(localRunView(base(s, { question: { text: "Which prices?", asked_at: at("15:28"), task: 3, options: [] } }), clock)), false, s);
});

// "Work on it in Claude Code".
const here = (over = {}) => ({ machine: "Dana's MacBook", can_open: true, give_back: "branch", ...over });
const seen = (state, claude_here, extra = {}) => localRunView(base(state, { ...EXPECT[state][2], claude_here, ...extra }), clock).outcome;

test("a round on your own Mac can be opened in Claude Code, with no command beside it", () => {
  for (const state of ["running", "stalled", "needs_answer", "interrupted", "review_fixes", "ci_fix"]) {
    const o = seen(state, here());
    const ids = o.actions.map((a) => a.id);
    assert.ok(ids.includes("open_claude"), state);
    assert.ok(!ids.includes("take_over") && ids.length <= 2, state);
    assert.ok(o.actions.filter((a) => a.primary).length <= 1, state);
    assert.doesNotMatch(JSON.stringify(o), /coderhelm (takeover|continue|giveback)/, state);
  }
});

test("a run can be opened while Claude writes its plan on your Mac, not while CoderHelm checks it", () => {
  const buttons = (claude, extra) => seen("planning_here", claude, extra).actions.map((a) => a.id);
  assert.deepEqual(buttons(here({ planning: true })), ["open_claude"]);
  assert.deepEqual(buttons(here({ planning: true }), { tasks_done: 3, current_task: null }), []);
  assert.deepEqual(buttons(here({ planning: true, can_open: false, cant_open: "offline" })), []);
  // Somebody else's machine: the server says nothing of Claude there.
  assert.deepEqual(buttons(null), []);
  assert.deepEqual(buttons(here({ planning: true }), { viewer_is_assignee: false }), []);
});

test("a Mac that can't open it, an older server and a teammate see what they did", () => {
  const was = seen("running", undefined);
  assert.deepEqual(seen("running", here({ can_open: false, cant_open: "old_runner" })), was);
  const mate = { viewer_is_assignee: false };
  assert.deepEqual(seen("running", here(), mate), seen("running", undefined, mate));
  assert.deepEqual(seen("taken_over", here({ can_open: false, cant_open: "old_runner", step: "kept" })), seen("taken_over", undefined));
});

test("with you: each step has its line, and the buttons that work", () => {
  const step = (over) => seen("taken_over", here(over));
  const ids = (o) => o.actions.map((a) => a.id);
  assert.equal(step({ step: "open" }).headline, "With you, on Dana's MacBook");
  assert.deepEqual(ids(step({ step: "open" })), ["give_back"]);
  assert.deepEqual(ids(step({ step: "kept" })), ["open_claude", "give_back"]);
  for (const s of ["stopping", "opening", "asking", "sending"]) assert.deepEqual(ids(step({ step: s })), [], s);
  assert.equal(step({ step: "sending" }).headline, "Putting your work on the branch");
  assert.match(step({ step: "open", back_asked: true }).why, /that window asks/);
  for (const why of ["locked", "late", "failed"]) assert.deepEqual(ids(step({ step: "not_opened", why })), ["open_claude", "give_back"], why);
  assert.match(step({ step: "not_opened", why: "turned_off" }).why, /settings/);
  const not = step({ step: "kept", give_back: "not" });
  assert.deepEqual(ids(not), ["open_claude"]);
  assert.equal(not.why, "CoderHelm can't take this run's work back yet. Push it yourself from there.");
  assert.deepEqual(not.extras, []);
  assert.deepEqual(ids(step({ step: "not_opened", why: "failed", give_back: "not" })), ["open_claude", "give_back"]);
  assert.match(step({ step: "open", give_back: "not", planning: true }).why, /still planning.*If you change nothing/);
  assert.deepEqual(ids(step({ step: "kept", can_open: false, cant_open: "offline" })), []);
  const side = (over) => localRunView(base("taken_over", { ...EXPECT.taken_over[2], claude_here: here({ step: "kept", ...over }) }), clock).side.machine;
  assert.equal(side({ can_open: false, cant_open: "offline" }), "offline");
  assert.equal(side({}), "online");
});

test("a give-back that didn't go through is the headline, with both ways on", () => {
  const o = seen("taken_over", here({ step: "kept", back_failed: "CoderHelm is being updated." }));
  assert.match(o.why, /^Your work is safe on Dana's MacBook. CoderHelm is being updated\.$/);
  assert.deepEqual(o.actions.map((a) => a.id), ["open_claude", "give_back"]);
  const again = seen("taken_over", here({ step: "kept", back_failed: "CoderHelm is being updated.", back_again: true })).actions;
  assert.deepEqual(again.map((a) => [a.id, a.label, !!a.primary]), [["give_back", "Try again", true], ["open_claude", "Open Claude", false]]);
});

test("a message that waits for the give-back is said once, and not while the work travels", () => {
  const says = (over) => JSON.stringify(seen("taken_over", here(over)).extras).split("There's a new message").length - 1;
  assert.equal(says({ step: "kept", waiting: true }), 1);
  assert.equal(says({ step: "kept" }), 0);
  assert.equal(says({ step: "sending", waiting: true }), 0);
});

test("why it can't go back is said in the server's words, and Try again only when that helps", () => {
  const o = (code, message = "Words from the server.") => seen("taken_over", here({ step: "kept", give_back: "not", no_push: { code, message } }));
  for (const code of ["updating", "unknown"]) assert.deepEqual(o(code).actions.map((a) => a.id), ["open_claude", "look_again"], code);
  for (const code of ["planning", "several_repositories", "no_ticket", "no_branch", "other_machine", "a_newer_one"]) {
    assert.deepEqual(o(code).actions.map((a) => a.id), ["open_claude"], code);
    assert.match(o(code).why, /^Words from the server\./, code);
    assert.deepEqual(o(code).extras, [], code);
    assert.equal(/Push it yourself/.test(o(code).why), ["several_repositories", "no_ticket", "no_branch"].includes(code), code);
  }
  assert.match(o("no_branch", "").why, /^CoderHelm can\'t take this run\'s work back yet\. Push it yourself/);
});

test("why Claude couldn't open is said in the machine's words, and giving back only when the server takes it", () => {
  const NO_CODE = "That computer couldn't get the code of this run.";
  const failed = `${NO_CODE} Give it back, and CoderHelm goes on with it.`;
  const o = (over) => seen("taken_over", here({ step: "not_opened", why: "failed", failed, ...over }));
  const ids = (v) => v.actions.map((a) => a.id);
  assert.ok(o({}).why.endsWith(failed), o({}).why);
  assert.deepEqual(ids(o({})), ["open_claude", "give_back"]);
  // Refused: neither the button nor the sentence sends them there, and the server's reason is beside it.
  const no = o({ give_back: "not", no_push: { code: "kept_work", message: "Words from the server." } });
  assert.ok(no.why.endsWith(NO_CODE), no.why);
  assert.deepEqual(ids(no), ["open_claude"]);
  assert.deepEqual(no.extras.filter((e) => e.kind === "note"), [{ kind: "note", text: "Words from the server." }]);
  for (const why of ["locked", "turned_off", "no_windows", "late", "failed"]) {
    const v = o({ why, failed: "", give_back: "not", no_push: { code: "kept_work", message: "Words from the server." } });
    assert.ok(!ids(v).includes("give_back"), why);
    assert.equal(v.extras.filter((e) => e.text === "Words from the server.").length, 1, why);
  }
  // Another reason stays whole.
  assert.ok(o({ failed: "GitHub can't be reached from there now.", no_push: { code: "kept_work", message: "" } }).why.endsWith("GitHub can't be reached from there now."));
});

test("a moment's reason not to take a run back offers a new look, also when Claude couldn't open", () => {
  const o = (over) => seen("taken_over", here({ step: "not_opened", why: "failed", failed: "GitHub can't be reached from there now.", give_back: "not", ...over })).actions.map((a) => a.id);
  for (const code of ["updating", "unknown"]) assert.deepEqual(o({ no_push: { code, message: "Try again in a few minutes." } }), ["open_claude", "look_again"], code);
  assert.deepEqual(o({ no_push: { code: "kept_work", message: "Kept." } }), ["open_claude"]);
});

test("one file outside the plan is an it, and a run that went on after the choice never says that the machine was asleep", () => {
  const held = (n) => ({ held: Array.from({ length: n }, (_, i) => ({ path: `web/f${i}.css`, message: "Not in the plan." })) });
  assert.match(localRunView(base("held_files", held(1)), clock).outcome.why, /^Keep it and .* or drop it and/);
  assert.match(localRunView(base("held_files", held(2)), clock).outcome.why, /^Keep them and .* or drop them and/);
  const gate = [{ code: "out_of_scope", path: "web/f.css", message: "Not in the plan." }];
  const moved = (route_reason) => localRunView(detailFrom(local({ executor: "cloud", state: "moved_to_cloud", route_reason, gate, progress: [{ seq: 1, at: at("15:20"), kind: "plan_task", task_id: "1", status: "done" }] }), FACTS, ME, NOW), clock);
  const v = moved("runner_not_ready");
  assert.match(v.outcome.why, /after the choice about the files/);
  assert.doesNotMatch(JSON.stringify(v), /asleep|slept|stopped reporting/);
  // Files of an earlier round explain nothing when the machine went quiet later.
  assert.match(moved("assignee_offline_waited").outcome.why, /stopped reporting/);
});

test("work is said to be safe on a machine only while it may have some", () => {
  const o = (over) => seen("taken_over", here(over)).why;
  const offline = { can_open: false, cant_open: "offline" };
  for (const over of [{ step: "no_answer" }, { step: "no_answer", ...offline }, { step: "not_opened", why: "failed", ...offline }]) {
    assert.match(o(over), /Anything you changed there is/, JSON.stringify(over));
    for (const none of [{ no_copy: true }, { failed: "There is no copy of this run on that computer." }]) assert.doesNotMatch(o({ ...over, ...none }), /[Yy]our work|you changed/, JSON.stringify({ ...over, ...none }));
  }
});

test("Give it back always ends: asked, sending, or no answer, and only trouble is amber", () => {
  const o = (over) => seen("taken_over", here(over));
  assert.deepEqual([o({ step: "back_pressed" }).tone, o({ step: "back_pressed" }).actions.length], ["live", 0]);
  assert.match(o({ step: "no_answer" }).why, /didn't answer.*Anything you changed there is still there/);
  assert.deepEqual(o({ step: "no_answer" }).actions.map((a) => a.id), ["open_claude", "give_back"]);
  // Asleep since the press: that is the answer it owes, not "go on later".
  // Pressed for a Mac that sleeps: it does it when it's back, so nothing to press again.
  for (const s of ["no_answer", "back_pressed"]) {
    const asleep = o({ step: s, can_open: false, cant_open: "offline" });
    assert.match(asleep.why, /It's given back when your Mac is on again\./);
    assert.deepEqual(asleep.actions, []);
  }
  for (const over of [{ step: "stopping" }, { step: "opening" }, { step: "open" }, { step: "kept" }, { step: "asking" }, { step: "open", back_asked: true }, { step: "not_opened", why: "turned_off" }, { step: "kept", can_open: false, cant_open: "offline" }]) assert.equal(o(over).tone, "neutral", JSON.stringify(over));
  for (const over of [{ step: "not_opened", why: "locked" }, { step: "kept", back_failed: "No." }, { step: "no_answer" }]) assert.equal(o(over).tone, "waiting", JSON.stringify(over));
});
