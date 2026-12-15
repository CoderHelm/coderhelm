import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { pickOption, expectSelectValue, selectLabels } from "./select";

// Every API call is answered here. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

interface Member {
  user_id: string;
  email: string | null;
  name: string | null;
  github_login: string | null;
  github_id: string | null;
  avatar_url: string | null;
  role: string;
  status: "active" | "invited";
  sign_in: "email" | "github" | "email_and_github";
  invited_by: string | null;
  last_active_at: string | null;
  updated_at: string | null;
  invited_at?: string | null;
  invite_expires_at?: string | null;
  invite_expired?: boolean;
  needs_setup?: boolean;
  setup_email_sent_at?: string | null;
  is_self: boolean;
}

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function member(p: Partial<Member> & { user_id: string }): Member {
  return {
    email: null, name: null, github_login: null, github_id: null, avatar_url: null, role: "member", status: "active",
    sign_in: "email", invited_by: null, last_active_at: null, updated_at: ago(3 * DAY), is_self: false, ...p,
  };
}

// One team: an owner (you, by default an admin here), email members, their
// GitHub-only duplicates, and pending invites.
function team(selfRole: string): Member[] {
  return [
    member({ user_id: "u-owner", email: "olivia@example.com", name: "Olivia Owner", github_login: "olivia-o", github_id: "100", role: "owner", sign_in: "email_and_github", last_active_at: ago(2 * 3600_000), is_self: selfRole === "owner" }),
    member({ user_id: "u-admin", email: "alex@example.com", name: "Alex Admin", role: "admin", last_active_at: ago(DAY), is_self: selfRole === "admin" }),
    member({ user_id: "u-sam", email: "sam.rivera@example.com", name: "Sam Rivera", role: "member", last_active_at: ago(5 * DAY) }),
    member({ user_id: "u-jo", email: "jo@example.com", name: null, role: "viewer", is_self: selfRole === "viewer" }),
    member({ user_id: "u-mem", email: "mia@example.com", name: "Mia Member", role: "member", is_self: selfRole === "member" }),
    member({ user_id: "4242", email: null, github_login: "samrivera", github_id: "4242", role: "member", sign_in: "github", last_active_at: ago(3600_000) }),
    member({ user_id: "5151", email: null, github_login: "octo-builder", github_id: "5151", role: "viewer", sign_in: "github" }),
    member({ user_id: "invite_01", email: "new.hire@example.com", role: "member", status: "invited", invited_by: "u-admin" }),
    // An owner invited this person as an admin, long enough ago that it expired.
    invite({ user_id: "invite_02", email: "person@example.com", role: "admin", invited_by: "u-owner" }, 62 * DAY),
  ];
}

const INVITE_DAYS = 30;
function invite(p: Partial<Member> & { user_id: string }, sentAgo: number): Member {
  const sent = Date.now() - sentAgo;
  const expires = sent + INVITE_DAYS * DAY;
  return member({
    status: "invited",
    updated_at: new Date(sent).toISOString(),
    invited_at: new Date(sent).toISOString(),
    invite_expires_at: new Date(expires).toISOString(),
    invite_expired: expires <= Date.now(),
    ...p,
  });
}

const ROLES = [
  { key: "viewer", label: "Viewer", level: 0, summary: "Read-only: sees runs, plans, reviews and settings, changes nothing.", assignable: true },
  { key: "member", label: "Member", level: 1, summary: "Works with CoderHelm: plans, runs, reviews and recommendations.", assignable: true },
  { key: "billing", label: "Billing", level: 2, summary: "Older role with the same access as Member.", assignable: false },
  { key: "admin", label: "Admin", level: 3, summary: "Runs the workspace: repos, integrations, agent settings and people.", assignable: true },
  { key: "owner", label: "Owner", level: 4, summary: "Everything, plus budget, account-level changes and managing admins.", assignable: true },
];
const CAPABILITIES = [
  { key: "view", label: "See runs, plans, reviews, analytics, repos, tests and settings", min_role: "viewer" },
  { key: "view_team", label: "See who is on the team", min_role: "viewer" },
  { key: "plans", label: "Create, edit, approve and run plans and templates", min_role: "member" },
  { key: "runs", label: "Retry, re-run, re-review or cancel runs", min_role: "member" },
  { key: "people", label: "Invite people, resend or revoke any pending invite, link GitHub accounts, and change or remove members and viewers", min_role: "admin" },
  { key: "roles", label: "Create, edit and delete custom roles, give people a custom role, and see the log of role changes", min_role: "admin" },
  { key: "repos", label: "Manage repositories: sync, turn on, roles, code graph and infrastructure scans", min_role: "admin" },
  { key: "manage_admins", label: "Make someone an admin, and change or remove other admins", min_role: "admin" },
  { key: "manage_owners", label: "Make someone an owner, and change or remove owners", min_role: "owner" },
  { key: "budget", label: "Set the monthly budget", min_role: "owner" },
];
const LEVEL: Record<string, number> = { viewer: 0, member: 1, billing: 2, admin: 3, owner: 4 };
// Like the gateway: admins manage everyone but owners, other admins included.
const canManage = (actor: string, target: string) => LEVEL[actor] >= 4 || (LEVEL[actor] >= 3 && LEVEL[target] <= 3);
const refusal = (actor: string, role: string) =>
  LEVEL[actor] < 3 ? "Only admins and owners change roles." : role === "owner" ? "Only an owner can make someone an owner." : "Your role can't give this one.";

interface CustomRole {
  id: string;
  key: string;
  name: string;
  description: string;
  capabilities: string[];
  acts_as: string;
  template: string | null;
  member_count: number;
  created_at: string;
  updated_at: string;
}

interface Backend {
  members: Member[];
  calls: { method: string; path: string; body: Record<string, unknown> | null; search: string }[];
  failUsers: boolean;
  roles: CustomRole[];
  changes: { at: string; actor: string; action: string; role_id: string; role_name: string; detail: string }[];
  /** You hold this custom role (your record's role); requests run as `selfRole`. */
  selfCustom?: string;
  /** GitHub sign-in works here (`GET /auth/methods`). */
  githubSignIn?: boolean;
}

