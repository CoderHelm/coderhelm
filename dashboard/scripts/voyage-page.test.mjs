// Unit tests for the voyage page's words on a voyage brought in from a Jira
// epic: items done in Jira, items someone works on there, no forecast yet,
// and the run buttons for each state. Invented data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DONE_IN_JIRA, doneInJira, everyoneOn, itemPillLabel, joinParts, progress, runButtons } from "../src/lib/voyage-page.ts";

const jiraDone = { state: "merged", pr_number: 0, status_line: DONE_IN_JIRA };
const ours = { state: "merged", pr_number: 846, pr_url: "https://github.com/acme/web/pull/846" };

test("an item closed in Jira is done there, never merged", () => {
  assert.equal(doneInJira(jiraDone), true);
  assert.equal(doneInJira(ours), false);
  assert.equal(itemPillLabel(jiraDone), "Done in Jira");
  assert.equal(itemPillLabel(ours), undefined);
});

test("an item someone works on in Jira says so, with Jira's word", () => {
  assert.equal(itemPillLabel({ state: "waiting", tracker_in_progress: "In Progress" }), "In Progress in Jira");
  assert.equal(itemPillLabel({ state: "waiting", tracker_in_progress: "QA" }, 2), "QA in Jira");
  assert.equal(itemPillLabel({ state: "waiting" }, 2), "Waits on 2");
  assert.equal(itemPillLabel({ state: "running", tracker_in_progress: "In Progress" }), undefined);
});

test("with no forecast yet, progress comes from the items", () => {
  const items = [jiraDone, jiraDone, { state: "waiting" }, { state: "waiting" }, { state: "dropped" }];
  const p = progress(items, { merged: 0, total: 0, counts: null });
  assert.equal(p.total, 4);
  assert.equal(p.done, 2);
  assert.equal(p.headline, "2 of 4 done · 2 closed in Jira");
  assert.deepEqual(p.counts, { merged: 2, running: 0, stuck: 0, needs_answer: 0, waiting: 2, not_started: 0, dropped: 1 });
});

test("a forecast with items keeps its own numbers and words", () => {
  const counts = { merged: 7, running: 2, stuck: 1, needs_answer: 1, waiting: 1, not_started: 0, dropped: 0 };
  const p = progress([ours], { merged: 7, total: 12, counts });
  assert.equal(p.headline, "7 of 12 merged");
  assert.deepEqual(p.counts, counts);
});

test("the header offers Start before the voyage runs, Pause while it runs, Resume when paused", () => {
  assert.deepEqual(runButtons("breakdown", false), { start: true, pause: false, resume: false, startNext: false });
  assert.deepEqual(runButtons("running", false), { start: false, pause: true, resume: false, startNext: true });
  assert.deepEqual(runButtons("running", true), { start: false, pause: true, resume: false, startNext: false });
  assert.deepEqual(runButtons("paused", true), { start: false, pause: false, resume: true, startNext: false });
  assert.deepEqual(runButtons("reading", true), { start: false, pause: false, resume: false, startNext: false });
  assert.deepEqual(runButtons("done", true), { start: false, pause: false, resume: false, startNext: false });
});

test("lines skip the parts a voyage from Jira doesn't have", () => {
  assert.equal(joinParts(["", "", "0 so far"]), "0 so far");
  assert.equal(joinParts(["acme/web", "Dana Ortiz", undefined, "2.1M tokens so far"]), "acme/web · Dana Ortiz · 2.1M tokens so far");
  assert.equal(joinParts(["", DONE_IN_JIRA]), DONE_IN_JIRA);
});

test("everyone on the voyage is member ids, never Jira names or an empty owner", () => {
  const v = { owner: "", items: [{ assignee: "Sam Lee" }, { assignee: "Dana Ortiz", assignee_id: "USER#dana" }, { runner: { user: "USER#sam" } }] };
  assert.deepEqual(everyoneOn(v), ["USER#dana", "USER#sam"]);
  assert.deepEqual(everyoneOn({ owner: "USER#dana", items: [] }), ["USER#dana"]);
});

test("a voyage whose epic is closed in Jira offers no Start", () => {
  assert.equal(runButtons("breakdown", false, true).start, false);
  assert.equal(runButtons("breakdown", false, false).start, true);
});

test("with a forecast, Jira's closes are counted beside CoderHelm's merges", () => {
  const counts = { merged: 2, running: 0, stuck: 0, needs_answer: 0, waiting: 3, not_started: 0, dropped: 0, done_in_jira: 2 };
  const p = progress([jiraDone, jiraDone, ours, ours, { state: "waiting" }], { merged: 2, total: 5, counts });
  assert.equal(p.headline, "2 of 5 merged · 2 more closed in Jira");
});
