---
date: 2026-12-17
title: No command list to keep for runs on your machine
short: No command list to keep
area: Your machine
link: /machine/
summary: Runs on your machine ask before a command they may not run, so there is no separate list of your own commands to keep.
---

- **One place for what runs can do.** The machine's settings no longer have a separate "Your own commands" switch and warning box. **What runs can do in each repo** on Your machine shows everything runs may do, and why: from the repository's own scripts, or because you said Always on a given day. Each is removable, and **Add a command** is there for anyone who wants one.
- **Always works without a team list.** Answering **Always in this repo** saves the command even when your team hasn't listed any. A team list only narrows what people may allow, and the ask says so plainly. A saved command says why it is there: "You said Always on Dec 17, from ENG-142", on your own day ([#1191](https://github.com/CoderHelm/coderhelm-platform/pull/1191), [#705](https://github.com/CoderHelm/coderhelm/pull/705)).
- **One line on what's never allowed.** Cloud logins, `kubectl`, production databases, GitHub tokens, `.env` files, pushes, `curl` and `sudo`.
