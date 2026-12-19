import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleNotes, longDate, noteSection, OLDER_NOTES, parseFragment, readFragments, releaseNotes } from './lib/release-notes.mjs';
import { parseNotes } from './import-platform.mjs';
import { addedNoteHeadings, releaseNotesProblems } from './check-release-notes.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OLD_FILE = 'docs/content/release-notes.md';
const OLDER_FILE = 'docs/content/release-notes-older.md';

const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const note = (date, title, body) => `---\ndate: ${date}\ntitle: ${title}\n---\n\n${body}\n`;
/** Git in a throwaway repo: no signing, no hooks, no global identity needed. */
const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=Docs Test', '-c', 'user.email=docs@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

test('with no note files, the notes are exactly the single file they came from', (t) => {
  // The newest version of the single file, and the first commit after it (on
  // the way to HEAD) that wrote the older file: the move, with every note the
  // single file had by then.
  const run = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
  let last = '';
  let moved = '';
  try {
    last = run('log', '-1', '--full-history', '--format=%H', '--diff-filter=AM', 'HEAD', '--', OLD_FILE).trim();
    if (last) moved = run('log', '--ancestry-path', '--full-history', '--reverse', '--format=%H', `${last}..HEAD`, '--', OLDER_FILE).split('\n')[0].trim();
  } catch {}
  if (!last || !moved) return t.skip('no history of the single file (shallow clone)');
  const dir = tmp('notes-older-');
  try {
    const older = path.join(dir, 'older.md');
    fs.writeFileSync(older, run('show', `${moved}:${OLDER_FILE}`));
    fs.mkdirSync(path.join(dir, 'none'));
    assert.equal(assembleNotes({ dir: path.join(dir, 'none'), older }), releaseNotes(run('show', `${last}:${OLD_FILE}`)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('every older note survives as a note file, and reads back the same', () => {
  const before = parseNotes(releaseNotes(fs.readFileSync(OLDER_NOTES, 'utf8')));
  assert.ok(before.length > 0);
  const dir = tmp('notes-roundtrip-');
  try {
    // Numbered so notes of the same day keep the older file's order.
    before.forEach((n, i) => fs.writeFileSync(path.join(dir, `${n.date}-n${String(i).padStart(4, '0')}.md`), note(n.date, n.title, n.body)));
    const after = parseNotes(assembleNotes({ dir, older: path.join(dir, 'missing.md') }));
    assert.deepEqual(after, before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('note files come first, newest day first, same day by file name, then the older notes', () => {
  const dir = tmp('notes-order-');
  const older = path.join(os.tmpdir(), `${path.basename(dir)}-older.md`);
  try {
    fs.writeFileSync(path.join(dir, 'README.md'), '# not a note\n');
    fs.writeFileSync(path.join(dir, '2030-03-02-b-second.md'), note('2030-03-02', 'B second', '- b'));
    fs.writeFileSync(path.join(dir, '2030-03-02-a-first.md'), note('2030-03-02', '"Breaking: A: quoted"', '- a'));
    fs.writeFileSync(path.join(dir, '2030-03-01-older-day.md'), note('2030-03-01', "'It''s older'", '- c\n\n### Detail\n\n- d'));
    fs.writeFileSync(older, '<!--\nfrozen\n-->\n\n## February 1, 2030: From before\n\n- e\n');
    const text = assembleNotes({ dir, older });
    assert.equal(
      text,
      '## March 2, 2030: Breaking: A: quoted\n\n- a\n\n## March 2, 2030: B second\n\n- b\n\n## March 1, 2030: It\'s older\n\n- c\n\n### Detail\n\n- d\n\n## February 1, 2030: From before\n\n- e',
    );
    const notes = parseNotes(text);
    assert.deepEqual(notes.map((n) => [n.date, n.title, n.breaking]), [
      ['2030-03-02', 'Breaking: A: quoted', true],
      ['2030-03-02', 'B second', false],
      ['2030-03-01', "It's older", false],
      ['2030-02-01', 'From before', false],
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(older, { force: true });
  }
});

test('a broken note file is named with what to fix, and the build stops', () => {
  const problems = (name, text) => parseFragment(name, text).problems ?? [];
  assert.deepEqual(problems('2030-03-02-ok.md', note('2030-03-02', 'Fine', '- x')), []);
  assert.match(problems('Faster.md', note('2030-03-02', 'T', '- x')).join(), /name it <yyyy-mm-dd>-<slug>\.md/);
  assert.match(problems('2030-03-02-x.md', '- no front matter\n').join(), /start with front matter/);
  assert.match(problems('2030-03-02-x.md', note('2030-03-03', 'T', '- x')).join(), /is not the day in the file name/);
  assert.match(problems('2030-02-30-x.md', note('2030-02-30', 'T', '- x')).join(), /real day/);
  assert.match(problems('2030-03-02-x.md', note('2030-03-02', '', '- x')).join(), /title is empty/);
  assert.match(problems('2030-03-02-x.md', note('2030-03-02', 'T', '')).join(), /no body/);
  assert.match(problems('2030-03-02-x.md', '---\ndate: 2030-03-02\ntitle: T\nauthor: me\n---\n\n- x\n').join(), /unknown front matter key "author"/);
  assert.match(problems('2030-03-02-x.md', note('2030-03-02', 'T', '- x\n\n## March 1, 2030: sneaky')).join(), /would start another note/);
  // The What's new email's keys: checked, never needed.
  const fm = (extra) => `---\ndate: 2030-03-02\ntitle: T\n${extra}\n---\n\n- x\n`;
  assert.deepEqual(problems('2030-03-02-x.md', fm('short: Faster reviews\narea: Reviews\nsummary: Reviews finish in half the time.\nlink: /reviews/')), []);
  assert.deepEqual(problems('2030-03-02-x.md', fm('link: https://docs.coderhelm.com/reviews/\nemail: no')), []);
  assert.match(problems('2030-03-02-x.md', fm('link: https://example.com/x')).join(), /link is an app page/);
  assert.match(problems('2030-03-02-x.md', fm('link: //example.com/x')).join(), /link is an app page/);
  assert.match(problems('2030-03-02-x.md', fm(`short: ${'word '.repeat(20)}`)).join(), /at most 60/);
  assert.match(problems('2030-03-02-x.md', fm('email: maybe')).join(), /email is "no"/);
  const dir = tmp('notes-broken-');
  try {
    fs.writeFileSync(path.join(dir, 'notes.md'), note('2030-03-02', 'T', '- x'));
    assert.throws(() => assembleNotes({ dir }), /notes\.md: name it/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the repository passes its own check: no single notes file, every note file well formed', () => {
  assert.deepEqual(releaseNotesProblems(), []);
  assert.deepEqual(readFragments().problems, []);
});

test('the check finds a note added to the older file, and lets a typo fix through', () => {
  const diff = [
    `diff --git a/${OLDER_FILE} b/${OLDER_FILE}`,
    `--- a/${OLDER_FILE}`,
    `+++ b/${OLDER_FILE}`,
    '@@ -8,0 +9,4 @@',
    '+## March 2, 2030: Something new',
    '+',
    '+- new',
    '+',
    '@@ -20 +24 @@',
    '-- a tpyo',
    '+- a typo',
  ].join('\n');
  assert.deepEqual(addedNoteHeadings(diff), ['## March 2, 2030: Something new']);
  assert.deepEqual(addedNoteHeadings(diff.split('\n').slice(-3).join('\n')), []);
});

test('two pull requests that each add a note merge without a conflict', () => {
  const dir = tmp('notes-merge-');
  try {
    const notes = path.join(dir, 'docs/content/release-notes.d');
    fs.mkdirSync(notes, { recursive: true });
    fs.writeFileSync(path.join(notes, 'README.md'), '# Notes\n');
    fs.writeFileSync(path.join(dir, 'older.md'), '## February 1, 2030: Before\n\n- old\n');
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    for (const [branch, slug, title] of [['one', 'faster-reviews', 'Faster reviews'], ['two', 'quieter-emails', 'Quieter emails']]) {
      git(dir, 'checkout', '-q', '-b', branch, 'main');
      fs.writeFileSync(path.join(notes, `2030-03-02-${slug}.md`), note('2030-03-02', title, `- ${title}.`));
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', title);
    }
    git(dir, 'checkout', '-q', 'main');
    git(dir, 'merge', '-q', '--no-edit', 'one');
    // The second pull request merges after the first, and also merges main in first: both clean.
    git(dir, 'checkout', '-q', 'two');
    git(dir, 'merge', '-q', '--no-edit', 'main');
    git(dir, 'checkout', '-q', 'main');
    git(dir, 'merge', '-q', '--no-edit', 'two');
    const text = assembleNotes({ dir: notes, older: path.join(dir, 'older.md') });
    assert.equal(parseNotes(text).map((n) => n.title).join(' | '), 'Faster reviews | Quieter emails | Before');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the same two notes written at the top of one file conflict (why notes are files)', () => {
  const dir = tmp('notes-conflict-');
  try {
    fs.writeFileSync(path.join(dir, 'notes.md'), '## February 1, 2030: Before\n\n- old\n');
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    for (const title of ['Faster reviews', 'Quieter emails']) {
      git(dir, 'checkout', '-q', '-b', title.split(' ')[0], 'main');
      fs.writeFileSync(path.join(dir, 'notes.md'), `${noteSection({ date: '2030-03-02', title, body: `- ${title}.` })}\n\n## February 1, 2030: Before\n\n- old\n`);
      git(dir, 'commit', '-q', '-am', title);
    }
    git(dir, 'checkout', '-q', 'main');
    git(dir, 'merge', '-q', '--no-edit', 'Faster');
    assert.throws(() => git(dir, 'merge', '-q', '--no-edit', 'Quieter'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a note heading shows its day in full', () => {
  assert.equal(longDate('2030-03-02'), 'March 2, 2030');
  assert.equal(longDate('2030-12-31'), 'December 31, 2030');
});
