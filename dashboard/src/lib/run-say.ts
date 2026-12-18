// The run page's message box ("Tell CoderHelm…"): what a message does for a
// run where it is now, and the text the gateway takes. Pure, so the words
// are unit tested (`scripts/run-say.test.mjs`); the box is in
// `app/runs/detail/run-say.tsx`.

/** The longest message the gateway takes. */
export const MAX_MESSAGE = 4000;

/** Where a message to a run goes, as the gateway decides it (`common::steer::route_for`). */
export type SayRoute = "live" | "fix_round" | "retry" | "none";

const LIVE = new Set(["pending", "queued", "running", "awaiting_setup", "awaiting_change"]);
const ENDED = new Set([
  "completed",
  "success",
  "failed",
  "needs_input",
  "needs_outside_change",
  "covered_by_pr",
  "no_change",
  "cancelled",
  "closed",
  "merged",
]);

export function sayRoute(status: string, prNumber?: number | null): SayRoute {
  const pr = (prNumber ?? 0) > 0;
  if (status === "awaiting_ci") return pr ? "fix_round" : "live";
  if (LIVE.has(status)) return "live";
  if (pr && ["completed", "success", "failed", "needs_input"].includes(status)) return "fix_round";
  if (ENDED.has(status)) return "retry";
  return "none";
}

/** The line under the box: what sending does now. */
export function sayHint(status: string, prNumber?: number | null): string {
  switch (sayRoute(status, prNumber)) {
    case "live":
      return "CoderHelm reads it at its next step and changes course, without starting over. Rules and permissions stay as they are.";
    case "fix_round":
      return `CoderHelm starts a round on pull request #${prNumber} with it, on the same branch.`;
    case "retry":
      return "CoderHelm goes on in a new run with it, from where this one stopped.";
    default:
      return "This run can't take a message.";
  }
}

/** The text as the gateway takes it, or why not. */
export function checkMessage(text: string): { ok: true; text: string } | { ok: false; why: string } {
  const t = text.trim();
  if (!t) return { ok: false, why: "Write what CoderHelm should do." };
  if ([...t].length > MAX_MESSAGE) return { ok: false, why: `A message is at most ${MAX_MESSAGE} characters. Say the main thing first.` };
  return { ok: true, text: t };
}

/** Activity kinds that are the run's conversation. */
export const CONVERSATION_KINDS = new Set(["said", "heard", "replied"]);
