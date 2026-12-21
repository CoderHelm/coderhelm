// The people pickers on a voyage (who has an item, who owns the voyage):
// the words each teammate goes by, which one row is ticked, and their open
// items when the server counted them.
//
// Pure, with no imports, so its unit tests run with plain `node --test`
// (scripts/voyage-people.test.mjs).

/** What a picker row needs from `GET /api/voyages/people`. */
export interface PickerPerson {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  login?: string | null;
  open?: number | null;
}

/** What a picker needs from the item (or voyage) whose person is picked. */
export interface Holder {
  /** The member's user id, when the person is a member. */
  assignee_id?: string | null;
  /** The words the item carries (a Jira assignee is only words). */
  assignee?: string | null;
}

const words = (v: string | null | undefined) => (typeof v === "string" ? v.trim() : "");

/** The words a teammate goes by: their name, else their email, else their login. Never empty. */
export function personLabel(p: PickerPerson): string {
  return words(p.name) || words(p.email) || words(p.login) || "A teammate without a name";
}

/** Whether a row matches what someone typed in Find: name, email or login. */
export function personMatches(p: PickerPerson, find: string): boolean {
  const q = find.trim().toLowerCase();
  if (!q) return true;
  return [personLabel(p), words(p.email), words(p.login)].some((w) => w.toLowerCase().includes(q));
}

/**
 * The one row that is ticked: the member with the item's assignee id, or,
 * for an assignee that is only words (from Jira), the first member those
 * words name. Empty ids and empty words never match, so nobody is ticked on
 * an item nobody has, and never more than one row.
 */
export function currentPersonId(people: PickerPerson[] | null | undefined, holder: Holder): string | null {
  const list = (people ?? []).filter((p) => words(p.id));
  const id = words(holder.assignee_id);
  if (id) return list.some((p) => words(p.id) === id) ? id : null;
  const name = words(holder.assignee).toLowerCase();
  if (!name) return null;
  const hit = list.find((p) => [personLabel(p), words(p.name), words(p.email), words(p.login)].some((w) => w && w.toLowerCase() === name));
  return hit ? words(hit.id) : null;
}

/** "3 open items", "1 open item", "No open items"; empty when the server didn't count. */
export function openWords(p: PickerPerson): string {
  if (typeof p.open !== "number" || !Number.isFinite(p.open) || p.open < 0) return "";
  if (p.open === 0) return "No open items";
  return p.open === 1 ? "1 open item" : `${p.open} open items`;
}

/** The first word of a teammate's name, for buttons ("Send Dana the request"); an email or login stays whole. */
export function firstName(p: PickerPerson): string {
  const name = words(p.name);
  return name ? name.split(/\s+/)[0] : personLabel(p);
}
