#!/usr/bin/env node
// Writes the pages that come from code rather than from this folder, so they
// can never drift from it. Runs before every dev server and build.
//
//   content/docs/self-host/**       the guides in coderhelm-platform docs/self-host/
//   .generated/openapi.json         the public API's OpenAPI document, which the
//                                   API reference pages are generated from
//   public/openapi.json             the same document, published at /openapi.json
//   .generated/webhook-events.md    the event catalog on /api/webhooks/, from the
//                                   document's `webhooks` section
//   content/docs/changelog.mdx      one heading per published release (GitHub's releases API, at
//                                   build time) with content/release-notes.md and the pull requests
//                                   it shipped; public/releases.json, the same list as data
//   content/docs/plugins/manifest-reference.mdx   rendered from schemas/plugin-manifest.schema.json
//
// The platform repo is read at the commit pinned in platform.lock.json
// (`npm run platform:bump` moves it to the platform's main). Set PLATFORM_DIR
// to read a local checkout instead (it must be at the pinned commit unless
// PLATFORM_ALLOW_ANY_REF=1). All of these files are git-ignored.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEC_PATH, checkSpec, operationsOf } from './lib/openapi.mjs';
import { renderManifestReference } from './lib/manifest-reference.mjs';
import { checkEvents, eventsOf, renderWebhookEvents } from './lib/webhook-events.mjs';
import { plainArrows } from './lib/prose.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content/docs');
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform.lock.json'), 'utf8'));
const REPO_URL = `https://github.com/${lock.repo}`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** A checkout of the platform repo at the pinned commit, with its history. */
function platformCheckout() {
  if (process.env.PLATFORM_DIR) {
    const dir = path.resolve(process.env.PLATFORM_DIR);
    const head = git(dir, 'rev-parse', 'HEAD');
    if (head !== lock.ref && process.env.PLATFORM_ALLOW_ANY_REF !== '1') {
      throw new Error(`PLATFORM_DIR is at ${head}, but platform.lock.json pins ${lock.ref}. Check out the pinned commit or set PLATFORM_ALLOW_ANY_REF=1.`);
    }
    return { dir, ref: head };
  }
  const dir = path.join(ROOT, '.platform');
  if (!fs.existsSync(path.join(dir, '.git'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    // Blobs are fetched on checkout only; the history (for the changelog) is cheap.
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', `${REPO_URL}.git`, dir], { stdio: 'inherit' });
  }
  try {
    git(dir, 'cat-file', '-e', `${lock.ref}^{commit}`);
  } catch {
    execFileSync('git', ['fetch', '--quiet', '--tags', 'origin'], { cwd: dir, stdio: 'inherit' });
  }
  execFileSync('git', ['checkout', '--quiet', '--force', lock.ref], { cwd: dir, stdio: 'inherit' });
  return { dir, ref: lock.ref };
}

function write(rel, text) {
  const file = path.join(CONTENT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const yamlString = (s) => JSON.stringify(String(s));

/** Plain text of a Markdown line, for a description. */
const plain = (s) =>
  s.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// --- Self-hosting guides ----------------------------------------------------

const SELF_HOST_SRC = 'docs/self-host';
/** The install guide's sidebar entry (a Fumadocs link item). */
export const INSTALL_GUIDE_LINK = '[Install from your browser](/self-host/install/)';
/** The uninstall guide's sidebar entry (app/self-host/uninstall). */
export const UNINSTALL_GUIDE_LINK = '[Uninstall from your browser](/self-host/uninstall/)';
/**
 * Platform guides whose name is an app page here: the app page keeps the
 * address (other guides' links to it land on the guided page), and the
 * guide is imported next to it under this name.
 */
export const APP_PAGE_RENAMES = { uninstall: 'uninstall-details' };

/** The page name a platform guide is imported as. */
export function importedName(name) {
  return APP_PAGE_RENAMES[name] ?? name;
}

/**
 * A link from one guide to another, as the imported page needs it. `fromDir`
 * and `target` are relative to docs/self-host. The docs resolve a link to a
 * page only when it names the page's file with `./` or `../`, so a bare
 * `faq.md` gains `./`. A guide imported under another name (APP_PAGE_RENAMES)
 * is linked by that name; at the top level, a link without a #heading lands
 * on the app page that kept the address, as the sidebar does.
 */
export function guideLink(fromDir, target, hash) {
  const frag = hash ? `#${hash}` : '';
  const ext = path.posix.extname(target);
  const base = path.posix.basename(target, ext);
  const targetDir = path.posix.dirname(target);
  let file = target;
  if (/^\.mdx?$/i.test(ext) && Object.hasOwn(APP_PAGE_RENAMES, base)) {
    if (targetDir === '.' && !hash) return `/self-host/${base}/`;
    file = path.posix.join(targetDir, `${APP_PAGE_RENAMES[base]}${ext}`);
  }
  let rel = path.posix.relative(fromDir || '.', file) || path.posix.basename(file);
  if (!rel.startsWith('../')) rel = `./${rel}`;
  return `${rel}${frag}`;
}

/** The app pages under app/self-host (each folder with a page), by name. */
export function selfHostAppPages(dir = path.join(ROOT, 'app/self-host')) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'page.tsx'))).map((e) => e.name);
}

