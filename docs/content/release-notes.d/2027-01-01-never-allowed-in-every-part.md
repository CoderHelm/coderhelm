---
date: 2027-01-01
title: Programs that are never allowed are refused in every part of a command
short: Never allowed, in every part
area: Your machine
summary: Runs on your machine refuse programs such as docker, kubectl and curl wherever a command starts them, and Always is only offered when the rule holds.
link: https://docs.coderhelm.com/run-on-your-machine/#what-a-run-may-do-and-when-it-asks-you
---

- **In every part.** Programs that reach out of the run's copy, such as `docker`, `kubectl`, `aws` and `curl`, are refused also after `&&`, in a pipe or on the second line of a command.
- **Your own scripts.** A script of your repo that starts one itself, such as `npm run docker:up`, isn't touched by this.
- **Always holds.** **Always in this repo** is only offered for a command that can be a rule. Your machine's settings say why another one isn't saved.
- **Checks that are left out.** When one of your team's checks can't run as written, the run's page names it with the reason.
- Needs runner 0.1.41: `coderhelm update` installs it.
