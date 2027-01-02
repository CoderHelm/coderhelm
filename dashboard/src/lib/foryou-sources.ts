// For you's own reads from the endpoints the other pages use: the plans and
// security findings waiting on the person (merged into "CoderHelm asks
// you"), and, on an older backend without GET /api/foryou, every decision
// only a person can make, ordered by what blocks work first. Each source
// fails on its own: an older backend (404) leaves its rows out and says so
// once; any other failure names the source that failed.
//
// Sources, in the order a row ranks:
//   1. a run that stopped to ask CoderHelm's question     GET /api/runs?status=needs_input, then the run
//   2. a tool call an agent waits on a person to approve  GET /api/agents/approvals?status=pending
//   3. a plan waiting on a person                          GET /api/plans
//   4. a run handed to a person (the typed hand-off)       the run's draft hold, merge standing or wait
//   5. a pull request where it is your turn                GET /api/prs?turn=you (newer backends)
//   6. a security finding that needs a decision            GET /api/security/findings?status=open

import { api, ApiError, request, type RunDetail, type RunListItem } from "@/lib/api";
import type { Approval } from "@/lib/agent-policy";
import { CHECKS_WAIT_OUTSIDE, holdNeedsPerson, missingPermission } from "@/lib/waiting-line";
import { securityApi, type Finding } from "@/lib/security";
import { runHref } from "@/lib/links";

export type NeedKind = "question" | "approval" | "plan" | "handoff" | "pr" | "security";

/** What blocks work most comes first. */
const RANK: Record<NeedKind, number> = { question: 0, approval: 1, plan: 2, handoff: 3, pr: 4, security: 5 };

export interface NeedRowData {
  /** Stable across reloads: the kind and the item's own id. */
  key: string;
  kind: NeedKind;
  /** The verb, first: "Answer", "Approve plan", "Merge", "Fix or dismiss". */
  verb: string;
  /** The specific ask, in plain words. */
  ask: string;
  /** What to do about it, when the ask alone doesn't say. */
  why?: string;
  /** Why it is first, when it is, in words that fit what is asked. */
  first?: string;
  /** Where it is: "acme/web · #812". */
  where: string;
  /** Opens the exact item. */
  href: string;
  /** Since when it has waited (ISO), for the order within a kind and the row's time. */
  since?: string | null;
  /** A failing check CoderHelm can be handed, with the run that would fix it. */
  fix?: { runId: string; checks: string[] } | null;
  /** Approve and merge happen on one screen (`/foryou/pr`). */
  pr?: { repo: string; number: number } | null;
  /** In place of its kind's rank: a plan not started yet waits behind one that is stuck on you. */
  rank?: number;
}

/** The parts of `GET /api/prs` For you reads (the Pull requests page reads the rest). */
interface PrsReply {
  prs: {
    key: string;
    repo: string;
    number: number;
    title: string;
    state: string;
    turn: string;
    next?: { code?: string; text?: string; since?: string | null } | null;
    checks?: { failed?: number; required_failed?: string[] } | null;
    coderhelm?: { run_id?: string | null } | null;
    waiting_since?: string | null;
    updated_at?: string;
  }[];
  total?: number;
  counts?: { turn?: Record<string, number> };
}

export interface ReadSource {
  name: string;
  /** `old`: this backend doesn't serve it yet (404). */
  read: "ok" | "old" | "failed";
}

export interface OlderReads {
  rows: NeedRowData[];
  sources: ReadSource[];
  /** Runs CoderHelm is working on now, for the "Working now" line; null when unread. */
  working: number | null;
}

/** How many run pages are read in full: the oldest waits beyond it still show, by their list row. */
const RUN_DETAILS = 12;

const old = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501);

const clean = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[.;:\s]+$/, "");

function prWhere(repo: string, number?: number | null): string {
  return number ? `${repo} · #${number}` : repo;
}

