"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { CommandPaletteButton } from "./command-palette";
import { NotificationsBell } from "./notifications-bell";
import { ChevronRightIcon } from "./icons";
import { focusRing } from "./ui";
import { normalizePath, parentHref, routeFor, tabTitle, trailFor, type Crumb } from "@/lib/routes";
import { inSettings, settingsTrail } from "./settings-items";
import { useSettingsReturn } from "./settings-nav";
import { goToPageBefore, knowsHistory, onMove, pageBefore } from "@/lib/back";

// The one bar at the top of every page. Left: where you are, as a trail of
// links ending on the current page. Right: search and the notifications
// bell. On a phone: a back arrow
// and the current page's name.
//
// The shell renders exactly one TopBar; pages never render one themselves.
// A page names itself with <PageHeader> (components/page.tsx): a visible
// title with its actions beside it, in the page. The bar's last crumb can be
// the item's short name, which PageHeader hands over through usePageMeta.

/** What the page on screen says about itself. */
export interface PageMeta {
  /** The item's name (a run's title), or an extra last crumb (New request). */
  crumb?: string;
  /** The page shows its own title, so the bar's last crumb is not the heading. */
  ownTitle: boolean;
  /** The page put actions or a More menu in the bar. */
  hasActions: boolean;
}

interface TopBarState {
  meta: PageMeta | null;
  setMeta: (owner: string, meta: PageMeta | null) => void;
}

const TopBarContext = createContext<TopBarState | null>(null);

export function useTopBar(): TopBarState | null {
  return useContext(TopBarContext);
}

/**
 * Tell the bar about the page on screen. <PageHeader> calls this; a page that
 * draws its own title (a setup flow) calls it with `ownTitle: true`.
 */
export function usePageMeta(meta: PageMeta) {
  const bar = useContext(TopBarContext);
  const owner = useId();
  const setMeta = bar?.setMeta;
  const { crumb, ownTitle, hasActions } = meta;
  // Before paint, so the bar never shows a second heading for a frame.
  useLayoutEffect(() => {
    if (!setMeta) return;
    setMeta(owner, { crumb, ownTitle, hasActions });
    return () => setMeta(owner, null);
  }, [setMeta, owner, crumb, ownTitle, hasActions]);
}

// ── In-app history, for the back arrow ─────────────────────────────

const HISTORY_KEY = "coderhelm.trail";

function readStack(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeStack(stack: string[]) {
  try {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(stack.slice(-50)));
  } catch {
    /* private mode: back falls back to the parent page */
  }
}

/**
 * The pages visited in this tab, oldest first, by path: a filter change on the
 * same page is not a new page. Going to the entry before the current one
 * counts as going back and pops; anything else pushes. A reload keeps the
 * stack (sessionStorage), a new tab starts empty.
 *
 * Paths only, from usePathname: reading the query (useSearchParams) would make
 * the bar suspend in the static export and remount, and with it the page's
 * actions, taking focus away from a button the page just focused.
 */
function useInAppHistory(): { canGoBack: boolean; previous: string | null } {
  const url = usePathname() ?? "/";
  const [canGoBack, setCanGoBack] = useState(false);
  const [previous, setPrevious] = useState<string | null>(null);
  useEffect(() => {
    const stack = readStack();
    const top = stack[stack.length - 1];
    if (top === url) {
      // A reload, or the same address again.
    } else if (stack[stack.length - 2] === url) {
      stack.pop();
    } else {
      stack.push(url);
    }
    writeStack(stack);
    // The browser's own list, where it has one: the trail can't see a jump of
    // several steps. Else the trail.
    const before = knowsHistory() ? pageBefore() : stack.length > 1 ? stack[stack.length - 2] : null;
    setCanGoBack(before !== null);
    setPrevious(before?.split("?")[0] ?? null);
  }, [url]);
  // From one run to another the path stays the same and the page before is another.
  useEffect(() => onMove(() => {
    const before = pageBefore();
    setCanGoBack(before !== null);
    setPrevious(before?.split("?")[0] ?? null);
  }), []);
  return { canGoBack, previous };
}

