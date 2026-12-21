// Unit tests for where a run codes, at the top of the run page: a run in
// CoderHelm's cloud before its coding starts offers the move to the
// assignee's machine and to the machines the viewer may pick, and says the
// move while it is on its way. `node --test scripts/run-where.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { machineChoices, repoChosen, whereWords } from "../src/lib/run-where.ts";

const cloudBeforeCoding = {
  stage: "decided",
  executor: "cloud",
  why: "machine_offline",
  mine: true,
  person_name: "Dana Ortiz",
  machine_os: "macos",
  can_local: true,
  can_cloud: false,
  can_move: true,
  kind: "assigned",
};

test("a cloud run before its coding starts offers the assignee's Mac and the machine list", () => {
  const w = whereWords(cloudBeforeCoding, { viewerOnMac: true });
  assert.equal(w.line, "Runs in CoderHelm's cloud");
  assert.deepEqual(w.action, { to: "local", label: "Run it on my Mac instead" });
  assert.deepEqual(w.pick, { kind: "assigned" });
});

test("nothing to move once the run is done or the server says no", () => {
  assert.equal(whereWords(cloudBeforeCoding, { done: true }).pick, null);
  assert.equal(whereWords(cloudBeforeCoding, { done: true }).action, null);
  const started = { ...cloudBeforeCoding, can_local: false, can_move: false };
  const w = whereWords(started);
  assert.equal(w.action, null);
  assert.equal(w.pick, null);
});

test("a move on its way is said, with who asked, and offers nothing more", () => {
  const w = whereWords({ ...cloudBeforeCoding, can_local: false, can_move: false, moving: { label: "Sam's Mac Studio", by_name: "Dana Ortiz" } });
  assert.equal(w.place, "local");
  assert.equal(w.line, "Moving to Sam's Mac Studio before coding starts");
  assert.equal(w.reason, "Asked by Dana Ortiz; the cloud stops before writing any code");
  assert.equal(w.action, null);
  assert.equal(w.pick, null);
});

test("the machine list is Run on's machines, mine first, never the cloud", () => {
  const r = {
    kind: "assigned",
    can_choose: true,
    default: "cloud",
    default_label: "CoderHelm cloud",
    options: [
      { value: "cloud", label: "CoderHelm cloud", group: "cloud", default: true, disabled: false },
      { value: "machine:sam-studio", label: "Sam's Mac Studio", group: "team", status: "online", default: false, disabled: false },
      { value: "machine:dana-mbp", label: "MacBook Pro", group: "mine", status: "online", default: false, disabled: false },
    ],
  };
  assert.deepEqual(
    machineChoices(r).map((o) => o.value),
    ["machine:dana-mbp", "machine:sam-studio"],
  );
  assert.deepEqual(machineChoices({ ...r, can_choose: false }), []);
  assert.deepEqual(machineChoices(null), []);
});

// The first step (reading the ticket, picking a Jira ticket's repo) runs on
// CoderHelm's servers whatever comes next: never said as "the cloud".
const reading = {
  stage: "reading",
  executor: "cloud",
  why: "other",
  mine: true,
  person_name: "Dana Ortiz",
  can_local: false,
  can_cloud: false,
};

test("a run reading its ticket with nothing known says no place at all", () => {
  const w = whereWords(reading, { viewerOnMac: true });
  assert.deepEqual(w, { place: "none", line: "Reading the ticket", reason: null, fix: null, action: null, pick: null });
  assert.doesNotMatch(JSON.stringify(w), /cloud/i);
});

test("a Jira ticket with no repo yet says it is choosing one, and names no machine", () => {
  // Even a stray machine field names nothing: no machine is ready for a repo nobody chose.
  const w = whereWords({ ...reading, choosing_repo: true, machine_os: "macos", machine_name: "Dana's MacBook", next: { plans: true }, can_cloud: true, can_local: true });
  assert.deepEqual(w, { place: "none", line: "Reading the ticket", reason: "Choosing a repository", fix: null, action: null, pick: null });
  assert.doesNotMatch(JSON.stringify(w), /cloud|Mac/i);
});

