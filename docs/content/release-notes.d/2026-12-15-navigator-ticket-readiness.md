---
date: 2026-12-15
title: Navigator says whether each ticket is ready for work, and plans attach to tickets
short: Ticket readiness in Navigator
area: Jira and Navigator
link: /navigator/
summary: Every ticket says whether it is ready for work, needs a plan, needs a decision or is too big, and why.
---

- **Ready for work.** Every ticket that hasn't started says **Ready**, **Needs a plan**, **Needs a decision** or **Too big**, with the reason on its card, and one line above the board counts them and filters by them. It reads only what CoderHelm already knows (the ticket's words, its comments when opened, the app map, its pull requests and runs, and its plan), so it uses no tokens. **Ready rules** let the team say what ready means: acceptance criteria, an estimate, someone assigned, and how big one ticket may be.
- **Attach a plan.** From a ticket: plan it with CoderHelm, paste or upload one (Markdown, text, PDF, Word or a spec folder), link a CoderHelm plan or a document, or plan it in Claude with `/coderhelm:plan`. Every version is kept with who attached it; the ticket's run starts from the newest, and a plan the ticket outgrew says so. **Split it** turns a ticket that is too big into a CoderHelm plan of smaller tickets that reach Jira only once approved.
- **Plan all that need it** asks CoderHelm for every missing plan at once, with an estimate of the tokens first.
- **For Claude and AI tools.** New MCP tools `ticket_readiness` and `plan_attach`, and the plugin skill `/coderhelm:plan`.
