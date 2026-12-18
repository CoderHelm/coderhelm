// Unit tests for "Where work runs" on the dashboard: the table's choices,
// what is saved, the machine picker (consent decides what can be picked),
// and the run page's team work line with every fallback reason.
// `node --test scripts/team-work.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WORK_KINDS, HAS_ASSIGNEE, KIND_LABEL, choiceOf, defaultChoice, machineWords, optionsFor, rowsToSave } from "../src/lib/team-work.ts";
import { detailFrom, localRunView, teamCloudWhy, teamLineOf } from "../src/lib/local-run-view.ts";

const desk = { device_id: "dev-desk", machine_name: "Mac Studio", person_name: "Robin Ortiz", state: "ready", team_work: ["security", "alert"] };
const lab = { device_id: "dev-lab", machine_name: "Build box", person_name: "Sam Lee", state: "offline", team_work: [] };

test("every kind has a label and a default that is what CoderHelm did before", () => {
  assert.equal(WORK_KINDS.length, 9);
  for (const k of WORK_KINDS) assert.ok(KIND_LABEL[k]);
  assert.equal(defaultChoice("assigned"), "assignee");
  assert.equal(defaultChoice("voyage"), "assignee");
  assert.equal(defaultChoice("security"), "cloud");
});

test("only kinds with an assignee offer the assignee's machine", () => {
  for (const k of WORK_KINDS) {
    const has = optionsFor(k, []).some((o) => o.value === "assignee");
    assert.equal(has, HAS_ASSIGNEE.has(k), k);
  }
});

test("a machine can be picked only for the kinds its owner allows", () => {
  const sec = optionsFor("security", [desk, lab]);
  const d = sec.find((o) => o.value === "machine:dev-desk");
  const l = sec.find((o) => o.value === "machine:dev-lab");
  assert.equal(d.label, "Robin's Mac Studio");
  assert.equal(d.disabled, false);
  assert.equal(l.disabled, true);
  assert.match(l.description, /Sam hasn't allowed this kind/);
  assert.equal(optionsFor("maintenance", [desk]).find((o) => o.value === "machine:dev-desk").disabled, true);
});

test("only choices away from the default are saved", () => {
  const choices = Object.fromEntries(WORK_KINDS.map((k) => [k, defaultChoice(k)]));
  assert.deepEqual(rowsToSave(choices), []);
  choices.security = "machine:dev-desk";
  choices.assigned = "cloud";
  assert.deepEqual(rowsToSave(choices), [
    { kind: "assigned", place: "cloud" },
    { kind: "security", place: "machine", device_id: "dev-desk" },
  ]);
  assert.equal(choiceOf({ place: "machine", device_id: "dev-desk" }), "machine:dev-desk");
  assert.equal(machineWords({ person_name: "", machine_name: "Build box" }), "Build box");
  assert.equal(machineWords({ person_name: "Dana Ortiz", machine_name: "Dana's MacBook" }), "Dana's MacBook");
});

const run = (extra) => ({
  run_id: "r1", executor: "local", route_reason: "team_machine", round: 1, epoch: 1, progress: [], gate: [], rounds: [], can_choose_local: false,
  machine_name: "Mac Studio", person_name: "Robin Ortiz",
  team: { kind: "security", line: "Team work: Security fix for Bump lodash, routed by Alex Kim", routed_by: "Alex Kim" },
  ...extra,
});

test("the run page says it is team work and who routed it", () => {
  const t = teamLineOf(run({}));
  assert.equal(t.line, "Team work: Security fix for Bump lodash, routed by Alex Kim");
  assert.equal(t.why, null);
  assert.equal(teamLineOf(run({ team: null })), null);
});

test("every fallback reason is said on the run page", () => {
  const cases = {
    team_machine_offline: /was offline/,
    team_machine_busy: /busy/,
    team_machine_paused: /paused by its owner/,
    team_machine_no_repo: /doesn't have this repository/,
    team_machine_not_ready: /wasn't ready/,
    team_machine_no_consent: /doesn't run this kind of team work/,
    team_machine_gone: /was removed/,
  };
  for (const [reason, re] of Object.entries(cases)) {
    const t = teamLineOf(run({ executor: "cloud", route_reason: reason }));
    assert.match(t.why, re, reason);
    assert.match(t.why, /CoderHelm's cloud/, reason);
  }
  assert.match(teamCloudWhy("kind_cloud", "x"), /runs this kind of work in CoderHelm's cloud/);
  assert.equal(teamCloudWhy("assignee_runner", "x"), null);
});

test("why a team run is on that machine: the admin's routing, not an assignee", () => {
  const facts = { status: "running", tasks: ["Bump lodash"], created_at: new Date().toISOString(), ticket: "SEC-1", title: "Bump lodash", repo: "acme/web" };
  const d = detailFrom(run({ state: "running", person_name: "Robin Ortiz", machine_name: "Mac Studio" }), facts, null);
  assert.equal(d.team_by, "Alex Kim");
  assert.match(localRunView(d).whyHere, /^Alex Kim routes this kind of work to Mac Studio, and its owner allows it there\.$/);
});
