// The voyage page's words: dates as people say them, the settings in plain
// words, and the small lookups the sections share.

import type { Item, PlanApproval, PrMode, RunWhere, Voyage } from "@/lib/voyages";

const UTC = { timeZone: "UTC" } as const;
const day = (ymd: string) => new Date(`${ymd.slice(0, 10)}T00:00:00Z`);

/** "Tuesday 22 December" from "2026-12-22". */
export function longDay(ymd?: string): string {
  if (!ymd) return "";
  const d = day(ymd);
  return `${d.toLocaleDateString("en-GB", { weekday: "long", ...UTC })} ${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "long", ...UTC })}`;
}

/** "Tue 22 Dec" from "2026-12-22". */
export function shortDay(ymd?: string): string {
  if (!ymd) return "";
  const d = day(ymd);
  return `${d.toLocaleDateString("en-GB", { weekday: "short", ...UTC })} ${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "short", ...UTC })}`;
}

/** "22 Dec": an axis label. */
export function dayMonth(ymd: string): string {
  const d = day(ymd);
  return `${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "short", ...UTC })}`;
}

/** A moment, in the reader's own day: "Mon 7 Dec". */
export function onDay(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" })}`;
}

/** "16:52", the reader's own clock. */
export function clock(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export const PLAN_APPROVAL_WORDS: Record<PlanApproval, string> = {
  every: "Every item",
  milestone_first: "First item of each milestone",
  none: "None",
};

export const PR_MODE_WORDS: Record<PrMode, string> = {
  per_item: "One per item",
  stacked_milestone: "Stacked per milestone",
  shared_branch: "One shared branch",
};

export const RUN_WHERE_WORDS: Record<RunWhere, string> = {
  assignee: "Assignee decides",
  cloud: "Always the cloud",
  machine: "The assignee's machine",
  person: "A person, by hand",
  ask: "Ask for each item",
};

/** Items by id, for lanes and order lines that only carry ids. */
export function itemsById(v: Voyage): Map<string, Item> {
  return new Map((v.items ?? []).map((i) => [i.id, i]));
}

/** "ACME-517 and ACME-518": the keys an item waits on. */
export function waitKeys(item: Item, byId: Map<string, Item>): string[] {
  return (item.depends_on ?? []).map((d) => byId.get(d.item)?.key ?? d.item);
}

/** The first name: "Dana" from "Dana Ortiz". */
export const firstName = (name?: string) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** The page's address, with a tab and an item. */
export function voyagePageHref(id: string, tab?: string, item?: string): string {
  const q = new URLSearchParams({ id });
  if (tab && tab !== "overview") q.set("tab", tab);
  if (item) q.set("item", item);
  return `/voyages/detail?${q.toString()}`;
}

/** The text with `code` spans: an API line may name a file in backticks. */
export function codeParts(text: string): { code: boolean; text: string }[] {
  return text.split(/(`[^`]+`)/).filter(Boolean).map((t) => (t.startsWith("`") && t.endsWith("`") ? { code: true, text: t.slice(1, -1) } : { code: false, text: t }));
}
