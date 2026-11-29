#!/usr/bin/env bash
# Waits until Cloudflare Pages has finished deploying commit $SHA.
# Needs: GH_TOKEN, GITHUB_REPOSITORY, SHA. Gives up after ~15 minutes.
set -euo pipefail

for i in $(seq 1 60); do
  runs=$(gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/check-runs" \
    --jq '[.check_runs[] | select(.name | test("cloudflare"; "i")) | .conclusion // "pending"] | join(",")')
  statuses=$(gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/status" \
    --jq '[.statuses[] | select(.context | test("cloudflare"; "i")) | .state] | join(",")')
  found="$runs,$statuses"
  echo "[$i/60] cloudflare checks: ${found}"

  if echo "$found" | grep -qE 'failure|error|cancelled|timed_out'; then
    echo "::error::Cloudflare Pages deployment did not succeed"
    exit 1
  fi
  if echo "$found" | grep -qE 'success' && ! echo "$found" | grep -qE 'pending'; then
    echo "Deployment finished."
    exit 0
  fi
  sleep 15
done

echo "::error::Timed out waiting for the Cloudflare Pages deployment of $SHA"
exit 1
