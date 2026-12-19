// Unit tests for where a run codes, at the top of the run page: a run in
// CoderHelm's cloud before its coding starts offers the move to the
// assignee's machine and to the machines the viewer may pick, and says the
// move while it is on its way. `node --test scripts/run-where.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { machineChoices, whereWords } from "../src/lib/run-where.ts";

const cloudBeforeCoding = {
  stage: "decided",
  executor: "cloud",
  why: "machine_offline",
  mine: true,
  person_name: "Dana Ortiz",
  machine_os: "macos",
  can_local: true,
  can_cloud: false,
  can_move: true,
  kind: "assigned",
};

test("a cloud run before its coding starts offers the assignee's Mac and the machine list", () => {
  const w = whereWords(cloudBeforeCoding, { viewerOnMac: true });
  assert.equal(w.line, "Runs in CoderHelm's cloud");
  assert.deepEqual(w.action, { to: "local", label: "Run it on my Mac instead" });
  assert.deepEqual(w.pick, { kind: "assigned" });
});

test("nothing to move once the run is done or the server says no", () => {
  assert.equal(whereWords(cloudBeforeCoding, { done: true }).pick, null);
  assert.equal(whereWords(cloudBeforeCoding, { done: true }).action, null);
  const started = { ...cloudBeforeCoding, can_local: false, can_move: false };
  const w = whereWords(started);
  assert.equal(w.action, null);
  assert.equal(w.pick, null);
});

test("a move on its way is said, with who asked, and offers nothing more", () => {
  const w = whereWords({ ...cloudBeforeCoding, can_local: false, can_move: false, moving: { label: "Sam's Mac Studio", by_name: "Dana Ortiz" } });
  assert.equal(w.place, "local");
  assert.equal(w.line, "Moving to Sam's Mac Studio before coding starts");
  assert.equal(w.reason, "Asked by Dana Ortiz; the cloud stops before writing any code");
  assert.equal(w.action, null);
  assert.equal(w.pick, null);
});

test("the machine list is Run on's machines, mine first, never the cloud", () => {
  const r = {
    kind: "assigned",
    can_choose: true,
    default: "cloud",
    default_label: "CoderHelm cloud",
    options: [
      { value: "cloud", label: "CoderHelm cloud", group: "cloud", default: true, disabled: false },
      { value: "machine:sam-studio", label: "Sam's Mac Studio", group: "team", status: "online", default: false, disabled: false },
      { value: "machine:dana-mbp", label: "MacBook Pro", group: "mine", status: "online", default: false, disabled: false },
    ],
  };
  assert.deepEqual(
    machineChoices(r).map((o) => o.value),
    ["machine:dana-mbp", "machine:sam-studio"],
  );
  assert.deepEqual(machineChoices({ ...r, can_choose: false }), []);
  assert.deepEqual(machineChoices(null), []);
});
