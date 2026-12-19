---
date: 2026-12-18
title: Tell a run "no, do it that way" while it works, and keep talking with it
---

- **Steer a run.** Every run has a **Tell CoderHelm…** box. A working run reads your message at its next step, says what it does differently and goes on without starting over, in the cloud or on a teammate's machine. A finished run starts a round on its pull request with your message, or goes on in a new run when there is nothing open to work on. The conversation shows live in **What happened**. A message never changes the run's rules, checks or permissions. See [Steer a run](/concepts/steer-a-run/).
- **From the terminal.** `coderhelm runs` lists your team's runs, `coderhelm say <run> "..."` sends one a message, and `coderhelm attach <run>` follows a run live and talks back and forth. Ctrl-C leaves and the run goes on. Needs runner 0.1.8.
- **From your editor.** The MCP tools `run_progress`, `message_run` and `answer_run` read a run's progress, steer it and answer its questions from Claude Code or Cursor.
- **Pull request comments** that mention CoderHelm keep starting their round, and now show in the run's conversation too.
