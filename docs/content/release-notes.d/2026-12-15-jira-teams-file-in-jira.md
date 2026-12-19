---
date: 2026-12-15
title: Teams on Jira get every CoderHelm ticket in Jira
short: Follow-ups filed in Jira
area: Jira and Navigator
link: /settings/integrations/
summary: Teams on Jira get CoderHelm's follow-up tickets in Jira instead of GitHub issues.
---

- **Tickets go to your tracker, never by where the work came from.** A team with Jira connected no longer gets GitHub issues for follow-ups from log investigations or alerts. Those follow-ups, and the tickets CoderHelm opens for security upgrades, flaky tests and failed scheduled skills, now go to Jira. They go to the project set for the repository, else to **Default project for new tickets** (Settings, Integrations, Jira, under **New tickets**). A follow-up of a Jira ticket still goes to that ticket's project. With no project set, CoderHelm keeps the drafts on the run and names the setting. A new plan with no destination picked goes to Jira too. Teams without Jira keep getting GitHub issues ([#1151](https://github.com/CoderHelm/coderhelm-platform/pull/1151)).
