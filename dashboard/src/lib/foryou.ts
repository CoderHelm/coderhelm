// The For you page's data: one call, GET /api/foryou, for the signed-in
// person only (the server takes no user). Everything the page shows comes
// from it: what needs you now grouped by whose turn it is, your sprint with
// a fit band per ticket, what CoderHelm is doing for you, your pull
// requests waiting on others, Later, the private numbers and suggestions.
//
// An older backend answers 404: the page then reads what needs you from the
// other endpoints (lib/foryou-sources.ts) as "Needs you now" and says the
// rest isn't served yet.

import type { RunPlace } from "./run-place";
import { ApiError, request } from "@/lib/api";
import { countTurns } from "@/lib/foryou-turns";
import { looksLikeForYou, normalizeForYou, normalizeStuck } from "@/lib/foryou-shape";
import { forgetOlderCount, loadDecisions, loadOlderNeeds, type NeedRowData } from "@/lib/foryou-sources";

/** "fix" is the first group (an older backend sends none): main red, a failed deploy, a security alert past its SLA, a sprint ticket at risk. */
export type Group = "fix" | "reviews" | "returned" | "asks";

/** What a secondary action posts to /api/foryou/act; the server reads the item again from your own page. */
export type ActOp = "fix" | "revert" | "merge";

/** A secondary action under a row: a link (`href`) or an op posted to the act route. */
export interface MoreAction {
  label: string;
  href?: string;
  op?: ActOp;
}

/** Who already started a fix: a person's fix PR or push after the red, or a CoderHelm fix or revert run. */
export interface OnIt {
  who: string;
  what: string;
  href: string;
  since?: string | null;
}

/** A muted line under a row (a flaky failure, say): never a task of its own. */
export interface Note {
  text: string;
  href?: string;
}

export interface NeedItem {
  key: string;
  group: Group;
  kind: string;
  label: string;
  where: string;
  title: string;
  why: string;
  /** Set on the page only: why it is first, when its kind alone doesn't say. */
  first?: string;
  since: string | null;
  who: string | null;
  by_coderhelm?: boolean;
  action: { label: string; href: string } | null;
  href?: string | null;
  run_id?: string | null;
  ticket?: string | null;
  pr?: { repo: string; number: number } | null;
  suggested?: boolean;
  /** Secondary actions; `action` stays the one primary. */
  more?: MoreAction[];
  /** Someone already started a fix: the primary becomes Open their fix. */
  on_it?: OnIt | null;
  /** The files behind a merge from main (needs_merge_main). */
  files?: string[];
  /** What changed since you reviewed (re_review). */
  changed?: { commits: number; files: string[]; since_review_at: string } | null;
  notes?: Note[];
  /** How much there is to read: changed lines and about how long (an older backend sends none). */
  size?: { lines: number; minutes: number } | null;
  /** A team admin's item (update_held, merge_blocked): the server sends it to admins only. */
  admin?: boolean;
}

/** One line per red main that blocks your open PRs, when you aren't shown the main_red task. */
export interface WaitingSummary {
  key: string;
  text: string;
  repo: string;
  count: number;
  href: string;
}

export interface WaitingItem {
  key: string;
  where: string;
  title: string;
  next: { who: string | null; what: string; text?: string; turn?: string };
  since: string | null;
  by_coderhelm?: boolean;
  href: string;
  nudge_href?: string;
  pr?: { repo: string; number: number };
  /** Who a nudge would reach (null: no one person has the turn), and the nudge already sent (an older backend sends none). */
  nudge?: { to: string | null; sent: NudgeSent | null };
  notes?: Note[];
}

export interface NudgeSent {
  to: string;
  by: string;
  at: number;
  /** Sent by you: you can undo it. */
  mine: boolean;
  comment_url: string;
  until: number;
}

/** A run's plan as the planner wrote it (GET /api/foryou/plan). */
export interface PlanStep {
  text: string;
  done: boolean;
  test: boolean;
  files: string[];
}

export interface RunPlan {
  run_id: string;
  ticket: string | null;
  status: string;
  ready: boolean;
  awaiting_ok: { question_id: string; approve: string; change: string } | null;
  plan: { repos: { repo: string; steps: PlanStep[] }[]; files: string[]; tests: string[]; done: number; total: number };
}

export interface LaterItem {
  key: string;
  later: "snoozed" | "not_in_sprint" | "fyi";
  title: string;
  where: string;
  why?: string;
  since?: string | null;
  snoozed_until?: string | null;
  href?: string | null;
  label?: string;
}

