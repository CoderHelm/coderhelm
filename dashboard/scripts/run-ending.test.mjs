// Unit tests for how a run ended, in words: one plain sentence, one thing to
// do, whole words, and CoderHelm's own notes kept apart.
// `node --test scripts/run-ending.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { changesNamed, collapseNotes, failedEnding, firstSentence, isInternalNote, mendText, noChangeFinding, tidyNotes, waitsFor, wholeLine, wholeWords } from "../src/lib/run-ending.ts";
import { CI_ERROR, FAILED_PLANNING, OLD_PLAN_ERROR, REVIEW_ERROR } from "../e2e/run-endings-data.ts";

const end = (error, over = {}) => failedEnding({ error, current_pass: "implement", repo: "fernway/storefront", ticket_id: "SHOP-210", pr_number: null, hasPr: false, checks: null, canRetry: true, step: "Implement", ...over });
const INTERNAL_WORDS = /fix_location|checkpoint|continuing in step|time budget|goes on by itself|maintainers|usable plan/;

test("text is never cut in the middle of a word", () => {
  assert.equal(wholeWords("the plan stopped on a change", 14), "the plan…");
  assert.equal(wholeWords("the plan stopped", 9), "the plan…");
  assert.equal(wholeWords("short", 40), "short");
  assert.equal(wholeWords("one, two, three", 10), "one, two…");
  const long = "word ".repeat(100).trim();
  assert.match(firstSentence(long), /word…$/);
  assert.equal(firstSentence("Tests failed: https://x.example/1\nstack"), "Tests failed.");
});

test("an error cut at the server's limit ends on its last whole sentence", () => {
  const cut = `${"The check still fails. ".repeat(30)}`.slice(0, 500);
  assert.equal(cut.length, 500);
  assert.match(mendText(cut), /still fails\.$/);
  assert.match(mendText("x".repeat(3) + " word".repeat(120).slice(0, 497)), /word…$/);
});

test("a line the server cut ends on its last whole phrase", () => {
  const full = "Give CoderHelm the shop's address, a test account with the access, or say that it can skip the check";
  assert.equal(wholeLine("Give CoderHelm the shop's address, a test account with the access, o", full), "Give CoderHelm the shop's address, a test account with the access");
  assert.equal(wholeLine("Set BASE_URL in the repository's test settings", "Set BASE_URL in the repository's test settings. Then retry."), "Set BASE_URL in the repository's test settings");
  assert.equal(wholeLine("Answer the question"), "Answer the question");
});

