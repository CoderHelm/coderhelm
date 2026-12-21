---
date: 2026-12-21
title: The Voyages people picker names everyone and ticks one person
short: Voyages people picker fixed
area: Voyages
summary: Picking who has a voyage item shows every teammate by name, email or GitHub login, ticks only who has it now, and saves the pick.
link: /voyages/
---

- **Every teammate has a name in the picker.** Teammates who signed in with GitHub alone showed as empty rows. The picker on a plan row, the Give panel and Change owner now show their name, else their email, else their GitHub login, and Find matches all three.
- **One tick.** Only the person who has the item is ticked, and only **Unassigned** on an item nobody has.
- **Picking someone saves.** Giving an item nobody had to a teammate with no name on their account used to change nothing; it now saves, the row shows them, and a Jira or GitHub ticket's assignee follows ([#1273](https://github.com/CoderHelm/coderhelm-platform/pull/1273), [#761](https://github.com/CoderHelm/coderhelm/pull/761)).
- **Open items only when counted.** When CoderHelm can't read the team's voyages, the picker shows no count instead of 0.