// The gateway's rules for custom roles, as the mock answers them.
const BASELINE = ["view", "view_team"];
const NEVER_CUSTOM = (key: string) => CAPABILITIES.find((c) => c.key === key)?.min_role === "owner" || key === "roles" || key === "manage_admins";
const holds = (role: string) => CAPABILITIES.filter((c) => LEVEL[c.min_role] <= (LEVEL[role] ?? 0)).map((c) => c.key);
const template = (role: string) => holds(role).filter((k) => !NEVER_CUSTOM(k));

function customRole(p: Partial<CustomRole> & { id: string; name: string }): CustomRole {
  return {
    key: `custom:${p.id}`, description: "", capabilities: [...BASELINE, "plans"], acts_as: "viewer", template: null, member_count: 0,
    created_at: ago(DAY), updated_at: ago(DAY), ...p,
  };
}

async function mockApi(page: Page, selfRole = "admin", init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { members: team(selfRole), calls: [], failUsers: false, roles: [], changes: [], ...init };
  const manages = () => LEVEL[selfRole] >= 3 && !db.selfCustom;
  const counted = () => db.roles.map((r) => ({ ...r, member_count: db.members.filter((m) => m.role === r.key).length }));
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : null;
    db.calls.push({ method, path: p, body, search: url.search });
    const self = db.members.find((m) => m.is_self);
    if (p === "/auth/methods") return json(route, { password: true, google: false, github: db.githubSignIn ?? false });
    if (p === "/api/users/setup-emails" && method === "POST") {
      if (LEVEL[selfRole] < 3) return json(route, { error: "Only admins and owners can do that." }, 403);
      const hour = Date.now() - 3600_000;
      const sent_at: Record<string, string> = {};
      let skipped = 0;
      for (const m of db.members.filter((x) => x.needs_setup)) {
        if (m.setup_email_sent_at && new Date(m.setup_email_sent_at).getTime() > hour) {
          skipped += 1;
          continue;
        }
        m.setup_email_sent_at = new Date().toISOString();
        sent_at[m.user_id] = m.setup_email_sent_at;
      }
      return json(route, { sent: Object.keys(sent_at).length, skipped_recent: skipped, failed: 0, sent_at });
    }
    if (p === "/api/me") return json(route, { user_id: self?.user_id ?? "u-admin", team_id: "t_1", github_login: null, email: self?.email ?? "", avatar_url: "", role: selfRole });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme-labs", status: "active", current: true }] });
    if (p === "/api/users/permissions") {
      return json(route, {
        roles: ROLES,
        capabilities: CAPABILITIES,
        your_role: db.selfCustom ?? selfRole,
        grantable_roles: [
          ...ROLES.filter((r) => r.assignable && canManage(selfRole, r.key)).map((r) => r.key),
          ...(manages() ? db.roles.map((r) => r.key) : []),
        ],
        manageable_roles: [
          ...ROLES.filter((r) => canManage(selfRole, r.key)).map((r) => r.key),
          ...(LEVEL[selfRole] >= 3 ? db.roles.map((r) => r.key) : []),
        ],
        can_manage_invites: LEVEL[selfRole] >= 3,
        can_manage_roles: manages(),
        // Like the gateway (permissions::grant_refusal): every role you can't give, and why.
        role_reasons: Object.fromEntries(
          ROLES.filter((r) => r.assignable && !canManage(selfRole, r.key)).map((r) => [r.key, refusal(selfRole, r.key)]),
        ),
        owners: db.members.filter((x) => x.role === "owner" && x.status === "active").map((x) => x.name ?? x.email ?? x.user_id),
      });
    }
    if (p === "/api/roles" && method === "GET") {
      return json(route, {
        roles: counted(),
        can_manage: manages(),
        max_roles: 30,
        customizable: CAPABILITIES.filter((c) => !NEVER_CUSTOM(c.key)).map((c) => c.key),
        baseline: BASELINE,
        yours: holds(selfRole),
        templates: { viewer: template("viewer"), member: template("member"), admin: template("admin") },
      });
    }
    if (p === "/api/roles/audit") {
      if (!manages()) return json(route, { error: "Only admins and owners can create, change, delete or give out custom roles." }, 403);
      return json(route, { entries: db.changes });
    }
    const rm = p.match(/^\/api\/roles(?:\/([^/]+))?$/);
    if (rm && method !== "GET") {
      if (!manages()) return json(route, { error: "Only admins and owners can create, change, delete or give out custom roles." }, 403);
      const log = (action: string, r: CustomRole, detail: string) => db.changes.unshift({ at: new Date().toISOString(), actor: "alex@example.com", action, role_id: r.id, role_name: r.name, detail });
      const checkCaps = (caps: string[]) => {
        const bad = caps.find((k) => NEVER_CUSTOM(k));
        if (bad) return `"${CAPABILITIES.find((c) => c.key === bad)?.label}" stays with owners and can't go into a custom role.`;
        const more = caps.find((k) => !holds(selfRole).includes(k));
        if (more) return `You can't give a role "${CAPABILITIES.find((c) => c.key === more)?.label}", because your own role doesn't include it.`;
        return "";
      };
      if (method === "POST") {
        const name = String(body?.name ?? "").trim();
        if (!name) return json(route, { error: "Give the role a name." }, 400);
        if (db.roles.some((r) => r.name.toLowerCase() === name.toLowerCase())) return json(route, { error: "Another role already has that name." }, 400);
        const caps = (body?.capabilities as string[]) ?? [];
        const why = checkCaps(caps);
        if (why) return json(route, { error: why }, 403);
        const r = customRole({ id: `r${db.roles.length + 1}`, name, description: String(body?.description ?? ""), capabilities: [...new Set([...BASELINE, ...caps])], template: (body?.template as string) ?? null, updated_at: new Date().toISOString() });
        db.roles.push(r);
        log("created", r, `Can: ${caps.join(", ")}`);
        return json(route, { role: r });
      }
      const r = db.roles.find((x) => x.id === rm[1]);
      if (!r) return json(route, { error: "That role doesn't exist." }, 404);
      if (method === "PUT") {
        const caps = (body?.capabilities as string[]) ?? r.capabilities;
        const why = checkCaps(caps.filter((k) => !BASELINE.includes(k)));
        if (why) return json(route, { error: why }, 403);
        Object.assign(r, { name: String(body?.name ?? r.name), description: String(body?.description ?? r.description), capabilities: [...new Set([...BASELINE, ...caps])], updated_at: new Date().toISOString() });
        log("updated", r, "Changed");
        return json(route, { role: r, changed: true });
      }
      if (method === "DELETE") {
        const held = db.members.filter((m) => m.role === r.key);
        const replacement = url.searchParams.get("replacement");
        if (held.length > 0 && !replacement) {
          return json(route, { error: `${held.length} ${held.length === 1 ? "person has" : "people have"} this role. Pick the role they get instead, then delete it.`, needs_replacement: true, member_count: held.length }, 409);
        }
        held.forEach((m) => (m.role = String(replacement)));
        db.roles = db.roles.filter((x) => x !== r);
        log("deleted", r, held.length ? `${held.length} moved to ${replacement}` : "No one held it");
        return json(route, { status: "deleted", moved: held.length, replacement });
      }
    }
    if (p === "/api/users" && method === "GET") {
      if (db.failUsers) return json(route, { error: "The team service is down." }, 500);
      const visible = LEVEL[selfRole] >= 3 ? db.members : db.members.filter((m) => m.status !== "invited");
      return json(route, { users: visible });
    }
    if (p === "/api/users/invite") {
      const email = String(body?.email);
      if (db.members.some((m) => m.email === email)) return json(route, { error: "They're already on the team." }, 409);
      db.members.push(member({ user_id: `invite_${db.members.length}`, email, role: String(body?.role), status: "invited" }));
      return json(route, { status: "invited", user_id: "invite_x" });
    }
    const m = p.match(/^\/api\/users\/([^/]+)(?:\/(role|resend|link-github|setup-email))?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const target = db.members.find((x) => x.user_id === id);
      if (!target) return json(route, { error: "That person isn't on this team." }, 404);
      if (m[2] === "role") {
        const next = String(body?.role);
        if (next.startsWith("custom:") && !manages()) return json(route, { error: "Only admins and owners can give someone a custom role." }, 403);
        if (target.is_self) return json(route, { error: "You can't change your own role. Ask another owner." }, 400);
        if (!next.startsWith("custom:") && (!canManage(selfRole, target.role) || !canManage(selfRole, next))) {
          return json(route, { error: "Only an owner can make someone an owner." }, 403);
        }
        // Built-in roles given are logged here; the custom-role tests keep their own log.
        if (!next.startsWith("custom:")) db.changes.unshift({ at: new Date().toISOString(), actor: self?.email ?? "", action: "assigned", role_id: next, role_name: next, detail: `${target.email}: ${target.role} to ${next}` });
        target.role = next;
        return json(route, { status: "updated", role: target.role });
      }
      // Same rules as the gateway: admins and owners handle every pending
      // invite whatever its role; seated admins and owners are an owner's call.
      if ((m[2] === "resend" || method === "DELETE") && LEVEL[selfRole] < 3) {
        return json(route, { error: "Only admins and owners can do that." }, 403);
      }
      if (method === "DELETE" && target.status !== "invited" && !canManage(selfRole, target.role)) {
        return json(route, { error: "Only an owner can remove an owner." }, 403);
      }
      if (m[2] === "resend") {
        if (target.status !== "invited") return json(route, { error: "They've already joined; there's no invite to resend." }, 400);
        const renewed = invite({ user_id: target.user_id }, 0);
        Object.assign(target, {
          invited_at: renewed.invited_at,
          invite_expires_at: renewed.invite_expires_at,
          invite_expired: false,
          updated_at: renewed.updated_at,
        });
        return json(route, { status: "sent", invited_at: renewed.invited_at, invite_expires_at: renewed.invite_expires_at });
      }
      if (m[2] === "setup-email") {
        if (LEVEL[selfRole] < 3) return json(route, { error: "Only admins and owners can do that." }, 403);
        if (!target.needs_setup) return json(route, { error: "They've already signed in on this install." }, 409);
        target.setup_email_sent_at = new Date().toISOString();
        return json(route, { status: "sent", setup_email_sent_at: target.setup_email_sent_at });
      }
      if (m[2] === "link-github") {
        const gh = db.members.find((x) => x.user_id === body?.github_user_id);
        if (!gh) return json(route, { error: "not found" }, 404);
        Object.assign(target, { github_login: gh.github_login, github_id: gh.github_id, sign_in: "email_and_github" });
        db.members = db.members.filter((x) => x !== gh);
        return json(route, { status: "linked", user_id: target.user_id, github_login: gh.github_login, role: target.role });
      }
      if (method === "DELETE") {
        db.members = db.members.filter((x) => x !== target);
        return json(route, { status: "removed" });
      }
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

const members = (page: Page) => page.getByRole("list", { name: /Members/ });
const row = (page: Page, text: string) => members(page).getByRole("listitem").filter({ hasText: text });

test("admin sees one row per person, GitHub logins, statuses and the permissions table", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/team");
  await expect(page.getByRole("heading", { name: "Members and roles", exact: true })).toBeVisible();
  await expect(members(page).getByRole("listitem")).toHaveCount(7);
  await expect(row(page, "Olivia Owner").getByRole("link", { name: /olivia-o on GitHub/ })).toHaveAttribute("href", "https://github.com/olivia-o");
  await expect(row(page, "samrivera").getByText("Signs in with GitHub")).toBeVisible();
  await expect(row(page, "Sam Rivera").getByText("Active 5 days ago")).toBeVisible();
  await expect(row(page, "Alex Admin").getByText("You", { exact: true })).toBeVisible();
  // Admins can't touch owners or other admins, nor their own row.
  await expect(row(page, "Olivia Owner").getByRole("combobox")).toHaveCount(0);
  await expect(row(page, "Alex Admin").getByRole("combobox")).toHaveCount(0);
  // Admins give viewer and member; admin and owner are listed but can't be picked.
  const select = row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" });
  expect(await selectLabels(select)).toEqual(["Viewer", "Member", "Admin", "Owner"]);
  // Pending invites have their own section.
  const invites = page.getByRole("list", { name: /Pending invites/ });
  await expect(invites.getByText("new.hire@example.com")).toBeVisible();
  // Permissions: a matrix, the viewer's role highlighted.
  await expect(page.getByTestId("role-col-admin")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("role-summary-admin")).toContainText("Your role");
  await expect(page.getByTestId("perm-people").getByRole("rowheader")).toHaveText(/Invite people, resend or revoke any pending invite/);
  await expect(page.getByTestId("perm-budget").getByRole("cell")).toHaveText([/No$/, /No$/, /No$/, /Yes$/]);
  await shot(page, "team-admin");
});

test("a likely duplicate is suggested, and linking only happens after confirming", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/team");
  const dupes = page.getByRole("region", { name: /Possibly the same person/ });
  await expect(dupes.getByText("samrivera")).toBeVisible();
  await expect(dupes.getByText("Sam Rivera")).toBeVisible();
  await expect(dupes.getByText("octo-builder")).toHaveCount(0);
  expect(db.calls.some((c) => c.path.endsWith("/link-github"))).toBe(false);

  await dupes.getByRole("button", { name: "Review and link" }).click();
  const dialog = page.getByRole("dialog", { name: /Link a GitHub sign-in to Sam Rivera/ });
  await expect(dialog).toBeVisible();
  // The likely match is preselected; the other GitHub record is offered too.
  await expect(dialog.getByRole("radio", { name: /samrivera/ })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: /octo-builder/ })).not.toBeChecked();
  await expect(dialog.getByText("Likely match")).toBeVisible();
  await shot(page, "team-link-dialog");
  await dialog.getByRole("button", { name: "Link accounts" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Linked @samrivera to Sam Rivera")).toBeVisible();
  const call = db.calls.find((c) => c.path.endsWith("/link-github"));
  expect(call?.path).toBe("/api/users/u-sam/link-github");
  expect(call?.body).toEqual({ github_user_id: "4242" });
  await expect(members(page).getByRole("listitem")).toHaveCount(6);
  await expect(row(page, "Sam Rivera").getByRole("link", { name: /samrivera on GitHub/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /Possibly the same person/ })).toHaveCount(0);
});

