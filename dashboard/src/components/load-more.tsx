"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useKept } from "@/lib/kept";
import { secondaryButton } from "./ui";

const NONE: unknown[] = [];
let visits = 0;

/**
 * A list read page by page from a cursor-paginated endpoint. Changing `deps`
 * (a filter) restarts from the first page; responses for an older filter are
 * dropped.
 *
 * With `keep` (the list's name) the rows are remembered for each filter
 * (lib/kept.ts): coming back shows them at once and reads the first page again
 * behind them. `id` tells rows apart, so pages loaded with "Load more" stay
 * below the new first page.
 */
export function usePagedList<T>(
  fetchPage: (cursor?: string) => Promise<{ items: T[]; next?: string | null }>,
  deps: unknown[],
  { keep, id }: { keep?: string; id?: (item: T) => string } = {},
) {
  // A list without a name is its own on every visit: never another page's rows.
  const [own] = useState(() => `visit-${++visits}`);
  const [shown, setShown] = useKept<{ items: T[]; next: string | null } | null>(`list:${keep ?? own}:${JSON.stringify(deps)}`, null);
  const items = shown?.items ?? (NONE as T[]);
  const next = shown?.next ?? null;
  const [loading, setLoading] = useState(!shown);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const generation = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const idRef = useRef(id);
  idRef.current = id;

  const reload = useCallback(() => {
    const gen = ++generation.current;
    // Rows on screen stay there while they are read again.
    setLoading(!shownRef.current);
    setError(false);
    setMoreFailed(false);
    fetchRef
      .current()
      .then((p) => {
        if (gen !== generation.current) return;
        const before = shownRef.current;
        const idOf = idRef.current;
        if (before && idOf && p.next && before.items.length > p.items.length) {
          const fresh = new Set(p.items.map(idOf));
          setShown({ items: [...p.items, ...before.items.filter((i) => !fresh.has(idOf(i)))], next: before.next });
        } else {
          setShown({ items: p.items, next: p.next ?? null });
        }
      })
      .catch(() => {
        if (gen !== generation.current) return;
        // A failed read keeps the rows already on screen.
        if (!shownRef.current) setError(true);
      })
      .finally(() => {
        if (gen === generation.current) setLoading(false);
      });
  }, [setShown]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps);

  const loadMore = useCallback(() => {
    if (!next || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    setMoreFailed(false);
    fetchRef
      .current(next)
      .then((p) => {
        if (gen !== generation.current) return;
        setShown((prev) => ({ items: [...(prev?.items ?? []), ...p.items], next: p.next ?? null }));
      })
      .catch(() => {
        // Keep `next` so the button can try the same page again.
        if (gen === generation.current) setMoreFailed(true);
      })
      .finally(() => setLoadingMore(false));
  }, [next, loadingMore, setShown]);

  // A new filter with nothing kept is loading from its first frame, not empty.
  return { items, next, loading: loading || (!shown && !error), loadingMore, error, moreFailed, loadMore, reload };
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
