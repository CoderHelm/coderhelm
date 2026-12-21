// Unit tests for the voyage people pickers: the words each teammate goes
// by, the one ticked row, and open items only when counted.
// `node --test scripts/voyage-people.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentPersonId, firstName, openWords, personLabel, personMatches } from "../src/lib/voyage-people.ts";
import { ownerChoices } from "../src/lib/voyage-hands.ts";

// Invented team: a name, an email only, a GitHub login only, and a record with nothing.
const TEAM = [
  { id: "USER#ana", name: "Ana Ruiz", email: "ana@fernway.example", open: 2, can_be_given: true },
  { id: "USER#leo", name: "", email: "leo@fernway.example", open: 0, can_be_given: true },
  { id: "USER#4242", name: "", login: "sam-dev", can_be_given: true },
  { id: "USER#bare", can_be_given: true },
];

test("every row has words: name, else email, else login, never empty", () => {
  assert.deepEqual(TEAM.map(personLabel), ["Ana Ruiz", "leo@fernway.example", "sam-dev", "A teammate without a name"]);
  assert.equal(personLabel({ name: "   ", email: " ", login: "x-dev" }), "x-dev");
  assert.equal(firstName(TEAM[0]), "Ana");
  assert.equal(firstName(TEAM[1]), "leo@fernway.example");
});

test("Find matches name, email and login", () => {
  assert.ok(personMatches(TEAM[0], "ruiz"));
  assert.ok(personMatches(TEAM[0], "ANA@"));
  assert.ok(personMatches(TEAM[2], "sam"));
  assert.ok(!personMatches(TEAM[1], "sam"));
  assert.ok(personMatches(TEAM[3], ""));
});

test("an item nobody has ticks nobody, however many rows have no name", () => {
  assert.equal(currentPersonId(TEAM, {}), null);
  assert.equal(currentPersonId(TEAM, { assignee: "", assignee_id: "" }), null);
  // Rows the server sent without ids are never ticked either.
  assert.equal(currentPersonId([{ name: "" }, { name: "" }], { assignee: "" }), null);
  assert.equal(currentPersonId([{}, {}], {}), null);
});

test("the assignee's id ticks exactly that member", () => {
  assert.equal(currentPersonId(TEAM, { assignee_id: "USER#4242", assignee: "" }), "USER#4242");
  assert.equal(currentPersonId(TEAM, { assignee_id: "USER#ana", assignee: "Someone Else" }), "USER#ana");
  // An id that left the team ticks nobody, even with a matching name.
  assert.equal(currentPersonId(TEAM, { assignee_id: "USER#gone", assignee: "Ana Ruiz" }), null);
});

test("a Jira assignee (words only) ticks the first member those words name", () => {
  assert.equal(currentPersonId(TEAM, { assignee: "ana ruiz" }), "USER#ana");
  assert.equal(currentPersonId(TEAM, { assignee: "leo@fernway.example" }), "USER#leo");
  assert.equal(currentPersonId(TEAM, { assignee: "sam-dev" }), "USER#4242");
  assert.equal(currentPersonId(TEAM, { assignee: "Outside Contractor" }), null);
});

test("open items only when the server counted them", () => {
  assert.equal(openWords(TEAM[0]), "2 open items");
  assert.equal(openWords({ open: 1 }), "1 open item");
  assert.equal(openWords(TEAM[1]), "No open items");
  assert.equal(openWords(TEAM[2]), "");
  assert.equal(openWords({ open: null }), "");
});

test("the owner list marks one owner, and none for an empty owner", () => {
  const rows = [{ id: "USER#ana", can_be_given: true }, { id: "", can_be_given: true }, { id: "USER#leo", can_be_given: true }];
  assert.deepEqual(ownerChoices(rows, "").map((p) => p.current), [false, false]);
  assert.deepEqual(ownerChoices(rows, "USER#leo").map((p) => [p.id, p.current]), [["USER#ana", false], ["USER#leo", true]]);
});
