// The team's Jira epics in Voyages: what the Voyages page shows while
// CoderHelm reads them, which tab opens first, and a voyage's epic line in
// the list. Pure, so the unit tests run them without the page.

/** "3 min ago", "just now", "2 h ago", "4 days ago" (as `epic-sync.ts` says it). */
function ago(iso: string, now: Date): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const mins = Math.floor(Math.max(0, now.getTime() - t) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** What the list says about bringing the team's epics in (`EpicDiscovery`). */
export interface Discovery {
  state: string;
  text?: string;
  found?: number;
  read_at?: string;
}

/** A voyage's epic, as the list carries it (`EpicLine`). */
export interface EpicLineWords {
  key: string;
  status?: string;
  children: number;
  last_synced_at?: string;
  sync: string;
  from_jira: boolean;
}

/** The list's counts per tab (`ListCounts`). */
export interface TabCounts {
  active: number;
  planning: number;
  done: number;
  archived: number;
}

/**
 * What the page shows: `first` (no voyage at all: "Start your first
 * voyage"), `reading` (none yet, and CoderHelm is reading the team's Jira
 * epics), or `list`.
 */
export function pageView(counts: TabCounts, shown: number, d?: Discovery | null): "first" | "reading" | "list" {
  const total = counts.active + counts.planning + counts.done + counts.archived;
  if (total > 0 || shown > 0) return "list";
  return d?.state === "reading" ? "reading" : "first";
}

/**
 * The tab the page opens on when the address names none: Active, unless
 * nothing is active and voyages wait in Planning (the epics brought in
 * from Jira, before anyone starts them).
 */
export function firstTab(counts: TabCounts): "active" | "planning" {
  return counts.active === 0 && counts.planning > 0 ? "planning" : "active";
}

/** Whether the page looks again in a few seconds: the read is under way. */
export function keepLooking(d?: Discovery | null): boolean {
  return d?.state === "reading";
}

/**
 * The note above the list about the team's epics: more still coming in,
 * the last read failed (and why), or how to pick projects. Nothing when
 * all is read, turned off, or Jira isn't connected.
 */
export function discoveryNote(d?: Discovery | null): { tone: "info" | "warning"; title: string; text: string } | null {
  if (!d) return null;
  switch (d.state) {
    case "reading":
      return { tone: "info", title: "Reading your Jira epics", text: d.text || "Each open epic becomes a voyage with its issues as items; nothing runs until you start it." };
    case "failing":
      return { tone: "warning", title: "Your Jira epics couldn’t be read", text: d.text || "The next read tries again." };
    case "no_projects":
      return { tone: "info", title: "No Jira project picked", text: d.text || "Turn on a project under Settings, Integrations, Jira." };
    default:
      return null;
  }
}

/** "1 issue", "14 issues". */
export function issuesText(n: number): string {
  return n === 1 ? "1 issue" : `${n} issues`;
}

/** The words of a voyage's epic line: its key, status, issues and last read. */
export function epicMeta(e: EpicLineWords, now: Date = new Date()): string[] {
  const read = e.last_synced_at ? `synced ${ago(e.last_synced_at, now)}` : "not read yet";
  return [e.status ?? "", issuesText(e.children), read].filter(Boolean);
}

/** The mark beside an epic voyage: synced, a clash waiting, or why not. */
export function epicMark(e: EpicLineWords): { tone: "accent" | "warn" | "bad"; text: string } {
  if (e.sync === "failing") return { tone: "bad", text: "Jira sync failing" };
  if (e.sync === "conflict") return { tone: "warn", text: "Synced with Jira, a clash waits" };
  return { tone: "accent", text: "Synced with Jira" };
}