/** The questions a run asked, as one row. */
function questionRow(run: RunDetail): NeedRowData {
  const qs = run.questions ?? [];
  const first = clean(qs[0]?.question ?? "");
  const more = qs.length > 1 ? ` (and ${qs.length - 1} more)` : "";
  return {
    key: `question:${run.run_id}`,
    kind: "question",
    verb: "Answer",
    ask: `${first}${more}`,
    where: `${prWhere(run.repo, run.pr_number)} · ${clean(run.title)}`,
    href: `/foryou/answer?run=${encodeURIComponent(run.run_id)}`,
    since: run.waiting_on?.since ?? run.updated_at ?? run.created_at,
  };
}

/** What a standing that needs a person asks them to do, as a verb. */
function standingVerb(code: string): string {
  switch (code) {
    case "auto_merge_off":
      return "Merge";
    case "needs_person_approval":
    case "repo_requires_person_review":
      return "Approve";
    case CHECKS_WAIT_OUTSIDE:
      return "See checks";
    case "conflict_refused":
      return "Conflict";
    case "plan_needs_access":
      return "Give access";
    default:
      return "Decide";
  }
}

/** Why such a pull request comes first: what it still waits on. Nobody is asked a question. */
function standingFirst(code: string): string {
  switch (code) {
    case "auto_merge_off":
      return "First because it only needs a merge";
    case "needs_person_approval":
    case "repo_requires_person_review":
      return "First because it only needs a person's approval";
    case CHECKS_WAIT_OUTSIDE:
      return "First because its checks can't pass until that changes";
    case "conflict_refused":
      return "First because it can't merge until a person settles the conflict";
    case "plan_needs_access":
      return "First because the rest of the plan waits for access";
    default:
      return "First because it can't go on without a person";
  }
}

/** A run handed to a person: the one named action, from the typed hand-off when there is one. */
function handoffRow(run: RunDetail | RunListItem): NeedRowData | null {
  const d = run as RunDetail;
  if ((run as RunListItem).pause || d.waiting_on?.pause) return null;
  const hold = d.draft_hold && holdNeedsPerson(d.draft_hold) ? d.draft_hold : null;
  const standing = d.merge_standing?.needs_person ? d.merge_standing : null;
  const failing = (d.checks?.items ?? []).filter((c) => c.state === "failed").map((c) => c.name);
  const pr = run.pr_number ? { repo: run.repo, number: run.pr_number } : null;
  let verb = "Decide";
  let ask = "";
  let why = "";
  if (hold) {
    const r = hold.reasons?.[0];
    verb = "Decide";
    ask = r ? `#${hold.pr_number} stays a draft: ${clean(r.what)}. ${clean(r.todo)}.` : clean(hold.summary);
  } else if (standing) {
    verb = missingPermission(standing) ? "Give access" : standingVerb(standing.code);
    ask = clean(standing.text);
    // The cause alone doesn't say what to do about it.
    if (standing.code === CHECKS_WAIT_OUTSIDE) why = standing.next;
  } else if (d.waiting_on?.action) {
    verb = "Do";
    ask = [clean(d.waiting_on.action), d.waiting_on.detail ? clean(d.waiting_on.detail) : ""].filter(Boolean).join(": ");
  } else {
    ask = `CoderHelm stopped and waits on a person: ${clean(run.title)}`;
  }
  return {
    key: `handoff:${run.run_id}`,
    kind: "handoff",
    verb,
    ask,
    why,
    first: standingFirst(!hold && standing ? standing.code : ""),
    where: `${prWhere(run.repo, run.pr_number)} · ${clean(run.title)}`,
    href: pr && (standing || failing.length) ? prHref(pr.repo, pr.number, run.run_id) : runHref(run.run_id),
    since: d.waiting_on?.since ?? hold?.since ?? d.updated_at ?? run.created_at,
    // No code change turns that check green: no fix to hand over.
    fix: failing.length && standing?.code !== CHECKS_WAIT_OUTSIDE ? { runId: run.run_id, checks: failing } : null,
    pr,
  };
}

