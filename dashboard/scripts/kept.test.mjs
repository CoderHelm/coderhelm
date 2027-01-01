import test from "node:test";
import assert from "node:assert/strict";
import { forgetKept, readKept, writeKept } from "../src/lib/kept.ts";

const MIN = 60_000;

test("a value shown again keeps its age; a newer one starts over", () => {
  const v = [1];
  writeKept("a", v, 0);
  writeKept("a", v, 20 * MIN);
  assert.equal(readKept("a", 31 * MIN), undefined);
  writeKept("a", v, 0);
  writeKept("a", [2], 20 * MIN);
  assert.deepEqual(readKept("a", 31 * MIN), [2]);
});

test("forgets by the start of the key, or everything", () => {
  writeKept("list:plans:[]", 1);
  writeKept("list:plan-templates:[]", 2);
  forgetKept("list:plans:");
  assert.equal(readKept("list:plans:[]"), undefined);
  assert.equal(readKept("list:plan-templates:[]"), 2);
  forgetKept();
  assert.equal(readKept("list:plan-templates:[]"), undefined);
});

test("holds a limited number, the longest unused goes first", () => {
  for (let i = 0; i < 81; i++) writeKept(`k${i}`, i);
  assert.equal(readKept("k0"), undefined);
  assert.equal(readKept("k80"), 80);
});
