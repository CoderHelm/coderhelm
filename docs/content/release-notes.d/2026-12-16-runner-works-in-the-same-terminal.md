---
date: 2026-12-16
title: The runner works in the terminal you installed it from
short: Install works in the same terminal
area: Your machine
link: /machine/
summary: After the one-line install, coderhelm works in the same terminal, with no new shell and no sudo.
---

- **`coderhelm` works right after the install command, in the same terminal.** `curl -fsSL https://coderhelm.com/install | sh` links `coderhelm` into a folder already on your PATH that is yours to write, such as `/opt/homebrew/bin` or `~/.local/bin`, never with `sudo`. There is nothing to paste, source or reopen. New terminals find it as before ([#1171](https://github.com/CoderHelm/coderhelm-platform/pull/1171)).
- **Older installs fix themselves.** The runner checks this each time it starts or updates, and `coderhelm status` and `coderhelm diagnose` check it too. If `coderhelm` can't be found by name, they put back what is missing and say what they changed. `coderhelm uninstall` removes only its own link.
- **coderhelm.com/install always serves the current script.** It now redirects to the install script in the platform repository, so it can't fall behind. Each runner release also carries its install script, signed with the release.
