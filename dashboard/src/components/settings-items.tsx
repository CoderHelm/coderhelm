import type { ReactNode } from "react";
import { ANY_CHANGE } from "@/lib/capabilities";
import { normalizePath, type Crumb } from "@/lib/routes";
import {
  BellIcon, BookIcon, CpuIcon, DatabaseIcon, GitBranchIcon, KeyIcon, LifeBuoyIcon,
  LockIcon, PenIcon, PlanIcon, PluginIcon, RepeatIcon, ShieldCheckIcon, ShieldIcon, TargetIcon, UsersIcon, WrenchIcon,
} from "./icons";

/** Keys for the small "current value" line some items show on the hub. */
export type SettingsStatusKey =
  | "usage" | "repos" | "team" | "alerts" | "dataSources" | "integrations" | "models" | "security"
  | "setup" | "deliveries" | "system";

export interface SettingsItem {
  href: string;
  title: string;
  description: string;
  /** Other words people search for it by (in-page settings, synonyms). */
  keywords?: string;
  icon: ReactNode;
  /** The capability (lib/capabilities.ts) that opens the page. */
  view: string;
  /** The capability that changes what the page shows. */
  edit: string;
  status?: SettingsStatusKey;
  /** Only on a self-hosted install, and only for its install admins. */
  selfHostOnly?: boolean;
  /** Only on a self-hosted install (for whoever holds `view`). */
  selfHosted?: boolean;
  /** Listed in the menu under this item's href instead of on its own (a tab of it). */
  navUnder?: string;
  /** The SETTINGS_TABS set this page belongs to. */
  tabs?: string;
}

export interface SettingsGroup {
  id: string;
  label: string;
  items: SettingsItem[];
}

