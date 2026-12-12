import type { LearningChange } from "@/lib/api";

// The Learning page's plain words, shared by the overview and the details.

export const AGENTS: Record<string, string> = {
  reviewer: "Reviewer",
  coder: "Coding agent",
  planner: "Planner",
  plan_chat: "Plan chat",
  feedback: "Follow-up work",
  alert_fix: "Alert and log fixes",
  security_fix: "Security fixes",
};
export const agentLabel = (a: string) => AGENTS[a] ?? a;

export const ADJUST: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "error"; says: string }> = {
  suppress: { label: "Held back", tone: "warning", says: "Only raised when it blocks the merge" },
  downgrade: { label: "Softened", tone: "warning", says: "Raised as a note, not a request for changes" },
  raise: { label: "Looked for more", tone: "success", says: "The team acts on these, so the reviewer looks harder" },
  none: { label: "No change", tone: "neutral", says: "" },
};

export function keyWords(key: string): string {
  const words = key.replace(/[_:]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A change in plain sentences: what CoderHelm does now, and what it did before. */
export function changeSentence(change: LearningChange): { now: string; before: string } {
  const to = ADJUST[change.to];
  const from = ADJUST[change.from || "none"];
  if (change.kind === "calibration" && to) {
    const subject = `${keyWords(change.key)} comments`;
    const now = to.says ? `${subject}: ${to.says.charAt(0).toLowerCase()}${to.says.slice(1)}.` : `${subject}: back to the default.`;
    const before = from && change.from && change.from !== "none" ? `Before: ${from.label.toLowerCase()}.` : "Before: raised as usual.";
    return { now, before };
  }
  return {
    now: `${keyWords(change.key)} is now ${change.to || "off"}.`,
    before: `Before: ${change.from || "not set"}.`,
  };
}

/**
 * Repository names as a list shows them: when every name shares one
 * organization ("acme/web", "acme/api"), the organization is dropped
 * ("web", "api"), since it says nothing and widens every row.
 */
export function repoShortNames(names: string[]): (repo: string) => string {
  const owners = new Set(names.filter((n) => n.includes("/")).map((n) => n.split("/")[0]));
  const shared = owners.size === 1 && names.every((n) => n.includes("/"));
  return (repo) => (shared && repo.includes("/") ? repo.slice(repo.indexOf("/") + 1) : repo);
}