/**
 * Links in the imported self-host pages that lead nowhere: a relative link to
 * a file that was not imported (renamed or missing), or a /self-host/ link to
 * neither an imported page nor an app page. `dir` is content/docs/self-host.
 */
export function guideLinkProblems(dir, appPages = selfHostAppPages()) {
  const problems = [];
  const exists = (p) => [p, `${p}.md`, `${p}.mdx`, path.join(p, 'index.md'), path.join(p, 'index.mdx')].some((c) => fs.existsSync(c) && fs.statSync(c).isFile());
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const file = path.join(d, e.name);
      if (e.isDirectory()) { walk(file); continue; }
      if (!/\.mdx?$/i.test(e.name)) continue;
      const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
      for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split('#')[0];
        if (!target || /^(https?:|mailto:)/.test(target)) continue;
        let ok;
        if (target.startsWith('/self-host')) {
          const sub = target.replace(/^\/self-host\/?/, '').replace(/\/$/, '');
          ok = sub === '' || appPages.includes(sub) || exists(path.join(dir, sub));
        } else if (target.startsWith('/')) {
          continue;
        } else {
          ok = /^\.\.?\//.test(target) && exists(path.resolve(path.dirname(file), target.replace(/\.mdx?$/i, '')));
        }
        if (!ok) problems.push(`${path.relative(dir, file)}: ${m[1]}`);
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return problems;
}
/**
 * Self-hosting pages that belong to this site rather than to the platform:
 * the install guide's own pages, such as what its Launch Stack does in the
 * AWS account. Committed here, copied in next to the imported guides, and
 * listed right after the install guide.
 */
const SITE_PAGES_DIR = path.join(ROOT, 'content/self-host-site');

/** The site's own self-host pages, by name (no extension), in file order. */
export function sitePages(dir = SITE_PAGES_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.mdx?$/i.test(f)).sort().map((f) => f.replace(/\.mdx?$/i, ''));
}

/** The top of the self-host sidebar: the overview, the install guide, then the site's own pages. */
export function selfHostLead(site) {
  return ['index', INSTALL_GUIDE_LINK, UNINSTALL_GUIDE_LINK, ...site];
}

/** Copies the site's own pages in; a platform guide of the same name is a mistake, not an override. */
function copySitePages(out, imported) {
  const site = sitePages();
  for (const name of site) {
    if (imported.has(name)) throw new Error(`content/self-host-site/${name} and the platform's docs/self-host/${name} would be the same page. Rename one.`);
    const file = fs.readdirSync(SITE_PAGES_DIR).find((f) => f.replace(/\.mdx?$/i, '') === name);
    fs.mkdirSync(out, { recursive: true });
    fs.copyFileSync(path.join(SITE_PAGES_DIR, file), path.join(out, file));
  }
  return site;
}