// The one list of settings pages. The hub, the breadcrumb on every settings
// page and the e2e test that opens each page all read it, so a page cannot be
// listed in one place and missing (or gated differently) in another.
//
// `view`/`edit` are capabilities from the gateway's table, the same ones its
// checks use: a page is only listed for someone whose requests it would
// accept, so nothing on the hub leads to a page that turns the person away.
export const SETTINGS_GROUPS: SettingsGroup[] = [
  // Yours first: everyone sees it. Then the team's own admin, then how
  // CoderHelm does its work, then what it connects to, then what it sends.
  {
    id: "account",
    label: "Your account",
    items: [
      { href: "/settings/notifications", title: "Notifications", description: "Which emails CoderHelm sends you.", keywords: "email emails weekly summary run failed", icon: <BellIcon />, view: "own_account", edit: "own_account" },
      { href: "/settings/security", title: "Security", description: "Your password and your authenticator app.", keywords: "password two-factor 2fa mfa authenticator code", icon: <LockIcon />, view: "own_account", edit: "own_account", status: "security" },
      { href: "/settings/connected-apps", title: "Connected AI apps", description: "Claude, Cursor and other apps you let use CoderHelm as you.", keywords: "mcp claude cursor vs code oauth", icon: <PluginIcon />, view: "own_account", edit: "own_account" },
    ],
  },
  {
    id: "team",
    label: "Team",
    items: [
      { href: "/settings/team", title: "Members and roles", description: "Who is on the team and what each role can do.", keywords: "people invite invites custom role permissions owner admin", icon: <UsersIcon />, view: "view_team", edit: "people", status: "team" },
      { href: "/settings/sign-in", title: "Sign-in rules", description: "Two-factor sign-in, single sign-on with Okta or Microsoft Entra, and how each member signs in.", keywords: "sso saml 2fa mfa domains", icon: <LockIcon />, view: "sign_in", edit: "sign_in", tabs: "signin" },
      { href: "/settings/api-keys", title: "API keys", description: "Keys for your own scripts and tools.", keywords: "token scopes rate limit", icon: <KeyIcon />, view: "api_keys", edit: "api_keys" },
      { href: "/settings/support-access", title: "Support access", description: "Let CoderHelm support look, read only, for a while.", keywords: "help support look", icon: <LifeBuoyIcon />, view: "support", edit: "support" },
      { href: "/settings/budget", title: "Token limit", description: "Monthly limits. Work pauses when the team reaches one.", keywords: "budget usage tokens spend cost billing cache", icon: <TargetIcon />, view: ANY_CHANGE, edit: "budget", status: "usage" },
    ],
  },
  {
    id: "automation",
    label: "How CoderHelm works",
    items: [
      { href: "/settings/repos", title: "Repositories", description: "Turn CoderHelm on or off for each repository.", keywords: "repos github codegen environment", icon: <GitBranchIcon />, view: ANY_CHANGE, edit: "repos", status: "repos" },
      { href: "/settings/workflow", title: "Workflow", description: "Where plans go and what lands in the pull request.", keywords: "plans pull requests branch commit", icon: <PlanIcon />, view: "agent_settings", edit: "agent_settings" },
      { href: "/settings/instructions", title: "Instructions", description: "Rules, voice and conventions CoderHelm follows.", keywords: "conventions rules voice guardrails", icon: <WrenchIcon />, view: "agent_settings", edit: "agent_settings", tabs: "instructions" },
      { href: "/settings/guardrails", title: "Rules", description: "Rules CoderHelm always follows, for every repository or just one.", keywords: "guardrails never always", icon: <ShieldIcon />, view: "agent_settings", edit: "agent_settings", navUnder: "/settings/instructions", tabs: "instructions" },
      { href: "/settings/voice", title: "Voice", description: "How CoderHelm writes commits, pull requests and comments.", keywords: "tone style writing", icon: <PenIcon />, view: "agent_settings", edit: "agent_settings", navUnder: "/settings/instructions", tabs: "instructions" },
      { href: "/settings/agents", title: "Agent permissions", description: "What agents may do alone, and what waits for approval.", keywords: "approval approve autonomy", icon: <ShieldCheckIcon />, view: "view", edit: "agents.permissions" },
      { href: "/settings/models", title: "AI models", description: "Which AI does the work, and whose account pays.", keywords: "claude anthropic bedrock api key model", icon: <CpuIcon />, view: "model_provider", edit: "model_provider", status: "models" },
      { href: "/skills", title: "Skills", description: "Step by step guides from a repository.", keywords: "guides runbooks", icon: <BookIcon />, view: ANY_CHANGE, edit: ANY_CHANGE },
    ],
  },
  {
    id: "connections",
    label: "Integrations and data",
    items: [
      { href: "/settings/integrations", title: "Integrations", description: "GitHub, Jira, AWS and chat, and whether each works.", keywords: "github jira aws slack teams websites domains", icon: <PluginIcon />, view: "view_integrations", edit: "integrations", status: "integrations" },
      { href: "/connections", title: "Connected accounts", description: "Accounts and remote servers plugins and agents may use.", keywords: "mcp servers accounts", icon: <PluginIcon />, view: "view_integrations", edit: "integrations" },
      { href: "/data-sources", title: "Data sources", description: "Live systems the reviewer may read. Read only.", keywords: "database read only reviewer", icon: <DatabaseIcon />, view: "data_sources", edit: "data_sources", status: "dataSources" },
    ],
  },
  {
    id: "events",
    label: "Alerts and events",
    items: [
      { href: "/settings/alerts", title: "Alert routes", description: "Turn monitoring alerts into pull requests or messages.", keywords: "alarms sns cloudwatch channel", icon: <BellIcon />, view: "view_alerts", edit: "alerts", status: "alerts" },
      { href: "/settings/webhooks", title: "Outgoing webhooks", description: "Send CoderHelm's events to your own systems, signed.", keywords: "endpoint events signing secret", icon: <RepeatIcon />, view: "webhooks", edit: "webhooks" },
      { href: "/settings/deliveries", title: "Deliveries", description: "Every event in and message out, and the ones that failed.", keywords: "failed webhook email messages log", icon: <RepeatIcon />, view: "integrations", edit: "integrations", status: "deliveries" },
    ],
  },
  {
    id: "install",
    label: "This install",
    items: [
      { href: "/settings/setup", title: "Setup checks", description: "What is left to set up, checked live.", keywords: "doctor checklist", icon: <WrenchIcon />, view: "system", edit: "system", selfHostOnly: true, status: "setup" },
      { href: "/settings/system", title: "Version and updates", description: "The running version, updates, history and roll back.", keywords: "upgrade release maintenance window channel", icon: <CpuIcon />, view: "system", edit: "system", selfHostOnly: true, status: "system" },
      { href: "/settings/sign-in-apps", title: "Sign-in apps", description: "The apps people sign in to connectors with.", keywords: "notion google drive oauth", icon: <KeyIcon />, view: "system", edit: "system", selfHostOnly: true },
      { href: "/settings/emails", title: "Email", description: "Which emails this install sends, and how.", keywords: "smtp ses sender", icon: <BellIcon />, view: "emails", edit: "emails", selfHostOnly: true },
    ],
  },
];

