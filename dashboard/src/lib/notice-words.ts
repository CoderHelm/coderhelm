// The words of the shell's notice stack and of every "N more" control, kept
// apart from React so they can be tested on their own
// (`node --test scripts/notice-words.test.mjs`).

import type { TokenLimitKind } from "./api";

/** "1 more notice", "3 more notices": what a "more" control shows, counted. */
export function moreWords(n: number, noun: string, plural = `${noun}s`): string {
  return `${n} more ${n === 1 ? noun : plural}`;
}

/** The stack's toggle: how many wait when folded, "Show fewer" when open. */
export function stackToggleWords(waiting: number, open: boolean): string {
  return open ? "Show fewer" : moreWords(waiting, "notice");
}

/** The stack's name for screen readers: "2 notices". */
export function stackLabel(count: number): string {
  return count === 1 ? "1 notice" : `${count} notices`;
}

/**
 * Which notices the stack shows: the first only while folded, all of them
 * once opened. A stack of one is never "open" (there is nothing to open).
 */
export function shownNotices<T>(items: T[], open: boolean): { shown: T[]; waiting: number; canOpen: boolean } {
  const canOpen = items.length > 1;
  const shown = canOpen && open ? items : items.slice(0, 1);
  return { shown, waiting: Math.max(0, items.length - 1), canOpen };
}

/** A token kind in plain words, as a sentence says it: "cached reads". */
export const LIMIT_TERMS: Record<TokenLimitKind, string> = {
  new_tokens: "new tokens",
  cache_read: "cached reads",
  cache_write: "cache writes",
  all_tokens: "tokens",
};

/** One line on what a token kind is, for the hint beside its name. */
export const LIMIT_TERM_HINTS: Partial<Record<TokenLimitKind, string>> = {
  new_tokens: "Text sent to the model for the first time, plus what it writes back.",
  cache_read: "Text the model already read once and reads again from its cache. The cheapest kind of token.",
  cache_write: "Text saved to the model's cache so later calls can read it back cheaply.",
};

/** What the person reading a limit banner can do about it. */
export function limitNextStep(canRaise: boolean): { sentence: string; action: string } {
  return canRaise
    ? { sentence: "Raise the limit to keep runs going.", action: "Raise the limit" }
    : { sentence: "Ask an admin to raise it.", action: "See usage" };
}
