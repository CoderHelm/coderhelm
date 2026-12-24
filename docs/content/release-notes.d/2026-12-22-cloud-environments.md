---
date: 2026-12-22
title: Shape the cloud environment your runs use
short: Cloud environments
area: Runs and planning
summary: Set the language versions, services, setup steps and secrets a repository's cloud runs use, try them first, and go back to any earlier version.
link: /concepts/cloud-environments/
---

- **Nothing to set for most teams.** Cloud runs still copy the CI job that runs your tests, and nothing changes for a repository without a saved environment. Postgres, MySQL and Redis start once you save one; the page fills in the ones your CI uses.
- **Your own setup.** Open a repository in **Settings**, **Repositories**, then **Cloud environment**. It opens with a short summary of what CoderHelm found in your repository. Try it, save it, or edit the language versions, services, system packages, setup steps, values, checks and machine size first. A team default covers every repository.
- **Built ahead.** Your setup runs once on the default branch, and every command starts from what it left. It is built again when your lock files or the setup change.
- **A bad setup never stops runs.** They keep the last environment that worked, and the team is told once, with the lines that matter. Every version is kept, and any of them comes back with one click.
- **Secrets for setup only.** A secret goes to the setup steps you pick, on the default branch. A run's commands, pull requests and the agent never get it. See [Cloud environments](/concepts/cloud-environments/) ([#1323](https://github.com/CoderHelm/coderhelm-platform/pull/1323)).
