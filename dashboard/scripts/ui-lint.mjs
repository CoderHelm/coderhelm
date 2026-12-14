#!/usr/bin/env node
// UI lint for the dashboard: the rules a type check can't see and a reviewer
// keeps missing. Run with `npm run lint` in dashboard/ (CI runs it too).
//
//   node scripts/ui-lint.mjs                    check
//   node scripts/ui-lint.mjs --update-baseline  write today's counts as the baseline
//
// Errors (fail the run):
//   model-name       a Claude model named in page text; names come from lib/models.ts
//   brand            "Coderhelm" or "Coder Helm" anywhere in src or in the e2e specs and their
//                    mock data (what the screenshots show); the product is "CoderHelm", as on
//                    the site, the logo, the repositories and the docs. Words the server sends
//                    are shown through productWords() (settings/sign-in/require-sso.tsx)
//   jargon           openspec, "<something> pass", TOTP, HMAC, "Log Analyzer" in UI copy
//   unlabeled-input  an <input>, <textarea> or <select> with no label, beyond the baseline
//   page-route       a page (src/app/**/page.tsx) with no entry in lib/routes.ts, so the top bar can't name it
//   page-header      a page drawing its own header: a raw <h1>, a "←" back link or its own breadcrumb.
//                    The shell's one top bar holds the trail and the back arrow; pages describe
//                    themselves with <PageHeader> (components/page.tsx)
//   break-all        the `break-all` class. It cuts every word that reaches the line's end,
//                    even one that would fit whole on the next line. Long strings (shas,
//                    URLs, emails, paths) take `wrap-anywhere`, which breaks a word only
//                    when it is wider than the whole line
//   anywhere-on-control  `wrap-anywhere` or `[overflow-wrap:anywhere]` on a <button>, <label>,
//                    <th>, tab or shared button class. It lets a crowded row squeeze the
//                    control's words to a letter a line ("Rout" over "e"); controls keep
//                    their words whole (globals.css) and the row wraps instead
//   low-contrast     text people must read that fails WCAG AA on the dark background:
//                    `text-fg-disabled` (zinc-600), `text-fg-subtle` (zinc-500) at 13px (`text-xs`), and `text-[10px]`/`text-[11px]`.
//                    Readable text is text-fg-muted or lighter; fg-subtle only at 15px and up;
//                    fg-disabled is for disabled states
//   dashed-box       `border-dashed`: a hand-drawn placeholder box reads as an unfinished
//                    wireframe. Nothing-here states are <EmptyState> (components/empty-state.tsx)
//   button-copy      a local button style: a `const somethingButton = "…"` outside ui.ts, or
//                    `!important` size overrides on a shared button class. Buttons come from
//                    buttonClass(variant, size) in components/ui.ts
//   native-select    a native <select> or <datalist>. The browser draws its list in the
//                    system's own look (a white menu of checkmarks on a Mac); choices are
//                    <Select> (components/select.tsx), searchable lists <Combobox>, and
//                    suggestions for a free-text input <SuggestInput>. A rare case that
//                    must stay native says why in a comment on the line above:
//                    `{/* ui-lint-allow native-select: <reason> */}`
//   type-ramp        a font size, weight or line height off the ramp in src/app/tokens.css:
//                    `text-[13px]`, `text-[0.8rem]`, `text-4xl` and up, `font-bold`, `font-light`,
//                    `leading-[1.1]`, `uppercase` labels, or a number for `fontSize` in code. Sizes are text-xs (13px),
//                    text-sm (15px), text-base (16px), text-lg (18px), text-xl (20px), text-2xl (24px)
//                    and text-3xl (32px); weights are normal, medium and semibold (DESIGN.md)
//   spacing-scale    a padding, margin or gap off the 4px scale: an arbitrary length
//                    (`mt-[7px]`, `pl-[3.75rem]`) or a step outside 0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6,
//                    8, 10, 12, 16, 20, 24 (`p-3.5`, `gap-7`). A value built from a token or the
//                    safe area (`pb-[calc(var(--bottom-bar)+1rem)]`, `pt-[env(safe-area-inset-top)]`) is fine
//   raw-hex          a hex color outside the token files (src/app/tokens.css, src/lib/tokens.ts).
//                    Classes take semantic colors (`text-fg-muted`, `bg-warn-soft`); code that needs
//                    a value (charts, QR codes) reads TOKENS from src/lib/tokens.ts
//   radius-scale     an arbitrary radius (`rounded-[3px]`): radii are rounded-sm, md, lg, xl and full
//   token-drift      a value in src/lib/tokens.ts that differs from its `--ch-*` twin in tokens.css
//   Escape hatch for the three rules above, rare and with a reason: a comment on the line or the
//   line above, `ui-lint-allow <rule>: <reason>`, or for a whole file (a brand's logo colors, a
//   code highlighting theme) `ui-lint-allow-file <rule>: <reason>` near its top.
//   arrow-glyph      an arrow character (right, double, heavy or left arrow, or a play triangle) in UI copy. Write the words ("Settings, then
//                    Team") or use ChevronRightIcon from components/icons.tsx
// Reports (never fail, counted against the baseline so they can be tightened):
//   font-mono        `font-mono` outside <Code>, <CodeBlock> and the shared mono input
//   pre              a hand-rolled <pre> outside <CodeBlock> (a block of code gets its header, Copy and highlighting there)
//   wide-button      a button that stays full width from `sm:` up
//   raw-color        a Tailwind palette color class (`text-zinc-400`, `bg-amber-500/10`) where a
//                    semantic token exists; counted against the baseline, which only goes down
//
// A legitimate hit goes in scripts/ui-lint-allow.json with the reason.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC = path.join(ROOT, "src");
const ALLOW_FILE = path.join(HERE, "ui-lint-allow.json");
const BASELINE_FILE = path.join(HERE, "ui-lint-baseline.json");
const UPDATE = process.argv.includes("--update-baseline");
const GITHUB = !!process.env.GITHUB_ACTIONS;
// Paths in annotations are from the repository root.
const REPO_PREFIX = path.relative(path.resolve(ROOT, ".."), ROOT);

