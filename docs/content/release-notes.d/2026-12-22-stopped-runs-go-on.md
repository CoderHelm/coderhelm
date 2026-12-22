---
date: 2026-12-22
title: Runs across several repositories finish more of the work
short: Several repositories finish
area: Runs and planning
summary: A question or a problem in one repository no longer holds up the others, and a stopped run that says it starts again really does.
---

- **One repository never holds up the others.** When CoderHelm has a question about one repository, it builds the rest of the plan first and asks after that ([#1338](https://github.com/CoderHelm/coderhelm-platform/pull/1338)).
- **Another approach in every repository.** When a step changes nothing in one of several repositories, the next step tries a different approach there. A task that no approach can build is put off with its reason ([#1339](https://github.com/CoderHelm/coderhelm-platform/pull/1339)).
- **Every repository of the plan has an answer.** When the plan names a repository without a file to change, CoderHelm works out the files. If nothing has to change there, the pull request and the ticket say why ([#1341](https://github.com/CoderHelm/coderhelm-platform/pull/1341)).
- **Outages and limits are named.** When GitHub doesn't answer, a run across several repositories waits and goes on. When the monthly token limit is reached, it says so ([#1338](https://github.com/CoderHelm/coderhelm-platform/pull/1338)).
- **Fixed:** a run could say it started again after an update while it stayed stopped. It now starts from where it stopped, only while the ticket is open, still assigned to the same person and without another pull request ([#1337](https://github.com/CoderHelm/coderhelm-platform/pull/1337)).
- **Fixed:** a run that moves to another repository keeps its own branch there, and leaves a branch with someone else's commits alone ([#1340](https://github.com/CoderHelm/coderhelm-platform/pull/1340)).
