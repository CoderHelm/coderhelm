import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fillMarkers, live, run, withPage } from './go-live.mjs';

test('the flag is on only for a yes', () => {
  assert.equal(live({}), false);
  assert.equal(live({ NEXT_PUBLIC_PRICING_LIVE: '' }), false);
  assert.equal(live({ NEXT_PUBLIC_PRICING_LIVE: '0' }), false);
  assert.equal(live({ NEXT_PUBLIC_PRICING_LIVE: '1' }), true);
  assert.equal(live({ NEXT_PUBLIC_PRICING_LIVE: 'true' }), true);
});

test('markers stay as they are until live, then become their insert', () => {
  const page = 'a\n{/* go-live:x */}\nb\n';
  assert.equal(fillMarkers(page, { x: '## X\n' }, false), page);
  assert.equal(fillMarkers(page, { x: '## X\n' }, true), 'a\n## X\nb\n');
  assert.throws(() => fillMarkers(page, {}, true), /no insert named x/);
});

test('a page is listed once, after the one it follows', () => {
  assert.deepEqual(withPage(['a', 'roles', 'z'], 'billing', 'roles'), ['a', 'roles', 'billing', 'z']);
  assert.deepEqual(withPage(['a', 'roles', 'billing'], 'billing', 'roles'), ['a', 'roles', 'billing']);
  assert.deepEqual(withPage(['a'], 'billing', 'roles'), ['a', 'billing']);
});

test('off: nothing published; on: page, sidebar and inserts', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-'));
  const w = (p, s) => {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), s);
  };
  w('content/docs/concepts/meta.json', JSON.stringify({ title: 'Concepts', pages: ['index', 'roles', 'settings'] }));
  w('content/docs/concepts/roles.mdx', '# Roles\n{/* go-live:billing-role */}\n## Invites\n');
  w('content/go-live/pages/concepts/billing.mdx', '# Billing\n');
  w('content/go-live/inserts/billing-role.mdx', '## Billing\n');
  w('content/docs/concepts/billing.mdx', 'left from a live build');

  run(root, false);
  assert.equal(fs.existsSync(path.join(root, 'content/docs/concepts/billing.mdx')), false);
  assert.match(fs.readFileSync(path.join(root, 'content/docs/concepts/roles.mdx'), 'utf8'), /go-live:billing-role/);

  run(root, true);
  assert.equal(fs.readFileSync(path.join(root, 'content/docs/concepts/billing.mdx'), 'utf8'), '# Billing\n');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'content/docs/concepts/meta.json'), 'utf8')).pages, ['index', 'roles', 'billing', 'settings']);
  assert.equal(fs.readFileSync(path.join(root, 'content/docs/concepts/roles.mdx'), 'utf8'), '# Roles\n## Billing\n## Invites\n');
  fs.rmSync(root, { recursive: true, force: true });
});

test('the held pages and inserts exist, and every marker has an insert', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const inserts = fs.readdirSync(path.join(root, 'content/go-live/inserts')).map((f) => path.basename(f, '.mdx'));
  for (const f of ['concepts/roles.mdx', 'concepts/token-limits.mdx']) {
    const names = [...fs.readFileSync(path.join(root, 'content/docs', f), 'utf8').matchAll(/\{\/\* go-live:([a-z0-9-]+) \*\/\}/g)].map((m) => m[1]);
    assert.ok(names.length > 0, f);
    for (const n of names) assert.ok(inserts.includes(n), `${f}: ${n}`);
  }
  assert.ok(fs.existsSync(path.join(root, 'content/go-live/pages/concepts/billing.mdx')));
});
