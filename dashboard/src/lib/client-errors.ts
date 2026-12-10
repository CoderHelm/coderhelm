// Dashboard errors reach the logs: a render crash caught by a boundary, an
// error nobody caught, an unhandled promise rejection. One small report goes
// to the gateway (POST /api/client-errors): the route (no query, no hash),
// the component, a short error message and the build. No names, no emails,
// no page content. Reports are limited here (a few a minute, never the same
// one twice) and again by the gateway.

import { apiBase } from "@/lib/runtime-config";

export type ClientErrorKind = "render" | "rejection" | "error";

export interface ClientErrorReport {
  kind: ClientErrorKind;
  route: string;
  component: string;
  message: string;
  build: string;
}

const MAX_PER_MINUTE = 5;
const sent: number[] = [];
const seen = new Set<string>();

/** The message with anything that looks like an address, a token or a long number taken out, cut short. */
export function scrubMessage(m: string): string {
  return m
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/https?:\/\/[^\s"')]+/g, (u) => {
      try {
        return new URL(u).origin + new URL(u).pathname;
      } catch {
        return "[url]";
      }
    })
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[id]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** The page's path, the same with or without its trailing slash (the static site is served both ways), so reports of one page group together. */
export function routeOf(pathname: string): string {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (p || "/").slice(0, 200);
}

export function buildReport(kind: ClientErrorKind, error: unknown, component: string): ClientErrorReport {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "unknown";
  return {
    kind,
    route: typeof window === "undefined" ? "" : routeOf(window.location.pathname),
    component: component.slice(0, 80),
    message: scrubMessage(message),
    build: (process.env.NEXT_PUBLIC_BUILD || "dev").slice(0, 16),
  };
}

/** Tell the gateway. Never throws, never waits, and never reports the same thing twice or more than a few a minute. */
export function reportClientError(kind: ClientErrorKind, error: unknown, component = ""): void {
  try {
    const report = buildReport(kind, error, component);
    const id = `${report.kind}|${report.route}|${report.component}|${report.message}`;
    if (seen.has(id)) return;
    const now = Date.now();
    while (sent.length && now - sent[0] > 60_000) sent.shift();
    if (sent.length >= MAX_PER_MINUTE) return;
    seen.add(id);
    sent.push(now);
    void fetch(`${apiBase()}/api/client-errors`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    }).catch(() => undefined);
  } catch {
    // Reporting is best effort.
  }
}

let installed = false;

/** Reports errors and rejections nothing caught (once per page). */
export function installClientErrorReporting(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => {
    // A script or image that failed to load has no error to report.
    if (e.error) reportClientError("error", e.error, "window");
  });
  window.addEventListener("unhandledrejection", (e) => reportClientError("rejection", e.reason, "promise"));
}
