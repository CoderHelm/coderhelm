// Navigator: CoderHelm as the team's project manager. The page reads one answer,
// GET /api/navigator, for the team's Jira board (a sprint, or a kanban flow):
// every ticket with where it is, the order rules between tickets, the waves
// they make, what CoderHelm suggests and what is stuck. These are the types of
// that answer and the words the page builds from it. Nothing here guesses: a
// field the server leaves out is unknown, and the page says so.

import type { RunPlace } from "./run-place";
import { waited } from "./foryou";

/** Where a ticket is, derived on the server from its runs, plan and pull requests. */
export type Stage = "to_plan" | "ready" | "building" | "in_review" | "merged" | "deployed" | "done";

export interface Evidence {
  text: string;
  repo?: string | null;
  path?: string | null;
  line?: number | null;
}

export type RuleKind = "start_after" | "deploy_after" | "parallel_with" | "after_sprint_out";
export type Condition = "merged" | "on_staging" | "in_production";
/** `plan` is a task of a split plan and `change_wait` a change a run found it needs: CoderHelm keeps both itself. */
export type RuleSource = "person" | "coderhelm_suggested" | "jira_link" | "plan" | "change_wait";

export interface Rule {
  id: string;
  subject_key: string;
  kind: RuleKind;
  object_key?: string | null;
  condition?: Condition | null;
  source: RuleSource;
  evidence: Evidence[];
  created_by?: string | null;
  /** An ISO time, or unix seconds. */
  created_at?: string | number | null;
  /** What happened to the Jira "blocks" link, on the answer to adding a rule (older servers send none). */
  jira?: { written: boolean; note?: string | null } | null;
  /** On the answer to adding a rule: what it did, and whether it reaches a run already at work (older servers send none). */
  message?: string | null;
}

export interface Assignee {
  kind: "coderhelm" | "person" | "nobody";
  name?: string | null;
}

/** Where a ticket's merged change is, for one environment. */
export interface DeployFact {
  state: "deployed" | "not_deployed" | "failed" | "unknown";
  /** Why it isn't known. */
  reason?: string | null;
}

/** One thing a ticket waits on, met or not. */
export interface WaitsOn {
  rule_id: string;
  text: string;
  met: boolean;
  /** CoderHelm holds the ticket's start for it (older servers send none). */
  holds_start?: boolean;
  /** To follow "Waiting for": "ACME-9 to merge" (older servers send none). */
  waits_for?: string;
  /** Why CoderHelm can't tell whether it is met. */
  unknown_reason?: string | null;
}

export interface CourseItem {
  key: string;
  title: string;
  url?: string | null;
  jira_status: string;
  stage: Stage;
  assignee: Assignee;
  run?: { id: string; state: string; step?: number | null; steps_total?: number | null } | null;
  /** Local runs where its run runs, a person's machine or the cloud. */
  runs_on?: { executor: "local" | "cloud"; machine_name?: string | null; person_name?: string | null; task?: number | null; of?: number | null; offline?: boolean } | null;
  /** The same, in the viewer's own terms ("your Mac"); an older server sends none. */
  place?: RunPlace | null;
  /** `state` is open, draft, merged or closed; `review` none, requested, approved or changes_requested; `checks` none, pending, passing or failing. */
  pr?: { number: number; repo: string; state: string; review?: string | null; checks?: string | null; url?: string | null } | null;
  /** Deploy state per environment ("staging", "production"). */
  deploy?: Record<string, DeployFact> | null;
  waits_on: WaitsOn[];
  status_line: string;
  /** Why a person should do it, by the same rule as For you ("Security work is a judgment call."). Such a ticket is not in `unplanned`. */
  for_person?: string | null;
  /** What the app map says the ticket touches ("Checkout journey", "Orders API"). */
  touches?: string[] | null;
}

/** Where the ticket's run runs. An older server sends only the machine or the cloud, without the person looking. */
export function itemPlace(i: Pick<CourseItem, "place" | "runs_on">): RunPlace | null {
  if (i.place !== undefined) return i.place;
  const r = i.runs_on;
  return r ? { place: r.executor, step: "coding", person_name: r.person_name ?? "", waits: r.executor === "local" && !!r.offline } : null;
}

