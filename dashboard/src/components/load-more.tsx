"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { forgetKept, useKept } from "@/lib/kept";
import { secondaryButton } from "./ui";

const NONE: unknown[] = [];
let visits = 0;

/** Coming back reads again as many pages as were shown, up to this many. */
const PAGES_AGAIN = 10;

interface Shown<T> {
  items: T[];
  next: string | null;
  /** How many pages `items` was read from. */
  pages: number;
}

/**
 * A list read page by page from a cursor-paginated endpoint. Changing `deps`
 * (a filter) restarts from the first page; responses for an older filter are
 * dropped.
 *
 * With `keep` (the list's name) the rows are remembered for each filter
 * (lib/kept.ts): coming back shows them at once and reads the same pages again
 * behind them. A read always replaces every row, so one that left the list is
 * gone with it. `reload()` after an action reads the first page only.
 *
 * `stale`: the last read failed and the rows on screen are older; say so
 * (ListStale).
 */
export function usePagedList<T>(
  fetchPage: (cursor?: string) => Promise<{ items: T[]; next?: string | null }>,
  deps: unknown[],
  { keep }: { keep?: string } = {},
) {
  // A list without a name is its own on every visit: never another page's rows.
  const [own] = useState(() => `visit-${++visits}`);
  useEffect(() => () => {
    if (!keep) forgetKept(`list:${own}:`);
  }, [keep, own]);
  const [shown, setShown] = useKept<Shown<T> | null>(`list:${keep ?? own}:${JSON.stringify(deps)}`, null);
  const items = shown?.items ?? (NONE as T[]);
  const next = shown?.next ?? null;
  const [loading, setLoading] = useState(!shown);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const generation = useRef(0);
  const reading = useRef(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const read = useCallback((pages: number) => {
    const gen = ++generation.current;
    const current = () => gen === generation.current;
    const fetchOne = fetchRef.current;
    reading.current = true;
    // Rows on screen stay there while they are read again.
    setLoading(!shownRef.current);
    setLoadingMore(false);
    setError(false);
    setMoreFailed(false);
    const all = async () => {
      const got: T[] = [];
      let cursor: string | undefined;
      let n = 0;
      do {
        const p = await fetchOne(cursor);
        if (!current()) return;
        got.push(...p.items);
        cursor = p.next ?? undefined;
        n++;
      } while (cursor && n < pages);
      reading.current = false;
      setShown({ items: got, next: cursor ?? null, pages: n });
      setStale(false);
    };
    all()
      .catch(() => {
        if (!current()) return;
        // A failed read keeps the rows already on screen, and says so.
        if (shownRef.current) setStale(true);
        else setError(true);
      })
      .finally(() => {
        if (!current()) return;
        reading.current = false;
        setLoading(false);
        setLoadingMore(false);
      });
  }, [setShown]);

  const reload = useCallback(() => read(1), [read]);
  /** Try again after a failed read: as many pages as are shown. */
  const again = useCallback(() => read(Math.min(shownRef.current?.pages ?? 1, PAGES_AGAIN)), [read]);
  // Leaving the page ends a read of several pages.
  useEffect(() => () => {
    generation.current++;
  }, []);

  useEffect(() => {
    setStale(false);
    read(Math.min(shownRef.current?.pages ?? 1, PAGES_AGAIN));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const loadMore = useCallback(() => {
    if (!next || loadingMore) return;
    if (reading.current) {
      // The rows are being read again and the cursor is about to change: read
      // one page further in the same go.
      read((shownRef.current?.pages ?? 0) + 1);
      setLoadingMore(true);
      return;
    }
    const gen = generation.current;
    setLoadingMore(true);
    setMoreFailed(false);
    fetchRef
      .current(next)
      .then((p) => {
        if (gen !== generation.current) return;
        setShown((prev) => ({ items: [...(prev?.items ?? []), ...p.items], next: p.next ?? null, pages: (prev?.pages ?? 0) + 1 }));
      })
      .catch(() => {
        // Keep `next` so the button can try the same page again.
        if (gen === generation.current) setMoreFailed(true);
      })
      .finally(() => {
        if (gen === generation.current) setLoadingMore(false);
      });
  }, [next, loadingMore, read, setShown]);

  // A new filter with nothing kept is loading from its first frame, not empty.
  return { items, next, loading: loading || (!shown && !error), loadingMore, error, stale, moreFailed, loadMore, reload, again };
}

/** One line over a list whose last read failed: its rows may be older. */
export function ListStale({ show, onRetry, className = "mb-3" }: { show: boolean; onRetry: () => void; className?: string }) {
  if (!show) return null;
  return (
    <p role="status" data-testid="list-stale" className={`${className} text-sm text-warn`}>
      Couldn&rsquo;t refresh this. What you see may be out of date.{" "}
      <button type="button" onClick={onRetry} className="underline underline-offset-2 hover:text-fg">Try again</button>
    </p>
  );
}

export function LoadMoreButton({
  hasMore,
  loading,
  onClick,
  failed = false,
}: {
  hasMore: boolean;
  loading: boolean;
  onClick: () => void;
  /** The last "load more" failed; say so and offer the same page again. */
  failed?: boolean;
}) {
  if (!hasMore) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {failed && !loading && (
        <p role="alert" className="text-sm text-bad">
          The next page did not load.
        </p>
      )}
      <button type="button" onClick={onClick} disabled={loading} className={secondaryButton}>
        {loading ? "Loading…" : failed ? "Try again" : "Load more"}
      </button>
    </div>
  );
}
