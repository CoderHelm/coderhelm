---
date: 2026-12-23
title: See how risky each pull request is, and what could go without a person
---

- **A risk rating on every pull request.** CoderHelm rates each one at its exact commit and says why: what it touches, its size, its tests, past reverts and who owns the files. Nothing written in the pull request changes it.
- **Your policy, in your repository.** `.coderhelm/approvals.yml` on the base branch says which low risk changes may be approved without a person.
- **It watches first.** **Code review**, **Risk** shows what your policy would have approved beside what people did. Approving for real is off until an admin turns it on for a repository.
- **It never goes around your rules.** Files with code owners wait for them, a new commit takes the approval back, and CoderHelm never approves its own work.
- Read [Approval by risk](https://docs.coderhelm.com/getting-started/approval-by-risk/) for the details ([#1350](https://github.com/CoderHelm/coderhelm-platform/pull/1350)).
