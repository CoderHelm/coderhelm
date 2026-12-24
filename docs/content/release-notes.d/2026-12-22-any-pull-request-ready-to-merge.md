---
date: 2026-12-22
title: CoderHelm gets any pull request ready to merge
short: Any pull request, ready to merge
area: Pull requests
summary: Ask CoderHelm to work on any pull request, whoever opened it, until its checks are green, its review comments are answered and its conflicts are resolved.
---

- **Any pull request, whoever opened it.** Press **Get it ready** on a pull request, comment `@coderhelm keep this ready`, or use the MCP tools or the API. CoderHelm fixes failing checks, answers review comments and resolves conflicts until it can merge. Anyone who can push to the repository may ask.
- **One comment, kept up to date.** It says what fails because of the pull request, what already fails on the base branch, what CoderHelm is doing and what it needs from a person. When it asks something, answer on the pull request's page and it goes on.
- **It stays out of your way.** It only adds commits, never force pushes, and starts over from the new state when someone pushes. **Stop**, or `@coderhelm stop`, works at once.
- **It never makes a check ask less.** No skipped tests, loosened rules or changed workflow files. When a test itself is wrong it says so and asks.
- **For all of your own pull requests,** turn it on under **Settings**, **Your account**, **Pull requests**. It is off until you do. Admins can turn it off for a repository. See [Get a pull request ready to merge](https://docs.coderhelm.com/getting-started/ready-to-merge/).
