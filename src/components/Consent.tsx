"use client";

// The cookie choice on coderhelm.com, and Google Analytics behind it
// (lib/consent.ts says what loads when). The banner shows on the first visit
// and again from "Cookie settings" in the footer. Accept and Reject look the
// same and sit side by side: neither is the easy way out.

import { useEffect, useState } from "react";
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

export function Consent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ANALYTICS_HOSTS.includes(window.location.hostname)) return;
    const choice = readChoice();
    if (choice === "granted") start();
    else if (choice === null) setOpen(true);
    const reopen = () => setOpen(true);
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

  if (!open) return null;
  const choose = (c: Choice) => {
    saveChoice(c);
    setOpen(false);
  };
  const button =
    "min-h-10 flex-1 cursor-pointer rounded-md border border-text-primary bg-surface px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-surface-raised sm:flex-none";
  return (
    <div
      role="region"
      aria-label="Cookie choice"
      data-testid="cookie-banner"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-xl border border-line bg-panel p-4 shadow-[0_12px_32px_-16px_rgba(24,24,27,0.35)] sm:flex sm:items-center sm:gap-5"
    >
      <p className="text-sm leading-relaxed text-text-secondary">
        May we count your visit with Google Analytics? It sets cookies only if you accept. Reject keeps it off, and the
        site works the same. <a href="/privacy/#cookies" className="underline underline-offset-2 hover:text-text-primary">Cookies we use</a>
      </p>
      <div className="mt-3 flex gap-2 sm:mt-0 sm:shrink-0">
        <button type="button" className={button} onClick={() => choose("denied")}>
          Reject
        </button>
        <button type="button" className={button} onClick={() => choose("granted")}>
          Accept
        </button>
      </div>
    </div>
  );
}

/** The footer's way back to the choice. */
export function CookieSettingsLink({ className }: { className?: string }) {
  return (
    <button type="button" className={`cursor-pointer ${className ?? ""}`} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}
