#!/usr/bin/env bash
# stack-health.sh <stack>...
#
# Runs before `cdk deploy`. A stack whose update failed and whose rollback
# failed too sits in UPDATE_ROLLBACK_FAILED (or ROLLBACK_FAILED) and refuses
# every update until its rollback is continued by hand. Deploying anyway only
# fails later with a less useful error, so this fails first and names the
# resources that stopped the rollback and why. It never skips a resource or
# continues the rollback itself: whether a resource can be skipped is a call
# for whoever reads the reason.
#
# A stack that does not exist yet is fine (the deploy creates it).
set -uo pipefail

stuck=0
for stack in "$@"; do
  if ! status=$(aws cloudformation describe-stacks --stack-name "$stack" \
      --query 'Stacks[0].StackStatus' --output text 2>&1); then
    if grep -q 'does not exist' <<<"$status"; then
      echo "$stack: not created yet."
      continue
    fi
    echo "::error::Could not read the status of $stack: $status"
    exit 1
  fi
  echo "$stack: $status"
  case "$status" in
    UPDATE_ROLLBACK_FAILED | ROLLBACK_FAILED) ;;
    *) continue ;;
  esac
  stuck=1
  # The resources still in a failed state: the ones that stopped the
  # rollback, with CloudFormation's reason.
  # shellcheck disable=SC2016 # JMESPath literals, not shell expansions.
  failed=$(aws cloudformation list-stack-resources --stack-name "$stack" \
    --query 'StackResourceSummaries[?ends_with(ResourceStatus, `_FAILED`)].[LogicalResourceId, ResourceType, ResourceStatus, ResourceStatusReason]' \
    --output text 2>/dev/null)
  resources=$(cut -f1 <<<"$failed" | paste -sd' ' -)
  echo "::error title=$stack is $status::$stack is in $status and refuses every deploy until its rollback is continued. Resources that failed: ${resources:-unknown, see the stack events}."
  if [ -n "$failed" ]; then
    while IFS=$'\t' read -r id type rstatus reason; do
      echo "  $id ($type) $rstatus: $reason"
    done <<<"$failed"
  fi
  if [ "$status" = UPDATE_ROLLBACK_FAILED ]; then
    echo "  Fix the cause, then: aws cloudformation continue-update-rollback --stack-name $stack"
    echo "  Only if a resource can never roll back, after checking it by hand, add: --resources-to-skip <LogicalResourceId>"
  else
    echo "  A stack whose creation rolled back and failed has to be deleted before it is deployed again."
  fi
done

if [ "$stuck" -ne 0 ]; then
  exit 1
fi
