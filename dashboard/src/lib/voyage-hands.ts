// Who answers for a voyage and where its items run, as the voyage page and
// a list row's menu offer it: change the owner, give items to someone, and
// "Run on" for the voyage or one item (gateway `voyage_api::hands`).
//
// Pure, with no imports, so its unit tests run with plain `node --test`
// (scripts/voyage-hands.test.mjs).

export type HandsWhat = "owner" | "items" | "run_on";

/** A voyage's "Run on" route as the menu's value: `cloud`, `machine:<device>`, or null for the default. */
export function runOnValueOf(route: string | null | undefined): "cloud" | `machine:${string}` | null {
  if (!route) return null;
  if (route === "cloud") return "cloud";
  if (route.startsWith("machine:")) {
    const device = route.slice(8).split(":")[0];
    return device ? `machine:${device}` : null;
  }
  return null;
}

/** What is sent as `where`: the team's (or the voyage's) default is `default`. */
export function whereOf(value: string | null, teamDefault?: string | null): string {
  if (!value || value === "assignee") return "default";
  if (teamDefault && value === teamDefault) return "default";
  return value;
}

const FINISHED = ["merged", "dropped", "reverted"];

/** Items that can still change hands or where they run. */
export function openItems<T extends { state?: string | null }>(items: T[] | null | undefined): T[] {
  return (items ?? []).filter((i) => !FINISHED.includes(i.state ?? ""));
}

/** An item with a run going now. */
export function isMidRun(i: { state?: string | null; run_id?: string | null }): boolean {
  return (i.state === "running" || i.state === "in_review") && !!i.run_id;
}

/** The row menu's entries for a voyage: change the owner, give items, Run on. A finished voyage offers none. */
export function rowMenuEntries(v: { state: string; owner_name?: string }): { what: HandsWhat; label: string; note?: string }[] {
  if (["done", "archived", "abandoned"].includes(v.state)) return [];
  return [
    { what: "owner", label: "Change owner", note: v.owner_name ? `Now ${v.owner_name}` : undefined },
    { what: "items", label: "Give items to someone" },
    { what: "run_on", label: "Run on…", note: "Where its items run" },
  ];
}

/** "Run on Sam's Mac Studio" for the voyage, or the team's default. */
export function voyageRunOnWords(s: { run_on?: string; run_on_label?: string } | null | undefined): string {
  if (!s?.run_on) return "The team's default";
  return s.run_on === "cloud" ? "The cloud" : s.run_on_label || "A chosen machine";
}

/** An item's "Run on", or the voyage's when it has none of its own. */
export function itemRunOnWords(i: { run_on?: string; run_on_label?: string }, s: { run_on?: string; run_on_label?: string } | null | undefined): string {
  if (i.run_on) return i.run_on === "cloud" ? "The cloud" : i.run_on_label || "A chosen machine";
  return `Same as the voyage: ${voyageRunOnWords(s)}`;
}

/** The people a voyage can go to: members who can be given work, the owner now marked. */
export function ownerChoices<P extends { id: string; can_be_given: boolean }>(people: P[], ownerId: string): (P & { current: boolean })[] {
  // A row with no id can't be picked, and an empty owner marks nobody.
  return people.filter((p) => p.can_be_given && !!p.id).map((p) => ({ ...p, current: !!ownerId && p.id === ownerId }));
}
