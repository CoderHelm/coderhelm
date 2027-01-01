---
date: 2026-12-24
title: See what a repository's MCP server would start before you say yes
short: Approve MCP servers on the page
area: Your machine
summary: Your machine shows the command or address of an MCP server that came with a repository, and what changed since you approved it, so you can approve it there.
link: /machine/
---

- **See it first.** Turning on a repository's server shows its command and arguments or its address, the names of its variables and headers, and the repository files it names.
- **See what changed.** A server that changed since your yes shows what you approved before, what it is now and which parts differ. A yes is for what is shown.
- **Secrets stay hidden.** Values of variables and headers never leave your machine, and what looks like a secret is hidden and marked.
- **Your machine tells you** about each yes given on the page and how to undo it. The page and `coderhelm status` list the last approvals.
- This needs `coderhelm` 0.1.30. With an older one, approve a changed server in a terminal, as before.