test("link from a GitHub-only row's menu; cancel leaves everything as it was", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/team");
  await row(page, "octo-builder").getByRole("button", { name: /More actions/ }).click();
  await page.getByRole("menuitem", { name: /Link to a member/ }).click();
  const dialog = page.getByRole("dialog", { name: /Link octo-builder to a member/ });
  await expect(dialog.getByRole("button", { name: "Link accounts" })).toBeDisabled();
  await dialog.getByRole("radio", { name: /Jo|jo@example.com/ }).check();
  await expect(dialog.getByRole("button", { name: "Link accounts" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(db.calls.some((c) => c.path.endsWith("/link-github"))).toBe(false);
});

test("changing a role asks first and sends the new role", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/team");
  await pickOption(row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" }), "viewer");
  await expect(page.getByRole("heading", { name: "Make Sam Rivera a Viewer?" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(db.calls.some((c) => c.method === "PUT")).toBe(false);
  await expectSelectValue(row(page, "Sam Rivera").getByRole("combobox"), "member");

  await pickOption(row(page, "Sam Rivera").getByRole("combobox"), "viewer");
  await page.getByRole("button", { name: "Make Viewer" }).click();
  await expect(page.getByText("Sam Rivera is now a Viewer")).toBeVisible();
  const put = db.calls.find((c) => c.method === "PUT");
  expect(put?.path).toBe("/api/users/u-sam/role");
  expect(put?.body).toEqual({ role: "viewer" });
});

test("an owner can make admins and owners, but the last owner's role is locked", async ({ page }) => {
  await mockApi(page, "owner");
  await page.goto("/settings/team");
  expect(await selectLabels(row(page, "Alex Admin").getByRole("combobox"))).toEqual(["Viewer", "Member", "Admin", "Owner"]);
  // Olivia is the only owner and it's you: no selector, no remove.
  await expect(row(page, "Olivia Owner").getByRole("combobox")).toHaveCount(0);
  await expect(row(page, "Olivia Owner").getByRole("button", { name: /More actions/ })).toHaveCount(0);
});

test("the owner makes a member an admin, sees it saved, and makes them a member again", async ({ page }) => {
  const db = await mockApi(page, "owner");
  await page.goto("/settings/team");
  const select = row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" });
  expect(await selectLabels(select)).toEqual(["Viewer", "Member", "Admin", "Owner"]);
  await pickOption(select, "admin");
  await expect(page.getByRole("heading", { name: "Make Sam Rivera an Admin?" })).toBeVisible();
  await page.getByRole("button", { name: "Make Admin" }).click();
  await expect(page.getByText("Sam Rivera is now an Admin")).toBeVisible();
  expect(db.calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/api/users/u-sam/role", body: { role: "admin" } });
  // Saved: a reload reads it back from the server, and the role log has it.
  await page.reload();
  await expectSelectValue(row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" }), "admin");
  expect(db.members.find((m) => m.user_id === "u-sam")?.role).toBe("admin");
  expect(db.changes[0]).toMatchObject({ action: "assigned", detail: "sam.rivera@example.com: member to admin" });
  // The Owner choice says how to hand the team over.
  await row(page, "Sam Rivera").getByRole("combobox").click();
  await expect(page.getByRole("option", { name: /Owner/ })).toContainText("To hand the team over, make them an owner");
  await page.screenshot({ path: path.join(SHOTS_DIR, "team-owner-role-menu-1280.png") });
  await page.keyboard.press("Escape");
  // And back again.
  await pickOption(row(page, "Sam Rivera").getByRole("combobox"), "member");
  await page.getByRole("button", { name: "Make Member" }).click();
  await expect(page.getByText("Sam Rivera is now a Member")).toBeVisible();
  expect(db.members.find((m) => m.user_id === "u-sam")?.role).toBe("member");
});

test("an admin makes a member an admin and demotes another admin; Owner stays the owner's, with the reason", async ({ page }) => {
  const db = await mockApi(page, "admin");
  await page.goto("/settings/team");
  const select = () => row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" });
  await select().click();
  const owner = page.getByRole("option", { name: /^Owner/ });
  await expect(page.getByRole("option", { name: /^Admin/ })).not.toHaveAttribute("aria-disabled", "true");
  await expect(owner).toHaveAttribute("aria-disabled", "true");
  await expect(owner).toContainText("Only an owner can make someone an owner. Ask Olivia Owner.");
  await page.screenshot({ path: path.join(SHOTS_DIR, "team-admin-role-menu-1280.png") });
  // Picking Owner does nothing: no question, no request.
  await owner.click({ force: true });
  await expect(page.getByRole("heading", { name: /Make Sam Rivera/ })).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "PUT")).toBe(false);
  await page.keyboard.press("Escape");

  // The admin promotes Sam to Admin; it is saved and logged.
  await pickOption(select(), "admin");
  await page.getByRole("button", { name: "Make Admin" }).click();
  await expect(page.getByText("Sam Rivera is now an Admin")).toBeVisible();
  await page.reload();
  await expectSelectValue(select(), "admin");
  expect(db.changes[0]).toMatchObject({ action: "assigned", actor: "alex@example.com", detail: "sam.rivera@example.com: member to admin" });

  // And demotes Sam, now another admin, back to Member.
  await pickOption(select(), "member");
  await page.getByRole("button", { name: "Make Member" }).click();
  await expect(page.getByText("Sam Rivera is now a Member")).toBeVisible();
  expect(db.members.find((m) => m.user_id === "u-sam")?.role).toBe("member");
  expect(db.changes[0]).toMatchObject({ detail: "sam.rivera@example.com: admin to member" });

  // Rows they can't change say why: their own, and the owner's.
  await expect(row(page, "Alex Admin").getByTestId("role-locked")).toHaveAttribute("title", "You can't change your own role. Another owner or admin can.");
  await expect(row(page, "Olivia Owner").getByTestId("role-locked")).toHaveAttribute("title", "Only an owner can change an owner's role. Ask Olivia Owner.");
});

test("a member sees no role menus, and each role says why", async ({ page }) => {
  await mockApi(page, "member");
  await page.goto("/settings/team");
  await expect(members(page).getByRole("combobox")).toHaveCount(0);
  await expect(row(page, "Sam Rivera").getByTestId("role-locked")).toHaveAttribute("title", "Only admins and owners change roles.");
});

test("invite: validates the email, then shows the invite as pending; resend and revoke", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/team");
  const form = page.getByRole("form", { name: "Invite someone" });
  expect(await selectLabels(form.getByRole("combobox", { name: "Role" }))).toEqual(["Viewer", "Member", "Admin"]);
  await form.getByPlaceholder("name@example.com").fill("not-an-email");
  await form.getByRole("button", { name: "Send invite" }).click();
  await expect(form.getByRole("alert")).toHaveText(/Enter a valid email address/);
  expect(db.calls.some((c) => c.path === "/api/users/invite")).toBe(false);

  await form.getByPlaceholder("name@example.com").fill("dev@example.com");
  await pickOption(form.getByRole("combobox", { name: "Role" }), "viewer");
  await form.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText("Invite sent to dev@example.com")).toBeVisible();
  expect(db.calls.find((c) => c.path === "/api/users/invite")?.body).toEqual({ email: "dev@example.com", role: "viewer" });
  const invites = page.getByRole("list", { name: /Pending invites/ });
  await expect(invites.getByText("dev@example.com")).toBeVisible();
  await expect(invites.getByText(/Invited as a Viewer/)).toBeVisible();

  // Already on the team: the server's message shows next to the field.
  await form.getByPlaceholder("name@example.com").fill("sam.rivera@example.com");
  await form.getByRole("button", { name: "Send invite" }).click();
  await expect(form.getByRole("alert")).toHaveText("They're already on the team.");

  await invites.getByRole("listitem").filter({ hasText: "new.hire@example.com" }).getByRole("button", { name: "Resend" }).click();
  await expect(page.getByText("Invite sent again to new.hire@example.com")).toBeVisible();
  await invites.getByRole("button", { name: "Revoke invite for new.hire@example.com" }).click();
  await page.getByRole("button", { name: "Revoke invite", exact: true }).click();
  await expect(invites.getByText("new.hire@example.com")).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "DELETE" && c.path === "/api/users/invite_01")).toBe(true);
});

test("an admin can resend and revoke an owner's admin invite, and an expired one says so", async ({ page }) => {
  const db = await mockApi(page, "admin");
  await page.goto("/settings/team");
  const invites = page.getByRole("list", { name: /Pending invites/ });
  const item = invites.getByRole("listitem").filter({ hasText: "person@example.com" });
  await expect(item.getByText(/Invited as an Admin/)).toBeVisible();
  await expect(item.getByText("Expired", { exact: true })).toBeVisible();
  await expect(item.getByText(/expired [A-Z][a-z]{2} \d{1,2}, \d{4}/)).toBeVisible();
  await expect(item.getByText(/The link no longer works/)).toBeVisible();
  await shot(page, "team-expired-invite");

  // Resending renews it.
  await item.getByRole("button", { name: "Resend" }).click();
  await expect(page.getByText(/Invite sent again to person@example.com\. It works until/)).toBeVisible();
  await expect(item.getByText("Invited", { exact: true })).toBeVisible();
  await expect(item.getByText("Expired", { exact: true })).toHaveCount(0);
  await expect(item.getByText(/works until/)).toBeVisible();
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/users/invite_02/resend")).toBe(true);

  // And it can be revoked, though it offers the admin role.
  await item.getByRole("button", { name: "Revoke invite for person@example.com" }).click();
  await page.getByRole("button", { name: "Revoke invite", exact: true }).click();
  await expect(page.getByText("Invite for person@example.com revoked")).toBeVisible();
  await expect(invites.getByText("person@example.com")).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "DELETE" && c.path === "/api/users/invite_02")).toBe(true);
});