const MODEL_NAME = /\b(?:Claude\s+)?(?:Opus|Sonnet|Haiku|Fable)\s+\d+(?:\.\d+)?\b|\bClaude\s+\d+(?:\.\d+)?\b/;
const BRAND = /\bCoder(?:helm|\s+Helm)\b/g;
const E2E = path.join(ROOT, "e2e");
const JARGON = [
  { re: /\bopen\s?spec\b/i, say: "openspec: say \"spec\" or what the files are" },
  {
    re: /\b(?:PR\s+)?(?:description|review|feedback|planning|plan|coding|code|fix|polish|cleanup|lint|first|second|third|final|extra|another|verification)\s+pass(?:es)?\b/i,
    say: "\"pass\" as a step of a run: say what it does (\"when it writes the PR description\")",
  },
  { re: /\bTOTP\b/, say: "TOTP: say \"authenticator app\"" },
  { re: /\bHMAC\b/, say: "HMAC: say \"signed\" or \"signature\"" },
  { re: /\bLog\s+Analy[sz]er\b/i, say: "Log Analyzer: say what it reads (\"your AWS logs\")" },
];
/**
 * The chat's old name. The page is Chat and its sources are Knowledge; the old
 * word survives only in identifiers (API paths, keys, file and module names).
 * A string is copy here even without a space, so a one-word label is caught;
 * a word joined to a path, key or name character (/ _ # : . -) is an identifier.
 */
const OLD_CHAT_NAME = /(^|[^A-Za-z0-9_/#:.\-])brain([^A-Za-z0-9_/#:.\-]|$)/i;
/** Strings in these attributes are not copy. */
const NOT_COPY_ATTRS = new Set(["className", "href", "src", "id", "key", "htmlFor", "data-testid", "testId", "type", "name", "role", "rel", "target", "autoComplete", "inputMode", "d", "viewBox"]);
/** Files allowed to use font-mono: the Code component and the shared mono input. */
const MONO_HOMES = new Set(["src/components/settings/code.tsx", "src/components/code-block.tsx", "src/components/ui.ts"]);
/**
 * Files the newer rules (low-contrast, dashed-box, button-copy, arrow-glyph)
 * skip for now: the chat pages, which are being rebuilt in their own pull
 * request and adopt the rules there.
 */
const NEW_RULES_LATER = [/^src\/app\/chat\//, /^src\/components\/(chat-markdown|thinking-block)\.tsx$/];
const laterFor = (rel) => NEW_RULES_LATER.some((re) => re.test(rel));

/** Arrow characters that must not appear in UI copy. */
const ARROWS = /[\u2192\u21D2\u279C\u25B6\u2190]/;
/** The only file that may define button class strings. */
const BUTTON_HOME = "src/components/ui.ts";

/** The one file that may render a <pre>. */
const PRE_HOMES = new Set(["src/components/code-block.tsx"]);

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(p);
  }
  return out.sort();
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

const allow = readJson(ALLOW_FILE, []);
const baseline = readJson(BASELINE_FILE, { fontMono: 0, pre: 0, wideButtons: 0, unlabeledInputs: {} });

const errors = [];
const reports = { fontMono: [], pre: [], wideButtons: [], unlabeledInputs: [] };

function allowed(rule, rel, text) {
  return allow.some((a) => a.rule === rule && a.file === rel && text.includes(a.text));
}

function hit(list, rule, rel, sf, pos, message, text) {
  if (allowed(rule, rel, text)) return;
  const { line, character } = sf.getLineAndCharacterOfPosition(pos);
  list.push({ rule, file: rel, line: line + 1, col: character + 1, message });
}

/** The JSX attribute a node sits in, if any. */
function attrName(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isJsxAttribute(n)) return n.name.getText();
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isBlock(n)) return null;
  }
  return null;
}

