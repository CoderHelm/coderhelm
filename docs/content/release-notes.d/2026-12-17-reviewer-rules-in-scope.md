---
date: 2026-12-17
title: The reviewer's rules speak only to a change in their scope
short: Review rules in their scope
area: Code review
link: /reviewer/
summary: Each review rule now speaks only to the changes it is about, so the reviewer stops flagging code a rule never meant.
---

- **Every rule says when it applies.** The built in rules (a record is hidden by its ID, results are never filtered after the API paginated them, data is fixed where it comes from) now each state their scope, and the reviewer decides that first. A change outside a rule's scope gets nothing from it, and a required rule never blocks a change it isn't about ([#1195](https://github.com/CoderHelm/coderhelm-platform/pull/1195)).
- **Fewer false blocks.** A pull request that keeps a list in memory, filters on what a person typed in a search box, or cleans text while mapping data no longer gets a blocking "hidden by a pattern" finding. The record rule needs the ticket to ask to hide a record and name it in the same sentence; a ticket key, a date, a version or a `#123` reference is never taken as its ID. A page filter is held only right where the page is fetched. A finding inside the scope says what put the change there.
- **Your team's rules get a scope too.** A rule kept from Chat, a review comment, Settings or `add_team_rules` gets when it applies, read from its own words ("when a list is paginated, ...") or given as `applies_when`, and read again when its words change. Agents read each rule with its scope, and rules kept before this read theirs from their words. See [Rules your team states](https://docs.coderhelm.com/concepts/agents/#rules-your-team-states).
