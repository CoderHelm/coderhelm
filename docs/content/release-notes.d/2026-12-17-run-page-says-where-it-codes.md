---
date: 2026-12-17
title: The run page says where a run codes, and why
short: Runs say where they code
area: Runs and planning
link: /runs/
summary: The top of every run page says whether it codes on your Mac or in CoderHelm's cloud, and why.
---

- **Where it codes, from the first second.** The top of every run page says where its code gets written: "Codes on your Mac (Dana's MacBook) after the plan", "Running on Dana's MacBook" or "Runs in CoderHelm's cloud", with the reason in one line when it isn't your machine, such as "Your Mac is offline", "This repo isn't picked on your Mac", "The ticket isn't assigned to you", "Your Jira account isn't linked yet: Connect" or "Your team runs this repo in the cloud". It is CoderHelm's own routing, read again while the run plans, and **Run it on my Mac instead** or **Run it in the cloud instead** change it before the coding starts ([#1208](https://github.com/CoderHelm/coderhelm-platform/pull/1208)).
- **Suggestions no longer read as a block.** A connection a run could use but doesn't need sits under **Could help this run**, never under **Waiting on you**, and a run only suggests connections its ticket refers to. When something does hold the run up, such as an approval, the status card says so.
