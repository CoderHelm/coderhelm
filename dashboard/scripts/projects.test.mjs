// Unit tests for "How this repo runs on your machine": the suggestion
// before anything is saved, the team's command list, the person's allowed
// commands, and the run page's "Works in" and "Your files" lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { current, isOn, teamAllows, withCommand, worksIn, yourFiles, usedLines, shellLine } from "../src/lib/projects.ts";

const found = {
  repo: "acme/web",
  clones: [{ path: "~/code/web", branch: "main", uncommitted: 3 }],
  files: [
    { path: ".env.local", kind: "env", bytes: 412 },
    { path: ".claude/settings.local.json", kind: "claude", bytes: 90 },
    { path: "certs/", kind: "cert", bytes: 9_000_000, dir: true, too_big: true },
  ],
  setup: ["pnpm install --frozen-lockfile", "make setup"],
  checks: ["pnpm run test", "pnpm run lint"],
  workdirs: [],
  shell: { shell: "zsh", ok: true, managers: ["mise"], versions: ["node 22.11.0"] },
  ports: [{ port: 3000, from: "Next.js", in_use: true }],
  port_var: "PORT",
};

test("before a save, the runner's findings are the suggestion", () => {
  const p = current(found, undefined);
  assert.equal(p.confirmed, false);
  assert.equal(p.clone, "~/code/web");
  assert.equal(p.copy, "your_clone");
  assert.deepEqual(p.files, [".env.local"]);
  assert.equal(p.setup, "pnpm install --frozen-lockfile");
  assert.equal(p.port_var, "PORT");
  const saved = { confirmed: true, clone: "~/code/web", copy: "own_copy", files: [], setup: "" };
  assert.equal(current(found, saved).copy, "own_copy");
  assert.equal(current(undefined, undefined).copy, "own_copy");
});

test("the team's list decides, with a trailing star for arguments", () => {
  const team = [{ shape: "pnpm run *", repo: "*" }, { shape: "make test", repo: "acme/api" }];
  assert.ok(teamAllows("pnpm run test", team, "acme/web"));
  assert.ok(teamAllows("pnpm  run   lint", team, "acme/web"));
  assert.ok(!teamAllows("pnpm install", team, "acme/web"));
  assert.ok(!teamAllows("make test", team, "acme/web"));
  assert.ok(teamAllows("make test", team, "acme/api"));
});

test("checks are saved into the machine's allowed commands", () => {
  let list = withCommand([], "acme/web", "pnpm run test", true, "Found in package.json");
  assert.deepEqual(list, [{ shape: "pnpm run test", repo: "acme/web", note: "Found in package.json", on: true }]);
  list = withCommand(list, "acme/web", "pnpm run test", false, "x");
  assert.equal(list.length, 1);
  assert.ok(!isOn(list, "acme/web", "pnpm run test"));
  assert.deepEqual(withCommand([], "acme/web", "pnpm run lint", false, "x"), []);
});

test("the run page tells the truth about where it worked", () => {
  assert.equal(worksIn(null, "acme/web").main, "CoderHelm's own copy of acme/web");
  assert.equal(yourFiles(null).main, "Not touched");
  const u = { copy: "your_clone", clone: "~/code/web", base: "4f2a9c1d0b7e", files: [".env.local"], shell: "login", managers: ["mise"], setup: { command: "pnpm install", ok: true, seconds: 41 }, port_var: "PORT", port: 51734 };
  assert.equal(worksIn(u, "acme/web").main, "A separate copy of ~/code/web");
  assert.equal(worksIn(u, "acme/web").sub, "From the latest code on GitHub at 4f2a9c1");
  // Plain words: none of git's own.
  for (const t of [worksIn(u, "acme/web").main, worksIn(u, "acme/web").sub, worksIn(null, "acme/web").sub]) assert.doesNotMatch(t, /worktree|origin|base branch|LFS/i);
  assert.match(yourFiles(u).sub, /Copied in, never uploaded: \.env\.local/);
  const lines = usedLines(u);
  assert.ok(lines.includes("Setup pnpm install passed in 41 s"));
  assert.ok(lines.includes("PORT=51734, a free port for this run"));
  const fell = { copy: "own_copy", shell: "runner", shell_note: "Your zsh didn't answer within 15 seconds. This run used the runner's PATH.", notes: ["Your clone at ~/code/web wasn't there or points at another repo now; this run used CoderHelm's own copy."] };
  assert.match(worksIn(fell, "acme/web").sub, /wasn't there/);
  assert.ok(usedLines(fell).some((l) => l.includes("didn't answer")));
});

test("the shell line names the shell, managers and versions", () => {
  assert.equal(shellLine(found.shell, "login"), "Your zsh login shell · mise · node 22.11.0");
  assert.match(shellLine(found.shell, "runner"), /runner's own PATH/);
  assert.equal(shellLine({ shell: "zsh", ok: false, note: "Your zsh didn't answer within 15 seconds." }, "login"), "Your zsh didn't answer within 15 seconds.");
});
