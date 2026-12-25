// The status of a run, in words people use. One place, so the runs list, the
// run page and the ⌘K palette never disagree about what a status is called,
// which colour it is (the shared tones in ./list/status) or which group it
// belongs to.

import type { RunPause } from "@/lib/api";
import { formatWhenLocal } from "@/lib/usage";
import { StatusDot, TONES, statusWords, type StatusGroup, type StatusLook } from "./list/status";

type RunLook = StatusLook & { group?: StatusGroup };

const LOOKS: Record<string, RunLook> = {
  pending: { label: "Waiting to start", tone: "queued", group: "active" },
  queued: { label: "Queued", tone: "queued", group: "active" },
  running: { label: "Running", tone: "live", live: true, group: "active" },
  awaiting_ci: { label: "Waiting for checks", tone: "waiting", live: true, group: "waiting" },
  needs_input: { label: "Needs your answer", tone: "waiting", group: "waiting" },
  // The code works as designed; the fix is a change in another system's data or settings.
  needs_outside_change: { label: "Needs a change outside the code", tone: "attention", group: "waiting" },
  // Waiting for the team's AWS role to allow a read the run needs; it starts
  // again by itself as soon as the role allows it.
  awaiting_setup: { label: "Waiting for AWS access", tone: "waiting", group: "waiting" },
  // Waiting for another ticket's pull request to merge; it goes on by itself after that.
  awaiting_change: { label: "Waiting for another change", tone: "waiting", group: "waiting" },
  // An open pull request (anyone's) already does the work; the run linked it and built no second fix.
  covered_by_pr: { label: "Covered by an open PR", tone: "muted", group: "done" },
  // The plan found the code already does it: no pull request, the reason on the run page.
  no_change: { label: "No change needed", tone: "muted", group: "done" },
  completed: { label: "Done", tone: "success", group: "done" },
  merged: { label: "Merged", tone: "merged", group: "done" },
  failed: { label: "Failed", tone: "danger", group: "failed" },
  cancelled: { label: "Cancelled", tone: "neutral", group: "failed" },
  // A person closed it on purpose (not needed, a duplicate, done by hand).
  closed: { label: "Closed", tone: "muted", group: "closed" },
  // Set on the old run when it is retried or started over; the new run carries on.
  retried: { label: "Started again", tone: "muted" },
  // Older runs finished with this word before "completed".
  success: { label: "Done", tone: "success", group: "done" },
  archived: { label: "Archived", tone: "muted" },
};

/** The status codes behind each toggle on the runs list (sent to the server as `status=`). */
export const RUN_GROUP_STATUSES: Record<"active" | "waiting" | "done" | "failed" | "closed", string> = {
  active: "pending,queued,running",
  waiting: "awaiting_ci,needs_input,needs_outside_change,awaiting_setup,awaiting_change",
  done: "completed,success,merged,covered_by_pr,no_change",
  failed: "failed,cancelled",
  closed: "closed",
};

/** Statuses of a run that is over already: there is nothing to close. Same rule as the gateway. */
const OVER = ["closed", "cancelled", "merged", "retried", "archived"];

/** A person may close a run in this status (the gateway refuses the rest). */
export function runCanClose(status: string | null | undefined): boolean {
  return !!status && !OVER.includes(status);
}

/** Working right now, or waiting on a person: the run page offers Close as a button, not only in More. */
export function runCloseIsLikely(status: string | null | undefined): boolean {
  return ["pending", "queued", "running", "awaiting_ci", "needs_input"].includes(status ?? "");
}

/** How a run status looks in a list; unknown statuses read as plain words. */
export function runStatusLook(status: string | null | undefined): RunLook {
  return (status && LOOKS[status]) || { label: statusWords(status), tone: "neutral" };
}

/** The words for a run status. */
export function runStatusLabel(status: string | null | undefined): string {
  return runStatusLook(status).label;
}

/** True while the run is still working, so a page should keep refreshing it. */
export function runIsLive(status: string | null | undefined): boolean {
  return !!status && !!LOOKS[status]?.live;
}

/** A finished run whose pull request is open while its last fix round didn't finish. */
const UNFINISHED_ROUND: RunLook = { label: "PR open, fix unfinished", tone: "attention", group: "done" };

/**
 * A run whose pull request is still a draft, for named reasons (`draft_hold`).
 * Never "Finished": the work isn't handed over while the pull request is held.
 */
