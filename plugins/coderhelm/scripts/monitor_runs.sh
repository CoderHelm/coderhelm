#!/bin/sh
# The coderhelm-runs monitor: when "Run updates in this session" is on,
# print one line each time one of your runs of this repository changes on
# this machine. It reads only the CoderHelm runner on this machine
# (`coderhelm status --follow --json`, which reads the runner's local
# state and never the network), and exits quietly when the option is off
# or the runner isn't installed.
data="${1:-}"
# The SessionStart hook writes the option for this session first.
sleep 2
[ -n "$data" ] && [ "$(cat "$data/monitor_runs" 2>/dev/null)" = "true" ] || exit 0
bin=$(command -v coderhelm 2>/dev/null)
[ -n "$bin" ] || bin="$HOME/.coderhelm/bin/coderhelm"
[ -x "$bin" ] || exit 0
repo=$(git remote get-url origin 2>/dev/null | sed -E 's#^(https://[^/]+/|git@[^:]+:|ssh://git@[^/]+/)##; s#\.git$##')
case "$repo" in
  */*) set -- --repo "$repo" ;;
  *) set -- ;;
esac
"$bin" status --follow --json "$@" 2>/dev/null | while IFS= read -r event; do
  line=$(printf '%s\n' "$event" | sed -n 's/.*"line":"\(.*\)"}$/\1/p' | sed 's/\\"/"/g; s/\\\\/\\/g')
  [ -n "$line" ] && printf '%s\n' "$line"
done
exit 0
