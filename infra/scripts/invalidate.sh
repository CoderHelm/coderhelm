#!/usr/bin/env bash
# invalidate.sh <stack>...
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
set -uo pipefail

ATTEMPTS=${INVALIDATE_ATTEMPTS:-4}
# Seconds between attempts, times the attempt number.
PAUSE=${INVALIDATE_PAUSE:-30}

warn() { echo "::warning::$*"; }

for stack in "$@"; do
  dist=$(aws cloudformation describe-stacks --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" --output text 2>/dev/null)
  if [ -z "$dist" ] || [ "$dist" = None ]; then
    echo "$stack: no distribution."
    continue
  fi
  done_ok=0
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if id=$(aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' \
        --caller-reference "deploy-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$stack-$attempt" \
        --query 'Invalidation.Id' --output text 2>&1); then
      echo "$stack: invalidation $id on $dist (attempt $attempt)."
      # The waiter polls for up to ten minutes.
      if aws cloudfront wait invalidation-completed --distribution-id "$dist" --id "$id"; then
        echo "$stack: invalidation $id completed."
        done_ok=1
        break
      fi
      echo "$stack: invalidation $id not confirmed yet (attempt $attempt)."
    else
      echo "$stack: could not invalidate $dist (attempt $attempt): $id"
    fi
    [ "$attempt" -lt "$ATTEMPTS" ] && sleep $((attempt * PAUSE))
  done
  if [ "$done_ok" -ne 1 ]; then
    warn "$stack: CloudFront did not confirm an invalidation of $dist after $ATTEMPTS attempts. The deploy stands; CloudFront serves the new pages within five minutes as its copies expire."
  fi
done
exit 0
