// Tasks that start by themselves: on a schedule, on an event or by a signed
// call (the gateway's routes/auto_tasks.rs).

import { request } from "./api";
import type { StartResult } from "./start-run";

export type AutoTrigger =
  | { kind: "schedule"; cron: string; timezone: string }
  | { kind: "event"; event: AutoEvent; repo: string; filter: string }
  | { kind: "webhook" };
export type AutoEvent = "issue_labeled" | "pr_merged" | "alert";

/** One line of a task's history. */
export interface AutoEntry {
  id: string;
  at: string;
  did: "started" | "skipped" | "refused";
  label: string;
  link: string;
  why: string;
  run_id: string;
  ticket_id: string;
}

export interface AutoTaskDraft {
  name: string;
  text: string;
  repo: string;
  plan_first: boolean;
  cloud: boolean;
  trigger: AutoTrigger;
  per_day: number;
}

export interface AutoTask extends AutoTaskDraft {
  id: string;
  on: boolean;
  owner_name: string;
  /** Why CoderHelm turned it off itself, or empty. */
  off_why: string;
  mine: boolean;
  /** This person may turn it off or delete it. */
  can_stop: boolean;
  hook_url?: string;
  secret_hint: string;
  starts_today: number;
  next: { at: string; label: string } | null;
  last: AutoEntry | null;
}

export interface AutoTaskList {
  /** The team's switch: off, no task starts anything. */
  on: boolean;
  switched_by: string;
  can_switch: boolean;
  can_create: boolean;
  tasks: AutoTask[];
}

export interface AutoCheck {
  ok: boolean;
  what: string;
}

const at = (id: string, rest = "") => `/api/auto-tasks/${encodeURIComponent(id)}${rest}`;
const send = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const autoTasksApi = {
  list: () => request<AutoTaskList>("/api/auto-tasks"),
  setSwitch: (on: boolean) => request<{ on: boolean; switched_by: string }>("/api/auto-tasks/switch", send("PUT", { on })),
  /** `secret` comes back once, for a task started by a signed call. */
  create: (t: AutoTaskDraft) => request<{ task: AutoTask; secret?: string }>("/api/auto-tasks", send("POST", t)),
  update: (id: string, t: AutoTaskDraft) => request<{ task: AutoTask; secret?: string }>(at(id), send("PUT", t)),
  setOn: (id: string, on: boolean) => request<{ task: AutoTask }>(at(id, "/on"), send("POST", { on })),
  remove: (id: string) => request<{ ok: boolean }>(at(id), send("DELETE")),
  newSecret: (id: string) => request<{ task: AutoTask; secret?: string }>(at(id, "/secret"), send("POST", {})),
  /** Every check a start makes; nothing starts. */
  check: (id: string) => request<{ checks: AutoCheck[] }>(at(id, "/test"), send("POST", { plan: false })),
  /** A run that writes the plan and stops there. */
  tryPlan: (id: string) => request<{ run: Pick<StartResult, "run_id"> }>(at(id, "/test"), send("POST", { plan: true })),
  history: (id: string) => request<{ history: AutoEntry[] }>(at(id, "/history")),
};

export function draftOfTask(t: AutoTask): AutoTaskDraft {
  return { name: t.name, text: t.text, repo: t.repo, plan_first: t.plan_first, cloud: t.cloud, trigger: t.trigger, per_day: t.per_day };
}

export function newTaskDraft(timezone: string): AutoTaskDraft {
  return { name: "", text: "", repo: "", plan_first: false, cloud: false, trigger: { kind: "schedule", cron: "0 9 * * MON-FRI", timezone }, per_day: 3 };
}
