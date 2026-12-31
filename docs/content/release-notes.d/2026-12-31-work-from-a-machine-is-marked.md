---
date: 2026-12-31
title: Work done on a person's machine always gets somebody else's approval
short: Work from a machine is marked
area: Code review
summary: CoderHelm keeps the names of everybody whose machine wrote part of a pull request, and merges it only after somebody else approved it.
link: https://docs.coderhelm.com/getting-started/reviewer/
---

- **Whose work it is.** A run keeps the names of everybody whose machine wrote part of it, also when the work moves to a retry or to another pull request. The approval comes from somebody else who can write to the repository. When one doesn't count, the pull request says whose and why ([#1452](https://github.com/CoderHelm/coderhelm-platform/pull/1452)).
- **The merge queue.** A queued pull request that has to wait for a person leaves GitHub's merge queue, and goes back in once nothing is open.
- **Large pull requests.** A person merges a pull request with 250 commits or more, or with work from more than 30 pull requests in it. What is in the base branch already doesn't count.
