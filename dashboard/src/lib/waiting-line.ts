// The one plain line at the top of a run page: what the run's pull request
// waits on now, and whether it is ready for review. The gateway writes it
// (`waiting_line`, from the merge standing, the draft hold and the preview);
// a run from an older gateway gets the same sentence built here from the
// merge standing and the draft hold.

import type { RunChecks, RunDraftHold, RunMergeStanding, RunPreview } from "@/lib/api";

export interface WaitingInput {
  waiting_line?: string | null;
  merge_standing?: RunMergeStanding | null;
  draft_hold?: RunDraftHold | null;
  preview?: RunPreview | null;
  checks?: RunChecks | null;
  pr_number?: number | null;
}

const clean = (s: string) => s.trim().replace(/[.;:\s]+$/, "");
const lower = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Plain words for where the preview stands. `captured`: whether any page's picture was kept. */
export function previewWords(stage: string, captured: boolean): string {
  switch (stage) {
    case "triggered":
      return "Preview started; waiting for its deploy";
    case "deploying":
      return "Preview deploying and its end-to-end checks running";
    case "ready":
      return "Preview up; its pages are being captured";
    case "checked":
      return captured ? "Preview checked: deployed, end-to-end passed, pages captured" : "Preview checked: deployed, end-to-end passed";
    case "approval":
      return "Preview waits for a person's approval on GitHub";
    case "failed":
      return "Preview checks failed; CoderHelm fixes them like any failing check";
    case "blocked":
      return "Preview not run";
    default:
      return "No preview needed for this change";
  }
}

/** "1 approval", "2 approvals". */
export function approvalsWords(n?: number | null): string {
  const k = Math.max(1, n ?? 1);
  return k === 1 ? "1 approval" : `${k} approvals`;
}

/**
 * Whether a line names a person as the one who must act. The page's "Needs a
 * person" badge and its top line come from one state (the standing's
 * `needs_person`), so a line that disagrees with it is never shown.
 */
export function namesAPerson(line: string): boolean {
  const l = line.trim().toLowerCase();
  return l.startsWith("needs ") || l.includes("waiting on: a person");
}

/** The standing's code (and a pull request's `next.code`) for a failing check that only something outside the code turns green. */
export const CHECKS_WAIT_OUTSIDE = "checks_wait_outside";

/** The GitHub permission a check waits on, when the server says that is the cause; empty otherwise. */
export function missingPermission(s?: RunMergeStanding | null): string {
  return s?.code === CHECKS_WAIT_OUTSIDE && s.outside?.class === "permission" ? (s.outside.what ?? "").replace(/`/g, "").trim() : "";
}

/** What the pull request waits on, from its merge standing, in the gateway's own words. */
function fromStanding(s: RunMergeStanding, pr: string): string {
  if (s.needs_person) {
    switch (s.code) {
      case "needs_person_approval":
        return `Needs ${approvalsWords(s.approvals)} from a person (repo rule) on ${pr}.`;
      case "repo_requires_person_review":
        return s.approvals
          ? `Needs ${approvalsWords(s.approvals)} from a person (repo rule) on ${pr}.`
          : `Needs a person: the branch rules on ${pr} require an approving review from a person, or another rule GitHub enforces (repo rule).`;
      case "auto_merge_off":
        return `Needs a person on your team to merge ${pr} (auto-merge is off for this repo).`;
      case CHECKS_WAIT_OUTSIDE:
        if (missingPermission(s)) return `Needs the GitHub permission \`${missingPermission(s)}\` on CoderHelm's app before the checks on ${pr} can pass.`;
        return `Needs a change outside the code before the checks on ${pr} can pass.${s.text ? ` ${clean(s.text)}.` : ""}`;
      default:
        return s.text ? `Needs a person on ${pr}. ${clean(s.text)}.` : "";
    }
  }
  switch (s.code) {
    case "building_plan":
      return `Waiting on: CoderHelm building the rest of the plan (its pull request opens linked to ${pr}).`;
    case "reviewing":
      return `Waiting on: CoderHelm's review of the head of ${pr}.`;
    case "fixing_review":
      return `Waiting on: CoderHelm's fix round for its review of ${pr}.`;
    case "review_changes_requested":
      // No round runs on them (the code is `fixing_review` while one does): never promise one.
      return `Waiting on: CoderHelm's review notes on ${pr} to be read by its reviewer (no fix round runs on them).`;
    case "checks_running":
      return `Waiting on: the checks still running on ${pr}.`;
    case "checks_failing":
      return s.ended
        ? `Waiting on: a new push to ${pr} (CoderHelm's fix rounds on its failing checks have ended; the pull request says what they found).`
        : `Waiting on: CoderHelm's fix for the failing checks on ${pr}.`;
    case CHECKS_WAIT_OUTSIDE:
      // What it names is CoderHelm's own to change: nobody is asked.
      return `Waiting on: the failing check on ${pr} to pass, which no code change there fixes.${s.text ? ` ${clean(s.text)}.` : ""}`;
    case "conflict":
      return `Waiting on: CoderHelm resolving the conflict on ${pr}.`;
    case "draft":
      return `Waiting on: ${pr} leaving draft (its description says why at the top).`;
    case "merging":
      return `Nothing: ${pr} is approved and CoderHelm merges it.`;
    case "merged":
      return `Nothing: ${pr} is merged; CoderHelm watches the deploy.`;
    case "closed":
      return `Nothing: ${pr} was closed without merging.`;
    default:
      return s.text ? `Waiting on: CoderHelm, ${lower(clean(s.text))}.` : "";
  }
}

