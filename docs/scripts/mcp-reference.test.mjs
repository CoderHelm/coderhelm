import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMING, GROUPS, mentionProblems, referenceProblems, renderReference, toolMentions } from './lib/mcp-reference.mjs';

const tool = (name, extra = {}) => ({
  name,
  title: name,
  description: `Does ${name}. More words.`,
  access: 'read',
  scopes: ['runs:read'],
  role: 'viewer',
  role_max: 'viewer',
  role_by_kind: false,
  capabilities: [],
  inputs: [{ name: 'run_id', type: 'string', required: true, description: 'The run.' }],
  ...extra,
});

/** A reference with every grouped tool, except the coming ones. */
function fullRef(drop = []) {
  const coming = new Set(COMING.map((c) => c.name));
  const names = GROUPS.flatMap((g) => g.tools).filter((n) => !coming.has(n) && !drop.includes(n));
  return {
    calls_per_minute: 300,
    run_calls_per_minute: 120,
    scopes: [{ scope: 'runs:read' }],
    tools: names.map((n) => tool(n)),
    run_tools: [{ name: 'report_step', title: 'Report', description: 'Say where a task stands.', inputs: [{ name: 'task_id', type: 'string', required: true }] }],
    run_tools_by_admin_switch: ['db_query'],
  };
}

test('a reference that matches the groups has no problems', () => {
  assert.deepEqual(referenceProblems(fullRef()), []);
});

test('a tool the server added without a group fails', () => {
  const ref = fullRef();
  ref.tools.push(tool('brand_new_tool'));
  const p = referenceProblems(ref);
  assert.equal(p.length, 1);
  assert.match(p[0], /brand_new_tool has no group/);
});

test('a grouped tool the server no longer has fails', () => {
  const p = referenceProblems(fullRef(['list_runs']));
  assert.equal(p.length, 1);
  assert.match(p[0], /list_runs is in the "runs" group but the server has no such tool/);
});

test('a coming tool that shipped must leave COMING', { skip: COMING.length === 0 && 'no tool is coming now' }, () => {
  const ref = fullRef();
  ref.tools.push(tool(COMING[0].name));
  assert.match(referenceProblems(ref).join('\n'), new RegExp(`${COMING[0].name} shipped`));
});

test('no tool is in two groups, and every coming tool has a group', () => {
  const all = GROUPS.flatMap((g) => g.tools);
  assert.equal(new Set(all).size, all.length);
  for (const c of COMING) assert.ok(all.includes(c.name), c.name);
});

test('the page lists every tool with an anchor, marks coming ones, and the run tools', () => {
  const ref = fullRef();
  const page = renderReference(ref, 'a'.repeat(40));
  for (const t of ref.tools) assert.ok(page.includes(`### \`${t.name}\``), t.name);
  for (const c of COMING) assert.ok(page.includes(`**Coming** in [coderhelm-platform#${c.pr}]`), c.name);
  assert.ok(page.includes('[`list_runs`](#list_runs)'));
  assert.ok(page.includes('| `report_step` |'));
  assert.ok(page.includes('`db_query`'));
  assert.ok(page.includes('- **`run_id`** *string, required* The run.'));
  assert.ok(page.includes('generated: true'));
});

test('braces in a description become code, other text is escaped', async () => {
  const { esc } = await import('./lib/mcp-reference.mjs');
  assert.equal(esc('Give history (turns, {role, content}) and <id>.'), 'Give history (turns, `{role, content}`) and \\<id\\>.');
});

test('mentions: plugin prefixes and snake_case code spans, fences skipped', () => {
  const md = 'Call `get_run` and `mcp__plugin_coderhelm_coderhelm__recall`.\n\n```\nnot_this_one\n```\n`plain`';
  assert.deepEqual(
    toolMentions(md).map((m) => m.name),
    ['recall', 'get_run'],
  );
});

test('a page naming a tool that does not exist fails; inputs and allowed words pass', () => {
  const ref = fullRef();
  const md = 'Use `list_runs` with `run_id`, then `report_step`, `db_query` and `ghost_tool`. Also `task_id` and `applies_when`.';
  assert.deepEqual(mentionProblems(md, ref, ['applies_when']), ['ghost_tool']);
  // A plugin prefix must name a real tool, even when the word is an input.
  assert.deepEqual(mentionProblems('`mcp__plugin_coderhelm_coderhelm__run_id`', ref), ['run_id']);
});
