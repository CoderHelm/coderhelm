// Unit tests for the words of a voyage synced with a Jira epic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, clashTitle, epicKeyOk, keptLine, syncHeadline, syncMeta } from "../src/lib/epic-sync.ts";

const NOW = new Date("2026-12-16T14:05:00Z");

test("the headline says synced, one-way or can't read", () => {
  assert.deepEqual(syncHeadline({ status: "in_sync", mode: "two_way" }), { tone: "good", text: "Synced with" });
  assert.deepEqual(syncHeadline({ status: "conflict", mode: "two_way", conflicts: [{ field: "summary", key: "ACME-1", at: "" }] }), { tone: "warn", text: "Synced with" });
  assert.deepEqual(syncHeadline({ status: "in_sync", mode: "one_way" }), { tone: "warn", text: "One-way to" });
  assert.deepEqual(syncHeadline({ status: "failing", mode: "two_way" }), { tone: "bad", text: "Can’t read" });
});

test("the meta line: mode, children, the last read", () => {
  assert.equal(syncMeta({ status: "in_sync", mode: "two_way", children: 12, last_synced_at: "2026-12-16T14:02:00Z" }, NOW), "Two-way · 12 child issues · read 3 min ago");
  assert.equal(syncMeta({ status: "failing", mode: "two_way", children: 1, last_synced_at: "2026-12-16T13:47:00Z" }, NOW), "Two-way · 1 child issue · last good read 18 min ago");
  assert.equal(syncMeta({ status: "in_sync", mode: "one_way" }, NOW), "One-way · not read yet");
});

test("a clash's heading and whose value stands", () => {
  const at = "2026-12-16T14:03:00Z";
  assert.equal(clashTitle({ field: "summary", key: "ACME-519", kept: "jira", at }), "ACME-519: the summary changed on both sides");
  assert.equal(clashTitle({ field: "description", key: "ACME-517", kept: "", at }), "ACME-517: the description waits for you");
  assert.equal(clashTitle({ field: "epic_status", key: "ACME-511", kept: "coderhelm", at }), "The epic ACME-511 was closed in Jira");
  assert.equal(clashTitle({ field: "link", key: "ACME-513", kept: "coderhelm", at }), "ACME-513: the order changed in Jira");
  assert.equal(keptLine({ field: "summary", key: "ACME-519", kept: "jira", by: "Sam Lee", at }, NOW), "Jira’s stands (Sam Lee, 2 min ago).");
  assert.equal(keptLine({ field: "status", key: "ACME-519", kept: "coderhelm", by: "Sam Lee", at }, NOW), "CoderHelm’s stands; changed in Jira by Sam Lee, 2 min ago.");
  assert.equal(keptLine({ field: "description", key: "ACME-517", kept: "", at }, NOW), "Nothing is applied until you pick.");
});

test("times and keys", () => {
  assert.equal(ago("2026-12-16T14:04:40Z", NOW), "just now");
  assert.equal(ago("2026-12-16T11:05:00Z", NOW), "3 h ago");
  assert.equal(ago("2026-12-15T14:05:00Z", NOW), "yesterday");
  assert.equal(ago("", NOW), "");
  assert.ok(epicKeyOk(" acme-511 "));
  assert.ok(!epicKeyOk("ACME-0"));
  assert.ok(!epicKeyOk("511"));
});
