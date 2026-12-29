---
date: 2026-12-27
title: What you write to a stopped run reaches the coder
short: Messages reach the coder
area: Runs and planning
summary: A message to a run that stopped goes to whoever codes it next, and a message that changes an approved plan gets a new plan and a new question.
link: https://docs.coderhelm.com/concepts/steer-a-run/
---

- **The coder gets it.** When a new run goes on with a finished plan, your message goes to the coder beside the plan, in the cloud and on your machine. Where the two differ, your message counts ([#1445](https://github.com/CoderHelm/coderhelm-platform/pull/1445)).
- **An approved plan is asked about again only when it has to be.** A message about how to build it goes to the coder. One that changes what gets built, or could, makes CoderHelm plan again on top of the code there is, say why and wait for your yes.
- **You see what became of it.** The run page shows who took your message and which pull request has it. The pull request says what differs from the plan. If a run stops first, **Retry** takes your message along.
- **Several repositories.** The run page names each repository your message came too late for, and says where to ask for it there.
- **The later message counts.** Every later round on the pull request, and every review of it, knows what was asked for after the plan and in which order.
- **GitHub gets CoderHelm's own words.** Commits, reviews and descriptions describe the change instead of quoting your message.
