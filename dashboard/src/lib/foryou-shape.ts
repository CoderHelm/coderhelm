// What For you's API answers are trusted to hold. A kept page written by an
// older version, a partial read while GitHub or Jira is slow, or a body that
// is not a page at all must never crash the render: every list becomes a
// list, every object an object, and what is missing takes its empty value.
// The page then shows what it has, and the sections that came up empty say so.

import type { ForYou, Layout, LaterItem, SectionKey, RailKey, ServerOrder, Sprint } from "@/lib/foryou";

const SECTION_KEYS: SectionKey[] = ["needs", "sprint", "working", "waiting", "later"];
const RAIL_KEYS: RailKey[] = ["stats", "accounts"];
const LANDINGS = ["", "foryou", "runs", "prs"] as const;

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** `v` as a list of objects (anything else in it is dropped). */
export function listOf<T = Record<string, unknown>>(v: unknown): T[] {
  return Array.isArray(v) ? (v.filter(isObject) as unknown as T[]) : [];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: unknown, or = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
const str = (v: unknown, or = ""): string => (typeof v === "string" ? v : or);

/** The person's layout; an order or rail with nothing valid in it is the default. */
export function layoutOf(v: unknown): Layout {
  const l = isObject(v) ? v : {};
  const order = strings(l.order).filter((k): k is SectionKey => SECTION_KEYS.includes(k as SectionKey));
  const rail = strings(l.rail).filter((k): k is RailKey => RAIL_KEYS.includes(k as RailKey));
  const landing = LANDINGS.includes(l.landing as (typeof LANDINGS)[number]) ? (l.landing as Layout["landing"]) : "";
  return {
    // A section left out of a saved order still shows, after the others.
    order: order.length ? [...order, ...SECTION_KEYS.filter((k) => !order.includes(k))] : [...SECTION_KEYS],
    rail: rail.length ? rail : [...RAIL_KEYS],
    hidden: strings(l.hidden),
    landing,
  };
}

function sprintOf(v: unknown): Sprint {
  if (!isObject(v)) return { state: "unavailable", detail: "", meta: null, tickets: [] };
  const states = ["ok", "not_linked", "not_connected", "app_old", "failed", "unavailable"];
  return {
    state: (states.includes(v.state as string) ? v.state : "unavailable") as Sprint["state"],
    detail: str(v.detail),
    meta: isObject(v.meta) ? (v.meta as unknown as Sprint["meta"]) : null,
    tickets: listOf(v.tickets),
  };
}

function suggestionOf(v: unknown): ForYou["accounts"]["jira"]["suggestion"] {
  // Without a name there is nobody to ask "Are you ... in Jira?" about.
  if (!isObject(v) || typeof v.account_id !== "string" || typeof v.name !== "string" || !v.name.trim()) return null;
  return {
    account_id: v.account_id,
    name: v.name,
    avatar_url: typeof v.avatar_url === "string" ? v.avatar_url : null,
    why: str(v.why),
    seen_on: strings(v.seen_on),
  };
}

function accountsOf(v: unknown): ForYou["accounts"] {
  const a = isObject(v) ? v : {};
  const gh = isObject(a.github) ? a.github : {};
  const jira = isObject(a.jira) ? a.jira : {};
  const jiraStates = ["linked", "not_linked", "not_connected"];
  return {
    github: { state: gh.state === "linked" ? "linked" : "not_linked", login: typeof gh.login === "string" ? gh.login : null },
    jira: {
      ...(jira as object),
      state: (jiraStates.includes(jira.state as string) ? jira.state : "not_connected") as ForYou["accounts"]["jira"]["state"],
      name: typeof jira.name === "string" ? jira.name : null,
      suggestion: suggestionOf(jira.suggestion),
    },
  };
}

const placed = (v: unknown): { where: string; since: string } | null =>
  isObject(v) && typeof v.where === "string" && typeof v.since === "string" ? { where: v.where, since: v.since } : null;

/** True when `v` can be a For you page at all (an object holding at least its needs or its accounts). */
export function looksLikeForYou(v: unknown): v is Record<string, unknown> {
  return isObject(v) && (isObject(v.needs) || isObject(v.accounts) || isObject(v.header));
}

/**
 * A voyage's card (kind `voyage_*`) points at its voyage page by the app's
 * full address; on this page it is a page of the same app, so it opens in
 * place, never in a new tab as an outside link would.
 */
export function voyageCard<T extends Record<string, unknown>>(item: T): T {
  if (typeof item.kind !== "string" || !item.kind.startsWith("voyage_")) return item;
  const local = (href: unknown) => (typeof href === "string" ? href.replace(/^https?:\/\/[^/]+(?=\/voyages\/)/, "") : href);
  const action = isObject(item.action) ? { ...item.action, href: local(item.action.href) } : item.action;
  return { ...item, href: local(item.href), action };
}

/** A For you page from whatever the server sent: complete, with empty values for what was missing. */
export function normalizeForYou(raw: unknown): ForYou {
  const r = (isObject(raw) ? raw : {}) as Record<string, unknown>;
  const n = isObject(r.needs) ? r.needs : {};
  const needs: ForYou["needs"] = {
    reviews: listOf(n.reviews),
    suggested_reviews: listOf(n.suggested_reviews),
    returned: listOf(n.returned),
    asks: listOf(n.asks).map(voyageCard) as unknown as ForYou["needs"]["asks"],
  };
  if (n.fix !== undefined) needs.fix = listOf(n.fix).map(voyageCard) as unknown as ForYou["needs"]["asks"];
  const working = listOf<ForYou["working"][number]>(r.working);
  const waiting = listOf<ForYou["waiting"][number]>(r.waiting);
  const count = needs.reviews.length + needs.returned.length + needs.asks.length + (needs.fix?.length ?? 0);
  const h = isObject(r.header) ? r.header : {};
  const st = isObject(r.stats) ? r.stats : {};
  const won = isObject(st.waiting_on_you) ? st.waiting_on_you : {};
  const woo = isObject(st.waiting_on_others) ? st.waiting_on_others : {};
  const prefs = isObject(r.prefs) ? r.prefs : {};
  const summary = isObject(r.suggestion_summary) ? r.suggestion_summary : {};
  const out: ForYou = {
    viewer: { name: isObject(r.viewer) ? str(r.viewer.name) : "", github: isObject(r.viewer) && typeof r.viewer.github === "string" ? r.viewer.github : null },
    header: { needs: num(h.needs, count), working: num(h.working, working.length), waiting: num(h.waiting, waiting.length) },
    needs,
    sprint: sprintOf(r.sprint),
    working,
    waiting,
    later: listOf<LaterItem>(r.later),
    stats: {
      waiting_on_you: { count: num(won.count, count), oldest: placed(won.oldest) },
      waiting_on_others: { count: num(woo.count, waiting.length), longest: placed(woo.longest) },
      review_turnaround: isObject(st.review_turnaround) ? (st.review_turnaround as unknown as NonNullable<ForYou["stats"]["review_turnaround"]>) : null,
      team_review: isObject(st.team_review) && typeof st.team_review.median_secs === "number" ? (st.team_review as unknown as NonNullable<ForYou["stats"]["review_turnaround"]>) : null,
    },
    suggestions: listOf(r.suggestions),
    suggestion_summary: {
      count: num(summary.count),
      kinds: listOf(summary.kinds),
      top: listOf(summary.top),
      batch: isObject(summary.batch) ? (summary.batch as unknown as NonNullable<ForYou["suggestion_summary"]["batch"]>) : null,
    },
    withdrawn: listOf(r.withdrawn),
    accounts: accountsOf(r.accounts),
    prefs: { layout: layoutOf(prefs.layout), muted_kinds: strings(prefs.muted_kinds) },
    synced_at: typeof r.synced_at === "string" ? r.synced_at : null,
    sources: listOf(r.sources),
  };
  if (isObject(r.waiting_summary) || Array.isArray(r.waiting_summary)) out.waiting_summary = listOf(r.waiting_summary);
  if (isObject(r.unowned)) out.unowned = { count: num(r.unowned.count), items: listOf(r.unowned.items) };
  // The server's order of the page: kept only when whole, else the page orders itself.
  if (Array.isArray(r.groups) && isObject(r.counts) && typeof r.counts.needs === "number" && (r.next === null || isObject(r.next))) {
    out.order = { next: (r.next ?? null) as ServerOrder["next"], groups: listOf(r.groups), counts: { needs: num(r.counts.needs), waiting: num(r.counts.waiting), working: num(r.counts.working), status: str(r.counts.status) }, folded: listOf(r.folded) };
  }
  if (isObject(r.kept)) {
    out.kept = {
      as_of: typeof r.kept.as_of === "string" ? r.kept.as_of : null,
      stale: r.kept.stale === true,
      signals_pending: r.kept.signals_pending === true,
      page_stale: r.kept.page_stale === true,
      updating: r.kept.updating === true,
    };
  }
  if (isObject(r.decisions_read)) out.decisions_read = { plans: r.decisions_read.plans === true, security: r.decisions_read.security === true };
  if (typeof r.version === "string") out.version = r.version;
  if (r.fallback === true) out.fallback = true;
  return out;
}

/** Navigator's slice from whatever the server sent. */
export function normalizeStuck(raw: unknown): import("@/lib/foryou").StuckSlice {
  const s = isObject(raw) ? raw : {};
  return {
    state: s.state === "ok" ? "ok" : "failed",
    detail: str(s.detail),
    items: listOf(s.items),
    later: listOf(s.later),
    as_of: typeof s.as_of === "string" ? s.as_of : null,
    stale: s.stale === true,
  };
}
