import type { StatusLook, Tone } from "@/components/list/status";
import { tokenCount } from "@/lib/token-count";
import type { OverviewFile, ReviewOverview } from "@/lib/api";

// Plain words for a review session (`/api/reviewer/session`): its status, what
// asked for it, and how long it took. Pure, so the e2e suite checks them
// directly.

/** How often an open session page refreshes while the review runs. */
export const SESSION_POLL_MS = 4_000;

/** A job id the worker makes (a UUID). Anything else never reaches the API. */
export function isSessionId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

const LOOKS: Record<string, StatusLook> = {
  reviewing: { label: "Reviewing", tone: "live", live: true },
  done: { label: "Done", tone: "success" },
  skipped: { label: "Skipped", tone: "muted" },
  retrying: { label: "Sent again", tone: "waiting" },
  failed: { label: "Failed", tone: "danger" },
  stalled: { label: "Stalled", tone: "danger" },
};

/** The session's status as a dot and a word. Unknown codes still read as words. */
export function sessionLook(status: string, kind = "review"): StatusLook {
  if (status === "reviewing" && kind === "question") return { label: "Answering", tone: "live", live: true };
  const look = LOOKS[status];
  if (look) return look;
  const words = (status || "unknown").replace(/_/g, " ").toLowerCase();
  return { label: words.charAt(0).toUpperCase() + words.slice(1), tone: "muted" };
}

/** What a status means, in one sentence, when the status word alone doesn't say. */
export function statusNote(status: string): string | null {
  switch (status) {
    case "retrying":
      return "This try didn't finish, so CoderHelm sent the review again. The new try has its own session.";
    case "stalled":
      return "The review stopped without saying how it ended. Ask for a review again on the pull request to start a new one.";
    case "failed":
      return "The review didn't finish. Nothing new was posted on the pull request.";
    default:
      return null;
  }
}

const TRIGGERS: Record<string, string> = {
  label: "The review label",
  labeled: "The review label",
  push: "New commits",
  synchronize: "New commits",
  opened: "The pull request was opened",
  reopened: "The pull request was reopened",
  ready_for_review: "The pull request was marked ready",
  rerequest: "Asked for again",
  reply: "A reply to the reviewer",
  sweep: "The reviewer's catch-up check",
  reconcile: "The reviewer's catch-up check",
};

