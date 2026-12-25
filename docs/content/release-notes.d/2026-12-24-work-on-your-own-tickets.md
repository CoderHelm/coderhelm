---
date: 2026-12-24
title: Work on your own tickets with Claude Code from the terminal
short: Your tickets in the terminal
area: Your machine
summary: See your tickets in the terminal, press Enter to work on one in your own Claude Code, and hand it back to CoderHelm when you want.
link: https://docs.coderhelm.com/run-on-your-machine/#work-on-your-own-tickets-with-claude
---

- **Your tickets in the terminal.** Press tab in `coderhelm` to see your open tickets and the ones nobody has, each with where it stands. Enter opens your own Claude Code in a copy of the ticket's repository, with the ticket to read. `g` lets CoderHelm do it instead.
- **One person at a time.** A ticket you work on is yours: CoderHelm and your teammates can't start it until you give it back or let it go. CoderHelm uses no model tokens while you have it. If you use more than one machine, the others tell you which one has it.
- **Inside Claude Code too.** `coderhelm setup` offers to add your tickets to your own Claude Code: it lists them, starts one with you and hands it back. Claude Code asks you each time before it hands one back ([#1398](https://github.com/CoderHelm/coderhelm-platform/pull/1398)).
