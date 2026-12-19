---
date: 2026-12-18
title: A Mac with FileVault on is no longer marked not ready on a busy machine
---

- **Disk encryption, checked honestly.** On a busy Mac the CoderHelm app's FileVault check could run out of time, and "couldn't check" was reported as "not encrypted", so tickets went to the cloud. The check now asks `fdesetup` and, when that can't answer, the disk's own FileVault setting. It waits longer and keeps a late answer for the next check. When it truly can't tell, `coderhelm status` and `coderhelm fix` say so and why, and that alone never marks the machine not ready ([#1249](https://github.com/CoderHelm/coderhelm-platform/pull/1249)).
- **`coderhelm fix` agrees with CoderHelm.** It starts from what the machine last told CoderHelm, checks each reason again, and never says "Nothing to fix" while the machine isn't ready. When a reason passes now, it says so and the machine tells CoderHelm at once.
