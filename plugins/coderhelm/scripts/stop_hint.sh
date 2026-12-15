#!/bin/sh
# Stop: when the "Hand back hint" option is on, this branch names a ticket
# (ACME-412 in feature/ACME-412-save-cart) and it has commits not pushed
# yet, print one line offering /coderhelm:handoff, once for each new head.
# Reads only the hook's input and the local repository, never the network.
# Never blocks: no "decision", and it always exits 0.
[ "${CLAUDE_PLUGIN_OPTION_STOP_HINT:-false}" = "true" ] || exit 0
input=$(cat)
branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null) || exit 0
ticket=$(printf '%s\n' "$branch" | grep -oE '[A-Z][A-Z0-9]+-[0-9]+' | head -n 1)
[ -n "$ticket" ] || exit 0
head=$(git rev-parse HEAD 2>/dev/null) || exit 0
if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
  ahead=$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)
else
  base=$(git merge-base HEAD origin/HEAD 2>/dev/null) || exit 0
  ahead=$(git rev-list --count "$base..HEAD" 2>/dev/null || echo 0)
fi
[ "${ahead:-0}" -gt 0 ] 2>/dev/null || exit 0
# Once for each head in a session.
session=$(printf '%s' "$input" | sed -n 's/.*"session_id" *: *"\([A-Za-z0-9_-]*\)".*/\1/p' | head -n 1)
if [ -n "${CLAUDE_PLUGIN_DATA:-}" ] && [ -n "$session" ]; then
  mark="$CLAUDE_PLUGIN_DATA/stop_hint.$session"
  [ "$(cat "$mark" 2>/dev/null)" = "$head" ] && exit 0
  mkdir -p "$CLAUDE_PLUGIN_DATA" 2>/dev/null && printf '%s' "$head" > "$mark" 2>/dev/null
fi
# A branch name never holds a quote or a backslash in this line.
safe=$(printf '%s' "$branch" | tr -d '"[:cntrl:]' | sed 's|[\\]||g')
printf '{"systemMessage":"%s has %s new commit(s) on %s. Hand this back to CoderHelm? /coderhelm:handoff %s"}\n' \
  "$ticket" "$ahead" "$safe" "$ticket"
exit 0