export type Band = "good" | "maybe" | "not";

export interface Fit {
  band: Band;
  label: string;
  kind: string;
  why: string[];
  missing: string[];
  excluded: string | null;
}

export interface Delegated {
  run_id: string | null;
  status: string;
  stage: string;
  label: string;
  waiting_on_you: boolean;
  plan_first: boolean;
  /** What it waits for before CoderHelm starts (an older server sends none). */
  waiting_for?: WaitingFor | null;
}

/** What a ticket CoderHelm has waits for: `what` follows "Waiting for"; `by_order` when the team's order holds it, which a person can change. */
export interface WaitingFor {
  what: string;
  by_order: boolean;
}

export interface Ticket {
  key: string;
  title: string;
  url: string | null;
  status: string;
  status_category: string;
  /** Where the ticket stands, as Navigator says it too (an older server sends none). */
  stage?: "to_plan" | "ready" | "building" | "in_review" | "merged" | "deployed" | "done_no_code";
  points: number | null;
  type: string;
  repos: string[];
  repo_source: string;
  fit: Fit | null;
  delegated: Delegated | null;
  note: string | null;
}

export interface SprintMeta {
  name: string | null;
  project: string | null;
  end_date: string | null;
  days_left: number | null;
  points: number;
}

export interface Sprint {
  state: "ok" | "not_linked" | "not_connected" | "app_old" | "failed" | "unavailable";
  detail: string;
  meta: SprintMeta | null;
  tickets: Ticket[];
}

export interface Work {
  run_id: string;
  ticket: string | null;
  repo: string;
  title: string;
  started_at: string;
  stage: "planning" | "coding" | "ci" | "waiting" | "pr_ready";
  stage_label: string;
  note: string;
  /** Set while it waits to start (an older server sends none). */
  waiting_for?: WaitingFor | null;
  waiting_on_you: boolean;
  /** Where it runs, once that is decided (an older server sends none). */
  place?: RunPlace | null;
  plan_first: boolean;
  owner: string;
  delegate: string;
  pr: { url: string; number: string } | null;
  href: string;
}

export interface DismissReason {
  code: "already_handled" | "not_now" | "not_me" | "dont_suggest_kind";
  label: string;
  effect: string;
}

export interface Suggestion {
  key: string;
  kind: "give" | "review";
  target: string | null;
  text: string;
  action: string;
  href?: string;
  reason: string;
  evidence: { text: string; href?: string }[];
  effect: string;
  effort: string;
  deadline?: string;
  as_of: string;
  kind_words: string;
  dismiss_reasons: DismissReason[];
  back_because?: string;
  /** Set on the page only: a suggestion taken back since it was shown. */
  withdrawn_reason?: string;
}

export interface Withdrawn {
  key: string;
  kind: string;
  target: string | null;
  text: string;
  withdrawn_reason: string;
}

export interface Summary {
  count: number;
  kinds: { kind: string; count: number; text: string }[];
  top: { key: string; text: string; reason: string }[];
  batch: { kind: string; keys: string[]; text: string } | null;
}

export interface Layout {
  order: SectionKey[];
  rail: RailKey[];
  hidden: string[];
  /** "" is the default: a phone opens on For you, a wider screen on Runs. */
  landing: "" | "foryou" | "runs" | "prs";
}

export type SectionKey = "needs" | "sprint" | "working" | "waiting" | "later";
export type RailKey = "stats" | "accounts";

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "needs", label: "Yours now" },
  { key: "waiting", label: "Waiting on others" },
  { key: "working", label: "With CoderHelm" },
  { key: "sprint", label: "Your sprint" },
  { key: "later", label: "Older and snoozed" },
];

export const RAIL: { key: RailKey; label: string }[] = [
  { key: "stats", label: "Your numbers" },
  { key: "accounts", label: "Connected accounts" },
];

/** What a person can hide: everything but Do this next and Yours now, which are the page. */
export const HIDEABLE: { key: string; label: string }[] = [...SECTIONS.filter((s) => s.key !== "needs"), ...RAIL];

export const LANDINGS: { key: Layout["landing"]; label: string }[] = [
  { key: "foryou", label: "For you" },
  { key: "runs", label: "Runs" },
  { key: "prs", label: "Pull requests" },
];

export interface UnownedItem {
  key: string;
  title: string;
  where: string;
  reason: string;
  since: string;
  href: string;
}

