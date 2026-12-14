// Token counts and how close a team is to its monthly limits, shared by the
// sidebar meters, the Settings hub and the Token limit page so all three agree.

import type { RunPause, TokenLimitKind, TokenLimitUse, UsageInfo } from "./api";

/** Fired after the limit changes so the sidebar meter and banner re-read usage. */
export const USAGE_CHANGED = "coderhelm:usage-changed";

export function formatTokens(n: number): string {
  // A thousand million reads as billions: "1.15B", never "1153.1M".
  if (n >= 999_500_000) {
    const b = Math.round((n / 1_000_000_000) * 100) / 100;
    return `${b}B`;
  }
  if (n >= 100_000_000) return `${Math.round(n / 1_000_000)}M`;
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return n.toString();
}

type UsageParts = {
  tokens_in: number;
  tokens_out: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  total_tokens?: number;
};

/** The four parts, in the order they are shown everywhere. */
export function usageParts(u: UsageParts): { label: string; value: number }[] {
  return [
    { label: "New input", value: u.tokens_in },
    { label: "Read from cache", value: u.cache_read_tokens ?? 0 },
    { label: "Written to cache", value: u.cache_write_tokens ?? 0 },
    { label: "Output", value: u.tokens_out },
  ];
}

/**
 * All four parts added up: the total every meter shows. A response without
 * the cache parts (an older gateway) falls back to its own total.
 */
export function usageTotal(u: UsageParts): number {
  if (u.cache_read_tokens == null && u.cache_write_tokens == null && u.total_tokens != null) {
    return u.total_tokens;
  }
  return usageParts(u).reduce((sum, p) => sum + p.value, 0);
}

/** Read from cache ÷ (read from cache + written to cache + new input). */
export function cacheHitRate(u: UsageParts): number {
  const read = u.cache_read_tokens ?? 0;
  const denom = read + (u.cache_write_tokens ?? 0) + u.tokens_in;
  return denom > 0 ? read / denom : 0;
}

/** "71.3M tokens: New input 124K · Read from cache 61.4M · ..." for hovers. */
export function usageBreakdown(u: UsageParts): string {
  const parts = usageParts(u)
    .map((p) => `${p.label} ${formatTokens(p.value)}`)
    .join(" · ");
  return `${formatTokens(usageTotal(u))} tokens: ${parts} · Cache hit rate ${Math.round(cacheHitRate(u) * 100)}%`;
}

/**
 * A feature's name: the gateway's own (`label`), which it has for every
 * feature it counts. From a gateway that sends none, the key as words.
 */
