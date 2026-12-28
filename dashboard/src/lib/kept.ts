"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";

/**
 * What each page last showed, for as long as this tab stays open.
 *
 * Going back to a page draws it at once from here, at its full height, so the
 * browser can put the scroll position back; the page then reads its data again
 * as it always does and the newer answer takes its place. In memory only:
 * nothing is written to the device, and signing out, changing teams or a
 * reload empties it.
 */
const MAX = 80;
const MAX_AGE_MS = 30 * 60_000;
const kept = new Map<string, { value: unknown; at: number }>();

export function readKept<T>(key: string, now = Date.now()): T | undefined {
  const k = kept.get(key);
  if (!k) return undefined;
  if (now - k.at > MAX_AGE_MS) {
    kept.delete(key);
    return undefined;
  }
  return k.value as T;
}

export function writeKept(key: string, value: unknown, now = Date.now()): void {
  // Shown again is not read again: the same value keeps its age.
  const before = kept.get(key);
  if (before && before.value === value) now = before.at;
  // The newest goes last, so the first one is the longest unused.
  kept.delete(key);
  kept.set(key, { value, at: now });
  if (kept.size > MAX) kept.delete(kept.keys().next().value as string);
}

/** Forgets everything whose key starts with `prefix`. */
export function forgetKept(prefix = ""): void {
  for (const k of [...kept.keys()]) if (k.startsWith(prefix)) kept.delete(k);
}

interface Held<T> {
  key: string;
  value: T;
  /** The value was read for this key (not the first value, and not carried over from another key). */
  own: boolean;
  /** Another key's value, on screen until this key's own is read. */
  carried?: boolean;
}

function first<T>(key: string, initial: T): Held<T> {
  const k = readKept<T>(key);
  return k === undefined ? { key, value: initial, own: false } : { key, value: k, own: true };
}

/**
 * `useState` for data a page reads, remembered under `key` (what is shown and
 * its id or filters). A new key starts from what was kept for it, else from
 * `initial`; with `carry` (a list whose filter changed) the old value stays on
 * screen until the new one is there.
 *
 * Never for what a person types: a draft belongs to its own page visit.
 *
 * An answer that comes for a key the page has left is kept for that key and
 * never shown under the new one.
 */
export function useKept<T>(key: string, initial: T, opts: { carry?: boolean } = {}): [T, Dispatch<SetStateAction<T>>] {
  const [held, setHeld] = useState<Held<T>>(() => first(key, initial));
  let now = held;
  if (held.key !== key) {
    const next = first(key, initial);
    now = !next.own && opts.carry ? { key, value: held.value, own: false, carried: true } : next;
    setHeld(now);
  }
  useEffect(() => {
    if (!held.own) return;
    if (held.value == null) kept.delete(held.key);
    else writeKept(held.key, held.value);
  }, [held]);
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    (v) =>
      setHeld((prev) => {
        const value = typeof v === "function" ? (v as (p: T) => T)(prev.value) : v;
        if (prev.key !== key) {
          if (typeof v !== "function") writeKept(key, value);
          return prev;
        }
        // A change to a carried value is still the other key's data.
        if (prev.carried && typeof v === "function") return { ...prev, value };
        return Object.is(value, prev.value) && prev.own ? prev : { key, value, own: true };
      }),
    [key],
  );
  return [now.value, set];
}
