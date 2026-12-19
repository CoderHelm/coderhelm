---
date: 2026-12-18
title: Move a run to your machine before the cloud starts coding
---

- **Changed your mind after the plan?** When CoderHelm sends a run to its cloud, **Run it on my Mac instead** at the top of the run page still works until the cloud writes its first change. **Move to a machine** next to it lists your machines and teammates' machines that allow that kind of work, with their status and why one can't be picked.
- **From a terminal or an AI tool.** `coderhelm move ACME-412 --to here` moves it to the machine you're on (`--to mine`, a machine's name, or `--to cloud`). In MCP, `move_run` does the same. Needs runner 0.1.9.
- **It says who moved it.** The run's Activity says who moved it where, and the run page says **Moving to Sam's Mac Studio before coding starts** until the machine has it. The cloud stops before writing any code and keeps its plan, so nothing is planned twice.
- **When it can't move.** If the cloud had already started coding, or the machine can't take it now, Activity says why and the cloud goes on. Moving a run that waits for your machine to the cloud is said in Activity the same way.
