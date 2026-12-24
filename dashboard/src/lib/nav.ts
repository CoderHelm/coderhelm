// The app's top-level destinations: the places a person goes, each with
// the pages that belong to it. The sidebar lists the destinations; when a
// destination has more than one page, the shell shows its pages as tabs
// above the page (components/section-tabs.tsx). Settings has its own left
// list of pages (components/settings-nav.tsx), read from settings-items.tsx.

import { ANY_CHANGE } from "./capabilities";
import { KNOWLEDGE_HREF, normalizePath } from "./routes";

export type NavIconKey = "foryou" | "machine" | "course" | "voyages" | "runs" | "prs" | "plans" | "reviews" | "logs" | "chat" | "knowledge" | "map" | "plugins" | "insights" | "settings" | "admin" | "queue" | "security" | "setup";

export interface NavPage {
  href: string;
  label: string;
  /** Shown only to someone whose role includes this capability (or `ANY_CHANGE`). */
  need?: string;
}

export interface NavSection {
  key: string;
  label: string;
  /** A shorter name for the phone's bottom bar, where five items share 320px. */
  phoneLabel?: string;
  icon: NavIconKey;
  /** The section's pages, the first one the person can open is where the menu item goes. */
  pages: NavPage[];
  /** Paths that also mark the section as current (an item's page, a sub page). */
  alsoUnder?: string[];
  superAdminOnly?: boolean;
  /** A count beside the label. */
  countKey?: "supportQueue" | "securityUrgent" | "setupTodo" | "foryou";
  /** Shown only while this team flag is on. */
  flag?: "plugins";
  /** Other words ⌘K finds the section by ("project", "epic" for Voyages). */
  keywords?: string[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    // One person's own page: what needs them now (grouped by whose turn it
    // is), their sprint, CoderHelm's work for them, their pull requests
    // waiting on others (lib/foryou.ts), with its one-screen answers
    // (/foryou/answer, /foryou/pr). The old /inbox addresses redirect here.
    // Where a phone opens.
    key: "foryou",
    label: "For you",
    icon: "foryou",
    pages: [{ href: "/foryou", label: "For you" }],
    alsoUnder: ["/inbox"],
    countKey: "foryou",
  },
  {
    // Local runs: install the runner on your own machine, then the same page
    // is its control centre (lib/local-runs.ts).
    key: "machine",
    label: "Your machine",
    icon: "machine",
    pages: [{ href: "/machine", label: "Your machine" }],
  },
  {
    // The team's project manager: the Jira sprint (or kanban board) with where
    // every ticket is, the order of work between tickets, what CoderHelm
    // suggests and what is stuck (lib/navigator.ts). A ticket opens beside it
    // (/navigator?item=KEY). Reading it is everyone's ("view"). On a phone it is
    // in the Menu sheet, not the bottom bar, so the bar's four places don't move.
    key: "course",
    label: "Navigator",
    icon: "course",
    pages: [{ href: "/navigator", label: "Navigator", need: "view" }],
  },
  {
    // Bigger pieces of work CoderHelm runs from an idea, a spec or tickets:
    // broken into milestones and items, put in order and kept on track
    // (lib/voyages.ts). Navigator keeps the sprint; Voyages cross sprints.
    key: "voyages",
    label: "Voyages",
    icon: "voyages",
    pages: [{ href: "/voyages", label: "Voyages", need: "view" }],
    keywords: ["voyage", "project", "epic", "spec", "milestone"],
  },
  {
    // Every run, and the work that starts them by itself.
    key: "runs",
    label: "Runs",
    icon: "runs",
    pages: [
      { href: "/", label: "Runs" },
      { href: "/automatic-tasks", label: "Automatic tasks", need: ANY_CHANGE },
      { href: "/runs/waits", label: "Open waits", need: "agent_settings" },
    ],
    alsoUnder: ["/runs", "/skills/schedules"],
  },
  // Every open pull request in the installed repos, people's and CoderHelm's,
  // grouped by whose turn it is. Reading it is everyone's ("view"). Its key is
  // the phone bar's "prs" place.
  // The Overview (the org's state in one screen) comes first, so the menu
  // lands there; the List is every pull request by whose turn it is.
  {
    key: "prs",
    label: "Pull requests",
    icon: "prs",
    pages: [
      { href: "/prs/overview", label: "Overview", need: "view" },
      { href: "/prs", label: "List", need: "view" },
    ],
  },
  {
    key: "plans",
    label: "Plans",
    icon: "plans",
    pages: [
      { href: "/plans", label: "Plans" },
      { href: "/plans/templates", label: "Templates" },
    ],
  },
  {
    key: "reviews",
    label: "Code review",
    icon: "reviews",
    pages: [
      { href: "/reviewer", label: "Reviewer", need: ANY_CHANGE },
      { href: "/reviewer/stale", label: "Stale PRs", need: ANY_CHANGE },
      { href: "/reviewer/risk", label: "Risk", need: ANY_CHANGE },
      { href: "/tests", label: "Tests", need: ANY_CHANGE },
      { href: "/releases", label: "Releases", need: "reviews" },
    ],
  },
  {
    // Production signal: what the log analyzer found and the alerts that
    // fired, each one a start on a fix.
    key: "logs",
    label: "Logs",
    icon: "logs",
    pages: [
      { href: "/logs", label: "Logs", need: "recommendations" },
      { href: "/alerts", label: "Alerts", need: "view_alerts" },
      // Which alerts become pull requests or messages: set where the alerts are.
      { href: "/alerts/routes", label: "Alert routes", need: "view_alerts" },
    ],
  },
  {
    // Advisories that touch the team's dependencies and their fixes. The
    // count is the open P0 and P1 findings.
    key: "security",
    label: "Security",
    icon: "security",
    pages: [
      { href: "/security", label: "Overview" },
      { href: "/security/infrastructure", label: "Infrastructure" },
      { href: "/security/policy", label: "Policy" },
    ],
    countKey: "securityUrgent",
  },
  { key: "chat", label: "Chat", icon: "chat", pages: [{ href: "/chat", label: "Chat", need: "brain_read" }] },
  {
    key: "knowledge",
    label: "Knowledge",
    icon: "knowledge",
    pages: [
      { href: KNOWLEDGE_HREF, label: "Knowledge", need: "brain_read" },
      // How the team works, written down for CoderHelm to follow: used and
      // written day to day, so here and not in Settings.
      { href: "/skills", label: "Skills", need: ANY_CHANGE },
      // Anyone on the team may connect an AI tool as themselves.
      { href: "/connect", label: "AI tools" },
    ],
  },
  {
    // How the app fits together across its repositories. Its own entry
    // beside Chat and Knowledge (Chat answers from it), and only here: not
    // also a tab under Insights, so one page has one place in the menu.
    // Reading the map is everyone's (the gateway's GET /api/app-map is in no
    // capability), so every role has the entry; building it again is an
    // admin's, and the page hides that button by itself.
    key: "app-map",
    label: "App map",
    icon: "map",
    pages: [{ href: "/app-map", label: "App map" }],
  },
  {
    // Packages a team installs; hidden until the team's plugins flag is on.
    key: "plugins",
    label: "Plugins",
    icon: "plugins",
    flag: "plugins",
    pages: [
      { href: "/plugins", label: "Plugins", need: "plugins.view" },
      { href: "/plugins/review", label: "Review", need: "plugins.view" },
      { href: "/audit", label: "Audit log", need: "plugins.audit" },
    ],
  },
  {
    key: "insights",
    label: "Insights",
    icon: "insights",
    pages: [
      { href: "/analytics", label: "Analytics", need: ANY_CHANGE },
      { href: "/learning", label: "Learning", need: ANY_CHANGE },
      { href: "/memory", label: "Memory", need: ANY_CHANGE },
      { href: "/graph", label: "Code graph", need: ANY_CHANGE },
      { href: "/infrastructure", label: "Infrastructure", need: ANY_CHANGE },
      { href: "/health", label: "Health", need: "system" },
    ],
  },
  {
    // Recommended settings per repo. The count is the new recommendations
    // plus the repos not set up yet, shown as "9+" past nine.
    key: "setup",
    label: "Setup",
    icon: "setup",
    pages: [{ href: "/setup", label: "Setup", need: ANY_CHANGE }],
    countKey: "setupTodo",
  },
  {
    key: "settings",
    label: "Settings",
    icon: "settings",
    pages: [{ href: "/settings", label: "Settings" }],
    // Data sources is a Settings page at its own address.
    alsoUnder: ["/settings", "/data-sources"],
  },
];

