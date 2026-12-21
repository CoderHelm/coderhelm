---
date: 2026-12-21
title: Chat finds runs again, and newer MCP clients connect
short: Chat run lookups fixed
area: Chat
summary: Chat answers questions about runs, tickets and pull requests again, and MCP clients of the newest protocol revision connect.
---

- **Chat finds your runs again.** A question about a run, a ticket or a pull request failed before Chat could read anything, so Chat answered without your runs. Lookups and the count of your team's runs work again, and a test now checks every database read for the mistake that broke them ([#1279](https://github.com/CoderHelm/coderhelm-platform/pull/1279)).
- **Newer MCP clients connect.** A client of the newest protocol revision tries its own version first and then falls back to the setup handshake. That handshake is now answered whatever version the client names in its headers, and each request CoderHelm turns away is logged with the reason and the client's name.
- **Descriptions stay true after a quick second push.** When a new push landed while CoderHelm was rebuilding a pull request's description, the rebuild stopped and a statement such as "CI passing" with no passing check could stay. The rebuild now starts again on the new head.
