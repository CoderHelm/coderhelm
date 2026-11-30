#!/usr/bin/env node
// Example data stays made up. The test fixtures and mocks (dashboard/e2e),
// the dashboard's own placeholders (dashboard/src), the docs and their
// examples (docs/content, docs/examples) and the marketing site (src) are
// public, so their examples come from one made-up world (an online
// bookstore, a marina) and stay in it. This fails on a short list of words
// that fall outside that world, so examples don't drift. Runs with `npm run lint`.
//
// A file that needs one of the words for its own reason goes in ALLOWED with
// the words it may use and why. `--self-test` checks the matcher and the
// allow list on planted text and exits non-zero if either is wrong.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** What is checked, from the repository root. */
const DIRS = ["dashboard/e2e", "dashboard/src", "docs/content", "docs/examples", "src"];
const EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".mdx", ".yaml", ".yml", ".py", ".html", ".txt"]);

/** The words, whole and in any case, with their plurals. A space may be a hyphen or nothing; a hyphen may be nothing, never a space. */
export const WORDS = ["membership", "summer camp", "rink", "waiver", "drop-in", "class schedule", "punch card", "venue"];

/** Files that may use some of the words, and why. Paths from the repository root. */
const ALLOWED = {
  "src/content/legal/terms.ts": { words: ["waiver", "venue"], why: "the terms of service: a legal waiver clause and the courts' venue, not example data" },
};

const PATTERN = new RegExp(`\\b(${WORDS.map((w) => w.replace(/-/g, "-?").replace(/\s/g, "[-\\s]?")).join("|")})s?\\b`, "gi");
const norm = (w) => w.toLowerCase().replace(/[-\s]/g, "").replace(/s$/, "");

/** The hits in one file's text: [{ line, word }], minus what ALLOWED lets that file use. */
export function hits(rel, text, allowed = ALLOWED) {
  const ok = new Set((allowed[rel]?.words ?? []).map(norm));
  const out = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(PATTERN)) if (!ok.has(norm(m[1]))) out.push({ line: i + 1, word: m[0] });
  });
  return out;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXTS.has(path.extname(e.name))) out.push(p);
  }
  return out;
}

function selfTest() {
  const fail = [];
  const expect = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
  expect("a planted hit", hits("dashboard/e2e/x.ts", 'title: "Add a Membership page"').map((h) => h.word), ["Membership"]);
  expect("plurals and spacing", hits("docs/content/x.mdx", "two rinks, a dropin, the summer-camps page").map((h) => h.word), ["rinks", "dropin", "summer-camps"]);
  expect("whole words only", hits("dashboard/e2e/x.ts", "printer, drinking, brink, venues2, membershipId"), []);
  expect("a plain phrase that only looks close", hits("dashboard/e2e/x.ts", "a drop in latency"), []);
  expect("an allowed word in its file", hits("src/content/legal/terms.ts", "a waiver of venue"), []);
  expect("an allowed file's other words", hits("src/content/legal/terms.ts", "a membership waiver").map((h) => h.word), ["membership"]);
  expect("allowed only in its own file", hits("src/content/other.ts", "a waiver").map((h) => h.word), ["waiver"]);
  if (fail.length) {
    console.error(`fixture-words self-test failed:\n  ${fail.join("\n  ")}`);
    process.exit(1);
  }
  console.log("fixture-words self-test: ok");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes("--self-test")) selfTest();
  else {
    const found = [];
    for (const d of DIRS) for (const f of walk(path.join(REPO, d))) {
      const rel = path.relative(REPO, f).split(path.sep).join("/");
      for (const h of hits(rel, fs.readFileSync(f, "utf8"))) found.push(`${rel}:${h.line}: "${h.word}"`);
    }
    for (const f of Object.keys(ALLOWED)) if (!fs.existsSync(path.join(REPO, f))) found.push(`${f}: in ALLOWED but missing; remove it from the list`);
    if (found.length) {
      console.error(`Example data uses a word from the fixture word list. Use the made-up world instead (an online bookstore, a marina), or add the file to ALLOWED in dashboard/scripts/fixture-words.mjs with why:\n  ${found.join("\n  ")}`);
      process.exit(1);
    }
    console.log("fixture-words: ok");
  }
}
