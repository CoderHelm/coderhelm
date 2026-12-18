---
date: 2026-12-17
title: API Gateway checks credentials before CoderHelm runs
---

- **Every route that takes a credential has an authorizer.** On your install's API, `/api/*` and `/mcp` let a request through only when it carries a credential the install issued: a session, a token the install signed, or an API or knowledge key on record. The GitHub, Stripe, relay and SNS webhooks need their signature header, and CI's calls need a GitHub Actions token. AWS Security Hub's APIGateway.8 check passes for those routes. CoderHelm still checks everything else itself, as before ([#1209](https://github.com/CoderHelm/coderhelm-platform/pull/1209)).
- **What stays public, and why.** Some routes must stay public: sign-in, OAuth, links in emails, the runner's sign-in, and others. The [security model](/self-host/security/) lists each one with its reason, so you can mark them accepted in Security Hub.
- **A request with no API key, or a key your install never issued,** now gets a `403` from API Gateway instead of CoderHelm's `401`. A revoked or expired key still gets the `401` with its reason.
