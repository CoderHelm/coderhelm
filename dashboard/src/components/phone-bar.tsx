"use client";

import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { focusRing } from "./ui";

export interface PhoneBarItem {
  key: string;
  href: string;
  label: string;
  icon: ReactNode;
  current: boolean;
  /** A count, said to screen readers and drawn as a dot with its number. */
  count?: { n: number; text?: string; label: string; tone: "danger" | "info" | "waiting" };
}

const TONE: Record<NonNullable<PhoneBarItem["count"]>["tone"], string> = {
  danger: "bg-bad-solid text-fg-inverse",
  info: "bg-info-solid text-fg-inverse",
  waiting: "bg-warn-solid text-fg-inverse",
};

/**
 * The app's navigation on a phone: four destinations along the bottom of the
 * screen, where a thumb reaches (For you, Runs, PRs, Chat), and Menu, which
 * opens a sheet with a search field and every destination, the team
 * switcher, help and the account (the sidebar, drawn large). Below `md:`
 * only; wider screens keep the sidebar. Only For you carries a count; Menu
 * never does.
 *
 * Each item is at least 56px tall and a fifth of the width (64px at 320px),
 * the current one marked with `aria-current="page"`, a bar above it and its
 * label in full white. The bar sits above the home indicator
 * (`safe-area-inset-bottom`) and the page leaves room for it
 * (`--bottom-bar`, globals.css). Which destinations are here: lib/nav.ts
 * (`PHONE_BAR_KEYS`).
 */
export function PhoneBar({
  items,
  menuOpen,
  menuCurrent,
  onMenu,
  menuButtonRef,
}: {
  items: PhoneBarItem[];
  menuOpen: boolean;
  /** The page is under a destination that is only in the Menu sheet. */
  menuCurrent: boolean;
  onMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}) {
  return (
    <nav
      aria-label="Main"
      data-testid="phone-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur supports-[backdrop-filter]:bg-canvas/85 md:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map((it) => (
          <li key={it.key} className="flex min-w-0 flex-1">
            <Link
              href={it.href}
              prefetch={false}
              aria-current={it.current ? "page" : undefined}
              // The name starts with what is seen ("For you 3"), then says what the number is.
              aria-label={it.count?.n ? `${it.label}, ${it.count.text ?? it.count.n} ${it.count.label}` : undefined}
              data-testid={`phone-bar-${it.key}`}
              className={`${cell} ${it.current ? on : off} ${focusRing}`}
            >
              <Mark current={it.current} />
              <Glyph>{it.icon}</Glyph>
              <span className="max-w-full truncate">{it.label}</span>
              <Count count={it.count} />
            </Link>
          </li>
        ))}
        <li className="flex min-w-0 flex-1">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onMenu}
            aria-expanded={menuOpen}
            aria-controls="app-menu"
            data-testid="phone-bar-menu"
            aria-current={menuCurrent ? "true" : undefined}
            className={`${cell} ${menuCurrent ? on : off} ${focusRing}`}
          >
            <Mark current={menuCurrent} />
            <Glyph>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            </Glyph>
            <span>Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

const cell =
  "relative flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 pt-1.5 pb-1 text-xs leading-4 tracking-tight transition-colors motion-reduce:transition-none";
const on = "font-medium text-fg-strong";
const off = "text-fg-muted hover:text-fg";

/** The bar above the current item: the place is told by shape, not color alone. */
function Mark({ current }: { current: boolean }) {
  if (!current) return null;
  return <span aria-hidden="true" className="absolute inset-x-1/4 top-0 h-0.5 rounded-full bg-accent-solid" />;
}

/**
 * The count: drawn as a dot with its number at the icon's top right, and said
 * after the item's name ("For you, 3 things need you"). It follows the
 * name in the markup, so what is seen ("For you 3") is the start of what is
 * said, in the same order.
 */
function Count({ count }: { count?: PhoneBarItem["count"] }) {
  if (!count?.n) return null;
  return (
    <>
      {/* Drawn from an attribute, not text, so the link's visible words stay its name's first words. */}
      <span
        aria-hidden="true"
        data-count={count.text ?? count.n}
        className={`absolute left-1/2 top-1 ml-1.5 min-w-4 rounded-full px-1 text-center text-xs font-semibold leading-4 tabular-nums before:content-[attr(data-count)] ${TONE[count.tone]}`}
      />
    </>
  );
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <span className="relative flex h-6 w-8 items-center justify-center">
      <span aria-hidden="true" className="flex scale-125 items-center justify-center">
        {children}
      </span>
    </span>
  );
}
