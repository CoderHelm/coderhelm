---
name: ticket
description: Read one ticket in full with CoderHelm and write how to do it to .coderhelm/plan.md. Use when someone names a ticket key (such as ACME-412) and wants to start on it, or asks how CoderHelm would do it.
argument-hint: "<ticket key>"
---

# Plan a ticket

The ticket is `$ARGUMENTS`. If it is empty, ask which ticket.

1. Call `ticket_details` (`mcp__plugin_coderhelm_coderhelm__ticket_details`) for the ticket. It is read, never inferred: the description, acceptance criteria, newest comments, linked tickets, pull requests and runs.
2. Call `ticket_approach` (`mcp__plugin_coderhelm_coderhelm__ticket_approach`) for how CoderHelm would do it: a summary, the steps, the files it expects to change, the tests, the risks and questions. It is saved and counts against the team's daily limit, so call it once; pass `refresh` only when the ticket changed.
3. Call `list_team_rules` for the repositories it touches.
4. Write `.coderhelm/plan.md` in the repository root with these headings: Ticket (key, title, link), What it asks for (the acceptance criteria), Steps (numbered, each with the files it touches), Tests, Risks and open questions, and Team rules that apply. Keep the ticket's own words for the criteria.
5. Show the steps and the open questions. Don't change any code yet. To work the plan, the person runs `/coderhelm:implement`; to hand it to CoderHelm instead, `/coderhelm:handoff`.
