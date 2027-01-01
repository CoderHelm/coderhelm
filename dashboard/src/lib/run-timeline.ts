import type { RunCheck, RunChecks } from "./api";
import { tidyNotes, type TidyNote } from "./run-ending";
import { PASSES } from "./run-steps";

// The run page's timeline: each step the run went through, in plain words,
// with how long it took and the notes it wrote while on it, ending on where
// the run is now. Pure, so the e2e suite checks it directly.

export type StepState = "done" | "running" | "waiting" | "needs_you" | "failed" | "stopped";

export interface TimelineNote {
  message: string;
  timestamp: string;
}

export interface TimelineStep {
  key: string;
  /** The worker's step name, or `end` for where the run is now. */
  pass: string;
  title: string;
  state: StepState;
  started_at?: string;
  /** Empty while it runs. */
  ended_at?: string;
  /** What happened, for a person: the same note once, with how often and when last. */
  notes: TidyNote[];
  /** CoderHelm's own notes on this step (plan checks, time budgets), behind "Details". */
  details: TidyNote[];
}

export interface TimelineInput {
  status: string;
  current_pass?: string | null;
  pass_history?: { pass: string; started_at: string }[] | null;
  progress_notes?: TimelineNote[] | null;
  updated_at?: string | null;
  created_at?: string | null;
  pr_number?: number | null;
  /** The run has a pull request on GitHub. */
  hasPr: boolean;
  /** `draft_hold.kind`, when its pull request is still a draft. */
  hold?: string | null;
  questions?: number;
  waitingOn?: string | null;
  /** A person took it over and nobody is asked for anything (`questions_closed`). */
  takenOver?: boolean;
  /** The token limit holds the run (`waiting_on.pause`): it starts again by itself, so nobody is asked to act. */
  paused?: boolean;
  closedBy?: string | null;
  /** The run's error, which the top of the page says: its copies among the notes are details. */
  error?: string | null;
  /** What a run waiting for another change waits for ("SHOP-204"). */
  waitsFor?: string | null;
  /** The plan finished with a finding, though the run was cancelled right after. */
  finished?: boolean;
}

/** A note the worker writes for each tool call. */
export const TOOL_NOTE = /^Tool: /;

const OVER = ["completed", "success", "merged", "failed", "cancelled", "closed", "needs_outside_change", "covered_by_pr", "no_change", "retried", "archived"];

/** A step's title: done in the past tense, running in the present. */
const TITLES: Record<string, [string, string]> = {
  triage: ["Read the ticket", "Reading the ticket"],
  plan: ["Planned the change", "Planning the change"],
  implement: ["Built the change", "Building the change"],
  test: ["Ran the tests", "Running the tests"],
  security: ["Checked for security problems", "Checking for security problems"],
  review: ["Checked the pull request", "Checking the pull request"],
  ci_fix: ["Fixed a failing check", "Fixing a failing check"],
  feedback: ["Worked on review comments", "Working on review comments"],
};

/** The short name of a step still to come ("Still to come: tests, pull request"). */
const UPCOMING: Record<string, string> = {
  triage: "reading the ticket",
  plan: "the plan",
  implement: "the change",
  test: "tests",
  security: "a security check",
  pr: "the pull request",
  review: "its checks",
};