const DRAFT_HELD: RunLook = { label: "PR held", tone: "waiting", group: "waiting" };
/** The same, when GitHub refused every try to mark it ready. */
const DRAFT_NOT_MARKED: RunLook = { label: "PR held", tone: "attention", group: "waiting" };
/** The pull request is held because its CI fails: named so, never "Done". */
/** Cancelled, while its work is still stopping (a few seconds; at most two minutes). */
const CANCELLING: RunLook = { label: "Cancelling", tone: "waiting", live: true, group: "active" };
const CI_FAILING: RunLook = { label: "CI failing", tone: "attention", group: "waiting" };
/** Planned work is left on the run's pull request; its draft names each item with why it was deferred. */
const STOPPED_UNFINISHED: RunLook = { label: "Finished, work deferred", tone: "attention", group: "waiting" };
/** A person took it over (`questions_closed`): nobody is asked for anything. */
const WITH_SOMEONE: RunLook = { label: "Taken over", tone: "neutral", group: "waiting" };
/** Waiting on a person for something that isn't a question (`waiting_on`): reviewing the pull request, say. */
const WAITING_ON_YOU: RunLook = { label: "Waiting on you", tone: "waiting", group: "waiting" };

/**
 * Held by the team's monthly token limit (`waiting_on.pause`): it starts again
 * by itself when the month turns or the limit is raised, so it never reads as
 * waiting on a person.
 */
const PAUSED: Record<"token_limit" | "token_room" | "daily_limit", RunLook> = {
  token_limit: { label: "Paused", tone: "info", group: "waiting" },
  token_room: { label: "Waiting for token room", tone: "info", group: "waiting" },
  daily_limit: { label: "Paused for today", tone: "info", group: "waiting" },
};

/**
 * A run's look in a list (the runs list, the command palette): a run held by
 * the token limit reads "Paused, resumes <when, in the viewer's zone>", never
 * "Needs your answer".
 */
export function runListLook(status: string | null | undefined, pause?: RunPause | null): RunLook {
  const paused = runPauseLook(status, pause?.kind);
  if (!paused || !pause) return runStatusLook(status);
  const when = formatWhenLocal(pause.resumes_at);
  return { ...paused, label: pause.kind === "token_room" ? `Waiting for token room, starts ${when}` : `Paused, resumes ${when}` };
}

/** The look of a run held by the token limit, or null when it isn't. */
export function runPauseLook(status: string | null | undefined, pauseKind: string | null | undefined): RunLook | null {
  if (status !== "needs_input") return null;
  return pauseKind === "token_limit" || pauseKind === "token_room" || pauseKind === "daily_limit" ? PAUSED[pauseKind] : null;
}

/** What a run that needs a person is held on, from its hold reasons and its wait: CI failing, or work left unfinished. */
export function runHeldOn(whats: (string | null | undefined)[]): "ci_failing" | "unfinished" | null {
  const w = whats.map((s) => (s ?? "").trim());
  if (w.some((s) => s.startsWith("CI is failing"))) return "ci_failing";
  if (w.some((s) => s.startsWith("Planned work is not done") || s.startsWith("Stopped:"))) return "unfinished";
  return null;
}

export function RunStatusBadge({
  status,
  unfinishedRound,
  draftHold,
  waitingOn,
  heldOn,
  pause,
  cancelState,
  takenOver,
}: {
  status: string | null | undefined;
  /** `cancel_state`: a cancel whose work is still stopping reads "Cancelling". */
  cancelState?: string | null;
  unfinishedRound?: boolean;
  /** The run's `draft_hold.kind`, when its pull request is still a draft. */
  draftHold?: string | null;
  /** A `needs_input` run waits for a named action, not an answer. */
  waitingOn?: boolean;
  /** What holds it, when that is CI failing or unfinished work (`runHeldOn`). */
  heldOn?: "ci_failing" | "unfinished" | null;
  /** `waiting_on.pause.kind`, when the token limit holds the run. */
  pause?: string | null;
  /** A `needs_input` run that a person took over. */
  takenOver?: boolean;
}) {
  const look = cancelState === "cancelling" ? CANCELLING : takenOver && status === "needs_input" ? WITH_SOMEONE : runPauseLook(status, pause) ?? (heldOn === "ci_failing"
    ? CI_FAILING
    : heldOn === "unfinished"
      ? STOPPED_UNFINISHED
      : draftHold
    ? draftHold === "failed"
      ? DRAFT_NOT_MARKED
      : DRAFT_HELD
    : unfinishedRound
      ? UNFINISHED_ROUND
      : waitingOn && status === "needs_input"
        ? WAITING_ON_YOU
        : runStatusLook(status));
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[look.tone].chip}`}>
      <StatusDot tone={look.tone} live={look.live} className="!h-1.5 !w-1.5" />
      {look.label}
    </span>
  );
}
