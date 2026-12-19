---
date: 2026-12-18
title: A broken caller outside the diff can hold the merge
---

- **The second check sees the code a finding cites.** Before a finding is posted, a second check decides whether it holds up. That check used to see only the diff, so a finding about a caller the change breaks in another file was always weakened to a concern. Now CoderHelm reads the lines each finding cites at the pull request's head and shows them to that check beside the finding, with the finding's full reasoning. A finding that cites nothing readable is still judged on the diff alone ([#1235](https://github.com/CoderHelm/coderhelm-platform/pull/1235)).
- **A break the change causes is the change's bug.** A caller, importer, saved value or config that the change breaks in code it didn't edit can request changes like any other bug, with its failing input. A problem that was already there before the change is still a note.
- **Release notes for shipped packages.** When a change touches a package that ships to others, the review checks that its release note names every package whose shipped code changed, including packages that bundle the changed one.
