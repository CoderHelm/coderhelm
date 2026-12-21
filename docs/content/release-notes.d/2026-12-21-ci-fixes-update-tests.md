---
date: 2026-12-21
title: CI fixes update out of date tests and keep what turned CI green
short: CI fixes update out of date tests
area: Runs and planning
summary: When a change makes a test fail because it still expects the old behaviour, the run updates that test itself, CI-only tests included, and later rounds keep the fix that turned CI green.
link: https://docs.coderhelm.com/getting-started/first-run/
---

- **Out of date tests are updated.** A test that still expects what the ticket changed (an old text, selector, count or snapshot) is updated in the same run, with its page object, fixtures and snapshots, the way your AGENTS.md or CLAUDE.md says. A test that runs only in CI is updated in code without running it. Assertions are never deleted or loosened, and a test of an acceptance criterion is never bent to fit the code ([#1271](https://github.com/CoderHelm/coderhelm-platform/pull/1271)).
- **A CI fix that turned CI green is kept.** A later round on the pull request, such as finishing planned work, no longer puts back what that fix replaced unless it says why.
- **A usage limit pauses a CI fix.** A fix round that meets your team's daily or monthly limit spends none of its attempts and goes on by itself when the limit resets. Green CI also clears the count of pushed fixes, so a test that goes red again later gets its own fixes.
