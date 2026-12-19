#!/usr/bin/env bash
# stack-health.sh <cdk.out/manifest.json>
#
# Runs before `cdk deploy`. A stack whose update failed and whose rollback
# failed too sits in UPDATE_ROLLBACK_FAILED (or ROLLBACK_FAILED) and refuses
# every update until its rollback is continued by hand. This fails first and
# names the resources that stopped the rollback and why. It never skips a
# resource or continues the rollback itself: whether a resource can be
# skipped is a call for whoever reads the reason.
#
# Each stack is read in its own region through CDK's roles (stacks.sh). A
# stack that does not exist yet is fine (the deploy creates it). A status no
# credentials can read is a warning, not a stop: `cdk deploy` refuses a stuck
# stack itself, only less clearly.
set -uo pipefail
# shellcheck source-path=SCRIPTDIR source=stacks.sh
. "$(dirname "$0")/stacks.sh"

manifest=${1:?usage: stack-health.sh <cdk.out/manifest.json>}
rows=$(stack_rows "$manifest") || { echo "::warning::Could not read the stacks from $manifest; skipping the check."; exit 0; }

stuck=0
while IFS=$'\t' read -r stack region lookup deploy; do
  [ -n "$stack" ] || continue
  status=$(stack_read "$region" "$lookup" "$deploy" cloudformation describe-stacks --stack-name "$stack" \
    --query 'Stacks[0].StackStatus' --output text)
  case $? in
    0) ;;
    2) echo "$stack: not created yet."; continue ;;
    *) echo "::warning::Could not read the status of $stack in $region, so it is not checked here (cdk deploy still refuses a stuck stack): $(tail -1 <<<"$status")"
       continue ;;
  esac
  echo "$stack ($region): $status"
  case "$status" in
    UPDATE_ROLLBACK_FAILED | ROLLBACK_FAILED) ;;
    *) continue ;;
  esac
  stuck=1
  # The resources still in a failed state: the ones that stopped the
  # rollback, with CloudFormation's reason. The lookup role can list them;
  # the deploy role may only read events, so those are the fallback.
  # shellcheck disable=SC2016 # JMESPath literals, not shell expansions.
  if ! failed=$(stack_read "$region" "$lookup" "$deploy" cloudformation list-stack-resources --stack-name "$stack" \
      --query 'StackResourceSummaries[?ends_with(ResourceStatus, `_FAILED`)].[LogicalResourceId, ResourceType, ResourceStatus, ResourceStatusReason]' \
      --output text); then
    # shellcheck disable=SC2016
    failed=$(stack_read "$region" "$lookup" "$deploy" cloudformation describe-stack-events --stack-name "$stack" --max-items 100 \
      --query 'StackEvents[?ends_with(ResourceStatus, `_FAILED`) && LogicalResourceId != StackName].[LogicalResourceId, ResourceType, ResourceStatus, ResourceStatusReason]' \
      --output text) || failed=""
    failed=$(awk -F'\t' '!seen[$1]++' <<<"$failed")
  fi
  resources=$(cut -f1 <<<"$failed" | paste -sd' ' -)
  echo "::error title=$stack is $status::$stack is in $status and refuses every deploy until its rollback is continued. Resources that failed: ${resources:-unknown, see the stack events}."
  if [ -n "$failed" ]; then
    while IFS=$'\t' read -r id type rstatus reason; do
      echo "  $id ($type) $rstatus: $reason"
    done <<<"$failed"
  fi
  if [ "$status" = UPDATE_ROLLBACK_FAILED ]; then
    echo "  Fix the cause, then: aws cloudformation continue-update-rollback --region $region --stack-name $stack"
    echo "  Only if a resource can never roll back, after checking it by hand, add: --resources-to-skip <LogicalResourceId>"
  else
    echo "  A stack whose creation rolled back and failed has to be deleted before it is deployed again."
  fi
done <<<"$rows"

exit "$stuck"
