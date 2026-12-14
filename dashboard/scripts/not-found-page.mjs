#!/usr/bin/env node
// After `next build` (npm runs it as postbuild): the 404 page
// (src/app/not-found.tsx, exported as out/404.html) is copied to
// out/errors/404.html, the file CloudFront serves with a 404 status for every
// address no page answers (infra/lib/app-stack.ts).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const page = path.join(OUT, "404.html");
if (!fs.existsSync(page)) throw new Error("No out/404.html: run next build first.");
fs.mkdirSync(path.join(OUT, "errors"), { recursive: true });
fs.copyFileSync(page, path.join(OUT, "errors", "404.html"));