function importSelfHost(platform) {
  const out = path.join(CONTENT, 'self-host');
  fs.rmSync(out, { recursive: true, force: true });
  const src = path.join(platform.dir, SELF_HOST_SRC);
  if (!fs.existsSync(src)) {
    writeSelfHostStub(platform.ref);
    copySitePages(out, new Set());
    return { imported: 0 };
  }
  let imported = 0;
  const top = new Set(fs.readdirSync(src).filter((f) => /\.mdx?$/i.test(f)).map((f) => f.replace(/\.mdx?$/i, '')));
  const site = copySitePages(out, top);
  const walk = (dir, rel) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const pages = [];
    const order = new Map();
    for (const entry of entries) {
      const from = path.join(dir, entry.name);
      const relPath = path.posix.join(rel, entry.name);
      if (entry.isDirectory()) {
        walk(from, relPath);
        pages.push(entry.name);
      } else if (/\.mdx?$/i.test(entry.name)) {
        const isIndex = /^(readme|index)\.mdx?$/i.test(entry.name);
        const name = isIndex ? 'index' : importedName(entry.name.replace(/\.mdx?$/i, ''));
        const raw = fs.readFileSync(from, 'utf8');
        write(path.posix.join('self-host', rel, `${name}.md`), convertGuide(raw, path.posix.join(SELF_HOST_SRC, relPath), platform.ref));
        if (!isIndex) {
          pages.push(name);
          const o = guideOrder(raw);
          if (o !== undefined) order.set(name, o);
        }
        imported++;
      } else {
        // Images and other files the guides link to sit next to them.
        fs.mkdirSync(path.join(out, rel), { recursive: true });
        fs.copyFileSync(from, path.join(out, rel, entry.name));
      }
    }
    sortByOrder(pages, order);
    const metaTitle = rel === '' ? 'Self-hosting' : undefined;
    fs.mkdirSync(path.join(out, rel), { recursive: true });
    if (!fs.existsSync(path.join(out, rel, 'index.md'))) {
      write(path.posix.join('self-host', rel, 'index.md'), `---\ntitle: ${yamlString(rel === '' ? 'Self-hosting' : titleCase(path.basename(rel)))}\neditUrl: ${yamlString(`${REPO_URL}/tree/main/${path.posix.join(SELF_HOST_SRC, rel)}`)}\n---\n\nThe guides in this section:\n\n${pages.map((p) => `- [${titleCase(p)}](./${p})`).join('\n')}\n`);
    }
    // The browser install guide (app/self-host/install) sits right under the
    // section's overview: it is the fastest way in.
    const lead = rel === '' ? selfHostLead(site) : ['index'];
    fs.writeFileSync(path.join(out, rel, 'meta.json'), JSON.stringify({ ...(metaTitle ? { title: metaTitle } : {}), pages: [...lead, ...pages] }, null, 2) + '\n');
  };
  walk(src, '');
  const broken = guideLinkProblems(out);
  if (broken.length) {
    throw new Error(`Self-host pages link to pages that don't exist (a guide renamed, removed or linked without ./):\n  ${broken.join('\n  ')}`);
  }
  return { imported };
}

/** A guide's `order:` front matter, when it has one. */
export function guideOrder(raw) {
  const fm = raw.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const m = fm?.[1].match(/^order:\s*(-?\d+(?:\.\d+)?)\s*$/m);
  return m ? Number(m[1]) : undefined;
}

/** Pages with an `order` first, by it; the rest after, by name. */
export function sortByOrder(pages, order) {
  pages.sort((a, b) => {
    const oa = order.get(a) ?? Infinity;
    const ob = order.get(b) ?? Infinity;
    return oa === ob ? a.localeCompare(b) : oa - ob;
  });
  return pages;
}

