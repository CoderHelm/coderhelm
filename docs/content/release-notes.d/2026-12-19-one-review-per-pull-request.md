---
date: 2026-12-19
title: One review per pull request at a time, and re-reviews that read what changed
---

- **One review at a time.** A pull request has one review running at a time, and a commit is never reviewed twice at once. Pushes, labels and other triggers that arrive while a review runs, or within ten minutes of one starting, fold into one review of the newest commit.
- **Re-reviews read what changed.** After a review that asked for changes, the next push is reviewed on the files that changed and every file an open finding is on, with each earlier finding checked again. Such a review never approves on its own: before any approval, the whole pull request is reviewed in full.
- **Replies are answered briefly.** A reply under one of CoderHelm's findings is answered in the thread from the finding and the code around it. The verdict changes only when the reply settles the finding.
- **Description edits don't start a review.** The next review reads the description as it is then; `@coderhelm re-review` reviews the current commit again.
- **CoderHelm's own pull requests** aren't reviewed while their run is still working on them. They get one full review when the run hands them over, when they are marked ready, or at the merge gate.
