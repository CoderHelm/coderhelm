#!/usr/bin/env node
// Release notes are one file per note in content/release-notes.d/, so pull
// requests that each add one never conflict. Fails when:
//   - content/release-notes.md is back (a pull request that still edits it,
//     or a merge that restored it);
//   - a note file breaks the rules in content/release-notes.d/README.md;
//   - a pull request adds a "## <date>: <what>" note to
//     content/release-notes-older.md (fixing a typo there is fine).
// The last needs the base branch: BASE_REF, else GITHUB_BASE_REF (set on
// pull_request runs); on a push to main there is none and it is skipped.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NOTE_HEADING, OLDER_NOTES, OLD_SINGLE_FILE, readFragments } from './lib/release-notes.mjs';

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(DOCS, '..');
const rel = (p) => path.relative(REPO, p).split(path.sep).join('/');
const HOW = 'Add a note as its own file instead: docs/content/release-notes.d/<yyyy-mm-dd>-<slug>.md (see the README.md there).';

/** Note headings a diff adds, from `git diff --unified=0` output. */
export function addedNoteHeadings(diff) {
  return diff
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .filter((l) => NOTE_HEADING.test(l));
}

export function releaseNotesProblems({ base } = {}) {
  const problems = [];
  if (fs.existsSync(OLD_SINGLE_FILE)) problems.push(`${rel(OLD_SINGLE_FILE)} is no longer read. ${HOW}`);
  problems.push(...readFragments().problems.map((p) => `docs/content/release-notes.d/${p}`));
  if (base) {
    const ref = /^[0-9a-f]{7,40}$/.test(base) || base.includes('/') ? base : `origin/${base}`;
    const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const from = git('merge-base', ref, 'HEAD').trim();
    let older = true;
    try { git('cat-file', '-e', `${from}:${rel(OLDER_NOTES)}`); } catch { older = false; }
    // Before the older file existed (the change that made it) there is nothing to compare.
    const diff = older ? git('diff', '--unified=0', from, 'HEAD', '--', rel(OLDER_NOTES)) : '';
    for (const h of addedNoteHeadings(diff)) problems.push(`${rel(OLDER_NOTES)} gets a new note ("${h}"); it holds only the notes written before note files. ${HOW}`);
  }
  return problems;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const base = process.env.BASE_REF || process.env.GITHUB_BASE_REF || '';
  const problems = releaseNotesProblems({ base });
  if (problems.length) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log(`Release notes: ${readFragments().notes.length} note files${base ? `, no new notes in ${rel(OLDER_NOTES)} since ${base}` : ''}.`);
}