export interface Wave {
  label: string;
  why: string;
  keys: string[];
}

export interface Action {
  kind: string;
  label: string;
  payload?: Record<string, unknown> | null;
}

export type SuggestionKind = "give_to_coderhelm" | "plan_more" | "unblock" | "order" | "parallel" | "stuck" | "move_out";

export interface CourseSuggestion {
  id: string;
  kind: SuggestionKind | string;
  text: string;
  why: string;
  evidence: Evidence[];
  action: Action;
  keys: string[];
}

export interface Stuck {
  key: string;
  kind: string;
  /** An ISO time, or unix seconds. */
  since: string | number;
  reason: string;
  action?: Action | null;
  /** The suggestion that performs `action`, when the server links them. */
  suggestion_id?: string | null;
}

export interface Forecast {
  /** Null when there is not enough history to say. */
  likely_done?: number | null;
  total: number;
  by_stage: Partial<Record<Stage, number>>;
  /** What the forecast leaves out: exactly `total - likely_done` tickets, named. Empty when the forecast covers the sprint, or when there is no forecast. */
  at_risk: { key: string; reason: string }[];
  /** Tickets already finished; null until they were read from Jira. */
  done?: number | null;
  /** Calendar days until the sprint ends (0 once it has). */
  days_left?: number;
  /** Working days until the sprint ends, today included, and how many it has in all. */
  workdays_left?: number;
  workdays_total?: number | null;
  /** False until the sprint's finished tickets were read from Jira: then neither "done" nor a forecast can be said. */
  done_read?: boolean;
  /**
   * What the forecast rests on. `past` is how many more tickets were finished in each past sprint after the point this one is at,
   * newest first: the viewer's own on Mine, the team's otherwise. Null when only the sprints' totals are known. `thin` when there
   * was too little history to forecast.
   */
  pace?: {
    state: "ok" | "thin";
    /** Whose finishes: the team's, the viewer's own from Jira or from their merged pull requests, or the team's at the viewer's part. */
    source?: "team" | "own_jira" | "own_pull_requests" | "team_share";
    sprints?: number;
    finished?: number;
    yours?: boolean;
    past?: { name: string; more: number }[] | null;
    /** Done, plus what all but the fewest of those sprints went on to finish (`sprints` of `of` reached it). Null once nothing is open. */
    at_least?: { done: number; sprints: number; of: number } | null;
    /** How many of those sprints went on to finish everything open now. */
    all_in?: number | null;
    /** Tickets open now: no sprint counts for more. */
    open?: number;
    /** How many of those sprints' finishes came in their second half, and whether that is most of them. */
    halves?: { second: number; all: number; mostly_second: boolean } | null;
  } | null;
  /**
   * The sprint day by day: the start of each working day (unix seconds), which is today, tickets done by the end of each day up
   * to today (today's is what is done now), and from today on what the past sprints went on to finish by the end of each day:
   * their average, the fewest and the most. Older servers send none.
   */
  curve?: { days: number[]; today: number; done: number[]; likely: number[] | null; low: number[] | null; high: number[] | null } | null;
  /** How the forecast was worked out, in one plain line. */
  basis?: string;
  /** Kanban boards: finished work in a window of days. */
  throughput?: { done: number; days: number } | null;
  /** Kanban boards: how long work in progress has been open. */
  wip_age?: { median_days?: number | null; oldest?: { key: string; days: number } | null } | null;
  /** `done` plus the fewest and the most any of those sprints went on to finish, of what is open now. Older servers send none. */
  range?: { low: number; high: number } | null;
  /** Tickets put in the sprint after it started, and their points. Absent when that isn't known. */
  added?: { tickets: number; points?: number | null; keys?: string[] } | null;
}