test("a ready Mac next is named, with the plan when it writes it too", () => {
  const mac = { ...reading, executor: "local", why: "machine_ready", machine_os: "macos", machine_name: "Dana's MacBook", can_cloud: true };
  assert.deepEqual(whereWords({ ...mac, next: { plans: true } }), {
    place: "local",
    line: "Reading the ticket",
    reason: "Your Mac (Dana's MacBook) takes the plan and code next",
    fix: null,
    action: { to: "cloud", label: "Run it in the cloud instead" },
    pick: null,
  });
  assert.equal(whereWords({ ...mac, next: { plans: false } }).reason, "Your Mac (Dana's MacBook) codes it after the plan");
  // Someone else's: by their name, never their machine's.
  const sams = whereWords({ ...mac, mine: false, person_name: "Sam Lee", machine_name: "", next: { plans: true } });
  assert.equal(sams.reason, "Sam's Mac takes the plan and code next");
});

test("the assignee's own choice stays open while it reads, without saying a place", () => {
  const w = whereWords({ ...reading, can_local: true }, { viewerOnMac: true });
  assert.equal(w.place, "none");
  assert.equal(w.reason, null);
  assert.deepEqual(w.action, { to: "local", label: "Run it on my Mac" });
});

test("once decided, the place is said as before", () => {
  const w = whereWords({ ...reading, stage: "decided", why: "switched_off" });
  assert.equal(w.place, "cloud");
  assert.equal(w.line, "Runs in CoderHelm's cloud");
});

test("a Jira run's repo is not chosen until it is named in full", () => {
  assert.equal(repoChosen("fernway/shop"), true);
  assert.equal(repoChosen("/"), false);
  assert.equal(repoChosen(""), false);
  assert.equal(repoChosen(undefined), false);
  assert.equal(repoChosen("fernway/"), false);
});

// A run across several repositories.
const several = ["fernway/storefront", "fernway/orders-api"];

test("a Jira ticket naming several repositories chooses repositories", () => {
  const w = whereWords({ stage: "reading", executor: "cloud", why: "other", mine: true, can_local: false, can_cloud: false, choosing_repo: true, repos: several });
  assert.equal(w.line, "Reading the ticket");
  assert.equal(w.reason, "Choosing repositories");
  assert.equal(w.place, "none");
  const one = whereWords({ stage: "reading", executor: "cloud", why: "other", mine: true, can_local: false, can_cloud: false, choosing_repo: true });
  assert.equal(one.reason, "Choosing a repository");
});

test("the Mac next for several repositories names them", () => {
  const p = { stage: "reading", executor: "local", why: "machine_ready", mine: true, machine_os: "macos", can_local: false, can_cloud: true, next: { plans: true }, repos: several };
  const w = whereWords(p, { viewerOnMac: true });
  assert.equal(w.reason, "Your Mac takes the plan and code for storefront and orders-api next");
  assert.equal(w.place, "local");
  const later = whereWords({ ...p, next: { plans: false } }, { viewerOnMac: true });
  assert.equal(later.reason, "Your Mac codes storefront and orders-api after the plan");
});

test("the repository the Mac isn't ready for is named, and the run is in the cloud", () => {
  const base = { stage: "decided", executor: "cloud", mine: true, machine_os: "macos", can_local: false, can_cloud: false, repos: several, blocked_repo: "fernway/orders-api" };
  assert.equal(whereWords({ ...base, why: "repo_not_picked" }).reason, "orders-api isn't picked on your Mac");
  assert.equal(whereWords({ ...base, why: "machine_not_ready" }).reason, "Your Mac isn't ready for orders-api");
  assert.equal(whereWords({ ...base, why: "no_repo_access" }).reason, "Your GitHub access can't read orders-api");
  assert.equal(whereWords({ ...base, why: "repo_not_picked" }).line, "Runs in CoderHelm's cloud");
  assert.deepEqual(whereWords({ ...base, why: "repo_not_picked" }).fix, { label: "Open settings", href: "/machine/settings" });
});

test("a run on the Mac across several repositories says one copy each", () => {
  const w = whereWords({ stage: "decided", executor: "local", why: "machine_ready", mine: true, machine_os: "macos", can_local: false, can_cloud: false, repos: [...several, "fernway/ledger"] });
  assert.equal(w.line, "Running on your Mac");
  assert.equal(w.reason, "One copy each of storefront, orders-api and ledger");
});
