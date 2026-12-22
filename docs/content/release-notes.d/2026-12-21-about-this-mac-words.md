---
date: 2026-12-21
title: About this Mac says commit signing and the keychain plainly
short: About this Mac, plainly
area: Your machine
link: /machine/
summary: The About this Mac card separates what can stop a run from what is only good to know, says pushed commits are signed and Verified, and says how long a run waits on a keychain question.
---

- **Commit signing, said right.** For a person who signs their own commits, About this Mac used to say "commits a run makes aren't signed", which read as a problem. It now says the commits CoderHelm pushes are signed and show Verified on GitHub, and that runs never use your own signing key, so 1Password, Touch ID or your signing app never holds one up.
- **What can stop a run, apart.** Only the notes that can stop a run while you're away sit under that heading; the rest is under **Good to know**, and a machine with nothing that can stop a run shows no such heading.
- **The keychain question in plain words.** When macOS may ask whether claude can use your login keychain, the card says a run waits for that answer and stops after your team's stall time (15 minutes by default) without one, then CoderHelm's cloud carries on.
