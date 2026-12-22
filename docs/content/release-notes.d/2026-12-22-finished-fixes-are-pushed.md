---
date: 2026-12-22
title: A finished CI fix is pushed even at the end of its time
short: Finished fixes reach the pull request
area: Runs
summary: A CI fix that was written and checked just before its time ended now goes through the push checks like any other, the run says what each fix round really did, and Retry goes on from a fix that wasn't pushed.
link: https://docs.coderhelm.com/docs/getting-started/first-run/
---

- **Finished work is pushed.** A fix round whose coder finished, with its checks green on the last edit, just before its time ended now goes through the same push checks as any other fix. Those checks are as strict as before: a red or stale fix is still held.
- **A fix with no checks yet gets them.** When the time ran out after the fix was written but before its checks ran, CoderHelm runs the checks and pushes in the next step without asking the model again. This also covers review comment rounds.
- **True words.** The run says "found nothing to change" only when a round finished with no edits. Otherwise it says the round ran out of time before it had a fix, or that it made a fix that isn't pushed, and why.
- **Retry goes on from the kept fix.** Retry on a run whose fix wasn't pushed continues from that fix on its work branch instead of starting the ticket over.
- **Faster file reads.** A command that only reads several files, like `cat a.ts b.ts`, is answered from CoderHelm's copy of the repository instead of the sandbox.