export function prHref(repo: string, number: number, run?: string | null): string {
  const q = new URLSearchParams({ repo, number: String(number) });
  if (run) q.set("run", run);
  return `/foryou/pr?${q.toString()}`;
}

function approvalRow(a: Approval): NeedRowData {
  const what = a.command ? `run ${a.command}` : `use ${a.tool}${a.server ? ` on ${a.server}` : ""}`;
  return {
    key: `approval:${a.id}`,
    kind: "approval",
    verb: "Approve",
    ask: `CoderHelm asks to ${what}${a.why ? `: ${clean(a.why)}` : ""}`,
    where: a.repo ?? "Chat",
    href: a.run_id ? runHref(a.run_id) : a.thread_id ? `/chat?id=${encodeURIComponent(a.thread_id)}` : "/settings/agents",
    since: a.created_at,
  };
}

function planRow(p: { plan_id: string; title: string; repo: string; state?: string | null; status: string; summary?: string | null; task_count: number; needs_count?: number; updated_at: string; last_activity_at?: string | null }): NeedRowData | null {
  const state = p.state ?? (p.status === "draft" ? "drafting" : "");
  const href = `/plans/detail?id=${encodeURIComponent(p.plan_id)}`;
  if (state === "needs_you") {
    const n = p.needs_count ?? 0;
    return {
      key: `plan:${p.plan_id}`,
      kind: "plan",
      verb: "Plan needs you",
      ask: `${clean(p.title)}${n ? `: ${n === 1 ? "1 task waits" : `${n} tasks wait`} on you` : ""}${p.summary ? ` (${clean(p.summary)})` : ""}`,
      where: p.repo,
      href,
      since: p.last_activity_at ?? p.updated_at,
    };
  }
  if (state === "drafting" && p.task_count > 0) {
    return {
      key: `plan:${p.plan_id}`,
      kind: "plan",
      verb: "Approve plan",
      rank: RANK.plan + 0.5,
      ask: `${clean(p.title)} (${p.task_count === 1 ? "1 step" : `${p.task_count} steps`})`,
      where: p.repo,
      href,
      since: p.last_activity_at ?? p.updated_at,
    };
  }
  return null;
}

/** What a pull request asks of you, as a verb. */
function prVerb(state: string): string {
  switch (state) {
    case "ready_to_merge":
    case "ready_auto_merge":
      return "Merge";
    case "needs_review":
    case "re_review":
    case "needs_reviewer":
    case "needs_code_owner":
      return "Review";
    case "checks_failing":
      return "Failing";
    case "conflicts":
      return "Conflict";
    case "changes_requested":
    case "open_threads":
      return "Reply";
    case "needs_decision":
      return "Decide";
    default:
      return "Your turn";
  }
}

function prRow(p: PrsReply["prs"][number]): NeedRowData {
  const failing = p.checks?.required_failed ?? [];
  const runId = p.coderhelm?.run_id ?? null;
  const outside = p.next?.code === CHECKS_WAIT_OUTSIDE;
  return {
    key: `pr:${p.repo}#${p.number}`,
    kind: "pr",
    verb: outside ? standingVerb(CHECKS_WAIT_OUTSIDE) : prVerb(p.state),
    ask: `${clean(p.title)}${p.next?.text ? `. ${clean(p.next.text)}` : ""}`,
    where: prWhere(p.repo, p.number),
    href: prHref(p.repo, p.number, runId),
    since: p.waiting_since ?? p.next?.since ?? p.updated_at,
    fix: runId && !outside && (failing.length || (p.checks?.failed ?? 0) > 0) ? { runId, checks: failing } : null,
    pr: { repo: p.repo, number: p.number },
  };
}

