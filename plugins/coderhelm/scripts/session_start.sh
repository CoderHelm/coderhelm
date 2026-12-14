#!/bin/sh
# SessionStart: when the "Session hint" option is on and this branch names a
# ticket (ACME-412 in feature/ACME-412-save-cart), print one factual line with
# the ticket and the plan file, if there is one. Reads only the local
# repository, never the network, and always exits 0.
[ "${CLAUDE_PLUGIN_OPTION_SESSION_HINT:-false}" = "true" ] || exit 0
branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null) || exit 0
ticket=$(printf '%s\n' "$branch" | grep -oE '[A-Z][A-Z0-9]+-[0-9]+' | head -n 1)
[ -n "$ticket" ] || exit 0
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
if [ -f "$root/.coderhelm/plan.md" ]; then
  printf 'Branch %s is for ticket %s. Its CoderHelm plan is in .coderhelm/plan.md.\n' "$branch" "$ticket"
else
  printf 'Branch %s is for ticket %s. No CoderHelm plan file in this repository.\n' "$branch" "$ticket"
fi
exit 0