test("an old planning error says what the ticket waits for, and nothing false", () => {
  const e = end(OLD_PLAN_ERROR, { current_pass: "plan" });
  assert.equal(e.kind, "waits");
  assert.equal(e.title, "This ticket needs pull request #307 first");
  assert.equal(e.next, "Merge pull request #307, then retry this run.");
  assert.deepEqual(e.waits, [{ repo: "fernway/storefront", pr: 307, url: "https://github.com/fernway/storefront/pull/307" }]);
  for (const s of [e.title, e.why, e.next, mendText(OLD_PLAN_ERROR)]) assert.doesNotMatch(s, /goes on by itself|planning ag\b/);
  for (const s of [e.title, e.why, e.next]) assert.doesNotMatch(s, INTERNAL_WORDS);
  assert.match(mendText(OLD_PLAN_ERROR), /only in the open PR #307\.\)\.$/);
});

test("other planning failures", () => {
  assert.equal(end("The repository's default branch couldn't be read.", { current_pass: "plan" }).why, "The repository's default branch couldn't be read.");
  const e = end("CoderHelm couldn't write a usable plan for this ticket: no tasks.", { current_pass: "plan" });
  assert.equal(e.title, "CoderHelm couldn't plan this ticket");
  assert.doesNotMatch(e.why, INTERNAL_WORDS);
  assert.match(end("", { current_pass: "plan" }).why, /without saying why/);
});

test("a failed check is named with what it printed", () => {
  const checks = { items: [{ name: "Lint", state: "failed" }, { name: "Build", state: "passed" }] };
  const e = end(CI_ERROR, { hasPr: true, pr_number: 318, checks });
  assert.equal(e.kind, "ci");
  assert.equal(e.title, "Lint fails on pull request #318");
  assert.match(e.why, /src\/cart\/GiftNote\.tsx 41:9 error 'formatNote' is defined but never used/);
  assert.match(e.why, /CoderHelm tried to fix it once and it still fails\.$/);
  const noisy = "CI is failing on `8c1f22e`: lint, e2e (1 of 3), e2e (all tests). CoderHelm's 1 CI fix round changed no code: each read the failure and found no change to make on this branch. CI is failing: Lint: (node:21) [DEP0001] DeprecationWarning: `url.parse()` is old. / Received 1342. CoderHelm's 1 CI fix round changed no code: ea";
  const quiet = end(noisy, { hasPr: true, pr_number: 318 });
  assert.equal(quiet.title, "3 checks fail on pull request #318");
  assert.equal(quiet.why, "Lint, E2e (1 of 3), E2e (all tests). CoderHelm read the failure and found nothing to change on this branch.");
  assert.equal(end("CI is failing on `8c1f22e`: lint. main is green on these checks.", { hasPr: true, pr_number: 318 }).title, "Lint fails on pull request #318");
  assert.equal(end(CI_ERROR, { hasPr: true, checks: { items: [{ name: "Lint", state: "failed" }, { name: "Build", state: "failed" }] } }).title, "2 checks fail on the pull request");
});

test("a review that still asks for changes, and limits", () => {
  const r = end(REVIEW_ERROR, { hasPr: true, pr_number: 318 });
  assert.equal(r.title, "CoderHelm's review still asks for changes on pull request #318");
  assert.match(r.why, /^The note is saved without a length check.*CoderHelm tried to fix it 3 times\.$/);
  const l = end("The run reached its limit of 4000000 tokens with 3 of 7 planned tasks left. Its work so far is on branch coderhelm/shop-210.");
  assert.equal(l.title, "This run stopped at its token limit");
  assert.equal(l.why, "3 of 7 planned tasks were left. Its work so far is on branch coderhelm/shop-210.");
  assert.equal(end("The run reached its time limit.").title, "This run stopped at its time limit");
});

test("anything else says where it stopped and why; a viewer who can't retry is told who can", () => {
  const e = end("Tests failed: 3 failing", { step: "Test" });
  assert.equal(e.title, "CoderHelm couldn't finish this run");
  assert.equal(e.why, "It stopped during the test step: Tests failed: 3 failing.");
  assert.match(end("boom", { canRetry: false }).next, /^Ask someone with member access/);
});

test("changes named in a text", () => {
  assert.deepEqual(changesNamed("Waiting for SHOP-204 (fernway/orders-api#12) to merge", "fernway/storefront"), [{ ticket: "SHOP-204", repo: "fernway/orders-api", pr: 12, url: "https://github.com/fernway/orders-api/pull/12" }]);
  assert.deepEqual(changesNamed("SHOP-210 reads UTF-8 after #9 and #9", "a/b", "SHOP-210").map((c) => c.pr), [9]);
  assert.deepEqual(waitsFor({ status: "awaiting_change", error: "Waiting for SHOP-204 to merge", ticket_id: "SHOP-210" }), [{ ticket: "SHOP-204" }]);
  assert.deepEqual(waitsFor({ status: "awaiting_change", error: "", repo: "a/b", waiting_change: { ticket: "SHOP-1", pr: 3 } }), [{ ticket: "SHOP-1", pr: 3, repo: "a/b", url: "https://github.com/a/b/pull/3" }]);
  assert.deepEqual(waitsFor({ status: "running", error: "SHOP-204" }), []);
});

test("a cancelled run keeps the plan's finding", () => {
  assert.equal(noChangeFinding({ status: "cancelled", progress_notes: [{ message: "No change needed. It is there since #296.", timestamp: "" }] }), "It is there since #296.");
  assert.equal(noChangeFinding({ status: "cancelled", no_change: { reason: "Done." } }), "Done.");
  assert.equal(noChangeFinding({ status: "cancelled", progress_notes: [] }), null);
  assert.equal(noChangeFinding({ status: "failed", no_change: { reason: "Done." } }), null);
});

test("notes with the same words become one, with a count and the last time", () => {
  const n = (message, timestamp) => ({ message, timestamp });
  assert.deepEqual(collapseNotes([n("A", "1"), n("B", "2"), n("a", "3")]), [{ message: "B", timestamp: "2", count: 1 }, { message: "a", timestamp: "3", count: 2 }]);
  assert.equal(collapseNotes([n("Draft PR created: #318", "1"), n("Draft PR created: #319", "2")]).length, 2);
});

test("the old failed run: its story is short, and CoderHelm's own notes are its details", () => {
  const t = tidyNotes(FAILED_PLANNING.progress_notes, FAILED_PLANNING.error);
  assert.deepEqual(t.notes.map((x) => x.message), ["Plan generated"]);
  assert.equal(t.notes[0].count, 2);
  assert.equal(t.details.filter((x) => /usable plan/.test(x.message)).length, 1);
  assert.equal(t.details.find((x) => /usable plan/.test(x.message)).count, 9);
  assert.equal(t.notes.concat(t.details).reduce((s, x) => s + x.count, 0), FAILED_PLANNING.progress_notes.length);
  for (const x of t.details) assert.doesNotMatch(x.message, /goes on by itself|the spec:|planning ag\b|time budget/);
});

test("what people read is never taken for an internal note", () => {
  for (const m of ["Plan generated", "Security audit passed", "Draft PR created: #318", "Implemented changes across 9 files", "Created branch coderhelm/shop-210 from main"]) assert.equal(isInternalNote(m), false, m);
});