/**
 * A finding needs a person when nothing CoderHelm can do settles it: no fixed
 * version exists (fix or dismiss is a person's call), or an urgent one has no
 * fix under way.
 */
export function needsDecision(f: Pick<Finding, "status" | "tier" | "pr" | "fixed_version" | "next_build">): boolean {
  if (f.status === "no_fix") return true;
  if (f.status !== "open" || f.pr) return false;
  if (!f.fixed_version && !f.next_build) return true;
  return f.tier === "P0" || f.tier === "P1";
}

function securityRow(f: Finding): NeedRowData {
  const nofix = f.status === "no_fix" || (!f.fixed_version && !f.next_build);
  return {
    key: `security:${f.id}`,
    kind: "security",
    verb: nofix ? "Fix or dismiss" : "Start a fix",
    ask: `${f.tier} ${f.package} ${f.version}: ${clean(f.advisory.title || f.advisory.summary || f.advisory.primary)}${nofix ? ". No fixed version yet" : `. Fixed in ${f.fixed_version ?? f.next_build}`}`,
    where: f.repo,
    href: `/security/detail?id=${encodeURIComponent(f.id)}`,
    since: f.first_seen_at,
  };
}

/** Idle past this many days: probably abandoned, so it ranks after everything live. */
export const STALE_DAYS = 30;

function order(rows: NeedRowData[], now = Date.now()): NeedRowData[] {
  const t = (s?: string | null) => (s ? Date.parse(s) || 0 : 0);
  const stale = (r: NeedRowData) => (r.since && now - t(r.since) > STALE_DAYS * 86_400_000 ? 1 : 0);
  return rows.sort((a, b) => stale(a) - stale(b) || (a.rank ?? RANK[a.kind]) - (b.rank ?? RANK[b.kind]) || t(a.since) - t(b.since) || a.key.localeCompare(b.key));
}

/** A pull request row and a run row about the same pull request: keep one. */
function dedupe(rows: NeedRowData[]): NeedRowData[] {
  const prs = new Set(rows.filter((r) => r.kind === "pr" && r.pr).map((r) => `${r.pr!.repo}#${r.pr!.number}`));
  return rows.filter((r) => !(r.kind === "handoff" && r.pr && prs.has(`${r.pr.repo}#${r.pr.number}`)));
}

async function source<T>(name: string, sources: ReadSource[], load: () => Promise<T>): Promise<T | null> {
  try {
    const v = await load();
    sources.push({ name, read: "ok" });
    return v;
  } catch (e) {
    sources.push({ name, read: old(e) ? "old" : "failed" });
    return null;
  }
}

/** Runs waiting on a person (older backends ignore the filter: it is applied here too). */
async function waitingRuns(): Promise<RunListItem[]> {
  const r = await api.listRuns(undefined, { status: "needs_input" });
  return r.runs.filter((x) => x.status === "needs_input" && !x.pause);
}

function urgent(findings: Finding[]): Finding[] {
  return findings.filter(needsDecision);
}