test("an expired invite can be revoked without resending it", async ({ page }) => {
  const db = await mockApi(page, "owner");
  await page.goto("/settings/team");
  const invites = page.getByRole("list", { name: /Pending invites/ });
  await invites.getByRole("button", { name: "Revoke invite for person@example.com" }).click();
  await page.getByRole("button", { name: "Revoke invite", exact: true }).click();
  await expect(invites.getByText("person@example.com")).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "DELETE" && c.path === "/api/users/invite_02")).toBe(true);
  expect(db.calls.some((c) => c.path.endsWith("/resend"))).toBe(false);
});

test("remove a member from the actions menu", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/team");
  await row(page, "Mia Member").getByRole("button", { name: "More actions for Mia Member" }).click();
  await page.getByRole("menuitem", { name: "Remove from team" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row(page, "Mia Member")).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "DELETE" && c.path === "/api/users/u-mem")).toBe(true);
});

test("self-hosted: a member who never signed in here gets a set-up email from the menu", async ({ page }) => {
  const db = await mockApi(page);
  const mia = db.members.find((x) => x.user_id === "u-mem")!;
  mia.needs_setup = true;
  await page.goto("/settings/team");
  await expect(row(page, "Mia Member").getByTestId("setup-status")).toHaveText("Hasn't signed in here yet");
  // Only that member: everyone else has signed in here.
  await expect(members(page).getByTestId("setup-status")).toHaveCount(1);
  await expect(row(page, "Mia Member").getByRole("button", { name: "Send set-up email" })).toBeVisible();
  await row(page, "Mia Member").getByRole("button", { name: "More actions for Mia Member" }).click();
  await page.getByRole("menuitem", { name: "Send set-up email" }).click();
  await expect(page.getByText("Set-up email sent to mia@example.com")).toBeVisible();
  await expect(row(page, "Mia Member").getByTestId("setup-sent")).toHaveText(/^Set-up email sent /);
  await expect(row(page, "Mia Member").getByRole("button", { name: "Send the set-up email again" })).toBeVisible();
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/users/u-mem/setup-email")).toBe(true);
  // Sent before: the menu says it goes again.
  await row(page, "Mia Member").getByRole("button", { name: "More actions for Mia Member" }).click();
  await expect(page.getByRole("menuitem", { name: "Send the set-up email again" })).toBeVisible();
  await shot(page, "team-setup-email");
});

