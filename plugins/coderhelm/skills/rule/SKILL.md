---
name: rule
description: Keep a rule the person states for every CoderHelm agent (planner, coder, reviewer), such as "always link the ticket in the pull request". Use when someone says CoderHelm should always or never do something.
argument-hint: "<the rule, in your words>"
disable-model-invocation: true
---

# Keep a team rule

1. The rule is `$ARGUMENTS`. Write it as one plain sentence, in the person's words. If it holds only in some repositories, say which.
2. Show the sentence and its repositories, and ask the person to confirm.
3. Call `add_team_rules` (`mcp__plugin_coderhelm_coderhelm__add_team_rules`) with it. It needs a role that can edit agent settings; if the call is refused, say so.
4. Say it holds from CoderHelm's next run, and that `list_team_rules` lists the team's rules.
