#!/usr/bin/env node
// What the docs say about plans and billing, published only at billing's
// go-live (content/go-live/README.md). Runs after import-platform.mjs in every
// build. Without NEXT_PUBLIC_PRICING_LIVE it removes the pages it copies and
// changes nothing else; with it, it copies the held pages in, lists them in
// their folder's meta.json, and fills each `{/* go-live:<name> */}` marker.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Held pages: where each goes in content/docs, and the page it follows in the sidebar. */
export const PAGES = [{ file: 'concepts/billing.mdx', after: 'roles' }];

export function live(env = process.env) {
  return ['1', 'true', 'on', 'yes'].includes(String(env.NEXT_PUBLIC_PRICING_LIVE ?? '').trim().toLowerCase());
}

const MARKER = /^\{\/\* go-live:([a-z0-9-]+) \*\/\}$/gm;

/** `text` with each marker line replaced by its insert (or left out when not live). */
export function fillMarkers(text, inserts, on) {
  return text.replace(MARKER, (line, name) => {
    if (!on) return line;
    if (!(name in inserts)) throw new Error(`go-live: no insert named ${name}`);
    return inserts[name].trim();
  });
}

/** A folder's meta.json pages with `slug` listed after `after` (once). */
export function withPage(pages, slug, after) {
  if (pages.includes(slug)) return pages;
  const at = pages.indexOf(after);
  return at < 0 ? [...pages, slug] : [...pages.slice(0, at + 1), slug, ...pages.slice(at + 1)];
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
}

export function run(root = ROOT, on = live()) {
  const docs = path.join(root, 'content/docs');
  const held = path.join(root, 'content/go-live');
  for (const { file, after } of PAGES) {
    const target = path.join(docs, file);
    if (!on) {
      fs.rmSync(target, { force: true });
      continue;
    }
    fs.copyFileSync(path.join(held, 'pages', file), target);
    const metaFile = path.join(path.dirname(target), 'meta.json');
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    meta.pages = withPage(meta.pages, path.basename(file, '.mdx'), after);
    fs.writeFileSync(metaFile, JSON.stringify(meta) + '\n');
  }
  if (!on) return;
  const inserts = Object.fromEntries(
    fs.readdirSync(path.join(held, 'inserts')).map((f) => [path.basename(f, '.mdx'), fs.readFileSync(path.join(held, 'inserts', f), 'utf8')]),
  );
  for (const f of walk(docs).filter((f) => f.endsWith('.mdx'))) {
    const text = fs.readFileSync(f, 'utf8');
    const out = fillMarkers(text, inserts, true);
    if (out !== text) fs.writeFileSync(f, out);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run();
  console.log(live() ? 'go-live: billing docs published' : 'go-live: billing docs held');
}
