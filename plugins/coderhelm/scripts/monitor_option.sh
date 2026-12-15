#!/bin/sh
# SessionStart: keeps the "Run updates in this session" option where the
# coderhelm-runs monitor can read it (monitors don't get plugin options).
# Writes one word to the plugin's own data folder. No network; always
# exits 0.
[ -n "${CLAUDE_PLUGIN_DATA:-}" ] || exit 0
mkdir -p "$CLAUDE_PLUGIN_DATA" 2>/dev/null || exit 0
if [ "${CLAUDE_PLUGIN_OPTION_MONITOR_RUNS:-false}" = "true" ]; then
  printf 'true' > "$CLAUDE_PLUGIN_DATA/monitor_runs" 2>/dev/null
else
  printf 'false' > "$CLAUDE_PLUGIN_DATA/monitor_runs" 2>/dev/null
fi
exit 0
