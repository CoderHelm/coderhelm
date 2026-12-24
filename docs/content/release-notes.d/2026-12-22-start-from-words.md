---
date: 2026-12-22
title: Start a run from a sentence, your own programs or a schedule
short: Start a run from a sentence
area: Runs and planning
summary: Type a task on the Runs page and CoderHelm starts on it, with no ticket or plan needed first.
link: /
---

- **Start box on Runs.** One line at the top of the page. Type a task, or paste an issue or ticket link, and press **Start**. Pick the repository or let CoderHelm choose it, ask to see the plan first if you like, and read where the run will work before it begins: your own machine when it is ready for that repository, or the cloud. A ticket that already has a run or an open pull request shows it instead of starting a second one. See [Start a run](https://docs.coderhelm.com/concepts/start-a-run/).
- **Start runs from your own programs.** `POST /api/runs/start` takes a task or a ticket and answers with the run's id and link. Keys need the new **Start runs** scope, and an `Idempotency-Key` makes a retry safe.
- **API keys for chosen repositories.** A new key that starts or changes work does it only in the repositories you pick, unless you choose every repository. Keys you already have work as before.
- **Automatic tasks.** Have CoderHelm start the same job on a schedule, when an issue gets a label, a pull request is merged or an alert fires, or when your own system sends a signed call. Each task runs with its owner's permissions, has a most runs a day, can be tested without starting anything, keeps a history, and turns itself off after repeated failures. They are off until an admin turns them on for the team. Find them under **Runs**. Scheduled skill runs are on the same page. See [Automatic tasks](https://docs.coderhelm.com/concepts/automatic-tasks/).
