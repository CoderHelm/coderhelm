// What is your move, in the order the page and the side menu both use: one
// list, so the sentence at the top, the groups under it and the number beside
// For you always count the same things.
//
// Ranking: a broken main or deploy stops everyone, so it is first; then what
// CoderHelm has stopped on until you answer; then your own pull requests sent
// back to you; then reviews, oldest first; then a security finding to decide.

import type { ForYou, LaterItem, NeedItem, WaitingItem } from "@/lib/foryou";

export type MoveGroupId = "answer" | "unblock" | "fix" | "reviews" | "security";

export interface MoveGroup {
  id: MoveGroupId;
  title: string;
  items: Move[];
}

/** One row: the item, and the copies of it one answer covers. */
export interface Move {
  item: NeedItem;
  more: NeedItem[];
}

export interface Moves {
  /** The one thing to do first, and why it is first. */
  next: { move: Move; group: MoveGroupId; reason: string } | null;
  /** Everything after it, in a fixed order; an empty group is left out. */
  groups: MoveGroup[];
  /** Pull requests nobody asked you to review: tagged, never counted. */
  suggested: NeedItem[];
  /** Everything that is your move, `next` included, suggestions left out. */
  count: number;
  /** Idle for over STALE_DAYS: folded away, never counted. */
  stale: NeedItem[];
  /** Your pull requests where someone else has the turn. */
  waiting: WaitingItem[];
  later: LaterItem[];
}

export const GROUP_TITLE: Record<MoveGroupId, string> = {
  answer: "Answer CoderHelm",
  unblock: "Get things moving again",
  fix: "Finish your pull requests",
  reviews: "Review for others",
  security: "Decide on a security finding",
};

const ORDER: MoveGroupId[] = ["answer", "unblock", "fix", "reviews", "security"];

/** Past this many days without a move, a row is old, probably abandoned. */
export const STALE_DAYS = 30;

/** Kinds only a team admin is sent; shown only when the item says so. */
const ADMIN_KINDS = new Set(["update_held", "merge_blocked"]);

/** A broken main or deploy holds up everyone, not just you. */
const BROKEN_KINDS = new Set(["main_red", "deploy_failed"]);

function isStale(since: string | null | undefined, now: number): boolean {
  const t = since ? Date.parse(since) : NaN;
  return Number.isFinite(t) && now - t > STALE_DAYS * 86_400_000;
}

/** Oldest first; a row with no date goes last and keeps its place among the others. */
function oldestFirst(a: NeedItem, b: NeedItem): number {
  const at = a.since ? Date.parse(a.since) : NaN;
  const bt = b.since ? Date.parse(b.since) : NaN;
  return (Number.isFinite(at) ? at : Infinity) - (Number.isFinite(bt) ? bt : Infinity) || 0;
}

/** Rows that are copies of one thing (same kind and title): the first stands for them. */
function alike(items: NeedItem[]): Move[] {
  const out: Move[] = [];
  const byTitle = new Map<string, Move>();
  for (const i of items) {
    // A title that isn't text draws (and fails) in its own row, never here.
    const k = `${i.kind}|${typeof i.title === "string" ? i.title.trim().toLowerCase() : i.key}`;
    const g = byTitle.get(k);
    if (g) g.more.push(i);
    else {
      const n: Move = { item: i, more: [] };
      byTitle.set(k, n);
      out.push(n);
    }
  }
  return out;
}

/**
 * A run CoderHelm paused until you answer is always your move. The server
 * decides who to ask and who owns a run separately, so one can be paused on you
 * with no row of its own: it gets one here. A snoozed one stays snoozed.
 */
function pausedRuns(d: ForYou): NeedItem[] {
  const listed = new Set([...(d.needs.fix ?? []), ...d.needs.returned, ...d.needs.asks].flatMap((i) => (i.run_id ? [i.run_id] : [])));
  const snoozed = new Set(d.later.map((l) => l.key));
  return d.working
    .filter((w) => w.waiting_on_you && !listed.has(w.run_id) && !snoozed.has(`run:${w.run_id}`))
    .map((w) => ({
      key: `run:${w.run_id}`,
      group: "asks",
      kind: "wait",
      label: "Paused",
      where: [w.ticket, w.repo].filter(Boolean).join(" \u00b7 "),
      title: w.title,
      why: "CoderHelm has paused this run until you answer.",
      since: null,
      who: null,
      by_coderhelm: true,
      action: { label: "Answer", href: `/foryou/answer?run=${encodeURIComponent(w.run_id)}` },
      href: w.href,
      run_id: w.run_id,
      ticket: w.ticket,
    }));
}

const single = (items: NeedItem[]): Move[] => items.map((item) => ({ item, more: [] }));

function reasonFor(group: MoveGroupId, item: NeedItem): string {
  if (BROKEN_KINDS.has(item.kind)) return "First because it holds up everyone";
  if (item.first) return item.first;
  if (group === "answer") {
    // A question or a call to allow stops a run until it is answered; the rest asks nothing.
    if (item.kind === "wait" || item.kind === "approval" || item.kind.includes("question")) return "First because CoderHelm has stopped until you answer";
    return item.kind === "plan" ? "First because the plan waits for you" : "First because it can't go on without you";
  }
  if (group === "unblock") return "First because work has stopped on it";
  if (item.kind === "draft") return "First because nothing else is waiting on you";
  if (group === "fix") return "First because it is your own work and it waits on you";
  if (group === "reviews") return "First because it has waited on you the longest";
  return "First because nothing else is waiting on you";
}

