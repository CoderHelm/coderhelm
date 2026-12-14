'use client';

// The cookie choice on docs.coderhelm.com (lib/consent.ts). A small card,
// bottom left (across the bottom on a phone), on the first visit; "Cookie
// settings" (the sidebar's foot and the install and uninstall guides) opens it
// again at its settings. Reject all and Accept all look the same and sit side
// by side. The card takes the docs' light or dark theme. Nothing shows on
// localhost, previews or a self-hosted build.

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { shouldLoad } from '@/lib/analytics';
import { OPEN_EVENT, readChoice, saveChoice, type Choice } from '@/lib/consent';

type View = 'closed' | 'choice' | 'settings';

// One look for every button in the card, Reject all and Accept all included.
const button =
  'min-h-10 cursor-pointer rounded-md border border-fd-border bg-fd-secondary px-3 py-2 text-sm font-medium text-fd-foreground transition-colors hover:bg-fd-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring';

export function ConsentBanner() {
  const [view, setView] = useState<View>('closed');
  const [analytics, setAnalytics] = useState(false);
  const card = useRef<HTMLElement>(null);
  const customize = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const backToCustomize = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!shouldLoad(window.location.hostname)) return;
    if (readChoice() === null) setView('choice');
    // Cookie settings: straight to the two rows, showing the choice in force.
    const reopen = () => {
      opener.current = document.activeElement;
      setAnalytics(readChoice() === 'granted');
      setView('settings');
    };
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  // Focus goes to the card when it opens or changes view, so a keyboard or a
  // screen reader starts there; Back returns it to Customize.
  useEffect(() => {
    if (view === 'closed') return;
    if (view === 'choice' && backToCustomize.current) customize.current?.focus();
    else card.current?.focus();
    backToCustomize.current = false;
  }, [view]);

  const close = useCallback(() => {
    setView('closed');
    const back = opener.current;
    opener.current = null;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  }, []);

  if (view === 'closed') return null;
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
      aria-describedby={view === 'choice' ? textId : undefined}
      data-testid="cookie-banner"
      data-view={view}
      onKeyDown={(e) => {
        // Escape closes the card only once a choice is kept.
        if (e.key === 'Escape' && readChoice() !== null) close();
      }}
      className="fixed inset-x-3 bottom-3 z-50 mb-[env(safe-area-inset-bottom)] rounded-xl border border-fd-border bg-fd-card p-5 text-fd-card-foreground shadow-lg outline-none sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-96"
    >
      <h2 id={titleId} className="text-base font-semibold text-fd-foreground">
        Cookie settings
      </h2>
      {view === 'choice' ? (
        <>
          <p id={textId} className="mt-2 text-sm leading-relaxed text-fd-muted-foreground">
            We use optional analytics cookies to understand how people use this site. Reject them and we won&apos;t set any.{' '}
            <a href="https://coderhelm.com/privacy/#cookies" className="underline underline-offset-2 hover:text-fd-foreground">
              Cookies we use
            </a>
          </p>
          <div className="mt-4 grid gap-2">
            <button
              ref={customize}
              type="button"
              className={button}
              onClick={() => {
                setAnalytics(readChoice() === 'granted');
                setView('settings');
              }}
            >
              Customize cookie settings
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button} onClick={() => choose('denied')}>
                Reject all cookies
              </button>
              <button type="button" className={button} onClick={() => choose('granted')}>
                Accept all cookies
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-fd-border rounded-lg border border-fd-border">
            <li className="flex items-start justify-between gap-4 p-3">
              <div>
                <p className="text-sm font-medium text-fd-foreground">Necessary</p>
                <p className="mt-0.5 text-xs leading-relaxed text-fd-muted-foreground">
                  Remembers this choice and guide progress.
                </p>
              </div>
              <span className="shrink-0 pt-0.5 text-xs font-medium text-fd-foreground/80">Always on</span>
            </li>
            <li className="flex items-start justify-between gap-4 p-3">
              <div>
                <p id={`${id}-analytics`} className="text-sm font-medium text-fd-foreground">
                  Analytics
                </p>
                <p id={`${id}-analytics-help`} className="mt-0.5 text-xs leading-relaxed text-fd-muted-foreground">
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
                className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring ${analytics ? 'border-fd-primary bg-fd-primary' : 'border-fd-muted-foreground bg-fd-secondary'}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0.5 h-4 w-4 rounded-full transition-transform motion-reduce:transition-none ${analytics ? 'translate-x-4 bg-fd-primary-foreground' : 'bg-fd-muted-foreground'}`}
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
                setView('choice');
              }}
            >
              Back
            </button>
            <button type="button" className={button} onClick={() => choose(analytics ? 'granted' : 'denied')}>
              Save
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Opens the card again at its settings; shown only where analytics can run. */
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
