// The Pull requests page's words and pure helpers: one look per state (a
// label, a tone and a shape, never colour alone), the turn groups in their
// order, the saved views, the sentence each row is named by, the wait
// ledger's totals and the timeline folded into CoderHelm's runs. The server
// decides each pull request's one state and what it needs next; nothing here
// second-guesses it, it only says it.

import type { PrDetail, PrRow, PrState, PrTimelineEvent, PrTurn, PrView } from "@/lib/api";
import type { Shape, StatusLook, Tone } from "@/components/list/status";
import { statusWords } from "@/components/list/status";

export interface StateLook extends StatusLook {
  shape: Shape;
}

/** Every state the server sends, with its words, tone and shape. */
export const STATE_LOOK: Record<PrState, StateLook> = {
  merged: { label: "Merged", tone: "merged", shape: "check" },
  closed: { label: "Closed", tone: "muted", shape: "cross" },
  in_queue: { label: "In merge queue", tone: "neutral", shape: "bars" },
  left_queue: { label: "Left the queue", tone: "danger", shape: "triangle" },
  coderhelm_working: { label: "CoderHelm working", tone: "live", shape: "hexagon", live: true },
  needs_decision: { label: "Needs a decision", tone: "attention", shape: "flag" },
  draft: { label: "Draft", tone: "muted", shape: "ring" },
  waiting_on_pr: { label: "Waiting on another PR", tone: "waiting", shape: "link" },
  conflicts: { label: "Conflicts", tone: "danger", shape: "triangle" },
  checks_failing: { label: "Checks failing", tone: "danger", shape: "cross" },
  changes_requested: { label: "Changes requested", tone: "attention", shape: "return" },
  re_review: { label: "Re-review needed", tone: "waiting", shape: "diamond" },
  needs_reviewer: { label: "Needs a reviewer", tone: "waiting", shape: "diamond" },
  needs_review: { label: "Needs review", tone: "waiting", shape: "diamond" },
  needs_code_owner: { label: "Needs a code owner", tone: "waiting", shape: "diamond" },
  open_threads: { label: "Open threads", tone: "waiting", shape: "square" },
  checks_running: { label: "Checks running", tone: "queued", shape: "ring", live: true },
  ready_auto_merge: { label: "Ready, auto-merge on", tone: "success", shape: "check" },
  ready_to_merge: { label: "Ready to merge", tone: "success", shape: "check" },
  unknown: { label: "Unknown: not synced", tone: "neutral", shape: "square" },
};

/** A state's look; a code this page doesn't know yet still reads as words. */
export function stateLook(state: string | null | undefined, label?: string, status?: string | null): StateLook {
  // The plain status decides the look, so a group reads the same here as
  // on the overview; the server's label is the words.
  const plain = status ? STATUS_LOOK[status] : undefined;
  if (plain) return { ...plain, label: label || plain.label };
  const known = STATE_LOOK[(state ?? "unknown") as PrState];
  if (known) return label ? { ...known, label } : known;
  return { label: label || statusWords(state), tone: "neutral", shape: "square" };
}

/** The plain statuses' looks: the same tone and shape as the overview's groups. */
export const STATUS_LOOK: Record<string, StateLook> = {
  ready: { label: "Ready to merge", tone: "success", shape: "check" },
  needs_answer: { label: "CoderHelm needs an answer", tone: "attention", shape: "flag" },
  review: { label: "Waiting for a review", tone: "waiting", shape: "diamond" },
  changes: { label: "Changes asked for", tone: "attention", shape: "return" },
  checks_failing: { label: "Checks failing", tone: "danger", shape: "cross" },
  conflicts: { label: "Has conflicts", tone: "danger", shape: "triangle" },
  waiting_on_pr: { label: "Waiting on another pull request", tone: "waiting", shape: "link" },
  checks_running: { label: "Checks running", tone: "queued", shape: "ring", live: true },
  coderhelm: { label: "CoderHelm is working on it", tone: "live", shape: "hexagon", live: true },
  merging: { label: "Merging on its own", tone: "merged", shape: "bars" },
  draft: { label: "Draft", tone: "muted", shape: "ring" },
  forgotten: { label: "Forgotten", tone: "muted", shape: "square" },
  unknown: { label: "Not read yet", tone: "neutral", shape: "square" },
};