/** Everything waiting on the signed-in person, ranked. */
export async function loadOlderNeeds(): Promise<OlderReads> {
  const sources: ReadSource[] = [];
  const [runs, approvals, plans, prs, findings, working] = await Promise.all([
    source("Runs", sources, waitingRuns),
    source("Approvals", sources, () => api.listApprovals({ status: "pending" }).then((r) => r.approvals.filter((a) => a.status === "pending"))),
    source("Plans", sources, () => api.listPlans().then((r) => r.plans)),
    source("Pull requests", sources, () => request<PrsReply>("/api/prs?turn=you&limit=50")),
    source("Security", sources, () => securityApi.findings({ status: "open" }).then((r) => urgent(r.findings))),
    api.listRuns(undefined, { status: "running,queued" }).then((r) => r.runs.filter((x) => ["running", "queued"].includes(x.status)).length).catch(() => null),
  ]);

  const rows: NeedRowData[] = [];
  if (runs) {
    // The oldest waits first: those are read in full (questions, the hand-off).
    const sorted = [...runs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const details = await Promise.all(sorted.slice(0, RUN_DETAILS).map((r) => api.getRun(r.run_id).catch(() => r)));
    for (const run of [...details, ...sorted.slice(RUN_DETAILS)]) {
      const d = run as RunDetail;
      if (d.status !== "needs_input") continue;
      if (d.questions?.length) rows.push(questionRow(d));
      else {
        const h = handoffRow(d);
        if (h) rows.push(h);
      }
    }
  }
  for (const a of approvals ?? []) rows.push(approvalRow(a));
  for (const p of plans ?? []) {
    const r = planRow(p);
    if (r) rows.push(r);
  }
  for (const p of prs?.prs ?? []) if (p.turn === "you") rows.push(prRow(p));
  for (const f of findings ?? []) rows.push(securityRow(f));
  return { rows: order(dedupe(rows)), sources, working };
}

// ── For you's decisions beyond its own read ────────────────────────────
// GET /api/foryou carries the plans waiting on a person and the security
// findings to settle. What it says it doesn't have (an older backend, or a
// slow read) comes from its own endpoint; each fails on its own.

/** The plans and security findings waiting on a person that the page's answer doesn't carry (`have`), as rows. */
export async function loadDecisions(have?: { plans: boolean; security: boolean }): Promise<{ rows: NeedRowData[]; sources: ReadSource[] }> {
  const sources: ReadSource[] = [];
  const [plans, findings] = await Promise.all([
    have?.plans ? null : source("Plans", sources, () => api.listPlans().then((r) => r.plans)),
    have?.security ? null : source("Security", sources, () => securityApi.findings({ status: "open" }).then((r) => urgent(r.findings))),
  ]);
  const rows: NeedRowData[] = [];
  for (const p of plans ?? []) {
    const r = planRow(p);
    if (r) rows.push(r);
  }
  for (const f of findings ?? []) rows.push(securityRow(f));
  return { rows: order(rows), sources };
}

// ── The count, on an older backend ─────────────────────────────────────
// The same sources without reading each run: one call per source, at most
// once every 30 seconds however often the shell asks (it asks on every
// navigation).

let cached: { n: number; at: number } | null = null;
let inflight: Promise<number> | null = null;
const FRESH_MS = 30_000;

/** Forgets the older backend's count, so the next read is fresh (For you's `forYouChanged`). */
export function forgetOlderCount() {
  cached = null;
}

function rememberOlderCount(n: number) {
  cached = { n, at: Date.now() };
}

export async function olderNeedsCount(): Promise<number> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.n;
  if (inflight) return inflight;
  inflight = (async () => {
    const sources: ReadSource[] = [];
    const [runs, approvals, plans, prs, findings] = await Promise.all([
      source("Runs", sources, waitingRuns),
      source("Approvals", sources, () => api.listApprovals({ status: "pending" }).then((r) => r.approvals.filter((a) => a.status === "pending").length)),
      source("Plans", sources, () => api.listPlans().then((r) => r.plans.filter((p) => planRow(p)).length)),
      source("Pull requests", sources, () => request<PrsReply>("/api/prs?turn=you&limit=50").then((r) => r.prs.filter((p) => p.turn === "you"))),
      source("Security", sources, () => securityApi.findings({ status: "open" }).then((r) => urgent(r.findings).length)),
    ]);
    // A run about a pull request that is also listed counts once.
    const prKeys = new Set((prs ?? []).map((p) => `${p.repo}#${p.number}`));
    const runN = (runs ?? []).filter((r) => !(r.pr_number && prKeys.has(`${r.repo}#${r.pr_number}`))).length;
    const n = runN + (approvals ?? 0) + (plans ?? 0) + (prs?.length ?? 0) + (findings ?? 0);
    rememberOlderCount(n);
    return n;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
