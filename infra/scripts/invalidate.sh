#!/usr/bin/env bash
# invalidate.sh <cdk.out/manifest.json>
#
# Runs after `cdk deploy`. Invalidates every path on the CloudFront
# distribution each stack names in its DistributionId output, so a deploy
# shows at once rather than when CloudFront's copies expire (five minutes for
# pages; static-site.ts). Kept out of the stacks on purpose: a
# BucketDeployment that invalidates waits for CloudFront inside the stack
# update, and a slow CloudFront then fails the update and its rollback both,
# locking the stack. Here a failed or slow invalidation is retried, then
# reported as a warning, and never fails the deploy: the cache headers bring
# the new files within five minutes anyway.
#
# The DistributionId is read through CDK's roles (stacks.sh). The
# invalidation itself uses the workflow's own credentials; a refusal is
# reported once and not retried.
set -uo pipefail
# shellcheck source-path=SCRIPTDIR source=stacks.sh
. "$(dirname "$0")/stacks.sh"

ATTEMPTS=${INVALIDATE_ATTEMPTS:-4}
# Seconds between attempts, times the attempt number.
PAUSE=${INVALIDATE_PAUSE:-30}

manifest=${1:?usage: invalidate.sh <cdk.out/manifest.json>}
rows=$(stack_rows "$manifest") || { echo "::warning::Could not read the stacks from $manifest; nothing invalidated."; exit 0; }

while IFS=$'\t' read -r stack region lookup deploy; do
  [ -n "$stack" ] || continue
  if ! dist=$(stack_read "$region" "$lookup" "$deploy" cloudformation describe-stacks --stack-name "$stack" \
      --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" --output text); then
    echo "::warning::$stack: could not read its DistributionId, nothing invalidated; CloudFront serves the new pages within five minutes as its copies expire: $(tail -1 <<<"$dist")"
    continue
  fi
  if [ -z "$dist" ] || [ "$dist" = None ]; then
    echo "$stack: no distribution."
    continue
  fi
  done_ok=0
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if id=$(aws_as - "$region" cloudfront create-invalidation --distribution-id "$dist" --paths '/*' \
        --caller-reference "deploy-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$stack-$attempt" \
        --query 'Invalidation.Id' --output text 2>&1); then
      echo "$stack: invalidation $id on $dist (attempt $attempt)."
      # The waiter polls for up to ten minutes.
      if aws_as - "$region" cloudfront wait invalidation-completed --distribution-id "$dist" --id "$id"; then
        echo "$stack: invalidation $id completed."
        done_ok=1
        break
      fi
      echo "$stack: invalidation $id not confirmed yet (attempt $attempt)."
    else
      echo "$stack: could not invalidate $dist (attempt $attempt): $id"
      # A refusal does not change on a retry.
      if grep -qE 'AccessDenied|not authorized' <<<"$id"; then break; fi
    fi
    if [ "$attempt" -lt "$ATTEMPTS" ]; then sleep $((attempt * PAUSE)); fi
  done
  if [ "$done_ok" -ne 1 ]; then
    echo "::warning::$stack: CloudFront did not confirm an invalidation of $dist. The deploy stands; CloudFront serves the new pages within five minutes as its copies expire."
  fi
done <<<"$rows"
exit 0
