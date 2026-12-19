// Unit tests for the voyage page's words on a voyage brought in from a Jira
// epic: done is done (closed in Jira or merged), items someone works on there, no forecast yet,
// and the run buttons for each state. Invented data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DONE_IN_JIRA, doneInJira, everyoneOn, itemPillLabel, joinParts, progress, runButtons, statusLine } from "../src/lib/voyage-page.ts";

const jiraDone = { state: "merged", pr_number: 0, status_line: DONE_IN_JIRA };
const ours = { state: "merged", pr_number: 846, pr_url: "https://github.com/fernway/checkout-web/pull/846" };

test("an item closed in Jira is told apart only in its detail", () => {
  assert.equal(doneInJira(jiraDone), true);
  assert.equal(doneInJira(ours), false);
  assert.equal(itemPillLabel(ours), undefined);
});

test("an item someone works on in Jira says so, with Jira's word", () => {
  assert.equal(itemPillLabel({ state: "waiting", tracker_in_progress: "In Progress" }), "In Progress in Jira");
  assert.equal(itemPillLabel({ state: "waiting", tracker_in_progress: "QA" }, 2), "QA in Jira");
  assert.equal(itemPillLabel({ state: "waiting" }, 2), "Waits on 2");
  assert.equal(itemPillLabel({ state: "running", tracker_in_progress: "In Progress" }), undefined);
});

test("progress comes from the items, and done is done however it got done", () => {
  const items = [jiraDone, jiraDone, ours, { state: "waiting" }, { state: "waiting" }, { state: "dropped" }];
  const p = progress(items);
  assert.equal(p.total, 5);
  assert.equal(p.done, 3);
  assert.equal(p.headline, "3 of 5 done");
  assert.deepEqual(p.counts, { merged: 3, running: 0, stuck: 0, needs_answer: 0, waiting: 2, not_started: 0, dropped: 1 });
  assert.equal(progress([]).headline, "No items yet");
});

test("an item closed in Jira, under the old or the new words, is done and its pill says Done", () => {
  assert.ok(doneInJira({ state: "merged", status_line: "Done in Jira: no pull request from CoderHelm" }));
  assert.ok(doneInJira(jiraDone));
  assert.equal(itemPillLabel(jiraDone), undefined);
  assert.equal(statusLine({ state: "merged", status_line: "Done in Jira: no pull request from CoderHelm" }), "");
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
  assert.equal(joinParts(["fernway/checkout-web", "Dana Ortiz", undefined, "2.1M tokens so far"]), "fernway/checkout-web · Dana Ortiz · 2.1M tokens so far");
  assert.equal(joinParts(["", "Medium"]), "Medium");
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
