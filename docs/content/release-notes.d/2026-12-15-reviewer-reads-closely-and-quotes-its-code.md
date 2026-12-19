---
date: 2026-12-15
title: The reviewer reads risky lines closely and shows the code it blocks on
short: Reviews quote the code
area: Code review
link: /reviewer/
summary: The reviewer reads risky lines closely and quotes the code a finding is about.
---

- **Every blocking finding shows its code.** A finding now quotes the line it is about. If that line isn't in the file at the commit or in what the change removed, the finding becomes a note naming the line, so a finding about code that isn't there never holds a merge ([#1160](https://github.com/CoderHelm/coderhelm-platform/pull/1160)).
- **Risky lines are marked for a second look.** A quick scan of the diff marks event text placed in a workflow script, a trigger that runs with your secrets on other people's pull requests, an action moved off a pinned commit, skipped tests, removed assertions and silenced checkers. The reviewer reads each one and raises a finding only when the code shows a problem.
- **It checks the changes a quick read misses.** These include a name still used somewhere else, a removed guard, a changed default or error something relies on, a tidy-up that changes a result, and a weakened test. A finding still blocks only for a concrete bug, a security issue, a failing check or a risk of data loss. See [The PR reviewer](/getting-started/reviewer#what-it-reads-closely).
