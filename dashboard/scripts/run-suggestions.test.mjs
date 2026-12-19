// Your machine's suggested commands: which a run would use, the person's own
// shown once, grouped by tool, and repo names without the shared org.
// `node --test scripts/run-suggestions.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { command, groupByTool, inEveryRepo, leftOut, planSuggestions, toolOf } from "../src/lib/run-rules.ts";
import { breakParts, oneOrg, repoName } from "../src/lib/repo-names.ts";

test("a wrapper runs the next word", () => {
  assert.deepEqual(command("rtk git diff *"), ["git", "diff"]);
  assert.equal(toolOf("rtk git status *"), "git");
  assert.equal(toolOf("npx vitest run *"), "vitest");
  assert.equal(toolOf("make test *"), "make");
  assert.equal(toolOf("rtk *"), "rtk");
});

test("what a run would use is kept", () => {
  for (const s of ["git commit *", "git reset *", "rtk git status *", "rtk npm test *", "npm run lint *", "make test *", "rtk cargo test *", "rtk pytest *", "go test ./... *", "pnpm run build *", "terraform fmt *", "git log --oneline *"]) {
    assert.equal(leftOut(s), null, s);
  }
});

test("what runs never get is left out", () => {
  assert.equal(leftOut("rtk aws *"), "never");
  assert.equal(leftOut("rtk gh *"), "never");
  assert.equal(leftOut("kubectl get pods *"), "never");
  assert.equal(leftOut("git push *"), "never");
  assert.equal(leftOut("rtk curl *"), "never");
});

test("plain shell and reading files need no rule", () => {
  for (const s of ["rtk wc *", "rtk grep *", "rtk ls *", "echo *", "sleep *", "head -n 50 *", "rtk tail *"]) assert.equal(leftOut(s), "no_rule", s);
  assert.equal(leftOut("date -u -v-3d +%s *"), "no_rule");
});

test("a one-off with its values pinned is left out", () => {
  assert.equal(leftOut("python3 -m json.tool --sort-keys *"), "one_off");
  assert.equal(leftOut("node -e 'console.log(1)' *"), "one_off");
  assert.equal(leftOut("./scripts/check.sh /Users/avery/tmp *"), "one_off");
});

test("the person's own suggestions show once, with the repos they were for; the repo's stay per repo", () => {
  const repos = ["o/a", "o/b"];
  const s = repos.flatMap((repo) => [
    { repo, shape: "make test *", from: "Makefile", default: true },
    { repo, shape: "git commit *", from: "your Claude settings" },
    { repo, shape: "rtk aws *", from: "your Claude settings" },
    { repo, shape: "date -u -v-3d +%s *", from: "Your Claude settings" },
  ]);
  s.push({ repo: "o/a", shape: "just seed *", from: "the repository's Claude settings" });
  const plan = planSuggestions(s, new Set(["o/b git commit *"]));
  assert.deepEqual(plan.personal, [{ shape: "git commit *", repos: ["o/a"] }]);
  assert.deepEqual(plan.left, [{ shape: "rtk aws *", why: "never" }, { shape: "date -u -v-3d +%s *", why: "no_rule" }]);
  assert.deepEqual(plan.byRepo.get("o/a")?.map((x) => x.shape), ["just seed *"]);
  assert.equal(plan.byRepo.get("o/b"), undefined);
  assert.equal(plan.defaults.get("o/b")?.length, 1);
});

test("groups by tool, biggest first", () => {
  const g = groupByTool([{ shape: "git log *" }, { shape: "make test *" }, { shape: "rtk git diff *" }, { shape: "npm run lint *" }]);
  assert.deepEqual(g.map((x) => [x.tool, x.items.length]), [["git", 2], ["make", 1], ["npm", 1]]);
});

test("a rule on in every repo is shown once", () => {
  const rules = [
    { repo: "o/a", shape: "git commit *", on: true },
    { repo: "o/b", shape: "git commit *", on: true },
    { repo: "o/a", shape: "just seed *", on: true },
    { repo: "o/b", shape: "make lint *", on: false },
    { repo: "o/a", shape: "make lint *", on: true },
  ];
  assert.deepEqual([...inEveryRepo(rules, ["o/a", "o/b"])], ["git commit *"]);
  assert.deepEqual([...inEveryRepo(rules, ["o/a"])], []);
});

test("repo names: the shared org said once, breaks only between words", () => {
  const repos = ["Fernway-Online-Shop-Engineering/terraform_platform", "Fernway-Online-Shop-Engineering/checkout-web"];
  const org = oneOrg(repos);
  assert.equal(org, "Fernway-Online-Shop-Engineering");
  assert.equal(repoName(repos[0], org), "terraform_platform");
  assert.equal(oneOrg(["a/x", "b/y"]), null);
  assert.equal(repoName("a/x", null), "a/x");
  assert.deepEqual(breakParts("stock-reservations-api"), ["stock-", "reservations-", "api"]);
  assert.deepEqual(breakParts("data_pipelines"), ["data_", "pipelines"]);
});