/**
 * The sidebar's groups, in order: a few short lists with a small label each,
 * so the menu reads at a glance. The first group has no label (where a day
 * starts); the last is pinned at the foot of the sidebar beside Help. A
 * destination is listed here by its key; one that is in no group (a new one)
 * goes at the end of Work until it is given a place. Who sees what is still
 * decided per destination (its pages' capabilities, its flag), never here.
 */
export interface NavGroup {
  key: string;
  /** The group's small label; none for the first group. */
  label?: string;
  sections: string[];
  /** Pinned at the foot of the sidebar with Help (on a phone, the end of the Menu sheet's list). */
  pinned?: boolean;
}

export const NAV_GROUPS: NavGroup[] = [
  { key: "start", sections: ["foryou", "course", "chat"] },
  { key: "work", label: "Work", sections: ["runs", "prs", "plans", "voyages", "machine", "plugins"] },
  { key: "quality", label: "Quality", sections: ["reviews", "security", "logs"] },
  { key: "know", label: "Know your app", sections: ["app-map", "knowledge", "insights"] },
  { key: "team", sections: ["setup", "settings"], pinned: true },
];

/** The group a destination with no place of its own joins. */
const NAV_GROUP_FALLBACK = "work";

/** The destinations this person can open, in their groups; a group with none is left out. */
export function navGroups<T extends { section: NavSection }>(visible: T[], groups: NavGroup[] = NAV_GROUPS): { group: NavGroup; items: T[] }[] {
  const listed = new Set(groups.flatMap((g) => g.sections));
  return groups
    .map((group) => {
      const items = group.sections.flatMap((key) => visible.filter((x) => x.section.key === key));
      if (group.key === NAV_GROUP_FALLBACK) items.push(...visible.filter((x) => !listed.has(x.section.key)));
      return { group, items };
    })
    .filter((g) => g.items.length > 0);
}

