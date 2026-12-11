// The Pull requests overview's words and pure helpers. The server decides each
// pull request's one plain status and writes every sentence; this file only
// gives each status its look (a colour, a shape and its words, never colour
// alone), says durations in words, and builds the links.

import type { MergeTally, OverviewMissing, PrStatus, PrsOverview } from "@/lib/api";
import type { Shape, Tone } from "@/components/list/status";
import { prPanelHref } from "@/lib/links";

export interface Look {
  tone: Tone;
  shape: Shape;
  /** A fill for SVG marks. */
  fill: string;
  /** A background for bars and legend swatches. */
  bg: string;
}

const LOOK: Record<PrStatus, Look> = {
  ready: { tone: "success", shape: "check", fill: "fill-good-solid", bg: "bg-good-solid" },
  needs_answer: { tone: "attention", shape: "flag", fill: "fill-severe-solid", bg: "bg-severe-solid" },
  review: { tone: "waiting", shape: "diamond", fill: "fill-warn-solid", bg: "bg-warn-solid" },
  changes: { tone: "attention", shape: "return", fill: "fill-severe-solid", bg: "bg-severe-solid" },
  checks_failing: { tone: "danger", shape: "cross", fill: "fill-bad-solid", bg: "bg-bad-solid" },
  conflicts: { tone: "danger", shape: "triangle", fill: "fill-bad-solid", bg: "bg-bad-solid" },
  waiting_on_pr: { tone: "waiting", shape: "link", fill: "fill-warn-solid", bg: "bg-warn-solid" },
  checks_running: { tone: "queued", shape: "ring", fill: "fill-info-solid", bg: "bg-info-solid" },
  coderhelm: { tone: "live", shape: "hexagon", fill: "fill-info-solid", bg: "bg-info-solid" },
  merging: { tone: "merged", shape: "bars", fill: "fill-done-solid", bg: "bg-done-solid" },
  draft: { tone: "muted", shape: "ring", fill: "fill-line-emphasis", bg: "bg-line-emphasis" },
  forgotten: { tone: "muted", shape: "square", fill: "fill-fg-subtle", bg: "bg-fg-subtle" },
  unknown: { tone: "neutral", shape: "square", fill: "fill-fg-muted", bg: "bg-fg-muted" },
};

/** A status's look; a code this page doesn't know yet still has one. */
export function lookOf(status: string | null | undefined): Look {
  return LOOK[(status ?? "unknown") as PrStatus] ?? LOOK.unknown;
}

/** "45 minutes", "11 hours", "3 days": the same words the server writes. */
export function durWords(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "";
  const s = Math.max(0, secs);
  const n = (v: number, w: string) => `${v} ${w}${v === 1 ? "" : "s"}`;
  if (s < 3600) return n(Math.max(1, Math.floor(s / 60)), "minute");
  if (s < 36 * 3600) return n(Math.round(s / 3600), "hour");
  return n(Math.round(s / 86_400), "day");
}

/** How long something has waited, from when it started: "3 days". */
export function waitedWords(since: string | null | undefined, now = Date.now()): string {
  if (!since) return "";
  const t = Date.parse(since);
  if (Number.isNaN(t)) return "";
  return durWords((now - t) / 1000);
}

/** "58%". */
export function pct(share: number | null | undefined): string {
  if (share == null || !Number.isFinite(share)) return "";
  return `${Math.round(share * 100)}%`;
}

export interface Scope {
  org: string;
  repo: string;
}

function scopeQuery(scope: Scope): URLSearchParams {
  const q = new URLSearchParams();
  if (scope.org) q.set("org", scope.org);
  if (scope.repo) q.set("repo", scope.repo);
  return q;
}

/** The list, in this scope, showing the pull requests of these statuses. */
export function listHref(scope: Scope, statuses: string[] = []): string {
  const q = scopeQuery(scope);
  if (statuses.length) q.set("status", statuses.join(","));
  const s = q.toString();
  return `/prs${s ? `?${s}` : ""}`;
}