/**
 * Settings that sit inside a page, so "Find a setting" finds them by their own
 * name ("Okta", "maintenance window") and not only by the page's. Each opens
 * the page it is on; who may see it is the page's item's rule.
 */
export interface SettingsFind {
  label: string;
  href: string;
  keywords?: string;
}

export const SETTINGS_FINDS: SettingsFind[] = [
  { label: "Your password", href: "/settings/security", keywords: "change password" },
  { label: "Authenticator app", href: "/settings/security", keywords: "two-factor 2fa mfa code" },
  { label: "Which emails you get", href: "/settings/notifications", keywords: "weekly summary run failed token warning" },
  { label: "Invite a member", href: "/settings/team", keywords: "pending invites add people" },
  { label: "Roles and what each may do", href: "/settings/team", keywords: "custom role permissions" },
  { label: "Two-factor sign-in for everyone", href: "/settings/sign-in", keywords: "2fa mfa require" },
  { label: "How each member signs in", href: "/settings/sign-in/members", keywords: "one-time link second factor" },
  { label: "Single sign-on with Okta", href: "/settings/sign-in/okta", keywords: "sso saml okta domains" },
  { label: "Single sign-on with Microsoft Entra", href: "/settings/sign-in/microsoft", keywords: "sso azure entra tenant domains" },
  { label: "Key scopes and requests a minute", href: "/settings/api-keys", keywords: "rate limit expires revoke" },
  { label: "Monthly token limits", href: "/settings/budget", keywords: "budget cache read write" },
  { label: "Limits on one run", href: "/settings/budget", keywords: "run tokens day quiet pull requests" },
  { label: "Codegen environment", href: "/settings/repos/codegen", keywords: "tools versions setup commands build test" },
  { label: "Where plan tasks go", href: "/settings/workflow", keywords: "jira github destination" },
  { label: "Add the plan to the pull request", href: "/settings/workflow", keywords: "openspec" },
  { label: "Let plans read your AWS logs", href: "/settings/workflow", keywords: "logs plans" },
  { label: "Branch, commit and pull request names", href: "/settings/workflow", keywords: "git conventions" },
  { label: "Conventions", href: "/settings/instructions", keywords: "custom instructions" },
  { label: "Anthropic API key", href: "/settings/models", keywords: "claude key bedrock" },
  { label: "GitHub", href: "/settings/integrations/github", keywords: "app repositories" },
  { label: "Jira", href: "/settings/integrations/jira", keywords: "webhook secret default project" },
  { label: "AWS", href: "/settings/integrations/aws", keywords: "role arn log groups region metrics" },
  { label: "Post alerts to the team channel", href: "/settings/alerts", keywords: "slack teams" },
  { label: "Daily token budget for alert runs", href: "/settings/alerts", keywords: "alerts tokens" },
  { label: "Automatic fix pull requests for log findings", href: "/settings/alerts", keywords: "autofix" },
  { label: "Signing secret", href: "/settings/webhooks", keywords: "replay events endpoint" },
  { label: "Automatic updates", href: "/settings/system", keywords: "maintenance window update channel time zone" },
  { label: "Doctor command", href: "/settings/setup", keywords: "checklist" },
];

/** Pages shown as tabs of one settings item (Instructions: rules, voice, conventions; Sign-in: overview, members, each provider). */
export const SETTINGS_TABS: Record<string, { href: string; label: string }[]> = {
  signin: [
    { href: "/settings/sign-in", label: "Overview" },
    { href: "/settings/sign-in/members", label: "Members" },
    { href: "/settings/sign-in/okta", label: "Okta" },
    { href: "/settings/sign-in/microsoft", label: "Microsoft Entra" },
  ],
  instructions: [
    { href: "/settings/instructions", label: "Conventions" },
    { href: "/settings/guardrails", label: "Rules" },
    { href: "/settings/voice", label: "Voice" },
  ],
};

