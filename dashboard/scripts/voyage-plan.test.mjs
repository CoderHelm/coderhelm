// Unit tests for the voyage plan: Done is done, the steps items run in, and
// the order suggested from the files items touch (a person's rules win).
// Invented data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterText, doneCount, doneHow, isDone, milestoneRank, nextUp, pillWords, stepNote, steps, suggestOrder, waitsOn } from "../src/lib/voyage-plan.ts";

const it = (id, extra = {}) => ({ id, key: `ACME-${id}`, title: `Item ${id}`, state: "not_started", ...extra });

test("done is done: merged by anyone or closed in Jira, all one count", () => {
  const items = [
    it("1", { state: "merged", pr_number: 212 }),
    it("2", { state: "merged", status_line: "Closed in Jira" }),
    it("3", { state: "running" }),
    it("4", { state: "dropped" }),
  ];
  assert.ok(isDone(items[0]) && isDone(items[1]) && !isDone(items[2]));
  assert.deepEqual(doneCount(items), { done: 2, total: 3 });
  assert.equal(doneHow(items[0]), "Merged #212");
  assert.equal(doneHow(items[1]), "Closed in Jira");
  assert.equal(doneHow(items[2]), "");
});

test("steps: items with nothing open to wait on are step 1 and run together", () => {
  const items = [
    it("1", { order: 1 }),
    it("2", { order: 2 }),
    it("3", { order: 3, depends_on: [{ item: "1" }, { item: "2" }] }),
    it("4", { order: 4, depends_on: [{ item: "3" }] }),
    it("5", { order: 5, depends_on: [{ item: "9" }] }),
    it("9", { state: "merged" }),
  ];
  const s = steps(items);
  assert.deepEqual(s.map((x) => [x.n, x.items.map((i) => i.id)]), [
    [1, ["1", "2", "5"]],
    [2, ["3"]],
    [3, ["4"]],
  ]);
  assert.equal(stepNote(1, 3), "Can run now, together");
  assert.equal(stepNote(2, 1), "After step 1");
});

test("an item closed in Jira counts as done for what waits on it", () => {
  const items = [it("1", { state: "merged", status_line: "Closed in Jira" }), it("2", { depends_on: [{ item: "1" }] })];
  assert.deepEqual(waitsOn(items[1], items), []);
  assert.equal(afterText(items[1], items), "");
  assert.equal(steps(items)[0].items[0].id, "2");
});

test("after text names what it waits on, plainly", () => {
  const items = [it("1", { title: "Show refunds API" }), it("2"), it("3"), it("4"), it("5", { depends_on: [{ item: "1" }] }), it("6", { depends_on: [{ item: "1" }, { item: "2" }, { item: "3" }, { item: "4" }] })];
  assert.equal(afterText(items[4], items), "After Show refunds API");
  assert.equal(afterText(items[5], items), "After ACME-1, ACME-2 and 2 more");
  assert.equal(afterText(items[5], items.map((i, k) => ({ ...i, n: `1.${k + 1}` })), (i) => i.n), "After 1.1, 1.2 and 2 more");
});

test("suggestion: items that change the same file go one after the other, the rest together", () => {
  const items = [
    it("1", { order: 1, touches: ["api/refunds.ts", "web/a.tsx"] }),
    it("2", { order: 2, touches: ["web/b.tsx"] }),
    it("3", { order: 3, touches: ["api/refunds.ts"] }),
    it("4", { order: 4, touches: ["web/c.tsx"] }),
  ];
  const s = suggestOrder(items);
  assert.deepEqual(s.rules, [{ item: "3", after: "1", why: "ACME-3 and ACME-1 both change refunds.ts" }]);
  assert.deepEqual(s.together, ["ACME-2", "ACME-4"]);
  assert.match(s.sentence, /^Run ACME-1 before ACME-3, because ACME-3 and ACME-1 both change refunds\.ts\. ACME-2 and ACME-4 share no files and run together\.$/);
});

test("a person's own order always wins over a suggestion", () => {
  // The person said 1 runs after 3, the other way round from the order.
  const items = [
    it("1", { order: 1, touches: ["api/refunds.ts"], depends_on: [{ item: "3" }] }),
    it("3", { order: 3, touches: ["api/refunds.ts"] }),
  ];
  assert.deepEqual(suggestOrder(items).rules, []);
  // Ordered through another item: still left alone.
  const chain = [
    it("1", { order: 1, touches: ["x.ts"] }),
    it("2", { order: 2, depends_on: [{ item: "1" }] }),
    it("3", { order: 3, touches: ["x.ts"], depends_on: [{ item: "2" }] }),
  ];
  assert.deepEqual(suggestOrder(chain).rules, []);
});

test("suggestions leave done items out and never make a loop", () => {
  const items = [
    it("1", { state: "merged", touches: ["x.ts"] }),
    it("2", { order: 2, touches: ["x.ts"] }),
    it("3", { order: 3, touches: ["x.ts"] }),
    it("4", { order: 4, touches: ["x.ts"] }),
  ];
  const r = suggestOrder(items).rules.map((x) => `${x.after}>${x.item}`);
  assert.deepEqual(r, ["2>3", "3>4"]);
});

test("next up is the first item of step 1 that nobody runs yet", () => {
  const items = [it("1", { order: 1, state: "running" }), it("2", { order: 2 }), it("3", { order: 3, depends_on: [{ item: "1" }] })];
  assert.equal(nextUp(items)?.id, "2");
});

test("inside a step, milestone 1 comes before milestone 2, then the person's order", () => {
  const items = [it("x", { milestone_id: "m2", order: 1 }), it("y", { milestone_id: "m1", order: 2 }), it("z", { milestone_id: "m1", order: 1 })];
  const rank = milestoneRank([{ id: "m1", n: 1 }, { id: "m2", n: 2 }]);
  assert.deepEqual(steps(items, rank)[0].items.map((i) => i.id), ["z", "y", "x"]);
  assert.equal(nextUp(items, rank)?.id, "z");
});

test("pill words: plain, Next up for the next one, Jira's word when someone works it there", () => {
  assert.equal(pillWords(it("1", { state: "waiting" }), false), "Not started");
  assert.equal(pillWords(it("1", { state: "waiting" }), true), "Next up");
  assert.equal(pillWords(it("1", { state: "waiting", tracker_in_progress: "QA" }), true), "QA in Jira");
  assert.equal(pillWords(it("1", { state: "running" }), false), undefined);
  // Someone works it in Jira: it is never next up.
  assert.equal(nextUp([it("1", { tracker_in_progress: "In Progress" }), it("2", { order: 2 })])?.id, "2");
});