function words(pass: string): string {
  const w = pass.replace(/[:_]/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "A step";
}

function title(pass: string, running: boolean, prNumber: number | null | undefined, hasPr: boolean, afterPr: boolean): string {
  const base = pass.split(":")[0];
  if (base === "pr") {
    if (running) return "Opening the pull request";
    return hasPr ? (prNumber ? `Opened pull request #${prNumber}` : "Opened the pull request") : "Prepared the pull request";
  }
  // Building again after the pull request opened is a fix round on it.
  if (afterPr && (base === "implement" || base === "test")) return running ? "Fixing the pull request" : "Fixed the pull request";
  const t = TITLES[base];
  return t ? t[running ? 1 : 0] : words(pass);
}

const ms = (iso?: string | null) => {
  if (!iso) return NaN;
  return new Date(iso).getTime();
};

/** Where the run is now, as the timeline's last entry; null when its last step says it. */
function endStep(i: TimelineInput): Omit<TimelineStep, "key" | "notes" | "details"> | null {
  const pr = i.pr_number ? `pull request #${i.pr_number}` : "the pull request";
  const at = i.updated_at ?? undefined;
  if (i.hold) {
    const state: StepState = i.hold === "waiting" ? "waiting" : i.hold === "failed" ? "failed" : "needs_you";
    const t = i.hold === "waiting" ? `Holding ${pr} as a draft for now` : i.hold === "failed" ? `GitHub refused to mark ${pr} ready` : `Holding ${pr} as a draft`;
    return { pass: "end", title: t, state, started_at: at };
  }
  switch (i.status) {
    case "awaiting_ci":
      return { pass: "end", title: i.hasPr ? `Waiting for the checks on ${pr}` : "Waiting for the checks", state: "waiting", started_at: at };
    case "needs_input":
      // The full pause sentence is in the outcome box above; the step says only what holds it.
      if (i.takenOver) return { pass: "end", title: "Waiting until it's given back", state: "waiting", started_at: at };
      if (i.paused) return { pass: "end", title: "Paused by the token limit", state: "waiting", started_at: at };
      return {
        pass: "end",
        title: i.questions ? (i.questions === 1 ? "Waiting for your answer" : `Waiting for your answers to ${i.questions} questions`) : i.waitingOn || "Waiting for more detail",
        state: "needs_you",
        started_at: at,
      };
    case "completed":
    case "success":
      return { pass: "end", title: i.hasPr ? `Handed ${pr} over for review` : "Finished", state: "done", started_at: at };
    case "merged":
      return { pass: "end", title: i.pr_number ? `Pull request #${i.pr_number} merged` : "Pull request merged", state: "done", started_at: at };
    case "needs_outside_change":
      return { pass: "end", title: "Reported the change to make outside the code", state: "done", started_at: at };
    case "awaiting_setup":
      return { pass: "end", title: "Waiting for the AWS role to allow a read; starts again by itself", state: "waiting", started_at: at };
    case "awaiting_change":
      return { pass: "end", title: `Waiting for ${i.waitsFor || "another change"} to merge`, state: "waiting", started_at: at };
    case "no_change":
      return { pass: "end", title: "No change needed: the code already does it", state: "done", started_at: at };
    case "covered_by_pr":
      return { pass: "end", title: "Linked the open pull request that already does it", state: "done", started_at: at };
    case "cancelled":
      return { pass: "end", title: "Cancelled", state: "stopped", started_at: at };
    case "closed":
      return { pass: "end", title: i.closedBy ? `Closed by ${i.closedBy}` : "Closed", state: "stopped", started_at: at };
    case "retried":
      return { pass: "end", title: "Continued in a new run", state: "stopped", started_at: at };
    default:
      return null;
  }
}

/**
 * The run's steps in the order they ran, each with its notes and end time,
 * then where the run is now. A failed run's last step is the one that failed;
 * a running run's last step is the one running.
 */
export function runTimeline(i: TimelineInput): TimelineStep[] {
  const history = withFirstStep(i);
  // The first step said for a started run with no step recorded yet runs now.
  const running = i.status === "running" || (i.status === "pending" && !(i.pass_history ?? []).some((e) => e && e.pass));
  // Cancelled in the middle of a step: that step was never done.
  const cut = i.status === "cancelled" && !i.finished;
  const end = endStep(i);
  const prAt = history.findIndex((e) => e.pass === "pr");
  const found = new Map<string, TimelineNote[]>();
  const steps: TimelineStep[] = history.map((e, n) => {
    const last = n === history.length - 1;
    const next = history[n + 1]?.started_at;
    const state: StepState = last && running ? "running" : last && i.status === "failed" ? "failed" : last && cut && e.pass === i.current_pass ? "stopped" : "done";
    const ended = next ?? (last && OVER.includes(i.status) ? i.updated_at ?? undefined : undefined);
    return {
      key: `${e.pass}-${n}`,
      pass: e.pass,
      // A step that failed was never done: it reads as what it was doing.
      title: title(e.pass, state !== "done", i.pr_number, i.hasPr, prAt >= 0 && n > prAt),
      state,
      started_at: e.started_at,
      ended_at: state === "running" ? undefined : ended,
      notes: [],
      details: [],
    };
  });
  if (end) {
    // The run's last step ended when the run reached where it is now.
    const last = steps[steps.length - 1];
    if (last && !last.ended_at && last.state !== "running") last.ended_at = end.started_at;
    steps.push({ ...end, key: "end", notes: [], details: [] });
  } else if (steps.length === 0 && OVER.includes(i.status)) {
    steps.push({ key: "end", pass: "end", title: i.status === "failed" ? "Stopped before its first step" : "Over", state: i.status === "failed" ? "failed" : "stopped", notes: [], details: [] });
  }
  // Each note goes under the step that was running when it was written.
  // "Tool: read_file — …" notes repeat the agent log's steps one by one; the
  // build's digest (from the agent log) says what they add up to instead.
  const notes = [...(i.progress_notes ?? [])].filter((n) => n && n.message && !TOOL_NOTE.test(n.message)).sort((a, b) => (a.timestamp || "").localeCompare(b.timestamp || ""));
  for (const note of notes) {
    const t = ms(note.timestamp);
    let target = -1;
    for (let k = 0; k < steps.length; k++) {
      const s = ms(steps[k].started_at);
      if (!Number.isNaN(s) && !Number.isNaN(t) && s <= t) target = k;
    }
    if (target < 0) target = 0;
    const at = steps[target];
    if (at) found.set(at.key, [...(found.get(at.key) ?? []), note]);
  }
  for (const step of steps) Object.assign(step, tidyNotes(found.get(step.key) ?? [], i.error));
  return steps;
}

/** Statuses of a run that has started: its first step is reading the ticket, whatever the history says yet. */
const STARTED = ["running", "pending"];

/**
 * The steps the run went through. A run that has started but recorded no
 * step yet is reading its ticket (the first step, as the top of the page
 * says), never "starting".
 */
function withFirstStep(i: Pick<TimelineInput, "status" | "current_pass" | "pass_history" | "created_at">): { pass: string; started_at: string }[] {
  // Planning started again right after planning is one step to a person, from its first start.
  const history = (i.pass_history ?? []).filter((e) => e && e.pass).filter((e, n, all) => !(e.pass === "plan" && all[n - 1]?.pass === "plan"));
  if (history.length > 0 || !STARTED.includes(i.status)) return history;
  return [{ pass: i.current_pass || "triage", started_at: i.created_at ?? "" }];
}

/** What the run still has ahead while it works, in a few words; empty when nothing is. */
export function stillToCome(i: { status: string; current_pass?: string | null; pass_history?: { pass: string }[] | null; hasPr: boolean }): string[] {
  if (!["running", "pending", "queued"].includes(i.status)) return [];
  if (i.hasPr) return [];
  // A started run is on its first step at least: reading the ticket is never still to come.
  const first = STARTED.includes(i.status) ? 0 : -1;
  const reached = Math.max(first, PASSES.indexOf(i.current_pass ?? ""), ...(i.pass_history ?? []).map((e) => PASSES.indexOf(e.pass)));
  return PASSES.slice(reached + 1).map((p) => UPCOMING[p]).filter(Boolean);
}

/** Seconds between two times, or to `now` when the second is missing. */
export function spanSeconds(from?: string | null, to?: string | null, now = Date.now()): number | null {
  const a = ms(from);
  if (Number.isNaN(a)) return null;
  const b = to ? ms(to) : now;
  if (Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 1000));
}