// ── The provider ───────────────────────────────────────────────────

export function TopBarProvider({ children }: { children: ReactNode }) {
  const [metas, setMetas] = useState<{ owner: string; meta: PageMeta }[]>([]);

  const setMeta = useCallback((owner: string, meta: PageMeta | null) => {
    setMetas((prev) => {
      const rest = prev.filter((m) => m.owner !== owner);
      return meta ? [...rest, { owner, meta }] : rest;
    });
  }, []);

  // The most recently mounted header speaks for the page.
  const meta = metas.length ? metas[metas.length - 1].meta : null;

  const state = useMemo<TopBarState>(() => ({ meta, setMeta }), [meta, setMeta]);
  return <TopBarContext.Provider value={state}>{children}</TopBarContext.Provider>;
}

// ── The bar ────────────────────────────────────────────────────────

export function TopBar(props: { teamName?: string }) {
  const { canGoBack, previous } = useInAppHistory();
  return <TopBarFrame {...props} canGoBack={canGoBack} previous={previous} />;
}

function TopBarFrame({ teamName, canGoBack, previous }: { teamName?: string; canGoBack: boolean; previous: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const bar = useContext(TopBarContext);
  const meta = bar?.meta ?? null;
  const crumb = meta?.crumb || null;
  const trail = settingsTrail(pathname, trailFor(pathname, crumb));
  const current: Crumb = trail[trail.length - 1] ?? { label: "Page not found" };
  const ancestors = trail.slice(0, -1);
  const settings = inSettings(pathname);
  // In Settings "up" is the page above, never the group (it has no page of its own).
  const up = parentHref(pathname, crumb) ?? (settings && normalizePath(pathname) !== "/settings" ? "/settings" : null);
  const upLabel = settings ? trailFor(up).at(-1)?.label ?? "Settings" : ancestors[ancestors.length - 1]?.label;
  // The current page is the page's heading unless the page shows its own
  // title (an item's name above its details) or no page answered.
  const isHeading = trail.length > 0 && !meta?.ownTitle;
  // An address no page answers is named like its crumb: Page not found.
  const tab = tabTitle(pathname, crumb) || (trail.length === 0 ? current.label : "");

  const goBack = () => {
    if (goToPageBefore()) return;
    if (canGoBack && !knowsHistory()) router.back();
    else if (up) router.push(up);
  };
  // From md up: the page before by name, else one level up. The button keeps
  // its place when there is neither, so the bar never moves.
  const beforeLabel = canGoBack && previous ? routeFor(previous)?.info.label ?? "the previous page" : up ? upLabel ?? "the previous page" : null;
  // On a phone, Settings' button always says where it goes: back to the page
  // you just came from outside Settings (‹ Reviewer), else up by name
  // (‹ Settings, ‹ Instructions), and from the Settings list back to the
  // page you were on before Settings.
  const leave = useSettingsReturn();
  const cameFrom = settings && canGoBack && previous && !inSettings(previous) ? routeFor(previous)?.info.label : undefined;
  const settingsBack = cameFrom
    ? // Straight to it: after going up to the list the browser's history and
      // the trail differ, and "back" would land on the page you just left.
      { label: cameFrom, go: () => router.push(normalizePath(leave.href.split("?")[0]) === normalizePath(previous) ? leave.href : previous!) }
    : up
      ? { label: upLabel ?? "Settings", go: () => router.push(up) }
      : { label: leave.label, go: () => router.push(leave.href) };


  return (
    <div
      data-testid="topbar"
      className="sticky top-0 z-30 border-b border-line bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-canvas/80"
    >
      <title>{tab ? `${tab} · CoderHelm` : "CoderHelm"}</title>
      <div className="mx-auto box-content flex h-12 max-w-6xl min-w-0 items-center gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:px-8">
        {/* Phone: back one level, or home on a top-level page. */}
        <div className="flex shrink-0 md:hidden">
          {settings ? (
            <button
              type="button"
              onClick={settingsBack.go}
              aria-label={`Back to ${settingsBack.label}`}
              data-testid="topbar-back"
              className={`-ml-2 inline-flex h-11 min-w-11 max-w-40 items-center gap-0.5 rounded-lg pl-1.5 pr-2 text-base text-fg-secondary hover:bg-control hover:text-fg ${focusRing}`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span className="truncate">{settingsBack.label}</span>
            </button>
          ) : up ? (
            <button
              type="button"
              onClick={goBack}
              aria-label={canGoBack ? "Back" : `Back to ${upLabel ?? "the previous page"}`}
              data-testid="topbar-back"
              className={`-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-fg-secondary hover:bg-control hover:text-fg ${focusRing}`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          ) : (
            <Link href="/" aria-label="CoderHelm home" className={`-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-lg ${focusRing}`}>
              <Logo />
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={goBack}
          // Not `disabled`: that would drop the focus when the first page is reached.
          aria-disabled={!beforeLabel}
          aria-label={beforeLabel ? `Back to ${beforeLabel}` : "Back"}
          title={beforeLabel ? `Back to ${beforeLabel}` : undefined}
          data-testid="topbar-back-wide"
          className={`-ml-2 hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-secondary hover:bg-control hover:text-fg aria-disabled:pointer-events-none aria-disabled:text-fg-subtle aria-disabled:opacity-40 md:inline-flex ${focusRing}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>

        <nav aria-label="Breadcrumb" className="min-w-0 flex-1" data-testid="breadcrumb">
          <ol className="flex min-w-0 items-center gap-1 text-sm">
            {teamName && (
              <li className="hidden shrink-0 items-center gap-1 md:flex">
                <Link
                  href="/"
                  className={`flex items-center gap-1.5 rounded px-1 py-0.5 text-fg-muted hover:text-fg ${focusRing}`}
                  title={`${teamName}: go to runs`}
                >
                  <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-semibold text-fg-strong">
                    {teamName.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-40 truncate">{teamName}</span>
                </Link>
                <Separator />
              </li>
            )}
            {ancestors.map((c) => (
              <li key={c.href ?? c.label} className="hidden min-w-0 shrink-0 items-center gap-1 md:flex">
                <Link
                  href={c.href ?? "/"}
                  onClick={(e) => {
                    // The list you came from: back to it as you left it, filters and place kept.
                    const plain = e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
                    const before = plain && c.href ? pageBefore() : null;
                    if (before && normalizePath(before.split("?")[0]) === normalizePath(c.href!) && goToPageBefore()) e.preventDefault();
                  }}
                  title={c.label} className={`block max-w-48 truncate rounded px-1 py-0.5 text-fg-muted hover:text-fg ${focusRing}`}>
                  {c.label}
                </Link>
                <Separator />
              </li>
            ))}
            <li className="flex min-w-0 flex-1 items-center" data-testid="breadcrumb-current">
              {isHeading ? (
                <h1 aria-current="page" className="truncate px-1 text-base font-semibold text-fg md:text-sm" title={current.label}>
                  {current.label}
                </h1>
              ) : (
                <span aria-current="page" className="truncate px-1 font-medium text-fg" title={current.label}>
                  {current.label}
                </span>
              )}
            </li>
          </ol>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="md:hidden">
            <CommandPaletteButton compact />
          </div>
          <div className="hidden md:block">
            <CommandPaletteButton inline />
          </div>
          {/* Every notification about your runs, whatever reached your computer (components/notifications-bell.tsx). */}
          <NotificationsBell />
        </div>
      </div>
    </div>
  );
}

function Separator() {
  return (
    <span aria-hidden="true" className="shrink-0 scale-75 text-fg-subtle">
      <ChevronRightIcon />
    </span>
  );
}

export function Logo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" className="h-5 w-5 flex-shrink-0" aria-hidden="true">
      <polygon points="106,416 158,416 226,96 174,96" fill="white" />
      <polygon points="196,416 248,416 316,96 264,96" className="fill-accent-solid" />
      <polygon points="286,416 338,416 406,96 354,96" fill="white" />
    </svg>
  );
}