export const SETTINGS_ITEMS: SettingsItem[] = SETTINGS_GROUPS.flatMap((g) => g.items);

/** Whether this install offers the item at all (before any capability check). */
export function offered(item: SettingsItem, selfHosted: boolean, platformAdmin: boolean): boolean {
  if (item.selfHostOnly) return selfHosted && platformAdmin;
  if (item.selfHosted) return selfHosted;
  return true;
}

/** The spoken name of a tab row. */
export const SETTINGS_TABS_LABEL: Record<string, string> = { signin: "Sign-in rules pages", instructions: "Instructions pages" };

/** The settings item for a path such as "/settings/budget/" (trailing slash optional). */
export function settingsItemFor(pathname: string): SettingsItem | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  return SETTINGS_ITEMS.find((i) => path === i.href || path.startsWith(`${i.href}/`));
}

/** The menu entry a path highlights: a tab page highlights the item it sits under. */
export function navItemFor(pathname: string): SettingsItem | undefined {
  const item = settingsItemFor(pathname);
  if (!item?.navUnder) return item;
  return SETTINGS_ITEMS.find((i) => i.href === item.navUnder);
}


/** The group a settings path sits in (a tab page counts for its item). */
export function settingsGroupFor(pathname: string): SettingsGroup | undefined {
  const item = navItemFor(pathname);
  return item ? SETTINGS_GROUPS.find((g) => g.items.includes(item)) : undefined;
}

/** One answer to "Find a setting": a page, or a setting on a page. */
export interface SettingsResult {
  href: string;
  label: string;
  /** Where it is: "Team" for a page, "Team, Sign-in rules" for a setting on one. */
  where: string;
  item: SettingsItem;
  kind: "page" | "setting";
}

/**
 * Every page and in-page setting the person may open that matches each word of
 * the query, pages first. Words match the start of a word, so "key" finds
 * "API keys" and "keyboard" but "ey" finds nothing.
 */
export function searchSettings(query: string, visible: (item: SettingsItem) => boolean): SettingsResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = (text: string) => {
    const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")}`;
    return words.every((w) => t.includes(` ${w.replace(/[^a-z0-9]+/g, " ").trim()}`));
  };
  const out: SettingsResult[] = [];
  for (const g of SETTINGS_GROUPS) {
    for (const item of g.items) {
      if (item.navUnder || !visible(item)) continue;
      if (matches(`${item.title} ${item.description} ${item.keywords ?? ""} ${g.label}`)) out.push({ href: item.href, label: item.title, where: g.label, item, kind: "page" });
    }
  }
  for (const f of SETTINGS_FINDS) {
    const item = navItemFor(f.href);
    const group = item && SETTINGS_GROUPS.find((g) => g.items.includes(item));
    if (!item || !group || !visible(settingsItemFor(f.href) ?? item)) continue;
    if (!matches(`${f.label} ${f.keywords ?? ""}`)) continue;
    // A setting named like its own page adds nothing.
    if (out.some((r) => r.href === f.href && r.label === f.label)) continue;
    out.push({ href: f.href, label: f.label, where: `${group.label}, ${item.title}`, item, kind: "setting" });
  }
  return out;
}

/** Paths that show the settings menu: everything under /settings, and the pages it lists elsewhere. */
export function inSettings(pathname: string | null | undefined): boolean {
  const path = normalizePath(pathname);
  return path === "/settings" || path.startsWith("/settings/") || !!settingsItemFor(path);
}

/**
 * A settings page's trail names its group too (Settings › Team › API keys),
 * so the page says where it sits even with the menu closed. Pages that live
 * at their own address (Data sources) still sit under Settings.
 */
export function settingsTrail(pathname: string | null | undefined, trail: Crumb[]): Crumb[] {
  const path = normalizePath(pathname);
  if (!inSettings(path)) return trail;
  const group = settingsGroupFor(path);
  if (!group) return trail;
  const crumb: Crumb = { label: group.label, href: `/settings#settings-group-${group.id}` };
  const at = trail.findIndex((c) => c.href === "/settings");
  if (at >= 0) return [...trail.slice(0, at + 1), crumb, ...trail.slice(at + 1)];
  return [{ label: "Settings", href: "/settings" }, crumb, ...trail];
}
