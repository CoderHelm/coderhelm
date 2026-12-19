---
date: 2026-12-13
title: Rules your team states are kept where you say them
short: Team rules from Chat
area: Chat
link: /chat/
summary: Rules you state in Chat are kept, each set to the repositories it names, in one click.
---

- **Say it in Chat.** A standing rule ("from now on, always ...") or a pasted list of rules shows under Chat's answer as separate rules, each set to the repositories it names, and **Keep** saves them in one click. No settings box to copy them into, and no extra model call.
- **From an app, or from a review.** Connected AI tools keep, list and remove rules with `add_team_rules`, `list_team_rules` and `remove_team_rule`, under the same permission as the Instructions page. A general rule in someone's review comment on a CoderHelm pull request is proposed on the run's page and on For you, and kept only when someone clicks **Keep as a rule**.
- **Every agent follows them.** Kept rules are read with your instructions by the planner, the coder, the reviewer and the fix rounds, in the repositories each holds in. They are listed in **Settings**, **Instructions** and on **Learning** with who stated them, where, and a link back, to edit or remove.
- **Data fixes go where the data is written.** For a ticket about records showing where they should not, the planner looks up on the app map which repository writes them and plans the fix there; when the map doesn't say, the plan asks instead of adding a filter to the website. See [Rules your team states](/concepts/agents#rules-your-team-states).