function inImport(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isExternalModuleReference(n)) return true;
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) return true;
  }
  return false;
}

/** Text a person reads: JSX text, and strings with a space in them that are not class names, URLs or imports. */
function copyOf(node) {
  if (ts.isJsxText(node)) return node.getText().trim() || null;
  const literal =
    ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
  if (!literal) return null;
  const text = node.text;
  if (!/\s/.test(text.trim())) return null;
  if (inImport(node)) return null;
  const attr = attrName(node);
  if (attr && NOT_COPY_ATTRS.has(attr)) return null;
  return text;
}

function jsxTag(node) {
  const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
  return opening ? { opening, tag: opening.tagName.getText() } : null;
}

function attrs(opening) {
  const map = new Map();
  let spread = false;
  for (const p of opening.attributes.properties) {
    if (ts.isJsxSpreadAttribute(p)) spread = true;
    else map.set(p.name.getText(), p.initializer);
  }
  return { map, spread };
}

function staticText(init) {
  if (!init) return "";
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression) {
    const e = init.expression;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e)) return [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(" ");
  }
  return "";
}

function insideLabel(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "label") return true;
  }
  return false;
}

/** A class list that leaves the element full width from `sm:` up. */
function wideFromSm(cls) {
  const tokens = cls.split(/\s+/);
  if (tokens.some((t) => /^(sm|md|lg|xl):w-full$/.test(t))) return true;
  if (!tokens.includes("w-full")) return false;
  return !tokens.some((t) => /^sm:(w-|max-w-|inline-flex|inline-block|flex-none|self-)/.test(t));
}

/** brand: the whole file, comments included. */
function brandCheck(rel, source) {
  for (const m of source.matchAll(BRAND)) {
    const lineText = source.slice(source.lastIndexOf("\n", m.index) + 1, source.indexOf("\n", m.index));
    if (allowed("brand", rel, lineText)) continue;
    const before = source.slice(0, m.index);
    const line = before.split("\n").length;
    errors.push({ rule: "brand", file: rel, line, col: m.index - before.lastIndexOf("\n"), message: `"${m[0]}": the product is spelled "CoderHelm"` });
  }
}

// The e2e specs and their mock data are what the screenshots show: brand only.
for (const file of walk(E2E)) brandCheck(path.relative(ROOT, file).split(path.sep).join("/"), fs.readFileSync(file, "utf8"));

