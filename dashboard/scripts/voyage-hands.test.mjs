// Unit tests for who answers for a voyage and where its items run: the row
// menu, "Run on" values and words, and which items can still move.
// `node --test scripts/voyage-hands.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isMidRun, itemRunOnWords, openItems, ownerChoices, rowMenuEntries, runOnValueOf, voyageRunOnWords, whereOf } from "../src/lib/voyage-hands.ts";

test("a saved route is the menu's value", () => {
  assert.equal(runOnValueOf(""), null);
  assert.equal(runOnValueOf(undefined), null);
  assert.equal(runOnValueOf("cloud"), "cloud");
  assert.equal(runOnValueOf("machine:dev-desk:Priya Shah"), "machine:dev-desk");
  assert.equal(runOnValueOf("machine:"), null);
  assert.equal(runOnValueOf("cloud_assigned:Sam"), null);
});

test("the team's default is sent as default", () => {
  assert.equal(whereOf(null), "default");
  assert.equal(whereOf("assignee"), "default");
  assert.equal(whereOf("cloud", "cloud"), "default");
  assert.equal(whereOf("machine:dev-desk", "cloud"), "machine:dev-desk");
});

test("the row menu offers owner, items and Run on until the voyage is finished", () => {
  assert.deepEqual(
    rowMenuEntries({ state: "running", owner_name: "Priya Shah" }).map((e) => [e.what, e.label, e.note]),
    [
      ["owner", "Change owner", "Now Priya Shah"],
      ["items", "Give items to someone", undefined],
      ["run_on", "Run on…", "Where its items run"],
    ],
  );
  assert.deepEqual(rowMenuEntries({ state: "done" }), []);
  assert.deepEqual(rowMenuEntries({ state: "archived" }), []);
  assert.equal(rowMenuEntries({ state: "breakdown" }).length, 3);
});

test("Run on words for the voyage and an item that follows it", () => {
  assert.equal(voyageRunOnWords({}), "The team's default");
  assert.equal(voyageRunOnWords({ run_on: "cloud" }), "CoderHelm cloud");
  assert.equal(voyageRunOnWords({ run_on: "machine:dev-desk:Priya", run_on_label: "Sam's workstation" }), "Sam's workstation");
  assert.equal(itemRunOnWords({}, { run_on: "cloud", run_on_label: "CoderHelm cloud" }), "The voyage's choice (CoderHelm cloud)");
  assert.equal(itemRunOnWords({ run_on: "cloud" }, {}), "CoderHelm cloud");
});

test("finished items can't move; running ones say so first", () => {
  const items = [
    { id: "a", state: "running", run_id: "r1" },
    { id: "b", state: "merged" },
    { id: "c", state: "waiting" },
    { id: "d", state: "in_review", run_id: "r2" },
    { id: "e", state: "running" },
  ];
  assert.deepEqual(openItems(items).map((i) => i.id), ["a", "c", "d", "e"]);
  assert.deepEqual(items.filter(isMidRun).map((i) => i.id), ["a", "d"]);
});

test("a voyage goes to members who can be given work, the owner marked", () => {
  const people = [
    { id: "USER#priya", name: "Priya Shah", can_be_given: true },
    { id: "USER#val", name: "Val Reed", can_be_given: false },
    { id: "USER#dana", name: "Dana Ortiz", can_be_given: true },
  ];
  assert.deepEqual(
    ownerChoices(people, "USER#priya").map((p) => [p.id, p.current]),
    [
      ["USER#priya", true],
      ["USER#dana", false],
    ],
  );
});
