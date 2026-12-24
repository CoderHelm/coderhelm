---
date: 2026-12-22
title: What a merged pull request really took
short: What a merged PR took
area: Analytics
summary: Analytics now shows the tokens and the times a person stepped in for each merged pull request, with failed runs and closed pull requests counted in, and a CSV to download.
link: /analytics?tab=merged-prs
---

- **Per merged PR, on Analytics.** Tokens for each pull request that merged, with the attempts that failed or were closed counted in, and how often a person stepped in: commits, requests for changes, answers, messages and retries. By week, by repository and by kind of work ([coderhelm-platform#1321](https://github.com/CoderHelm/coderhelm-platform/pull/1321), [coderhelm#790](https://github.com/CoderHelm/coderhelm/pull/790)).
- **The five that took the most, and why.** Attempts before it on the same ticket, rounds of CI fixes, requests for changes.
- **Your own Claude plan stays apart.** Tokens a run used on someone's own machine are shown on their own and never added in.
- **Small numbers stay small.** With fewer than 5 merged pull requests you see counts, with no average and no change. A week, repository or kind of work without an average says **Too few**.
- **Download CSV**, and the same numbers in the API.
