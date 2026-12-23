---
date: 2026-12-23
title: Your yes to a repository's MCP server covers what you approved
short: MCP approvals follow changes
area: Your machine
summary: With coderhelm 0.1.23, a repository's MCP server that changes after you approve it stays out of runs until you approve it again.
link: /machine/
---

- **A yes is for what you saw.** If a repository changes the server's settings, or a repository file it names, runs on your machine leave that server out, and the run page says which file is different.
- **To approve the change**, update your clone on that machine and run `coderhelm settings mcp on <server>` there.
- **Servers you approved in Claude Code** are taken over once, when your clone has them as the default branch does. The others ask for one yes on your machine.
- **Only your own files count as a yes.** Settings committed in a repository can turn a server off, never on.
