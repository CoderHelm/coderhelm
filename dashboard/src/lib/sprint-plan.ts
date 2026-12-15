// Sprint plans saved from Claude (or any MCP client) through CoderHelm's
// planning tools, as Navigator shows them: the newest change set, sending its
// planned sprint moves to Jira, and undoing it.
//
// GET  /api/navigator/change-sets/latest       { change_set: ChangeSet | null }
// POST /api/navigator/change-sets/:id/send     ChangeSet (sprint moves sent to Jira)
// POST /api/navigator/change-sets/:id/undo     ChangeSet (what could be put back)
// POST /api/navigator/change-sets/:id/dismiss  { dismissed }
//
// An older server answers 404 to the first: the page shows no banner.

import { ApiError, request } from "@/lib/api";

export type ChangeKind = "assign" | "estimate" | "priority" | "sprint" | "give" | "order";

/**
 * previewed, done, planned (a sprint move waiting for a person), sent,
 * send_failed, failed, not_applied, reverted, undone, kept (couldn't be undone).
 */
export type ChangeState = string;

export interface PlannedChange {
  kind: ChangeKind;
  key: string;
  /** "Assign ACME-420 to Priya Nair". */
  words: string;
  /** "Jira", "CoderHelm" or "Planned: a person sends it to Jira from Navigator". */
  saves_in: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  state: ChangeState;
  note: string;
}

export interface ChangeSet {
  change_set_id: string;
  /** applied, failed or undone. */
  state: string;
  by: string;
  /** claude (an MCP client) or navigator. */
  source: string;
  /** "Claude", another app's name, or "Navigator". */
  planned_in: string;
  at: string;
  count: number;
  summary: string;
  /** The sprint moves still waiting for a person, in one sentence. */
  pending: string;
  sprint_moves_waiting: boolean;
  changes: PlannedChange[];
  not_undone: { key: string; words: string; why: string }[];
  send_failed: { key: string; words: string; why: string }[];
  undone_at: string | null;
  undone_by: string;
  sent_at: string | null;
  sent_by: string;
  message: string;
}

export const sprintPlanApi = {
  latest: async (): Promise<ChangeSet | null> => {
    try {
      const r = await request<{ change_set: ChangeSet | null }>("/api/navigator/change-sets/latest");
      return r?.change_set ?? null;
    } catch (e) {
      // A server from before sprint planning: no banner, nothing to say.
      if (e instanceof ApiError && [404, 405, 501].includes(e.status)) return null;
      throw e;
    }
  },
  send: (id: string) => request<ChangeSet>(`/api/navigator/change-sets/${encodeURIComponent(id)}/send`, { method: "POST", body: "{}" }),
  undo: (id: string) => request<ChangeSet>(`/api/navigator/change-sets/${encodeURIComponent(id)}/undo`, { method: "POST", body: "{}" }),
  dismiss: (id: string) => request<{ dismissed: string }>(`/api/navigator/change-sets/${encodeURIComponent(id)}/dismiss`, { method: "POST", body: "{}" }),
};

/** "10:42" today, "Dec 14, 10:42" another day, in the viewer's own time. */
export function whenWords(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  const time = t.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  const today = new Date(now).toDateString() === t.toDateString();
  return today ? time : `${t.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

/** What each ticket of the set shows on its card: "Joins Sprint 24 when sent to Jira", "Changed in Claude". */
export function cardNotes(set: ChangeSet | null): Map<string, { joins: string; changed: string }> {
  const out = new Map<string, { joins: string; changed: string }>();
  if (!set || set.state !== "applied") return out;
  const changed = `Changed in ${set.planned_in} by ${set.by}`;
  for (const c of set.changes) {
    const note = out.get(c.key) ?? { joins: "", changed: "" };
    if (["done", "planned", "sent", "send_failed"].includes(c.state)) note.changed = changed;
    if (c.kind === "sprint" && (c.state === "planned" || c.state === "send_failed")) {
      const into = /^Move \S+ into (.+)$/.exec(c.words)?.[1];
      note.joins = into ? `Joins ${into} when sent to Jira` : "Leaves the sprint when sent to Jira";
    }
    out.set(c.key, note);
  }
  return out;
}

/** A change's state for people. */
export function stateWords(c: PlannedChange): string {
  switch (c.state) {
    case "done":
      return c.saves_in === "Jira" ? "Saved in Jira" : "Saved in CoderHelm";
    case "planned": {
      const into = c.kind === "sprint" ? /^Move \S+ into (.+)$/.exec(c.words)?.[1] : undefined;
      return into ? `Joins ${into} when sent to Jira` : "Waits for someone to send it to Jira";
    }
    case "sent":
      return "Sent to Jira";
    case "send_failed":
      return "Not sent";
    case "undone":
    case "reverted":
      return "Undone";
    case "kept":
      return "Not undone";
    case "failed":
      return "Failed";
    case "not_applied":
      return "Not saved";
    default:
      return c.state;
  }
}
