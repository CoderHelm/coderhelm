// For you by whose turn it is: the one thing to do next, then what else is
// yours now, what waits on someone else, and what CoderHelm is doing.
//
// The server orders the page (GET /api/foryou `next`, `groups`, `counts`),
// with the same code the MCP server's for_you tool answers with, so an app
// asking "what should I do next" hears what the page shows. The page shows
// that order. Its own (arrangeMoves, then arrangeTurns below) is kept for an
// older server, and for the moments the page knows more than the server's
// answer: a row it just put away, a card it holds in place under the pointer,
// or rows read after the answer.
//
// Each thing shows once. A row that is yours is never repeated under
// Waiting on others or With CoderHelm, and many findings of one kind
// become one row that opens the page made for them.

import type { NeedItem, WaitingItem, WaitingSummary, Work, ForYou, ServerOrder } from "@/lib/foryou";
import { arrangeMoves, GROUP_TITLE, type Move, type MoveGroupId, type Moves } from "@/lib/foryou-moves";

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
  if (c) parts.push(`${c} with CoderHelm`);
  return `${parts.join(" · ")}.`;
}

/** How many things need you: the page's own number, for the side menu. */
export function countTurns(d: ForYou): number {
  return usable(d, {}) ? (d.order as ServerOrder).counts.needs : arrangeTurns(d, arrangeMoves(d)).count;
}

const ORDER: MoveGroupId[] = ["answer", "unblock", "fix", "reviews", "security"];

type Opts = { hidden?: Set<string>; keep?: string | null; now?: number };

/** Every key the server's order shows, for checking it against what the page just put away. */
function keysOf(o: ServerOrder): string[] {
  const out: string[] = [];
  const row = (r: { item: NeedItem; more: NeedItem[] }) => out.push(r.item.key, ...r.more.map((m) => m.key));
  if (o.next) row(o.next);
  for (const g of o.groups) {
    if (g.key === "yours") {
      g.items.forEach(row);
      g.bundles.forEach((b) => out.push(...b.keys));
    } else if (g.key === "waiting") out.push(...g.items.map((w) => w.key));
  }
  for (const f of o.folded) out.push(...(f.items ?? []).map((i) => i.key), ...(f.stale ?? []).map((i) => i.key));
  return out;
}

/** The server's order fits what the page shows: nothing put away since, no card held, nothing read after it. */
function usable(d: ForYou, opts: Opts): boolean {
  const o = d.order;
  if (!o || d.fallback || (d.extra_rows ?? 0) > 0) return false;
  const keys = keysOf(o);
  if (opts.hidden?.size && keys.some((k) => opts.hidden?.has(k))) return false;
  // A card held first while it is still there: the page keeps it in place.
  if (opts.keep && opts.keep !== o.next?.item.key && keys.includes(opts.keep)) return false;
  return true;
}

/** The server's order as the page's own shapes. */
function fromServer(d: ForYou, o: ServerOrder): { moves: Moves; turns: Turns } {
  const yours = o.groups.find((g) => g.key === "yours") as Extract<ServerOrder["groups"][number], { key: "yours" }> | undefined;
  const waiting = o.groups.find((g) => g.key === "waiting") as Extract<ServerOrder["groups"][number], { key: "waiting" }> | undefined;
  const working = o.groups.find((g) => g.key === "working") as Extract<ServerOrder["groups"][number], { key: "working" }> | undefined;
  const all = new Map<string, NeedItem>();
  for (const l of [d.needs.fix ?? [], d.needs.asks, d.needs.returned, d.needs.reviews]) for (const i of l) if (!all.has(i.key)) all.set(i.key, i);
  const bundles: Bundle[] = (yours?.bundles ?? []).map((b) => ({ ...b, items: b.keys.flatMap((k) => (all.has(k) ? [all.get(k) as NeedItem] : [])) }));
  const rows: YourRow[] = (yours?.items ?? []).map((r) => ({ move: { item: r.item, more: r.more ?? [] }, group: r.group }));
  const next: Moves["next"] = o.next ? { move: { item: o.next.item, more: o.next.more ?? [] }, group: o.next.group, reason: o.next.why } : null;
  const fold = (k: string) => o.folded.find((f) => f.key === k);
  const groups = ORDER.map((id) => ({
    id,
    title: GROUP_TITLE[id],
    items: [...rows.filter((r) => r.group === id).map((r) => r.move), ...(id === "security" ? bundles.flatMap((b) => b.items.map((item) => ({ item, more: [] }))) : [])],
  })).filter((g) => g.items.length > 0);
  const moves: Moves = {
    next,
    groups,
    suggested: fold("suggested")?.items ?? [],
    count: o.counts.needs,
    stale: fold("later")?.stale ?? [],
    waiting: waiting?.items ?? [],
    later: d.later,
  };
  const turns: Turns = {
    next,
    yours: rows,
    bundles,
    waiting: waiting?.items ?? [],
    summaries: waiting?.summaries ?? [],
    working: working?.items ?? [],
    count: o.counts.needs,
  };
  return { moves, turns };
}

/**
 * The page's rows and groups: the server's order when it fits what the page
 * shows (see `usable`), else the page's own. `named` fills in a stuck
 * ticket's title for the page's own order (the server's has it already).
 */
export function arrangeForYou(d: ForYou, opts: Opts = {}, named: (d: ForYou) => ForYou = (x) => x): { moves: Moves; turns: Turns; server: boolean } {
  if (usable(d, opts)) {
    const later = opts.hidden?.size ? d.later.filter((l) => !opts.hidden?.has(l.key)) : d.later;
    const r = fromServer({ ...d, later }, d.order as ServerOrder);
    return { ...r, server: true };
  }
  const moves = arrangeMoves(named(d), opts);
  return { moves, turns: arrangeTurns(d, moves), server: false };
}
