---
date: 2026-12-18
title: The Voyages list opens fast with any number of voyages, and says what Jira already did
---

- **Fast, a page at a time.** The Voyages list reads 25 voyages at a time with **Load more**, and each tab's count without reading every voyage, so a team with thousands of voyages, or an epic with thousands of issues, opens as fast as a small one.
- **Never blank.** The list's shape shows at once while it loads; switching tabs keeps the last tab on screen until the next one is there, and a tab you already opened shows at once. If the list can't be read, it says so with **Try again**.
- **The shared list look**: the same toolbar, rows, search, empty and error states as Runs and Pull requests. Search looks at every voyage on the tab, on the server.
- **One honest status.** A voyage brought in from a Jira epic reads **Not started in CoderHelm** with what Jira already did (**8 of 11 done in Jira, 3 left**), not "Breakdown ready" beside "Not started" beside "8 of 11 merged". A breakdown CoderHelm wrote reads **Breakdown to review**.
- **In the API.** `GET /api/voyages` takes `cursor`, `limit` and `q` and answers `next_cursor`; each voyage carries `done_outside` and `started`. `GET /api/voyages/capacity` reads the capacity strip on its own, and `GET /api/voyages/{id}/items` reads a voyage's items a page at a time.
