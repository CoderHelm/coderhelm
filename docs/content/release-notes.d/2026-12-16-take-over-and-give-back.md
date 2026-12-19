---
date: 2026-12-16
title: Take a run over on your machine, and give it back
short: Take over a run
area: Your machine
link: /runs/
summary: Take a running run over on your machine, keep its work so far, and give it back to Claude when you are done.
---

- **Take over on my machine.** On a running run, the run page (or `coderhelm takeover <ticket>`) stops Claude at its next check-in and keeps the run's copy on your machine with the work so far, opens it in your editor, and shows the command that resumes Claude's conversation there. CoderHelm writes nothing for the run while it's with you, and never moves it to the cloud on its own.
- **Give it back.** The run page (or `coderhelm giveback <ticket>`) sends everything in the copy, committed or not, through the same secret check as any upload, and CoderHelm goes on from your changes.
- **Start from your current work.** `coderhelm start <ticket> --from-here`, inside your clone, starts the run from your branch and uncommitted changes, after a yes. Your branch and files are never touched.
