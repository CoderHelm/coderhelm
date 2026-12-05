"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// A long list that draws only the rows near the screen. The page scrolls as
// usual (the window, not a box inside it); the list keeps a spacer above and
// below the drawn rows, sized from each row's measured height (an estimate
// until a row has been drawn once), so the scrollbar stays true and nothing
// jumps. Below `threshold` rows every row is drawn, so short lists keep
// find-in-page and print.

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface Windowed {
  /** First and one-past-last index to draw. */
  start: number;
  end: number;
  /** Space above and below the drawn rows, in pixels. */
  padTop: number;
  padBottom: number;
  /** Put on the list element: where the list starts on the page. */
  listRef: (el: HTMLElement | null) => void;
  /** Put on each drawn row: its measured height replaces the estimate. */
  measure: (key: string) => (el: HTMLElement | null) => void;
  /** Scrolls the page so row `index` is on screen (drawing it first). */
  scrollToIndex: (index: number) => void;
  /** Whether rows are being left out at all. */
  windowed: boolean;
}

export function useWindowedList({
  keys,
  estimate,
  overscan = 10,
  threshold = 60,
}: {
  /** Each row's stable key, in order. */
  keys: string[];
  /** A row's height before it is measured. */
  estimate: number;
  /** Rows drawn past each edge of the screen. */
  overscan?: number;
  /** Lists shorter than this are drawn whole. */
  threshold?: number;
}): Windowed {
  const heights = useRef(new Map<string, number>());
  const list = useRef<HTMLElement | null>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  const [measured, bump] = useState(0);
  const windowed = keys.length >= threshold;

  const read = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    setView((v) => (v.top === top && v.height === window.innerHeight ? v : { top, height: window.innerHeight }));
  }, []);

  useEffect(() => {
    if (!windowed) return;
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [read, windowed]);

  const offsets = useMemo(() => {
    const out = new Array<number>(keys.length + 1);
    out[0] = 0;
    for (let i = 0; i < keys.length; i++) out[i + 1] = out[i] + (heights.current.get(keys[i]) ?? estimate);
    return out;
    // `measured` changes after a row is measured; the map itself is a ref.
  }, [keys, estimate, measured]);

  let start = 0;
  let end = keys.length;
  if (windowed) {
    // The window's top and bottom, in the list's own coordinates.
    const from = -view.top;
    const to = from + view.height;
    let lo = 0;
    while (lo < keys.length && offsets[lo + 1] < from) lo++;
    let hi = lo;
    while (hi < keys.length && offsets[hi] < to) hi++;
    start = Math.max(0, lo - overscan);
    end = Math.min(keys.length, hi + overscan);
  }
  const total = offsets[keys.length];
  const padTop = windowed ? offsets[start] : 0;
  const padBottom = windowed ? total - offsets[end] : 0;

  const listRef = useCallback(
    (el: HTMLElement | null) => {
      list.current = el;
      if (el) read();
    },
    [read],
  );

  const pending = useRef(0);
  const measure = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (!el) return;
      const h = el.getBoundingClientRect().height;
      if (h > 0 && Math.abs((heights.current.get(key) ?? -1) - h) > 0.5) {
        heights.current.set(key, h);
        if (!pending.current) {
          pending.current = window.requestAnimationFrame(() => {
            pending.current = 0;
            bump((n) => n + 1);
          });
        }
      }
    },
    [],
  );

  const scrollToIndex = useCallback(
    (index: number) => {
      const el = list.current;
      if (!el || index < 0 || index >= keys.length) return;
      const listTop = el.getBoundingClientRect().top + window.scrollY;
      const rowTop = listTop + offsets[index];
      const rowBottom = rowTop + (heights.current.get(keys[index]) ?? estimate);
      const viewTop = window.scrollY + 72; // under the top bar
      const viewBottom = window.scrollY + window.innerHeight - 24;
      if (rowTop < viewTop) window.scrollTo({ top: rowTop - 96 });
      else if (rowBottom > viewBottom) window.scrollTo({ top: rowBottom - window.innerHeight + 48 });
      read();
    },
    [keys, offsets, estimate, read],
  );

  useIso(() => {
    if (windowed) read();
  }, [keys.length, windowed, read]);

  return { start, end, padTop, padBottom, listRef, measure, scrollToIndex, windowed };
}