export interface CourseData {
  board: { id: string; name: string; kind: "scrum" | "kanban" };
  sprint: { id: string; name: string; start?: string | null; end?: string | null } | null;
  synced_at?: string | null;
  forecast: Forecast;
  items: CourseItem[];
  rules: Rule[];
  waves: Wave[];
  suggestions: CourseSuggestion[];
  stuck: Stuck[];
  unknowns: string[];
  /** Which view the server answered: the viewer's own work, or everyone's. Older servers send none. */
  view?: "mine" | "everyone";
  /** Tickets in the sprint for each view. */
  counts?: { mine: number; everyone: number };
  /** Every active sprint of the board, the same whichever one is chosen; `team` marks the team's own. */
  sprints?: { id: string; name: string; tickets: number; chosen: boolean; team?: boolean }[];
  /** How old the Jira read is, in seconds. */
  age_seconds?: number;
  /** A newer answer is being made behind this one: the page looks again in a moment. */
  updating?: boolean;
  /** Tickets with no plan yet, so their order is unknown (limited to the view). */
  unplanned?: string[];
  unplanned_count?: number;
  /** What Mine is built on: a linked Jira account, or none (only the viewer's pull requests). */
  mine_basis?: "linked" | "none";
  /** A Jira account the viewer's own pull requests point at, to be confirmed in For you. */
  mine_suggested?: { account_id: string; name: string; reason?: string } | null;
  /** The five best guesses for who the viewer is in Jira, with reasons. */
  mine_candidates?: { account_id: string; name: string; reason: string; score: number; confident: boolean }[];
  /** Who the viewer is linked as, when linked. */
  mine_linked_as?: { account_id: string; name: string } | null;
}

export interface BoardChoice {
  id: string;
  name: string;
  kind: "scrum" | "kanban";
  sprints?: { id: string; name: string; state?: "active" | "future" | "closed" | string }[];
}

export interface AcceptResult {
  message?: string | null;
  /** The rule an "order" suggestion added; taking it back deletes it. */
  rule?: Rule | null;
}

export interface NewRule {
  subject_key: string;
  kind: RuleKind;
  object_key?: string;
  condition?: Condition;
}

// ── Stages ─────────────────────────────────────────────────────────────

export const STAGES: { key: Stage; label: string; dot: string }[] = [
  { key: "to_plan", label: "To plan", dot: "bg-neutral-solid" },
  { key: "ready", label: "Ready", dot: "bg-fg-muted" },
  { key: "building", label: "Building", dot: "bg-chart-5" },
  { key: "in_review", label: "In review", dot: "bg-chart-3" },
  { key: "merged", label: "Merged", dot: "bg-chart-1" },
  { key: "deployed", label: "Deployed", dot: "bg-done-solid" },
  { key: "done", label: "Done in Jira", dot: "bg-done-solid" },
];

export const stageInfo = (s: string) => STAGES.find((x) => x.key === s);

/** The ticket bar's parts: the same four groups as the columns below it, so their counts agree. */
export function barParts(by: Forecast["by_stage"]): { key: string; label: string; n: number; swatch: string }[] {
  const n = (k: Stage) => by[k] ?? 0;
  return [
    { key: "done", label: "done", n: n("merged") + n("deployed") + n("done"), swatch: "bg-done-solid" },
    { key: "in_review", label: "in review", n: n("in_review"), swatch: "bg-chart-3" },
    { key: "in_progress", label: "in progress", n: n("building"), swatch: "bg-chart-5" },
    { key: "not_started", label: "not started", n: n("to_plan") + n("ready"), swatch: "bg-neutral-solid" },
  ];
}

// ── Words ──────────────────────────────────────────────────────────────

const CONDITION_WORDS: Record<Condition, string> = { merged: "merges", on_staging: "is on staging", in_production: "is in production" };

export const CONDITION_OPTIONS: { value: Condition; label: string }[] = [
  { value: "merged", label: "merges" },
  { value: "on_staging", label: "is on staging" },
  { value: "in_production", label: "is in production" },
];

export const KIND_OPTIONS: { value: RuleKind; label: string }[] = [
  { value: "start_after", label: "starts after" },
  { value: "deploy_after", label: "deploys after" },
  { value: "parallel_with", label: "runs alongside" },
  { value: "after_sprint_out", label: "runs after all sprint work is out" },
];

/**
 * A rule in words. `self` is the ticket whose panel it is shown in: its own
 * rules start with the verb ("Starts after ACME-241 merges"); a rule about
 * another ticket names that ticket and calls this one "this ticket".
 */
