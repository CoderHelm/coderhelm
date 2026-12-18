// When CoderHelm starts a ticket: now, or after another ticket merges (or is
// in staging or production). The order rules hold the start, so "after" is a
// rule like any other; what is here reads what holds a ticket now, and gives
// the ticket with its start in one request.
//
// An older server ignores `start_after`. Its preview doesn't say it takes it,
// and then the rule is added first and the ticket given only once it stands:
// a ticket is never started at once when the person asked for "after".

import { api, ApiError } from "./api";
import { foryouApi, type GivePreview } from "./foryou";
import { CONDITION_OPTIONS, wouldCycle, type Condition, type CourseData, type CourseItem, type CourseSuggestion, type Rule } from "./navigator";
import { runActive } from "./ticket-words";

export type Start =
  | { kind: "now" }
  /** The order as it stands: every rule that holds the ticket stays. */
  | { kind: "keep" }
  | { kind: "after"; ticket: string; condition: Condition };

/** One rule that holds a ticket's start, not met yet. */
export interface Hold {
  rule_id: string;
  /** Null for "after the rest of the sprint is out". */
  ticket: string | null;
  condition: Condition;
  /** To follow "Waiting for": "ACME-9 to merge". */
  waits_for: string;
  unknown: string | null;
}

const conditionOf = (waitsFor: string): Condition => (/staging/.test(waitsFor) ? "on_staging" : /production/.test(waitsFor) ? "in_production" : "merged");
const TO: Record<Condition, string> = { merged: "to merge", on_staging: "to reach staging", in_production: "to reach production" };

const holdOf = (rule_id: string, waits_for: string, unknown: string | null | undefined): Hold => ({
  rule_id,
  waits_for,
  ticket: /^([A-Z][A-Z0-9_]*-\d+) /.exec(waits_for)?.[1] ?? null,
  condition: conditionOf(waits_for),
  unknown: unknown || null,
});

/** The unmet rules that hold the ticket's start. An older server says only the rule's text. */
export function holdsOf(it: Pick<CourseItem, "waits_on">): Hold[] {
  return it.waits_on
    .filter((w) => !w.met && (w.holds_start ?? !/^Merge held/.test(w.text)))
    .map((w) => holdOf(w.rule_id, w.waits_for ?? (/^Waits on (.+)$/.exec(w.text)?.[1] || "the rest of the sprint to be out"), w.unknown_reason));
}

/** "ACME-9 merges": to follow "after". */
export const afterWords = (ticket: string, condition: Condition) => `${ticket} ${CONDITION_OPTIONS.find((c) => c.value === condition)?.label}`;
/** "ACME-9 to merge": to follow "Waiting for". */
export const waitWords = (ticket: string, condition: Condition) => `${ticket} ${TO[condition]}`;
export const holdWords = (h: Hold) => (h.ticket ? afterWords(h.ticket, h.condition) : "the rest of the sprint is out");
export const holdsWords = (hs: Hold[]) => hs.map(holdWords).join(" and ");

/** "ACME-9 to merge and ACME-7 to reach staging". */
export const waitingFor = (hs: Hold[]) => hs.map((h) => h.waits_for).join(" and ");

const UNSTARTED = new Set(["to_plan", "ready", "building"]);
/** What a ticket CoderHelm has is held by, before CoderHelm has started it; empty when it isn't waiting. */
export function waitingOnOrder(it: CourseItem): Hold[] {
  if (it.assignee.kind !== "coderhelm" || !UNSTARTED.has(it.stage) || runActive(it)) return [];
  return holdsOf(it);
}

/** The order CoderHelm suggests for `key`: the ticket to start after, and why. */
export function suggestedStart(suggestions: CourseSuggestion[], rules: Rule[], key: string): { s: CourseSuggestion; ticket: string; condition: Condition } | null {
  for (const s of suggestions) {
    const p = s.action.kind === "add_rule" ? s.action.payload : null;
    if (!p || p.kind !== "start_after" || (p.subject_key ?? p.subject) !== key) continue;
    const ticket = String(p.object_key ?? p.object ?? "");
    if (ticket && !wouldCycle(rules, key, ticket)) return { s, ticket, condition: (p.condition as Condition | null) ?? "merged" };
  }
  return null;
}

/** "ACME-9 has merged already", when what the person picked has happened. Null when it hasn't, or isn't known. */
export function metWords(other: CourseItem | undefined, condition: Condition): string | null {
  if (!other) return null;
  if (other.stage === "done") return `${other.key} is done in Jira`;
  const merged = other.stage === "merged" || other.stage === "deployed";
  if (condition === "merged") return merged ? `${other.key} has merged already` : null;
  const live = other.stage === "deployed" || other.deploy?.production?.state === "deployed";
  if (condition === "in_production") return live ? `${other.key} is in production already` : null;
  return live || other.deploy?.staging?.state === "deployed" ? `${other.key} is in staging already` : null;
}

