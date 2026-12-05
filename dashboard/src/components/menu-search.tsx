"use client";

import Link from "next/link";
import { useId } from "react";
import type { PalettePage } from "./command-palette";
import { ChevronRightIcon } from "./icons";
import { focusRing } from "./ui";

/** Every word of the query is in the page's name or its group's name. */
export function matchPages(pages: PalettePage[], query: string): PalettePage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const seen = new Set<string>();
  return pages.filter((p) => {
    if (seen.has(p.href)) return false;
    const hay = `${p.label} ${p.section ?? ""}`.toLowerCase();
    const hit = words.every((w) => hay.includes(w));
    if (hit) seen.add(p.href);
    return hit;
  });
}

/**
 * The Menu sheet's search, first in the sheet on a phone: every page the
 * person can open (the ⌘K palette's list: each destination's pages and every
 * Settings page), filtered as they type. While it has words, the sheet shows
 * the matches in place of its groups, in the same 54px rows. The desktop has
 * ⌘K for this, so the field is on the phone's sheet only.
 */
export function MenuSearch({ value, onChange, pages }: { value: string; onChange: (v: string) => void; pages: PalettePage[] }) {
  const id = useId();
  const found = matchPages(pages, value);
  const typed = !!value.trim();
  return (
    <div className="mb-2 md:hidden" data-testid="menu-search">
      <label htmlFor={id} className="sr-only">
        Search the menu
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search pages and settings"
        autoComplete="off"
        enterKeyHint="go"
        aria-controls={`${id}-results`}
        className={`w-full min-h-12 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none ${focusRing}`}
      />
      <div id={`${id}-results`} role="status" aria-live="polite" className="sr-only">
        {typed ? (found.length === 1 ? "1 page" : `${found.length} pages`) : ""}
      </div>
      {typed && (
        <ul className="mt-2 space-y-0.5" data-testid="menu-search-results" aria-label="Matching pages">
          {found.map((p) => (
            <li key={p.href}>
              <Link
                href={p.href}
                prefetch={false}
                className={`flex min-h-[3.375rem] items-center justify-between gap-3 rounded-md px-3 text-base text-zinc-200 hover:bg-zinc-800/60 hover:text-zinc-50 ${focusRing}`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{p.label}</span>
                  {p.section && p.section !== p.label && <span className="block truncate text-sm text-zinc-400">{p.section}</span>}
                </span>
                <span aria-hidden="true" className="shrink-0 text-zinc-500">
                  <ChevronRightIcon />
                </span>
              </Link>
            </li>
          ))}
          {found.length === 0 && <li className="px-3 py-4 text-base text-zinc-400">No page matches &ldquo;{value.trim()}&rdquo;.</li>}
        </ul>
      )}
    </div>
  );
}
