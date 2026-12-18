---
date: 2026-12-18
title: Voyages: change the owner, give items from the list, and Run on for a voyage or one item
---

- **Change who owns a voyage.** **More**, then **Change owner** on a voyage, or **Change owner** in a row's menu on the Voyages list. The owner, or anyone who may auto-run voyages, can hand it to a teammate; it is logged.
- **Give items from anywhere.** Select several items on a voyage's **Items** tab and choose **Give to someone…**, or use **Give items to someone** in a list row's menu. It is the same panel as before: who, and done by CoderHelm on their machine, CoderHelm cloud or by hand.
- **Run on for a voyage, and for one item.** The same **Run on** menu as the fix buttons: CoderHelm cloud, your machines and teammates' machines that allow Voyages items, with **Allow Voyages items here** for your own. A voyage's choice is the default for its items; an item's own choice wins.
- **A running item says what happens first.** Giving it to someone else or moving where it runs: its run finishes where it is and the next round follows, or, from a machine to the cloud, it can move now.
- In the API: `PUT /api/voyages/{id}/owner`, `PUT /api/voyages/{id}/run-on` and `POST /api/voyages/{id}/handover`, and `move_now` on the `assign` edit.
