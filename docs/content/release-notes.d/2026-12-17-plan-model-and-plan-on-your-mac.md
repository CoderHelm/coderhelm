---
date: 2026-12-17
title: Planning has its own model, and plans can run on your Mac
short: Planning on your Mac
area: Runs and planning
link: /settings/models/
summary: Planning has its own model setting, and a run that codes on your Mac can plan there too.
---

- **A planning model of its own.** Settings, AI models has **Planning** next to **Writing code**: the model that reads the ticket and the code and writes the plan, in CoderHelm's cloud and on your team's machines. It starts on the best model your key can use (Claude Opus 5.5 today), and any model on the list can be picked, Claude Fable 5.1 included. CoderHelm never moves a plan to a lighter model to save tokens; if your key can't use the one you picked, the run plans on the next best one and says why. The row that used to read "Planning & reviews" now says what it does: **Simple tickets & light steps**.
- **Which models ran.** Under each run's title: "Planned with Opus 5.5 · Coded with Opus 5.5", and a line saying why when a run used another model than the one set.
- **Plan on your Mac too.** A run that goes to your machine is planned there as well, read only, in the same sandbox, on your own Claude plan, in the folder that holds your repos (picked for you, such as `~/code`, or chosen under **Where plans run**). The plan comes back to CoderHelm and is checked and kept like any plan. On by default when your machine runs your tickets; turn it off on Your machine or with `coderhelm settings set plan-here off`. If your Mac is offline or busy for two minutes, CoderHelm plans in its cloud and the run says why. While it plans, the run page shows the plan's steps ticking off, what the machine is doing, the time and the tokens, live; the Agent log lists the machine's steps.
- **Choose for one run.** Give to CoderHelm, in For you, Navigator and Give all, has **Plan on: My Mac / CoderHelm**, set from your setting. Before the plan starts, the run page offers **Plan on CoderHelm instead** or **Plan on my Mac instead**; a Mac that's offline says so and offers CoderHelm instead of switching by itself.
- **Your own models on your machine.** A run on your machine uses the team's planning and coding models, passed to Claude Code by name. Pick your own under **Planning model** and **Coding model** on Your machine, or with `coderhelm settings set plan-model` and `code-model`. When your Claude plan can't use one, the run uses the best one it has and says so.