test("self-hosted: someone copied over shows they haven't signed in here, not their old activity", async ({ page }) => {
  const db = await mockApi(page, "admin", { githubSignIn: true });
  db.members.push(
    member({ user_id: "u-al", email: "al.park@acme.example", name: "Al Park", github_login: "apark", github_id: "777", sign_in: "email_and_github", last_active_at: ago(5 * DAY), needs_setup: true }),
  );
  await page.goto("/settings/team");
  const al = row(page, "Al Park");
  await expect(al.getByTestId("setup-status")).toHaveText("Hasn't signed in here yet");
  await expect(al).not.toContainText("Active 5 days ago");
  await expect(al.getByTestId("previous-activity")).toHaveText("Last active on the previous CoderHelm, 5 days ago");
  await expect(al.getByTestId("github-sign-in")).toHaveText("Can sign in with GitHub (apark)");
  await expect(al.getByRole("button", { name: "Send set-up email" })).toBeVisible();
  // People who signed in here keep their plain activity time.
  await expect(row(page, "Sam Rivera")).toContainText("Active 5 days ago");
  await expect(page.getByText("· 1 haven't signed in here yet")).toBeVisible();
});

test("self-hosted: without GitHub sign-in, no GitHub line for someone copied over", async ({ page }) => {
  const db = await mockApi(page, "admin", { githubSignIn: false });
  db.members.push(member({ user_id: "u-al", email: "al.park@acme.example", name: "Al Park", github_login: "apark", github_id: "777", needs_setup: true }));
  await page.goto("/settings/team");
  await expect(row(page, "Al Park").getByTestId("setup-status")).toBeVisible();
  await expect(row(page, "Al Park").getByTestId("github-sign-in")).toHaveCount(0);
});

