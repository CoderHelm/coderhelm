---
date: 2026-12-15
title: Runs on your machine know what a cloud run knows, and you can follow them anywhere
short: Runs on your machine know more
area: Your machine
link: /machine/
summary: A run on your machine starts with the plan, your team's rules and lessons, and what the change reaches, like a cloud run.
---

- **As much to go on as a cloud run.** A run on your machine starts with the plan and why it is shaped that way, your team's rules, lessons and memories, and what the change reaches across your repositories. It can ask CoderHelm for more while it works, say where it left the plan and why (the run page shows it under **Where it left the plan**), and suggest a memory, which an admin keeps or dismisses on the Memory page.
- **Failed CI checks, reproduced first.** A CI fix round runs the failing tests on your machine the way the job runs them before Claude changes anything. The run page shows whether it reproduced, then passed, and marks it "Checked on Dana's MacBook only": only CI on the pull request turns a check green.
- **Your repo's own services.** With your yes and your team's, the runner starts the repo's compose services, such as Postgres and Redis, for the round's tests, on ports of your machine only, and removes them when the round ends. Claude never gets Docker.
- **Data, when an admin allows it.** Runs can query your team's data sources, infra tools and connections through CoderHelm, and your own dev database from your machine, read only, without a credential ever reaching Claude.
- **A review before upload, and your own setup.** Each change is reviewed on your machine before it uploads, and you can let runs use the parts of your own Claude setup you choose: skills, helper agents, read-only MCP tools, your CLAUDE.md, toolchains and company hosts.
- **Follow it from anywhere.** Notifications reach your desktop, your phone or your email once for each moment a run needs you, with quiet hours and a daily digest. In a terminal, `coderhelm runs`, `coderhelm logs <ticket>` and `coderhelm watch` show what runs on your machine; in Claude Code, `/coderhelm:runs` does the same.
- **The plugin.** New skills `/coderhelm:ci`, `/coderhelm:sprint`, `/coderhelm:takeover`, `/coderhelm:voyage` and `/coderhelm:runs`, a review in your own session with `/coderhelm:review --here`, and optional run updates in the session you have open. See [Run on your machine](https://docs.coderhelm.com/run-on-your-machine/) and [the Claude Code plugin](https://docs.coderhelm.com/mcp/#the-claude-code-plugin).
