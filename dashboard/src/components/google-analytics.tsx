"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { isSelfHosted } from "@/lib/runtime-config";
import { buttonClass, focusRing } from "@/components/ui";
import { Switch } from "@/components/settings/switch";
import { CHANGE_EVENT, OPEN_EVENT, denyAnalytics, grantAnalytics, readChoice, saveChoice, type Choice } from "@/lib/consent";

declare global {
  interface Window {
    gtag: (...args: unknown[]) => void;
  }
}

const GA_MEASUREMENT_ID = "G-6C41CN6BC6";

/** The only host the tag runs on: never a self-hosted install, localhost or a preview. */
export const ANALYTICS_HOST = "app.coderhelm.com";

/** Whether this page may send analytics to the hosted dashboard's Google Analytics. */
export function analyticsAllowed(): boolean {
  return typeof window !== "undefined" && window.location.hostname === ANALYTICS_HOST && !isSelfHosted();
}

/** Origin and path only: dashboard addresses carry ids and filters after `?`. */
function pageLocation(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function start() {
  // Consent Mode v2 defaults (every storage denied) first, then the grant,
  // then Google's tag (lib/consent.ts). Only ever called after Accept.
  grantAnalytics(GA_MEASUREMENT_ID);
}

/**
 * The tag's settings for the page now showing. Setting page_location here
 * also stops the tag's own history page views, so each page counts once.
 */
function configure() {
  window.gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: false,
    page_location: pageLocation(),
    page_referrer: "",
    // Host-only cookies: never sent to other coderhelm.com hosts (a hybrid install's address among them).
    cookie_domain: "none",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

function pageView() {
  configure();
  window.gtag("event", "page_view", { page_location: pageLocation(), page_title: document.title });
}

/**
 * Page views on app.coderhelm.com, only after the person accepts analytics
 * cookies: the first load and every client-side route change. Before a
 * choice, and after Reject, Google's tag is never loaded. A self-hosted
 * install (runtime-config.js says selfHosted) loads nothing and shows no
 * banner.
 */
export function GoogleAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!analyticsAllowed() || readChoice() !== "granted") return;
    start();
    pageView();
  }, [pathname]);

  useEffect(() => {
    if (!analyticsAllowed()) return;
    const changed = (e: Event) => {
      if ((e as CustomEvent<Choice>).detail !== "granted") return denyAnalytics(GA_MEASUREMENT_ID);
      start();
      pageView();
    };
    window.addEventListener(CHANGE_EVENT, changed);
    return () => window.removeEventListener(CHANGE_EVENT, changed);
  }, []);

  return <ConsentBanner />;
}

type View = "closed" | "choice" | "settings";

// One look for every button in the card, Reject all and Accept all included.
// Grid cells stretch them, so the card's rows fill without w-full.
const CARD_BUTTON = `${buttonClass("secondary")} max-sm:px-2`;

