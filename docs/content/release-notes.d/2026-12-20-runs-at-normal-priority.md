---
date: 2026-12-20
title: Runs on your machine go at normal priority
---

- **Runs no longer crawl on a busy Mac.** The CoderHelm runner and every run it starts used to run at macOS's lowest background priority, so on a busy machine a run was slow and the runner's own checks (like disk encryption) could time out. Runner 0.1.10 runs at normal priority. An install picks this up by itself when it updates, or with `coderhelm update` ([#1270](https://github.com/CoderHelm/coderhelm-platform/pull/1270)).
- **Run Claude at lower priority is now off by default.** Turn it on in Your machine's settings or with `coderhelm settings set low-priority on`, and runs start a modest step behind your own apps; the runner itself stays at normal priority.