test("self-hosted: the banner counts who hasn't set up an account and sends to all, skipping the last hour", async ({ page }) => {
  const db = await mockApi(page);
  const mia = db.members.find((x) => x.user_id === "u-mem")!;
  const jo = db.members.find((x) => x.user_id === "u-jo")!;
  const sam = db.members.find((x) => x.user_id === "u-sam")!;
  mia.needs_setup = true;
  sam.needs_setup = true;
  jo.needs_setup = true;
  jo.setup_email_sent_at = ago(20 * 60_000);
  await page.goto("/settings/team");
  const banner = page.getByTestId("setup-banner");
  await expect(banner).toContainText("3 people haven't set up an account here yet");
  await expect(page.getByText("· 3 haven't signed in here yet")).toBeVisible();
  await banner.getByRole("button", { name: "Send set-up emails to all" }).click();
  await expect(page.getByText("Set-up email sent to 2 people. 1 person got one in the last hour and was skipped.")).toBeVisible();
  expect(db.calls.filter((c) => c.method === "POST" && c.path === "/api/users/setup-emails")).toHaveLength(1);
  await expect(row(page, "Mia Member").getByTestId("setup-sent")).toHaveText(/^Set-up email sent /);
  await expect(row(page, "Sam Rivera").getByTestId("setup-sent")).toHaveText(/^Set-up email sent /);
  await shot(page, "team-setup-banner");
});