export const TURNS: { turn: PrTurn; label: string; tone: Tone; empty: string }[] = [
  { turn: "you", label: "Your turn", tone: "attention", empty: "Nothing needs you right now." },
  { turn: "coderhelm", label: "CoderHelm working", tone: "live", empty: "CoderHelm isn't working on any of these." },
  { turn: "person", label: "A person", tone: "waiting", empty: "Nobody else is holding one." },
  { turn: "machines", label: "Machines", tone: "neutral", empty: "Nothing waits on CI or the queue." },
  { turn: "done", label: "Done", tone: "merged", empty: "Nothing merged or closed lately." },
];

export function turnOf(row: PrRow): PrTurn {
  const t = row.turn as PrTurn;
  return TURNS.some((x) => x.turn === t) ? t : "machines";
}

export const VIEWS: { view: PrView; label: string; key: string }[] = [
  { view: "my_turn", label: "My turn", key: "m" },
  { view: "coderhelm_working", label: "CoderHelm working", key: "c" },
  { view: "needs_decision", label: "Needs decision", key: "d" },
  { view: "ready", label: "Ready", key: "r" },
  { view: "stale", label: "Stale", key: "s" },
];

export function isView(v: string): v is PrView {
  return VIEWS.some((x) => x.view === v);
}

/** The rule behind a next step, in words: "repo rule", "CODEOWNERS", "required check". */
export const RULE_WORDS: Record<string, string> = {
  repo_rule: "repo rule",
  codeowners: "CODEOWNERS",
  required_check: "required check",
  team_rule: "team rule",
  branch_rule: "branch rule",
};

/** CoderHelm's GitHub login looks like this; the server also marks it. */
export function isCoderHelm(login: string | null | undefined, flag?: boolean): boolean {
  if (flag) return true;
  return !!login && /^coderhelm(\[bot\])?$/i.test(login);
}

/** "person:octocat" → "@octocat"; "coderhelm" → "CoderHelm"; "ci" → "CI". */
export function actorWords(who: string, viewer?: string | null): string {
  if (who === "coderhelm") return "CoderHelm";
  if (who === "ci") return "CI";
  if (who === "queue") return "the queue";
  if (who === "nobody") return "nobody";
  if (who === "author") return "the author";
  if (who.startsWith("person:")) {
    const login = who.slice(7);
    return viewer && login.toLowerCase() === viewer.toLowerCase() ? "You" : `@${login}`;
  }
  if (who.startsWith("team:")) return `@${who.slice(5)}`;
  return who;
}

/** The first actor in `next.from`, as the Next column says it. */
export function nextActor(row: PrRow, viewer?: string | null): string {
  const from = row.next?.from ?? [];
  if (from.length === 0) return turnOf(row) === "done" ? "Nobody" : "Unassigned";
  const first = actorWords(from[0], viewer);
  return from.length > 1 ? `${first} +${from.length - 1}` : first;
}

export function nextIsCoderHelm(row: PrRow): boolean {
  return (row.next?.from ?? [])[0] === "coderhelm";
}

/** "3 min", "2 h", "4 d": a compact wait for a column. */
export function shortWait(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  return shortSecs(Math.max(0, Math.floor((now - t) / 1000)));
}

export function shortSecs(secs: number): string {
  if (secs < 60) return "now";
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

/** "1 d 4 h", "47 min": a ledger total. */
export function longSecs(secs: number): string {
  if (secs < 60) return "under a minute";
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24) return rm ? `${h} h ${rm} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} d ${rh} h` : `${d} d`;
}

/** XS to XL from the lines changed. */
export function sizeBucket(size: PrRow["size"]): string {
  if (!size) return "";
  const n = (size.additions ?? 0) + (size.deletions ?? 0);
  if (n < 10) return "XS";
  if (n < 100) return "S";
  if (n < 500) return "M";
  if (n < 1000) return "L";
  return "XL";
}

/**
 * The sentence a row is named by for a screen reader: where, what, the
 * needs sentence, who has it and for how long, and who wrote it.
 */
