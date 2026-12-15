"use client";

import { useSyncExternalStore } from "react";

// The address the visitor asked for. The 404 page is one static file served
// for every unknown path, so the path is only known in the browser.
const noop = () => () => {};

export function MissedPath() {
  const path = useSyncExternalStore(noop, () => window.location.pathname, () => "");
  return <span className="min-w-0 truncate">{path}</span>;
}
