// Unit tests for a run's tokens by where they were used (src/lib/run-usage.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { usageSides } from "../src/lib/run-usage.ts";

const none = { tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0 };
const cloud = { tokens_in: 9000, tokens_out: 1000, cache_read_tokens: 40000, cache_write_tokens: 2000 };
const dana = { first: "Dana", mine: false };
const plan = { input_tokens: 20000, cache_read_tokens: 300000, output_tokens: 10000, total_tokens: 330000, split: true, steps: [
  { round: 0, kind: "plan", input_tokens: 5000, cache_read_tokens: 60000, output_tokens: 2000, total_tokens: 67000, split: true },
  { round: 1, kind: "initial", input_tokens: 15000, cache_read_tokens: 240000, output_tokens: 8000, total_tokens: 263000, split: true },
] };

test("two sides, never one sum, and only the cloud's counts", () => {
  const [a, b, ...rest] = usageSides({ cloud, usage: { claude_plan: plan }, person: { first: "Dana", mine: true } });
  assert.equal(rest.length, 0);
  assert.deepEqual([a.label, a.total, a.cached], ["On your Claude plan", 330000, 300000]);
  assert.match(a.counts, /never counts/);
  assert.deepEqual(a.steps, [{ label: "Plan", value: 67000 }, { label: "Code", value: 263000 }]);
  assert.deepEqual([b.label, b.total, b.cached], ["CoderHelm cloud", 52000, 40000]);
  assert.match(b.counts, /^Counts toward/);
  assert.equal(b.parts.reduce((n, p) => n + p.value, 0), b.total);
  assert.equal(a.parts.reduce((n, p) => n + p.value, 0), a.total);
});

test("a teammate reads whose plan it is", () => {
  const [a] = usageSides({ cloud: none, usage: { claude_plan: plan }, person: dana });
  assert.equal(a.label, "On Dana's Claude plan");
  assert.match(a.counts, /on their own machine/);
});

test("a side at zero is left out", () => {
  assert.deepEqual(usageSides({ cloud: none }), []);
  assert.deepEqual(usageSides({ cloud }).map((s) => s.place), ["cloud"]);
  assert.deepEqual(usageSides({ cloud: none, tokensLocal: 12000 }).map((s) => s.place), ["local"]);
});

test("a machine that didn't tell cache reads apart shows no cached figure", () => {
  const [a] = usageSides({ cloud: none, usage: { claude_plan: { ...plan, split: false, input_tokens: 320000, cache_read_tokens: 0 } } });
  assert.equal(a.cached, null);
  assert.deepEqual(a.parts, [{ label: "Input, cache included", value: 320000 }, { label: "Output", value: 10000 }]);
  assert.equal(usageSides({ cloud: none, tokensLocal: 12000 })[0].cached, null);
});
