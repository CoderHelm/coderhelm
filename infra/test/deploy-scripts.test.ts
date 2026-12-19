// The deploy workflow's scripts around `cdk deploy`, run against a stand-in
// `aws` command and a cloud assembly manifest like the one `cdk list` writes:
//
//   scripts/stack-health.sh  fails, naming the stuck resources, when a stack
//                            is in a failed rollback; warns and goes on when
//                            no credentials can read a stack.
//   scripts/invalidate.sh    retries a failed invalidation and never fails
//                            the deploy.
//
// Both read each stack in its own region through CDK's lookup role, then its
// deploy role, then the workflow's own credentials (scripts/stacks.sh): the
// workflow role itself may not read the stacks.

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const SCRIPTS = path.resolve(__dirname, "..", "..", "scripts");
const LOOKUP = "arn:aws:iam::123456789012:role/cdk-test-lookup-role-123456789012-us-east-1";
const DEPLOY = "arn:aws:iam::123456789012:role/cdk-test-deploy-role-123456789012-us-east-1";

/** A cloud assembly manifest with these stacks, as `cdk list` writes it. */
function manifest(stacks: Record<string, string>): string {
  const artifacts: Record<string, unknown> = { Tree: { type: "cdk:tree" } };
  for (const [name, region] of Object.entries(stacks)) {
    artifacts[name] = {
      type: "aws:cloudformation:stack",
      environment: `aws://123456789012/${region}`,
      properties: {
        stackName: name,
        assumeRoleArn: "arn:${AWS::Partition}:iam::123456789012:role/cdk-test-deploy-role-123456789012-${AWS::Region}",
        lookupRole: { arn: "arn:${AWS::Partition}:iam::123456789012:role/cdk-test-lookup-role-123456789012-${AWS::Region}" },
      },
    };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coderhelm-cdkout-"));
  const file = path.join(dir, "manifest.json");
  fs.writeFileSync(file, JSON.stringify({ version: "48.0.0", artifacts }));
  return file;
}

/**
 * A stand-in `aws`. Each call is logged as "<region> <who> <args>", where who
 * is "own" for the workflow's credentials or the role an assume-role call
 * handed out; the answer comes from the shell snippet given, with $WHO and
 * the arguments in "$*". `sts assume-role` hands out keys named after the role.
 */
function fakeAws(body: string): { dir: string; calls: () => string[] } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coderhelm-aws-"));
  const log = path.join(dir, "calls.log");
  fs.writeFileSync(
    path.join(dir, "aws"),
    `#!/usr/bin/env bash
WHO=\${AWS_ACCESS_KEY_ID:-own}
echo "\${AWS_REGION:-none} $WHO $*" >> ${JSON.stringify(log)}
if [ "$1 $2" = "sts assume-role" ]; then
  case "$*" in
    *lookup-role*) printf 'lookup\\tsecret\\ttoken\\n' ;;
    *deploy-role*) printf 'deploy\\tsecret\\ttoken\\n' ;;
  esac
  exit 0
fi
${body}
`,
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
    env: { ...process.env, AWS_ACCESS_KEY_ID: "", PATH: `${aws.dir}:${process.env.PATH}`, ...env },
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

const DENIED = `echo "An error occurred (AccessDenied) when calling the DescribeStacks operation: User: arn:aws:sts::123456789012:assumed-role/deploy/GitHubActions is not authorized to perform: cloudformation:DescribeStacks" >&2; exit 254`;

test("stack-health: reads each stack in its own region through CDK's lookup role", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  "own "*) ${DENIED} ;;
  *"--stack-name new"*) echo "An error occurred (ValidationError): Stack with id new does not exist" >&2; exit 254 ;;
  *) echo UPDATE_COMPLETE ;;
esac`);
  const r = run("stack-health.sh", aws, [manifest({ ok: "us-east-1", west: "eu-west-1", new: "us-east-1" })]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /ok \(us-east-1\): UPDATE_COMPLETE/);
  assert.match(r.out, /west \(eu-west-1\): UPDATE_COMPLETE/);
  assert.match(r.out, /new: not created yet/);
  const calls = aws.calls();
  assert.ok(calls.includes(`us-east-1 own sts assume-role --role-arn ${LOOKUP} --role-session-name deploy-check --query Credentials.[AccessKeyId,SecretAccessKey,SessionToken] --output text`), calls.join("\n"));
  assert.ok(calls.some((c) => c.startsWith("eu-west-1 own sts assume-role --role-arn arn:aws:iam::123456789012:role/cdk-test-lookup-role-123456789012-eu-west-1 ")), calls.join("\n"));
  assert.ok(calls.some((c) => c.startsWith("eu-west-1 lookup cloudformation describe-stacks --stack-name west")), calls.join("\n"));
});

test("stack-health: falls back to CDK's deploy role when the lookup role is refused", () => {
  const aws = fakeAws(`
case "$WHO" in
  deploy) echo UPDATE_COMPLETE ;;
  *) ${DENIED} ;;
