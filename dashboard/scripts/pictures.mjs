#!/usr/bin/env node
// Retakes the pictures of the dashboard in the docs (docs/public/images) and
// on coderhelm.com (public/shots), light and dark, at 2x, in the pictures'
// font (e2e/picture-font.ts).
//
//   npm run pictures                      every picture
//   npm run pictures -- voyages phone     docs pictures whose name has one of the words
//   npm run pictures -- --site            only coderhelm.com's
//   npm run pictures -- --docs            only the docs'
//   --keep-build                          uses the build already in out/
//
// e2e/docs-pictures.json says which spec takes each docs picture. A new one
// goes there; docs/scripts/pictures.test.mjs fails for a picture without a
// line. Needs python3 with Pillow (WebP and AVIF). Look at every picture
// before you commit it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DASHBOARD = path.join(HERE, "..");
const REPO = path.join(DASHBOARD, "..");
const PORT = process.env.E2E_PORT || "3111";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const words = args.filter((a) => !a.startsWith("--"));
const docs = !flag("--site");
const site = !flag("--docs") && !words.length;

const raw = process.env.PICTURES_RAW_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "pictures-"));
const run = (cmd, argv, env = {}) => {
  const r = spawnSync(cmd, argv, { cwd: DASHBOARD, stdio: "inherit", env: { ...process.env, ...env } });
  return r.status === 0;
};
const must = (ok, what) => {
  if (!ok) {
    console.error(`pictures: ${what} failed. What was taken is in ${raw}`);
    process.exit(1);
  }
};

const local = `http://localhost:${PORT}`;
if (!flag("--keep-build")) must(run("npm", ["run", "build"], { NEXT_PUBLIC_API_URL: local, NEXT_PUBLIC_STREAM_URL: local }), "the build");

/** Runs specs with the folder their pictures go to in `env`. */
const take = (env, specs, more = {}, only) =>
  run("npx", ["playwright", "test", "--project=chromium", ...(only ? ["-g", only] : []), ...specs.map((s) => `e2e/${s}.spec.ts`)], { E2E_STATIC: "1", E2E_PORT: PORT, [env]: path.join(raw, env), ...more });

let ok = true;
if (docs) {
  const list = Object.entries(JSON.parse(fs.readFileSync(path.join(DASHBOARD, "e2e/docs-pictures.json"), "utf8"))).filter(([name]) => !words.length || words.some((w) => name.includes(w)));
  if (!list.length) must(false, `no docs picture named ${words.join(" or ")}; finding one`);
  // Specs with the same folder run together; `only` names the tests that take
  // the docs' pictures in a spec that takes many more.
  const runs = Map.groupBy(list, ([, p]) => `${p.env}\n${p.only ?? ""}`);
  for (const [key, pictures] of runs) {
    const [env, only] = key.split("\n");
    ok = take(env, [...new Set(pictures.map(([, p]) => p.spec))], {}, only) && ok;
  }
  ok = run("python3", ["-I", path.join(HERE, "docs-shots.py"), raw, path.join(REPO, "docs/public/images"), ...list.map(([name]) => name)]) && ok;
}
if (site) {
  const specs = fs.readdirSync(path.join(DASHBOARD, "e2e")).filter((f) => /^landing-shots.*\.spec\.ts$/.test(f)).map((f) => f.replace(".spec.ts", ""));
  ok = take("LANDING_SHOTS_DIR", [...specs, "navigator-shots"]) && ok;
  ok = take("LANDING_SHOTS_DIR", [...specs, "navigator-shots"], { LANDING_PHONE: "1" }) && ok;
  ok = take("SITE_SHOTS_DIR", ["chat", "selfhost"], { E2E_SHOTS_DIR: path.join(raw, "SITE_SHOTS_DIR") }) && ok;
  ok = run("python3", ["-I", path.join(HERE, "home-shots.py"), path.join(raw, "LANDING_SHOTS_DIR"), path.join(REPO, "public/shots/home")]) && ok;
  ok = run("python3", ["-I", path.join(HERE, "site-shots.py"), raw, path.join(REPO, "public/shots")]) && ok;
}
must(ok, "a spec or a picture (see above);");
console.log(`pictures: done. The uncropped ones are in ${raw}`);
