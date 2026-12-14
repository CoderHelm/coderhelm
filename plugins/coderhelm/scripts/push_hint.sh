#!/bin/sh
# PreToolUse on Bash: when the "Push hint" option is on and the command is a
# git push, print one line to the person. It never blocks the push: it
# always exits 0, and it reads nothing but the hook's input.
[ "${CLAUDE_PLUGIN_OPTION_PUSH_REVIEW_HINT:-false}" = "true" ] || exit 0
input=$(cat)
case "$input" in
  *'"git push'* | *' git push'* | *'&&git push'*)
    printf '{"systemMessage":"After this push, /coderhelm:review asks CoderHelm'"'"'s reviewer to review the pull request."}\n' ;;
esac
exit 0
