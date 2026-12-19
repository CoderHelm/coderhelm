---
date: 2026-12-12
title: Logs reads each line's own level before its words
area: Logs
link: /logs/
summary: Logs reads each line's own level before its words, so fewer false alarms.
---

- **No findings from normal output.** The log analyzer now reads the level a line was written at, and its shape, before any word in it. Lines written at INFO or DEBUG, aws-cli upload progress from a deploy (a file called `errors/404.html` is not an error), and metrics records are no longer findings, and open findings made from them resolve at the next analysis with "not an error" and why ([#1118](https://github.com/CoderHelm/coderhelm-platform/pull/1118)). A line written at INFO that carries a stack trace still counts, and so does a 5xx response at any level.