const titleCase = (s) => s.replace(/^\d+[-_]/, '').replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Frontmatter, a title from the first heading, and links that leave the folder point at GitHub. */
export function convertGuide(raw, srcPath, ref) {
  let body = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  let front = {};
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^(\w+):\s*(.*)$/);
      if (m) front[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    body = body.slice(fm[0].length);
  }
  if (!front.title) {
    const h1 = body.match(/^#\s+(.+)\n/m);
    if (h1) {
      front.title = plain(h1[1]);
      body = body.replace(h1[0], '');
    } else {
      front.title = titleCase(path.posix.basename(srcPath).replace(/\.mdx?$/i, ''));
    }
  }
  if (!front.description) {
    const para = body.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !/^[#>|`<\-*!\d]/.test(p));
    if (para) front.description = plain(para).slice(0, 240);
  }
  const dir = path.posix.dirname(srcPath);
  body = body.replace(/(\]\()([^)\s]+)(\))/g, (all, a, target, b) => {
    if (/^(https?:|mailto:|#|\/)/.test(target)) return all;
    const [file, hash] = target.split('#');
    const resolved = path.posix.normalize(path.posix.join(dir, file));
    if (resolved.startsWith(`${SELF_HOST_SRC}/`) || resolved === SELF_HOST_SRC) {
      return `${a}${guideLink(path.posix.relative(SELF_HOST_SRC, dir), path.posix.relative(SELF_HOST_SRC, resolved), hash)}${b}`;
    }
    return `${a}${REPO_URL}/blob/${ref}/${resolved}${hash ? `#${hash}` : ''}${b}`;
  });
  const lines = [
    '---',
    `title: ${yamlString(front.title)}`,
    ...(front.description ? [`description: ${yamlString(front.description)}`] : []),
    `editUrl: ${yamlString(`${REPO_URL}/blob/main/${srcPath}`)}`,
    // Where the page comes from, as data. These files are Markdown, not MDX,
    // so a {/* comment */} in the body would print on the page as text.
    `source: ${yamlString(`${lock.repo}/${srcPath}`)}`,
    `sourceCommit: ${yamlString(ref)}`,
    '---',
    '',
    '',
  ];
  // Arrows in prose become words, as on every other page (scripts/lib/prose.mjs).
  return lines.join('\n') + plainArrows(body.trimStart());
}

function writeSelfHostStub(ref) {
  write('self-host/index.mdx', `---
title: Self-hosting
description: Run CoderHelm in your own AWS account.
editUrl: ${yamlString(`${REPO_URL}/tree/main/${SELF_HOST_SRC}`)}
generated: true
---

The self-hosting guides live with the code they describe, in [\`${SELF_HOST_SRC}/\`](${REPO_URL}/tree/main/${SELF_HOST_SRC}) of the platform repo. This site pulls them in each time it is built, from the commit pinned in \`docs/platform.lock.json\`, so they always match that code.

That folder is not on the pinned commit yet (\`${ref.slice(0, 12)}\`). Once it is, the guides replace this page.

## What CoderHelm runs on today

CoderHelm is two repos, both public:

- [\`CoderHelm/coderhelm-platform\`](${REPO_URL}): the backend. Rust services on AWS Lambda (ARM64), deployed with AWS CDK.
- [\`CoderHelm/coderhelm\`](https://github.com/CoderHelm/coderhelm): the dashboard, the marketing site and these docs. Static Next.js exports on S3 and CloudFront.

The platform uses Lambda, API Gateway, SQS, DynamoDB, S3, KMS, Secrets Manager, Cognito, SES, EventBridge, CodeBuild, CloudWatch, SNS and Bedrock (for embeddings), plus a GitHub App and, for Jira, an Atlassian Forge app. Models are called through the Anthropic API with each team's own key.

Until the guides land, the platform's [README](${REPO_URL}#readme) lists the tools needed to build it.
`);
}

// --- OpenAPI document -------------------------------------------------------

/**
 * Copies the public API's OpenAPI document from the platform checkout. It is
 * generated from the gateway's handlers and checked there by a test, so the
 * reference pages can't drift from the code. A missing or broken document
 * fails the build rather than publishing an empty reference.
 */
function importOpenApi(platform) {
  const from = path.join(platform.dir, SPEC_PATH);
  if (!fs.existsSync(from)) {
    throw new Error(`${SPEC_PATH} is not in ${lock.repo} at ${platform.ref.slice(0, 12)}. Move platform.lock.json to a commit that has it (npm run platform:bump).`);
  }
  const text = fs.readFileSync(from, 'utf8');
  const spec = JSON.parse(text);
  const problems = checkSpec(spec);
  if (problems.length) throw new Error(`${SPEC_PATH} is not fit to publish:\n  ${problems.join('\n  ')}`);
  // Published as it is. The reference pages are made from a copy without the
  // `webhooks` section: those are events CoderHelm sends, not endpoints to
  // call, and they are listed on /api/webhooks/ instead.
  const { webhooks: _events, ...endpoints } = spec;
  const outputs = { '.generated/openapi.json': JSON.stringify(endpoints, null, 2) + '\n', 'public/openapi.json': text };
  for (const [rel, body] of Object.entries(outputs)) {
    const to = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, body);
  }
  // The events CoderHelm sends, for the catalog on /api/webhooks/.
  const eventProblems = checkEvents(spec);
  if (eventProblems.length) throw new Error(`${SPEC_PATH} has no usable webhook events:\n  ${eventProblems.join('\n  ')}`);
  fs.writeFileSync(path.join(ROOT, '.generated/webhook-events.md'), renderWebhookEvents(spec));
  // The route list the reference replaced, removed so a stale copy never builds.
  fs.rmSync(path.join(CONTENT, 'api/routes.mdx'), { force: true });
  return { operations: operationsOf(spec).length, events: eventsOf(spec).length };
}

