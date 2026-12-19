---
date: 2026-12-16
title: Runs on your machine keep your local secrets home and stop before touching production
short: Local secrets stay home
area: Your machine
link: /machine/
summary: Runs on your machine keep your local secrets out of what they send, and stop before touching production.
---

- **Your local secrets stay on your machine.** Every value in the `.env` and local config files your setup brings into a run, and in the run's environment, that could be a secret is hidden from everything your machine sends CoderHelm, whatever it looks like. A change that would put one of those values into the repository isn't uploaded: the run goes to the cloud and `coderhelm logs` names the file and line.
- **Production settings stop a run before it starts.** A database or service on a host named for production, a live Stripe key, a cloud profile named for production or `NODE_ENV=production` stops the run before anything runs, and the cloud takes it. Mark a setting safe for runs with `coderhelm safe acme/web NODE_ENV`.
- **Common commands just run, and nothing waits for a keypress.** Runs use your languages' usual build, test, lint and format commands without a rule, run commands as in CI, stop a command that never ends after 5 minutes, and keep Claude Code from updating itself mid-run. A shell or proxy setting for your company network now reaches Claude too.
- **The run page says why a run moved.** When a run leaves your machine because Claude is signed out, a setting looked like production, the change held a local secret or Claude Code changed version, the run page says that instead of "stopped reporting".
