---
date: 2026-12-12
title: Scheduled skill runs budget in tokens
area: Settings
link: /skills/
summary: A scheduled skill run's budget is set in tokens.
---

- **Model budget per run in tokens.** A scheduled skill run's model budget is set in tokens (new input plus output), typed like 500K or 1.5M, from 1 token up to 10M; a new schedule gets 1M. The run stops at it and says so in tokens ([#1116](https://github.com/CoderHelm/coderhelm-platform/pull/1116), [#635](https://github.com/CoderHelm/coderhelm/pull/635)). Schedules saved with a dollar budget now get 1M tokens. The team's dollar limits stay on Settings, Budget.