export function featureLabel(f: { feature: string; label?: string }): string {
  if (f.label) return f.label;
  const words = f.feature.replace(/_/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Other";
}

/** "success" under 80% of the limit, "warning" from 80%, "error" at or over it. */
export function usageTone(used: number, limit: number): "success" | "warning" | "error" | "neutral" {
  if (limit <= 0) return "neutral";
  if (used >= limit) return "error";
  if (used >= limit * 0.8) return "warning";
  return "success";
}

/** Short names for each limit, as the meters and the form show them. */
export const LIMIT_LABELS: Record<TokenLimitKind, string> = {
  new_tokens: "New tokens",
  cache_read: "Cache read",
  cache_write: "Cache write",
  all_tokens: "All tokens",
};

/** What each limit counts, in plain words (hovers and the form's help). */
export const LIMIT_HELP: Record<TokenLimitKind, string> = {
  new_tokens: "New input plus output: what is sent to the model fresh and what it writes back.",
  cache_read: "Input the model reads back from the prompt cache instead of being sent again.",
  cache_write: "Input written to the prompt cache so later calls can read it back.",
  all_tokens: "All four kinds together: new input, cache reads, cache writes and output.",
};

/** The limit's name inside a sentence: "the cache read limit". */
export function limitName(kind: TokenLimitKind): string {
  return kind === "all_tokens" ? "token" : LIMIT_LABELS[kind].toLowerCase();
}

const KIND_ORDER: TokenLimitKind[] = ["new_tokens", "cache_read", "cache_write", "all_tokens"];

/**
 * Each set limit with what it counts this month, in display order. A response
 * without `limits` (an older gateway) falls back to its single `max_tokens`.
 */
export function usageLimits(u: UsageInfo): TokenLimitUse[] {
  if (u.limits) {
    return u.limits
      .filter((l) => l.max > 0)
      .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  }
  if (u.max_tokens > 0) {
    return [{ kind: u.limit_counts_cache ? "all_tokens" : "new_tokens", max: u.max_tokens, used: u.counted_tokens ?? u.total_tokens }];
  }
  return [];
}

/** The first limit the team has reached this month, if any. */
export function reachedLimit(u: UsageInfo): TokenLimitUse | undefined {
  return usageLimits(u).find((l) => l.used >= l.max);
}

/** The most urgent tone across the set limits. */
export function limitsTone(limits: TokenLimitUse[]): "success" | "warning" | "error" | "neutral" {
  const tones = limits.map((l) => usageTone(l.used, l.max));
  if (tones.includes("error")) return "error";
  if (tones.includes("warning")) return "warning";
  return tones.length > 0 ? "success" : "neutral";
}

/** Share of a limit used, 0 to 100. */
export function limitPct(l: TokenLimitUse): number {
  return l.max > 0 ? Math.min(100, Math.round((l.used / l.max) * 100)) : 0;
}

/** Bar color class for a limit's tone. */
export function limitBarClass(l: TokenLimitUse): string {
  const tone = usageTone(l.used, l.max);
  return tone === "error" ? "bg-bad-solid" : tone === "warning" ? "bg-warn-solid" : "bg-good-solid";
}

/** A date and time in the viewer's own time zone: "Tue, Dec 1, 7:00 PM EST". */
export function formatWhenLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

/** What a paused run's status reads as: never "needs a person", since it starts again by itself. */
export function pauseLabel(kind: string | null | undefined): string | null {
  if (kind === "token_limit") return "Paused";
  if (kind === "token_room") return "Waiting for token room";
  if (kind === "daily_limit") return "Paused for today";
  if (kind === "plan_limit") return "Waiting: Free plan limit reached";
  if (kind === "no_model_key") return "Waiting: connect your model provider";
  return null;
}

/**
 * The run page's one line for a run held by the monthly token limit, with the
 * time it starts again in the viewer's zone. An unknown kind gets the
 * gateway's own line.
 */
export function pauseLine(p: RunPause): string {
  const when = formatWhenLocal(p.resumes_at);
  if (p.kind === "token_limit") {
    return `Paused: this month's token limit is used up (${formatTokens(p.used)} of ${formatTokens(p.max)}). Resumes by itself on ${when} when the month turns, or as soon as an admin raises the limit.`;
  }
  if (p.kind === "daily_limit") {
    return p.max > 0
      ? `Paused: ${p.limit} reached its daily limit. Resumes by itself on ${when} when the day turns, or as soon as an admin resumes it or raises the limit on Settings, Budget.`
      : `Paused: ${p.limit} is turned off on the Token limits page. Goes on as soon as an admin turns it on again.`;
  }
  if (p.kind === "token_room" && p.room != null && p.need != null) {
    return `Waiting for token room: this month's limit has ${formatTokens(p.room)} left and a run like this takes about ${formatTokens(p.need)}. Starts by itself on ${when} when the month turns, or as soon as an admin raises the limit.`;
  }
  return p.line;
}

/**
 * The limit closest to running out that is at a warning level (80 or 95
 * percent) but not yet reached, as the gateway grades it. A reached limit has
 * its own banner.
 */
export function warnedLimit(u: UsageInfo): (TokenLimitUse & { warn_level: 80 | 95 }) | undefined {
  const warned = (u.limits ?? [])
    .filter((l) => l.max > 0 && l.used < l.max && (l.warn_level === 80 || l.warn_level === 95))
    .sort((a, b) => (b.warn_level ?? 0) - (a.warn_level ?? 0) || b.used / b.max - a.used / a.max);
  return warned[0] as (TokenLimitUse & { warn_level: 80 | 95 }) | undefined;
}

/** The dismissal key for a warning: shown once per month, limit and level. */
export function warnBannerId(month: string | undefined, l: TokenLimitUse): string {
  return `token-limit-warn:${month ?? ""}:${l.kind}:${l.warn_level ?? 0}`;
}
