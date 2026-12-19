// The deploy workflow's scripts around `cdk deploy`, run against a stand-in
// `aws` command:
//
//   scripts/stack-health.sh  fails, naming the stuck resources, when a stack
//                            is in a failed rollback; passes otherwise.
//   scripts/invalidate.sh    retries a failed invalidation and never fails
//                            the deploy.

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const SCRIPTS = path.resolve(__dirname, "..", "..", "scripts");

/**
 * A stand-in `aws`: each call is appended to calls.log, and the answer comes
 * from the shell snippet given, with the arguments in "$*".
 */
function fakeAws(body: string): { dir: string; calls: () => string[] } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coderhelm-aws-"));
  const log = path.join(dir, "calls.log");
  fs.writeFileSync(
    path.join(dir, "aws"),
    `#!/usr/bin/env bash\necho "$*" >> ${JSON.stringify(log)}\n${body}\n`,
    { mode: 0o755 },
  );
  return {
    dir,
    calls: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : []),
  };
}

function run(script: string, aws: { dir: string }, args: string[], env: Record<string, string> = {}) {
  const res = spawnSync("bash", [path.join(SCRIPTS, script), ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${aws.dir}:${process.env.PATH}`, ...env },
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

test("stack-health: a healthy or missing stack passes", () => {
  const aws = fakeAws(`
case "$*" in
  *"--stack-name new"*) echo "An error occurred (ValidationError): Stack with id new does not exist" >&2; exit 254 ;;
  *) echo UPDATE_COMPLETE ;;
esac`);
  const r = run("stack-health.sh", aws, ["ok", "new"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /ok: UPDATE_COMPLETE/);
  assert.match(r.out, /new: not created yet/);
});

test("stack-health: a stack in UPDATE_ROLLBACK_FAILED fails and names the stuck resource", () => {
  const aws = fakeAws(`
case "$*" in
  "cloudformation describe-stacks"*) echo UPDATE_ROLLBACK_FAILED ;;
  "cloudformation list-stack-resources"*) printf 'SitePagesDeployment\\tCustom::CDKBucketDeployment\\tUPDATE_FAILED\\tThe invalidation was not confirmed\\n' ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac`);
  const r = run("stack-health.sh", aws, ["stuck"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /::error title=stuck is UPDATE_ROLLBACK_FAILED::/);
  assert.match(r.out, /Resources that failed: SitePagesDeployment\./);
  assert.match(r.out, /SitePagesDeployment \(Custom::CDKBucketDeployment\) UPDATE_FAILED: The invalidation was not confirmed/);
  assert.match(r.out, /continue-update-rollback --stack-name stuck/);
  // It only reads; it never continues the rollback or skips a resource itself.
  assert.ok(!aws.calls().some((c) => /continue-update-rollback/.test(c)), aws.calls().join("\n"));
});

test("stack-health: an unreadable status fails rather than deploying blind", () => {
  const aws = fakeAws(`echo "An error occurred (AccessDenied)" >&2; exit 254`);
  const r = run("stack-health.sh", aws, ["any"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Could not read the status of any/);
});

test("invalidate: invalidates each stack's distribution and waits for it", () => {
  const aws = fakeAws(`
case "$*" in
  *"--stack-name nodist"*) echo None ;;
  "cloudformation describe-stacks"*) echo EDIST ;;
  "cloudfront create-invalidation"*) echo I1 ;;
  "cloudfront wait"*) exit 0 ;;
esac`);
  const r = run("invalidate.sh", aws, ["site", "nodist"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /site: invalidation I1 completed/);
  assert.match(r.out, /nodist: no distribution/);
  const calls = aws.calls();
  assert.equal(calls.filter((c) => c.startsWith("cloudfront create-invalidation --distribution-id EDIST --paths /*")).length, 1);
  assert.ok(calls.some((c) => c === "cloudfront wait invalidation-completed --distribution-id EDIST --id I1"));
});

test("invalidate: a failing invalidation is retried, then a warning, never a failed deploy", () => {
  const aws = fakeAws(`
case "$*" in
  "cloudformation describe-stacks"*) echo EDIST ;;
  "cloudfront create-invalidation"*) echo "An error occurred (ServiceUnavailable)" >&2; exit 254 ;;
esac`);
  // No pause between attempts in the test.
  const r = run("invalidate.sh", aws, ["site"], { INVALIDATE_ATTEMPTS: "1" });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /::warning::site: CloudFront did not confirm an invalidation of EDIST after 1 attempts/);
});

test("invalidate: an invalidation CloudFront does not confirm is tried again", () => {
  const aws = fakeAws(`
case "$*" in
  "cloudformation describe-stacks"*) echo EDIST ;;
  "cloudfront create-invalidation"*) echo I1 ;;
  "cloudfront wait"*) echo "Waiter InvalidationCompleted failed: Max attempts exceeded" >&2; exit 255 ;;
esac`);
  const r = run("invalidate.sh", aws, ["site"], { INVALIDATE_ATTEMPTS: "2", INVALIDATE_PAUSE: "0" });
  assert.equal(r.code, 0, r.out);
  assert.equal(aws.calls().filter((c) => c.startsWith("cloudfront create-invalidation")).length, 2);
  assert.match(r.out, /::warning::/);
});
