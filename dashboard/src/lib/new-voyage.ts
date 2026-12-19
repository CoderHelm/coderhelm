// The words and choices of the New voyage page (app/voyages/new), kept apart
// from the components so they can be tested on their own: which way in a
// draft came from, which button is the one to press now, and why the
// primary button is off when it is.

import type { Voyage } from "./voyages";

export type Way = "idea" | "spec" | "tickets";

export const WAYS: Way[] = ["idea", "spec", "tickets"];

/** The way in from the address, an idea when missing or unknown. */
export function wayOf(param: string | null | undefined): Way {
  return WAYS.includes(param as Way) ? (param as Way) : "idea";
}

/** The way a draft came from: a conversation, tickets, or a spec. */
export function draftWay(v: Pick<Voyage, "sources" | "turns">): Way {
  const sources = v.sources ?? [];
  if (sources.some((s) => s.kind === "idea") || (v.turns ?? []).length) return "idea";
  if (sources.some((s) => s.kind === "jira" || s.kind === "github")) return "tickets";
  return "spec";
}

/**
 * From an idea, the one primary button: Start before there is a draft, Draft
 * the breakdown once CoderHelm says there is enough, else Send (more words).
 */
export function ideaPrimary(hasDraft: boolean, canDraft: boolean): "start" | "send" | "draft" {
  if (!hasDraft) return "start";
  return canDraft ? "draft" : "send";
}

/** Why Start or Send is off, or null when it can be pressed. */
export function ideaBlocker(text: string, hasDraft: boolean): string | null {
  if (text.trim()) return null;
  return hasDraft ? "Answer above, or add detail here." : "Write a sentence or two to start.";
}

/** Why Read the spec is off, or null when it can be pressed. */
export function specBlocker(o: { sources: number; pasted: string; mode: "upload" | "paste"; uploading: number }): string | null {
  if (o.uploading > 0) return `Waiting for ${o.uploading} ${o.uploading === 1 ? "upload" : "uploads"} to finish.`;
  if (o.sources > 0 || (o.mode === "paste" && o.pasted.trim())) return null;
  return o.mode === "paste" ? "Paste the spec to read it." : "Add a file, a link or pasted text to read.";
}

/** Jira keys typed with commas or spaces, upper case. */
export function jiraKeys(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((k) => k.trim().toUpperCase())
    .filter(Boolean);
}

/** GitHub issue numbers typed with commas, spaces or #. */
export function issueNumbers(text: string): number[] {
  return text
    .split(/[\s,#]+/)
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0);
}

export const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

/** Why Read the tickets is off, or null when it can be pressed. */
export function ticketsBlocker(o: { from: "jira" | "github"; epic: string; keys: string; repo: string; milestone: string; issues: string }): string | null {
  if (o.from === "jira") return o.epic.trim() || jiraKeys(o.keys).length ? null : "Add an epic or ticket keys.";
  if (!REPO_RE.test(o.repo.trim())) return "Add the repository as owner/name.";
  return o.milestone.trim() || issueNumbers(o.issues).length ? null : "Add a milestone or issue numbers.";
}

/** About how many tokens reading a spec this size uses, rounded to 50k, at least 50k. */
export function readTokens(sources: { kind: string; pages?: number }[]): number {
  const pages = sources.reduce((n, s) => n + (s.pages ?? (s.kind === "figma" ? 4 : 2)), 0);
  if (!pages) return 0;
  return Math.max(50_000, Math.round((pages * 12_500) / 50_000) * 50_000);
}
