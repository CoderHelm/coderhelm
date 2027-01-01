---
date: 2027-01-01
title: Answer permissions and steer runs from a program
short: Steer runs from a program
area: Your machine
summary: A program can list every question and permission your runs wait for, say yes or no to a permission, and interrupt, continue, retry or cancel a run.
link: https://docs.coderhelm.com/run-on-your-machine/#what-waits-for-you
---

- **What waits for you.** `coderhelm asks --json` gives the questions and permissions of your runs, with what each asks for, since when and the choices.
- **Yes or no.** `coderhelm allow <id> once --json` answers one permission of a run on your machine. An answer that comes too late says what became of it and changes nothing.
- **Steer.** `interrupt`, `continue`, `retry` and `cancel` print the run and its state with `--json`, and end with the exit codes of `answer --json`.
- **Which run.** When more than one run of a ticket fits, these commands list the ids, end with 2 and do nothing.
- **What you may do.** `can` in `show` and `runs` has `allow` when Claude waits for a permission on your machine.
- A refused `cancel` now ends with 5, and with 4 when there is no such run. Both were 1 before. An interrupt that isn't confirmed within 25 seconds ends with 6, where it was 1. A `retry` whose answer got lost ends with 6 too, where it was 5.
- Needs runner 0.1.41: `coderhelm update` installs it.
