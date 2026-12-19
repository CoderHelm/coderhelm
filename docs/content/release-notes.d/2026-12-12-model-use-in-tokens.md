---
date: 2026-12-12
title: Model use is shown in tokens; dollars only on Settings, Budget
short: Model use in tokens
area: Settings
link: /settings/budget/
summary: Model use is shown in tokens everywhere; dollars only on Settings, Budget.
---

- **Tokens everywhere but Budget.** Plans, the review page, a run's log and its team agent asks, the App map's settings, Learning, knowledge sync estimates, the admin page, pause notes and emails now say how many tokens the work used, never what it cost in dollars. **Settings**, then **Budget**, keeps the dollars, and pages that mention spend link there ([#634](https://github.com/CoderHelm/coderhelm/pull/634)).
- **Learning's What it costs is one row per agent**: its tokens, how many runs and reviews they cover, and the tokens for each outcome that landed well. Agents with nothing counted yet are left out instead of shown as an empty card.
- **Plan estimates are in tokens**, read from your team's recent runs: "about 630K to 2M tokens" before you start tasks, and a run's usual range before a Retry.
- **The same words in what CoderHelm writes.** The token spend email, the pull requests overview line, review notes on a run, dependency fix pull requests and the MCP run answer give tokens ([#1113](https://github.com/CoderHelm/coderhelm-platform/pull/1113)). Limits keep their dollar amounts on **Settings**, then **Budget**; a pause note says the limit was reached without the amount.
