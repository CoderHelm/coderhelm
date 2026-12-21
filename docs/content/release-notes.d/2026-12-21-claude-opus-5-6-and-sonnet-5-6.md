---
date: 2026-12-21
title: Claude Opus 5.6 and Claude Sonnet 5.6 are the new default models
short: Opus 5.6 and Sonnet 5.6
area: Settings
summary: New teams plan and code on Claude Opus 5.6 and do light steps on Claude Sonnet 5.6; a team that picked Opus 5.5 or Sonnet 5.5 keeps them.
link: /settings/models
---

- **New default models.** Planning and writing code run on Claude Opus 5.6, and simple tickets, light steps, review writing and medium tickets run on Claude Sonnet 5.6, at the same prices as 5.5. Claude Opus 5.5 and Claude Sonnet 5.5 stay on the list in Settings, AI models, and a team that saved them keeps them until it picks another ([#PLATFORM_PR](https://github.com/CoderHelm/coderhelm-platform/pull/PLATFORM_PR)).
- **Your machine.** The Planning model and Coding model rows say which model id your Claude Code is started with, such as `claude-opus-5-6`.
- **Self-hosted on Amazon Bedrock.** An update that calls the new models checks that each one answers first. Claude Opus 5.6 needs 30-day data retention turned on in Bedrock, and the check says so when it is off. Bedrock offers both models under the `us.` and `global.` profiles only, so an install on another profile, such as `eu.`, keeps calling Claude Opus 5.5 and Claude Sonnet 5.5, and its prompts stay in its region.
