#!/usr/bin/env node
// Links are built in one place. A GitHub or Jira address, or a run or review
// session page, joined by hand in a component is how a link ends up missing
// the owner, pointing at issue 0, or ignoring the team's own Jira site, so
// every one comes from src/lib/links.ts (prUrl, issueUrl, commitUrl, fileUrl,
// compareUrl, ticketUrl, runHref, reviewSessionHref, prPanelHref ...).
// Runs with `npm run lint`. Comments and placeholder text are not checked.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILDER = "src/lib/links.ts";

const PATTERNS = [
  [/github\.com\/[^"'`\s]*\$\{/, "a GitHub address built by hand: use prUrl, issueUrl, commitUrl, fileUrl, compareUrl, repoUrl or userUrl"],
  [/\/(?:pull|issues|commit|blob|compare)\/\$\{/, "a GitHub path built by hand: use src/lib/links.ts"],
  [/\/browse\/\$\{|atlassian\.net\/browse/, "a Jira address built by hand: use ticketUrl with the team's Jira site"],
  [/\/runs\/detail\/?\?id=/, "a run page address built by hand: use runHref"],
  [/\/reviewer\/session\/?\?id=\$\{/, "a review session address built by hand: use reviewSessionHref"],
];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const problems = [];
for (const file of walk(path.join(ROOT, "src"))) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  if (rel === BUILDER) continue;
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || /placeholder=/.test(line)) return;
    // A link inside a string that only describes the address (api paths) is not a page link.
    if (/["'`]\/api\//.test(line)) return;
    for (const [re, why] of PATTERNS) if (re.test(line)) problems.push(`${rel}:${i + 1}: ${why}\n    ${t.slice(0, 140)}`);
  });
}

if (process.argv.includes("--self-test")) {
  const bad = ["`https://github.com/${r}/pull/${n}`", "`/runs/detail?id=${id}`", "`${site}/browse/${key}`"];
  const ok = bad.filter((s) => PATTERNS.some(([re]) => re.test(s)));
  if (ok.length !== bad.length) {
    console.error("no-hand-built-links self-test: a hand-built link went unnoticed");
    process.exit(1);
  }
  console.log("no-hand-built-links self-test passed");
  process.exit(0);
}

if (problems.length) {
  console.error(`Hand-built links (${problems.length}). Build them in ${BUILDER}:\n` + problems.join("\n"));
  process.exit(1);
}
console.log("no-hand-built-links: ok");
