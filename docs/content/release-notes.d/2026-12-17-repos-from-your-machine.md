---
date: 2026-12-17
title: Your machine picks its repos from the clones on it, and setup asks everything on one screen
short: Repos picked from your clones
area: Your machine
link: /machine/
summary: Setup finds your team's repos already cloned on the machine, ticked, and asks everything else on one screen.
---

- **Setup finds your repos.** `coderhelm setup` now ends with one screen: the clones of your team's repos it found on the machine, ticked, each with its folder, the local files a run brings and its setup and checks, then how runs use the machine (run my tickets here, tickets at the same time, keep the Mac awake while plugged in, lower priority, items teammates give you, notifications), each with a default. Enter takes them all; `--yes`, or no terminal, takes them without asking. Run it inside a repo's folder and that repo is on the list. Documents, Desktop and Downloads are looked through only after you say yes. Every choice is saved to the same settings Your machine shows ([#1190](https://github.com/CoderHelm/coderhelm-platform/pull/1190)).
- **Pick the repos, with the defaults ticked.** On Your machine, the repos found on the machine come ticked under **Found on this Mac**, with their folder, and the rest of your team's repos follow unticked, so it's one click. When every repo is in one organization it's named once and the rows show only the repo names; long names wrap instead of being cut off. A clone found later is suggested with **Add**, never added by itself.
- **New commands.** `coderhelm add` runs the repo of the folder you're in (or a folder or repo you name), `coderhelm remove` stops running one, `coderhelm repos` lists what runs here and what was found, and `coderhelm settings` shows or changes how runs use the machine (`coderhelm settings set keep-awake off`). `coderhelm` on its own shows the machine's state and the next step, `--json` works on the read commands, every error says what to run, and a mistyped command names the nearest one. Tab completion for zsh, bash and fish is installed with the runner. The commands came with runner 0.1.4, which installs reach by updating themselves.
- **Breaking for anyone who typed `coderhelm remove` to uninstall:** it now removes one repo, and on its own says to run `coderhelm uninstall`, which is unchanged.
