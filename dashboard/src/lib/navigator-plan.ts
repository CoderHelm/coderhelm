// What the Navigator page says and in which order, worked out from the
// server's answer: is the sprint on track, what needs a decision first, what
// can start next, and which tickets a filter holds. Pure, so the page only draws.

import { endDay, toMs, waitingOn, type CourseData, type CourseItem, type CourseSuggestion, type Stuck } from "./navigator";
import { isWorkday, workdaysBetween } from "./workdays";

// ── The sprint's days ──────────────────────────────────────────────────

/**
 * The sprint's working days: how many it has and how many are left. Today is
 * one of the days left until it is over. The server's own count wins, so every
 * page shows the same one. Null when the dates are unknown or the sprint
 * hasn't started.
 */
export function sprintDays(d: Pick<CourseData, "sprint" | "forecast">, now = Date.now()): { total: number; left: number; ended: boolean } | null {
  const a = d.sprint?.start ? Date.parse(d.sprint.start) : NaN;
  const b = d.sprint?.end ? Date.parse(d.sprint.end) : NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || now < a) return null;
  const ended = now > b;
  const { workdays_left: left, workdays_total: total } = d.forecast;
  if (left != null && total) return { total, left: ended ? 0 : Math.min(left, total), ended };
  const all = workdaysBetween(a, b);
  return all ? { total: all, left: ended ? 0 : workdaysBetween(now, b), ended } : null;
}

/** "3 of 9 left, today included". */
export function daysWords(days: { total: number; left: number; ended: boolean }, now = Date.now()): string {
  if (days.ended) return `all ${days.total} gone`;
  if (days.left === 0) return `none of ${days.total} left`;
  return `${days.left} of ${days.total} left${isWorkday(new Date(now)) ? ", today included" : ""}`;
}

// ── Is it on track ─────────────────────────────────────────────────────