/** The list with one pull request's detail open. */
export function prHref(key: string, scope: Scope): string {
  const q = scopeQuery(scope);
  const m = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(key);
  return (m && prPanelHref(m[1], Number(m[2]), q)) || `/prs?${q.toString()}`;
}

/** "Sun Jan 11, 09:12": one readable date and time. */
export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(/,/g, "");
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}

/** What the backend said it can't give for this path. */
export function missingFor(o: PrsOverview | null, path: string): OverviewMissing | undefined {
  return (o?.missing ?? []).find((m) => m.path === path || m.path.startsWith(`${path}.`));
}

/** Every open pull request in one group or the forgotten line: the counts the page shows add up to the total. */
export function countsAgree(o: PrsOverview): boolean {
  const inGroups = o.groups.reduce((n, g) => n + g.count, 0) + (o.forgotten?.count ?? 0);
  const stuck = o.groups.filter((g) => g.stuck).reduce((n, g) => n + g.count, 0);
  const ready = o.groups.find((g) => g.code === "ready")?.count ?? 0;
  return inGroups === o.total && o.headline.stuck === stuck && o.headline.ready === ready;
}

/** A tally's closed-without-merging counts, in plain words: "38 dropped". */
export function fateCounts(t: MergeTally): { fate: "dropped" | "cleaned_up" | "replaced"; n: number; words: string }[] {
  return (
    [
      { fate: "dropped", n: t.dropped, words: "dropped" },
      { fate: "cleaned_up", n: t.cleaned_up, words: "old ones cleaned up" },
      { fate: "replaced", n: t.replaced, words: "replaced by another pull request" },
    ] as const
  ).filter((x) => x.n > 0).map((x) => ({ ...x }));
}

const COMMIT_TYPES = "feat|fix|chore|docs|refactor|test|tests|perf|build|ci|style|revert|deps";
const TICKET = /^\[?([A-Z][A-Z0-9]+-\d+)\]?[:\s-]+/;
const CONVENTIONAL = new RegExp(`^(?:${COMMIT_TYPES})(?:\\([^)]*\\))?!?:\\s*`, "i");

/** A title as a person reads it: a "fix(cart):" prefix dropped, a ticket key kept apart to show muted. */
export function cleanTitle(title: string): { ticket: string | null; text: string } {
  let t = title.trim();
  let ticket: string | null = null;
  for (let i = 0; i < 3; i++) {
    const k = TICKET.exec(t);
    if (k && !ticket) {
      ticket = k[1];
      t = t.slice(k[0].length);
      continue;
    }
    const c = CONVENTIONAL.exec(t);
    if (c && c[0].length < t.length) {
      t = t.slice(c[0].length);
      continue;
    }
    break;
  }
  return { ticket, text: t ? t[0].toUpperCase() + t.slice(1) : title };
}

/** The org every key here shares, when there is exactly one: rows then say "web#12", not "acme/web#12". */
export function sharedOrg(keys: string[]): string | null {
  const orgs = new Set(keys.map((k) => k.split("/")[0]));
  return orgs.size === 1 ? [...orgs][0] : null;
}

/** "web#12" when the org is shared, else the whole key. */
export function shortKey(key: string, org: string | null): string {
  return org && key.startsWith(`${org}/`) ? key.slice(org.length + 1) : key;
}

/** The one thing to do on a pull request of a group, and where it is done on GitHub. */
export function actionOf(code: string, url: string | null | undefined): { words: string; href: string } | null {
  if (!url) return null;
  switch (code) {
    case "ready":
      return { words: "Merge", href: url };
    case "needs_answer":
      return { words: "Answer", href: url };
    case "conflicts":
      return { words: "Update branch", href: url };
    case "checks_failing":
      return { words: "Open checks", href: `${url}/checks` };
    case "review":
      return { words: "Review", href: `${url}/files` };
    case "changes":
      return { words: "Open", href: url };
    default:
      return { words: "Open", href: url };
  }
}
