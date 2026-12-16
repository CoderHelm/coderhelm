// Whether each ticket is ready for work, and the plan attached to it.
//
// GET /api/navigator/readiness answers every not-started ticket of the
// sprint with a verdict (Ready, Needs a plan, Needs a decision, Too big) and
// its reasons; it never calls a model. GET /api/tickets/:key/readiness is one
// ticket, with its comments read. A plan attached to a ticket
// (POST /api/tickets/:key/plan) is versioned: the ticket's run starts from the
// newest version. An older server has none of these routes: the page then
// shows no chips and no Ready for work section.

import { ApiError, request } from "@/lib/api";
import type { ApproachView } from "@/lib/tickets";

export type Verdict = "ready" | "needs_plan" | "needs_decision" | "too_big";

export const VERDICTS: Verdict[] = ["ready", "needs_plan", "needs_decision", "too_big"];

export interface ReadyReason {
  code: string;
  verdict: Verdict;
  text: string;
  /** What clears it: plan, decide, split, repo, link_design, assign, estimate, replan. */
  fix: string;
}

export interface PlanFacts {
  kind: "attached" | "approach";
  version: number;
  stale: boolean;
  steps: number;
  files: number;
  questions: number;
  by: string;
  at: string;
  source: string;
}

export interface ReadyTicket {
  key: string;
  verdict: Verdict | null;
  label: string;
  reasons: ReadyReason[];
  fine: string[];
  waits_on: string[];
  plan: PlanFacts | null;
  comments_read: boolean;
}

export interface ReadyRules {
  require_criteria: boolean;
  require_estimate: boolean;
  require_owner: boolean;
  max_points: number;
  max_parts: number;
  jira_note: boolean;
  updated_by?: string;
  updated_at?: number;
}

export interface SprintReadiness {
  state: string;
  summary: string;
  counts: Record<Verdict, number>;
  tickets: ReadyTicket[];
  rules: ReadyRules;
  note: string;
}

export interface PlanVersion {
  n: number;
  source: string;
  source_words: string;
  format: string;
  title: string;
  by: string;
  at: string | null;
  bytes: number;
  files: string[];
  link: string;
  readable: boolean;
  steps: number;
  paths: number;
  questions: number;
}

export interface PlanHead {
  state: "none" | "attached" | "stale" | "detached";
  current: number;
  stale?: boolean;
  version?: PlanVersion | null;
  versions: PlanVersion[];
  kept_by?: string | null;
  /** On GET /plan: the shown version's text. */
  text?: string;
  shown?: number;
  note?: string;
  /** On attach: a run already planned. */
  running?: string;
  jira_note?: boolean;
}

export interface TicketReadiness extends ReadyTicket {
  plan_head: PlanHead;
  /** CoderHelm's own plan for it (the ticket approach): made, being made, or none. */
  approach?: ApproachView;
  rules: ReadyRules;
  can_attach: boolean;
  claude_command: string;
}

export type PlanSource = "coderhelm" | "upload" | "claude" | "link";

export interface AttachBody {
  source: PlanSource;
  text?: string;
  file_name?: string;
  file_base64?: string;
  files?: { name: string; text: string }[];
  link?: string;
  title?: string;
  base_version?: number;
  force?: boolean;
}

/** The server has no readiness routes (an older install). */
export function notServed(e: unknown): boolean {
  return e instanceof ApiError && [404, 405, 501].includes(e.status) && !/can't find|has no plan/i.test(e.message);
}

/** Someone attached a newer version while this person was writing. */
export function conflict(e: unknown): string | null {
  return e instanceof ApiError && e.status === 409 ? e.message : null;
}

const k = (key: string) => encodeURIComponent(key);

export const readinessApi = {
  sprint: (board?: string, sprint?: string) => {
    const q = new URLSearchParams();
    if (board) q.set("board", board);
    if (sprint) q.set("sprint", sprint);
    const s = q.toString();
    return request<SprintReadiness>(`/api/navigator/readiness${s ? `?${s}` : ""}`);
  },
  ticket: (key: string) => request<TicketReadiness>(`/api/tickets/${k(key)}/readiness`),
  plan: (key: string, version?: number) => request<PlanHead>(`/api/tickets/${k(key)}/plan${version ? `?version=${version}` : ""}`),
  attach: (key: string, body: AttachBody) => request<PlanHead>(`/api/tickets/${k(key)}/plan`, { method: "POST", body: JSON.stringify(body) }),
  detach: (key: string) => request<PlanHead>(`/api/tickets/${k(key)}/plan`, { method: "DELETE" }),
  keep: (key: string) => request<PlanHead>(`/api/tickets/${k(key)}/plan/keep`, { method: "POST", body: "{}" }),
  rules: () => request<{ rules: ReadyRules; can_edit: boolean }>("/api/navigator/ready-rules"),
  saveRules: (r: ReadyRules) => request<{ rules: ReadyRules; can_edit: boolean }>("/api/navigator/ready-rules", { method: "PUT", body: JSON.stringify(r) }),
};

/** The chip's words. */
export function verdictLabel(v: Verdict): string {
  return v === "ready" ? "Ready" : v === "needs_plan" ? "Needs a plan" : v === "needs_decision" ? "Needs a decision" : "Too big";
}

/** The filter's words, for a count. */
export function verdictCount(v: Verdict, n: number): string {
  if (v === "ready") return `${n} ready`;
  if (v === "too_big") return `${n} too big`;
  return `${n} ${n === 1 ? "needs" : "need"} a ${v === "needs_plan" ? "plan" : "decision"}`;
}

/** The chip's colours, from the status families. */
export function verdictTone(v: Verdict): string {
  switch (v) {
    case "ready":
      return "border-good-line bg-good-soft text-good-strong";
    case "needs_plan":
      return "border-warn-line bg-warn-soft text-warn-strong";
    case "needs_decision":
      return "border-severe-line bg-severe-soft text-severe-strong";
    default:
      return "border-done-line bg-done-soft text-done-strong";
  }
}

/** The tokens one plan made by CoderHelm is estimated to use. An estimate, said as one. */
export const PLAN_TOKENS_EACH = 12_000;

export function tokensWords(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k tokens` : `${n} tokens`;
}

/** Where a plan came from, in words. */
export function sourceWords(s: string): string {
  return s === "coderhelm" ? "CoderHelm's plan" : s === "claude" ? "Claude" : s === "link" ? "a link" : "an upload";
}

/** A file as base64, for a PDF or Word upload. */
export async function fileBase64(f: File): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer());
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < buf.length; i += step) bin += String.fromCharCode(...buf.subarray(i, i + step));
  return btoa(bin);
}

/** Largest plan file read (bytes): the server's limit too. */
export const MAX_UPLOAD = 5 * 1024 * 1024;

/** Text files are read here; PDF and Word go to the server as bytes. */
export function readsAsText(name: string): boolean {
  return /\.(md|markdown|txt|text)$/i.test(name);
}
