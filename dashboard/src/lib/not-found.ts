// What the 404 page says about the address that was asked for. A link that
// lands there is usually a stale one: a run, a pull request or a ticket that
// was removed, or that belongs to a team this session is not in. The page
// names the kind of thing when the address shows it, and points to the list
// it would have been on.

export type MissingKind = "run" | "pr" | "ticket" | "plan" | "settings";

/** Words in an address that say what it pointed at, first match wins. */
const SEGMENTS: [RegExp, MissingKind][] = [
  [/^(prs?|pulls?|pull-requests?|reviewer)$/i, "pr"],
  [/^runs?$/i, "run"],
  [/^(tickets?|issues?|navigator)$/i, "ticket"],
  [/^plans?$/i, "plan"],
  [/^settings$/i, "settings"],
];

/** A Jira-style key in the address (WEB-12) also means a ticket. */
const TICKET_KEY = /^[A-Z][A-Z0-9]+-\d+$/;

/** The kind of thing an address pointed at, or null when it does not say. */
export function missingKind(pathname: string): MissingKind | null {
  const segments = pathname.split("/").filter(Boolean);
  for (const seg of segments) {
    let word = seg;
    try {
      word = decodeURIComponent(seg);
    } catch {
      /* keep it as it is */
    }
    const hit = SEGMENTS.find(([re]) => re.test(word));
    if (hit) return hit[1];
  }
  return segments.some((s) => TICKET_KEY.test(s)) ? "ticket" : null;
}

/** The one line under the heading. */
export const MISSING_LINE: Record<MissingKind | "page", string> = {
  page: "This page doesn't exist or you don't have access.",
  run: "This run may have been removed, or it belongs to another team.",
  pr: "This pull request may have been closed or removed, or it belongs to another team.",
  ticket: "This ticket may have been removed, or it belongs to another team.",
  plan: "This plan may have been deleted, or it belongs to another team.",
  settings: "This settings page doesn't exist, or your role can't open it.",
};

/** The list the thing would have been on, when it is not Runs or For you. */
export const MISSING_LIST: Partial<Record<MissingKind, { label: string; href: string }>> = {
  pr: { label: "Pull requests", href: "/prs" },
  ticket: { label: "Navigator", href: "/navigator" },
  plan: { label: "Plans", href: "/plans" },
  settings: { label: "Settings", href: "/settings" },
};
