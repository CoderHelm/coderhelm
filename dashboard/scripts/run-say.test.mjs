// Unit tests for the run page's message box: where a message goes for each
// run status, the line that says it, and the text the gateway takes.
// `node --test scripts/run-say.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_MESSAGE, checkMessage, sayHint, sayRoute } from "../src/lib/run-say.ts";

test("a working run reads it live, a finished one starts a round", () => {
  assert.equal(sayRoute("running"), "live");
  assert.equal(sayRoute("queued"), "live");
  assert.equal(sayRoute("awaiting_ci", 0), "live");
  assert.equal(sayRoute("awaiting_ci", 12), "fix_round");
  assert.equal(sayRoute("completed", 12), "fix_round");
  assert.equal(sayRoute("failed", 0), "retry");
  assert.equal(sayRoute("merged", 12), "retry");
  assert.equal(sayRoute("retried"), "none");
});

test("the hint says what sending does now", () => {
  assert.match(sayHint("running"), /next step/);
  assert.match(sayHint("running"), /Rules and permissions stay/);
  assert.match(sayHint("completed", 318), /pull request #318/);
  assert.match(sayHint("no_change"), /new run/);
});

test("the text is checked as the gateway does", () => {
  assert.deepEqual(checkMessage("  use the helper "), { ok: true, text: "use the helper" });
  assert.equal(checkMessage("   ").ok, false);
  assert.equal(checkMessage("x".repeat(MAX_MESSAGE + 1)).ok, false);
  assert.equal(checkMessage("x".repeat(MAX_MESSAGE)).ok, true);
});
