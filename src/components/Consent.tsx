"use client";

// The cookie choice on coderhelm.com, and Google Analytics behind it
// (lib/consent.ts says what loads when). A small card, bottom left (across
// the bottom on a phone), on the first visit; "Cookie settings" in the footer
// opens it again at its settings. Reject all and Accept all look the same and
// sit side by side: neither is the easy way out. The card follows the
// visitor's system setting, paper on a light one and ink on a dark one
// (.cookie-card in globals.css).

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CHANGE_EVENT, OPEN_EVENT, denyAnalytics, grantAnalytics, readChoice, saveChoice, type Choice } from "@/lib/consent";

export const GA_ID = "G-T14Q1LDRC0";

/** The hosts analytics may run on: never localhost, previews or a copy of the site. */
export const ANALYTICS_HOSTS = ["coderhelm.com", "www.coderhelm.com"];

// The docs (docs.coderhelm.com) send to the same property, so the site, the
// docs and the install guide are one funnel; the linker carries the visit
// across in the link itself. No Google signals and no ad personalization.
// Cookies are host-only (cookie_domain "none"): never sent to other
// coderhelm.com hosts, such as app.coderhelm.com or a hybrid install's
// yourname.coderhelm.com address.
const GA_CONFIG = {
  cookie_domain: "none",
  allow_google_signals: false,
  allow_ad_personalization_signals: false,
  linker: { domains: ["coderhelm.com", "docs.coderhelm.com"], accept_incoming: true },
};

let configured = false;

function start() {
  const gtag = grantAnalytics(GA_ID);
  if (!configured) {
    configured = true;
    gtag("config", GA_ID, GA_CONFIG);
  }
}

type View = "closed" | "choice" | "settings";

// One look for every button in the card, Reject all and Accept all included.
const button =
  "min-h-10 cursor-pointer rounded-md border border-line bg-surface-raised px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:border-text-muted";

export function Consent() {
  const [view, setView] = useState<View>("closed");
  const [analytics, setAnalytics] = useState(false);
  const card = useRef<HTMLElement>(null);
  const customize = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const backToCustomize = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!ANALYTICS_HOSTS.includes(window.location.hostname)) return;
    const choice = readChoice();
    if (choice === "granted") start();
    else if (choice === null) setView("choice");
    // Cookie settings: straight to the two rows, showing the choice in force.
    const reopen = () => {
      opener.current = document.activeElement;
      setAnalytics(readChoice() === "granted");
      setView("settings");
    };
    const changed = (e: Event) => {
      if ((e as CustomEvent<Choice>).detail === "granted") start();
      else denyAnalytics(GA_ID);
    };
    window.addEventListener(OPEN_EVENT, reopen);
    window.addEventListener(CHANGE_EVENT, changed);
    return () => {
      window.removeEventListener(OPEN_EVENT, reopen);
      window.removeEventListener(CHANGE_EVENT, changed);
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
      onKeyDown={(e) => {
        // Escape closes the card only once a choice is kept.
        if (e.key === "Escape" && readChoice() !== null) close();
      }}
      className="cookie-card fixed inset-x-3 bottom-3 z-50 mb-[env(safe-area-inset-bottom)] rounded-xl border border-line bg-panel p-5 text-text-primary shadow-[0_16px_40px_-12px_rgba(24,24,27,0.45)] sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-96"
    >
      <h2 id={titleId} className="text-base font-semibold text-text-primary">
        Cookie settings
      </h2>
      {view === "choice" ? (
        <>
          <p id={textId} className="mt-2 text-sm leading-relaxed text-text-muted">
            We use optional analytics cookies to understand how people use this site. Reject them and we won&apos;t set any.{" "}
            <a href="/privacy/#cookies" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
              Cookies we use
            </a>
          </p>
          <div className="mt-4 grid gap-2">
            <button
              ref={customize}
              type="button"
              className={button}
              onClick={() => {
                setAnalytics(readChoice() === "granted");
                setView("settings");
              }}
            >
              Customize cookie settings
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button} onClick={() => choose("denied")}>
                Reject all cookies
              </button>
              <button type="button" className={button} onClick={() => choose("granted")}>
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
                <p className="text-sm font-medium text-text-primary">Necessary</p>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">Remembers the choice you make here.</p>
              </div>
              <span className="shrink-0 pt-0.5 text-xs font-medium text-text-secondary">Always on</span>
            </li>
            <li className="flex items-start justify-between gap-4 p-3">
              <div>
                <p id={`${id}-analytics`} className="text-sm font-medium text-text-primary">Analytics</p>
                <p id={`${id}-analytics-help`} className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  Counts page views so we can see how people use this site. Off unless you turn it on.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={analytics}
                aria-labelledby={`${id}-analytics`}
                aria-describedby={`${id}-analytics-help`}
                onClick={() => setAnalytics((on) => !on)}
                className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${analytics ? "border-accent-text bg-accent-text" : "border-text-muted bg-surface-raised"}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0.5 h-4 w-4 rounded-full transition-transform motion-reduce:transition-none ${analytics ? "translate-x-4 bg-panel" : "bg-text-muted"}`}
                />
              </button>
            </li>
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={button}
              onClick={() => {
                backToCustomize.current = true;
                setView("choice");
              }}
            >
              Back
            </button>
            <button type="button" className={button} onClick={() => choose(analytics ? "granted" : "denied")}>
              Save
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The footer's way back to the choice: opens the card at its settings. */
export function CookieSettingsLink({ className }: { className?: string }) {
  return (
    <button type="button" className={`cursor-pointer ${className ?? ""}`} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}
