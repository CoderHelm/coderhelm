---
date: 2026-12-21
title: Runs on your machine use your Claude account's connectors
---

- **Your claude.ai connectors work in runs on your machine.** Notion, Google Drive and the other connectors you added at claude.ai now reach runs on your Mac, as long as the runs' Claude is signed in with that account. Each one is on once it is connected on claude.ai, and every one of its tools asks you first. Turn any one off in Your machine's settings or with `coderhelm settings mcp off claude_ai_Notion`. Your team's switch for people's own MCP servers covers connectors too ([#1274](https://github.com/CoderHelm/coderhelm-platform/pull/1274)).
- **Setup and Your machine say what runs get, in three groups.** From your Claude account, On this Mac and From this repository, each with "none" when it is empty. A server a repository brings that you haven't used in Claude Code here now says "came with the repo" instead of "not approved": turn it on and runs use it, without changing your own Claude Code ([#762](https://github.com/CoderHelm/coderhelm/pull/762)).
- Needs the next runner release; until then, runs keep working as before without connectors.
