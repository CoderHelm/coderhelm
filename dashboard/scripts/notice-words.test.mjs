// Unit tests for the words of the notice stack above every page and of every
// "N more" control: a count always says what it counts, the stack opens only
// when there is something to open, and a limit says what the reader can do.
// `node --test scripts/notice-words.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMIT_TERM_HINTS, LIMIT_TERMS, limitNextStep, moreWords, shownNotices, stackLabel, stackToggleWords } from "../src/lib/notice-words.ts";

test("a count says what it counts, one or many", () => {
  assert.equal(moreWords(1, "notice"), "1 more notice");
  assert.equal(moreWords(2, "notice"), "2 more notices");
  assert.equal(moreWords(3, "pull request"), "3 more pull requests");
  assert.equal(moreWords(1, "file"), "1 more file");
});

test("the stack's toggle names the waiting notices, and Show fewer once open", () => {
  assert.equal(stackToggleWords(1, false), "1 more notice");
  assert.equal(stackToggleWords(2, false), "2 more notices");
  assert.equal(stackToggleWords(2, true), "Show fewer");
  assert.equal(stackLabel(1), "1 notice");
  assert.equal(stackLabel(3), "3 notices");
});

test("folded, only the first notice shows; open, all of them; a stack of one never opens", () => {
  const three = ["limit", "billing", "site"];
  assert.deepEqual(shownNotices(three, false), { shown: ["limit"], waiting: 2, canOpen: true });
  assert.deepEqual(shownNotices(three, true), { shown: three, waiting: 2, canOpen: true });
  assert.deepEqual(shownNotices(["limit"], true), { shown: ["limit"], waiting: 0, canOpen: false });
  assert.deepEqual(shownNotices([], false), { shown: [], waiting: 0, canOpen: false });
});

test("dismissing one brings up the next and the count follows", () => {
  let items = ["limit", "billing", "site"];
  items = items.filter((id) => id !== "limit");
  const { shown, waiting } = shownNotices(items, false);
  assert.deepEqual(shown, ["billing"]);
  assert.equal(stackToggleWords(waiting, false), "1 more notice");
});

test("token kinds are said in plain words, cached reads with what they are", () => {
  assert.equal(LIMIT_TERMS.cache_read, "cached reads");
  assert.equal(LIMIT_TERMS.new_tokens, "new tokens");
  assert.equal(LIMIT_TERMS.all_tokens, "tokens");
  assert.match(LIMIT_TERM_HINTS.cache_read, /cheapest/);
  assert.equal(LIMIT_TERM_HINTS.all_tokens, undefined);
});

test("a limit says what the reader can do: admins raise it, others ask an admin", () => {
  assert.deepEqual(limitNextStep(true), { sentence: "Raise the limit to keep runs going.", action: "Raise the limit" });
  assert.equal(limitNextStep(false).sentence, "Ask an admin to raise it.");
});