esac`);
  const r = run("stack-health.sh", aws, [manifest({ site: "us-east-1" })]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /site \(us-east-1\): UPDATE_COMPLETE/);
  assert.ok(aws.calls().some((c) => c.includes(`assume-role --role-arn ${DEPLOY}`)));
});

test("stack-health: AccessDenied everywhere is a warning, never a blocked deploy", () => {
  const aws = fakeAws(DENIED);
  const r = run("stack-health.sh", aws, [manifest({ "landing-waf": "us-east-1", site: "us-east-1" })]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /::warning::Could not read the status of landing-waf in us-east-1/);
  assert.match(r.out, /::warning::Could not read the status of site in us-east-1/);
  assert.doesNotMatch(r.out, /::error/);
});

test("stack-health: a stack in UPDATE_ROLLBACK_FAILED fails and names the stuck resource", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  "own "*) ${DENIED} ;;
  *"cloudformation describe-stacks"*) echo UPDATE_ROLLBACK_FAILED ;;
  *"cloudformation list-stack-resources"*) printf 'SitePagesDeployment\\tCustom::CDKBucketDeployment\\tUPDATE_FAILED\\tThe invalidation was not confirmed\\n' ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac`);
  const r = run("stack-health.sh", aws, [manifest({ stuck: "us-east-1" })]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /::error title=stuck is UPDATE_ROLLBACK_FAILED::/);
  assert.match(r.out, /Resources that failed: SitePagesDeployment\./);
  assert.match(r.out, /SitePagesDeployment \(Custom::CDKBucketDeployment\) UPDATE_FAILED: The invalidation was not confirmed/);
  assert.match(r.out, /continue-update-rollback --region us-east-1 --stack-name stuck/);
  // It only reads; it never continues the rollback or skips a resource itself.
  assert.ok(!aws.calls().some((c) => /continue-update-rollback/.test(c)), aws.calls().join("\n"));
});

test("stack-health: when resources cannot be listed, the failed events name them", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  *"cloudformation describe-stacks"*) echo UPDATE_ROLLBACK_FAILED ;;
  *"cloudformation describe-stack-events"*) printf 'Pages\\tCustom::CDKBucketDeployment\\tUPDATE_FAILED\\tslow\\nPages\\tCustom::CDKBucketDeployment\\tUPDATE_FAILED\\tolder\\n' ;;
  *) ${DENIED} ;;
esac`);
  const r = run("stack-health.sh", aws, [manifest({ stuck: "us-east-1" })]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Resources that failed: Pages\./);
  assert.match(r.out, /Pages \(Custom::CDKBucketDeployment\) UPDATE_FAILED: slow/);
  assert.doesNotMatch(r.out, /older/);
});

test("invalidate: reads the DistributionId through CDK's roles and waits for the invalidation", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  *"--stack-name nodist"*) echo None ;;
  "own cloudformation"*) ${DENIED} ;;
  *"cloudformation describe-stacks"*) echo EDIST ;;
  "own cloudfront create-invalidation"*) echo I1 ;;
  "own cloudfront wait"*) exit 0 ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac`);
  const r = run("invalidate.sh", aws, [manifest({ site: "us-east-1", nodist: "us-east-1" })]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /site: invalidation I1 completed/);
  assert.match(r.out, /nodist: no distribution/);
  const calls = aws.calls();
  assert.equal(calls.filter((c) => c.startsWith("us-east-1 own cloudfront create-invalidation --distribution-id EDIST --paths /*")).length, 1);
  assert.ok(calls.includes("us-east-1 own cloudfront wait invalidation-completed --distribution-id EDIST --id I1"));
});

test("invalidate: an unreadable DistributionId is a warning, never a failed deploy", () => {
  const aws = fakeAws(DENIED);
  const r = run("invalidate.sh", aws, [manifest({ site: "us-east-1" })]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /::warning::site: could not read its DistributionId/);
  assert.ok(!aws.calls().some((c) => c.includes("create-invalidation")));
});

test("invalidate: a refused invalidation is reported once, not retried", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  *"cloudformation describe-stacks"*) echo EDIST ;;
  *) echo "An error occurred (AccessDenied) when calling the CreateInvalidation operation" >&2; exit 254 ;;
esac`);
  const r = run("invalidate.sh", aws, [manifest({ site: "us-east-1" })], { INVALIDATE_PAUSE: "0" });
  assert.equal(r.code, 0, r.out);
  assert.equal(aws.calls().filter((c) => c.includes("create-invalidation")).length, 1);
  assert.match(r.out, /::warning::site: CloudFront did not confirm an invalidation of EDIST/);
});

test("invalidate: a failing or unconfirmed invalidation is retried, then a warning", () => {
  const aws = fakeAws(`
case "$WHO $*" in
  *"cloudformation describe-stacks"*) echo EDIST ;;
  *"cloudfront create-invalidation"*) echo I1 ;;
  *"cloudfront wait"*) echo "Waiter InvalidationCompleted failed: Max attempts exceeded" >&2; exit 255 ;;
esac`);
  const r = run("invalidate.sh", aws, [manifest({ site: "us-east-1" })], { INVALIDATE_ATTEMPTS: "2", INVALIDATE_PAUSE: "0" });
  assert.equal(r.code, 0, r.out);
  assert.equal(aws.calls().filter((c) => c.includes("create-invalidation")).length, 2);
  assert.match(r.out, /::warning::/);
});
