// One ticket in full, and how CoderHelm would do it.
//
// GET /api/tickets/:key reads the ticket (its description, acceptance
// criteria, newest comments, linked tickets, pull requests and runs) and
// never calls a model. How CoderHelm would do it is made only when a person
// presses the button: POST /api/tickets/:key/approach. It is saved, so the
// next look reads the saved one (GET) with when it was made and whether the
// ticket changed since; `refresh` makes it again.
//
// An older server has none of these routes: the drawer then shows neither
// section.

import type { RunPlace } from "./run-place";
import { ApiError, request } from "@/lib/api";

export interface TicketComment {
  author: string;
  created: string;
  text: string;
}

export interface LinkedTicket {
  key: string;
  /** From this ticket's side: "blocks", "is blocked by", "relates to". */
  relation: string;
  summary: string;
  status: string;
}

export interface TicketRun {
  run_id: string;
  status: string;
  repo: string;
  pull_request: string | null;
  created_at: string;
  place?: RunPlace | null;
}

export interface ApproachFile {
  repo: string;
  path: string;
  why: string;
}

export interface Approach {
  summary: string;
  steps: string[];
  files: ApproachFile[];
  tests: string[];
  risks: string[];
  questions: string[];
}

export type ApproachState = "none" | "making" | "ready" | "failed";

export interface ApproachView {
  state: ApproachState;
  approach?: Approach | null;
  made_at?: string | null;
  asked_at?: string | null;
  /** The ticket's words changed since it was made. */
  changed?: boolean;
  error?: string | null;
  /** A daily limit refused it. */
  limit?: boolean;
  message?: string;
  dropped_files?: number;
  grounded_on?: string[];
}

export interface TicketDetails {
  key: string;
  title: string;
  url: string | null;
  status: string;
  type: string;
  priority: string;
  labels: string[];
  points: number | null;
  assignee: string;
  description: string;
  acceptance: string[];
  comments: TicketComment[];
  linked: LinkedTicket[];
  pull_requests: { url: string; title: string; from: string }[];
  runs: TicketRun[];
  repos: string[];
  approach: ApproachView;
  unknowns: string[];
}

/** The server has no ticket routes (an older install). */
export function notServed(e: unknown): boolean {
  return e instanceof ApiError && [404, 405, 501].includes(e.status) && !/can't find/i.test(e.message);
}

/** A refusal by a daily limit: the server's 429 with code daily_limit. */
export function limitRefusal(e: unknown): string | null {
  return e instanceof ApiError && e.status === 429 ? e.message : null;
}

export const ticketsApi = {
  details: (key: string) => request<TicketDetails>(`/api/tickets/${encodeURIComponent(key)}`),
  approach: (key: string) => request<ApproachView>(`/api/tickets/${encodeURIComponent(key)}/approach`),
  makeApproach: (key: string, refresh = false) =>
    request<ApproachView>(`/api/tickets/${encodeURIComponent(key)}/approach`, { method: "POST", body: JSON.stringify({ refresh }) }),
};