export function rowSentence(row: PrRow, viewer?: string | null, now = Date.now()): string {
  const look = stateLook(row.state, row.state_label);
  const wait = shortWait(row.waiting_since ?? row.next?.since, now);
  const author = isCoderHelm(row.author?.login, row.author?.coderhelm)
    ? `Written by CoderHelm${row.for ? ` for @${row.for}` : ""}`
    : `Author @${row.author?.login ?? "unknown"}`;
  const parts = [
    `${row.repo} ${row.number}, ${row.title}`,
    look.label,
    row.next?.text,
    `Next: ${nextActor(row, viewer)}${wait ? `, waiting ${wait}` : ""}`,
    author,
  ];
  return parts.filter(Boolean).map((p) => String(p).replace(/[.\s]+$/, "")).join(". ") + ".";
}

/** Rows grouped by turn, in the page's order; empty turns are left out. */
export function groupByTurn(rows: PrRow[]): { turn: PrTurn; rows: PrRow[] }[] {
  const by = new Map<PrTurn, PrRow[]>();
  for (const r of rows) {
    const t = turnOf(r);
    if (!by.has(t)) by.set(t, []);
    by.get(t)!.push(r);
  }
  return TURNS.filter((t) => by.has(t.turn)).map((t) => ({ turn: t.turn, rows: by.get(t.turn)! }));
}

/** The oldest wait in a group, for its header ("oldest 2 d"). */
export function oldestWait(rows: PrRow[], now = Date.now()): string {
  let oldest = Infinity;
  for (const r of rows) {
    const t = new Date(r.waiting_since ?? r.next?.since ?? "").getTime();
    if (!Number.isNaN(t) && t < oldest) oldest = t;
  }
  return oldest === Infinity ? "" : shortWait(new Date(oldest).toISOString(), now);
}

/** A ledger actor's words and tone. */
export function ledgerLook(who: string): { label: string; tone: Tone } {
  if (who === "coderhelm") return { label: "CoderHelm", tone: "live" };
  if (who === "ci") return { label: "CI", tone: "neutral" };
  if (who === "queue") return { label: "Queue", tone: "info" };
  if (who === "nobody") return { label: "Idle", tone: "muted" };
  return { label: actorWords(who), tone: "waiting" };
}

/** The ledger's totals, largest first, with each one's share of the time open. */
export function ledgerShares(detail: Pick<PrDetail, "ledger">): { who: string; secs: number; pct: number }[] {
  const totals = detail.ledger?.totals?.length
    ? detail.ledger.totals
    : Object.entries(
        (detail.ledger?.spans ?? []).reduce<Record<string, number>>((acc, s) => {
          acc[s.who] = (acc[s.who] ?? 0) + (s.secs ?? 0);
          return acc;
        }, {}),
      ).map(([who, secs]) => ({ who, secs }));
  const sum = totals.reduce((a, t) => a + t.secs, 0) || 1;
  return [...totals]
    .filter((t) => t.secs > 0)
    .sort((a, b) => b.secs - a.secs)
    .map((t) => ({ ...t, pct: (t.secs / sum) * 100 }));
}

export type TimelineItem =
  | { kind: "event"; event: PrTimelineEvent }
  | { kind: "run"; runId: string; title: string; status: string; at: string; events: PrTimelineEvent[]; url?: string };

/**
 * The timeline, newest first, with every event of one CoderHelm run folded
 * into that run's block (placed at the run's newest event).
 */
export function foldTimeline(detail: Pick<PrDetail, "timeline" | "runs">): TimelineItem[] {
  const events = [...(detail.timeline ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  const runs = new Map((detail.runs ?? []).map((r) => [r.run_id, r]));
  const out: TimelineItem[] = [];
  const blocks = new Map<string, Extract<TimelineItem, { kind: "run" }>>();
  for (const e of events) {
    if (!e.run_id) {
      out.push({ kind: "event", event: e });
      continue;
    }
    let block = blocks.get(e.run_id);
    if (!block) {
      const run = runs.get(e.run_id);
      block = { kind: "run", runId: e.run_id, title: run?.title || "CoderHelm run", status: run?.status ?? "", at: e.at, events: [], url: run?.url };
      blocks.set(e.run_id, block);
      out.push(block);
    }
    block.events.push(e);
  }
  // A run with no events yet still shows as a block.
  for (const r of detail.runs ?? []) {
    if (blocks.has(r.run_id)) continue;
    out.push({ kind: "run", runId: r.run_id, title: r.title, status: r.status, at: r.started_at ?? "", events: [], url: r.url });
  }
  return out;
}

/** "acme/web#318" parsed; null when it isn't one. */
export function parseKey(key: string | null | undefined): { repo: string; number: number } | null {
  const m = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(key ?? "");
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}