// ---- Checks ---------------------------------------------------------------

export type CheckGroup = "failed" | "running" | "waiting" | "queued" | "passed" | "skipped";

/** Which group a check is in: the server's own word; anything new reads as still running. */
export function checkGroup(c: Pick<RunCheck, "state">): CheckGroup {
  return (["failed", "running", "waiting", "queued", "passed", "skipped"] as string[]).includes(c.state) ? (c.state as CheckGroup) : "running";
}

const GROUP_ORDER: CheckGroup[] = ["failed", "running", "waiting", "queued", "passed", "skipped"];

/** The checks, failures first, then running, queued, passed and skipped; required ones first in each group. */
export function sortedChecks(items: RunCheck[]): RunCheck[] {
  return [...items].sort(
    (a, b) =>
      GROUP_ORDER.indexOf(checkGroup(a)) - GROUP_ORDER.indexOf(checkGroup(b)) ||
      Number(b.required) - Number(a.required) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * The checks in one sentence, as GitHub's merge box says them:
 * "1 failed, 2 running, 1 queued, 12 passed". Counts come from the server;
 * the list is only used when they are missing.
 */
export function checksSentence(c: RunChecks): string {
  const n = c.counts ?? countChecks(c.items ?? []);
  const parts = [
    n.failed > 0 && `${n.failed} failed`,
    n.running > 0 && `${n.running} running`,
    (n.waiting ?? 0) > 0 && `${n.waiting} waiting for approval`,
    n.queued > 0 && `${n.queued} queued`,
    n.passed > 0 && `${n.passed} passed`,
    n.skipped > 0 && `${n.skipped} skipped`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "No checks reported yet";
}

export function countChecks(items: RunCheck[]): RunChecks["counts"] {
  const n = { passed: 0, failed: 0, running: 0, queued: 0, skipped: 0, waiting: 0 };
  for (const c of items) n[checkGroup(c)] += 1;
  return n;
}

/** The headline for the checks: what is holding the pull request, if anything. */
export function checksHeadline(c: RunChecks): string {
  const n = c.counts ?? countChecks(c.items ?? []);
  if (n.failed > 0) return n.failed === 1 ? "1 check failed" : `${n.failed} checks failed`;
  if (n.running + n.queued + (n.waiting ?? 0) > 0) return "Some checks haven't finished yet";
  if (n.passed > 0) return "All checks passed";
  return "No checks reported yet";
}

/** "waiting for approval in GitHub" with the environment when it is named. */
export function approvalWords(c: Pick<RunCheck, "environment">): string {
  return c.environment ? `waiting for approval in GitHub, environment ${c.environment}` : "waiting for approval in GitHub";
}

function minutesWords(secs: number): string {
  const m = Math.max(1, Math.round(secs / 60));
  return m === 1 ? "1 min" : `${m} min`;
}

/** One check that has not finished, with how long: "Plan prod (running 12 min)". */
export function pendingCheckWords(c: RunCheck, now: number): string {
  const g = checkGroup(c);
  const secs = spanSeconds(c.started_at, null, now);
  if (g === "waiting") return `${c.name} (${approvalWords(c)}${secs !== null ? `, ${minutesWords(secs)}` : ""})`;
  if (g === "queued") return `${c.name} (queued)`;
  return `${c.name} (running${secs !== null ? ` ${minutesWords(secs)}` : ""})`;
}

export interface CheckWait {
  /** "PR #402 is open. Waiting on 2 checks: A (running 12 min), B (waiting for approval in GitHub, environment staging)." */
  line: string;
  /** Said once for the whole wait when a check ran past the repository's usual, with what to do; empty otherwise. */
  slow: string;
  /** How many checks are waiting. */
  count: number;
}

/**
 * What a finished run's open pull request waits on, from the live checks:
 * plain words, never a spinner. Null when no check is waiting.
 */
export function checkWait(c: RunChecks | null | undefined, prNumber: number | null | undefined, now: number): CheckWait | null {
  if (!c) return null;
  const pending = (c.items ?? []).filter((i) => ["running", "waiting", "queued"].includes(checkGroup(i)));
  if (pending.length === 0) return null;
  const pr = prNumber ? `PR #${prNumber}` : "The pull request";
  const list = pending.map((i) => pendingCheckWords(i, now)).join(", ");
  const line = `${pr} is open. Waiting on ${pending.length} check${pending.length === 1 ? "" : "s"}: ${list}.`;
  let slow = "";
  const limit = c.slow_after_secs ?? null;
  if (limit) {
    const over = pending.filter((i) => {
      const s = spanSeconds(i.started_at, null, now);
      return s !== null && s > limit;
    });
    if (over.length > 0) {
      const gated = over.some((i) => checkGroup(i) === "waiting");
      slow = `${over.map((i) => i.name).join(", ")} ${over.length === 1 ? "has" : "have"} waited longer than this repository's checks usually take (about ${minutesWords(limit / 1.5)}). ${
        gated
          ? "A reviewer of the environment approves the deployment on the workflow run in GitHub."
          : "Open the check on GitHub to see where it is; if it is stuck, re-run it."
      }`;
    }
  }
  return { line, slow, count: pending.length };
}
