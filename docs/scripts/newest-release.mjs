#!/usr/bin/env node
// Prints the tag of the platform's newest published release, chosen exactly
// as the docs build chooses it (lib/releases.mjs), or nothing when there is
// none. deploy.yml's scheduled check compares it with the live changelog.
// Node built-ins only, so it runs without npm ci.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchReleases } from './lib/releases.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { repo } = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform.lock.json'), 'utf8'));
// The newest release by publication is among the hundred created last.
const releases = await fetchReleases(repo, { pages: 1 });
console.log(releases[0]?.name ?? '');
