---
date: 2026-12-18
title: Reviews list the files in the order to read them, and say what code only moved
---

- **Read in this order.** On a pull request of three or more files, the review's PR Overview groups the changed files in the order a person should read them: the core of the change first, then the code it touches, then tests, then config and docs. Each group has a line on why its files go together. Every changed file is in one group; files the reviewer didn't place go last under **Other changes**. The review's session page shows the same groups. Smaller pull requests, and reviews written before this change, keep the file table.
- **Moved without changes.** When a pull request moves code from one file to another without changing it, the overview names the two files and the number of lines, so you know those lines were already there. The reviewer is told too: it checks the move (imports, what the code can still reach, callers left pointing at the old place) and doesn't raise findings on the moved lines as if they were new. The match is made from the diff, with no model, and ignores indentation; moves within one file and copies are reviewed as normal changes.
- **In the API.** A review session's `overview` carries `groups` (title, why, files) and `moves` (from, to, lines) ([#1228](https://github.com/CoderHelm/coderhelm-platform/pull/1228), [#728](https://github.com/CoderHelm/coderhelm/pull/728)).
