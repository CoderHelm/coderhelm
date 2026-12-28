/**
 * The page before this one in the tab's history, for the Back button.
 *
 * The browser's own Back undoes one step: a tab, a filter, an open panel. The
 * button goes to the page before in one press, however many tabs were looked
 * at on this one, and lands on that page's own history entry, with its
 * filters and its place on the page.
 */

/** The query keys that make a page another page (another run), not another view of it. */
const WHICH = ["id", "sk", "repo_id", "agent", "key", "slug"] as const;

export function pageOf(url: string): string {
  const u = new URL(url, "http://x");
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const which = WHICH.flatMap((k) => (u.searchParams.has(k) ? [`${k}=${u.searchParams.get(k)}`] : []));
  return which.length ? `${path}?${which.join("&")}` : path;
}

export interface Entry {
  key: string;
  url: string | null;
  index: number;
}

/** The newest entry before `current` that shows another page. */
export function entryBefore(entries: readonly Entry[], current: Entry | null): Entry | null {
  if (!current?.url) return null;
  const here = pageOf(current.url);
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.index < current.index && e.url && pageOf(e.url) !== here) return e;
  }
  return null;
}

interface Navigation {
  currentEntry: Entry | null;
  entries(): Entry[];
  traverseTo(key: string): { committed?: Promise<unknown>; finished?: Promise<unknown> };
}

function api(): Navigation | null {
  const n = (window as unknown as { navigation?: Navigation }).navigation;
  return n && typeof n.entries === "function" && typeof n.traverseTo === "function" ? n : null;
}

/** Whether this browser can say what is in the tab's history. */
export function knowsHistory(): boolean {
  return api() !== null;
}

/** Calls `fn` whenever the tab moves in its history. Returns the way to stop. */
export function onMove(fn: () => void): () => void {
  const n = api() as unknown as EventTarget | null;
  // It fires in the middle of the router's own step: answer after it.
  const later = () => queueMicrotask(fn);
  n?.addEventListener("currententrychange", later);
  return () => n?.removeEventListener("currententrychange", later);
}

/** The address of the page before (path and query), or null. */
export function pageBefore(): string | null {
  const n = api();
  const e = n && entryBefore(n.entries(), n.currentEntry);
  if (!e?.url) return null;
  const u = new URL(e.url);
  return u.origin === window.location.origin ? u.pathname + u.search : null;
}

/** Goes there. False when there is none (or an older browser can't say). */
export function goToPageBefore(): boolean {
  const n = api();
  const e = n && entryBefore(n.entries(), n.currentEntry);
  if (!n || !e?.url || new URL(e.url).origin !== window.location.origin) return false;
  const r = n.traverseTo(e.key);
  // A click elsewhere in the meantime ends it: nothing to report.
  r.committed?.catch(() => {});
  r.finished?.catch(() => {});
  return true;
}
