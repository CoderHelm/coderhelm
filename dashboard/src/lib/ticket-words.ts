// A ticket's pull request, deploys and stage in plain words, for every page
// that shows them. The server's own values ("none", "not_deployed") are never
// printed: what has nothing to say says nothing.

import { stageInfo, type CourseItem, type DeployFact } from "./navigator";

const plain = (v: string | null | undefined) => (v && v !== "none" ? v.replace(/_/g, " ") : "");

const REVIEW: Record<string, string> = { approved: "approved", changes_requested: "changes asked for", requested: "waiting for a review", none: "" };
const CHECKS: Record<string, string> = { passing: "checks passing", failing: "checks failing", pending: "checks running", none: "" };

/** "Open, approved, checks passing"; "Closed without merging". Review and checks only matter while it is open. */
export function prWords(pr: NonNullable<CourseItem["pr"]>): string {
  if (pr.state === "merged") return "Merged";
  if (pr.state === "closed") return "Closed without merging";
  const first = pr.state === "draft" ? "Draft" : "Open";
  return [first, REVIEW[pr.review ?? ""] ?? plain(pr.review), CHECKS[pr.checks ?? ""] ?? plain(pr.checks)].filter(Boolean).join(", ");
}

/**
 * Where a ticket's change is: "In production", "In staging, not in production
 * yet", "Not in staging or production yet". Null when there is nothing to say:
 * nothing has merged, or no deploy can be seen.
 */
export function deployWords(it: Pick<CourseItem, "deploy" | "stage" | "pr">): string | null {
  const envs = Object.entries(it.deploy ?? {}).filter((e): e is [string, DeployFact] => !!e[1] && typeof e[1] === "object");
  const merged = it.stage === "merged" || it.stage === "deployed" || it.pr?.state === "merged";
  const of = (s: DeployFact["state"]) => envs.filter(([, d]) => d.state === s).map(([env]) => env);
  const inside = of("deployed");
  const failed = of("failed");
  const no = of("not_deployed");
  if (failed.length) return `The ${failed.join(" and ")} deploy failed`;
  if (inside.includes("production")) return "In production";
  if (inside.length) return `In ${inside.join(" and ")}${no.length ? `, not in ${no.join(" or ")} yet` : ""}`;
  // Before a merge it can't be anywhere: that isn't news.
  if (!no.length || !merged) return null;
  return `Not in ${[...no].sort((a, b) => Number(a === "production") - Number(b === "production")).join(" or ")} yet`;
}

/** A run that is at work on its ticket, or stopped at a question of its own. */
const ACTIVE = new Set(["pending", "queued", "running", "waiting", "awaiting_ci", "awaiting_setup", "needs_input", "needs_outside_change"]);
export const runActive = (it: Pick<CourseItem, "run">) => !!it.run && ACTIVE.has(it.run.state);

/** The stage in words. "Building" only while CoderHelm or a branch is: Jira alone says "In progress". */
export function stageWords(it: Pick<CourseItem, "stage" | "run" | "pr">): string {
  if (it.stage === "building" && !runActive(it) && it.pr?.state !== "draft") return "In progress";
  return stageInfo(it.stage)?.label ?? it.stage;
}

/**
 * Assigning a ticket in Jira starts nothing: only Give to CoderHelm or the
 * team's label does. A ticket assigned to the viewer that has no run says so.
 */
export const ASSIGNED_TO_YOU = "Assigned to you: Give it or add the label to start";

/** {@link ASSIGNED_TO_YOU} for a ticket of the viewer's own that nothing started; null otherwise. */
export function assignedToYou(it: Pick<CourseItem, "stage" | "run" | "assignee">, yours: boolean): string | null {
  if (!yours || it.assignee.kind !== "person" || it.run) return null;
  return it.stage === "to_plan" || it.stage === "ready" ? ASSIGNED_TO_YOU : null;
}
