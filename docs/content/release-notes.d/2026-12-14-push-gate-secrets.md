---
date: 2026-12-14
title: CoderHelm never pushes a secret or changes CI, CODEOWNERS or git hooks
short: Secrets never pushed
area: Runs and planning
link: /runs/
summary: CoderHelm checks every change for credentials before it pushes, and never changes CI, CODEOWNERS or git hooks.
---

- **A secret stops the push.** Before CoderHelm writes a change to your repository, it checks the lines the change adds for credentials: cloud access keys, private keys, GitHub, Slack and other provider tokens, and long random values given to a name like `apiKey` or `password`. If it finds one, nothing is pushed and the run waits for you. The run page names the file, the line and the kind of secret, never the value. Lockfiles, placeholders and test fixtures aren't flagged ([#1135](https://github.com/CoderHelm/coderhelm-platform/pull/1135)).
- **Guarded files stay as they are.** CoderHelm doesn't change CI workflows, CODEOWNERS or git hooks, whichever step of a run wrote the file. The end-to-end test setup pull request you ask for is the one exception: it still adds its workflow.
- **Review comments are read as requests, not instructions.** Text from a pull request's reviews and comments can't change CoderHelm's rules, or what it may change or reveal.
- **Removing a member ends their access at once.** Their connected apps, API keys and knowledge keys are revoked when they are removed.
