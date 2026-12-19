---
date: 2026-12-15
title: Your own Microsoft Entra app, set in Settings
short: Your own Microsoft Entra app
area: Settings
link: /settings/sign-in/
summary: An owner can set the team's own Microsoft Entra app for sign-in, the same way as Okta.
---

- **Your own Microsoft Entra app, from Settings.** A team's owner (on a self-hosted install, the organization's owner) can now enter their own Entra app in **Settings, Sign-in rules, Microsoft Entra**: the tenant, the client ID and the client secret, set up the same way as Okta. The secret is encrypted and never shown again, and the app is saved only after the owner's own Test sign-in within the hour. On a self-hosted install it also serves **Continue with Microsoft**, so nobody has to edit AWS Secrets Manager. Without one, Microsoft sign-in uses the install's own app as before.