export interface Verdict {
  state: "risk" | "ok" | "early" | "ended" | "flow";
  /** The answer, in one sentence. */
  say: string;
  /** Only when there is no forecast to show: why, in one quiet sentence. */
  why: string | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whether "done" can be said: until the sprint's finished tickets were read from Jira, no number is an answer. */
export const doneKnown = (f: CourseData["forecast"]) => f.done != null && f.done_read !== false;

export function verdictOf(d: CourseData, now = Date.now()): Verdict {
  const f = d.forecast;
  const total = f.total;
  if (d.board.kind === "kanban") {
    const age = f.wip_age;
    const bits = [
      age?.median_days != null ? `Work in progress is usually ${plural(age.median_days, "day")} old` : "",
      age?.oldest ? `the oldest, ${age.oldest.key}, is ${plural(age.oldest.days, "day")} old` : "",
    ].filter(Boolean);
    const why = bits.join("; ");
    return {
      state: "flow",
      say: f.throughput ? `${f.throughput.done} finished in the last ${f.throughput.days} days.` : "How much finished lately isn’t known yet.",
      why: why ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : "How old work in progress is isn’t known yet.",
    };
  }
  const days = sprintDays(d, now);
  const by = endDay(d.sprint);
  const mine = d.view === "mine";
  const done = f.done;
  const of = mine ? `your ${total}` : `${total}`;
  if (days?.ended) {
    return { state: "ended", say: done == null || !doneKnown(f) ? `This sprint ended ${by}.` : `${done} of ${of} finished. The sprint ended ${by}.`, why: null };
  }
  if (f.likely_done == null) {
    if (!doneKnown(f)) {
      return { state: "early", say: `${mine ? "Your " : ""}${plural(total, "ticket")} ${total === 1 ? "is" : "are"} still open.`, why: f.basis || "Done tickets aren\u2019t counted yet, so there is no forecast." };
    }
    const tail = (f.basis ?? "").replace(/^Not enough history to forecast yet:\s*/i, "").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
    return {
      state: "early",
      say: done ? `${done} of ${of} tickets done.` : `${mine ? "Your " : ""}${plural(total, "ticket")}, none done yet.`,
      why: `There isn\u2019t enough history to forecast yet${tail ? `: ${tail.replace(/\.$/, "")}` : ""}.`,
    };
  }
  const likely = f.likely_done;
  const end = by ? ` by ${by}` : "";
  if (likely >= total) {
    const all = total === 1 ? (mine ? "Your ticket is" : "The one ticket is") : mine ? `All ${total} of your tickets are` : `All ${total} tickets are`;
    return { state: "ok", say: `${all} likely done${end}.`, why: null };
  }
  return { state: "risk", say: `Likely ${likely} of ${of} tickets done${end}.`, why: null };
}

/** The sentence under the headline: what is very likely, as a count of past sprints, and how often all of it finished. */
export function sureOf(d: CourseData): string | null {
  const f = d.forecast;
  const p = f.pace;
  if (f.likely_done == null || !p) return null;
  const whose = p.yours && p.source !== "team_share" ? "your" : "the team\u2019s";
  const a = p.at_least;
  if (!a) return f.range && f.range.low < f.range.high ? `Anywhere from ${f.range.low} to ${f.range.high}.` : null;
  const last = `${whose} last ${plural(a.of, "sprint")}`;
  const allIn = p.all_in ?? null;
  // Everything open finished in all but the fewest: that is the sentence.
  if (a.done >= f.total && allIn != null) return `${allIn === a.of ? "All" : allIn} of ${last} went on to finish everything from this point.`;
  const all = allIn == null || f.likely_done >= f.total ? "" : ` ${allIn === 0 ? "None" : allIn} of them finished everything.`;
  if (a.done >= f.likely_done) return `${a.sprints === a.of ? "All" : a.sprints} of ${last} did at least that well from this point.${all}`;
  return `At least ${a.done} is very likely: ${a.sprints} of ${last} did that well from this point.${all}`;
}

/** One line when most finishes come late in a sprint, from the counts themselves. */
export function latePatternOf(d: CourseData): string | null {
  const p = d.forecast.pace;
  const h = p?.halves;
  if (!h?.mostly_second || d.forecast.likely_done == null) return null;
  const twoWeeks = (d.forecast.workdays_total ?? d.forecast.curve?.days.length) === 10;
  const who = p?.yours && p.source !== "team_share" ? "You finish" : "The team finishes";
  return `${who} most tickets in the ${twoWeeks ? "second week" : "second half of a sprint"}: ${h.second} of ${h.all} in those sprints.`;
}

// ── Filters ────────────────────────────────────────────────────────────

export type Show = "stuck" | "late" | "noplan" | "coderhelm" | "added" | "ready" | "needs_plan" | "needs_decision" | "too_big";

export interface Filter {
  key: Show;
  label: string;
  /** The tickets it holds; null when that isn't known. */
  keys: Set<string> | null;
  /** Not a chip of its own: the readiness summary line is its control. */
  hidden?: boolean;
}

/** The tickets with no plan, of those on the page; null when the server didn't say. */
export const noPlanOf = (d: CourseData): Set<string> | null => (d.unplanned ? new Set(d.unplanned.filter((k) => d.items.some((i) => i.key === k))) : null);

/** For you's own words for a ticket CoderHelm leaves to people. */
export const forPersonWords = (mine: boolean) => (mine ? "Better for you" : "Better for a person");

/** Every set the page counts, from one place, so a number and its list always agree. */
export function filtersOf(d: CourseData): Filter[] {
  const here = new Set(d.items.map((i) => i.key));
  const only = (keys: string[]) => new Set(keys.filter((k) => here.has(k)));
  const forecastKnown = d.board.kind === "kanban" || d.forecast.likely_done != null;
  const added = d.forecast.added;
  return [
    { key: "stuck", label: "Stuck", keys: only(d.stuck.map((s) => s.key)) },
    { key: "late", label: d.board.kind === "kanban" ? "At risk" : "Likely late", keys: forecastKnown ? only(d.forecast.at_risk.map((r) => r.key)) : null },
    { key: "noplan", label: "No plan yet", keys: noPlanOf(d) },
    { key: "coderhelm", label: "With CoderHelm", keys: new Set(d.items.filter((i) => i.assignee.kind === "coderhelm").map((i) => i.key)) },
    ...(added ? [{ key: "added" as const, label: "Added late", keys: only(added.keys ?? []) }] : []),
  ];
}

// ── Columns ────────────────────────────────────────────────────────────

export type GroupKey = "not_started" | "in_progress" | "in_review" | "done" | "other";

const GROUPS: { key: GroupKey; label: string; dot: string; stages: string[] }[] = [
  { key: "not_started", label: "Not started", dot: "bg-neutral-solid", stages: ["to_plan", "ready"] },
  { key: "in_progress", label: "In progress", dot: "bg-chart-5", stages: ["building"] },
  { key: "in_review", label: "In review", dot: "bg-chart-3", stages: ["in_review"] },
  { key: "done", label: "Done", dot: "bg-done-solid", stages: ["merged", "deployed", "done"] },
];

export interface Group {
  key: GroupKey;
  label: string;
  dot: string;
  items: CourseItem[];
  /** The finished tickets weren't read: the group's count isn't known. */
  unread?: boolean;
}

export function groupsOf(items: CourseItem[], doneRead = true): Group[] {
  const out: Group[] = GROUPS.map((g) => ({ ...g, items: items.filter((i) => g.stages.includes(i.stage)), unread: g.key === "done" && !doneRead }));
  // A stage this dashboard doesn't know yet still shows its tickets.
  const rest = items.filter((i) => !GROUPS.some((g) => g.stages.includes(i.stage)));
  return rest.length ? [...out, { key: "other" as const, label: "Other", dot: "bg-neutral-solid", items: rest }] : out;
}

// ── What needs a decision ──────────────────────────────────────────────

/** Another reason about the same ticket, held on its one row. */
export interface Also {
  label: string;
  text: string;
  /** Its own action, in the row's menu. */
  s?: CourseSuggestion;
}

/** Whether a ticket is ready for work, as the readiness answer says (lib/readiness.ts). */
export interface RowVerdict {
  verdict: "ready" | "needs_plan" | "needs_decision" | "too_big" | null;
  reasons: { text: string }[];
}

export type Decision =
  | { id: string; type: "stuck"; st: Stuck; item: CourseItem | undefined; s: CourseSuggestion | undefined; also?: Also[] }
  | { id: string; type: "suggestion"; s: CourseSuggestion; also?: Also[]; ready?: RowVerdict }
  | { id: string; type: "plan"; count: number; total: number; forPeople: number; s: CourseSuggestion | undefined }
  /** Give the tickets CoderHelm recommends (lib/give-all.ts): opens the list first. */
  | { id: string; type: "give_all"; count: number; s?: undefined };

/** Most urgent first: what a person holds up, then what is broken, then what only waits. */
const STUCK_ORDER = ["needs_input", "checks_red", "merge_queue_failed", "run_stalled", "review_waiting", "approved_unmerged", "no_activity", "blocked_chain", "chain_at_risk"];
const stuckRank = (kind: string) => {
  const i = STUCK_ORDER.indexOf(kind);
  return i < 0 ? STUCK_ORDER.length : i;
};

/** Stuck work, the tickets with no plan, and CoderHelm's other suggestions, as one ranked list. */
export function decisionsOf(d: CourseData): Decision[] {
  const byKey = new Map(d.items.map((i) => [i.key, i]));
  const used = new Set<string>();
  const stuck: Decision[] = [...d.stuck]
    .sort((a, b) => stuckRank(a.kind) - stuckRank(b.kind) || (toMs(a.since) || Infinity) - (toMs(b.since) || Infinity))
    .map((st) => {
      const s = d.suggestions.find((x) => x.id === st.suggestion_id) ?? d.suggestions.find((x) => x.kind === "stuck" && x.keys.includes(st.key));
      if (s) used.add(s.id);
      return { id: `stuck:${st.key}:${st.kind}`, type: "stuck" as const, st, item: byKey.get(st.key), s };
    });
  // Counted from the page's own tickets, so on Mine it is yours and agrees with the filter.
  const count = noPlanOf(d)?.size ?? 0;
  const plan: Decision[] = count > 0 ? [{ id: "plan", type: "plan", count, total: d.items.length, forPeople: d.items.filter((i) => i.for_person).length, s: d.suggestions.find((x) => x.kind === "plan_more") }] : [];
  // The no-plan row carries the plan suggestion's action, so it is not a row of its own.
  const rest = d.suggestions.filter((s) => !used.has(s.id) && !(count > 0 && s.kind === "plan_more")).map((s) => ({ id: s.id, type: "suggestion" as const, s }));
  return [...stuck, ...rest.filter((r) => r.s.kind === "unblock"), ...plan, ...rest.filter((r) => r.s.kind !== "unblock")];
}

/** The ticket a row is about, when it is about one. */
function rowKey(r: Decision): string | null {
  if (r.type === "stuck") return r.st.key;
  if (r.type === "suggestion" && r.s.keys.length === 1) return r.s.keys[0];
  return null;
}

/**
 * One row per ticket: a second reason about the same ticket joins the first
 * row (its badge and words, and its action in the row's menu). And a ticket
 * that readiness says isn't ready is never offered as "CoderHelm can do it":
 * that row carries the verdict instead.
 */
export function oneRowPerTicket(rows: Decision[], ready?: Map<string, RowVerdict>, label?: (r: Decision) => string): Decision[] {
  const out: Decision[] = [];
  const at = new Map<string, number>();
  for (const r0 of rows) {
    let r = r0;
    const key = rowKey(r);
    if (r.type === "suggestion" && r.s.kind === "give_to_coderhelm" && key) {
      const v = ready?.get(key);
      if (v?.verdict && v.verdict !== "ready") r = { ...r, ready: v };
    }
    if (key && at.has(key)) {
      const first = out[at.get(key)!];
      if (first.type === "stuck" || first.type === "suggestion") {
        const text = r.type === "stuck" ? r.st.reason : r.type === "suggestion" ? r.s.why : "";
        first.also = [...(first.also ?? []), { label: label ? label(r) : "", text, s: r.type === "suggestion" ? r.s : r.type === "stuck" ? r.s : undefined }];
        continue;
      }
    }
    if (key) at.set(key, out.length);
    out.push(r.type === "stuck" || r.type === "suggestion" ? { ...r, also: r.also ? [...r.also] : undefined } : r);
  }
  return out;
}

// ── What can start next ────────────────────────────────────────────────

export interface Next {
  item: CourseItem;
  why: string;
}

/** Tickets that haven't started, in the order of work, each with why it is there. */
export function startNext(d: CourseData): Next[] {
  const open = new Map(d.items.filter((i) => i.stage === "to_plan" || i.stage === "ready").map((i) => [i.key, i]));
  const noplan = noPlanOf(d);
  const out: Next[] = [];
  const add = (i: CourseItem, ordered: boolean) => {
    open.delete(i.key);
    const wait = waitingOn(i);
    out.push({
      item: i,
      why: wait ? wait.text : i.for_person ? `${forPersonWords(d.view === "mine")}.` : noplan?.has(i.key) ? "Needs a plan first." : ordered ? "Can start now." : "Nothing blocks it.",
    });
  };
  for (const [n, w] of d.waves.entries()) for (const k of w.keys) {
    const i = open.get(k);
    if (i) add(i, n === 0);
  }
  for (const i of [...open.values()]) add(i, false);
  // What can start comes before what waits or needs a plan; the order of work holds inside each.
  const rank = (x: Next) => (waitingOn(x.item) ? 2 : x.why.startsWith("Needs a plan") ? 1 : 0);
  return out.map((x, n) => ({ x, n })).sort((a, b) => rank(a.x) - rank(b.x) || a.n - b.n).map(({ x }) => x);
}
