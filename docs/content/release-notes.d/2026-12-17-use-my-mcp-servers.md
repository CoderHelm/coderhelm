---
date: 2026-12-17
title: Runs on your machine can use your own MCP servers
short: Your own MCP servers
area: Your machine
link: /machine/
summary: A run on your machine can use the MCP servers you set up in Claude Code.
---

- **Use my MCP servers.** A run on your machine can use the MCP servers you set up in Claude Code: your user servers, the ones local to a repo's folder, and a repo's `.mcp.json` you approved. Each one is on or off with the reason shown on Your machine, in `coderhelm settings mcp` and on the setup screen. Read-only servers and the ones you use in the repo are on by default; servers that can change live systems (databases, cloud administration, payments, email and chat) and servers with a destructive tool are off until you turn them on.
- **Writes ask first.** A tool its server marks read only runs. Every other tool asks you, with its arguments: Allow once, Always in this repo, or Deny. A server's command, address and keys stay on your machine, its settings' values are hidden from everything a run sends, and a production-looking setting stops the run before it starts.
- **Said on the run page.** "Used your aws-readonly MCP: 3 calls", and the pull request and the reviewer are told the cloud can't repeat them.
- **For admins.** Settings, Local runs, **People's own MCP servers**: on by default; turn it off, or allow only named servers.
- **Runner 0.1.6** brings it. A machine on an older runner updates itself between runs; `coderhelm update` does it now.
