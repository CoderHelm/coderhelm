"use client";

import { useEffect } from "react";

/**
 * Old addresses with no page of their own any more. A path under one of
 * these prefixes lands on its new page (static export has no server
 * redirects, so the 404 page sends it on). `/inbox` itself, `/inbox/answer`
 * and `/inbox/pr` have their own redirect pages.
 */
export const OLD_PREFIXES: [string, string][] = [["/inbox/", "/foryou"]];

export function oldAddressTarget(path: string): string | null {
  const hit = OLD_PREFIXES.find(([from]) => path.startsWith(from));
  return hit ? hit[1] : null;
}

export function OldAddress() {
  useEffect(() => {
    const to = oldAddressTarget(window.location.pathname);
    if (to) window.location.replace(to);
  }, []);
  return null;
}
