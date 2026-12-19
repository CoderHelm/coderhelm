// The voyage page's small decisions, kept pure so they are unit tested:
// what an item's pill says, how far the voyage is (done is done), which of Start, Pause,
// Resume and Start next the header offers, and lines built from the parts
// a voyage brought in from Jira may not have.

/** The status lines the server gave an item closed in Jira (older and newer words). */
export const DONE_IN_JIRA = "Closed in Jira";
const DONE_IN_JIRA_OLD = "Done in Jira: no pull request from CoderHelm";

type ItemLike = {
  state?: string;
  pr_number?: number;
  pr_url?: string;
  status_line?: string;
  tracker_in_progress?: string;
};

/** Closed in Jira with no pull request: done like any other done item; only its detail says how. */
export function doneInJira(i: ItemLike): boolean {
  return i.state === "merged" && !i.pr_number && !i.pr_url && (i.status_line === DONE_IN_JIRA || i.status_line === DONE_IN_JIRA_OLD);
}

/** An item's status line for people: the server's words, minus the ones that only repeat its state. */
export function statusLine(i: ItemLike): string {
  if (i.state === "merged") return "";
  return i.status_line ?? "";
}

/** The words an item's pill shows instead of its state's own, if any. Done is "Done", however it got done. */
export function itemPillLabel(i: ItemLike, waitsOn = 0): string | undefined {
  if ((i.state === "waiting" || i.state === "ready" || i.state === "not_started") && i.tracker_in_progress) return `${i.tracker_in_progress} in Jira`;
  if (i.state === "waiting" && waitsOn) return `Waits on ${waitsOn}`;
  return undefined;
}

export type Counts = { merged: number; running: number; stuck: number; needs_answer: number; waiting: number; not_started: number; dropped: number };

/**
 * How far the voyage is, from its items: done is done (merged by anyone or
 * closed in the tracker), one number, one bar. The page has every item, so
 * it never depends on how the server split its counters.
 */
export function progress(items: ItemLike[]): { done: number; total: number; counts: Counts; headline: string } {
  const counts: Counts = { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 };
  for (const i of items) {
    const s = i.state ?? "not_started";
    if (s === "merged") counts.merged++;
    else if (s === "running" || s === "in_review") counts.running++;
    else if (s === "stuck" || s === "failed" || s === "reverted") counts.stuck++;
    else if (s === "needs_answer" || s === "awaiting_approval") counts.needs_answer++;
    else if (s === "waiting") counts.waiting++;
    else if (s === "dropped") counts.dropped++;
    else counts.not_started++;
  }
  const total = items.length - counts.dropped;
  const done = counts.merged;
  return { done, total, counts, headline: total ? `${done} of ${total} done` : "No items yet" };
}

/** The header's run buttons for a voyage in `state`, for someone who can edit. */
export function runButtons(state: string, autoRun: boolean, epicClosed = false): { start: boolean; pause: boolean; resume: boolean; startNext: boolean } {
  return {
    // A voyage whose Jira epic is closed waits for it to reopen (or unlink).
    start: (state === "breakdown" || state === "creating") && !epicClosed,
    pause: state === "running" || state === "over_budget",
    resume: state === "paused",
    startNext: state === "running" && !autoRun,
  };
}

/** "fernway/checkout-web · Dana Ortiz": the parts that are there, joined. */
export function joinParts(parts: Array<string | undefined | null | false>, sep = " · "): string {
  return parts.filter((p): p is string => typeof p === "string" && p.trim() !== "").join(sep);
}

/** "Everyone on the voyage" for the digest: member ids (never display names,
 *  which Jira assignees are), the owner when there is one. */
export function everyoneOn(v: { owner?: string; items?: Array<{ assignee_id?: string; runner?: { user?: string } | null }> }): string[] {
  const ids = new Set<string>();
  if (v.owner) ids.add(v.owner);
  for (const i of v.items ?? []) {
    if (i.assignee_id) ids.add(i.assignee_id);
    if (i.runner?.user) ids.add(i.runner.user);
  }
  return [...ids];
}
