"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { normalizePath, routeFor } from "@/lib/routes";
import { SETTINGS_GROUPS, SETTINGS_ITEMS, SETTINGS_TABS, SETTINGS_TABS_LABEL, inSettings, navItemFor, searchSettings, settingsItemFor, type SettingsItem } from "./settings-items";

export { inSettings };
import type { ItemStatus } from "@/app/settings/use-settings-status";
import type { SettingsStatusKey } from "./settings-items";
import { ChevronRightIcon } from "./icons";
import { focusRing, inputClass } from "./ui";
import { Tabs } from "./tabs";
import { pageWidthClass } from "./page";

/** The settings groups a person sees: their capabilities, this install, no tab pages. */
export function visibleGroups(visible: (item: SettingsItem) => boolean) {
  return SETTINGS_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.navUnder && visible(i)) })).filter((g) => g.items.length > 0);
}

/** Whether a status needs someone's attention (shown as a dot in the menu). */
export function needsAttention(s: ItemStatus | undefined): boolean {
  return s?.tone === "warning" || s?.tone === "error";
}

/**
 * A group whose one entry carries the group's own name (Your account, This
 * install) is that entry: no heading over it, which would only repeat it.
 */
export function showsHeading(g: { label: string; items: SettingsItem[] }): boolean {
  return !(g.items.length === 1 && g.items[0].title === g.label);
}

/**
 * The status that needs attention on an entry or on one of its tabs (Install
 * checks inside This install), so the dot in the menu is never hidden by a tab.
 */
export function entryAttention(
  item: SettingsItem,
  status: Partial<Record<SettingsStatusKey, ItemStatus>>,
  visible: (item: SettingsItem) => boolean = () => true,
): ItemStatus | undefined {
  const all = [item, ...SETTINGS_ITEMS.filter((i) => i.navUnder === item.href && visible(i))];
  return all.map((i) => (i.status ? status[i.status] : undefined)).find(needsAttention);
}

// ── The way back out of Settings ───────────────────────────────────

const RETURN_KEY = "coderhelm.settingsReturn";

export interface SettingsReturn {
  href: string;
  /** The page's name: "Back to Navigator". */
  label: string;
}

// The full address (with its query, a chosen sprint or filter) is kept in
// memory only, for moves inside the app; the tab's storage keeps just the
// path, so a reload still knows the page but no choice is ever stored.
let lastOutside: SettingsReturn | null = null;

/** The page outside Settings this tab was last on, or home. */
export function readSettingsReturn(): SettingsReturn {
  if (lastOutside) return lastOutside;
  try {
    const v = JSON.parse(sessionStorage.getItem(RETURN_KEY) || "null") as SettingsReturn | null;
    if (v && typeof v.href === "string" && v.href.startsWith("/") && !v.href.startsWith("//") && typeof v.label === "string" && v.label) return v;
  } catch {
    /* private mode or a bad value: home */
  }
  return { href: "/", label: "CoderHelm" };
}

/**
 * Remembers the last page outside Settings, with its query, so "Back to …"
 * and Escape return there and not to home. The shell calls it on every page.
 */
export function useRememberSettingsReturn() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || inSettings(pathname)) return;
    const found = routeFor(pathname);
    if (!found) return;
    lastOutside = { href: `${pathname}${window.location.search}`, label: found.info.label };
    try {
      sessionStorage.setItem(RETURN_KEY, JSON.stringify({ href: pathname, label: found.info.label }));
    } catch {
      /* private mode: back goes home */
    }
  }, [pathname]);
}

/** The way out of Settings, read after mount (sessionStorage is not there while the page is built). */
export function useSettingsReturn(): SettingsReturn {
  const pathname = usePathname();
  const [back, setBack] = useState<SettingsReturn>({ href: "/", label: "CoderHelm" });
  useEffect(() => setBack(readSettingsReturn()), [pathname]);
  return back;
}