for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  const source = fs.readFileSync(file, "utf8");
  const tsx = file.endsWith(".tsx");

  brandCheck(rel, source);

  // break-all: cuts words that would fit on the next line.
  for (const m of source.matchAll(/\bbreak-all\b/g)) {
    const lineText = source.slice(source.lastIndexOf("\n", m.index) + 1, source.indexOf("\n", m.index));
    if (allowed("break-all", rel, lineText)) continue;
    const before = source.slice(0, m.index);
    errors.push({
      rule: "break-all",
      file: rel,
      line: before.split("\n").length,
      col: m.index - before.lastIndexOf("\n"),
      message: "`break-all` cuts any word at the line's end, even one that fits on the next line; use `wrap-anywhere` on the element that holds the long string",
    });
  }

  // low-contrast and dashed-box: class strings anywhere in the file.
  if (/\.(tsx|ts)$/.test(file) && !laterFor(rel)) {
    const lineAt = (i) => source.slice(source.lastIndexOf("\n", i) + 1, source.indexOf("\n", i));
    const report = (rule, index, message) => {
      const lineText = lineAt(index);
      if (allowed(rule, rel, lineText)) return;
      const before = source.slice(0, index);
      errors.push({ rule, file: rel, line: before.split("\n").length, col: index - before.lastIndexOf("\n"), message });
    };
    // A class string: the text between quotes or backticks on one line.
    for (const m of source.matchAll(/(["'`])([^"'`\n]*?)\1/g)) {
      const cls = m[2];
      if (!/\b(text|border|bg|rounded|flex|px|py|p|mt|mb|ml|mr|gap|inline|block|font)-/.test(cls)) continue;
      const tokens = cls.split(/\s+/);
      const plain = (t) => !t.includes(":") || /^(sm|md|lg|xl|2xl|group-hover|group-open|hover|focus|focus-visible|open|aria-[a-z]+|data-[a-z-]+|\[[^\]]*\]):/.test(t) === false ? !t.includes(":") : !/^(placeholder|disabled|hover|focus|focus-visible|active|group-hover|peer-[a-z-]+):/.test(t);
      const textTokens = tokens.filter((t) => /(^|:)text-(zinc-500|zinc-600|fg-subtle|fg-disabled)$/.test(t) && plain(t));
      if (tokens.some((t) => /(^|:)text-(zinc-600|fg-disabled)$/.test(t) && plain(t))) {
        report("low-contrast", m.index, "text-fg-disabled is about 2.6:1 on the dark background: readable text is text-fg-muted or lighter (fg-disabled is for disabled states)");
      } else if (textTokens.some((t) => /text-(zinc-500|fg-subtle)$/.test(t)) && tokens.includes("text-xs")) {
        report("low-contrast", m.index, "text-fg-subtle at text-xs is under 4.5:1: use text-fg-muted for small text");
      }
      if (tokens.some((t) => /(^|:)text-\[(10|11)px\]$/.test(t))) {
        report("low-contrast", m.index, "text smaller than 12px: text-xs is the smallest size");
      }
      if (tokens.some((t) => /(^|:)border-dashed$/.test(t))) {
        report("dashed-box", m.index, "a dashed placeholder box reads as unfinished: use <EmptyState> (components/empty-state.tsx) on a solid card");
      }
    }
    // button-copy: a local class string named like a button.
    if (rel !== BUTTON_HOME) {
      for (const m of source.matchAll(/\bconst\s+([A-Za-z_]*[Bb]utton[A-Za-z_]*|[A-Za-z_]*[Bb]tn[A-Za-z_]*)\s*(?::\s*string\s*)?=\s*["'`]/g)) {
        report("button-copy", m.index, `a local button style (${m[1]}): use buttonClass(variant, size) from components/ui.ts`);
      }
      for (const m of source.matchAll(/\$\{\s*(primaryButton|secondaryButton|dangerButton|ghostButton|smallPrimaryButton|smallSecondaryButton|smallDangerButton|buttonClass\([^)]*\))\s*\}[^"'`\n]*?\s!(min-h|h|px|py|p|text)-/g)) {
        report("button-copy", m.index, "an !important size override on a shared button: pick the size with buttonClass(variant, \"sm\")");
      }
    }
  }

  // font-mono: counted, outside its homes.
  if (!MONO_HOMES.has(rel)) {
    for (const m of source.matchAll(/\bfont-mono\b/g)) {
      const before = source.slice(0, m.index);
      reports.fontMono.push({ rule: "font-mono", file: rel, line: before.split("\n").length, col: 1, message: "font-mono outside <Code>" });
    }
  }

  // old-chat-name: every string and JSX text, in .ts files too (route labels,
  // usage names), whatever its attribute, except imports and bare keys.
  {
    const any = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    any.forEachChild(function words(node) {
      const literal =
        ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
      if (literal && !inImport(node)) {
        const text = ts.isJsxText(node) ? node.getText() : node.text;
        const key = /^brain$/i.test(text.trim()) && !ts.isJsxText(node);
        if (!key && OLD_CHAT_NAME.test(text)) {
          hit(errors, "old-chat-name", rel, any, node.getStart(), `"${text.trim().slice(0, 60)}": the chat is called Chat and its sources Knowledge`, text);
        }
      }
      node.forEachChild(words);
    });
  }

  if (!tsx) continue;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const htmlFor = new Set();
  let htmlForExpr = false;
  sf.forEachChild(function scan(node) {
    if (ts.isJsxAttribute(node) && node.name.getText() === "htmlFor") {
      const t = staticText(node.initializer);
      if (t) htmlFor.add(t);
      else htmlForExpr = true;
    }
    node.forEachChild(scan);
  });

  sf.forEachChild(function visit(node) {
    const copy = copyOf(node);
    if (copy) {
      if (MODEL_NAME.test(copy)) {
        hit(errors, "model-name", rel, sf, node.getStart(), `model name in page text ("${copy.match(MODEL_NAME)[0]}"): read it from lib/models.ts`, copy);
      }
      for (const j of JARGON) {
        if (j.re.test(copy)) hit(errors, "jargon", rel, sf, node.getStart(), `"${copy.match(j.re)[0]}" in UI copy. ${j.say}`, copy);
      }
    }
    // An arrow glyph in anything a person reads, even a one-word string ("→").
    if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const text = ts.isJsxText(node) ? node.getText() : node.text;
      const attr = ts.isJsxText(node) ? null : attrName(node);
      if (ARROWS.test(text) && !(attr && NOT_COPY_ATTRS.has(attr)) && !inImport(node) && !laterFor(rel)) {
        hit(errors, "arrow-glyph", rel, sf, node.getStart(), `an arrow glyph ("${text.match(ARROWS)[0]}") in UI copy: write the words, or use ChevronRightIcon`, text);
      }
    }

    const el = jsxTag(node);
    if (el) {
      const { map, spread } = attrs(el.opening);
      if (el.tag === "input" || el.tag === "textarea" || el.tag === "select") {
        const type = staticText(map.get("type"));
        const id = map.has("id") ? staticText(map.get("id")) : null;
        const labelled =
          spread ||
          type === "hidden" ||
          map.has("aria-label") ||
          map.has("aria-labelledby") ||
          insideLabel(node) ||
          (map.has("id") && (id === "" || htmlFor.has(id) || htmlForExpr));
        if (!labelled) {
          hit(reports.unlabeledInputs, "unlabeled-input", rel, sf, node.getStart(), `<${el.tag}> has no label (a <label htmlFor>, aria-label or aria-labelledby)`, el.opening.getText());
        }
      }
      {
        const raw = map.get("className")?.getText() ?? "";
        const role = staticText(map.get("role"));
        const control =
          el.tag === "button" || el.tag === "label" || el.tag === "th" || role === "tab" || role === "button" ||
          /\b(primaryButton|secondaryButton|dangerButton|ghostButton|smallPrimaryButton|smallSecondaryButton|smallDangerButton|buttonClass|linkButton)\b/.test(raw);
        if (control && /(\bwrap-anywhere\b|overflow-wrap:anywhere)/.test(raw)) {
          hit(errors, "anywhere-on-control", rel, sf, node.getStart(), `wrap-anywhere on a <${el.tag}>: a squeezed row would cut its words mid-word. Put it on the inner element that holds the long string, keep the words whole`, el.opening.getText());
        }
      }
      if (el.tag === "select" || el.tag === "datalist") {
        const start = node.getStart();
        const above = source.slice(source.lastIndexOf("\n", source.lastIndexOf("\n", start - 1) - 1) + 1, start);
        if (!/ui-lint-allow native-select:\s*\S/.test(above)) {
          hit(errors, "native-select", rel, sf, start, `a native <${el.tag}>: the browser draws its list in the system's look. Use <Select> (components/select.tsx), <Combobox> or <SuggestInput>; a case that must stay native needs \`ui-lint-allow native-select: <reason>\` in a comment on the line above`, el.opening.getText());
        }
      }
      if (el.tag === "pre" && !PRE_HOMES.has(rel)) {
        hit(reports.pre, "pre", rel, sf, node.getStart(), "a hand-rolled <pre>: use <CodeBlock> (components/code-block.tsx)", el.opening.getText());
      }
      if (el.tag === "button" || el.tag === "Link" || el.tag === "a") {
        const init = map.get("className");
        const cls = staticText(init);
        const raw = init ? init.getText() : "";
        // An action button: one of the shared button classes, or a hand-rolled
        // pill (rounded-lg, px-4). Full-width rows, list items and pickers
        // (text-left, justify-between) are not buttons in this sense.
        const action = /\b(primaryButton|secondaryButton|dangerButton|ghostButton|buttonClass)\b/.test(raw) || (/\brounded-lg\b/.test(cls) && /\bpx-4\b/.test(cls));
        const row = /\b(text-left|justify-between)\b/.test(cls);
        if (action && !row && wideFromSm(cls)) {
          hit(reports.wideButtons, "wide-button", rel, sf, node.getStart(), "full-width button from sm: up; use fullWidthOnPhone (w-full sm:w-auto)", cls);
        }
      }
    }
    node.forEachChild(visit);
  });
}

// ── One top bar per page ───────────────────────────────────────────
//
// The shell draws exactly one top bar (components/top-bar.tsx). Every page
// must be named in the route map, and no page draws a heading, a back link or
// a breadcrumb of its own: <PageHeader> does that through the bar.

const ROUTES_FILE = path.join(SRC, "lib", "routes.ts");
const routeKeys = new Set([...fs.readFileSync(ROUTES_FILE, "utf8").matchAll(/^\s*"(\/[^"]*)":\s*\{/gm)].map((m) => m[1]));
/** Files that may draw an <h1>: the bar, PageHeader, Markdown renderers, the screens shown before the shell. */
const H1_HOMES = new Set([
  "src/components/top-bar.tsx",
  "src/components/page.tsx",
  "src/components/markdown.tsx",
  "src/components/chat-markdown.tsx",
  "src/components/client-shell.tsx",
]);

function textHit(rule, rel, text, index, message, match) {
  if (allowed(rule, rel, match)) return;
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  const col = index - before.lastIndexOf("\n");
  errors.push({ rule, file: rel, line, col, message });
}

for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  const text = fs.readFileSync(file, "utf8");
  const page = rel.match(/^src\/app\/(.*)page\.tsx$/);
  if (page) {
    const route = "/" + page[1].replace(/\/$/, "");
    if (!routeKeys.has(route)) textHit("page-route", rel, text, 0, `${route} has no entry in src/lib/routes.ts; add its label and parent`, route);
  }
  if (!rel.endsWith(".tsx")) continue;
  if (!H1_HOMES.has(rel)) {
    for (const m of text.matchAll(/<h1[\s>]/g)) {
      textHit("page-header", rel, text, m.index, "raw <h1>: use <PageHeader> (an item's page: <PageHeader detail>)", text.slice(m.index, text.indexOf("\n", m.index)));
    }
  }
  if (rel.startsWith("src/app/")) {
    for (const m of text.matchAll(/←/g)) {
      textHit("page-header", rel, text, m.index, "a back link: the top bar's trail (and its back arrow on a phone) goes up a level", text.slice(text.lastIndexOf("\n", m.index) + 1, text.indexOf("\n", m.index)).trim());
    }
  }
  if (rel !== "src/components/top-bar.tsx") {
    for (const m of text.matchAll(/aria-label="Breadcrumb"/g)) {
      textHit("page-header", rel, text, m.index, "a breadcrumb of its own: the top bar draws the trail from src/lib/routes.ts", m[0]);
    }
  }
}


// ── Design tokens ──────────────────────────────────────────────────
//
// One type ramp, one spacing scale, colors only from the token files
// (DESIGN.md). Errors, with an explicit escape hatch for the rare real case.

const TOKEN_FILES = new Set(["src/app/tokens.css", "src/lib/tokens.ts"]);
/**
/**
 * Files the token rules skip for now: the Pull requests pages, which another
 * change is rebuilding right now. They adopt the rules when it lands; take a
 * path off this list in the change that moves it.
 */
const TOKENS_LATER = [/^src\/app\/prs\//];
const tokensLater = (rel) => TOKENS_LATER.some((re) => re.test(rel));
const SPACE_STEPS = new Set(["0", "px", "0.5", "1", "1.5", "2", "2.5", "3", "4", "5", "6", "8", "10", "12", "16", "20", "24", "auto", "full"]);
const SPACE = /^-?(px|py|pt|pb|pl|pr|ps|pe|p|mx|my|mt|mb|ml|mr|ms|me|m|gap-x|gap-y|gap|space-x|space-y)-(.+)$/;
const PALETTE = /^(text|bg|border|border-[xytblr]|divide|ring|outline|fill|stroke|placeholder|decoration|accent|caret)-(zinc|neutral|gray|slate|stone|emerald|green|amber|yellow|red|rose|sky|cyan|blue|indigo|teal|orange|violet|purple|pink|fuchsia|lime)-\d{2,3}(\/\S+)?$/;
const PALETTE_WB = /^(text|bg|border|divide|ring|outline|fill|stroke|placeholder|decoration)-(white|black)(\/\S+)?$/;
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;

/** A token's base: the class without its variants (`md:hover:`) and `!`. */
function baseOf(tok) {
  let cut = -1;
  for (let k = 0, depth = 0; k < tok.length; k++) {
    if (tok[k] === "[") depth++;
    else if (tok[k] === "]") depth--;
    else if (tok[k] === ":" && depth === 0) cut = k;
  }
  return tok.slice(cut + 1).replace(/^!/, "");
}

function escaped(lines, lineIdx, rule, fileText) {
  const re = new RegExp(`ui-lint-allow ${rule}:\\s*\\S`);
  if (re.test(lines[lineIdx]) || (lineIdx > 0 && re.test(lines[lineIdx - 1]))) return true;
  return new RegExp(`ui-lint-allow-file ${rule}:\\s*\\S`).test(fileText.split("\n").slice(0, 20).join("\n"));
}

const rawColors = [];
function walkCss(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkCss(p));
    else if (e.name.endsWith(".css")) out.push(p);
  }
  return out.sort();
}

for (const file of [...walk(SRC), ...walkCss(SRC)]) {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  if (TOKEN_FILES.has(rel) || tokensLater(rel)) continue;
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  const push = (rule, lineIdx, col, message) => {
    if (escaped(lines, lineIdx, rule, text)) return;
    errors.push({ rule, file: rel, line: lineIdx + 1, col: col + 1, message });
  };
  lines.forEach((line, i) => {
    const comment = /^\s*(\/\/|\*|\/\*)/.test(line);
    // Hex colors, in code and CSS (not in comments: "pull request #412").
    if (!comment) {
      for (const m of line.matchAll(HEX)) {
        const h = m[0].slice(1);
        const digitsOnly = /^\d+$/.test(h);
        if (digitsOnly && h.length < 6 && !/^0+$/.test(h)) continue; // an issue or PR number
        push("raw-hex", i, m.index, `raw color ${m[0]}: use a semantic class (text-fg-muted, bg-warn-soft) or TOKENS from src/lib/tokens.ts`);
      }
      if (/\bfontSize:\s*["'`]?\d/.test(line)) push("type-ramp", i, line.search(/fontSize/), "a font size written as a number: use a text-* class, or CHART.fontSize from src/lib/tokens.ts in a chart");
    }
    if (file.endsWith(".css") || comment) return;
    for (const m of line.matchAll(/(^|[\s"'`{(])([!\w:\-\[\]\/.%(),+=&>*@]+)(?=$|[\s"'`})])/g)) {
      const tok = m[2].includes("[") ? m[2] : m[2].replace(/[),.]+$/, "");
      const base = baseOf(tok);
      const col = m.index + m[1].length;
      if (/^text-\[\d*\.?\d+(px|rem|em|pt|%)\]$/.test(base)) push("type-ramp", i, col, `${tok}: an arbitrary font size. Use the ramp: text-xs 13, text-sm 15, text-base 16, text-lg 18, text-xl 20, text-2xl 24, text-3xl 32 (inline code: text-code-inline)`);
      else if (/^text-([4-9]xl)$/.test(base)) push("type-ramp", i, col, `${tok}: past the ramp; text-3xl (32px) is the largest`);
      else if (/^font-(thin|extralight|light|bold|extrabold|black)$/.test(base)) push("type-ramp", i, col, `${tok}: three weights only, font-normal, font-medium and font-semibold`);
      else if (/^rounded(-[trblse]{1,2})?-\[/.test(base)) push("radius-scale", i, col, `${tok}: an arbitrary radius. Use rounded-sm (4), rounded-md (6), rounded-lg (8), rounded-xl (12) or rounded-full`);
      else if (base === "uppercase") push("type-ramp", i, col, "uppercase: labels and group headers are sentence case (DESIGN.md, Lists); a heading is <SectionHeading> or text-section-title");
      else if (/^leading-\[\d*\.?\d+(px|rem|em)?\]$/.test(base)) push("type-ramp", i, col, `${tok}: each size has its own line height; use leading-none, leading-tight or leading-relaxed if it must change`);
      const sp = base.match(SPACE);
      if (sp) {
        const v = sp[2].replace(/!$/, "");
        if (v.startsWith("[")) {
          if (!/(var\(|env\()/.test(v)) push("spacing-scale", i, col, `${tok}: an arbitrary spacing value. Use a step of the 4px scale (DESIGN.md)`);
        } else if (/^\d/.test(v) && !SPACE_STEPS.has(v)) {
          push("spacing-scale", i, col, `${tok}: off the spacing scale (0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24)`);
        }
      }
      if (PALETTE.test(base) || PALETTE_WB.test(base)) rawColors.push({ rule: "raw-color", file: rel, line: i + 1, col: col + 1, message: `${tok}: a palette color; use its semantic token (DESIGN.md, Colors)` });
    }
  });
}

// token-drift: src/lib/tokens.ts mirrors tokens.css.
{
  const css = fs.readFileSync(path.join(SRC, "app", "tokens.css"), "utf8");
  const ts_ = fs.readFileSync(path.join(SRC, "lib", "tokens.ts"), "utf8");
  // tokens.ts mirrors the :root values (the dark theme), not [data-theme="light"].
  const rootCss = css.slice(css.indexOf(":root {"), css.indexOf("\n}", css.indexOf(":root {")));
  const cssVals = Object.fromEntries([...rootCss.matchAll(/--ch-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
  const body = ts_.slice(ts_.indexOf("export const TOKENS"), ts_.indexOf("} as const"));
  for (const m of body.matchAll(/^\s*"?([\w-]+)"?:\s*"([^"]+)"/gm)) {
    if (cssVals[m[1]] !== m[2].toLowerCase()) {
      errors.push({ rule: "token-drift", file: "src/lib/tokens.ts", line: ts_.slice(0, ts_.indexOf("export const TOKENS") + m.index).split("\n").length + 1, col: 1, message: `${m[1]} is ${m[2]} here but ${cssVals[m[1]] ?? "missing"} in src/app/tokens.css (--ch-${m[1]})` });
    }
  }
}

// ── Baselines ──────────────────────────────────────────────────────

const unlabeledByFile = {};
for (const h of reports.unlabeledInputs) unlabeledByFile[h.file] = (unlabeledByFile[h.file] || 0) + 1;

if (UPDATE) {
  const next = {
    "//": "Counts the UI lint tolerates today. Lower them as pages are fixed; `node scripts/ui-lint.mjs --update-baseline` rewrites this file.",
    fontMono: reports.fontMono.length,
    pre: reports.pre.length,
    wideButtons: reports.wideButtons.length,
    unlabeledInputs: Object.fromEntries(Object.entries(unlabeledByFile).sort()),
    rawColors: rawColors.length,
  };
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(next, null, 2) + "\n");
  console.log(`Baseline written: font-mono ${next.fontMono}, wide buttons ${next.wideButtons}, unlabeled inputs ${reports.unlabeledInputs.length}`);
}

const known = baseline.unlabeledInputs || {};
for (const [file, n] of Object.entries(unlabeledByFile)) {
  const allowedCount = known[file] || 0;
  if (n > allowedCount) {
    for (const h of reports.unlabeledInputs.filter((x) => x.file === file)) {
      errors.push({ ...h, message: `${h.message} (${file} has ${n}, baseline ${allowedCount})` });
    }
  }
}

function print(h, level) {
  const where = `${h.file}:${h.line}:${h.col}`;
  console.log(`${level === "error" ? "error" : "warn "}  ${where}  ${h.rule}  ${h.message}`);
  if (GITHUB) console.log(`::${level} file=${REPO_PREFIX}/${h.file},line=${h.line},col=${h.col},title=${h.rule}::${h.message}`);
}

for (const e of errors) print(e, "error");

const monoBase = baseline.fontMono ?? 0;
const wideBase = baseline.wideButtons ?? 0;
const preBase = baseline.pre ?? 0;
const colorBase = baseline.rawColors ?? 0;
if (rawColors.length > colorBase) {
  for (const h of rawColors) print(h, "warning");
  errors.push({ rule: "raw-color", file: "scripts/ui-lint-baseline.json", line: 1, col: 1, message: `${rawColors.length} palette color classes, more than the baseline ${colorBase}: use the semantic tokens (DESIGN.md)` });
  print(errors[errors.length - 1], "error");
}
const unlabeledBase = Object.values(known).reduce((a, b) => a + b, 0);
if (reports.fontMono.length > monoBase) for (const h of reports.fontMono) print(h, "warning");
if (reports.pre.length > preBase) for (const h of reports.pre) print(h, "warning");
if (reports.wideButtons.length > wideBase) for (const h of reports.wideButtons) print(h, "warning");
else for (const h of reports.wideButtons) console.log(`warn   ${h.file}:${h.line}:${h.col}  wide-button  ${h.message}`);

console.log("");
console.log(`font-mono outside <Code>:   ${reports.fontMono.length} (baseline ${monoBase})${reports.fontMono.length < monoBase ? "  lower than the baseline: run --update-baseline" : ""}`);
console.log(`<pre> outside <CodeBlock>:   ${reports.pre.length} (baseline ${preBase})${reports.pre.length < preBase ? "  lower than the baseline: run --update-baseline" : ""}`);
console.log(`palette color classes:       ${rawColors.length} (baseline ${colorBase})${rawColors.length < colorBase ? "  lower than the baseline: run --update-baseline" : ""}`);
console.log(`wide buttons from sm: up:   ${reports.wideButtons.length} (baseline ${wideBase})`);
console.log(`inputs without a label:     ${reports.unlabeledInputs.length} (baseline ${unlabeledBase})${reports.unlabeledInputs.length < unlabeledBase ? "  lower than the baseline: run --update-baseline" : ""}`);
console.log(errors.length ? `\n${errors.length} UI lint error${errors.length === 1 ? "" : "s"}.` : "\nUI lint passed.");
process.exit(errors.length ? 1 : 0);
