---
date: 2026-12-23
title: Runs use your plugins' skills, and MCP sign-ins take one step
short: Plugins and sign-ins in runs
area: Your machine
summary: With coderhelm 0.1.27, runs on your machine use the skills and helper agents of the plugins you turned on in Claude Code, and signing in to an MCP server for runs is one command.
link: /machine/
---

- **On by default.** The skills and helper agents of [plugins you turned on](/run-on-your-machine#use-my-setup) join your own, after the same checks. Turn any off in `coderhelm setup` or in the machine's settings. A repo you gave its own choice keeps it.
- **Sign in once.** Setup offers a sign-in for each [MCP server](/run-on-your-machine#use-my-mcp-servers) that needs one, and `coderhelm settings mcp signin <server>` does it later. Your own Claude Code isn't changed.
