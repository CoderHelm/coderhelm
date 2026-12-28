---
date: 2026-12-28
title: CoderHelm never merges its own pull request without a person's approval
short: A person approves every merge
area: Code review
summary: CoderHelm's own pull requests now always wait for a person's approval before auto-merge, whatever the settings and the branch's rules say.
link: /reviewer/config/
---

- **A person approves first.** On a branch without review rules, auto-merge could merge CoderHelm's own pull request once its review and the checks passed. It now always waits for a person's approval, and no setting turns that off. The same goes for pull requests opened by other apps. Approvals by apps don't count, and code pushed after an approval needs a new one ([#1441](https://github.com/CoderHelm/coderhelm-platform/pull/1441)).
- **An extra yes.** Turning off a person's approval on people's pull requests while auto-merge is on, or auto-merge on while that approval is off, asks you to confirm first. The server refuses the change without it.