/** What asked for the review, in words. */
export function triggerLabel(trigger: string): string {
  if (!trigger) return "Unknown";
  const known = TRIGGERS[trigger];
  if (known) return known;
  const words = trigger.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "Review" or "Answer to a comment". */
export function kindLabel(kind: string): string {
  return kind === "question" ? "Answer to a comment" : "Review";
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * Seconds from start to finish, or to `now` while it still runs. `null` when
 * there is no start, or no finish for a session that is over.
 */
export function sessionSeconds(
  s: { started_at: string; finished_at: string; in_flight: boolean },
  now = Date.now(),
): number | null {
  const start = ms(s.started_at);
  if (start === null) return null;
  const end = ms(s.finished_at) ?? (s.in_flight ? now : null);
  if (end === null) return null;
  return Math.max(0, Math.round((end - start) / 1000));
}

/** Seconds from the session's start to one step: "+12s" on the timeline. */
export function stepOffset(startedAt: string, at: string): number | null {
  const start = ms(startedAt);
  const t = ms(at);
  if (start === null || t === null) return null;
  return Math.max(0, Math.round((t - start) / 1000));
}

/** "No findings", "1 finding", "3 findings"; `null` before there is a count. */
export function findingsLabel(n: number | null | undefined): string | null {
  if (n === null || n === undefined) return null;
  if (n === 0) return "No findings";
  return `${n} finding${n === 1 ? "" : "s"}`;
}

/** The session page's address for a job id. */
export function sessionHref(id: string): string {
  return `/reviewer/session?${new URLSearchParams({ id })}`;
}

/** One row of the activity timeline: a session step, or a group of what the reviewer did. */
export type TimelineEntry<S, G> = { kind: "step"; at: string; step: S } | { kind: "group"; at: string; group: G };

/**
 * The session's steps (setup, posting) and the reviewer's activity groups in
 * one list, oldest first. A step and a group at the same moment keep the
 * step first; entries without a readable time keep their place after the
 * ones before them.
 */
export function timeline<S extends { at: string }, G extends { started_at: string }>(
  steps: S[],
  groups: G[],
): TimelineEntry<S, G>[] {
  const keyed: { entry: TimelineEntry<S, G>; order: number; t: number }[] = [];
  let last = -Infinity;
  steps.forEach((step, i) => {
    const t = ms(step.at) ?? last;
    last = t;
    keyed.push({ entry: { kind: "step", at: step.at, step }, order: i, t });
  });
  last = -Infinity;
  groups.forEach((group, i) => {
    const t = ms(group.started_at) ?? last;
    last = t;
    keyed.push({ entry: { kind: "group", at: group.started_at, group }, order: i, t });
  });
  keyed.sort(
    (a, b) =>
      a.t - b.t || (a.entry.kind === b.entry.kind ? a.order - b.order : a.entry.kind === "step" ? -1 : 1),
  );
  return keyed.map((k) => k.entry);
}

/** The activity card's heading, by how the review stands. */
export function activityHeading(status: string, kind = "review"): string {
  const answering = kind === "question";
  if (status === "reviewing") return answering ? "Reading the comment" : "Reviewing pull request";
  if (status === "done") return answering ? "Read the comment" : "Reviewed pull request";
  if (status === "skipped") return "Looked at the pull request";
  // Over without a result: past tense, never "Reviewing" under a red status.
  if (status === "failed" || status === "stalled" || status === "retrying") return answering ? "Stopped reading the comment" : "Review stopped";
  return answering ? "Reading the comment" : "Reviewing pull request";
}

/** The review page's address for a review's key. */
export function reviewHref(sk: string): string {
  return `/reviewer/detail?${new URLSearchParams({ sk })}`;
}

/**
 * The session that produced a review: its own `session_id` when the backend
 * keeps one; otherwise the PR's latest session, only when that session is
 * this review (same commit, finished within minutes of the review being
 * kept). Anything else would show an older review someone else's session.
 */
export function sessionForReview(
  review: { session_id?: string | null; head_sha: string; created_at: string },
  latest: { id: string; head_sha: string; finished_at: string; in_flight: boolean } | null,
): "own" | "latest" | null {
  if (review.session_id) return "own";
  if (!latest || latest.in_flight || !latest.head_sha || latest.head_sha !== review.head_sha) return null;
  const made = ms(review.created_at);
  const done = ms(latest.finished_at);
  if (made === null || done === null) return null;
  return Math.abs(made - done) <= 15 * 60_000 ? "latest" : null;
}

/** "+1m 4s" from the session's start; empty without a time. */
export function offsetLabel(startedAt: string, at: string, format: (s: number) => string): string {
  const s = stepOffset(startedAt, at);
  return s === null ? "" : `+${format(s)}`;
}

/** "3 more steps weren't recorded" past the review's cap; null when none were left out. */
export function droppedNote(n: number | null | undefined): string | null {
  if (!n || n <= 0) return null;
  return n === 1 ? "1 more step wasn't recorded." : `${n} more steps weren't recorded.`;
}

/** Above this many files the overview's table starts folded, as on GitHub. */
export const OVERVIEW_FOLD_AFTER = 15;

/** One group of the reading order, with each file's line from the overview. */
export interface ReadingGroup {
  title: string;
  why: string;
  files: OverviewFile[];
}

/**
 * The overview's groups with their file rows, in reading order. A path the
 * file rows don't have is dropped, a file already shown in an earlier
 * group isn't shown again, and files no group names go last under "Other
 * changes". Empty when the review has no groups.
 */
export function readingOrder(o: Pick<ReviewOverview, "files" | "groups">): ReadingGroup[] {
  const rows = new Map((o.files ?? []).map((f) => [f.path, f] as const));
  const shown = new Set<string>();
  const out: ReadingGroup[] = [];
  for (const g of o.groups ?? []) {
    const files: OverviewFile[] = [];
    for (const path of g.files ?? []) {
      const row = rows.get(path);
      if (!row || shown.has(path)) continue;
      shown.add(path);
      files.push(row);
    }
    if (files.length > 0) out.push({ title: g.title || `Part ${out.length + 1}`, why: g.why ?? "", files });
  }
  if (out.length === 0) return out;
  const rest = (o.files ?? []).filter((f) => !shown.has(f.path));
  if (rest.length > 0) {
    const other = out.find((g) => g.title === "Other changes");
    if (other) other.files.push(...rest);
    else out.push({ title: "Other changes", why: "", files: rest });
  }
  return out;
}

// ---- What the page leads with ------------------------------------------------

/** Which part of a review read in parts this session read: "Reviewing 4e1a2b0 in 3 parts: 1 done, …". */
export function partOf(reason: string): { done: number; total: number } | null {
  const m = /in (\d+) parts: (\d+) done/.exec(reason || "");
  if (!m) return null;
  const total = Number(m[1]);
  const done = Number(m[2]);
  return total > 0 && done >= 0 && done <= total ? { done, total } : null;
}

/** This session read one part of a large PR, and the review goes on in a new one. */
export function isPart(s: { goes_on?: boolean; status: string; verdict: string; reason: string }): boolean {
  if (s.goes_on) return true;
  // Sessions from before `goes_on` was kept say it only in their reason.
  return s.status === "done" && !s.verdict && partOf(s.reason) !== null;
}

/** How many findings hold the merge and how many don't. */
export interface FindingCounts {
  blocking: number;
  notes: number;
  /** Findings whose effect on the merge the record doesn't say (older reviews). */
  unknown: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "1 blocks the merge · 2 notes"; "No findings" for none. */
export function countsLabel(c: FindingCounts): string {
  const parts: string[] = [];
  if (c.blocking > 0) parts.push(`${c.blocking} ${c.blocking === 1 ? "blocks" : "block"} the merge`);
  if (c.notes > 0) parts.push(plural(c.notes, "note", "notes"));
  if (c.unknown > 0) parts.push(plural(c.unknown, "finding", "findings"));
  return parts.length ? parts.join(" · ") : "No findings";
}

/**
 * The review's own reason without the verdict it starts with, which the
 * headline already says: "Changes requested for 1 blocking finding: two
 * orders can spend the same balance." reads "Two orders can spend the same
 * balance." A reason that doesn't start that way stays as it is.
 */
export function ownReason(reason: string | undefined): string {
  const r = (reason || "").trim();
  const m = /^(?:changes requested|approved)\b[^:]{0,80}:\s*(.+)$/i.exec(r);
  if (!m) return r;
  const rest = m[1].trim();
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** The session's status for the page: a part of a review read in parts still goes on. */
export function pageLook(s: { status: string; kind: string; goes_on?: boolean; verdict: string; reason: string }): StatusLook {
  if (isPart(s)) return { label: "Goes on", tone: "live", live: true };
  return sessionLook(s.status, s.kind);
}

/** The timeline's heading for a part: "Read part 1 of 3". */
export function partHeading(reason: string): string {
  const p = partOf(reason);
  return p ? `Read part ${p.done} of ${p.total}` : "Read one part";
}

/** The page's opening: a tone, a headline in a few words, and one sentence on why. */
export interface Decision {
  tone: Tone;
  headline: string;
  why: string;
}

/**
 * What CoderHelm decided and why, in plain words, for every state a session
 * can be in. `verdictReason` is the review's own line when the review was
 * read; `counts` its findings; `now` what the reviewer is doing while it runs.
 */
export function decision(
  s: { status: string; kind: string; verdict: string; reason: string; goes_on?: boolean },
  opts: { verdictReason?: string; counts?: FindingCounts | null; now?: string } = {},
): Decision {
  const answering = s.kind === "question";
  const reason = (s.reason || "").trim().replace(/\.$/, "");
  const counts = opts.counts ?? null;
  switch (s.status) {
    case "reviewing":
      return {
        tone: "live",
        headline: answering ? "Answering a comment" : "Reviewing now",
        why: opts.now ? `Now: ${opts.now}` : "The verdict shows here when the review is done.",
      };
    case "failed":
      return {
        tone: "danger",
        headline: "The review didn't finish",
        why: `${reason ? `${reason}. ` : ""}Nothing new was posted on the pull request.`,
      };
    case "stalled":
      return {
        tone: "danger",
        headline: "The review stopped",
        why: "It stopped without saying how it ended. Nothing new was posted on the pull request.",
      };
    case "retrying":
      return {
        tone: "waiting",
        headline: "Trying again",
        why: `${reason ? `This try didn't finish: ${reason}. ` : "This try didn't finish. "}CoderHelm sent the review again; the new try has its own page.`,
      };
    case "skipped":
      return { tone: "muted", headline: "No review needed", why: reason ? `${reason}.` : "Nothing in this change needed a review." };
  }
  if (isPart(s)) {
    const p = partOf(s.reason);
    return {
      tone: "live",
      headline: p ? `Part ${p.done} of ${p.total} read` : "One part read",
      why: "This pull request is large, so it is reviewed in parts. The next part runs now, and the verdict comes with the last one.",
    };
  }
  if (answering) return { tone: "info", headline: "Answered a comment", why: "CoderHelm answered on the pull request." };
  if (s.verdict === "REQUEST_CHANGES") {
    const n = counts?.blocking ?? 0;
    return {
      tone: "danger",
      headline: "Changes requested",
      why: ownReason(opts.verdictReason) || (n > 0 ? `${plural(n, "finding holds", "findings hold")} the merge.` : "Something in this change holds the merge."),
    };
  }
  if (s.verdict === "APPROVE") {
    const notes = (counts?.notes ?? 0) + (counts?.unknown ?? 0);
    return {
      tone: "success",
      headline: "Approved",
      why: ownReason(opts.verdictReason) || (notes > 0 ? `Nothing holds the merge. ${plural(notes, "note is", "notes are")} worth a look.` : "Nothing holds the merge."),
    };
  }
  return { tone: "neutral", headline: "Finished", why: reason ? `${reason}.` : "Finished without a new verdict for this commit." };
}

// ---- The checks it ran ---------------------------------------------------------

/** A check's result as a word and a tone. "Couldn't run" is CoderHelm's problem, never the change's. */
export function checkLook(result: string): StatusLook {
  switch (result) {
    case "passed":
      return { label: "Passed", tone: "success" };
    case "failed":
      return { label: "Failed", tone: "danger" };
    case "couldnt_run":
      return { label: "Couldn't run", tone: "waiting" };
    case "skipped":
      return { label: "Didn't run", tone: "muted" };
    default:
      return { label: result ? result.charAt(0).toUpperCase() + result.slice(1).replace(/_/g, " ") : "Unknown", tone: "muted" };
  }
}

/** "3 of 4 passed · 1 couldn't run", from the checks. */
export function checksLabel(checks: { result: string }[]): string {
  if (checks.length === 0) return "";
  const count = (r: string) => checks.filter((c) => c.result === r).length;
  const parts = [`${count("passed")} of ${checks.length} passed`];
  if (count("failed")) parts.push(`${count("failed")} failed`);
  if (count("couldnt_run")) parts.push(`${count("couldnt_run")} couldn't run`);
  if (count("skipped")) parts.push(`${count("skipped")} didn't run`);
  return parts.join(" · ");
}

/** What the run as a whole means for the merge, in one sentence. */
export function verificationLine(outcome: string): { tone: Tone; text: string } {
  switch (outcome) {
    case "passed":
      return { tone: "success", text: "Every check passed." };
    case "failed":
      return { tone: "danger", text: "A check failed because of this change, so it holds the merge." };
    case "incomplete":
      return {
        tone: "waiting",
        text: "Part of it couldn't run. That is CoderHelm's problem, not the change's: it doesn't hold the merge, and the pull request's CI stands for that part.",
      };
    case "off":
      return { tone: "muted", text: "Reviews of this repository don't run its checks. It can be turned on in the Reviewer's settings." };
    default:
      return { tone: "muted", text: "" };
  }
}

/** The review's "Verification" section, from reviews written before the checks were kept as data. */
export function verificationFromBody(body: string): string {
  const lines = (body || "").split("\n");
  const start = lines.findIndex((l) => /^#{2,4}\s.*verification\s*$/i.test(l.trim()));
  if (start < 0) return "";
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,4}\s/.test(l.trim())) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

/** "84K tokens"; null when unknown (sessions from before tokens were kept). Dollars are on Settings, Budget. */
export function useLabel(tokens: number | null | undefined): string | null {
  if (tokens === null || tokens === undefined || !Number.isFinite(tokens) || tokens < 0) return null;
  return tokenCount(tokens);
}
