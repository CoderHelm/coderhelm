// The calls behind "Where work runs" (gateway `local_runs::dash::work_routes_*`).

import { request } from "./api";
import type { KindRoute, WorkRoutes } from "./team-work";

export const teamWorkApi = {
  get: () => request<WorkRoutes>("/api/local-runs/work-routes"),
  save: (rows: KindRoute[]) => request<WorkRoutes>("/api/local-runs/work-routes", { method: "PUT", body: JSON.stringify({ rows }) }),
};