test("the set-up banner has no send button for someone who can't invite", async ({ page }) => {
  const db = await mockApi(page, "member");
  db.members.find((x) => x.user_id === "u-sam")!.needs_setup = true;
  await page.goto("/settings/team");
  const banner = page.getByTestId("setup-banner");
  await expect(banner).toContainText("1 person hasn't set up an account here yet");
  await expect(banner).toContainText("Ask an admin to send them the set-up email.");
  await expect(banner.getByRole("button", { name: "Send set-up emails to all" })).toHaveCount(0);
  await expect(row(page, "Sam Rivera").getByRole("button", { name: "Send set-up email" })).toHaveCount(0);
});

test("no set-up email for members who signed in, or for someone who can't invite", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/team");
  await row(page, "Sam Rivera").getByRole("button", { name: "More actions for Sam Rivera" }).click();
  await expect(page.getByRole("menuitem", { name: /set-up email/ })).toHaveCount(0);
});

test("search and filters narrow the list, with a way back", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/team");
  await pickOption(page.getByRole("combobox", { name: "Filter by sign-in" }), "github");
  await expect(members(page).getByRole("listitem")).toHaveCount(2);
  await pickOption(page.getByRole("combobox", { name: "Filter by sign-in" }), "all");
  await page.getByRole("group", { name: "Filter by role" }).getByRole("button", { name: /Viewer/ }).click();
  await expect(page).toHaveURL(/role=viewer/);
  await expect(members(page).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("searchbox", { name: "Search members" }).fill("nobody-matches");
  await expect(page.getByText("No members match these filters.")).toBeVisible();
  await page.getByTestId("list-empty").getByRole("button", { name: "Clear filters" }).click();
  await expect(members(page).getByRole("listitem")).toHaveCount(7);
});

test("a link from the ⌘K palette opens the team searched for that person", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/team?q=mia%40example.com");
  await expect(page.getByRole("searchbox", { name: "Search members" })).toHaveValue("mia@example.com");
  await expect(members(page).getByRole("listitem")).toHaveCount(1);
  await expect(row(page, "Mia Member")).toBeVisible();
});

