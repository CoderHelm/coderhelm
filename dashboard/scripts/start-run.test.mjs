// Unit tests for the start box's reading of what was typed, and the words of
// an automatic task's trigger.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceOf, ticketIn } from "../src/lib/start-run-words.ts";
import { cronOf, repeatOf, triggerWords } from "../src/lib/auto-task-words.ts";

test("only text that is a ticket and nothing else starts that ticket", () => {
  assert.equal(ticketIn(" https://github.com/fernway/storefront/issues/42 "), "fernway/storefront#42");
  assert.equal(ticketIn("https://github.com/fernway/storefront/issues/42#issuecomment-1"), "fernway/storefront#42");
  assert.equal(ticketIn("fernway/storefront#42"), "fernway/storefront#42");
  assert.equal(ticketIn("https://fernway.atlassian.net/browse/WEB-7?focus=1"), "WEB-7");
  assert.equal(ticketIn("web-7"), "WEB-7");
  for (const t of ["", "Fix WEB-7", "Fix fernway/storefront#42", "https://github.com/fernway/storefront/pull/42", "https://example.com/issues/42"]) assert.equal(ticketIn(t), null, t);
});

test("a repository to pick comes with the likely one first", () => {
  const body = { why: "Two fit.", likely: "fernway/api", candidates: [{ repo: "fernway/web", about: "Shop" }, { repo: "fernway/api" }, {}] };
  assert.deepEqual(choiceOf("choose_repo", body)?.candidates.map((c) => c.repo), ["fernway/api", "fernway/web"]);
  assert.equal(choiceOf("limit", body), null);
  assert.equal(choiceOf("choose_repo", {}), null);
});

test("simple schedules go to a cron line and back; others stay as they are", () => {
  for (const r of [{ every: "day", day: "MON", time: "00:05" }, { every: "weekday", day: "MON", time: "09:00" }, { every: "week", day: "SUN", time: "17:30" }]) assert.deepEqual(repeatOf(cronOf(r)), r);
  assert.deepEqual(repeatOf("30 7 * * 1"), { every: "week", day: "MON", time: "07:30" });
  for (const c of ["*/5 * * * *", "0 9 1 * *", "0 9 * * MON,TUE", "0 9 * * MON-WED", "75 9 * * *"]) assert.equal(repeatOf(c), null, c);
});

test("each trigger reads as a sentence", () => {
  const t = (trigger) => triggerWords({ name: "", text: "", repo: "fernway/web", plan_first: false, cloud: false, per_day: 3, trigger });
  assert.equal(t({ kind: "schedule", cron: "0 13 * * MON", timezone: "America/New_York" }), "Every Monday at 1:00 PM (America/New York)");
  assert.equal(t({ kind: "schedule", cron: "0 9 1 * *", timezone: "UTC" }), "On the schedule 0 9 1 * * in UTC");
  assert.equal(t({ kind: "event", event: "issue_labeled", repo: "", filter: "needs-docs" }), "When an issue in fernway/web gets the label needs-docs");
  assert.equal(t({ kind: "event", event: "pr_merged", repo: "fernway/api", filter: "" }), "When a pull request is merged in fernway/api");
  assert.equal(t({ kind: "webhook" }), "When your own system calls it");
});
