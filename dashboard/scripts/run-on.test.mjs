// Unit tests for "Run on", the choice of where a fix runs on the button
// that starts it: the default, the button's words, what is sent, and the
// menu's groups and notes. `node --test scripts/run-on.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buttonWords, defaultHint, forYouFixKind, groupsOf, initialChoice, labelOf, optionNote, startedWords, statusDot, whereToSend } from "../src/lib/run-on.ts";

const cloud = { value: "cloud", label: "CoderHelm cloud", group: "cloud", default: true, disabled: false };
const mine = { value: "machine:dana-mbp", label: "MacBook Pro", group: "mine", machine_name: "MacBook Pro", person_name: "Dana Reyes", status: "online", default: false, disabled: false };
const sam = { value: "machine:sam-studio", label: "Sam's Mac Studio", group: "team", machine_name: "Mac Studio", person_name: "Sam Lee", status: "busy", default: false, disabled: false };
const robin = {
  value: "machine:robin-air",
  label: "Robin's MacBook Air",
  group: "team",
  status: "offline",
  default: false,
  disabled: true,
  why: "Robin hasn't allowed security fixes on this MacBook Air",
};
const admin = { kind: "security", can_choose: true, default: "cloud", default_label: "CoderHelm cloud", options: [cloud, mine, sam, robin] };

test("the button starts on the team's default and says where", () => {
  assert.equal(initialChoice(admin), "cloud");
  assert.equal(buttonWords("Fix", admin, "cloud"), "Fix on CoderHelm cloud");
  assert.equal(buttonWords("Fix", admin, "machine:sam-studio", 5), "Fix 5 on Sam's Mac Studio");
  assert.equal(buttonWords("Fix", null, null), "Fix");
});

test("a default that can't be picked starts on the first one that can", () => {
  const r = { ...admin, default: "machine:robin-air", default_label: "Robin's MacBook Air", options: [{ ...cloud, default: false }, { ...robin, default: true }] };
  assert.equal(initialChoice(r), "cloud");
  assert.equal(initialChoice(null), null);
});

test("the team's default is not sent: the server decides it then", () => {
  assert.equal(whereToSend(admin, "cloud"), undefined);
  assert.equal(whereToSend(admin, "machine:sam-studio"), "machine:sam-studio");
  assert.equal(whereToSend({ ...admin, can_choose: false }, "machine:sam-studio"), undefined);
  assert.equal(whereToSend(null, "cloud"), undefined);
});

test("the menu groups the cloud, my machines and team machines, leaving empty groups out", () => {
  assert.deepEqual(groupsOf(admin).map((g) => [g.label, g.options.length]), [["CoderHelm cloud", 1], ["My machines", 1], ["Team machines", 2]]);
  assert.deepEqual(groupsOf({ ...admin, options: [cloud] }).map((g) => g.group), ["cloud"]);
});

test("an option says its status and, when it can't be picked, why", () => {
  assert.equal(optionNote(robin), "Offline. Robin hasn't allowed security fixes on this MacBook Air");
  assert.equal(optionNote(sam), "Busy");
  assert.equal(optionNote({ ...mine, status: "paused" }), "Paused. Runs in CoderHelm cloud if it can't take it then");
  assert.equal(optionNote(cloud), "");
  assert.equal(statusDot("online"), "bg-good-solid");
  assert.equal(statusDot("offline"), "bg-bad-solid");
});

test("someone who can't choose sees the default only", () => {
  const member = { kind: "security", can_choose: false, default: "machine:sam-studio", default_label: "Sam's Mac Studio", options: [{ ...sam, default: true }] };
  assert.equal(defaultHint(member), "Runs on Sam's Mac Studio (team default)");
  assert.equal(labelOf(member, initialChoice(member)), "Sam's Mac Studio");
});

test("the line after it started says where it went", () => {
  assert.equal(startedWords("Fix", admin, "machine:sam-studio"), "Fix started on Sam's Mac Studio.");
  assert.equal(startedWords("Fix", null, null), "Fix started.");
});

test("For you fixes read as their kind of work", () => {
  assert.equal(forYouFixKind("main_red"), "alert");
  assert.equal(forYouFixKind("checks_failing"), "ci_and_review");
  assert.equal(forYouFixKind("review_requested"), null);
});

test("a CI fix's default, where the run started, is never sent", () => {
  const ci = { kind: "ci_and_review", can_choose: true, default: "assignee", default_label: "Where the run started", options: [{ value: "assignee", label: "Where the run started", group: "cloud", default: true, disabled: false }, sam] };
  assert.equal(initialChoice(ci), "assignee");
  assert.equal(whereToSend(ci, "assignee"), undefined);
  assert.equal(buttonWords("Ask CoderHelm to fix", ci, "assignee"), "Ask CoderHelm to fix");
});

test("my own machine that only lacks my consent: the action's words and what it saves", async () => {
  const { allowWords, withConsent, deviceOf } = await import("../src/lib/run-on.ts");
  assert.equal(allowWords("alert"), "Allow alerts here");
  assert.equal(allowWords("security"), "Allow security fixes here");
  assert.deepEqual(withConsent({ "dana-mbp": ["alert"] }, "dana-desk", "security"), { "dana-mbp": ["alert"], "dana-desk": ["security"] });
  assert.deepEqual(withConsent({ "dana-desk": ["security"] }, "dana-desk", "security"), { "dana-desk": ["security"] });
  assert.deepEqual(withConsent(undefined, "dana-desk", "alert"), { "dana-desk": ["alert"] });
  assert.equal(deviceOf("machine:dana-desk"), "dana-desk");
  assert.equal(deviceOf("cloud"), null);
});
