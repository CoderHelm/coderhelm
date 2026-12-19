// Unit tests for the Voyages list's status and progress words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { progressText, voyageStatus } from "../src/lib/voyage-list.ts";

const epic = { from_jira: true };

test("an epic Jira already moved has one status and says what Jira did", () => {
  const v = { state: "breakdown", merged: 8, total: 11, done_outside: 8, started: false, epic };
  assert.deepEqual(voyageStatus(v), { label: "Not started in CoderHelm", tone: "neutral" });
  assert.equal(progressText(v), "8 of 11 done in Jira, 3 left");
});

test("an epic Jira finished whole says nothing is left", () => {
  const v = { state: "breakdown", merged: 4, total: 4, done_outside: 4, started: false, epic };
  assert.equal(progressText(v), "4 of 4 done in Jira");
});

test("a breakdown CoderHelm wrote waits for a review, not for Start", () => {
  const v = { state: "breakdown", merged: 0, total: 6, started: false, epic: null };
  assert.equal(voyageStatus(v).label, "Breakdown to review");
  assert.equal(progressText(v), "0 of 6 merged");
});

test("once running, the work done in Jira and by CoderHelm read apart", () => {
  const v = { state: "running", health: "on_track", merged: 9, total: 11, done_outside: 8, started: true, epic };
  assert.equal(voyageStatus(v).label, "On track");
  assert.equal(progressText(v), "9 of 11 done: 1 by CoderHelm, 8 in Jira");
});

test("no items, health words and the end states", () => {
  assert.equal(progressText({ state: "describing", merged: 0, total: 0 }), "No items yet");
  assert.equal(voyageStatus({ state: "running", health: "at_risk", merged: 0, total: 1 }).tone, "waiting");
  assert.equal(voyageStatus({ state: "running", merged: 0, total: 1 }).label, "Running");
  assert.equal(voyageStatus({ state: "done", merged: 3, total: 3 }).label, "Done");
  assert.equal(voyageStatus({ state: "abandoned", merged: 0, total: 3 }).tone, "muted");
});

test("done outside never counts past what is merged", () => {
  assert.equal(progressText({ state: "running", merged: 2, total: 5, done_outside: 9, started: true }), "2 of 5 done: 0 by CoderHelm, 2 in Jira");
});
