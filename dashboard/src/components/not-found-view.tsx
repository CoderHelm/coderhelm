"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass, fullWidthOnPhone } from "./ui";
import { useCommandPalette } from "./command-palette";
import { PixelPerson } from "./pixel-person";
import { Logo } from "./top-bar";
import { MISSING_LINE, MISSING_LIST, missingKind } from "@/lib/not-found";
import { siteUrl } from "@/lib/runtime-config";

// The 404 page's body. Signed in, it sits in the app's shell (sidebar, top
// bar and search) and offers the places a stale link most likely meant:
// For you, Runs, the list the item was on, search and back. Signed out, the
// shell has no menu to offer, so it stands alone with Sign in and the website.
//
// The address is read in the browser: the static export builds this page
// once, and CloudFront serves it for every address no page answers.

interface Asked {
  path: string;
  /** The path and query, as shown. */
  shown: string;
  /** There is a page in this tab's history to go back to. */
  back: boolean;
}

function useAsked(): Asked | null {
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => {
    const { pathname, search } = window.location;
    setAsked({ path: pathname, shown: `${pathname}${search}`, back: window.history.length > 1 });
  }, []);
  return asked;
}

function useIsMac() {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  }, []);
  return mac;
}

/** The address that was asked for, in a well so a long one wraps inside it. */
function AskedFor({ asked }: { asked: Asked | null }) {
  return (
    <div className="mt-6 rounded-lg border border-line bg-surface px-4 py-3" data-testid="not-found-path">
      <p className="text-xs text-fg-muted">The address you followed</p>
      {/* A space while the address is read, so nothing below moves. */}
      <p className="mt-1 text-data text-fg-secondary wrap-anywhere">{asked ? asked.shown : " "}</p>
    </div>
  );
}

export function NotFoundView({ signedIn = true }: { signedIn?: boolean }) {
  const asked = useAsked();
  const kind = asked ? missingKind(asked.path) : null;
  const list = kind ? MISSING_LIST[kind] : undefined;
  const { open } = useCommandPalette();
  const mac = useIsMac();
  const site = signedIn ? null : siteUrl();

  const heading = (
    <>
      <PixelPerson />
      <p className="mt-6 text-xs text-fg-muted">Error 404</p>
      <h1 className="mt-1 text-page-title text-fg-strong">Page not found</h1>
      <p className="mt-2 text-sm text-fg-secondary" data-testid="not-found-line">
        {/* Signed out, nothing says which team the link was for: one plain line. */}
        {signedIn ? MISSING_LINE[kind ?? "page"] : `${MISSING_LINE.page} Sign in to see your team's pages.`}
      </p>
    </>
  );

  if (!signedIn) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
        <main className="w-full max-w-md" data-testid="not-found" data-signed-in="false">
          <div className="mb-10 flex items-center gap-2.5">
            <Logo />
            <span className="text-sm font-semibold text-fg">CoderHelm</span>
          </div>
          {heading}
          <AskedFor asked={asked} />
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link href="/" className={`${buttonClass("primary")} ${fullWidthOnPhone}`}>
              Sign in
            </Link>
            {site && (
              <a href={site} rel="noopener" className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}>
                {site.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <section className="mx-auto w-full max-w-xl py-8 md:py-16" data-testid="not-found" data-signed-in="true">
      {heading}
      <AskedFor asked={asked} />
      <nav aria-label="Where to next" className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Link href="/foryou" className={`${buttonClass("primary")} ${fullWidthOnPhone}`}>
          For you
        </Link>
        {list && (
          <Link href={list.href} className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}>
            {list.label}
          </Link>
        )}
        <Link href="/" className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}>
          Runs
        </Link>
        <button
          type="button"
          onClick={() => open()}
          aria-keyshortcuts="Meta+K Control+K"
          className={`${buttonClass("secondary")} ${fullWidthOnPhone} gap-2`}
        >
          Search
          <kbd className="rounded-sm border border-line-strong px-1.5 font-sans text-xs text-fg-muted max-md:hidden">{mac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
        {asked?.back && (
          <button type="button" onClick={() => window.history.back()} className={`${buttonClass("ghost")} ${fullWidthOnPhone}`}>
            Go back
          </button>
        )}
      </nav>
    </section>
  );
}
