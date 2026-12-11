// For you by whose turn it is: the one thing to do next, then what else is
// yours now, what waits on someone else, and what CoderHelm is doing. Built
// on arrangeMoves, so the page, the side menu's number and the keyboard all
// count the same things.
//
// Each thing shows once. A row that is yours is never repeated under
// Waiting on others or CoderHelm is working, and many findings of one kind
// become one row that opens the page made for them.

import type { NeedItem, WaitingItem, WaitingSummary, Work, ForYou } from "@/lib/foryou";
import { arrangeMoves, type Move, type MoveGroupId, type Moves } from "@/lib/foryou-moves";

/** One of your rows after the first: the row and the group it came from. */
export interface YourRow {
  move: Move;
  group: MoveGroupId;
}

/** Many findings of one kind, as one row with one button. */
export interface Bundle {
  id: "security";
  count: number;
  title: string;
  action: { label: string; href: string };
  /** The oldest one's date. */
  since: string | null;
  items: NeedItem[];
}

/** What CoderHelm has: a run, or one of your pull requests waiting on CoderHelm. */
export type AtWork = { kind: "run"; work: Work } | { kind: "pr"; item: WaitingItem };

export interface Turns {
  next: Moves["next"];
  yours: YourRow[];
  bundles: Bundle[];
  waiting: WaitingItem[];
  summaries: WaitingSummary[];
  working: AtWork[];
  /**
   * What needs you, the first included: a row counts each copy it stands for,
   * a bundle counts once (it is one thing to do: open its page). The side
   * menu shows the same number.
   */
  count: number;
}

/** Past this many of one kind, findings are one row. */
export const BUNDLE_OVER = 2;

const prId = (pr: { repo: string; number: number | string } | null | undefined) => (pr ? `${pr.repo}#${pr.number}` : "");

/**
 * The page's three groups from the ranked moves. `working` is everything
 * CoderHelm has for the person; a run paused until they answer is already a
 * row of theirs and is left out here.
 */
export function arrangeTurns(d: Pick<ForYou, "working" | "waiting_summary">, moves: Moves): Turns {
  const yours: YourRow[] = [];
  const security: NeedItem[] = [];
  for (const g of moves.groups) {
    for (const m of g.items) {
      if (g.id === "security") security.push(m.item, ...m.more);
      else yours.push({ move: m, group: g.id });
    }
  }
  const bundles: Bundle[] = [];
  if (security.length > BUNDLE_OVER) {
    const oldest = security.map((i) => i.since).filter((s): s is string => !!s).sort()[0] ?? null;
    bundles.push({
      id: "security",
      count: security.length,
      title: `${security.length} security findings to decide`,
      action: { label: "Open Security", href: "/security" },
      since: oldest,
      items: security,
    });
  } else {
    yours.push(...security.map((item) => ({ move: { item, more: [] }, group: "security" as const })));
  }

  // What is already a row of yours, by run, ticket and pull request.
  const mine = [...(moves.next ? [moves.next.move] : []), ...yours.map((r) => r.move)].flatMap((m) => [m.item, ...m.more]);
  const runs = new Set(mine.flatMap((i) => (i.run_id ? [i.run_id] : [])));
  const tickets = new Set(mine.flatMap((i) => (i.ticket ? [i.ticket] : [])));
  const prs = new Set(mine.flatMap((i) => (i.pr ? [prId(i.pr)] : [])));

  const runsAtWork = (d.working ?? []).filter((w) => !w.waiting_on_you && !runs.has(w.run_id) && !(w.ticket && tickets.has(w.ticket)));
  const runPrs = new Set(runsAtWork.flatMap((w) => (w.pr ? [`${w.repo}#${w.pr.number}`] : [])));
  const waiting: WaitingItem[] = [];
  const onCoderHelm: WaitingItem[] = [];
  for (const w of moves.waiting) {
    if (w.pr && prs.has(prId(w.pr))) continue;
    if (w.next?.turn === "coderhelm") {
      // The run that has it already says so.
      if (!(w.pr && runPrs.has(prId(w.pr)))) onCoderHelm.push(w);
    } else waiting.push(w);
  }
  return {
    next: moves.next,
    yours,
    bundles,
    waiting,
    summaries: d.waiting_summary ?? [],
    working: [...runsAtWork.map((work) => ({ kind: "run" as const, work })), ...onCoderHelm.map((item) => ({ kind: "pr" as const, item }))],
    count: (moves.next ? 1 + moves.next.move.more.length : 0) + yours.reduce((n, r) => n + 1 + r.move.more.length, 0) + bundles.length,
  };
}

/** The sentence under the page's title: only the parts that aren't zero. */
export function statusWords(t: Turns): string {
  const parts: string[] = [];
  parts.push(t.count ? `${t.count} ${t.count === 1 ? "thing needs" : "things need"} you` : "Nothing needs you");
  const w = t.waiting.length;
  if (w) parts.push(`${w} ${w === 1 ? "waits" : "wait"} on others`);
  const c = t.working.length;
  if (c) parts.push(`CoderHelm is working on ${c}`);
  return `${parts.join(" · ")}.`;
}

/** How many things need you: the page's own number, for the side menu. */
export function countTurns(d: ForYou): number {
  return arrangeTurns(d, arrangeMoves(d)).count;
}
