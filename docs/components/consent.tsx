'use client';

// The cookie choice on docs.coderhelm.com (lib/consent.ts). The banner shows
// on the first visit and again from "Cookie settings" (the sidebar's foot and
// the install and uninstall guides). Accept and Reject look the same and sit
// side by side. Nothing shows on localhost, previews or a self-hosted build.

import { useEffect, useState } from 'react';
import { shouldLoad } from '@/lib/analytics';
import { OPEN_EVENT, readChoice, saveChoice, type Choice } from '@/lib/consent';

export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!shouldLoad(window.location.hostname)) return;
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
  const button =
    'min-h-10 flex-1 cursor-pointer rounded-md border border-fd-foreground/70 bg-fd-background px-4 py-2 text-sm font-medium text-fd-foreground transition-colors hover:bg-fd-accent sm:flex-none';
  return (
    <div
      role="region"
      aria-label="Cookie choice"
      data-testid="cookie-banner"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-xl border border-fd-border bg-fd-card p-4 text-fd-card-foreground shadow-lg sm:flex sm:items-center sm:gap-5"
    >
      <p className="text-sm leading-relaxed text-fd-muted-foreground">
        May we count your visit with Google Analytics? It sets cookies only if you accept. Reject keeps it off, and the docs work the same.{' '}
        <a href="https://coderhelm.com/privacy/#cookies" className="underline underline-offset-2 hover:text-fd-foreground">
          Cookies we use
        </a>
      </p>
      <div className="mt-3 flex gap-2 sm:mt-0 sm:shrink-0">
        <button type="button" className={button} onClick={() => choose('denied')}>
          Reject
        </button>
        <button type="button" className={button} onClick={() => choose('granted')}>
          Accept
        </button>
      </div>
    </div>
  );
}

/** Opens the choice again; shown only where analytics can run. */
export function CookieSettingsLink({ className }: { className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(shouldLoad(window.location.hostname)), []);
  if (!shown) return null;
  return (
    <button type="button" data-testid="cookie-settings" className={`cursor-pointer ${className ?? ''}`} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}
