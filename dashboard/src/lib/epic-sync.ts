// The words of a voyage's sync with a Jira epic: the card's headline, a
// clash's heading, whose value stands, and when the epic was last read.
// Pure, so the unit tests run them without the page.

/** One clash, as the voyage carries it (`SyncConflict`). */
export interface Clash {
  field: string;
  key: string;
  kept?: string;
  by?: string;
  at: string;
}

/** The sync state the headline reads (`SyncState`). */
export interface SyncWords {
  status: string;
  mode?: string;
  conflicts?: Clash[];
}

const FIELD_WORDS: Record<string, string> = {
  summary: "summary",
  description: "description",
  assignee: "assignee",
  status: "status",
  epic: "epic",
  link: "order",
  epic_status: "status",
};

/** "3 min ago", "just now", "2 h ago", "4 days ago"; empty for no time. */
export function ago(iso: string | undefined | null, now: Date = new Date()): string {
  if (!iso) return "";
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

/** A clash's heading. */
export function clashTitle(c: Clash): string {
  if (c.field === "epic_status") return `The epic ${c.key} was closed in Jira`;
  if (c.field === "epic") return `${c.key} left the epic in Jira`;
  if (c.field === "link") return `${c.key}: the order changed in Jira`;
  if (!c.kept) return `${c.key}: the ${FIELD_WORDS[c.field] ?? "value"} waits for you`;
  return `${c.key}: the ${FIELD_WORDS[c.field] ?? "value"} changed on both sides`;
}

/** The line under a clash: whose value stands, who changed it in Jira. */
export function keptLine(c: Clash, now: Date = new Date()): string {
  const who = [c.by, ago(c.at, now)].filter(Boolean).join(", ");
  if (c.kept === "jira") return `Jira’s stands${who ? ` (${who})` : ""}.`;
  if (c.kept === "coderhelm") return `CoderHelm’s stands${who ? `; changed in Jira by ${who}` : ""}.`;
  return "Nothing is applied until you pick.";
}

/** The card's one line: synced, one-way, or can't read. */
export function syncHeadline(s: SyncWords | undefined): { tone: "good" | "warn" | "bad"; text: string } {
  if (s?.status === "failing") return { tone: "bad", text: "Can’t read" };
  if (s?.mode === "one_way") return { tone: "warn", text: "One-way to" };
  if ((s?.conflicts ?? []).length) return { tone: "warn", text: "Synced with" };
  return { tone: "good", text: "Synced with" };
}

/** "Two-way · 12 child issues · read 3 min ago". */
export function syncMeta(s: { status: string; mode?: string; children?: number; last_synced_at?: string } | undefined, now: Date = new Date()): string {
  if (!s) return "";
  const read = ago(s.last_synced_at, now);
  return [
    s.mode === "one_way" ? "One-way" : "Two-way",
    s.children != null ? `${s.children} child issue${s.children === 1 ? "" : "s"}` : "",
    read ? `${s.status === "failing" ? "last good read" : "read"} ${read}` : "not read yet",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** An epic key someone typed is worth sending ("acme-511" is). */
export function epicKeyOk(key: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]{1,19}-[1-9][0-9]{0,9}$/.test(key.trim());
}