/** `text` cut at the last whole word within `max` characters, with an ellipsis; whole when it fits. */
export function cutAtWord(text: string, max: number): { head: string; cut: boolean } {
  const t = text.trim();
  if (t.length <= max) return { head: t, cut: false };
  const at = t.slice(0, max);
  const inWord = !/\s/.test(t.charAt(max));
  const space = at.search(/\s\S*$/);
  let head = inWord && space > 0 ? at.slice(0, space) : at;
  // A cut inside a code span would leave one raw backtick: take the whole span out.
  if ((head.match(/`/g) ?? []).length % 2 === 1) head = head.slice(0, head.lastIndexOf("`"));
  return { head: `${head.replace(/[\s,;:(-]+$/, "")}…`, cut: true };
}

export interface ForYou {
  viewer: { name: string; github: string | null };
  header: { needs: number; working: number; waiting: number };
  needs: { fix?: NeedItem[]; reviews: NeedItem[]; suggested_reviews: NeedItem[]; returned: NeedItem[]; asks: NeedItem[] };
  sprint: Sprint;
  working: Work[];
  waiting: WaitingItem[];
  /** Red mains blocking your PRs, shown at the top of Waiting on others (an older backend sends none). */
  waiting_summary?: WaitingSummary[];
  later: LaterItem[];
  /** Runs nobody owns, for an admin only (an older backend sends none). */
  unowned?: { count: number; items: UnownedItem[] };
  stats: {
    waiting_on_you: { count: number; oldest: { where: string; since: string } | null };
    waiting_on_others: { count: number; longest: { where: string; since: string } | null };
    review_turnaround: { median_secs: number; reviews: number; days: number } | null;
    /** The team's own review time over the same days, beside yours (an older backend sends none). */
    team_review?: { median_secs: number; reviews: number; days: number } | null;
  };
  suggestions: Suggestion[];
  suggestion_summary: Summary;
  withdrawn: Withdrawn[];
  accounts: {
    github: { state: "linked" | "not_linked"; login: string | null };
    jira: {
      state: "linked" | "not_linked" | "not_connected";
      name: string | null;
      /** The Jira account id when linked (an older backend sends none). */
      account_id?: string | null;
      /** The linked account's email, when Jira shared it. */
      email_hint?: string | null;
      /** How it was linked: a code or a pick are the person's own; email and name are matches they can change. */
      method?: "code" | "atlassian" | "manual" | "email" | "name" | null;
      /** The one answer (the server's `identity` module): only "linked" is enough to give and route, and only it says "Linked as". An older backend sends none. */
      identity?: JiraIdentityState;
      suggestion: { account_id: string; name: string; avatar_url?: string | null; why: string; reason?: string; /** Tickets the account was seen on (an older backend sends none). */ seen_on?: string[] } | null;
    };
  };
  prefs: { layout: Layout; muted_kinds: string[] };
  synced_at: string | null;
  /** Jira answers that came from a kept read: how old the oldest is, and whether the page should ask again (an older backend sends none). */
  kept?: { as_of: string | null; stale: boolean; signals_pending?: boolean; page_stale?: boolean; updating?: boolean };
  /** Which of "CoderHelm asks you"'s other lists are in this answer already; the page reads the rest itself (an older backend sends none). */
  decisions_read?: { plans: boolean; security: boolean };
  /** What this read says, without its clock: a poll sends it back and gets "unchanged" when nothing moved. */
  version?: string;
  sources: { name: string; read: "ok" | "failed" | "off" | "old"; detail: string }[];
  /** Set on the page only: built from the other endpoints because the backend is older. */
  fallback?: boolean;
  /** The page's order as the server made it: what to do next, the groups and counts (an older backend sends none). */
  order?: ServerOrder;
  /** Set on the page only: rows added after the server's answer (plans, findings or stuck work it didn't have). */
  extra_rows?: number;
}

/** One of your rows in the server's order: the row, the copies it stands for, its group. */
export interface ServerRow {
  item: NeedItem;
  more: NeedItem[];
  group: "answer" | "unblock" | "fix" | "reviews" | "security";
  group_title?: string;
}

/**
 * The server's order of the page (GET /api/foryou `next`, `groups`, `counts`,
 * `folded`), made by the same code the MCP server's for_you tool answers with.
 */
export interface ServerOrder {
  next: (ServerRow & { why: string }) | null;
  groups: (
    | { key: "yours"; title: string; count: number; items: ServerRow[]; bundles: { id: "security"; count: number; title: string; action: { label: string; href: string }; since: string | null; keys: string[] }[] }
    | { key: "waiting"; title: string; count: number; items: WaitingItem[]; summaries: WaitingSummary[] }
    | { key: "working"; title: string; count: number; lead?: string; items: ({ kind: "run"; work: Work } | { kind: "pr"; item: WaitingItem })[] }
  )[];
  counts: { needs: number; waiting: number; working: number; status: string };
  folded: { key: string; title: string; summary: string; count: number; items?: NeedItem[]; stale?: NeedItem[] }[];
}

export const DEFAULT_LAYOUT: Layout = { order: SECTIONS.map((s) => s.key), rail: RAIL.map((r) => r.key), hidden: [], landing: "" };

const old = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501);

/** The page from an older backend: the rows read from the other endpoints as what needs you. */
export function fromOlder(rows: NeedRowData[], github: string | null = null): ForYou {
  const needs: NeedItem[] = rows.map((r) => ({
    key: r.key,
    group: r.kind === "pr" ? "reviews" : "asks",
    kind: r.kind,
    label: r.verb,
    where: r.where,
    title: r.ask,
    why: r.why ?? "",
    first: r.first,
    since: r.since ?? null,
    who: null,
    action: { label: "Open", href: r.href },
    href: r.href,
  }));
  return {
    viewer: { name: "", github: null },
    header: { needs: needs.length, working: 0, waiting: 0 },
    needs: { reviews: needs.filter((n) => n.group === "reviews"), suggested_reviews: [], returned: [], asks: needs.filter((n) => n.group === "asks") },
    sprint: { state: "unavailable", detail: "This CoderHelm doesn't serve your sprint yet.", meta: null, tickets: [] },
    working: [],
    waiting: [],
    later: [],
    stats: { waiting_on_you: { count: needs.length, oldest: oldestOf(needs) }, waiting_on_others: { count: 0, longest: null }, review_turnaround: null },
    suggestions: [],
    suggestion_summary: { count: 0, kinds: [], top: [], batch: null },
    withdrawn: [],
    accounts: { github: github ? { state: "linked", login: github } : { state: "not_linked", login: null }, jira: { state: "not_linked", name: null, suggestion: null } },
    prefs: { layout: DEFAULT_LAYOUT, muted_kinds: [] },
    synced_at: new Date().toISOString(),
    sources: [],
    fallback: true,
  };
}

/** The longest-waiting row, for the rail. */
function oldestOf(items: NeedItem[]): { where: string; since: string } | null {
  const dated = items.filter((i) => i.since);
  if (!dated.length) return null;
  const o = dated.reduce((a, b) => (Date.parse(a.since as string) <= Date.parse(b.since as string) ? a : b));
  return { where: o.where, since: o.since as string };
}

/** A plan or a security finding as one of "CoderHelm asks you". */
function decisionItem(r: NeedRowData): NeedItem {
  return {
    key: r.key,
    group: "asks",
    kind: r.kind,
    label: r.kind === "security" ? "Security" : r.verb,
    where: r.where,
    title: r.ask,
    why: "",
    since: r.since ?? null,
    who: null,
    by_coderhelm: r.kind === "plan",
    action: { label: r.kind === "security" ? r.verb : "Open plan", href: r.href },
    href: r.href,
  };
}

/** Navigator's stuck work for the person: its own request, read after the page is painted. */
export interface StuckSlice {
  state: "ok" | "failed";
  detail: string;
  items: NeedItem[];
  later: LaterItem[];
  /** When Navigator was last asked. */
  as_of: string | null;
  /** Older than a fresh read: the page asks again right after showing it. */
  stale: boolean;
}

type Decisions = Awaited<ReturnType<typeof loadDecisions>>;

/** The page's own read: pull requests, runs, the sprint. The plans, findings and Navigator's stuck work arrive after it. */
export async function loadForYouMain(fresh = false, since?: string): Promise<ForYou | null> {
  try {
    const q = fresh ? "?fresh=1" : since ? `?since=${encodeURIComponent(since)}` : "";
    const raw = await request<unknown>(`/api/foryou${q}`);
    // Not a page (an empty body, an error shape): the caller keeps what it shows.
    if (!looksLikeForYou(raw)) throw new Error("For you answered with something that is not a page.");
    const r = normalizeForYou(raw);
    rememberLanding(r.prefs.layout.landing);
    return r;
  } catch (e) {
    // Nothing moved since the version the page already shows.
    if (e instanceof ApiError && e.status === 304) return null;
    if (!old(e)) throw e;
    const [older, me] = await Promise.all([loadOlderNeeds(), request<{ github_login?: string | null }>("/api/me").catch(() => null)]);
    return fromOlder(older.rows, me?.github_login ?? null);
  }
}

/** What Navigator finds stuck for you (`fresh`: ask Navigator again instead of showing the kept read). */
export async function loadStuck(fresh = false): Promise<StuckSlice> {
  try {
    return normalizeStuck(await request<unknown>(fresh ? "/api/foryou/stuck?fresh=1" : "/api/foryou/stuck"));
  } catch (e) {
    // An older backend has no such read: its page carried the slice itself.
    if (old(e)) return { state: "ok", detail: "", items: [], later: [], as_of: null, stale: false };
    throw e;
  }
}

/** The page with what arrived after it: plans and findings that wait on you, Navigator's stuck work. A row already on the page isn't listed twice. */
export function withExtras(base: ForYou, decisions: Decisions | null, stuck: StuckSlice | null): ForYou {
  if (!decisions && !stuck) return base;
  const r: ForYou = { ...base, needs: { ...base.needs }, header: { ...base.header }, stats: { ...base.stats, waiting_on_you: { ...base.stats.waiting_on_you } }, sources: [...base.sources], later: [...base.later] };
  let added = 0;
  if (decisions) {
    const extra = decisions.rows.map(decisionItem).filter((x) => !r.needs.asks.some((a) => a.key === x.key));
    r.needs.asks = [...r.needs.asks, ...extra];
    added += extra.length;
    for (const src of decisions.sources) if (src.read === "failed") r.sources.push({ name: src.name, read: "failed", detail: "it couldn't be read" });
  }
  if (stuck?.state === "ok") {
    const shown = [...(r.needs.fix ?? []), ...r.needs.reviews, ...r.needs.returned, ...r.needs.asks];
    const seen = (i: NeedItem) => shown.some((v) => (!!i.ticket && v.ticket === i.ticket) || (!!i.href && v.href === i.href));
    const extra = stuck.items.filter((i) => !seen(i));
    r.needs.fix = [...(r.needs.fix ?? []), ...extra];
    added += extra.length;
    r.later = [...r.later, ...stuck.later.filter((l) => !r.later.some((x) => x.key === l.key))];
  } else if (stuck) {
    r.sources.push({ name: "Navigator", read: "failed", detail: stuck.detail || "it couldn't be read" });
  }
  r.header.needs += added;
  r.stats.waiting_on_you.count += added;
  r.extra_rows = added;
  return r;
}

/** The whole page at once, for a caller that needs the person's name and links and nothing else waits on it. */
export async function loadForYou(): Promise<ForYou> {
  const r = (await loadForYouMain())!;
  const d = r.fallback ? null : await loadDecisions(r.decisions_read).catch(() => ({ rows: [], sources: [] }));
  const out = withExtras(r, d, null);
  rememberCount(countTurns(out));
  return out;
}

export const foryouApi = {
  prefs: (body: { layout?: Layout; unmute?: string[] }) => request<{ layout: Layout; muted_kinds: string[] }>("/api/foryou/prefs", { method: "PUT", body: JSON.stringify(body) }),
  mark: (body: { key: string; action: "snooze" | "done" | "undo"; until?: string; since?: string | null }) => request<Record<string, unknown>>("/api/foryou/items", { method: "POST", body: JSON.stringify(body) }),
  suggestion: (body: { key: string; action: "dismiss" | "reason" | "snooze" | "undo" | "accept"; reason?: string; when?: string }) =>
    request<{ effect?: string; snoozed_until?: string; undone?: boolean; added?: boolean }>("/api/foryou/suggestions", { method: "POST", body: JSON.stringify(body) }),
  givePreview: (key: string) => request<GivePreview>(`/api/foryou/give?key=${encodeURIComponent(key)}`),
  /** Gives a ticket to CoderHelm. `start` says when, together with the give: lib/start.ts decides what an older server gets. */
  give: (key: string, planFirst: boolean, start: { start_after?: StartAfter; start_now?: true } = {}, where?: import("@/components/local/where-choice").WhereTo, planOn?: "mac" | "cloud") =>
    request<{ state: string; ticket: string; message: string; plan_first: boolean }>("/api/foryou/give", { method: "POST", body: JSON.stringify({ key, plan_first: planFirst, ...start, ...(where ? { where } : {}), ...(planOn ? { plan_on: planOn } : {}) }) }),
  /** Changes when a ticket CoderHelm already has starts; without `after`, now. */
  changeStart: (key: string, after: StartAfter | null) =>
    request<{ state: string; ticket: string; message: string }>("/api/foryou/give/start", { method: "POST", body: JSON.stringify({ key, ...(after ? { start_after: after } : {}) }) }),
  linkCode: () => request<{ code: string; expires_at: string; steps: string[]; atlassian?: boolean }>("/api/foryou/link/jira", { method: "POST", body: "{}" }),
  unlink: () => request<{ unlinked: boolean }>("/api/foryou/link/jira", { method: "DELETE" }),
  plan: (run: string) => request<RunPlan>(`/api/foryou/plan?run=${encodeURIComponent(run)}`),
  nudge: (repo: string, number: number) => request<{ nudged: boolean; to: string; comment_url: string; until: number; effect: string }>("/api/foryou/nudge", { method: "POST", body: JSON.stringify({ repo, number }) }),
  unnudge: (repo: string, number: number) => request<{ undone: boolean; effect: string }>("/api/foryou/nudge", { method: "DELETE", body: JSON.stringify({ repo, number }) }),
  /** A row's secondary op (Ask CoderHelm to fix, Revert, Merge): the server says what it started. */
  act: (key: string, op: ActOp, where?: string) => request<{ effect: string; href?: string }>("/api/foryou/act", { method: "POST", body: JSON.stringify(where ? { key, op, where } : { key, op }) }),
  jiraSearch: (q: string) => request<{ users: JiraUserHit[]; emails_seen?: boolean }>(`/api/foryou/link/jira/search?q=${encodeURIComponent(q)}`),
  jiraPick: (accountId: string) => request<PickAnswer>("/api/foryou/link/jira/pick", { method: "POST", body: JSON.stringify({ account_id: accountId }) }),
  notMe: (accountId: string) => request<{ ok: boolean }>("/api/foryou/link/jira/not-me", { method: "POST", body: JSON.stringify({ account_id: accountId }) }),
};

/** A Jira user of the site, as Change lists them (the email only as a hint). */
export interface JiraUserHit {
  account_id: string;
  name: string;
  email_hint: string;
  avatar_url?: string | null;
  current: boolean;
  /** Why CoderHelm thinks this may be you, in a sentence. */
  reason?: string;
  score?: number;
  confident?: boolean;
}

/** The other ticket, and how far it must get first. */
export interface StartAfter {
  ticket: string;
  condition: "merged" | "on_staging" | "in_production";
}

export interface GivePreview {
  key: string;
  title: string;
  points: number | null;
  fit: Fit;
  repos: string[];
  repo_source: string;
  files: string[];
  criteria: string[];
  /** The plan the ticket's newest run wrote, when there is one (`view`); otherwise what happens. */
  plan: { available: boolean; text: string; run_id?: string; view?: RunPlan["plan"] };
  plan_first_default: boolean;
  owner: string;
  delegate: string;
  effect: string;
  /** The server takes the start with the give, and what holds the ticket now (an older server sends none). */
  start?: { after: boolean; waits: { rule_id: string; ticket: string | null; waits_for: string; unknown: string | null }[] };
}

// ── The count beside For you, and where a visit opens ─────────────────────

let cached: { n: number; at: number } | null = null;
let inflight: Promise<number> | null = null;
const FRESH_MS = 30_000;

/** Sent after anything that changes what waits on you: the count is read again. */
export const FORYOU_CHANGED = "coderhelm:foryou-changed";

export function forYouChanged() {
  cached = null;
  forgetOlderCount();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FORYOU_CHANGED));
}