/** Why the deploys the person waits for can't be seen, or null. */
export function unseenDeploy(other: CourseItem | undefined, condition: Condition): string | null {
  const d = condition === "merged" ? null : other?.deploy?.[condition === "on_staging" ? "staging" : "production"];
  return d?.state === "unknown" ? d.reason || "its deploys aren’t connected" : null;
}

// ── Giving and changing ────────────────────────────────────────────────

export interface GiveAnswer {
  state: string;
  ticket: string;
  message: string;
  plan_first?: boolean;
}

/** Whether this server saves the order and gives the ticket as one action. */
export const takesStart = (p: GivePreview | null) => p?.start?.after === true;
export const holdsIn = (p: GivePreview): Hold[] | null => p.start?.waits.map((w) => holdOf(w.rule_id, w.waits_for, w.unknown)) ?? null;

const missing = (e: unknown) => e instanceof ApiError && [404, 405, 501].includes(e.status);
/** Whether `start` is what already holds the ticket. */
export const sameAs = (start: Start, holds: Hold[]) => start.kind === "after" && holds.length === 1 && holds[0].ticket === start.ticket && holds[0].condition === start.condition;

async function addAfter(key: string, start: Extract<Start, { kind: "after" }>): Promise<Rule> {
  try {
    return await api.courseAddRule({ subject_key: key, kind: "start_after", object_key: start.ticket, condition: start.condition });
  } catch (e) {
    if (missing(e)) throw new Error("This CoderHelm can’t hold a ticket for another one yet, so nothing was given. It can after the next update.");
    throw e;
  }
}

/** Puts back rules that were taken away for a change that didn't go through. */
async function putBack(rules: Rule[]) {
  for (const r of rules) {
    await api.courseAddRule({ subject_key: r.subject_key, kind: r.kind, ...(r.object_key ? { object_key: r.object_key } : {}), ...(r.condition ? { condition: r.condition } : {}) }).catch(() => {});
  }
}

/** Takes away the rules that hold the ticket; on a failure, puts back the ones already gone. */
async function dropHolds(holds: Hold[], rules: Rule[]): Promise<Rule[]> {
  const gone: Rule[] = [];
  for (const h of holds) {
    try {
      await api.courseRemoveRule(h.rule_id);
    } catch (e) {
      await putBack(gone);
      throw e;
    }
    const r = rules.find((x) => x.id === h.rule_id);
    if (r) gone.push(r);
  }
  return gone;
}

/** Gives the ticket to CoderHelm with its start. `holds` is what holds it now. */
export async function giveTicket(key: string, planFirst: boolean, start: Start, ctx: { atOnce: boolean; holds: Hold[]; rules: Rule[]; where?: import("@/components/local/where-choice").WhereTo; planOn?: "mac" | "cloud" }): Promise<GiveAnswer> {
  const { atOnce, holds, rules, where, planOn } = ctx;
  if (start.kind === "keep" || sameAs(start, holds) || (start.kind === "now" && !holds.length)) return foryouApi.give(key, planFirst, {}, where, planOn);
  if (atOnce) {
    return foryouApi.give(key, planFirst, start.kind === "after" ? { start_after: { ticket: start.ticket, condition: start.condition } } : { start_now: true }, where, planOn);
  }
  if (start.kind === "now") {
    const gone = await dropHolds(holds, rules);
    try {
      return await foryouApi.give(key, planFirst, {}, where, planOn);
    } catch (e) {
      await putBack(gone);
      throw e;
    }
  }
  const rule = await addAfter(key, start);
  try {
    const r = await foryouApi.give(key, planFirst, {}, where, planOn);
    const then = planFirst ? "then plans it by itself and asks for your OK before it codes" : "then starts by itself";
    return { ...r, state: "waiting", message: `CoderHelm has ${key}. It waits for ${waitWords(start.ticket, start.condition)}, ${then}.` };
  } catch (e) {
    await api.courseRemoveRule(rule.id).catch(() => {});
    throw e;
  }
}

/** Changes when a ticket CoderHelm already has starts: now, or after another ticket. */
export async function changeStart(key: string, start: Start): Promise<string> {
  try {
    const r = await foryouApi.changeStart(key, start.kind === "after" ? { ticket: start.ticket, condition: start.condition } : null);
    return r.message;
  } catch (e) {
    if (!missing(e)) throw e;
  }
  // An older server: the rules themselves, which the waiting run reads on its
  // next look.
  const d: CourseData = await api.course(undefined, undefined, "everyone");
  const it = d.items.find((i) => i.key === key);
  const holds = it ? holdsOf(it) : [];
  if (start.kind === "after" && !sameAs(start, holds)) await addAfter(key, start);
  await dropHolds(start.kind === "after" ? holds.filter((h) => !(h.ticket === start.ticket && h.condition === start.condition)) : holds, d.rules);
  return start.kind === "after" ? `${key} now waits for ${waitWords(start.ticket, start.condition)}. CoderHelm starts it by itself then.` : `CoderHelm starts ${key} within 15 minutes.`;
}
