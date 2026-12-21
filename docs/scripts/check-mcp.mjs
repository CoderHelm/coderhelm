#!/usr/bin/env node
// Fails when the docs or the Claude Code plugin name an MCP tool the server
// doesn't have. Reads .generated/mcp-tools.json, which `npm run
// prepare-content` copies from coderhelm-platform at the pinned commit (the
// server's own tool registry). The build itself fails when a tool the server
// lists has no place in the reference (scripts/lib/mcp-reference.mjs).
//
// Checked: the pages under content/docs/mcp/ (the generated reference
// excepted), every other page that names MCP tools, and the plugin's
// README, skills and helpers in ../plugins/coderhelm/. On those, a
// `snake_case` word in inline code is read as a tool unless it is a tool's
// input or one of its values, or on scripts/mcp-names-allow.json with why.
// A plugin tool name (mcp__plugin_coderhelm_coderhelm__<tool>) is always a tool.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { knownNames, mentionProblems, toolMentions } from './lib/mcp-reference.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = path.join(ROOT, '.generated/mcp-tools.json');
const ALLOW = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/mcp-names-allow.json'), 'utf8'));
// Written at build time (see .gitignore).
const GENERATED = ['self-host/', 'changelog.mdx', 'plugins/manifest-reference.mdx', 'mcp/reference.mdx'];

if (!fs.existsSync(REF)) {
  console.error('No .generated/mcp-tools.json: run `npm run prepare-content` first.');
  process.exit(1);
}
const ref = JSON.parse(fs.readFileSync(REF, 'utf8'));

function files(dir, keep) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p, keep);
    return keep(p) ? [p] : [];
  });
}

const content = path.join(ROOT, 'content/docs');
const pages = files(content, (f) => /\.mdx?$/.test(f)).filter((f) => !GENERATED.some((g) => path.relative(content, f).split(path.sep).join('/').startsWith(g)));
const plugin = path.join(ROOT, '../plugins/coderhelm');
const pluginFiles = files(plugin, (f) => f.endsWith('.md'));

const allow = ALLOW.map((a) => a.name);
const { tools } = knownNames(ref);
const isMcpPage = (f) => path.relative(content, f).split(path.sep).join('/').startsWith('mcp/');
/**
 * A page outside mcp/ is checked once it names two tools or a plugin tool:
 * then it is about them. (One name alone can be a word that a tool shares,
 * such as the `data_sources` capability on the roles page.)
 */
const aboutTools = (text) => {
  const m = toolMentions(text);
  return m.some((x) => x.prefixed) || new Set(m.filter((x) => tools.has(x.name)).map((x) => x.name)).size >= 2;
};
const checked = [];
const found = [];
for (const file of [...pages, ...pluginFiles]) {
  const text = fs.readFileSync(file, 'utf8');
  if (pages.includes(file) && !isMcpPage(file) && !aboutTools(text)) continue;
  checked.push(file);
  for (const name of mentionProblems(text, ref, allow)) {
    found.push(`${path.relative(ROOT, file)}: \`${name}\``);
  }
}
const unused = ALLOW.filter((a) => !a.reason).map((a) => `${a.name} has no reason`);
for (const a of ALLOW) {
  if (tools.has(a.name)) unused.push(`${a.name} is a tool now: remove it from scripts/mcp-names-allow.json`);
}
if (found.length || unused.length) {
  console.error(`${found.length} name${found.length === 1 ? '' : 's'} that the MCP server has no tool for (a tool that was renamed or removed, or a word to add to scripts/mcp-names-allow.json with why):`);
  for (const f of [...found, ...unused]) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`mcp: ${ref.tools.length} tools; ${checked.length} pages and plugin files that name them name only tools the server has`);