// --- Changelog --------------------------------------------------------------
//
// One heading per published release of the platform, newest first: the
// version, its channel and the day it was published, linked to its release on
// GitHub, with the release's tag as the heading's anchor (/changelog/#<tag>),
// so the version an install shows can link straight to it. Under it come the
// hand-written notes for that release (content/release-notes.md), breaking
// ones first, then the merged pull requests the release shipped. The same
// list, with ISO dates, is published at /releases.json.

const MONTHS = 6;
const PR = /^(.*)\s\(#(\d+)\)$/;
/** Hand-written release notes, newest first, placed under the release that shipped them. */
const RELEASE_NOTES = path.join(ROOT, 'content/release-notes.md');
/** Pull requests that only move a pinned version (the dashboard a release ships with). */
const PIN_ONLY = /^Pin the dashboard\b/i;
/** A change that needs action from whoever updates: listed first in its release. */
const BREAKING = /^breaking\b/i;

/** The release notes without their leading comment, or '' when there are none. */
export function releaseNotes(text) {
  return text.replace(/^\s*<!--[\s\S]*?-->\s*/, '').trim();
}

const NOTE_HEADING = /^## ([A-Z][a-z]+ \d{1,2}, \d{4})(?: \([^)]*\))?(?:: (.*))?$/;
const PLATFORM_PR_LINK = /github\.com\/CoderHelm\/coderhelm-platform\/pull\/(\d+)/;

/** "November 30, 2026" as an ISO day ("2026-11-30"). */
const isoDay = (text) => new Date(Date.parse(`${text} 00:00:00 UTC`)).toISOString().slice(0, 10);

/** An ISO day as the page shows it: "Dec 5, 2026". */
export const readableDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The version a tag names, without its beta build: "v1.2.3". */
export const versionOf = (tag) => tag.replace(/-.*$/, '');

/**
 * The hand-written notes, one per "## <date>: <what>" heading, in the file's
 * order: { date (ISO), title, body, pr (the first coderhelm-platform pull
 * request it links, which places it), breaking }.
 */
export function parseNotes(text) {
  const notes = [];
  let cur = null;
  for (const line of text.split('\n')) {
    const m = line.match(NOTE_HEADING);
    if (m) {
      cur = { date: isoDay(m[1]), title: m[2] ? `${m[2].charAt(0).toUpperCase()}${m[2].slice(1)}` : '', lines: [] };
      notes.push(cur);
      continue;
    }
    // A note's own subheadings sit one level under its title.
    if (cur) cur.lines.push(line.startsWith('#') ? `#${line}` : line);
  }
  return notes.map(({ lines, ...n }) => {
    const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const pr = PLATFORM_PR_LINK.exec(body);
    return { ...n, body, pr: pr ? Number(pr[1]) : null, breaking: BREAKING.test(n.title) || /^\s*- \*\*Breaking\b/im.test(body) };
  });
}

/**
 * Where each note goes: the release that shipped the platform pull request it
 * links, else the first release published on or after its day. Notes newer
 * than every release wait under "Not released yet".
 */
export function placeNotes(notes, releases, releaseOfPr = new Map()) {
  const byRelease = new Map();
  const unreleased = [];
  const oldestFirst = [...releases].reverse();
  for (const note of notes) {
    const tag = (note.pr && releaseOfPr.get(note.pr)) || oldestFirst.find((r) => r.date >= note.date)?.name;
    if (!tag) {
      unreleased.push(note);
      continue;
    }
    if (!byRelease.has(tag)) byRelease.set(tag, []);
    byRelease.get(tag).push(note);
  }
  return { byRelease, unreleased };
}

/** Breaking changes first, the rest in their own order. */
const breakingFirst = (items, isBreaking) => [...items.filter(isBreaking), ...items.filter((i) => !isBreaking(i))];

/** A release's tag: vX.Y.Z on the stable channel, vX.Y.Z-beta.N on the beta one. */
const RELEASE_TAG = /^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/;

/** beta or stable, from the release's own flag, else from its tag. */
const channelOf = (tag, prerelease) => ((prerelease ?? tag.includes('-')) ? 'beta' : 'stable');

/** The beta a stable release names as the one it promotes ("... the beta v1.2.3-beta.N ..."). */
const PROMOTES = /\bthe beta (v\d+\.\d+\.\d+-beta\.\d+)\b/;

/**
 * Every published release (beta and stable) from GitHub's releases API rows,
 * newest first, published at or after `since` (milliseconds). Drafts and tags
 * that name no release version are left out.
 */
export function publishedReleases(rows, since = 0) {
  return rows
    .filter((r) => r && !r.draft && r.published_at && RELEASE_TAG.test(r.tag_name))
    .map((r) => ({
      name: r.tag_name,
      date: r.published_at.slice(0, 10),
      at: Date.parse(r.published_at),
      channel: channelOf(r.tag_name, r.prerelease),
      promotes: PROMOTES.exec(r.body ?? '')?.[1] ?? null,
    }))
    .filter((r) => r.at >= since)
    .sort((a, b) => b.at - a.at);
}

/** The same list from git tags, for a build that cannot reach GitHub's API. */
export function releasesFromTags(tags, since = 0) {
  return tags
    .filter((t) => RELEASE_TAG.test(t.name))
    .map((t) => ({ name: t.name, date: t.date, at: Date.parse(`${t.date}T00:00:00Z`) || 0, channel: channelOf(t.name), promotes: null }))
    .filter((t) => t.at >= since)
    .sort((a, b) => b.at - a.at);
}

/** A release's heading: its version, channel and day, linked to GitHub, anchored at its tag. */
export function releaseHeading(r) {
  return `## [${versionOf(r.name)} (${r.channel}) · ${readableDate(r.date)}](${REPO_URL}/releases/tag/${r.name}) [#${r.name}]`;
}

const releaseLink = (r) => `[${versionOf(r.name)} (${r.channel}) · ${readableDate(r.date)}](#${r.name})`;

/**
 * The changelog's body: one entry per release, newest first, then the
 * dashboard and docs pull requests by month.
 *   releases     newest first, from publishedReleases or releasesFromTags
 *   prs          tag -> the platform pull requests that release shipped
 *   placed       placeNotes' answer
 *   appPrs       { date, title, number } of this repository, newest first
 */
export function renderChangelog({ releases, prs = new Map(), placed = { byRelease: new Map(), unreleased: [] }, appPrs = [] }) {
  const out = [];
  const byName = new Map(releases.map((r) => [r.name, r]));
  const prLine = (pr, url) => `- ${escapeMdx(plainArrows(pr.title))} ([#${pr.number}](${url}/pull/${pr.number}))`;
  const writeNotes = (notes) => {
    for (const n of breakingFirst(notes, (x) => x.breaking)) {
      if (n.title) out.push(`### ${plainArrows(n.title)}`, '');
      if (n.body) out.push(plainArrows(n.body), '');
    }
  };

  if (placed.unreleased.length) {
    out.push('## Not released yet [#unreleased]', '', 'Merged, and in the next release.', '');
    writeNotes(placed.unreleased);
  }
  for (const [i, r] of releases.entries()) {
    out.push(releaseHeading(r), '');
    if (r.channel === 'stable') {
      const beta = r.promotes && byName.get(r.promotes);
      const prev = releases.slice(i + 1).find((x) => x.channel === 'stable');
      const from = beta ? `Promotes the beta ${releaseLink(beta)} to stable, the same build, once live installs showed it working.` : 'A stable release.';
      out.push(`${from}${prev ? ` It carries every change since the previous stable release, ${releaseLink(prev)}.` : ''}`, '');
    }
    const notes = placed.byRelease.get(r.name) ?? [];
    writeNotes(notes);
    const list = breakingFirst(prs.get(r.name) ?? [], (p) => BREAKING.test(p.title));
    if (list.length) {
      out.push(notes.length ? '**Every change in this release**' : '**Changes**', '', ...list.map((p) => prLine(p, REPO_URL)), '');
    } else if (r.channel === 'beta' && !notes.length) {
      out.push(`No changes beyond pinned versions. [The release on GitHub](${REPO_URL}/releases/tag/${r.name}) lists what it ships.`, '');
    }
  }

  if (appPrs.length) {
    const monthName = (key) => new Date(`${key}-15T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const months = new Map();
    for (const pr of appPrs) {
      const key = pr.date.slice(0, 7);
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(prLine(pr, 'https://github.com/CoderHelm/coderhelm'));
    }
    out.push(
      '## Dashboard and docs [#dashboard-and-docs]',
      '',
      `Merged pull requests of [coderhelm](https://github.com/CoderHelm/coderhelm) (the dashboard and these docs) for the last ${MONTHS} months, newest first. The dashboard reaches self-hosted installs with the next release that pins it.`,
      '',
    );
    for (const key of [...months.keys()].sort().reverse()) out.push(`### ${monthName(key)}`, '', ...months.get(key), '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Why the changelog text does not list the newest published release under its
 * own heading, or null when it does (or there is none to list).
 */
export function newestReleaseProblem(text, releases) {
  const newest = releases[0];
  if (!newest) return null;
  return text.split('\n').includes(releaseHeading(newest)) ? null : `the changelog has no heading for the newest published release ${newest.name}`;
}

/** GitHub's published releases of the platform, newest first. */
async function fetchReleases() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'coderhelm-docs-build' };
  if (token) headers.authorization = `Bearer ${token}`;
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(`https://api.github.com/repos/${lock.repo}/releases?per_page=100&page=${page}`, { headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the releases of ${lock.repo}`);
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < 100) break;
  }
  return publishedReleases(rows);
}

function prLog(dir, rev, since) {
  try {
    const raw = git(dir, 'log', rev, '--first-parent', ...(since ? [`--since=${since}`] : []), '--format=%cs%x09%s');
    return raw
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [date, subject] = l.split('\t');
        const m = subject.match(PR);
        return m ? { date, title: m[1].trim(), number: Number(m[2]) } : null;
      })
      .filter((pr) => pr && !PIN_ONLY.test(pr.title));
  } catch {
    return null;
  }
}

const escapeMdx = (s) => s.replace(/[<>{}]/g, (c) => `\\${c}`);

async function writeChangelog(platform) {
  const commitOf = (tag) => {
    try { return git(platform.dir, 'rev-parse', `${tag}^{commit}`); } catch { return null; }
  };

  // Every published release, from GitHub at build time, so a release shows
  // on the next build (deploy.yml rebuilds when one is missing from the live
  // page). Git tags stand in when the API cannot be reached; a tag can exist
  // for a release that never published, so they are only the fallback.
  let releases;
  let source = 'GitHub releases';
  try {
    releases = await fetchReleases();
  } catch (err) {
    source = 'git tags';
    let tags = [];
    try {
      tags = git(platform.dir, 'for-each-ref', 'refs/tags', '--format=%(refname:short)%09%(creatordate:short)')
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [name, date] = l.split('\t');
          return { name, date };
        });
    } catch {}
    releases = releasesFromTags(tags);
    console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}Changelog: ${err.message}; listing releases from git tags instead.`);
  }
  if (releases[0] && !commitOf(releases[0].name)) {
    try { execFileSync('git', ['fetch', '--quiet', '--tags', 'origin'], { cwd: platform.dir, stdio: 'inherit' }); } catch {}
  }

  // A stable release the API did not name a beta for promotes the beta built
  // from the same commit.
  const commits = new Map(releases.map((r) => [r.name, commitOf(r.name)]));
  for (const r of releases) {
    if (r.channel !== 'stable' || r.promotes) continue;
    r.promotes = releases.find((b) => b.channel === 'beta' && versionOf(b.name) === r.name && commits.get(b.name) && commits.get(b.name) === commits.get(r.name))?.name ?? null;
  }

  // Each beta ships the pull requests merged since the beta before it; a
  // stable release is a beta's build, so its changes are listed there.
  const prs = new Map();
  const releaseOfPr = new Map();
  let prevBeta = null;
  for (const r of [...releases].reverse()) {
    if (r.channel !== 'beta') continue;
    if (prevBeta && commits.get(r.name) && commits.get(prevBeta.name)) {
      const list = prLog(platform.dir, `${prevBeta.name}..${r.name}`) ?? [];
      prs.set(r.name, list);
      for (const pr of list) if (!releaseOfPr.has(pr.number)) releaseOfPr.set(pr.number, r.name);
    }
    prevBeta = r;
  }

  // This repo's own history (the dashboard and docs); empty in a shallow clone.
  const repoRoot = path.resolve(ROOT, '..');
  let isShallow = false;
  try { isShallow = git(repoRoot, 'rev-parse', '--is-shallow-repository') === 'true'; } catch { isShallow = true; }
  const appPrs = isShallow ? [] : (prLog(repoRoot, 'HEAD', `${MONTHS} months ago`) ?? []);

  const notesText = fs.existsSync(RELEASE_NOTES) ? releaseNotes(fs.readFileSync(RELEASE_NOTES, 'utf8')) : '';
  const placed = placeNotes(parseNotes(notesText), releases, releaseOfPr);
  const body = renderChangelog({ releases, prs, placed, appPrs });
  // The guard: a build never ships a changelog without the newest release.
  const problem = newestReleaseProblem(body, releases);
  if (problem) throw new Error(`Changelog: ${problem}.`);

  const text = [
    '---',
    'title: Changelog',
    `description: What changed in CoderHelm, release by release, newest first.`,
    `editUrl: ${yamlString('https://github.com/CoderHelm/coderhelm/blob/main/docs/content/release-notes.md')}`,
    'generated: true',
    '---',
    '',
    `Every published release of [coderhelm-platform](${REPO_URL}), beta and stable, newest first. Each heading is the version, its channel and the day it was published, and links to the release on GitHub; the release's tag is the heading's anchor, so \`/changelog/#v1.2.3\` opens that release. A beta ships to installs on the Beta channel; a stable release promotes a beta once live installs show it working. Breaking changes come first in a release.`,
    '',
    body,
    '',
  ].join('\n');
  write('changelog.mdx', text);

  // The same releases as data, with ISO dates (/releases.json).
  const data = releases.map((r) => ({
    tag: r.name,
    version: versionOf(r.name),
    channel: r.channel,
    date: r.date,
    promotes: r.promotes,
    url: `${REPO_URL}/releases/tag/${r.name}`,
    changelog: `/changelog/#${r.name}`,
  }));
  fs.writeFileSync(path.join(ROOT, 'public/releases.json'), `${JSON.stringify({ releases: data }, null, 2)}\n`);
  fs.mkdirSync(path.join(ROOT, '.generated'), { recursive: true });
  // deploy.yml reads this to check the live page once it is deployed.
  fs.writeFileSync(path.join(ROOT, '.generated/newest-release.txt'), `${releases[0]?.name ?? ''}\n`);
  return { appPrs: appPrs.length, releases: releases.length, notes: placed.unreleased.length, source, shallow: isShallow };
}

// --- Manifest reference -----------------------------------------------------

function writeManifestReference() {
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas/plugin-manifest.schema.json'), 'utf8'));
  write('plugins/manifest-reference.mdx', renderManifestReference(schema));
}

// ---------------------------------------------------------------------------

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  writeManifestReference();
  const platform = platformCheckout();
  const selfHost = importSelfHost(platform);
  const api = importOpenApi(platform);
  const log = await writeChangelog(platform);
  console.log(
    `platform ${platform.ref.slice(0, 12)}: ${selfHost.imported ? `${selfHost.imported} self-host guides` : 'no self-host guides yet (stub page)'}, ${api.operations} API operations, ${api.events} webhook events, changelog of ${log.releases} releases from ${log.source}, ${log.notes} unreleased notes, ${log.appPrs} dashboard PRs${log.shallow ? ' (shallow clone: dashboard PRs left out)' : ''}`,
  );
}