/** Something on the page has Escape for itself: a dialog, a menu, a popover, unsaved changes. */
function escapeIsTaken(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return true;
  const t = e.target as HTMLElement | null;
  if (t?.closest("input, textarea, select, [contenteditable=true], [role=combobox]")) return true;
  // Only from the page itself or the Settings menu: inside the page's own controls, Escape is theirs.
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('[data-testid="settings-nav"]')) return true;
  if (document.querySelector("[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper], [aria-haspopup][aria-expanded=true]")) return true;
  // Unsaved changes stay: the save bar says how many.
  return [...document.querySelectorAll('[role=region][aria-label="Save changes"]')].some((bar) => /unsaved change|Not saved/.test(bar.textContent ?? ""));
}

/**
 * Settings has one menu, in the left sidebar where the app's menu was: the way
 * back to the page you came from, the Settings title (its overview), a search
 * that finds pages and the settings on them, then every page in groups, the
 * current one marked. One column of navigation on every screen size (on a
 * phone it is the Menu sheet).
 */
export function SettingsSidebarNav({
  visible,
  status,
}: {
  visible: (item: SettingsItem) => boolean;
  status: Partial<Record<SettingsStatusKey, ItemStatus>>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const path = normalizePath(pathname);
  const current = path === "/settings" ? "/settings" : navItemFor(path)?.href ?? "/settings";
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const back = useSettingsReturn();

  // "/" jumps to the search, as in most dashboards, unless typing elsewhere.
  // Escape leaves Settings for the page you came from (from md: up, where
  // the menu is beside the page), unless something on the page uses Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !t?.closest("input, textarea, [contenteditable=true]")) {
        e.preventDefault();
        input.current?.focus();
        return;
      }
      if (e.key !== "Escape" || !window.matchMedia("(min-width: 768px)").matches || escapeIsTaken(e)) return;
      e.preventDefault();
      router.push(readSettingsReturn().href);
    };
    // Capture: seen before a dialog or menu handles Escape and leaves the page.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [router]);

  const results = searchSettings(query, visible);
  const searching = query.trim() !== "";
  const groups = visibleGroups(visible);

  return (
    <div data-testid="settings-nav">
      {/* Pinned while the list scrolls, so the way back and the search never leave view. */}
      <div data-settings-sticky="" className="sticky -top-3 z-10 -mx-3 bg-canvas px-3 pb-2 pt-3">
        <Link
          href={back.href}
          data-testid="settings-back"
          title={`Back to ${back.label} (Esc)`}
          aria-keyshortcuts="Escape"
          className={`mb-2 flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-fg-secondary hover:bg-hover hover:text-fg max-md:min-h-12 max-md:text-base ${focusRing}`}
        >
          <span aria-hidden="true" className="shrink-0 rotate-180 scale-90">
            <ChevronRightIcon />
          </span>
          <span className="min-w-0 truncate">Back to {back.label}</span>
        </Link>
        <h2 className="px-2">
          <Link
            href="/settings"
            aria-current={current === "/settings" ? "page" : undefined}
            className={`flex items-center rounded-md text-base font-semibold text-fg-strong hover:text-fg max-md:min-h-12 ${focusRing}`}
            data-testid="settings-title"
          >
            Settings
          </Link>
        </h2>
        <div className="mt-2 px-0.5">
          <label htmlFor="settings-filter" className="sr-only">
            Find a setting
          </label>
          <input
            ref={input}
            id="settings-filter"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) {
                e.preventDefault();
                router.push(results[0].href);
                setQuery("");
              } else if (e.key === "Escape") {
                // Escape clears the search first; never leaves Settings from here.
                e.preventDefault();
                if (query) setQuery("");
                else input.current?.blur();
              }
            }}
            placeholder="Find a setting  /"
            autoComplete="off"
            aria-describedby={searching ? "settings-results-count" : undefined}
            className={`${inputClass} py-1.5`}
            data-testid="settings-filter"
          />
        </div>
      </div>
      <nav aria-label="Settings" className="mt-1">
        {searching ? (
          <SearchResults query={query} results={results} current={current} onPick={() => setQuery("")} />
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.id} role="group" aria-labelledby={`settings-nav-${g.id}`} data-settings-group={g.id}>
                <p id={`settings-nav-${g.id}`} className={showsHeading(g) ? "mb-0.5 px-2 text-xs font-medium text-fg-muted" : "sr-only"}>
                  {g.label}
                </p>
                <ul className="space-y-px">
                  {g.items.map((i) => {
                    const s = entryAttention(i, status, visible);
                    return (
                      <MenuLink key={i.href} href={i.href} current={current === i.href} attention={s?.text}>
                        {i.title}
                      </MenuLink>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>
      {!searching && <MoreBelow groups={groups.map((g) => ({ id: g.id, label: g.label }))} />}
    </div>
  );
}

function SearchResults({ query, results, current, onPick }: { query: string; results: ReturnType<typeof searchSettings>; current: string; onPick: () => void }) {
  return (
    <>
      <p id="settings-results-count" className="sr-only" aria-live="polite">
        {results.length === 0 ? "No settings match" : `${results.length} ${results.length === 1 ? "setting matches" : "settings match"}`}
      </p>
      {results.length === 0 ? (
        <p className="px-2 py-1 text-sm text-fg-muted">No setting matches &ldquo;{query}&rdquo;.</p>
      ) : (
        <ul className="space-y-px" data-testid="settings-results">
          {results.map((r, n) => (
            <li key={`${r.href} ${r.label}`}>
              <Link
                href={r.href}
                prefetch={false}
                onClick={onPick}
                aria-current={r.kind === "page" && current === r.href ? "page" : undefined}
                className={`block rounded-md px-2 py-1.5 hover:bg-hover max-md:min-h-12 max-md:px-3 ${n === 0 ? "bg-hover" : ""} ${focusRing}`}
              >
                <span className="block text-sm font-medium text-fg [overflow-wrap:anywhere] max-md:text-base">{r.label}</span>
                <span className="block truncate text-xs text-fg-muted">{r.where}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * When pages are below the bottom of the menu, say how many ("4 more below"),
 * so the menu is plainly longer than the window (a fade alone hid them).
 * Pressing it scrolls to the first group out of view.
 */
function MoreBelow({ groups }: { groups: { id: string; label: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<{ id: string; label: string }[]>([]);
  const [count, setCount] = useState(0);
  const key = groups.map((g) => g.id).join(" ");

  const measure = useCallback(() => {
    const area = ref.current?.closest<HTMLElement>("[data-scroll-fade]");
    if (!area) return;
    const bottom = area.getBoundingClientRect().bottom - (ref.current?.offsetHeight ?? 0);
    // The page you are on is never the row under the line: scroll it clear
    // (the scroll measures again).
    const current = area.querySelector<HTMLElement>('[data-settings-group] a[aria-current="page"]');
    const cur = current?.getBoundingClientRect();
    if (cur && cur.bottom > bottom + 1 && area.scrollTop + area.clientHeight < area.scrollHeight) {
      area.scrollTop += cur.bottom - bottom + 8;
      return;
    }
    // Pages whose row is not wholly in view above the line.
    const below = [...area.querySelectorAll<HTMLElement>("[data-settings-group] li")].filter((li) => li.getBoundingClientRect().bottom > bottom + 1).length;
    setCount(below);
    const more = below > 0;
    // Named: the groups that start below the fold; the one you're in is in view already.
    const groupsBelow = more ? groups.filter((g) => (area.querySelector<HTMLElement>(`#settings-nav-${g.id}`)?.getBoundingClientRect().bottom ?? 0) > bottom) : [];
    const next = more ? (groupsBelow.length ? groupsBelow : [{ id: "", label: "" }]) : [];
    // Compared by length too: rows below in a group already in view are one entry with no id.
    setHidden((prev) => (prev.length === next.length && prev.map((g) => g.id).join() === next.map((g) => g.id).join() ? prev : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const area = ref.current?.closest<HTMLElement>("[data-scroll-fade]");
    if (!area) return;
    measure();
    area.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(area);
    // The list and the sidebar's footer (the usage card arrives later) change
    // the room without the window changing, and so do fonts as they load.
    const list = area.querySelector<HTMLElement>('[aria-label="Settings"]');
    if (list) ro?.observe(list);
    const footer = area.closest("nav")?.querySelector<HTMLElement>('[data-testid="sidebar-footer"]');
    if (footer) ro?.observe(footer);
    void document.fonts?.ready.then(measure);
    return () => {
      area.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [measure]);

  const scroll = () => {
    const area = ref.current?.closest<HTMLElement>("[data-scroll-fade]");
    if (!area) return;
    const smooth = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const first = hidden[0]?.id && area.querySelector<HTMLElement>(`[data-settings-group="${hidden[0].id}"]`);
    if (first) first.scrollIntoView({ block: "start", behavior: smooth });
    else area.scrollBy({ top: area.clientHeight / 2, behavior: smooth });
  };

  return (
    // -bottom-2 covers the scroll area's own bottom padding, so no row shows under it.
    <div ref={ref} className="sticky -bottom-2 z-10 -mx-3 bg-canvas px-3 pb-3 pt-1">
      {hidden.length > 0 && (
        <button
          type="button"
          onClick={scroll}
          data-testid="settings-more-below"
          className={`flex w-full min-w-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-left text-xs text-fg-secondary hover:bg-hover hover:text-fg max-md:min-h-12 max-md:px-3 max-md:text-sm ${focusRing}`}
        >
          <span aria-hidden="true" className="shrink-0 rotate-90 scale-75">
            <ChevronRightIcon />
          </span>
          <span className="min-w-0">{count} more below</span>
        </button>
      )}
    </div>
  );
}

function MenuLink({ href, current, attention, children }: { href: string; current: boolean; attention?: string; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        aria-current={current ? "page" : undefined}
        className={`relative flex items-center justify-between gap-2 rounded-md px-2 py-1 max-md:min-h-[3.375rem] max-md:px-3 max-md:text-base text-sm transition-colors motion-reduce:transition-none ${focusRing} ${
          current
            ? "bg-accent-soft font-medium text-fg-strong shadow-[inset_2px_0_0_var(--color-accent-solid)] max-md:shadow-[inset_3px_0_0_var(--color-accent-solid)]"
            : "text-fg-secondary hover:bg-hover hover:text-fg"
        }`}
      >
        <span className="min-w-0 truncate">{children}</span>
        {attention && (
          <span className="flex shrink-0 items-center" title={attention}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn-solid" />
            <span className="sr-only">Needs attention: {attention}</span>
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * Tabs above the pages that make up one settings entry (Your account,
 * Instructions, Webhooks...). A tab that is its own page in the list shows
 * only to someone who may open it.
 */
export function SettingsPageTabs({ visible = () => true }: { visible?: (item: SettingsItem) => boolean }) {
  const pathname = usePathname();
  const item = settingsItemFor(normalizePath(pathname));
  const tabs = item?.tabs
    ? SETTINGS_TABS[item.tabs].filter((t) => {
        const own = SETTINGS_ITEMS.find((i) => i.href === t.href);
        return !own || visible(own);
      })
    : undefined;
  // One tab left is no choice: the page's own title says it.
  if (!item || !tabs || tabs.length < 2) return null;
  // A tab page under the item (Sign-in, Members) is its own tab; else the item's.
  const path = normalizePath(pathname);
  const current = tabs.find((t) => t.href === path)?.href ?? item.href;
  return (
    <div className={`${pageWidthClass} mb-6`} data-testid="settings-page-tabs">
      <Tabs label={SETTINGS_TABS_LABEL[item.tabs ?? ""] ?? "Pages"} items={tabs.map((t) => ({ value: t.href, label: t.label, href: t.href }))} value={current} className="" />
    </div>
  );
}
