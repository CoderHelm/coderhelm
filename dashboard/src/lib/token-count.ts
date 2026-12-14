// How model use reads to a person: in tokens, everywhere but Settings, Budget,
// which keeps dollars. One formatter so every page says it the same way; the
// platform's `token_limits::tokens_text` writes the same words in emails, PR
// notes and run notes.

/** "1.2M", "840K", "8.4K", "900", "1.15B": a token count in a few characters. */
export function tokenShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  const trim = (v: number, digits: number) => v.toFixed(digits).replace(/\.0+$/, "");
  if (n >= 999_500_000) return `${trim(n / 1e9, 2)}B`;
  if (n >= 100_000_000) return `${Math.round(n / 1e6)}M`;
  if (n >= 999_500) return `${trim(n / 1e6, 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1e3)}K`;
  if (n >= 1_000) return `${trim(n / 1e3, 1)}K`;
  return String(Math.round(n));
}

/** "1.2M tokens", "840K tokens", "1 token". */
export function tokenCount(n: number): string {
  return Math.round(n) === 1 ? "1 token" : `${tokenShort(n)} tokens`;
}

/** "1.2M to 1.8M tokens"; one number when both ends round the same. */
export function tokenRange(low: number, high: number): string {
  const a = tokenShort(low);
  const b = tokenShort(high);
  return a === b ? `${a} tokens` : `${a} to ${b} tokens`;
}