test("a member sees the team read-only: no invites, no controls", async ({ page }) => {
  await mockApi(page, "member");
  await page.goto("/settings/team");
  await expect(page.getByText(/You're a Member on this team, so this page is read-only/)).toBeVisible();
  await expect(members(page).getByRole("listitem")).toHaveCount(7);
  await expect(page.getByRole("form", { name: "Invite someone" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: /Pending invites/ })).toHaveCount(0);
  await expect(members(page).getByRole("combobox")).toHaveCount(0);
  await expect(members(page).getByRole("button", { name: /More actions/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: /Possibly the same person/ })).toHaveCount(0);
  await expect(page.getByTestId("role-col-member")).toHaveAttribute("aria-current", "true");
  await shot(page, "team-member");
});

test("a failed load says so and can retry", async ({ page }) => {
  const db = await mockApi(page, "admin", { failUsers: true });
  await page.goto("/settings/team");
  await expect(page.getByRole("alert").filter({ hasText: "We couldn't load your team" })).toContainText("The team service is down.");
  db.failUsers = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(members(page).getByRole("listitem")).toHaveCount(7);
});

// ── Custom roles ─────────────────────────────────────────────────────

const customSection = (page: Page) => page.getByTestId("custom-roles");
const roleRow = (page: Page, name: string) => customSection(page).getByTestId("custom-role-row").filter({ hasText: name });

async function shotAt(page: Page, name: string, widths = [1280, 390]) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("an admin creates a role from a template, gives it to a member, and the change is logged", async ({ page }) => {
  const db = await mockApi(page, "admin");
  await page.goto("/settings/team");
  await expect(customSection(page).getByText("No custom roles yet.")).toBeVisible();
  await customSection(page).getByRole("button", { name: "New role" }).click();

  const editor = page.getByTestId("role-editor");
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Expand all" }).click();
  // Owner-only abilities and role management are never offered.
  await expect(editor.getByRole("checkbox", { name: /Make someone an (admin|owner)/ })).toHaveCount(0);
  await expect(editor.getByRole("checkbox", { name: /custom roles/ })).toHaveCount(0);
  await expect(page.getByTestId("role-left-out")).toContainText("make someone an admin");
  await expect(page.getByTestId("role-left-out")).toContainText("make someone an owner");
  await expect(page.getByTestId("role-left-out")).toContainText("custom roles");
  // Everyone can see the team: said once, not a checkbox to untick.
  await expect(editor.getByRole("checkbox", { name: /See who is on the team/ })).toHaveCount(0);
  await expect(editor.getByTestId("role-everyone")).toContainText("see who is on the team");

  await editor.getByRole("textbox", { name: "Name" }).fill("QA lead");
  await editor.getByRole("button", { name: "Add a description" }).click();
  await editor.getByRole("textbox", { name: "Description" }).fill("Plans and runs, plus repositories.");
  await expect(editor.getByRole("radio", { name: /Member/ })).toBeChecked();
  await expect(editor.getByRole("checkbox", { name: /Create, edit, approve and run plans/ })).toBeChecked();
  await expect(editor.getByRole("checkbox", { name: /Manage repositories/ })).not.toBeChecked();
  await editor.getByRole("checkbox", { name: /Manage repositories/ }).check();
  await shotAt(page, "custom-role-editor");
  await editor.getByRole("button", { name: "Create role" }).click();

  await expect(page.getByText("QA lead created")).toBeVisible();
  const post = db.calls.find((c) => c.method === "POST" && c.path === "/api/roles");
  expect(post?.body?.template).toBe("member");
  expect(post?.body?.capabilities).toEqual(expect.arrayContaining(["plans", "runs", "repos"]));
  expect(post?.body?.capabilities).not.toContain("manage_admins");
  await expect(roleRow(page, "QA lead")).toBeVisible();
  await roleRow(page, "QA lead").getByRole("button", { name: "Show what QA lead can do" }).click();
  await expect(roleRow(page, "QA lead")).toContainText("Manage repositories");

  // Give it to Sam.
  await pickOption(row(page, "Sam Rivera").getByRole("combobox", { name: "Role for Sam Rivera" }), "QA lead");
  await page.getByRole("button", { name: "Make QA lead" }).click();
  await expect(page.getByText("Sam Rivera is now a QA lead")).toBeVisible();
  const put = db.calls.find((c) => c.method === "PUT" && c.path === "/api/users/u-sam/role");
  expect(put?.body).toEqual({ role: "custom:r1" });
  await expectSelectValue(row(page, "Sam Rivera").getByRole("combobox"), "custom:r1");
  await expect(roleRow(page, "QA lead")).toContainText("1 person");

  // The role log shows the change.
  await expect(page.getByTestId("role-change").first()).toContainText("Created: QA lead");
  await shotAt(page, "custom-roles-admin");
});

test("deleting a role people have needs a replacement role for them", async ({ page }) => {
  const db = await mockApi(page, "admin", { roles: [customRole({ id: "r1", name: "Release manager" }), customRole({ id: "r2", name: "Ops" })] });
  db.members.find((m) => m.user_id === "u-mem")!.role = "custom:r1";
  await page.goto("/settings/team");
  await expect(roleRow(page, "Release manager")).toContainText("1 person");
  await roleRow(page, "Release manager").getByRole("button", { name: "Delete Release manager" }).click();

  const dialog = page.getByTestId("delete-role");
  await expect(dialog).toContainText("1 person has this role");
  const go = dialog.getByRole("button", { name: "Move them and delete" });
  await expect(go).toBeDisabled();
  // Owner is never offered; the role being deleted isn't either.
  expect(await selectLabels(dialog.getByLabel("Move them to"))).toEqual(["Pick a role", "Viewer", "Member", "Admin", "Ops"]);
  await shotAt(page, "custom-role-delete");
  await pickOption(dialog.getByLabel("Move them to"), "member");
  await go.click();

  await expect(page.getByText("Release manager deleted. 1 moved to Member.")).toBeVisible();
  const del = db.calls.find((c) => c.method === "DELETE" && c.path === "/api/roles/r1");
  expect(del?.search).toBe("?replacement=member");
  await expect(roleRow(page, "Release manager")).toHaveCount(0);
  await expectSelectValue(row(page, "Mia Member").getByRole("combobox"), "member");
});

test("a role nobody has is deleted at once; one given out meanwhile asks for a replacement", async ({ page }) => {
  const db = await mockApi(page, "admin", { roles: [customRole({ id: "r1", name: "Release manager" })] });
  await page.goto("/settings/team");
  await roleRow(page, "Release manager").getByRole("button", { name: "Delete Release manager" }).click();
  const dialog = page.getByTestId("delete-role");
  await expect(dialog).toContainText("No one has this role");
  // Someone was given the role after the page loaded: the server refuses.
  db.members.find((m) => m.user_id === "u-sam")!.role = "custom:r1";
  await dialog.getByRole("button", { name: "Delete role" }).click();
  await expect(dialog.getByRole("alert")).toContainText("1 person has this role. Pick the role they get instead");
  await expect(dialog.getByLabel("Move them to")).toBeVisible();
  await pickOption(dialog.getByLabel("Move them to"), "viewer");
  await dialog.getByRole("button", { name: "Move them and delete" }).click();
  await expect(roleRow(page, "Release manager")).toHaveCount(0);
});

test("refusals from the server show in the editor", async ({ page }) => {
  await mockApi(page, "admin", { roles: [customRole({ id: "r1", name: "Release manager" })] });
  await page.goto("/settings/team");
  await customSection(page).getByRole("button", { name: "New role" }).click();
  const editor = page.getByTestId("role-editor");
  // No name: said next to the field, nothing sent.
  await editor.getByRole("button", { name: "Create role" }).click();
  await expect(editor.getByRole("alert")).toHaveText("Give the role a name.");
  // A taken name: the server's answer.
  await editor.getByRole("textbox", { name: "Name" }).fill("release manager");
  await editor.getByRole("button", { name: "Create role" }).click();
  await expect(editor.getByRole("alert")).toHaveText("Another role already has that name.");
  await expect(editor).toBeVisible();
});

test("an admin can't tick what their own role doesn't hold", async ({ page }) => {
  await mockApi(page, "admin");
  await page.goto("/settings/team");
  await customSection(page).getByRole("button", { name: "New role" }).click();
  const editor = page.getByTestId("role-editor");
  // Admins hold every ability a custom role may have; the owner-only budget
  // row isn't offered at all.
  await expect(editor.getByRole("checkbox", { name: /Set the monthly budget/ })).toHaveCount(0);
  await expect(editor.getByText("Your own role doesn't include this")).toHaveCount(0);
});

test("members, viewers and custom-role holders see custom roles read-only", async ({ page }) => {
  for (const [selfRole, selfCustom] of [["member", undefined], ["viewer", undefined], ["member", "custom:r1"]] as const) {
    const db = await mockApi(page, selfRole, { roles: [customRole({ id: "r1", name: "Release manager", description: "Ships releases." })], selfCustom });
    await page.goto("/settings/team");
    await expect(roleRow(page, "Release manager")).toContainText("Ships releases.");
    await expect(customSection(page)).toContainText("Only admins and owners can create or change them.");
    await expect(customSection(page).getByRole("button", { name: "New role" })).toHaveCount(0);
    await expect(customSection(page).getByRole("button", { name: /^(Edit|Delete) / })).toHaveCount(0);
    await expect(page.getByTestId("list-section-role-changes")).toHaveCount(0);
    // What the role can do is still there to read.
    await roleRow(page, "Release manager").getByRole("button", { name: "Show what Release manager can do" }).click();
    await expect(roleRow(page, "Release manager")).toContainText("Create, edit, approve and run plans");
    if (selfCustom) await expect(roleRow(page, "Release manager")).toContainText("Your role");
    expect(db.calls.some((c) => c.path.startsWith("/api/roles") && c.method !== "GET")).toBe(false);
    expect(db.calls.some((c) => c.path === "/api/roles/audit")).toBe(false);
    if (selfRole === "member" && !selfCustom) await shotAt(page, "custom-roles-member");
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});
