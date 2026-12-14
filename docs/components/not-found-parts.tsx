'use client';

import { useSyncExternalStore } from 'react';
import { useSearchContext } from 'fumadocs-ui/contexts/search';

const noop = () => () => {};

/** The address the visitor asked for: one static 404 file answers every unknown path. */
export function MissedPath() {
  const path = useSyncExternalStore(noop, () => window.location.pathname, () => '');
  return <span className="min-w-0 truncate">{path}</span>;
}

/** Opens the docs search, the same dialog as the header's search box and ⌘K. */
export function SearchButton() {
  const { setOpenSearch } = useSearchContext();
  return (
    <button
      type="button"
      onClick={() => setOpenSearch(true)}
      className="inline-flex w-full max-w-sm items-center gap-2 rounded-lg border border-fd-border bg-fd-secondary/50 px-3 py-2.5 text-left text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
    >
      <svg className="size-4 flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <span className="flex-1">Search the docs</span>
      <kbd className="rounded border border-fd-border px-1.5 font-mono text-xs">/</kbd>
    </button>
  );
}
