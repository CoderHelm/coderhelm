---
date: 2026-12-21
title: A check that waits says what it waits on, and stops
---

- **Named, not hung.** A sandbox check that prints nothing and uses no CPU for 3 minutes is stopped, and the run page says what it waited on, for example "The tests waited on api.example.com, which the sandbox can't reach". The run goes on with the change marked not verified. A domain the network list refuses is named the moment it is refused.
- **Never a third time.** The same check stopping the same way twice in one run is not started again; it is named as the blocker.
- **Builds end with their step.** Every sandbox build has its step's time left, so none starts without the time to finish, and the builds a step started stop when it reaches its time limit.
