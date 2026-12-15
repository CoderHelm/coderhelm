import { apiBase } from "@/lib/runtime-config";
// The team page: who is on the team, what each role can do, and the people
// actions (invite, role change, remove, link a GitHub sign-in to a member).


async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const text = await res.text().catch(() => "");
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {}
  if (!res.ok) {
    const msg = typeof body.error === "string" && body.error ? body.error : `The request failed (${res.status}).`;
    throw new Error(msg);
  }
  return body as T;
}

export type SignIn = "email" | "github" | "email_and_github";

export interface Member {
  user_id: string;
  email: string | null;
  name: string | null;
  github_login: string | null;
  github_id: string | null;
  avatar_url: string | null;
  role: string;
  status: "active" | "invited";
  sign_in: SignIn;
  invited_by: string | null;
  last_active_at: string | null;
  updated_at: string | null;
  /** Pending invites only: when it was last sent, when it stops working. */
  invited_at?: string | null;
  invite_expires_at?: string | null;
  invite_expired?: boolean;
  /** Self-hosted: on the team (copied from another CoderHelm) but never signed in here. */
  needs_setup?: boolean;
  /** When the last set-up email went to them. */
  setup_email_sent_at?: string | null;
  is_self: boolean;
}

export interface RoleInfo {
  key: string;
  label: string;
  level: number;
  summary: string;
  assignable: boolean;
}

export interface Capability {
  key: string;
  /** The full sentence: everything it lets someone do. */
  label: string;
  /** Two to five words for a checkbox or a list. Missing from a gateway older than it. */
  short_label?: string;
  min_role: string;
}

/** A capability's name in a list: its short label, else the full one. */
export function shortLabel(c: Capability): string {
  return c.short_label || c.label;
}

/**
 * One entry per key, in the table's order. The gateway may describe one key
 * in more than one row (the routes it covers differ by install); a role
 * holds the key, so the editor shows it once with the rows' sentences joined.
 */
export function uniqueCapabilities(caps: Capability[]): Capability[] {
  const byKey = new Map<string, Capability>();
  for (const c of caps) {
    const seen = byKey.get(c.key);
    byKey.set(c.key, seen ? { ...seen, label: `${seen.label}. ${c.label}` } : c);
  }
  return [...byKey.values()];
}

/** Served by the gateway from the same table it enforces (permissions.rs). */
export interface Permissions {
  roles: RoleInfo[];
  capabilities: Capability[];
  your_role: string;
  grantable_roles: string[];
  manageable_roles: string[];
  /** Resend or revoke any pending invite, whatever role it offers. */
  can_manage_invites?: boolean;
  /** Built-in admins and owners only: create, change, delete and give out custom roles. */
  can_manage_roles?: boolean;
  /** For a custom role: the built-in role your requests run as outside its capabilities. */
  acts_as?: string;
  your_custom_role?: { id: string; name: string } | null;
  /** The capability keys you hold. */
  your_capabilities?: string[];
  /** Each built-in role you can't give, and why. Missing from a gateway older than it. */
  role_reasons?: Record<string, string>;
  /** The team's active owners, by name: who to ask for what only an owner does. */
  owners?: string[];
}

/** A team's own role, made by its admins from the capabilities above. */
export interface CustomRole {
  id: string;
  /** What a member record holds: `custom:<id>`. */
  key: string;
  name: string;
  description: string;
  /** Capability keys it holds now, the baseline included. */
  capabilities: string[];
  acts_as: string;
  template: string | null;
  member_count: number;
  created_at: string;
  updated_at: string;
}

/** GET /api/roles: the team's custom roles and what the editor may offer. */
export interface RolesInfo {
  roles: CustomRole[];
  can_manage: boolean;
  max_roles: number;
  /** Capabilities a custom role may hold (owner-only ones and role management are left out). */
  customizable: string[];
  /** Everyone has these; every role includes them. */
  baseline: string[];
  /** What you hold: you can't put more into a role. */
  yours: string[];
  /** A built-in role's capabilities, to start a role from. */
  templates: Record<string, string[]>;
}

export interface RoleChange {
  at: string;
  actor: string;
  action: "created" | "updated" | "deleted" | "assigned" | string;
  role_id: string;
  role_name: string;
  detail: string;
}

export interface RoleInput {
  name: string;
  description: string;
  capabilities: string[];
  template?: string | null;
}

export const CUSTOM_PREFIX = "custom:";

export function isCustomRole(key: string | null | undefined): boolean {
  return !!key && key.startsWith(CUSTOM_PREFIX);
}

