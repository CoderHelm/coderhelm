---
date: 2026-12-21
title: Finished pull requests and waits on a person no longer read as stalled
short: Waits say who acts
area: Runs and planning
summary: A merged or closed pull request never shows a stall, a wait on a person's approval says who must act, and a conflict CoderHelm refused says a person resolves it.
---

- **Merged and closed pull requests never stall.** A run that ended on a pull request someone later merged or closed no longer gets "No progress on this pull request" on its page a day later, and CoderHelm asks nothing more of it. That note is taken off pages that already had it ([#1280](https://github.com/CoderHelm/coderhelm-platform/pull/1280)).
- **A wait on a person says who acts.** A pull request held for a person's approval by the repository's rule says so once on its run page, with the approval it needs, and is never treated as CoderHelm's own problem.
- **Refused conflicts say a person resolves them.** When CoderHelm refused to merge a conflict (both sides changed the same lines) and nothing about it changed, the pull request no longer says CoderHelm resolves it: it says a person does, names the file and why, tells the pull request's person once, and reminds them after a day like any other wait.
- **For you and Jira reads finish inside the request.** Renewing a kept page, a sprint or Navigator's answer now finishes before the answer goes out, so a frozen read can no longer fail later and leave Chat without GitHub for a while.
