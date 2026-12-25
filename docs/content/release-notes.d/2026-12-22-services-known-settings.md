---
date: 2026-12-22
title: Local services take the settings they know
short: A clear list of settings for local services
area: Your machine
summary: Runner 0.1.17 starts your repo's services from a list of compose settings it knows, and each run's volumes and networks are its own.
link: /machine/
---

- **Known settings.** The usual ones work: images, commands, environment, ports, health checks, volumes and folders of the repo. Any other is refused by name, and the run goes on without services.
- **The run's own.** Volumes, networks and built images belong to the run and go when it ends. A `name:` in the file is ignored.
- **Fewer rights.** Service containers run without rights that databases don't need.
- **Dev containers.** A failing CI step can use your dev container's image. `features` and builds aren't taken.
- **Update to use services.** Machines with an older `coderhelm` run without services until they update. Your machine says so, with the command: `coderhelm update`.
