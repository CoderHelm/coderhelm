"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isSelfHosted } from "@/lib/runtime-config";
import { buttonClass } from "@/components/ui";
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

/**
 * The cookie choice, on the first visit and again from Cookie settings (the
 * account menu and the sign-in page). Accept and Reject look the same.
 */
function ConsentBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!analyticsAllowed()) return;
    if (readChoice() === null) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);
  if (!open) return null;
  const choose = (c: Choice) => {
    saveChoice(c);
    setOpen(false);
  };
  return (
    <div
      role="region"
      aria-label="Cookie choice"
      data-testid="cookie-banner"
      // On a phone with the bottom tab bar, it sits above the bar (its height
      // with the home indicator, --bottom-bar in globals.css), never over it.
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-3xl rounded-xl border border-line-emphasis bg-raised p-4 shadow-lg mb-[env(safe-area-inset-bottom)] sm:flex sm:items-center sm:gap-5 [body:has([data-testid=phone-bar])_&]:bottom-[calc(var(--bottom-bar)+0.75rem)] [body:has([data-testid=phone-bar])_&]:mb-0"
    >
      <p className="text-sm leading-relaxed text-fg-secondary">
        May we count page views with Google Analytics? It sets cookies only if you accept. Reject keeps it off, and CoderHelm works the same.{" "}
        <a href="https://coderhelm.com/privacy/#cookies" className="underline underline-offset-2 hover:text-fg">
          Cookies we use
        </a>
      </p>
      {/* The same secondary button for both: neither choice is the easy one. */}
      <div className="mt-3 flex gap-2 sm:mt-0 sm:shrink-0">
        <button type="button" className={`${buttonClass("secondary")} flex-1 sm:flex-none`} onClick={() => choose("denied")}>
          Reject
        </button>
        <button type="button" className={`${buttonClass("secondary")} flex-1 sm:flex-none`} onClick={() => choose("granted")}>
          Accept
        </button>
      </div>
    </div>
  );
}

/** Opens the cookie choice again (app.coderhelm.com only). */
export function openCookieChoice() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}
