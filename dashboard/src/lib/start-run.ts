// Starting a run from the dashboard: a task in words, or a ticket's address
// (the gateway's routes/run_start.rs and routes/start_work.rs).

import { request } from "./api";
import type { Placement } from "./local-runs";

export interface StartOptions {
  repos: { repo: string; about: string }[];
  /** Why nothing can start now (a limit, no repository on), or null. */
  stopped: string | null;
}

export interface StartBody {
  task?: string;
  ticket?: string;
  repo?: string;
  plan_first?: boolean;
  where?: string;
  again?: boolean;
}

export interface StartResult {
  /** `queued`, `already_running` or `pr_open`. */
  status: string;
  created: boolean;
  run_id: string;
  url: string;
  ticket_id: string;
  repo: string;
  title: string;
  repo_why: string;
  message: string;
}

export const startApi = {
  options: () => request<StartOptions>("/api/runs/start/options"),
  where: (repo: string) => request<{ placement: Placement }>(`/api/runs/start/where?repo=${encodeURIComponent(repo)}`),
  /** `key` names this start: the same key again is the same run. */
  start: (body: StartBody, key: string) =>
    request<StartResult>("/api/runs/start", { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(body) }),
};

/** A key for one start. */
export function newStartKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