export const teamApi = {
  members: () => request<{ users: Member[] }>("/api/users"),
  permissions: () => request<Permissions>("/api/users/permissions"),
  invite: (email: string, role: string) =>
    request<{ status: "invited" | "active"; user_id: string }>("/api/users/invite", {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),
  setRole: (userId: string, role: string) =>
    request<{ status: string; role: string }>(`/api/users/${encodeURIComponent(userId)}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    }),
  remove: (userId: string) => request<{ status: string }>(`/api/users/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  resend: (userId: string) =>
    request<{ status: string; invited_at?: string; invite_expires_at?: string }>(`/api/users/${encodeURIComponent(userId)}/resend`, {
      method: "POST",
    }),
  setupEmail: (userId: string) =>
    request<{ status: string; setup_email_sent_at?: string }>(`/api/users/${encodeURIComponent(userId)}/setup-email`, {
      method: "POST",
    }),
  /** Self-hosted, admins: the set-up email to everyone who hasn't set up an account here (skips anyone sent one in the last hour). */
  setupEmailsAll: () =>
    request<{ sent: number; skipped_recent: number; failed: number; sent_at: Record<string, string> }>("/api/users/setup-emails", {
      method: "POST",
    }),
  roles: () => request<RolesInfo>("/api/roles"),
  roleChanges: () => request<{ entries: RoleChange[] }>("/api/roles/audit"),
  createRole: (input: RoleInput) => request<{ role: CustomRole }>("/api/roles", { method: "POST", body: JSON.stringify(input) }),
  updateRole: (id: string, input: Partial<RoleInput>) =>
    request<{ role: CustomRole; changed: boolean }>(`/api/roles/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }),
  deleteRole: (id: string, replacement?: string) =>
    request<{ status: string; moved: number; replacement: string | null }>(
      `/api/roles/${encodeURIComponent(id)}${replacement ? `?replacement=${encodeURIComponent(replacement)}` : ""}`,
      { method: "DELETE" },
    ),
  linkGithub: (userId: string, githubUserId: string) =>
    request<{ status: string; user_id: string; github_login: string; role: string }>(
      `/api/users/${encodeURIComponent(userId)}/link-github`,
      { method: "POST", body: JSON.stringify({ github_user_id: githubUserId }) },
    ),
};

/**
 * May you resend and revoke pending invites? Admins and owners may, for every
 * invite: an invite is not a seat, so the role it offers doesn't limit who can
 * withdraw it. Falls back to your role when the server doesn't say.
 */
export function canManageInvites(p: Permissions | null): boolean {
  if (!p) return false;
  if (typeof p.can_manage_invites === "boolean") return p.can_manage_invites;
  return (p.roles.find((r) => r.key === p.your_role)?.level ?? 0) >= 3;
}

/** Whether a pending invite has run out, from the server's flag or its expiry date. */
export function isInviteExpired(m: Pick<Member, "status" | "invite_expired" | "invite_expires_at">, now: Date = new Date()): boolean {
  if (m.status !== "invited") return false;
  if (typeof m.invite_expired === "boolean") return m.invite_expired;
  if (!m.invite_expires_at) return false;
  const t = new Date(m.invite_expires_at).getTime();
  return !Number.isNaN(t) && t <= now.getTime();
}

/** A calendar date, like "Jan 31, 2026". */
export function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  return t.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** The best single label for a person. */
export function displayName(m: Pick<Member, "name" | "email" | "github_login" | "user_id">): string {
  return m.name || m.email || (m.github_login ? `@${m.github_login}` : m.user_id);
}

export function isGithubOnly(m: Member): boolean {
  return m.status === "active" && m.sign_in === "github";
}

/** Email members a GitHub sign-in could be linked into. */
export function isLinkTarget(m: Member): boolean {
  return m.status === "active" && !!m.email && !m.github_id && !m.github_login;
}

/** A custom role as a role option: in selectors, chips and the invite form. */
export function customRoleInfo(r: CustomRole): RoleInfo {
  return { key: r.key, label: r.name, level: 0, summary: r.description || "A custom role for this team.", assignable: true };
}

/** One choice in a member's role menu. */
export interface RoleChoice {
  value: string;
  label: string;
  disabled?: boolean;
  /** Under the label: why it can't be picked, or what picking it means. */
  description?: string;
}

/** "Ana", "Ana or Ben", "Ana, Ben or Cy". */
function either(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

const HAND_OVER = "Can manage admins too. To hand the team over, make them an owner; they can then change your role.";

/**
 * The role menu for one member. Every built-in role is listed: the ones you
 * can't give are there but can't be picked, each with the gateway's reason
 * and, for what only an owner does, who to ask. Custom roles you can give,
 * and their current role, whatever it is. A gateway older than `role_reasons`
 * gets the old menu: only what you can give.
 */
export function roleChoices(roles: RoleInfo[], perms: Permissions | null, current: string): RoleChoice[] {
  const grantable = perms?.grantable_roles ?? [];
  const reasons = perms?.role_reasons;
  const owners = perms?.owners ?? [];
  const out: RoleChoice[] = [];
  for (const r of roles) {
    const mine = r.key === current;
    const gives = r.assignable && grantable.includes(r.key);
    const why = r.assignable && !gives ? reasons?.[r.key] : undefined;
    if (!mine && !gives && !why) continue;
    if (why && !mine) {
      const ask = /^Only an owner/.test(why) && owners.length > 0 ? ` Ask ${either(owners)}.` : "";
      out.push({ value: r.key, label: r.label, disabled: true, description: `${why}${ask}` });
      continue;
    }
    out.push({ value: r.key, label: r.label, description: r.key === "owner" && gives && !mine ? HAND_OVER : undefined });
  }
  return out;
}

/** Why a member's role shows without a menu. */
export function lockedRoleReason(m: Pick<Member, "is_self" | "role">, perms: Permissions | null, lastOwner: boolean): string {
  if (m.is_self) return "You can't change your own role. Another owner or admin can.";
  if (lastOwner) return "Make someone else an owner before changing this role.";
  const manages = (perms?.manageable_roles.length ?? 0) > 0;
  if (!manages) return "Only admins and owners change roles.";
  if (m.role === "admin" || m.role === "owner") {
    const owners = perms?.owners ?? [];
    return `Only an owner can change an admin's or owner's role.${owners.length ? ` Ask ${either(owners)}.` : ""}`;
  }
  return "Your role can't change this one.";
}

/** Roles a capability list is cumulative over, lowest first (assignable ones). */
export function roleLadder(p: Permissions): RoleInfo[] {
  return p.roles.filter((r) => r.assignable).sort((a, b) => a.level - b.level);
}

// ── Duplicate suggestions ──────────────────────────────────────────

export interface LinkSuggestion {
  github: Member;
  person: Member;
  reason: string;
  score: number;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);

/** How alike a GitHub-only record and an email member look, 0..1, with why. */
export function matchScore(github: Member, person: Member): { score: number; reason: string } {
  const login = squash(github.github_login ?? "");
  if (!login || !person.email) return { score: 0, reason: "" };
  const localRaw = person.email.split("@")[0].split("+")[0];
  const local = squash(localRaw);
  if (local && login === local) return { score: 1, reason: "GitHub username matches their email name" };
  if (github.name && person.name && squash(github.name) === squash(person.name)) {
    return { score: 0.95, reason: "Same name on both" };
  }
  const nameWords = words(person.name || localRaw);
  if (nameWords.length >= 2 && nameWords.every((w) => login.includes(w))) {
    return { score: 0.85, reason: "GitHub username contains their name" };
  }
  if (local.length >= 4 && login.length >= 4 && (login.includes(local) || local.includes(login))) {
    return { score: 0.75, reason: "GitHub username is close to their email name" };
  }
  const long = nameWords.filter((w) => w.length >= 4);
  if (long.some((w) => login.includes(w))) return { score: 0.5, reason: "GitHub username shares part of their name" };
  return { score: 0, reason: "" };
}

/**
 * For each GitHub-sign-in-only record, the email member it most likely is.
 * Suggestions only: an admin confirms every link.
 */
export function linkSuggestions(members: Member[]): LinkSuggestion[] {
  const targets = members.filter(isLinkTarget);
  const out: LinkSuggestion[] = [];
  for (const github of members.filter(isGithubOnly)) {
    let best: LinkSuggestion | null = null;
    for (const person of targets) {
      const { score, reason } = matchScore(github, person);
      if (score >= 0.5 && (!best || score > best.score)) best = { github, person, reason, score };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.score - a.score);
}

/** "3 days ago" style, or a date for anything older than a month. */
export function relativeTime(iso: string | null, now: Date = new Date()): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const secs = Math.max(0, (now.getTime() - t.getTime()) / 1000);
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return days === 1 ? "yesterday" : `${days} days ago`;
  return t.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email.trim()) && email.trim().length <= 254;
}

/** "1 person" / "3 people". */
export function people(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** What the bulk set-up email did, in one sentence. */
export function bulkSetupSummary(r: { sent: number; skipped_recent: number; failed: number }): string {
  const parts: string[] = [];
  parts.push(r.sent === 0 ? "No set-up emails sent." : `Set-up email sent to ${people(r.sent)}.`);
  if (r.skipped_recent > 0) parts.push(`${people(r.skipped_recent)} got one in the last hour and ${r.skipped_recent === 1 ? "was" : "were"} skipped.`);
  if (r.failed > 0) parts.push(`${r.failed} couldn't be sent: see Deliveries.`);
  return parts.join(" ");
}
