---
date: 2027-01-01
title: "UI proof is your choice: off, screenshots, or screenshots and video"
short: UI proof choices
area: Runs and planning
summary: UI proof is off until an admin turns it on. A repository can have pictures, or pictures and one short video, and anyone can record a video of a single pull request.
link: /concepts/ui-proof/
---

- **Off unless you turn it on.** The browser proof used to run on every pull request that changed a page. It is now off for every repository, and off uses nothing. An admin picks **Screenshots** or **Screenshots and video** in the repository's **Preview access**, with what each uses beside it. If a repository had **UI proof required** on, pick a level to use it again.
- **A short video, before and after.** The flow that best proves the change is recorded with every click visible and the waiting cut out. The run page plays it with a button for each check.
- **One pull request at a time.** **Record a video** on the run page makes one video without turning it on for the repository.
- **It stops itself.** At most 3 times per pull request, 10 where the proof is required, and 10 times a day for a team, and only again when the changed pages change.
- **Required means required.** With **Required to merge** on, only a finished proof that passes lets a change to a page merge. While the proof waits, a limit is reached or the change couldn't be checked, the check holds the merge, says why and says how to go on. Turning the setting off lets held merges go without a push.
- **Kept private, then deleted.** Pictures and videos from a browser are open only to people who can see the run, are no longer put on GitHub, and are deleted after 30 days. An Expo app's frames from a simulator keep their own setting and stay in the repository. See [UI proof](/concepts/ui-proof/).
