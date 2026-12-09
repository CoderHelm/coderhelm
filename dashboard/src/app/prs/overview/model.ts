// The Pull requests overview's words and pure helpers: one look per stage and
// per repo health (a label, a tone and a shape, never colour alone), the
// compact durations, where each number links, and what the backend said it
// can't give yet. The server computes every number; nothing here derives one.

import type { OverviewLink, OverviewMissing, OverviewUnavailable, PrStage, PrsOverview, RepoHealth } from "@/lib/api";
import type { Shape, Tone } from "@/components/list/status";
import { prPanelHref } from "@/lib/links";

export interface Look {
  label: string;
  short: string;
  tone: Tone;
  shape: Shape;
}

/** The six stages, in the strip's order. */
export const STAGES: (Look & { stage: PrStage })[] = [
  { stage: "draft", label: "Draft", short: "Draft", tone: "muted", shape: "ring" },
  { stage: "first_review", label: "Waiting for first review", short: "First review", tone: "waiting", shape: "diamond" },
  { stage: "in_review", label: "In review", short: "In review", tone: "attention", shape: "return" },
  { stage: "blocked", label: "Blocked", short: "Blocked", tone: "danger", shape: "triangle" },
  { stage: "coderhelm_working", label: "CoderHelm working", short: "CoderHelm", tone: "live", shape: "hexagon" },
  { stage: "approved", label: "Approved, not merged", short: "Approved", tone: "success", shape: "check" },
];

export function stageLook(stage: string): Look {
  return STAGES.find((s) => s.stage === stage) ?? { label: stage, short: stage, tone: "neutral", shape: "square" };
}

/**
 * One fill per stage for the mix bar. Each segment also carries its stage in
 * words (its title and the legend's shapes), so no reader needs the colour.
 */
export const STAGE_FILL: Record<PrStage, string> = {
  draft: "bg-line-emphasis",
  first_review: "bg-warn-solid",
  in_review: "bg-severe-solid",
  blocked: "bg-bad-solid",
  coderhelm_working: "bg-info-solid",
  approved: "bg-good-solid",
};

/** The ordered health scale, with "quiet" its own grey state. */
export const HEALTH: Record<RepoHealth, Look & { rank: number }> = {
  healthy: { label: "Healthy", short: "Healthy", tone: "success", shape: "check", rank: 1 },
  at_risk: { label: "At risk", short: "At risk", tone: "waiting", shape: "diamond", rank: 2 },
  slipping: { label: "Slipping", short: "Slipping", tone: "danger", shape: "triangle", rank: 3 },
  quiet: { label: "Quiet", short: "Quiet", tone: "muted", shape: "ring", rank: 0 },
};

export function healthLook(h: string): Look & { rank: number } {
  return HEALTH[h as RepoHealth] ?? { label: h, short: h, tone: "neutral", shape: "square", rank: 0 };
}

/** "45s", "6m", "19h", "3.1d", "14d": one compact duration. */
export function dur(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "";
  const s = Math.max(0, secs);
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86_400) return `${Math.round(s / 3600)}h`;
  const d = s / 86_400;
  return d < 10 ? `${(Math.round(d * 10) / 10).toString()}d` : `${Math.round(d)}d`;
}

/** "3.1 days", "19 hours": the long form for screen readers and titles. */
export function durLong(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "";
  const s = Math.max(0, secs);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (s < 3600) return plural(Math.max(1, Math.round(s / 60)), "minute");
  if (s < 86_400) return plural(Math.round(s / 3600), "hour");
  const d = Math.round((s / 86_400) * 10) / 10;
  return `${d} day${d === 1 ? "" : "s"}`;
}

/** "58%". */
export function pct(share: number | null | undefined): string {
  if (share == null || !Number.isFinite(share)) return "";
  return `${Math.round(share * 100)}%`;
}

/** "+6", "-2", "0": a week-over-week change in neutral words. */
export function signed(n: number | null | undefined): string {
  if (n == null) return "";
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

export interface Scope {
  org: string;
  repo: string;
}

/** The query string of a scope: org, then repo. */
function scopeQuery(scope: Scope): URLSearchParams {
  const q = new URLSearchParams();
  if (scope.org) q.set("org", scope.org);
  if (scope.repo) q.set("repo", scope.repo);
  return q;
}

/** Where a link goes: the list with its filter in the scope, the overview, or GitHub. */
export function hrefOf(link: OverviewLink | null | undefined, scope: Scope): string | null {
  if (!link) return null;
  if (link.github) return link.github;
  if (link.overview !== undefined) {
    const q = new URLSearchParams(link.overview);
    const out = scopeQuery({ org: scope.org || (q.get("repo") ?? "").split("/")[0], repo: "" });
    for (const [k, v] of q) out.set(k, v);
    const s = out.toString();
    return `/prs/overview${s ? `?${s}` : ""}`;
  }
  if (link.list !== undefined) {
    const q = scopeQuery(scope);
    for (const [k, v] of new URLSearchParams(link.list)) q.set(k, v);
    const s = q.toString();
    return `/prs${s ? `?${s}` : ""}`;
  }
  return null;
}

/** The list with one pull request's detail open. */
export function prHref(key: string, scope: Scope): string {
  const q = scopeQuery(scope);
  const m = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(key);
  return (m && prPanelHref(m[1], Number(m[2]), q)) || `/prs?${q.toString()}`;
}

export function isExternal(href: string): boolean {
  return /^https?:\/\//.test(href);
}

/** What the backend said it can't give for this path (or anything under it). */
export function missingFor(o: PrsOverview | null, path: string): OverviewMissing | undefined {
  return (o?.missing ?? []).find((m) => m.path === path || m.path.startsWith(`${path}.`));
}

/** The short words for a gap: "Not enough history yet", "Not recorded yet" or "Too few to rate yet" (tested in e2e/prs-overview-model.spec.ts). */
export function gapWords(m: OverviewMissing | undefined): string {
  if (m?.reason === "unavailable") return "Not available";
  return m?.reason === "not_recorded" ? "Not recorded yet" : m?.reason === "few" ? "Too few to rate yet" : "Not enough history yet";
}

/** What GitHub didn't return of one kind (`reviews`, `checks`, `rules`), when it didn't. */
export function unavailableFor(o: PrsOverview | null, what: string): OverviewUnavailable | undefined {
  return (o?.unavailable ?? []).find((u) => u.what === what);
}

/** The window in words: "Last 7 days vs the 8 weeks before". */
export function windowWords(win: string): string {
  const days = Number.parseInt(win, 10) || 7;
  return `Last ${days} days vs the 8 weeks before`;
}

export const WINDOWS = [
  { value: "7d", label: "Last 7 days" },
  { value: "14d", label: "Last 14 days" },
  { value: "28d", label: "Last 28 days" },
];

/** "Sun Jan 11, 09:12": the one readable date and time, with its weekday. */
export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(/,/g, "");
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}

/** "Sun Jan 4": a day with its weekday. */
export function dayWords(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(/,/g, "");
}

/** "3h 10m", "2d 3h": a span of time, two units at most. */
export function span(secs: number | null | undefined): string {
  if (secs == null) return "";
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86_400) {
    const h = Math.floor(secs / 3600);
    const m = Math.round((secs % 3600) / 60);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(secs / 86_400);
  const h = Math.round((secs % 86_400) / 3600);
  return h ? `${d}d ${h}h` : `${d}d`;
}
