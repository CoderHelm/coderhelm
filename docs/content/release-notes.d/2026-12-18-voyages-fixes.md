---
date: 2026-12-18
title: Voyages brought in from Jira start, run and finish as they should
---

- A voyage's page offers **Start** before it runs and **Start next** when auto-run is off, instead of a Pause that couldn't work. Whoever starts a voyage brought in from Jira becomes its owner.
- Items move on when their pull request opens and merges, so lanes free up, what waits on them starts, and the forecast learns the voyage's own pace. An item starts once even when a sweep and a press pick it together.
- Issues closed in Jira say **Done in Jira**, never merged, and count toward how far the voyage is before it has a forecast.
- An issue someone is working on in Jira (In Progress, QA) waits for them; CoderHelm runs it only when a person starts that item.
- Bringing an epic in writes one line in the decisions log, not one per issue. An issue put back in its epic rejoins as the same item. A "blocks" link removed in Jira isn't made again until someone keeps CoderHelm's order, and keeping Jira's close of a won't-do issue drops its item.
- Items held for a question start once it's answered, and a pass of the sweep never undoes an answer given while it ran.
- The page reads the voyage again every 30 seconds while items run, the item panel shows what changed after an action, giving a Jira item to someone starts from its assignee, and viewers no longer see Jira buttons they can't use.
