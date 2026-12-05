import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fetchReleases, publishedReleases } from './lib/releases.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));

// GitHub's order: by creation. A stable release promoted from an older beta is
// created after newer betas but published last; a non-version tag and a draft
// sit on top.
const API_ROWS = [
  { tag_name: 'some-app-production', prerelease: false, draft: false, published_at: '2030-03-05T09:00:00Z' },
  { tag_name: 'v1.2.6-beta.20300305', prerelease: true, draft: true, published_at: null },
  { tag_name: 'v1.2.5-beta.20300304', prerelease: true, draft: false, published_at: '2030-03-04T03:00:00Z' },
  { tag_name: 'v1.2.3', prerelease: false, draft: false, published_at: '2030-03-04T08:00:00Z' },
  { tag_name: 'v1.2.4-beta.20300303', prerelease: true, draft: false, published_at: '2030-03-03T09:00:00Z' },
];

test('the newest release is the last one published, by version tag, whatever order GitHub lists them in', () => {
  assert.equal(publishedReleases(API_ROWS)[0].name, 'v1.2.3');
});

test('fetchReleases reads every page and keeps the same order', async (t) => {
  const pages = [Array.from({ length: 100 }, (_, i) => ({ tag_name: `v0.0.${i}-beta.1`, prerelease: true, draft: false, published_at: '2030-01-01T00:00:00Z' })), API_ROWS];
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    asked.push(new URL(url).searchParams.get('page'));
    return { ok: true, json: async () => pages[asked.length - 1] ?? [] };
  });
  const all = await fetchReleases('example/repo');
  assert.deepEqual(asked, ['1', '2']);
  assert.equal(all[0].name, 'v1.2.3');
  assert.equal(all.length, 103);
  asked.length = 0;
  assert.equal((await fetchReleases('example/repo', { pages: 1 }))[0].name, 'v0.0.0-beta.1');
  assert.deepEqual(asked, ['1']);
});

test('fetchReleases fails loudly on a refusal', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
  await assert.rejects(fetchReleases('example/repo'), /403/);
});

test("deploy.yml's scheduled check asks the same code the build uses", () => {
  const workflow = fs.readFileSync(path.join(DIR, '..', '..', '.github/workflows/deploy.yml'), 'utf8');
  assert.match(workflow, /node docs\/scripts\/newest-release\.mjs/);
  assert.doesNotMatch(workflow, /select\(\.draft/, 'no second rule for the newest release in the workflow');
});
