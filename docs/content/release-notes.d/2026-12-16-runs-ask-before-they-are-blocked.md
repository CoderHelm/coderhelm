---
date: 2026-12-16
title: Runs on your machine ask instead of being blocked
short: Runs ask instead of stopping
area: Your machine
link: /machine/
summary: When a run on your machine needs a command its rules don't allow, it asks you: allow once, always in this repo, or deny.
---

- **A run asks you.** When a run on your machine needs a command its rules don't allow, it asks on the run page, in a notification and in `coderhelm asks`: Allow once, Always in this repo, or Deny. With no answer in 10 minutes it goes on without it and says so. Credentials, pushes and the commands runs never get are still never asked about.
- **Hosts it couldn't reach.** A private registry or staging API the sandbox refused becomes a question for the next runs: Allow in this repo, or Keep blocked. Hosts that look like production are never allowed for good.
- **What runs can do in each repo.** Your machine lists the commands and hosts you added for each repository, each removable, and suggests commands from your own Claude allow rules to confirm once.
