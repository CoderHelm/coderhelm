// The pages the server's notifications, emails and digest link to
// (coderhelm-platform: common::local_runs::links::Page) must stay real
// pages. The platform checks every link it builds against its copy of
// src/lib/routes.ts; this checks the other side: renaming or removing one
// of these pages fails here, before a notification links to nothing.
// Runs with `npm run test:unit`.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Every page a server-built link opens (keep in step with `Page`). */
export const SERVER_LINKED_PAGES = ["/runs/detail", "/foryou/answer", "/settings/notifications", "/foryou", "/machine"];

function routeKeys() {
  const src = fs.readFileSync(path.join(ROOT, "src/lib/routes.ts"), "utf8");
  return new Set([...src.matchAll(/^\s*"(\/[^"]*)":\s*\{/gm)].map((m) => m[1]));
}

test("every page the server links to is a listed page with a page file", () => {
  const keys = routeKeys();
  assert.ok(keys.size > 50, "the route list was read");
  for (const p of SERVER_LINKED_PAGES) {
    assert.ok(keys.has(p), `${p} is not in src/lib/routes.ts`);
    const file = path.join(ROOT, "src/app", p, "page.tsx");
    assert.ok(fs.existsSync(file), `${p} has no page (src/app${p}/page.tsx)`);
  }
});

test("the answer page reads the run from ?run= and the run page from ?id=", () => {
  const answer = fs.readFileSync(path.join(ROOT, "src/app/foryou/answer/page.tsx"), "utf8");
  const files = fs.readdirSync(path.join(ROOT, "src/app/foryou/answer")).map((f) => fs.readFileSync(path.join(ROOT, "src/app/foryou/answer", f), "utf8")).join("\n");
  assert.ok(answer.length > 0);
  assert.match(files, /get\("run"\)/, "the answer page reads ?run=");
  const run = fs.readFileSync(path.join(ROOT, "src/app/runs/detail/page.tsx"), "utf8");
  assert.match(run, /get\("id"\)/, "the run page reads ?id=");
});
