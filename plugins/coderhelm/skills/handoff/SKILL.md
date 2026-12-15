---
name: handoff
description: Hand a ticket to CoderHelm so it plans it, codes it and opens the pull request, on the person's own machine if their runner is set up, else in CoderHelm's cloud. Use when someone says to give a ticket to CoderHelm or let CoderHelm do it.
argument-hint: "<ticket key>"
disable-model-invocation: true
---

# Hand a ticket to CoderHelm

The ticket is `$ARGUMENTS`. If it is empty, ask which ticket.

1. Confirm with the person, in one sentence, that CoderHelm should start on it. Nothing starts until they say yes.
2. For one of the person's own sprint tickets, call `for_you_give` (`mcp__plugin_coderhelm_coderhelm__for_you_give`). Otherwise call `start_run` (`mcp__plugin_coderhelm_coderhelm__start_run`) with the ticket key, or a GitHub issue address, or a task in words with its repository.
3. Say what happened in the tool's words, with the run's link. Where it runs is the assignee's choice: on their machine when their runner is on, else CoderHelm's cloud. `get_run` says where once it starts.
