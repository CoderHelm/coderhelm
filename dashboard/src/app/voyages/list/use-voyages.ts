"use client";

// The Voyages list, a page at a time from the server. Each tab and search
// keeps what it loaded, so going back to a tab shows it at once (and looks
// again quietly); a tab not seen yet keeps the last one on screen, dimmed,
// until its first page arrives, so the page never goes blank or jumps.
// An answer for a tab or search the person has already left is dropped.

import { useCallback, useEffect, useRef, useState } from "react";
import { forgetKept, readKept, writeKept } from "@/lib/kept";
import { voyagesApi, type VoyageList, type VoyageSummary } from "@/lib/voyages";

export interface Loaded {
  /** The pages so far, joined. */
  list: VoyageList;
  /** Where the next page starts; none at the end. */
  next?: string;
}

export const PAGE = 25;
/** A read with no answer after this long no longer holds up the next look. */
const STUCK_MS = 15_000;
const KEPT = "voyages:";

const keyOf = (tab: string, q: string) => `${KEPT}${tab}\u0000${q}`;

export function useVoyages(tab: string, q: string) {
  // Kept for the tab (lib/kept.ts), so coming back from a voyage shows the list as it was.
  const [shown, setShown] = useState<{ key: string; data: Loaded } | null>(() => {
    const data = readKept<Loaded>(keyOf(tab, q));
    return data ? { key: keyOf(tab, q), data } : null;
  });
  const [loading, setLoading] = useState(!shown);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const want = useRef(keyOf(tab, q));
  want.current = keyOf(tab, q);
  // The newest read, and the changes made to the rows meanwhile: an answer from
  // before a reorder or a "Load more" would undo it, so it is dropped.
  const reads = useRef(0);
  // Counted per list: what happens to one never drops another one's read.
  const changes = useRef(new Map<string, number>());
  const changed = useCallback((key: string) => void changes.current.set(key, (changes.current.get(key) ?? 0) + 1), []);
  // When the newest read began; 0 once it has ended.
  const reading = useRef(0);

  const fetchFirst = useCallback(
    (quiet: boolean) => {
      const key = keyOf(tab, q);
      const mine = ++reads.current;
      const since = changes.current.get(key);
      reading.current = Date.now();
      const current = () => mine === reads.current && since === changes.current.get(key);
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      // As many pages as are shown, so "Load more" rows stay on the way back.
      const pages = Math.min(Math.max(1, Math.ceil((readKept<Loaded>(key)?.list.voyages.length ?? 0) / PAGE)), 10);
      const read = async (): Promise<Loaded> => {
        const ask = (cursor?: string) => voyagesApi.listVoyages({ tab, q: q || undefined, limit: String(PAGE), cursor });
        const list = await ask();
        const voyages = [...list.voyages];
        let next = list.next_cursor;
        for (let n = 1; n < pages && next && current(); n++) {
          const page = await ask(next);
          const seen = new Set(voyages.map((v) => v.id));
          voyages.push(...page.voyages.filter((v) => !seen.has(v.id)));
          next = page.next_cursor;
        }
        return { list: { ...list, voyages }, next };
      };
      return read()
        .then((data) => {
          if (!current()) return;
          writeKept(key, data);
          if (want.current === key) {
            setShown({ key, data });
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (want.current === key && current() && !quiet) setError(e instanceof Error ? e.message : "The voyages didn't load.");
        })
        .finally(() => {
          if (mine === reads.current) reading.current = 0;
          if (want.current === key && mine === reads.current) setLoading(false);
        });
    },
    [tab, q],
  );

  useEffect(() => {
    const key = keyOf(tab, q);
    const kept = readKept<Loaded>(key);
    setMore("idle");
    if (kept) {
      // Shown at once from what this tab loaded before; fresh in a moment.
      setShown({ key, data: kept });
      setLoading(false);
      setError(null);
      void fetchFirst(true);
    } else {
      void fetchFirst(false);
    }
  }, [tab, q, fetchFirst]);

  const loadMore = useCallback(() => {
    const cur = shown;
    if (!cur?.data.next || more === "loading") return;
    const key = cur.key;
    // Another tab's rows, or a first read under way: its answer comes first.
    if (key !== want.current || loading) return;
    // The read this one replaces is made again after it.
    const again = !!reading.current;
    changed(key);
    setMore("loading");
    voyagesApi
      .listVoyages({ tab, q: q || undefined, limit: String(PAGE), cursor: cur.data.next })
      .then((page) => {
        // A look that began meanwhile was for fewer rows.
        const rerun = again || !!reading.current;
        changed(key);
        const prev = readKept<Loaded>(key) ?? cur.data;
        const seen = new Set(prev.list.voyages.map((v) => v.id));
        const data: Loaded = {
          list: { ...prev.list, counts: page.counts, voyages: [...prev.list.voyages, ...page.voyages.filter((v) => !seen.has(v.id))] },
          next: page.next_cursor,
        };
        writeKept(key, data);
        if (want.current === key) setShown({ key, data });
        setMore("idle");
        if (rerun && want.current === key) void fetchFirst(true);
      })
      .catch(() => {
        setMore("failed");
        if (again && want.current === key) void fetchFirst(true);
      });
  }, [shown, more, loading, tab, q, fetchFirst, changed]);

  /**
   * Replaces the rows of one list in place (a reorder), keeping the rest. The
   * save can answer when another tab is open: then only what is kept for `at`
   * changes, and the open tab's own read goes on.
   */
  const replace = useCallback((voyages: VoyageSummary[], at: string) => {
    if (at !== want.current) {
      const was = readKept<Loaded>(at);
      if (was) writeKept(at, { ...was, list: { ...was.list, voyages } });
      return;
    }
    changed(at);
    setShown((cur) => {
      if (!cur || cur.key !== at) return cur;
      const data = { ...cur.data, list: { ...cur.data.list, voyages } };
      writeKept(cur.key, data);
      return { ...cur, data };
    });
  }, [changed]);

  /** Forget every tab (after a change that moves voyages between them). */
  const reload = useCallback(() => {
    forgetKept(KEPT);
    void fetchFirst(false);
  }, [fetchFirst]);

  const look = useCallback(() => (Date.now() - reading.current < STUCK_MS ? Promise.resolve() : fetchFirst(true)), [fetchFirst]);

  const current = shown?.key === keyOf(tab, q);
  return {
    data: shown?.data ?? null,
    /** What is on screen belongs to another tab or search: it is dimmed while this one loads. */
    stale: !!shown && !current,
    loading,
    error,
    more,
    loadMore,
    replace,
    reload,
    refresh: () => fetchFirst(true),
    /** The look every few seconds: not while one is still running, or neither would land. */
    look,
    /** Which list is open, for `replace`. */
    at: keyOf(tab, q),
  };
}
