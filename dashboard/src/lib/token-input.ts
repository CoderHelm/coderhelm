// Token counts a person types: "500K", "1.5M", "250,000".

/** "500k", "1.5M", "250,000" as tokens; null when it isn't a number. */
export function parseTokens(v: string): number | null {
  const m = v.trim().replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*([km])?$/i);
  if (!m) return null;
  const mult = { k: 1_000, m: 1_000_000 }[(m[2] ?? "").toLowerCase() as "k" | "m"] ?? 1;
  return Math.round(Number(m[1]) * mult);
}
