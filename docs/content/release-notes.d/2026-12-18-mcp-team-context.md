---
date: 2026-12-18
title: Your AI tools get what CoderHelm's agents know, and your team's data sources
---

- **What the agents read before they work.** Claude, Cursor and any other app connected to CoderHelm can read your team's instructions (`team_instructions`), what CoderHelm's reviewer learned from your team's corrections (`review_lessons`) and what its coder learned from what became of its pull requests (`learned_lessons`), next to the memories, rules and skills they already had.
- **Your team's data sources, read only.** With the new `data:read` scope, `data_sources` lists the databases and warehouses, logs, REST APIs, metrics, New Relic, Airflow, WAF and AWS reads your team connected, and `data_query` runs one, the same reads the agents and Chat make. The read runs on CoderHelm's side with your team's connection, so no password or key reaches the app.
- **Ask the planner.** `ask_planner` puts a question to CoderHelm's planner the way the plan chat does, and a plan it writes is kept with `plan_attach` after your yes.
- **Your own access.** A data read needs a role that opens Data sources; anyone else is told to ask an admin or owner. Every call is in the team's log, with the tool and source and never the query's words, and on the Data sources page's lookup log.
- See [Connect your AI tools](/mcp#your-teams-data-sources).
