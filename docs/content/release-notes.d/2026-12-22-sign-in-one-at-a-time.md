---
date: 2026-12-22
title: "Runner 0.1.14: two commands at once keep your machine connected"
short: Two commands at once keep your machine connected
area: Your machine
summary: Commands that renew your machine's sign-in at the same moment now take turns, and a dropped connection no longer ends it.
link: https://docs.coderhelm.com/run-on-your-machine/
---

- **Take turns.** Your machine's sign-in is renewed as it is used. Two `coderhelm` commands doing that at the same moment could disconnect the machine. They now wait for each other.
- **A dropped connection.** When the renewed sign-in never reaches your machine, CoderHelm renews it once more within a minute or so, and tells you in the dashboard and on your machines.
- **Copies are still caught.** An old sign-in used again later disconnects the machine, as before. Your machine now says that this is why, and how to connect it again.
- **Connect again.** `coderhelm setup` connects a machine whose sign-in ran out, instead of saying it is connected.

([#1315](https://github.com/CoderHelm/coderhelm-platform/pull/1315))
