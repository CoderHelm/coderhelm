---
date: 2026-12-14
title: The runner installs on self-hosted installs
area: Your machine
link: /machine/
summary: The runner installs on self-hosted installs from the install's own address.
---

- **The runner's install command works on a self-hosted install.** The install script is now served at `/api/runner/install.sh`, a path every install already sends to its API, so the command on Your machine (`curl -fsSL https://<your address>/api/runner/install.sh | sh -s -- --server https://<your address>`) fetches it. The earlier `/runner/install.sh` reached the dashboard instead and answered "not found". On coderhelm.com the command stays `curl -fsSL https://coderhelm.com/install | sh`.
