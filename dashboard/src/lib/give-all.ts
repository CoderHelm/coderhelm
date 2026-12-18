// Give the sprint to CoderHelm, from Navigator: one queue per sprint that gives
// the person's tickets to CoderHelm to run one after the other, in
// Navigator's order (each starts when the one before it merges). The server
// says what is recommended and why (read from the plan, the app map and past
// runs; no model is asked), what is skipped and why, and where each runs.
// Nothing is given until the person confirms.

import { request } from "@/lib/api";

export interface GiveAllRow {
  key: string;
  title: string;
  /** Its place among the tickets that can be given (1-based); 0 when skipped. */
  place: number;
  priority: string;
  /** Why it can't be given, when it can't. */
  skip?: string | null;
  recommended: boolean;
  /** One line: why it is, or isn't, recommended. */
  reason: string;
  /** Ticked when the panel opens: what is recommended. */
  ticked: boolean;
  /** "Your laptop" or "CoderHelm cloud". */
  where: string;
}

export interface GiveAllPreview {
  sprint: { id: string; name: string };
  rows: GiveAllRow[];
  /** The viewer's Jira account is linked: only a ticket's assignee can give it. */
  linked: boolean;
  /** When not linked: what the panel shows to confirm the person in place (`components/jira-proof`). */
  proof?: unknown;
  can_give: boolean;
  parallel: number;
  max_parallel: number;
  /** Tokens the recommendation used: 0, it is read from what CoderHelm knows. */
  tokens_used: number;
}

export type EntryState = "done" | "running" | "waiting" | "failed" | "skipped" | "not_given";

export interface QueueEntry {
  key: string;
  title: string;
  place: number;
  state: EntryState;
  why: string;
}

export interface GiveQueue {
  sprint: string;
  sprint_name: string;
  state: "running" | "paused" | "stopped" | "finished";
  pause?: { by: "person" | "limit" | "role"; why: string; at: number } | null;
  parallel: number;
  started_by: string;
  started_at: number;
  /** "4 of 9 done, running ACME-412, next ACME-415". */
  words: string;
  done: number;
  total: number;
  failed: number;
  running: string[];
  next?: string | null;
  finished: boolean;
  entries: QueueEntry[];
}

export interface GiveAllStatus {
  sprint: { id: string; name: string };
  queue: GiveQueue | null;
  can_give: boolean;
  /** Navigator's suggestion: recommended tickets nobody holds, once the order is set. */
  offer?: { recommended: number; keys: string[] } | null;
}

const qs = (board?: string, sprint?: string) => {
  const p = new URLSearchParams();
  if (board) p.set("board", board);
  if (sprint) p.set("sprint", sprint);
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const giveAllApi = {
  status: (board?: string, sprint?: string) => request<GiveAllStatus>(`/api/navigator/give-all${qs(board, sprint)}`),
  preview: (board?: string, sprint?: string) => request<GiveAllPreview>(`/api/navigator/give-all/preview${qs(board, sprint)}`),
  start: (body: { board?: string; sprint?: string; keys: string[]; parallel: number; plan_on?: "mac" | "cloud" }) =>
    request<{ queue: GiveQueue; message: string }>("/api/navigator/give-all", { method: "POST", body: JSON.stringify(body) }),
  act: (what: "pause" | "resume" | "stop", body: { sprint: string; board?: string }) =>
    request<{ queue: GiveQueue; message: string }>(`/api/navigator/give-all/${what}`, { method: "POST", body: JSON.stringify(body) }),
};

/** The queue is still giving or holding tickets. */
export const queueOpen = (q: GiveQueue | null | undefined): q is GiveQueue => !!q && (q.state === "running" || q.state === "paused");

/** Each ticket's place in the open queue, for its card. */
export function placesOf(q: GiveQueue | null | undefined): Map<string, QueueEntry> {
  return new Map(queueOpen(q) ? q.entries.map((e) => [e.key, e]) : []);
}

/** The words on a ticket's card: "3rd in the queue", "Next in the queue", "Flagged: its run failed". */
export function placeWords(e: QueueEntry, q: GiveQueue): string {
  if (e.state === "failed") return `Flagged in the queue: ${lower(e.why)}`;
  if (e.state === "running") return "Running from the queue";
  if (e.state === "done") return "Done from the queue";
  if (e.state === "waiting") return q.next === e.key ? "Next in the queue" : `${ordinal(e.place)} in the queue`;
  return "";
}

/** "Give 5 tickets", "Give 1 ticket". */
export const giveLabel = (n: number) => (n === 0 ? "Tick a ticket to give" : `Give ${n} ${n === 1 ? "ticket" : "tickets"}`);

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

const lower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** What the paused queue says, in one line. */
export function pausedWords(q: GiveQueue): string {
  if (!q.pause) return "Paused";
  if (q.pause.by === "limit") return `Paused: ${q.pause.why.replace(/\.$/, "")}. It goes on by itself once the limit allows.`;
  if (q.pause.by === "role") return `Paused: ${q.pause.why.replace(/\.$/, "")}.`;
  return `${q.pause.why.replace(/\.$/, "")}. What is running keeps going.`;
}
