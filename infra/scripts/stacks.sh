# shellcheck shell=bash
# Sourced by stack-health.sh and invalidate.sh.
#
# The deploy workflow's own role reaches CloudFormation only through CDK's
# bootstrap roles, the way `cdk deploy` does: it may not read a stack
# directly. So each stack is read in its own region (from the cloud assembly
# `cdk list` wrote) with, in turn, CDK's lookup role (read-only), CDK's
# deploy role, and the workflow's own credentials; the first that answers
# wins.

# stack_rows <manifest.json>: one line per stack:
#   name<TAB>region<TAB>lookup role arn or -<TAB>deploy role arn or -
stack_rows() {
  node -e '
    const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const [id, a] of Object.entries(m.artifacts || {})) {
      if (a.type !== "aws:cloudformation:stack") continue;
      const [, account, region] = /^aws:\/\/([^/]*)\/(.*)$/.exec(a.environment || "") || [];
      const p = a.properties || {};
      const fill = (arn) => !arn ? "-" : arn
        .replace(/\$\{AWS::Partition\}/g, "aws")
        .replace(/\$\{AWS::Region\}/g, region)
        .replace(/\$\{AWS::AccountId\}/g, account);
      const known = (v) => v && !v.startsWith("unknown-");
      console.log([p.stackName || id, known(region) ? region : (process.env.AWS_REGION || "us-east-1"),
        fill(p.lookupRole && p.lookupRole.arn), fill(p.assumeRoleArn)].join("\t"));
    }
  ' "$1"
}

# aws_as <role arn or -> <region> <aws args...>: one aws call in that region,
# as that role (- for the workflow's own credentials).
aws_as() {
  local role=$1 region=$2 creds key secret token
  shift 2
  if [ "$role" = - ]; then
    AWS_REGION=$region AWS_DEFAULT_REGION=$region aws "$@"
    return
  fi
  creds=$(AWS_REGION=$region AWS_DEFAULT_REGION=$region aws sts assume-role --role-arn "$role" \
    --role-session-name deploy-check --query 'Credentials.[AccessKeyId,SecretAccessKey,SessionToken]' \
    --output text) || return 1
  read -r key secret token <<<"$creds"
  AWS_ACCESS_KEY_ID=$key AWS_SECRET_ACCESS_KEY=$secret AWS_SESSION_TOKEN=$token \
    AWS_REGION=$region AWS_DEFAULT_REGION=$region aws "$@"
}

# stack_read <region> <lookup role> <deploy role> <aws args...>: the first
# answer from the lookup role, the deploy role, then the workflow's own
# credentials. On no answer, the last error goes to stdout and it returns 1.
# A "does not exist" answer is an answer (exit 2), not a reason to try on.
stack_read() {
  local region=$1 lookup=$2 deploy=$3 role out=""
  shift 3
  for role in "$lookup" "$deploy" -; do
    # A stack without a CDK role leaves "-" in its place: the own credentials, tried last.
    if [ "$role" = - ] && [ -n "$out" ] && [ "$lookup" = - ] && [ "$deploy" = - ]; then break; fi
    if out=$(aws_as "$role" "$region" "$@" 2>&1); then
      printf '%s\n' "$out"
      return 0
    fi
    if grep -q 'does not exist' <<<"$out"; then
      printf '%s\n' "$out"
      return 2
    fi
  done
  printf '%s\n' "$out"
  return 1
}