/** "Ready for review: checks passed, preview checked." when that is true; empty otherwise. */
function readiness(input: WaitingInput): string {
  const s = input.merge_standing;
  if (!s || !["needs_person_approval", "auto_merge_off", "repo_requires_person_review", "merging"].includes(s.code)) return "";
  const c = input.checks?.counts;
  if (!c || c.failed > 0 || c.running > 0 || c.queued > 0 || c.passed === 0) return "";
  const stage = input.preview?.stage ?? "not_needed";
  if (["triggered", "deploying", "ready", "failed", "blocked"].includes(stage)) return "";
  return stage === "checked" ? "Ready for review: checks passed, preview checked." : "Ready for review: checks passed.";
}

/** The run page's top line, or empty when there is nothing to say. */
export function waitingLine(input: WaitingInput): string {
  const pr = input.pr_number ? `#${input.pr_number}` : "the pull request";
  const hold = input.draft_hold;
  const given = input.waiting_line?.trim();
  // The server's line, unless it disagrees with the one state the badge reads.
  const person = hold ? holdNeedsPerson(hold) : !!input.merge_standing?.needs_person;
  if (given && (namesAPerson(given) === person || (!hold && !input.merge_standing))) return given;
  if (hold) {
    const first = hold.reasons?.[0]?.what?.trim();
    if (hold.kind === "waiting") return `Waiting on: ${lower(clean(first || hold.summary))} (CoderHelm checks again by itself).`;
    if (hold.kind === "failed") return `Waiting on: GitHub to take ${pr} out of draft (CoderHelm tries again within the hour).`;
    if (!holdNeedsPerson(hold)) return `Waiting on: CoderHelm, ${pr} stays a draft until it settles this: ${lower(clean(first || hold.summary))} (it checks again by itself).`;
    if (first) return `Waiting on: a person, ${pr} stays a draft because ${lower(clean(first))}${hold.reasons.length > 1 ? ` (and ${hold.reasons.length - 1} more)` : ""}.`;
    if (hold.summary) return `Waiting on: a person, ${lower(clean(hold.summary))}.`;
  }
  const s = input.merge_standing;
  if (!s) return "";
  const line = fromStanding(s, pr);
  const ready = readiness(input);
  return [line, ready].filter(Boolean).join(" ");
}

/** Whether a draft hold waits on a person: only a held one the server types as a person's (older servers: every held one). */
export function holdNeedsPerson(hold: RunDraftHold): boolean {
  return hold.kind === "held" && hold.needs_person !== false;
}
