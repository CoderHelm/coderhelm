// The hand-written release notes on /changelog/: one file per note in
// content/release-notes.d/ (so pull requests that each add a note never
// conflict), then the notes written before that, in
// content/release-notes-older.md. See content/release-notes.d/README.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FRAGMENTS_DIR = path.join(ROOT, 'content/release-notes.d');
export const OLDER_NOTES = path.join(ROOT, 'content/release-notes-older.md');
/** The single file every note used to go in; it must not come back. */
export const OLD_SINGLE_FILE = path.join(ROOT, 'content/release-notes.md');

/** A note's heading: "## November 30, 2026: What changed". */
export const NOTE_HEADING = /^## ([A-Z][a-z]+ \d{1,2}, \d{4})(?: \([^)]*\))?(?:: (.*))?$/;
/** A note's file name: "2026-11-30-what-changed.md". */
export const FRAGMENT_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

/** The release notes without their leading comment, or '' when there are none. */
export function releaseNotes(text) {
  return text.replace(/^\s*<!--[\s\S]*?-->\s*/, '').trim();
}

/** "2026-11-30" as a note heading shows it: "November 30, 2026". */
export const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * Optional keys for the "What's new" email self-hosted installs send
 * (coderhelm-platform: .github/scripts/whats_new.py writes them into each
 * release): each key, and why a value is refused (null when it is fine).
 */
export const EMAIL_KEYS = {
  // A few words for the subject: "Jira epics in Voyages".
  short: (v) => (v.length > 60 ? 'short is a few words, at most 60 characters' : null),
  // What it is about, the email's group: "Voyages", "Your machine".
  area: (v) => (v.length > 40 ? 'area is a name, at most 40 characters' : null),
  // One sentence on what a person can now do.
  summary: (v) => (v.length > 240 ? 'summary is one sentence, at most 240 characters' : null),
  // The page it is on: an app path (/voyages/) or a docs page.
  link: (v) =>
    /^\/(?!\/)[A-Za-z0-9/_.#?=-]*$/.test(v) || /^https:\/\/docs\.coderhelm\.com\/[A-Za-z0-9/_.#?=-]*$/.test(v)
      ? null
      : 'link is an app page such as /voyages/ or a https://docs.coderhelm.com/ page',
  // "no" leaves the note out of the email (a docs picture, an internal fix).
  email: (v) => (v === 'no' ? null : 'email is "no" or left out'),
};

const isRealDay = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

/** A front matter value, without the quotes YAML allows around it. */
function scalar(raw) {
  const v = raw.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return JSON.parse(v);
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/**
 * One note file: { name, date, title, body }, or { name, problems } when the
 * file breaks a rule (each problem a sentence naming the file).
 */
export function parseFragment(name, text) {
  const problems = [];
  const fail = (why) => problems.push(`${name}: ${why}`);
  const named = FRAGMENT_NAME.exec(name);
  if (!named) fail('name it <yyyy-mm-dd>-<slug>.md (lowercase words joined by hyphens)');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) {
    fail('start with front matter: ---, date: <yyyy-mm-dd>, title: <what changed>, ---');
    return { name, problems };
  }
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const kv = /^([a-z]+):\s*(.*)$/.exec(line);
    if (!kv) fail(`front matter line "${line}" is not "key: value"`);
    else if (kv[1] === 'date' || kv[1] === 'title') meta[kv[1]] = scalar(kv[2]);
    else if (EMAIL_KEYS[kv[1]]) {
      const why = EMAIL_KEYS[kv[1]](String(scalar(kv[2])).trim());
      if (why) fail(why);
    } else fail(`unknown front matter key "${kv[1]}" (date, title, and for the What's new email ${Object.keys(EMAIL_KEYS).join(', ')})`);
  }
  const date = String(meta.date ?? '');
  const title = String(meta.title ?? '').trim();
  const body = m[2].replace(/\r\n/g, '\n').trim();
  if (!isRealDay(date)) fail('date must be a real day, <yyyy-mm-dd>');
  else if (named && named[1] !== date) fail(`date ${date} is not the day in the file name (${named[1]})`);
  if (!title) fail('title is empty');
  if (title.includes('\n')) fail('title is one line');
  if (!body) fail('the note has no body');
  for (const line of body.split('\n')) if (NOTE_HEADING.test(line)) fail(`"${line}" would start another note; use ### for a subheading`);
  return problems.length ? { name, problems } : { name, date, title, body };
}

/** Every note file in a folder: { notes (newest day first, then by name), problems }. */
export function readFragments(dir = FRAGMENTS_DIR) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f !== 'README.md').sort() : [];
  const notes = [];
  const problems = [];
  for (const f of files) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) {
      problems.push(`${f}: no folders here, one file per note`);
      continue;
    }
    const n = parseFragment(f, fs.readFileSync(full, 'utf8'));
    if (n.problems) problems.push(...n.problems);
    else notes.push(n);
  }
  notes.sort((a, b) => (a.date === b.date ? (a.name < b.name ? -1 : 1) : a.date < b.date ? 1 : -1));
  return { notes, problems };
}

/** A note file as the "## <date>: <title>" section the changelog reads. */
export const noteSection = (n) => `## ${longDate(n.date)}: ${n.title}\n\n${n.body}`;

/**
 * All the hand-written notes as one Markdown text, newest first: the note
 * files, then the older notes in their own order. Throws on a broken note file.
 */
export function assembleNotes({ dir = FRAGMENTS_DIR, older = OLDER_NOTES } = {}) {
  const { notes, problems } = readFragments(dir);
  if (problems.length) throw new Error(`Release notes in ${dir.startsWith(ROOT) ? path.relative(ROOT, dir) : dir}:\n${problems.join('\n')}`);
  const olderText = fs.existsSync(older) ? releaseNotes(fs.readFileSync(older, 'utf8')) : '';
  return [...notes.map(noteSection), olderText].filter(Boolean).join('\n\n');
}
