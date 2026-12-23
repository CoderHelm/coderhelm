---
date: 2026-12-23
title: Runs on your machine use your own setup and MCP servers
short: Your own setup, on by default
area: Your machine
summary: Runs on your machine now use your own Claude skills, helper agents, CLAUDE.md, MCP servers and connectors, unless you or your team turn them off.
---

- **On by default.** [Runs on your machine](/docs/run-on-your-machine#use-my-setup) use your own skills, helper agents, CLAUDE.md and the tool versions a repo pins. Turn any of them off for every repo or for one, in `coderhelm setup` or in the machine's settings. What you turned off stays off.
- **Your MCP servers too.** [Every server you set up](/docs/run-on-your-machine#use-my-mcp-servers) and every connected connector is on. A tool not marked read only asks you first. Databases, cloud administration, payments, email and chat ask for every tool. Only you, the machine's owner, can answer.
- **Off until you turn it on:** a repo's MCP server you never approved, servers with production settings, skills' scripts, items from your plugins, auto memory and company network hosts. Your hooks, Claude settings and credentials are never used.
- **Said on the run's page:** what each run used, and what it left out and why.

Your machine updates by itself. To update now, run `coderhelm update`.
