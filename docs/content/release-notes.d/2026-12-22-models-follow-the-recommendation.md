---
date: 2026-12-22
title: Models nobody picked follow the recommended model
short: Models follow the recommendation
area: Settings
summary: Settings, AI models now says, for each part of a run, whether it follows the recommended model or who picked it, so a newer recommended model reaches every team that never chose one.
link: /settings/models
---

- **Recommended models reach every team.** Saving the AI models page used to write every row, so a team that only added its key looked like it had picked Sonnet 5.5 and Opus 5.5 and stayed on them. Now only a row someone changed counts as a pick, with who and when. A row nobody changed follows the recommended model, now Claude Opus 5.6 and Claude Sonnet 5.6. For settings saved earlier, a model counts as picked only when it differed from the recommended model of its day ([#PLATFORM_PR](https://github.com/CoderHelm/coderhelm-platform/pull/PLATFORM_PR)).
- **Each row says which.** Under each model: **Follows the recommended model**, or **Picked by** a person **on** a date.
- **A key that can't use the new model yet.** The model before it keeps running, and the row says so until the key can.
- **Prices.** Claude Sonnet 5.5 cache reads are counted at $0.10 per million tokens, Anthropic's price since October 7.
