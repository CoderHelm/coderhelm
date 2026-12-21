---
date: 2026-12-21
title: Auto-merge and other features are on by default, and Setup reads every repository by itself
short: Useful features on by default
area: Setup
link: /setup/
summary: Auto-merge is on for every repository and follows the repository's own rules; Setup reads each connected repository by itself and turns on what it supports; "Yours" now means a person really chose it.
---

- **Auto-merge is on by default.** CoderHelm merges its own pull request once the repository's own rules are met: the approvals the branch requires and every check green. It never bypasses branch protection or required reviews; when the repository needs a person's approval, it waits for it. People's pull requests still also wait for a person's approval. A repository where someone turned auto-merge off keeps it off.
- **Setup reads every repository by itself.** Right after a repository is connected, and daily for any it hasn't read in 30 days. It turns on what the repository supports (tests, CI labels, security fixes, release notes, release tags) for the settings nobody chose, and leaves team-wide switches to admins. "Setup hasn't read this repo yet" no longer sits on a repository.
- **A specific reason for every feature that is off.** Release tags say which workflow cuts or runs on tags; review reminders say no Slack or Teams channel is connected (reminders are on and start once one is); nothing says "Setup leaves it to you".
- **"Yours" means a person chose it.** The reviewer settings page saved every field on each save, so every value read as someone's choice. Each save now records only the values a person changed, with who and when, and the **Yours** mark names them. Values nobody chose follow the new defaults on every existing repository; a value saved earlier counts as chosen only when it differs from the default of its time.
- Review reminders and moving stacked pull requests after a person's merge are on by default too.