export function rulePhrase(r: Pick<Rule, "subject_key" | "kind" | "object_key" | "condition">, self?: string): string {
  const mine = self !== undefined && r.subject_key === self;
  const subject = mine ? "" : `${r.subject_key} `;
  const object = r.object_key ? (r.object_key === self ? "this ticket" : r.object_key) : "";
  const cond = r.condition ? ` ${CONDITION_WORDS[r.condition]}` : "";
  let words: string;
  switch (r.kind) {
    case "start_after":
      words = `starts after ${object}${cond}`;
      break;
    case "deploy_after":
      words = `deploys after ${object}${cond}`;
      break;
    case "parallel_with":
      words = `runs alongside ${object}`;
      break;
    default:
      words = "runs after all sprint work is out";
  }
  const out = `${subject}${words}`;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Where a rule came from, in a few words. */
export function sourceWords(r: Rule): string {
  if (r.source === "jira_link") return "From a Jira link";
  if (r.source === "plan") return "From the plan CoderHelm split into tickets";
  if (r.source === "change_wait") return "CoderHelm’s plan needs it";
  if (r.source === "coderhelm_suggested") return r.created_by ? `Suggested by CoderHelm, accepted by ${r.created_by}` : "Suggested by CoderHelm";
  return r.created_by ? `Added by ${r.created_by}` : "Added by a person";
}

/** An ISO time or unix seconds, as milliseconds. */
export function toMs(v: string | number | null | undefined): number {
  if (v == null || v === "") return NaN;
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(v);
  return t;
}

/**
 * An answer from a server that counted only open tickets: it says 0 done and
 * 0 likely done because it never read the finished ones. That is "not known",
 * never a zero.
 */
export function settle(answer: CourseData): CourseData {
  // The server's word for a ticket closed in Jira without a code change.
  const stage = (s: string) => (s === "done_no_code" ? "done" : s) as Stage;
  const by: Forecast["by_stage"] = {};
  for (const [k, n] of Object.entries(answer.forecast.by_stage)) by[stage(k)] = (by[stage(k)] ?? 0) + (n ?? 0);
  const d = { ...answer, items: answer.items.map((i) => ({ ...i, stage: stage(i.stage) })), forecast: { ...answer.forecast, by_stage: by }, suggestions: answer.suggestions.map(orderWords) };
  const f = d.forecast;
  if (d.board.kind !== "scrum" || f.done_read != null || f.pace || f.done || f.likely_done || !f.total) return d;
  return { ...d, forecast: { ...f, done: null, done_read: false, likely_done: null, range: null, at_risk: [], basis: undefined } };
}

/**
 * An older server puts every file of a conflict in the suggestion's title, and
 * one it read under two spellings of a repository twice. The title says the
 * two tickets and which goes first, and the files are behind Why, each once.
 */
function orderWords(s: CourseSuggestion): CourseSuggestion {
  const m = s.kind === "order" ? /^(\S+) and (\S+) both change (.+): do (\S+) first$/.exec(s.text) : null;
  if (!m) return s;
  const files = [...new Set(m[3].split(/, | and /))];
  const repo = s.evidence.find((e) => e.repo)?.repo;
  return {
    ...s,
    text: `Do ${m[4]} before ${m[4] === m[1] ? m[2] : m[1]}`,
    why: files.length === 1 ? `Both change ${files[0]}.` : `Both change the same ${files.length} files.`,
    evidence: files.map((path) => ({ text: path, path, repo: s.evidence.find((e) => e.path === path)?.repo ?? repo })),
  };
}

/** "acme/web#482" as "web#482", where the words are small and the team knows its own repositories. */
export const shortRefs = (text: string) => text.replace(/\b[\w.-]+\/([\w.-]+#\d+)/g, "$1");

/** The first sentence of a reason, without what it says in brackets: what a card has room for. */
export function inShort(text: string): string {
  const bare = shortRefs(text).replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, "");
  return /^.*?[.!?](?=\s+[A-Z@]|$)/.exec(bare)?.[0] ?? bare;
}

/** "2d 4h" since a time, or "" when it is not known. */
export function since(v: string | number | null | undefined, now = Date.now()): string {
  const t = toMs(v);
  if (!Number.isFinite(t)) return "";
  return waited(new Date(t).toISOString(), now);
}

const MONTH_DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/** "Dec 1", or "" when the time is unknown or not a time. */
function dayLabel(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-US", MONTH_DAY) : "";
}

/** "Dec 1 to Dec 12", or "" when either end is unknown. */
export function sprintDates(s: CourseData["sprint"]): string {
  const a = dayLabel(s?.start);
  const b = dayLabel(s?.end);
  return a && b ? `${a} to ${b}` : "";
}

/** "4 days left", "1 day left", "ends today", "ended", or "" when the end is unknown. */
export function daysLeft(s: CourseData["sprint"], now = Date.now()): string {
  if (!s?.end) return "";
  const end = Date.parse(s.end);
  if (!Number.isFinite(end)) return "";
  const days = Math.ceil((end - now) / 86_400_000);
  if (days < 0) return "ended";
  if (days === 0) return "ends today";
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

/** "Dec 12": the day the sprint ends, or "". */
export function endDate(s: CourseData["sprint"]): string {
  return dayLabel(s?.end);
}

/** "Fri, Dec 12": the day the sprint ends, with its weekday, or "". */
export function endDay(s: CourseData["sprint"]): string {
  const t = s?.end ? Date.parse(s.end) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
}

/** The address of a view of the board. Keeps the board and sprint; `item` opens a ticket. */
export function courseHref(p: { board?: string; sprint?: string; tab?: string; show?: string; item?: string }): string {
  const q = new URLSearchParams();
  if (p.board) q.set("board", p.board);
  if (p.sprint) q.set("sprint", p.sprint);
  if (p.tab) q.set("tab", p.tab);
  if (p.show) q.set("show", p.show);
  if (p.item) q.set("item", p.item);
  const s = q.toString();
  return `/navigator${s ? `?${s}` : ""}`;
}

/** Suggestion kinds in words, with the tone of their chip. */
export const KIND_LOOK: Record<string, { label: string; tone: "accent" | "warn" | "severe" | "info" | "good" | "bad" | "neutral" }> = {
  give_to_coderhelm: { label: "Give to CoderHelm", tone: "accent" },
  plan_more: { label: "Plan more", tone: "warn" },
  unblock: { label: "Unblock", tone: "severe" },
  order: { label: "Order", tone: "info" },
  parallel: { label: "Parallel", tone: "good" },
  stuck: { label: "Stuck", tone: "bad" },
  move_out: { label: "Move out", tone: "neutral" },
};

/** What a done suggestion says before the server's own words arrive. */
const DONE_WORDS: Record<string, string> = {
  give: "Given to CoderHelm",
  plan: "Drafting the plan",
  ask_review: "Review asked for",
  add_rule: "Rule added",
  start: "Started",
  retry: "Retrying",
  answer: "Answer sent",
  split: "Split started",
  move_out: "Moved out of the sprint",
};
export const doneWords = (kind: string) => DONE_WORDS[kind] ?? "Done";

/** The first unmet rule of a ticket, the one it is waiting on. */
export const waitingOn = (it: CourseItem) => it.waits_on.find((w) => !w.met);

/** Would `subject` waiting for `object` close a circle? True when `object` already waits, through other tickets, for `subject`. */
export function wouldCycle(rules: Pick<Rule, "subject_key" | "kind" | "object_key">[], subject: string, object: string): boolean {
  const seen = new Set<string>();
  const walk = (k: string): boolean => {
    if (k === subject) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return rules.some((r) => r.subject_key === k && (r.kind === "start_after" || r.kind === "deploy_after") && !!r.object_key && walk(r.object_key));
  };
  return walk(object);
}

/** Whether two tickets already have a rule between them, either way round. */
export const hasRuleBetween = (rules: Pick<Rule, "subject_key" | "object_key">[], a: string, b: string): boolean =>
  rules.some((r) => (r.subject_key === a && r.object_key === b) || (r.subject_key === b && r.object_key === a));
