import type { ReactNode } from "react";
import { ANY_CHANGE } from "@/lib/capabilities";
import { normalizePath, type Crumb } from "@/lib/routes";
import { CardIcon } from "./billing/card-icon";
import {
  BellIcon, BookIcon, CpuIcon, LaptopIcon, DatabaseIcon, GitBranchIcon, KeyIcon, LifeBuoyIcon,
  LockIcon, PenIcon, PlanIcon, PullRequestIcon, PluginIcon, ChatIcon, RepeatIcon, ShieldCheckIcon, ShieldIcon, TargetIcon, UsersIcon, WrenchIcon,
} from "./icons";

/** Keys for the small "current value" line some items show on the hub. */
export type SettingsStatusKey =
  | "usage" | "repos" | "team" | "dataSources" | "integrations" | "models" | "security"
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
  /** Only where billing exists (hosted, configured, live or staff) and the team is billed. */
  billing?: boolean;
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
  // Two levels at most: an entry in a group, and tabs inside some entries.
  // Yours first (one entry, its pages are tabs), then the team's own admin,
  // then how the agents work, then what CoderHelm connects to, then the
  // install. What people use day to day lives where it is used: Skills under
  // Knowledge, Alert routes beside Alerts, AI tools under Knowledge.
  {
    id: "account",
    label: "Your account",
    items: [
      { href: "/settings/notifications", title: "Notifications", description: "Where CoderHelm tells you things: the desktop app, your phone, email and the daily digest, and quiet hours. Yours alone.", keywords: "notifications notify notification bell alerts desktop app phone push email emails digest quiet hours weekly summary run failed profile personal your account", icon: <BellIcon />, view: "own_account", edit: "own_account" },
      { href: "/settings/pull-requests", title: "Pull requests", description: "Whether CoderHelm gets every pull request you open ready to merge. Yours alone.", keywords: "pr prs my pull requests keep ready merge fix checks ci review comments conflicts personal your account", icon: <PullRequestIcon />, view: "own_account", edit: "own_account" },
      { href: "/settings/security", title: "Security", description: "Your password and your authenticator app.", keywords: "password two-factor 2fa mfa authenticator code security your account", icon: <LockIcon />, view: "own_account", edit: "own_account", status: "security" },
    ],
  },
  {
    id: "team",
    label: "Team",
    items: [
      { href: "/settings/team", title: "Members and roles", description: "Who is on the team and what each role can do.", keywords: "people invite invites custom role permissions owner admin", icon: <UsersIcon />, view: "view_team", edit: "people", status: "team" },
      { href: "/settings/billing", title: "Billing", description: "Your plan, card and invoices.", keywords: "plan upgrade price invoice card payment receipt tax vat subscription cancel", icon: <CardIcon />, view: "billing.view", edit: "billing.manage", billing: true },
      { href: "/settings/sign-in", title: "Sign-in rules", description: "Two-factor sign-in, single sign-on with Okta or Microsoft Entra, and how each member signs in.", keywords: "sso saml 2fa mfa domains", icon: <LockIcon />, view: "sign_in", edit: "sign_in", tabs: "signin" },
      { href: "/settings/api-keys", title: "API keys", description: "Keys for your own scripts and tools.", keywords: "token scopes rate limit", icon: <KeyIcon />, view: "api_keys", edit: "api_keys" },
      { href: "/settings/budget", title: "Token limits", description: "Daily and monthly limits. Work pauses when the team reaches one.", keywords: "budget usage tokens spend cost billing cache limit", icon: <TargetIcon />, view: ANY_CHANGE, edit: "budget", status: "usage" },
      { href: "/settings/support-access", title: "Support access", description: "Let CoderHelm support look, read only, for a while.", keywords: "help support look", icon: <LifeBuoyIcon />, view: "support", edit: "support" },
    ],
  },
  {
    id: "agents",
    label: "Agents",
    items: [
      { href: "/settings/repos", title: "Repositories", description: "Turn CoderHelm on or off for each repository, and give each one a type.", keywords: "repos github codegen environment", icon: <GitBranchIcon />, view: ANY_CHANGE, edit: "repos", status: "repos" },
      { href: "/settings/instructions", title: "Instructions", description: "Conventions, rules and the voice CoderHelm follows.", keywords: "conventions rules voice guardrails custom instructions", icon: <WrenchIcon />, view: "agent_settings", edit: "agent_settings", tabs: "instructions" },
      { href: "/settings/guardrails", title: "Rules", description: "Rules CoderHelm always follows, for every repository or just one.", keywords: "guardrails never always", icon: <ShieldIcon />, view: "agent_settings", edit: "agent_settings", navUnder: "/settings/instructions", tabs: "instructions" },
      { href: "/settings/voice", title: "Voice", description: "How CoderHelm writes commits, pull requests and comments.", keywords: "tone style writing", icon: <PenIcon />, view: "agent_settings", edit: "agent_settings", navUnder: "/settings/instructions", tabs: "instructions" },
      { href: "/settings/workflow", title: "Pull requests and plans", description: "Branch and commit names, what goes in a pull request, and where plan tasks go.", keywords: "workflow plans pull requests branch commit git conventions", icon: <PlanIcon />, view: "agent_settings", edit: "agent_settings" },
      { href: "/settings/agents", title: "Agent approvals", description: "What agents may do alone, and what waits for a person to approve.", keywords: "approval approve autonomy agent permissions", icon: <ShieldCheckIcon />, view: "view", edit: "agents.permissions", tabs: "agents" },
      { href: "/settings/local-runs", title: "Local runs", description: "Whether people may run tickets with their own Claude Code on their own machines, and every machine on the team.", keywords: "runner laptop machine local claude code pause devices remove", icon: <LaptopIcon />, view: "view", edit: "agent_settings", navUnder: "/settings/agents", tabs: "agents" },
      { href: "/settings/models", title: "AI models", description: "Which AI does the work, and whose account pays.", keywords: "claude anthropic bedrock api key model", icon: <CpuIcon />, view: "model_provider", edit: "model_provider", status: "models" },
    ],
  },
  {
    id: "connections",
    label: "Connections",
    items: [
      { href: "/settings/integrations", title: "Integrations", description: "GitHub, Jira, AWS, chat and MCP servers, and whether each works.", keywords: "github jira aws slack teams websites domains mcp servers connected accounts sentry linear notion", icon: <PluginIcon />, view: "view_integrations", edit: "integrations", status: "integrations" },
      { href: "/settings/chat", title: "Slack and Teams", description: "Let people give CoderHelm work from a channel, and link your own account.", keywords: "slack microsoft teams chat channel mention bot thread link account", icon: <ChatIcon />, view: "view_integrations", edit: "integrations" },
      { href: "/data-sources", title: "Data sources", description: "Live systems CoderHelm may read while it works. Read only.", keywords: "database read only reviewer team tools", icon: <DatabaseIcon />, view: "data_sources", edit: "data_sources", status: "dataSources" },
      { href: "/settings/webhooks", title: "Webhooks", description: "Send CoderHelm's events to your own systems, and see every delivery.", keywords: "outgoing endpoint events signing secret", icon: <RepeatIcon />, view: "webhooks", edit: "webhooks", tabs: "webhooks" },
      { href: "/settings/deliveries", title: "Deliveries", description: "Every event in and message out, and the ones that failed.", keywords: "failed webhook email messages log", icon: <RepeatIcon />, view: "integrations", edit: "integrations", status: "deliveries", navUnder: "/settings/webhooks", tabs: "webhooks" },
    ],
  },
  {
    id: "install",
    label: "This install",
    items: [
      { href: "/settings/system", title: "This install", description: "The running version and updates, setup checks, sign-in apps and email.", keywords: "upgrade release maintenance window channel version self-hosted", icon: <CpuIcon />, view: "system", edit: "system", selfHostOnly: true, status: "system", tabs: "install" },
      { href: "/settings/setup", title: "Install checks", description: "What is left to set up, checked live.", keywords: "doctor checklist setup", icon: <WrenchIcon />, view: "system", edit: "system", selfHostOnly: true, status: "setup", navUnder: "/settings/system", tabs: "install" },
      { href: "/settings/sign-in-apps", title: "Sign-in apps", description: "The apps people sign in to connectors with.", keywords: "notion google drive oauth", icon: <KeyIcon />, view: "system", edit: "system", selfHostOnly: true, navUnder: "/settings/system", tabs: "install" },
      { href: "/settings/emails", title: "Email", description: "Which emails this install sends, and how.", keywords: "smtp ses sender", icon: <BellIcon />, view: "emails", edit: "emails", selfHostOnly: true, navUnder: "/settings/system", tabs: "install" },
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
  { label: "Notification settings", href: "/settings/notifications", keywords: "notifications notify bell desktop app phone push quiet hours digest" },
  { label: "Which emails you get", href: "/settings/notifications", keywords: "weekly summary run failed token warning" },
  { label: "Invoices", href: "/settings/billing", keywords: "receipt pdf download" },
  { label: "Cancel the plan", href: "/settings/billing", keywords: "downgrade free" },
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
  { label: "Pause all local runs", href: "/settings/local-runs", keywords: "kill switch machines laptops runner stop" },
  { label: "Remove a machine", href: "/settings/local-runs", keywords: "runner laptop revoke device" },
  { label: "Where plan tasks go", href: "/settings/workflow", keywords: "jira github destination" },
  { label: "Add the plan to the pull request", href: "/settings/workflow", keywords: "openspec" },
  { label: "Let plans read your AWS logs", href: "/settings/workflow", keywords: "logs plans" },
  { label: "Branch, commit and pull request names", href: "/settings/workflow", keywords: "git conventions" },
  { label: "Conventions", href: "/settings/instructions", keywords: "custom instructions" },
  { label: "Anthropic API key", href: "/settings/models", keywords: "claude key bedrock" },
  { label: "GitHub", href: "/settings/integrations/github", keywords: "app repositories" },
  { label: "Jira", href: "/settings/integrations/jira", keywords: "webhook secret default project" },
  { label: "AWS", href: "/settings/integrations/aws", keywords: "role arn log groups region metrics" },
  { label: "AWS access", href: "/settings/integrations/aws", keywords: "aws access read scopes api gateway security hub iam policy permissions grant" },
  { label: "Signing secret", href: "/settings/webhooks", keywords: "replay events endpoint" },
  { label: "MCP servers", href: "/settings/integrations", keywords: "remote server connected accounts add server" },
  { label: "Your websites", href: "/settings/integrations", keywords: "domains links redirects" },
  { label: "Team tools", href: "/data-sources/tools", keywords: "tools call" },
  { label: "Automatic updates", href: "/settings/system", keywords: "maintenance window update channel time zone" },
  { label: "Doctor command", href: "/settings/setup", keywords: "checklist" },
];

/** Pages shown as tabs of one settings entry (Your account, Sign-in rules, Instructions, Webhooks, This install). */
export const SETTINGS_TABS: Record<string, { href: string; label: string }[]> = {
  account: [
    { href: "/settings/notifications", label: "Notifications" },
    { href: "/settings/pull-requests", label: "Pull requests" },
    { href: "/settings/security", label: "Security" },
  ],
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
  agents: [
    { href: "/settings/agents", label: "Approvals" },
    { href: "/settings/local-runs", label: "Local runs" },
  ],
  webhooks: [
    { href: "/settings/webhooks", label: "Endpoints" },
    { href: "/settings/deliveries", label: "Deliveries" },
  ],
  install: [
    { href: "/settings/system", label: "Version and updates" },
    { href: "/settings/setup", label: "Install checks" },
    { href: "/settings/sign-in-apps", label: "Sign-in apps" },
    { href: "/settings/emails", label: "Email" },
  ],
};

export const SETTINGS_ITEMS: SettingsItem[] = SETTINGS_GROUPS.flatMap((g) => g.items);

/**
 * Whether this install offers the item at all (before any capability check).
 * `billingOn`: billing exists for this person and the team is billed
 * (components/billing/billing-shell.tsx); the Billing page is listed only then.
 */
export function offered(item: SettingsItem, selfHosted: boolean, platformAdmin: boolean, billingOn = false): boolean {
  if (item.billing) return !selfHosted && billingOn;
  if (item.selfHostOnly) return selfHosted && platformAdmin;
  if (item.selfHosted) return selfHosted;
  return true;
}

/** The spoken name of a tab row. */
export const SETTINGS_TABS_LABEL: Record<string, string> = {
  account: "Your account pages",
  signin: "Sign-in rules pages",
  instructions: "Instructions pages",
  webhooks: "Webhooks pages",
  install: "This install pages",
};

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
      if (!visible(item)) continue;
      // A tab is found by its own name, and says which entry it is a tab of.
      const parent = item.navUnder ? g.items.find((i) => i.href === item.navUnder) : undefined;
      const where = parent && parent.title !== g.label ? `${g.label}, ${parent.title}` : g.label;
      if (matches(`${item.title} ${item.description} ${item.keywords ?? ""} ${g.label}`)) out.push({ href: item.href, label: item.title, where: where === item.title ? "Settings" : where, item, kind: "page" });
    }
  }
  for (const f of SETTINGS_FINDS) {
    const item = settingsItemFor(f.href);
    const group = item && SETTINGS_GROUPS.find((g) => g.items.includes(item));
    if (!item || !group || !visible(item)) continue;
    if (!matches(`${f.label} ${f.keywords ?? ""}`)) continue;
    // A setting named like its own page adds nothing.
    if (out.some((r) => r.href === f.href && r.label === f.label)) continue;
    const where = group.label === item.title ? item.title : `${group.label}, ${item.title}`;
    out.push({ href: f.href, label: f.label, where, item, kind: "setting" });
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
