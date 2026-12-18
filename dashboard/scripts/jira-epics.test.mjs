// Unit tests for the team's Jira epics on the Voyages page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { discoveryNote, epicMark, epicMeta, firstTab, issuesText, keepLooking, pageView } from "../src/lib/jira-epics.ts";

const NONE = { active: 0, planning: 0, done: 0, archived: 0 };
const NOW = new Date("2026-12-16T14:05:00Z");

test("the first voyage shows only when there really are none, and never while epics are read", () => {
  assert.equal(pageView(NONE, 0, null), "first");
  assert.equal(pageView(NONE, 0, { state: "none" }), "first");
  assert.equal(pageView(NONE, 0, { state: "off" }), "first");
  assert.equal(pageView(NONE, 0, { state: "ready", found: 0 }), "first", "read, and no open epic");
  assert.equal(pageView(NONE, 0, { state: "reading" }), "reading");
  assert.equal(pageView({ ...NONE, planning: 2 }, 0, { state: "reading" }), "list", "some are in already");
  assert.equal(pageView({ ...NONE, archived: 1 }, 0, null), "list");
});

test("the page opens on Planning when only epics wait there", () => {
  assert.equal(firstTab(NONE), "active");
  assert.equal(firstTab({ ...NONE, planning: 3 }), "planning");
  assert.equal(firstTab({ ...NONE, active: 1, planning: 3 }), "active");
  assert.equal(keepLooking({ state: "reading" }), true);
  assert.equal(keepLooking({ state: "ready" }), false);
  assert.equal(keepLooking(undefined), false);
});

test("the note says more are coming, why a read failed, or how to pick projects", () => {
  assert.equal(discoveryNote({ state: "reading", text: "Reading your Jira epics." }).title, "Reading your Jira epics");
  const f = discoveryNote({ state: "failing", text: "Jira asked CoderHelm to slow down." });
  assert.deepEqual([f.tone, f.text], ["warning", "Jira asked CoderHelm to slow down."]);
  assert.equal(discoveryNote({ state: "no_projects" }).title, "No Jira project picked");
  assert.equal(discoveryNote({ state: "ready" }), null);
  assert.equal(discoveryNote({ state: "off" }), null);
  assert.equal(discoveryNote(null), null);
});

test("an epic line says its status, its issues and when it was read", () => {
  const e = { key: "ENG-142", status: "In Progress", children: 14, last_synced_at: "2026-12-16T13:57:00Z", sync: "in_sync", from_jira: true };
  assert.deepEqual(epicMeta(e, NOW), ["In Progress", "14 issues", "synced 8 min ago"]);
  assert.deepEqual(epicMeta({ ...e, status: "", children: 1, last_synced_at: "" }, NOW), ["1 issue", "not read yet"]);
  assert.equal(issuesText(0), "0 issues");
  assert.deepEqual(epicMark(e), { tone: "accent", text: "Synced with Jira" });
  assert.equal(epicMark({ ...e, sync: "conflict" }).tone, "warn");
  assert.equal(epicMark({ ...e, sync: "failing" }).text, "Jira sync failing");
});