/**
 * On a phone, the bottom bar holds four destinations and a Menu button; Menu
 * opens a sheet with every destination, searchable. The four, in order:
 * For you (where a phone opens, and the only count in the bar), Runs, Pull
 * requests and Chat. Security, Code review and the rest are in the sheet.
 *
 * "prs" is the Pull requests destination (/prs). While it is not in
 * NAV_SECTIONS (an older dashboard build) its slot is left out, never filled
 * with another destination, so the bar's places don't move under a thumb.
 */
export const PHONE_BAR_KEYS = ["foryou", "runs", "prs", "chat"] as const;
export const PHONE_BAR_SIZE = 4;

/** Shorter names for the bar, where five items share 320px: a section's `phoneLabel`, or this. */
export const PHONE_LABELS: Record<string, string> = { prs: "PRs" };

export function phoneLabel(section: NavSection): string {
  return section.phoneLabel ?? PHONE_LABELS[section.key] ?? section.label;
}

/** The destinations in the phone's bottom bar, from the ones this person can open. */
export function phoneBar<T extends { section: NavSection }>(visible: T[]): T[] {
  const order = PHONE_BAR_KEYS as readonly string[];
  return visible
    .filter((x) => order.includes(x.section.key) && !x.section.superAdminOnly)
    .sort((a, b) => order.indexOf(a.section.key) - order.indexOf(b.section.key))
    .slice(0, PHONE_BAR_SIZE);
}

/** Only for the install's platform admins. */
export const ADMIN_SECTIONS: NavSection[] = [
  {
    key: "admin",
    label: "Admin",
    icon: "admin",
    pages: [
      { href: "/admin", label: "Platform admin" },
      { href: "/admin/self-host", label: "Self-host" },
    ],
    superAdminOnly: true,
  },
  { key: "queue", label: "Support queue", icon: "queue", pages: [{ href: "/admin/tickets", label: "Support queue" }], superAdminOnly: true, countKey: "supportQueue" },
];

function under(path: string, href: string): boolean {
  // Hrefs may end in a slash (Knowledge's does); paths never do.
  const base = normalizePath(href);
  if (base === "/") return path === "/";
  return path === base || path.startsWith(`${base}/`);
}

/** The pages of a section this person can open. */
export function visiblePages(section: NavSection, allowed: (need?: string) => boolean): NavPage[] {
  return section.pages.filter((p) => allowed(p.need));
}

/**
 * The section the path belongs to: the one with the longest matching page
 * or `alsoUnder` prefix, so /brain/knowledge is Knowledge, not Chat.
 */
export function sectionFor(pathname: string | null | undefined, sections: NavSection[] = [...NAV_SECTIONS, ...ADMIN_SECTIONS]): NavSection | undefined {
  const path = normalizePath(pathname);
  let best: { s: NavSection; len: number } | undefined;
  for (const s of sections) {
    for (const href of [...s.pages.map((p) => p.href), ...(s.alsoUnder ?? [])]) {
      if (under(path, href) && (!best || href.length > best.len)) best = { s, len: href.length };
    }
  }
  return best?.s;
}

/**
 * The tabs to show above a page: its section's pages, when the section has
 * more than one the person can open and the path is one of them (not an
 * item's page underneath).
 */
export function sectionTabs(pathname: string | null | undefined, allowed: (need?: string) => boolean, pluginsOn = true): { section: NavSection; pages: NavPage[]; current: string } | null {
  const path = normalizePath(pathname);
  const section = sectionFor(path, NAV_SECTIONS);
  if (!section) return null;
  // A section behind a flag that's off has no tabs, as it has no menu entry
  // (the audit log opens on its own whatever the plugins flag).
  if (section.flag === "plugins" && !pluginsOn) return null;
  const pages = visiblePages(section, allowed);
  if (pages.length < 2) return null;
  const current = pages.find((p) => normalizePath(p.href) === path);
  return current ? { section, pages, current: current.href } : null;
}
