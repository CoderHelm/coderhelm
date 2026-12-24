---
date: 2026-12-23
title: Turn on a repository's MCP server for that repository only
short: MCP servers per repository
area: Your machine
summary: With coderhelm 0.1.26, a yes to an MCP server that came with a repository is for that repository, and Your machine says when runs leave one out.
link: /machine/
---

- **Each repository has its own switch**, even when two of them have a server with the same name.
- **Your machine says when runs leave a server out**, why, and lets you approve it as it is now.
- **In a terminal**, `coderhelm settings mcp on <server>` asks you to add `--repo owner/name` when more than one repository has that server.
- **A repository's server you turned on before** is off until you turn it on for its repository. Your machine and `coderhelm status` name it.