/**
 * The page's rows from what the server sent. Each thing is in one place only.
 * `hidden`: keys the person just snoozed or finished. `keep`: the key that was
 * first a moment ago; it stays first while it is still there, so a row that
 * arrives late never swaps the card under the person's pointer.
 */
export function arrangeMoves(d: ForYou, opts: { hidden?: Set<string>; keep?: string | null; now?: number } = {}): Moves {
  const now = opts.now ?? Date.now();
  const seen = new Set<string>();
  const once = (i: { key: string; pr?: { repo: string; number: number } | null }) => {
    const ids = [i.key, i.pr ? `pr:${i.pr.repo}#${i.pr.number}` : ""].filter(Boolean);
    if (ids.some((x) => seen.has(x))) return false;
    ids.forEach((x) => seen.add(x));
    return true;
  };
  const visible = (i: { key: string }) => !opts.hidden?.has(i.key);
  const pick = (l: NeedItem[] | undefined) => (l ?? []).filter((i) => !ADMIN_KINDS.has(i.kind) || i.admin === true).filter(once).filter(visible);

  const fix = pick(d.needs.fix);
  const reviews = pick(d.needs.reviews);
  const suggested = pick(d.needs.suggested_reviews);
  const returned = pick(d.needs.returned);
  const asks = pick([...d.needs.asks, ...pausedRuns(d)]);
  const security = (i: NeedItem) => i.kind.startsWith("security");

  const stale: NeedItem[] = [];
  const fresh = (l: NeedItem[]) =>
    l.filter((i) => {
      const old = isStale(i.since, now);
      if (old) stale.push(i);
      return !old;
    });
  const rows: Record<MoveGroupId, Move[]> = {
    answer: alike(fresh(asks.filter((i) => !security(i)))),
    unblock: single(fresh(fix.filter((i) => !security(i)))),
    // A draft waits on nobody: it comes after everything that does.
    fix: single(fresh(returned).sort((a, b) => Number(a.kind === "draft") - Number(b.kind === "draft"))),
    reviews: single(fresh(reviews).sort(oldestFirst)),
    security: alike(fresh([...fix, ...asks].filter(security))),
  };
  const count = ORDER.reduce((n, g) => n + rows[g].reduce((m, r) => m + 1 + r.more.length, 0), 0);

  let next: Moves["next"] = null;
  const take = (group: MoveGroupId, at: number) => {
    const [move] = rows[group].splice(at, 1);
    next = { move, group, reason: reasonFor(group, move.item) };
  };
  const kept = opts.keep ? ORDER.map((g) => [g, rows[g].findIndex((m) => m.item.key === opts.keep)] as const).find(([, at]) => at >= 0) : undefined;
  const broken = rows.unblock.findIndex((m) => BROKEN_KINDS.has(m.item.kind));
  if (kept) take(kept[0], kept[1]);
  else if (broken >= 0) take("unblock", broken);
  else {
    const g = ORDER.find((k) => rows[k].some((m) => m.item.kind !== "draft")) ?? ORDER.find((k) => rows[k].length > 0);
    if (g) take(g, 0);
  }
  return {
    next,
    groups: ORDER.filter((id) => rows[id].length > 0).map((id) => ({ id, title: GROUP_TITLE[id], items: rows[id] })),
    suggested,
    count,
    stale,
    waiting: d.waiting.filter(once).filter(visible),
    later: d.later.filter(visible),
  };
}

/** How many things are your move: the page's own number, for the side menu. */
export function countMoves(d: ForYou): number {
  return arrangeMoves(d).count;
}

const ASKS = /^CoderHelm asks:\s*/;
/** Says only what the group, the tag and the button already say. */
const SAID_ALREADY = /^A plan waits for your OK\.?$/i;

/**
 * The reason, said to the person reading it. The server writes it for everyone
 * who sees the pull request, so it names its author; here the author is you.
 * The files it lists are the line under it, so the sentence only counts them.
 */
function toYou(item: NeedItem): string {
  const why = item.why ?? "";
  if (item.kind === "draft") return "Still a draft. Mark it ready for review when it is.";
  if (item.kind === "needs_reviewer") return why.replace(/ and nobody is asked to review: .*$/, ", and nobody is asked to review it yet.");
  if (item.kind === "ready_to_merge") return why.replace(/ Merging it is left to a person on this repository\.$/, " Merge it when you are ready.");
  const n = item.files?.length ?? 0;
  return n ? why.replace(/^(It conflicts with \S+) in .+?(?= and \d+ more\. |\. (?=Merge ))( and \d+ more)?\. /, `$1 in ${n === 1 ? "one file" : `${n} files`}. `) : why;
}

/** A row's headline and its second line: a question leads with what is asked, the ticket under it. */
export function headline(item: NeedItem): { title: string; detail: string } {
  if (item.kind === "question" && ASKS.test(item.why ?? "")) {
    const ask = item.why.replace(ASKS, "").trim();
    if (ask && ask.length <= 220) return { title: ask.charAt(0).toUpperCase() + ask.slice(1), detail: item.title };
  }
  const why = toYou(item);
  return { title: item.title, detail: SAID_ALREADY.test(why) ? "" : why.replace(ASKS, "") };
}
