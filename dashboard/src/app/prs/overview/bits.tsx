"use client";

// Small pieces the overview's trend cards share: a measured width for the
// charts, a date in words, the hover box, and a list of pull requests where
// each one opens on GitHub in a new tab.

import { useEffect, useRef, useState } from "react";
import { focusRing } from "@/components/ui";

export function useWidth(fallback: number): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** "Dec 7" for a "2026-12-07" day (UTC, as the server counts days). */
export function dayWords(day: string, year = false): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** The box beside a hovered or focused mark. */
export function Tip({ x, y, width, children, testId }: { x: number; y: number; width: number; children: React.ReactNode; testId: string }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 w-max max-w-[15rem] rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-xs shadow-lg"
      style={{ left: Math.min(Math.max(0, x - 60), Math.max(0, width - 200)), top: y }}
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export interface ListedPr {
  key: string;
  title: string;
  url: string;
}

/** Pull requests, each opening on GitHub in a new tab, with what to say beside each. */
export function PrList<T extends ListedPr>({ prs, meta, label, more, testId }: { prs: T[]; meta?: (p: T) => React.ReactNode; label: string; more?: number; testId: string }) {
  return (
    <div data-testid={testId}>
      <ul className="divide-y divide-line" aria-label={label}>
        {prs.map((p) => (
          <li key={p.key} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
            <span className="min-w-0 flex-1">
              <a href={p.url} target="_blank" rel="noreferrer" className={`font-medium text-fg [overflow-wrap:anywhere] hover:underline ${focusRing}`} data-testid="trend-pr">
                {p.title}
              </a>
              <span className="block whitespace-nowrap text-fg-muted">{p.key}</span>
            </span>
            {meta && <span className="max-w-[45%] shrink-0 text-right tabular-nums text-fg-secondary">{meta(p)}</span>}
          </li>
        ))}
      </ul>
      {!!more && more > 0 && <p className="pt-1.5 text-xs text-fg-muted">{more === 1 ? "1 more pull request isn't listed here." : `${more} more pull requests aren't listed here.`}</p>}
    </div>
  );
}