/** The visitor's system setting, which the card follows (tokens.css has its light values). */
function systemTheme(): "light" | "dark" {
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/**
 * The cookie choice: a small card, bottom left (across the bottom on a phone,
 * above the tab bar), on the first visit. Cookie settings (the account menu
 * and the sign-in page) opens it again at its settings. Reject all and Accept
 * all look the same.
 */
function ConsentBanner() {
  const [view, setView] = useState<View>("closed");
  const [analytics, setAnalytics] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const card = useRef<HTMLElement>(null);
  const customize = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const backToCustomize = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!analyticsAllowed()) return;
    setTheme(systemTheme());
    if (readChoice() === null) setView("choice");
    // Cookie settings: straight to the two rows, showing the choice in force.
    const reopen = () => {
      opener.current = document.activeElement;
      setTheme(systemTheme());
      setAnalytics(readChoice() === "granted");
      setView("settings");
    };
    const media = window.matchMedia?.("(prefers-color-scheme: light)");
    const themeChanged = () => setTheme(systemTheme());
    window.addEventListener(OPEN_EVENT, reopen);
    media?.addEventListener("change", themeChanged);
    return () => {
      window.removeEventListener(OPEN_EVENT, reopen);
      media?.removeEventListener("change", themeChanged);
    };
  }, []);

  // Focus goes to the card when it opens or changes view, so a keyboard or a
  // screen reader starts there; Back returns it to Customize.
  useEffect(() => {
    if (view === "closed") return;
    if (view === "choice" && backToCustomize.current) customize.current?.focus();
    else card.current?.focus();
    backToCustomize.current = false;
  }, [view]);

  const close = useCallback(() => {
    setView("closed");
    const back = opener.current;
    opener.current = null;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  }, []);

  if (view === "closed") return null;
  const choose = (c: Choice) => {
    saveChoice(c);
    close();
  };
  const titleId = `${id}-title`;
  const textId = `${id}-text`;
  return (
    <section
      ref={card}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={view === "choice" ? textId : undefined}
      data-testid="cookie-banner"
      data-view={view}
      data-theme={theme}
      onKeyDown={(e) => {
        // Escape closes the card only once a choice is kept.
        if (e.key === "Escape" && readChoice() !== null) close();
      }}
      // On a phone with the bottom tab bar, it sits above the bar (its height
      // with the home indicator, --bottom-bar in globals.css), never over it.
      className="fixed inset-x-3 bottom-3 z-[60] rounded-xl border border-line-emphasis bg-raised p-4 text-fg shadow-dialog outline-none mb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-104 [body:has([data-testid=phone-bar])_&]:bottom-[calc(var(--bottom-bar)+0.75rem)] [body:has([data-testid=phone-bar])_&]:mb-0"
    >
      <h2 id={titleId} className="text-base font-semibold text-fg-strong">
        Cookie settings
      </h2>
      {view === "choice" ? (
        <>
          <p id={textId} className="mt-2 text-sm text-fg-muted">
            We use optional analytics cookies to understand how people use CoderHelm. Reject them and we won&apos;t set any.{" "}
            <a href="https://coderhelm.com/privacy/#cookies" className={`text-fg-secondary underline underline-offset-2 hover:text-fg ${focusRing}`}>
              Cookies we use
            </a>
          </p>
          <div className="mt-4 grid gap-2">
            <button
              ref={customize}
              type="button"
              className={CARD_BUTTON}
              onClick={() => {
                setAnalytics(readChoice() === "granted");
                setView("settings");
              }}
            >
              Customize cookie settings
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={CARD_BUTTON} onClick={() => choose("denied")}>
                Reject all cookies
              </button>
              <button type="button" className={CARD_BUTTON} onClick={() => choose("granted")}>
                Accept all cookies
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
            <li className="flex items-start justify-between gap-4 p-3">
              <div>
                <p className="text-sm font-medium text-fg">Necessary</p>
                <p className="mt-0.5 text-xs text-fg-muted">Keeps you signed in and your choice.</p>
              </div>
              <span className="shrink-0 text-xs font-medium text-fg-secondary">Always on</span>
            </li>
            <li className="flex items-start justify-between gap-4 p-3">
              <div>
                <p id={`${id}-analytics`} className="text-sm font-medium text-fg">Analytics</p>
                <p id={`${id}-analytics-help`} className="mt-0.5 text-xs text-fg-muted">
                  Counts page views so we can see how people use CoderHelm. Off unless you turn it on.
                </p>
              </div>
              <Switch checked={analytics} onChange={setAnalytics} labelledBy={`${id}-analytics`} describedBy={`${id}-analytics-help`} />
            </li>
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={CARD_BUTTON}
              onClick={() => {
                backToCustomize.current = true;
                setView("choice");
              }}
            >
              Back
            </button>
            <button type="button" className={CARD_BUTTON} onClick={() => choose(analytics ? "granted" : "denied")}>
              Save
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Opens the cookie card again at its settings (app.coderhelm.com only). */
export function openCookieChoice() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}
