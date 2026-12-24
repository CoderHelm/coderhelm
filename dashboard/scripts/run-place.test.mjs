import assert from "node:assert/strict";
import { test } from "node:test";
import { placeWords, runningParts, whereValue } from "../src/lib/run-place.ts";

const local = { place: "local", step: "coding", person_name: "Dana Ortiz", machine_os: "macos" };
const label = (p) => placeWords(p)?.label ?? null;

test("nothing is said when no place is sent", () => {
  assert.equal(placeWords(null), null);
  assert.equal(placeWords(undefined), null);
  assert.equal(placeWords({ place: "moon", step: "coding" }), null);
});

test("the viewer's machine is theirs, a teammate's has their name", () => {
  assert.equal(label({ ...local, mine: true }), "Your Mac");
  assert.equal(label(local), "Dana's Mac");
  assert.equal(label({ place: "local", step: "coding", mine: true, person_name: "dana-codes" }), "Your machine");
});

test("only a Mac is called a Mac", () => {
  assert.equal(label({ ...local, machine_os: "linux", mine: true }), "Your Linux machine");
  assert.equal(label({ ...local, machine_os: "wsl" }), "Dana's Windows machine");
  assert.equal(label({ ...local, machine_os: "other" }), "Dana's machine");
  assert.equal(label({ place: "local", step: "coding" }), "A machine");
});

test("a run that waits for a machine says so", () => {
  const w = placeWords({ ...local, mine: true, waits: true, machine_name: "Dana's desk" });
  assert.equal(w.label, "Waiting for your Mac");
  assert.equal(w.title, "Waiting for your Mac (Dana's desk), which is off or offline");
});

test("the hover says the step, and where a moved run started", () => {
  const title = (p) => placeWords(p).title;
  assert.equal(title({ ...local, step: "done" }), "Its code was written on Dana's Mac");
  assert.equal(title({ ...local, step: "planning", mine: true }), "Being planned on your Mac");
  assert.equal(title({ ...local, place: "cloud", step: "checking" }), "Written on Dana's Mac, now being checked in CoderHelm's cloud");
  assert.equal(title({ ...local, place: "cloud", moved_from: "local", mine: true }), "Started on your Mac, then moved to CoderHelm's cloud");
  assert.equal(title({ ...local, moved_from: "cloud", mine: true }), "Runs on your Mac. It started in CoderHelm's cloud");
  assert.equal(title({ place: "cloud", step: "done" }), "Ran in CoderHelm's cloud");
});

test("the running line counts each place, and says nothing when nothing runs", () => {
  const texts = (r) => runningParts({ mine: 0, local: 0, cloud: 0, waiting: 0, waiting_mine: 0, macs: true, my_macs: true, ...r }).map((p) => p.text);
  assert.deepEqual(texts({}), []);
  assert.deepEqual(runningParts(null), []);
  assert.deepEqual(texts({ mine: 2, local: 2, cloud: 1 }), ["2 on your Mac", "1 in the cloud"]);
  assert.deepEqual(texts({ mine: 2, local: 3 }), ["3 on Macs (2 on yours)"]);
  assert.deepEqual(texts({ local: 3, macs: false }), ["3 on machines"]);
  // A teammate on Linux doesn't change what yours is called.
  assert.deepEqual(texts({ mine: 1, local: 1, macs: false }), ["1 on your Mac"]);
  assert.deepEqual(texts({ mine: 1, local: 1, macs: false, my_macs: false }), ["1 on your machine"]);
  assert.deepEqual(texts({ waiting: 1, waiting_mine: 1 }), ["1 waiting for your Mac"]);
  assert.deepEqual(texts({ waiting: 2, waiting_mine: 1 }), ["2 waiting for a Mac"]);
});

test("an unknown place in the address filters nothing", () => {
  assert.equal(whereValue("local"), "local");
  assert.equal(whereValue("cloud"), "cloud");
  assert.equal(whereValue("moon"), "");
});
