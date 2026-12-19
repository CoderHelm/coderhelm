// The Voyages list's words: one status per voyage and its progress line.
// Pure, so the unit tests (scripts/voyage-list.test.mjs) run them without
// the page.
//
// A voyage brought in from a Jira epic arrives with the work the team already
// did (issues closed in Jira). Done is done: "Not started" as the status and
// "8 of 11 done" as the progress, never "Breakdown ready" beside "Not
// started" beside "8 of 11 merged".

import type { Tone } from "@/components/list/status";

/** The fields of a list row these words read (`VoyageSummary`). */
export interface RowWords {
  state: string;
  health?: string;
  merged: number;
  total: number;
  done_outside?: number;
  started?: boolean;
  epic?: { from_jira: boolean } | null;
  needs?: string[];
}

export interface RowStatus {
  label: string;
  tone: Tone;
  /** Still moving: the dot pulses. */
  live?: boolean;
}

const PLANNING = new Set(["describing", "reading", "breakdown"]);

/** The voyage's one status. */
export function voyageStatus(v: RowWords): RowStatus {
  const fromJira = !!v.epic?.from_jira;
  switch (v.state) {
    case "describing":
      return { label: "Draft", tone: "neutral" };
    case "reading":
      return { label: "Reading", tone: "live", live: true };
    case "breakdown":
      // An epic brought in from Jira waits for someone to press Start; a
      // written plan waits for someone to review it.
      if (fromJira && !v.started) return { label: "Not started", tone: "neutral" };
      return { label: "Plan to review", tone: "waiting" };
    case "creating":
      return { label: "Creating tickets", tone: "live", live: true };
    case "paused":
      return { label: "Paused", tone: "neutral" };
    case "over_budget":
      return { label: "Over budget", tone: "attention" };
    case "done":
      return { label: "Done", tone: "merged" };
    case "archived":
      return { label: "Archived", tone: "muted" };
    case "abandoned":
      return { label: "Abandoned", tone: "muted" };
    default:
      if (v.health === "on_track") return { label: "On track", tone: "success", live: true };
      if (v.health === "at_risk") return { label: "At risk", tone: "waiting", live: true };
      if (v.health === "off_track") return { label: "Off track", tone: "danger", live: true };
      return { label: "Running", tone: "live", live: true };
  }
}

/**
 * The progress line: done is done, however an item got done (merged by
 * anyone or closed in Jira). "No items yet" while a voyage has none.
 */
export function progressText(v: RowWords): string {
  if (!v.total) return "No items yet";
  return `${Math.min(v.merged, v.total)} of ${v.total} done`;
}

/** The words a screen reader says for a row: its title, status and progress. */
export function rowSentence(title: string, v: RowWords): string {
  return `${title}. ${voyageStatus(v).label}. ${progressText(v)}.`;
}
