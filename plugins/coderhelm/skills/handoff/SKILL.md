---
name: handoff
description: Hand a ticket to CoderHelm so it plans it, codes it and opens the pull request, on the person's own machine, in CoderHelm's cloud, or wherever the assignee's settings choose. Use when someone says to give a ticket to CoderHelm or let CoderHelm do it.
argument-hint: "<ticket key> [my machine | cloud]"
disable-model-invocation: true
---

# Hand a ticket to CoderHelm

The ask is `$ARGUMENTS`: a ticket key, and maybe where it should run. If there is no ticket, ask which.

1. Ask where it runs, unless the person already said: **my machine** (this laptop's runner, when it is set up and on), **the cloud** (CoderHelm's cloud), or **the assignee's choice** (their own settings decide, the default). Then confirm, in one sentence, that CoderHelm should start on it there. Nothing starts until they say yes.
2. For one of the person's own sprint tickets, call `for_you_give` (`mcp__plugin_coderhelm_coderhelm__for_you_give`) with `where`: `local` for their machine, `cloud` for the cloud, and no `where` for the assignee's choice. Otherwise call `start_run` (`mcp__plugin_coderhelm_coderhelm__start_run`) with the ticket key, or a GitHub issue address, or a task in words with its repository: it runs where the assignee's settings choose, and once it starts, its page offers "Run in cloud" and "Run on my machine" to change that.
3. Say what happened in the tool's words, with the run's link. When the person chose their machine and the runner isn't ready, the tool says so and where it runs instead; suggest `/coderhelm:runner status`. `get_run` says where it runs once it starts.
4. When this session already made commits on the ticket's branch, say they stay on the branch: push them first (`git push`) so CoderHelm goes on from them.