/** Sent when a fresh count is known (the For you page read it). */
export const FORYOU_COUNTED = "coderhelm:foryou-counted";

export function rememberCount(n: number) {
  cached = { n, at: Date.now() };
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FORYOU_COUNTED));
}

/** The last count read, if any (no read of its own). */
export function knownCount(): number | null {
  return cached ? cached.n : null;
}

/** What waits on you, at most one read every 30 seconds; read from the other endpoints on an older backend. */
export async function forYouCount(opts: { light?: boolean } = {}): Promise<number> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.n;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      // The page's own read, counted the way the page counts it, so the menu
      // costs one request per page and the two numbers agree. A wide screen on an older backend
      // shows no count; a phone reads the other pages' count instead.
      const raw = await request<unknown>("/api/foryou");
      return looksLikeForYou(raw) ? countTurns(normalizeForYou(raw)) : 0;
    } catch (e) {
      if (!old(e) || opts.light) throw e;
      const { olderNeedsCount } = await import("@/lib/foryou-sources");
      return olderNeedsCount();
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

const LANDING_KEY = "ch-landing";

/** The person's chosen first page, kept on this device so a visit opens there at once. */
export function rememberLanding(l: Layout["landing"]) {
  try {
    if (l) localStorage.setItem(LANDING_KEY, l);
    else localStorage.removeItem(LANDING_KEY);
  } catch {
    /* private window: the default */
  }
}

export function readLanding(): Layout["landing"] {
  try {
    const v = localStorage.getItem(LANDING_KEY);
    return v === "foryou" || v === "runs" || v === "prs" ? v : "";
  } catch {
    return "";
  }
}

export const LANDING_HREF: Record<Exclude<Layout["landing"], "">, string> = { foryou: "/foryou", runs: "/", prs: "/prs" };

// ── Words ──────────────────────────────────────────────────────────────────

/** "1d 4h", "3h", "40 min", "just now". */
export function waited(since: string | null | undefined, now = Date.now()): string {
  if (!since) return "";
  const t = Date.parse(since);
  if (!t) return "";
  const mins = Math.max(0, Math.round((now - t) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  const rest = h % 24;
  return rest ? `${d}d ${rest}h` : `${d}d`;
}

/** "4h 10m" from seconds. */
export function duration(secs: number): string {
  const m = Math.round(secs / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}


// ── Linking your own GitHub account ──────────────────────────────────

/** This page's path and query: where a sign-in started here comes back to. */
function hereNow(): string {
  if (typeof window === "undefined") return "/foryou/";
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * Where Link on a GitHub account goes: this install's own GitHub sign-in with
 * `purpose=user_link`, which links the signed-in person's GitHub account to
 * their CoderHelm user (and nothing on the team) and returns to `back`, the
 * page and query the person started from.
 */
export function githubLinkHref(base: string, back: string = hereNow()): string {
  return `${base}/auth/github?purpose=user_link&return_to=${encodeURIComponent(back)}`;
}

const LINK_PENDING = "ch-github-link-pending";
const LINK_TRIED = "ch-github-link-tried";
const LINK_WAIT_MS = 10 * 60_000;

function fresh(key: string, now: number): { back: string } | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at?: number; back?: string };
    return typeof v.at === "number" && now - v.at < LINK_WAIT_MS ? { back: typeof v.back === "string" ? v.back : "/foryou/" } : null;
  } catch {
    return null;
  }
}

/**
 * The API answered Link with `github_link=signin` (no standing session when
 * it was pressed): remember to carry on once the person is signed in.
 * Returns false when a continued link already came back the same way, so a
 * session that cannot be read never loops.
 */
export function rememberLinkAfterSignIn(back: string, now: number = Date.now()): boolean {
  if (fresh(LINK_TRIED, now)) return false;
  try {
    sessionStorage.setItem(LINK_PENDING, JSON.stringify({ at: now, back }));
    return true;
  } catch {
    return false;
  }
}

/** The page to carry the link on from, once signed in; taken once. */
export function takeLinkAfterSignIn(now: number = Date.now()): string | null {
  const p = fresh(LINK_PENDING, now);
  if (!p) return null;
  try {
    sessionStorage.removeItem(LINK_PENDING);
    sessionStorage.setItem(LINK_TRIED, JSON.stringify({ at: now }));
  } catch {
    return null;
  }
  return p.back;
}

/** What the page shows for the `github_link` word the API puts on the return address. */
export function githubLinkWords(code: string): { ok: boolean; text: string } {
  switch (code) {
    case "linked":
      return { ok: true, text: "GitHub linked." };
    case "cancelled":
      return { ok: false, text: "GitHub wasn't linked: the request was cancelled on GitHub." };
    case "not_set_up":
      return {
        ok: false,
        text: "This CoderHelm can't sign people in with GitHub yet. An admin needs to finish the GitHub App: the install's user-authorization callback URL is its address followed by /auth/github/callback, set under the app's settings on GitHub (Callback URL), and the app's client id and secret stored for the install. See the self-host guide, GitHub App.",
      };
    case "signin":
      return { ok: false, text: "GitHub wasn't linked: your CoderHelm sign-in had ended. Sign in, then press Link again." };
    case "expired":
      return { ok: false, text: "GitHub wasn't linked: your CoderHelm sign-in had ended or the link took too long. Sign in again and press Link once more." };
    case "okta_team_only":
      return { ok: false, text: "GitHub wasn't linked: your team signs in with Okta, which doesn't link other accounts." };
    default:
      return { ok: false, text: "GitHub wasn't linked: GitHub or CoderHelm couldn't finish. Try again; if it keeps happening, ask an admin to check the GitHub App." };
  }
}

// ── Linking your own Jira account with Atlassian ─────────────────────

/**
 * Where "Link with Atlassian" goes: this install's own Atlassian sign-in for
 * a personal link (it asks Atlassian who you are, nothing in Jira), which
 * returns to `back`, the page and query the person started from. It never
 * changes the team's Jira connection.
 */
export function atlassianLinkHref(base: string, back: string = hereNow()): string {
  return `${base}/auth/atlassian-link?return_to=${encodeURIComponent(back)}`;
}

/** What the page shows for the `atlassian_link` word the API puts on the return address. */
export function atlassianLinkWords(code: string, name?: string | null): { ok: boolean; text: string } {
  switch (code) {
    case "linked":
      return { ok: true, text: name ? `Linked as ${name} (Atlassian). Your sprint shows here now.` : "Linked with Atlassian. Your sprint shows here now." };
    case "cancelled":
      return { ok: false, text: "Jira wasn't linked: the sign-in was cancelled on Atlassian. You can try again, or use a code." };
    case "wrong_site":
      return { ok: false, text: "That Atlassian account can't reach your team's Jira site, so it wasn't linked. Sign in with the account you use for that site, or use a code from Jira." };
    case "no_site":
      return { ok: false, text: "Your team's Jira isn't connected yet, so there is no site to check. An admin connects it in Settings, then you can link." };
    case "taken":
      return { ok: false, text: "That Jira account is already linked to another CoderHelm user, who linked it themselves. They unlink it on their For you page first." };
    case "not_set_up":
      return { ok: false, text: "Atlassian sign-in isn't set up for this CoderHelm. Use a code from Jira instead." };
    case "expired":
      return { ok: false, text: "Jira wasn't linked: your CoderHelm sign-in had ended or the link took too long. Press Link again." };
    case "team_only":
      return { ok: false, text: "Jira wasn't linked: your team's single sign-on doesn't link other accounts. Use a code from Jira instead." };
    default:
      return { ok: false, text: "Jira wasn't linked: Atlassian or CoderHelm couldn't finish. Try again, or use a code." };
  }
}

// ── The one Jira identity state ──────────────────────────────────────

/** Who the person is in Jira and whether it is enough to act, as the server's identity module says. */
export type JiraIdentityState = "linked" | "unconfirmed" | "contested" | "name_mismatch" | "not_linked";

/** The answer to a pick: what it is worth, and why when it isn't enough. */
export type PickAnswer = { linked: boolean; account_id?: string; name?: string; identity?: JiraIdentityState; confirm?: string | null };

/** The person's Jira identity state. An older backend sends none: only a code or Atlassian link was enough there. */
export function jiraIdentityOf(jira: { state: string; method?: string | null; identity?: JiraIdentityState }): JiraIdentityState {
  if (jira.identity) return jira.identity;
  if (jira.state !== "linked") return "not_linked";
  return jira.method === "code" || jira.method === "atlassian" ? "linked" : "unconfirmed";
}

/** What a pick says: "Linked as" only when it is enough to give and route. */
export function pickWords(name: string, r: Pick<PickAnswer, "identity" | "confirm"> | null | undefined): { linked: boolean; text: string } {
  if (r?.identity === "linked") return { linked: true, text: `Linked as ${name}` };
  return { linked: false, text: r?.confirm || `Picked ${name}. Confirm it with a code from Jira to give tickets.` };
}

/** Why an identity isn't enough to act, in a few words. */
export function identityWhy(state: JiraIdentityState): string {
  switch (state) {
    case "contested":
      return "another member also fits this Jira person";
    case "name_mismatch":
      return "the Jira name isn't yours";
    case "unconfirmed":
      return "you haven't confirmed it";
    default:
      return "";
  }
}
