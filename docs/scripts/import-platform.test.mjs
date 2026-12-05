import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSTALL_GUIDE_LINK, UNINSTALL_GUIDE_LINK, importedName, convertGuide, guideLink, guideLinkProblems, selfHostAppPages, guideOrder, releaseNotes, selfHostLead, sitePages, sortByOrder, parseNotes, placeNotes, publishedReleases, releasesFromTags, releaseHeading, renderChangelog, readableDate, newestReleaseProblem } from './import-platform.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const REF = '0123456789abcdef0123456789abcdef01234567';

test('a guide gets frontmatter from its first heading and paragraph, and an edit link to the platform repo', () => {
  const out = convertGuide('# Install on AWS\n\nDeploy CoderHelm into **your** account in one command.\n\n## Steps\n', 'docs/self-host/install.md', REF);
  assert.match(out, /^---\ntitle: "Install on AWS"\ndescription: "Deploy CoderHelm into your account in one command."\neditUrl: "https:\/\/github.com\/CoderHelm\/coderhelm-platform\/blob\/main\/docs\/self-host\/install.md"\nsource: "CoderHelm\/coderhelm-platform\/docs\/self-host\/install.md"\nsourceCommit: "[0-9a-f]{40}"\n---\n\n/);
  assert.ok(!out.includes('# Install on AWS'), 'the H1 becomes the page title, not a second heading');
  assert.match(out, /## Steps/);
});

test('existing frontmatter is kept', () => {
  const out = convertGuide('---\ntitle: Upgrade\ndescription: Move to a new release.\n---\n\nBody.\n', 'docs/self-host/upgrade.md', REF);
  assert.match(out, /title: "Upgrade"/);
  assert.match(out, /description: "Move to a new release."/);
});

test('links inside the guides stay relative; links out of the folder point at GitHub at the pinned commit', () => {
  const out = convertGuide('# A\n\nSee [config](./config.md#keys), [infra](../../infra/README.md) and [site](https://example.com).\n', 'docs/self-host/install.md', REF);
  assert.match(out, /\[config\]\(\.\/config\.md#keys\)/);
  assert.match(out, new RegExp(`\\[infra\\]\\(https://github.com/CoderHelm/coderhelm-platform/blob/${REF}/infra/README.md\\)`));
  assert.match(out, /\[site\]\(https:\/\/example.com\)/);
});

test('guides are listed by their order front matter, the rest by name', () => {
  assert.equal(guideOrder('---\ntitle: A\norder: 3\n---\nBody'), 3);
  assert.equal(guideOrder('# No front matter'), undefined);
  const order = new Map([['quick-start', 1], ['faq', 13], ['requirements', 2]]);
  assert.deepEqual(sortByOrder(['faq', 'zeta', 'quick-start', 'alpha', 'requirements'], order), ['quick-start', 'requirements', 'faq', 'alpha', 'zeta']);
});

test('where a guide comes from is front matter, never a comment in the body (Markdown would print it)', () => {
  const out = convertGuide('# Backups\n\nKeep a copy.\n', 'docs/self-host/backups.md', REF);
  assert.match(out, /\nsource: "CoderHelm\/coderhelm-platform\/docs\/self-host\/backups.md"\n/);
  assert.match(out, new RegExp(`\\nsourceCommit: "${REF}"\\n`));
  const body = out.slice(out.indexOf('\n---\n', 4) + 5);
  assert.ok(!/\{\/\*|<!--/.test(body), `no comment in the body:\n${body}`);
  assert.match(body, /^\nKeep a copy\./);
});

test("the site's own self-host pages follow the install guide in the sidebar", () => {
  const site = sitePages();
  assert.ok(site.includes('aws-account'), 'content/self-host-site/aws-account.mdx is listed');
  assert.deepEqual(selfHostLead(site), ['index', INSTALL_GUIDE_LINK, UNINSTALL_GUIDE_LINK, ...site]);
  // The platform's uninstall guide sits next to the guided page, which keeps /self-host/uninstall/.
  assert.equal(importedName('uninstall'), 'uninstall-details');
  assert.equal(importedName('faq'), 'faq');
});

test('release notes lose their leading comment and keep every release heading', () => {
  assert.equal(releaseNotes('<!--\nhow to write these\n-->\n\n## Nov 15: A\n\n- one\n'), '## Nov 15: A\n\n- one');
  assert.equal(releaseNotes(''), '');
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content/release-notes.md');
  const notes = releaseNotes(fs.readFileSync(file, 'utf8'));
  assert.ok(!notes.includes('<!--'), 'no HTML comment reaches the MDX page');
  assert.match(notes, /^## /, 'the notes start with a release heading');
  assert.ok(!/[<>{}]/.test(notes.replace(/`[^`]*`/g, '')), 'no raw MDX syntax outside code');
});

const R = 'https://github.com/CoderHelm/coderhelm-platform';
const ROWS = [
  { tag_name: 'v1.2.3', prerelease: false, draft: false, published_at: '2030-03-02T08:00:00Z', body: 'Self-host release v1.2.3: the beta v1.2.3-beta.20300301 (main at abc), promoted on evidence.' },
  { tag_name: 'v1.2.4-beta.20300303', prerelease: true, draft: false, published_at: '2030-03-03T09:00:00Z', body: 'Beta.' },
  { tag_name: 'v1.2.5-beta.20300304', prerelease: true, draft: true, published_at: null },
  { tag_name: 'some-app-production', prerelease: false, draft: false, published_at: '2030-03-04T09:00:00Z' },
  { tag_name: 'v1.2.3-beta.20300301', prerelease: true, draft: false, published_at: '2030-03-01T09:00:00Z' },
  { tag_name: 'v1.2.2-beta.20300101', prerelease: true, draft: false, published_at: '2030-01-01T09:00:00Z' },
];

test('release notes become entries with ISO dates; a note that needs action is marked breaking', () => {
  const notes = parseNotes([
    '## March 3, 2030: Breaking: the old setting is gone',
    '',
    '- moved ([coderhelm-platform #41](https://github.com/CoderHelm/coderhelm-platform/pull/41))',
    '',
    '### Details',
    '',
    '## March 1, 2030 (evening): quiet runs',
    '',
    '- two',
  ].join('\n'));
  assert.deepEqual(notes.map((n) => [n.date, n.title, n.pr, n.breaking]), [
    ['2030-03-03', 'Breaking: the old setting is gone', 41, true],
    ['2030-03-01', 'Quiet runs', null, false],
  ]);
  assert.match(notes[0].body, /^#### Details$/m, "a note's own subheading sits under its title");
});

test('every published release is listed, beta and stable, newest first; drafts and other tags are not', () => {
  const all = publishedReleases(ROWS);
  assert.deepEqual(all.map((r) => [r.name, r.date, r.channel, r.promotes]), [
    ['v1.2.4-beta.20300303', '2030-03-03', 'beta', null],
    ['v1.2.3', '2030-03-02', 'stable', 'v1.2.3-beta.20300301'],
    ['v1.2.3-beta.20300301', '2030-03-01', 'beta', null],
    ['v1.2.2-beta.20300101', '2030-01-01', 'beta', null],
  ]);
  assert.deepEqual(publishedReleases(ROWS, Date.parse('2030-02-01T00:00:00Z')).map((r) => r.name), ['v1.2.4-beta.20300303', 'v1.2.3', 'v1.2.3-beta.20300301']);
});

test('the git tags fallback lists the same kinds of releases', () => {
  const tags = [
    { name: 'v1.2.3', date: '2030-03-02' },
    { name: 'v1.2.4-beta.20300303', date: '2030-03-03' },
    { name: 'nightly', date: '2030-03-04' },
  ];
  assert.deepEqual(releasesFromTags(tags).map((r) => [r.name, r.channel]), [['v1.2.4-beta.20300303', 'beta'], ['v1.2.3', 'stable']]);
});

test('each release has one heading: version, channel and a readable day, linked to GitHub, anchored at its tag', () => {
  const releases = publishedReleases(ROWS);
  assert.equal(readableDate('2030-03-03'), 'Mar 3, 2030');
  assert.equal(releaseHeading(releases[0]), `## [v1.2.4 (beta) · Mar 3, 2030](${R}/releases/tag/v1.2.4-beta.20300303) [#v1.2.4-beta.20300303]`);
  assert.equal(releaseHeading(releases[1]), `## [v1.2.3 (stable) · Mar 2, 2030](${R}/releases/tag/v1.2.3) [#v1.2.3]`);
  const text = renderChangelog({ releases });
  const headings = text.split('\n').filter((l) => l.startsWith('## '));
  assert.deepEqual(headings, releases.map(releaseHeading), 'one heading per release, newest first');
  // The stable release names the beta it promotes, by its anchor.
  assert.match(text, /Promotes the beta \[v1\.2\.3 \(beta\) · Mar 1, 2030\]\(#v1\.2\.3-beta\.20300301\) to stable/);
});

test('notes go under the release that shipped them, breaking ones first; pull requests follow, breaking first', () => {
  const releases = publishedReleases(ROWS);
  const notes = parseNotes([
    '## March 9, 2030: next',
    '',
    '- not out yet',
    '',
    '## March 3, 2030: small',
    '',
    '- small',
    '',
    '## February 20, 2030: Breaking: renamed',
    '',
    '- ([coderhelm-platform #41](https://github.com/CoderHelm/coderhelm-platform/pull/41))',
    '',
    '## February 10, 2030: by day',
    '',
    '- by day',
  ].join('\n'));
  const placed = placeNotes(notes, releases, new Map([[41, 'v1.2.4-beta.20300303']]));
  assert.deepEqual(placed.unreleased.map((n) => n.title), ['Next']);
  assert.deepEqual(placed.byRelease.get('v1.2.4-beta.20300303').map((n) => n.title), ['Small', 'Breaking: renamed']);
  assert.deepEqual(placed.byRelease.get('v1.2.3-beta.20300301').map((n) => n.title), ['By day']);
  const prs = new Map([['v1.2.4-beta.20300303', [{ title: 'Faster reviews', number: 7 }, { title: 'Breaking: drop the old route', number: 8 }]]]);
  const text = renderChangelog({ releases, prs, placed });
  const entry = text.slice(text.indexOf('[#v1.2.4-beta.20300303]'), text.indexOf('[#v1.2.3]'));
  assert.ok(entry.indexOf('### Breaking: renamed') < entry.indexOf('### Small'), 'breaking note first');
  assert.ok(entry.indexOf('drop the old route') < entry.indexOf('Faster reviews'), 'breaking pull request first');
  assert.ok(text.indexOf('[#unreleased]') < text.indexOf('[#v1.2.4-beta.20300303]'), 'unreleased notes on top');
});

test('the real notes file: every note lands in a release, and each version has exactly one heading', () => {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content/release-notes.md');
  const notes = parseNotes(releaseNotes(fs.readFileSync(file, 'utf8')));
  assert.ok(notes.length > 0);
  for (const n of notes) assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/, `note date: ${n.title}`);
  // Invented releases, one on each day a note names, newest first.
  const days = [...new Set(notes.map((n) => n.date))].sort().reverse();
  const releases = publishedReleases(days.map((d, i) => ({ tag_name: `v9.0.${days.length - i}-beta.1`, prerelease: true, draft: false, published_at: `${d}T23:00:00Z` })));
  const placed = placeNotes(notes, releases);
  assert.equal(placed.unreleased.length, 0);
  const text = renderChangelog({ releases, placed });
  const headings = text.split('\n').filter((l) => l.startsWith('## '));
  assert.equal(headings.length, releases.length);
  assert.equal(new Set(headings).size, headings.length, 'each version has one heading');
  const anchors = headings.map((h) => h.match(/\[#([^\]]+)\]$/)?.[1]);
  assert.equal(new Set(anchors).size, anchors.length, 'each version has its own anchor');
  for (const h of headings) assert.match(h, /^## \[v\d+\.\d+\.\d+ \((beta|stable)\) · [A-Z][a-z]{2} \d{1,2}, \d{4}\]\(https:\/\/github\.com\/[^)]+\/releases\/tag\/[^)]+\) \[#v[^\]]+\]$/, `version heading: ${h}`);
});

test('the build refuses a changelog that leaves out the newest published release', () => {
  const releases = publishedReleases(ROWS);
  assert.equal(newestReleaseProblem(renderChangelog({ releases }), releases), null);
  // A filter that drops the beta builds again is caught.
  const stableOnly = renderChangelog({ releases: releases.filter((r) => r.channel === 'stable') });
  assert.match(newestReleaseProblem(stableOnly, releases), /v1\.2\.4-beta\.20300303/);
  assert.equal(newestReleaseProblem('', []), null);
});

test('links to a renamed guide follow the rename: to its heading on the imported page, else to the app page that kept the address', () => {
  const out = convertGuide('# A\n\nSee [keep](./uninstall.md#keep-the-data), [remove](./uninstall.md) and [faq](./faq.md).\n', 'docs/self-host/backups.md', REF);
  assert.match(out, /\[keep\]\(\.\/uninstall-details\.md#keep-the-data\)/);
  assert.match(out, /\[remove\]\(\/self-host\/uninstall\/\)/);
  assert.match(out, /\[faq\]\(\.\/faq\.md\)/);
  // Every rename is followed, not only today's one.
  for (const [from, to] of Object.entries({ uninstall: 'uninstall-details' })) {
    assert.equal(guideLink('', `${from}.md`, 'x'), `./${to}.md#x`);
    assert.equal(guideLink('', `${from}.md`), `/self-host/${from}/`);
  }
});

test('a bare link to another guide gains ./ so the docs resolve it to the page', () => {
  const out = convertGuide('# A\n\nSee [security](security.md#the-reader-update) and [bedrock](bedrock.md).\n', 'docs/self-host/integrations.md', REF);
  assert.match(out, /\[security\]\(\.\/security\.md#the-reader-update\)/);
  assert.match(out, /\[bedrock\]\(\.\/bedrock\.md\)/);
  assert.equal(guideLink('sub', 'faq.md'), '../faq.md');
  assert.equal(guideLink('sub', 'sub/b.md'), './b.md');
});

test('the import fails on a link to a renamed, missing or bare page, and passes once each is fixed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'self-host-'));
  try {
    fs.writeFileSync(path.join(dir, 'faq.md'), 'x');
    fs.writeFileSync(path.join(dir, 'uninstall-details.md'), 'x');
    // What the import wrote before renames were followed: each of these was a 404 on the site.
    fs.writeFileSync(path.join(dir, 'backups.md'), 'See [a](./uninstall.md#keep), [b](security.md), [c](./gone.md) and [d](/self-host/nowhere/).\n');
    assert.deepEqual(guideLinkProblems(dir, ['install', 'uninstall']), [
      'backups.md: ./uninstall.md#keep',
      'backups.md: security.md',
      'backups.md: ./gone.md',
      'backups.md: /self-host/nowhere/',
    ]);
    fs.writeFileSync(path.join(dir, 'backups.md'), 'See [a](./uninstall-details.md#keep), [b](./faq.md), [c](/self-host/uninstall/), [d](/self-host/faq/) and [e](https://example.com).\n\n```\n[not a link](./gone.md)\n```\n');
    assert.deepEqual(guideLinkProblems(dir, ['install', 'uninstall']), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the app pages a guide may link to are the folders under app/self-host', () => {
  const pages = selfHostAppPages();
  assert.ok(pages.includes('install') && pages.includes('uninstall'), pages.join(','));
  for (const name of Object.keys({ uninstall: 1 })) assert.ok(pages.includes(name), `the renamed guide ${name} has an app page`);
});

test('check:links reports a link the docs left relative', async () => {
  const { isUnresolvedRelative } = await import('./lib/out.mjs');
  for (const href of ['./uninstall.md', './uninstall.md#keep', 'security.md', '../faq.md']) assert.ok(isUnresolvedRelative(href), href);
  for (const href of ['/self-host/faq/', '#top', 'https://example.com', 'mailto:a@example.com', '?q=1']) assert.ok(!isUnresolvedRelative(href), href);
});
