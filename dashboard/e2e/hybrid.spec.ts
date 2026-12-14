import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Hybrid: a self-hosted install that uses CoderHelm's apps and a
// name.coderhelm.com address (Settings, then System, Hybrid), the app choice
// on the integration pages, and the hosted dashboard's hand-offs for GitHub's
// setup page and OAuth callbacks. Every call is answered here; names are made up.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const SELF = { apiUrl: "", streamUrl: "", selfHosted: true, version: "v1.2.0" };
const ME = { user_id: "u_1", team_id: "t_1", github_login: null, email: "owner@example.org", avatar_url: "", role: "owner", auth_provider: "email", mfa_enabled: false, platform_admin: true };

interface State {
  registered: boolean;
  verified: boolean;
  name: { name: string; hostname: string; code: string } | null;
  mode: "own" | "hosted";
  links: { installation_id: number; account: string; repositories: string[]; ceiling?: string[] | null }[];
  /** Other apps, for the whole install. */
  appsMode: "coderhelm" | "private";
  /** Tools the install has its own app for (used whichever choice). */
  ownApps?: Set<string>;
  /** A gateway from before the one choice: no `apps_mode`, and it reads only the per-tool `apps`. */
  olderGateway?: boolean;
  /** Catalog entries a later release adds, appended as the gateway would list them. */
  added?: { id: string; name: string }[];
  sharing: { enabled: boolean; payloads: boolean };
  /** Whether CoderHelm's own Google Drive app is set up (the hosted side's `offered`). */
  driveOffered?: boolean;
  /** A native install's uninstall choice (Settings, System, Uninstall); absent on an older release. */
  uninstall?: { delete_data: boolean; changed_by: string | null; changed_at: string | null };
  /** The address's checks as the gateway sends them, in place of the default "Certificate for" line. */
  nameChecks?: { id: string; status: string; code: string; title: string; fix: string | null }[];
  /** CoderHelm's 15-minute check of the address (`name.check`). */
  nameWatch?: Record<string, unknown> | null;
}

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

function status(s: State) {
  const uses = (id: string, offered = true) => s.appsMode === "coderhelm" && offered && !s.ownApps?.has(id);
  const tool = (id: string, name: string, offered = true) => ({ id, name, mode: "hosted", through_coderhelm: "The sign-in only.", stays_with_you: "Every page CoderHelm reads.", uses_coderhelm: uses(id, offered), offered, own_app: !!s.ownApps?.has(id) });
  const checks = [
    { id: "hybrid_registered", status: s.registered ? "pass" : "todo", code: s.registered ? "ok" : "not_registered", title: "Registered with CoderHelm", fix: s.registered ? null : "Press Register with CoderHelm." },
    ...(s.registered ? [{ id: "hybrid_relay", status: s.verified ? "pass" : "fail", code: s.verified ? "ok" : "signature_mismatch", title: "Events from CoderHelm are signed for this install", fix: s.verified ? null : "Register again so this install and CoderHelm share the same signing key." }] : []),
    ...(s.registered ? [{ id: "hybrid_github", status: s.links.length ? "pass" : "todo", code: s.links.length ? "ok" : "no_link", title: "CoderHelm's GitHub App is linked", fix: s.links.length ? null : "Press Install on GitHub, or use your own GitHub App." }] : []),
    ...(s.name ? s.nameChecks ?? [{ id: "hybrid_name", status: "wait", code: "cert_pending", title: `Certificate for ${s.name.hostname}`, fix: "CoderHelm is issuing it. This takes a few minutes." }] : []),
  ];
  return {
    available: true,
    hosted_url: "https://app.coderhelm.com",
    registered: s.registered,
    install_id: s.registered ? "ins_abcdefghijklmnopqrstuvwx" : null,
    cloudfront: "d111test.cloudfront.net",
    verified: s.verified,
    name: s.name ? { ...s.name, check: s.nameWatch ?? null } : null,
    github: { mode: s.mode, links: s.links, app_slug: "coderhelm" },
    integrations: [
      { id: "github", name: "GitHub", mode: "hosted", through_coderhelm: "Webhook events, on their way to this install.", stays_with_you: "Your code: the install reads it straight from GitHub.", uses_coderhelm: s.mode === "hosted" },
      tool("jira", "Jira (Forge app)"),
      tool("notion", "Notion"),
      tool("confluence", "Confluence (Atlassian)"),
      tool("google_drive", "Google Drive", s.driveOffered !== false),
      tool("figma", "Figma"),
      ...(s.added ?? []).map((t) => tool(t.id, t.name)),
      { id: "slack_notifications", name: "Slack and Teams notifications", mode: "direct", through_coderhelm: "", stays_with_you: "", uses_coderhelm: false },
      { id: "mcp_apps", name: "Linear, Sentry, Sanity and other sign-in apps", mode: "direct", through_coderhelm: "", stays_with_you: "", uses_coderhelm: false },
      { id: "slack_commands", name: "Slack and Teams commands", mode: "unavailable", through_coderhelm: "", stays_with_you: "", reason: "CoderHelm has no shared Slack or Teams app: each team connects its own app's signing secret in Plugins settings, so there is nothing to relay. That keeps working the same way on a hybrid install.", uses_coderhelm: false },
      { id: "github_sign_in", name: "Sign in with GitHub", mode: "included", through_coderhelm: "Without a GitHub OAuth client of your own, GitHub's sign-in page is CoderHelm's GitHub App: CoderHelm passes GitHub's one-time code to your install, exchanges it when your install asks (with a secret only your install holds), and revokes the token at GitHub seconds later. It stores neither and doesn't ask GitHub who signed in.", stays_with_you: "Who signs in: your install asks GitHub itself whose account it is, then applies its own rules (team members and invites, two-factor). CoderHelm can't start a session on your install or choose who signs in.", reason: "", uses_coderhelm: false },
    ],
    ...(s.olderGateway ? {} : { apps_mode: s.appsMode }),
    sharing: s.sharing,
    checks,
  };
}

const NAMES: Record<string, { available: boolean; code: string; error: string | null }> = {
  "taken-name": { available: false, code: "taken", error: "Someone already uses taken-name.coderhelm.com." },
  coderhelm: { available: false, code: "reserved", error: null },
  ab: { available: false, code: "too_short", error: null },
};

async function setup(page: Page, cfg: Record<string, unknown> | null = SELF, init: Partial<State> = {}) {
  const s: State = { registered: false, verified: false, name: null, mode: "own", links: [], appsMode: "coderhelm", sharing: { enabled: false, payloads: false }, ...init };
  const calls: Call[] = [];
  const json = (route: Route, body: unknown, code = 200) => route.fulfill({ status: code, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.pathname === "/runtime-config.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: `window.__CODERHELM_CONFIG__ = ${JSON.stringify(cfg ?? {})};` }),
  );
  await page.route((url) => !["localhost", "127.0.0.1"].includes(url.hostname), (route) => route.abort());
  await page.route((url) => ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/(api|auth|hybrid)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const p = decodeURIComponent(u.pathname);
    const method = req.method();
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postData() ? JSON.parse(req.postData()!) : null;
    } catch {
      body = null;
    }
    calls.push({ method, path: `${p}${u.search}`, body });
    if (p === "/api/me") return json(route, ME);
    if (p === "/api/usage") return json(route, { month: "2026-10", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "example-org", status: "active", current: true }] });
    if (p === "/api/system/version") {
      return json(route, { self_hosted: true, current: { version: "v1.2.0", commit: "abc1234", released_at: "2026-10-01T00:00:00Z", config_fingerprint: null }, latest: null, update_available: false, running: false, settings: { auto: false, channel: "stable", day: "sun", hour: 3, timezone: "UTC", majors: "ask" }, history: [], install: { stage: "acme", region: "eu-west-1" }, ...(s.uninstall ? { uninstall: s.uninstall } : {}) });
    }
    if (p === "/api/system/uninstall-mode" && method === "PUT") {
      const on = body?.delete_data === true;
      if (on && body?.confirm !== "acme") return json(route, { error: "type the install's name (acme) to confirm" }, 400);
      s.uninstall = { delete_data: on, changed_by: "admin@example.org", changed_at: "2026-11-01T00:00:00Z" };
      return json(route, { ok: true, uninstall: s.uninstall });
    }
    if (p === "/api/system/preflight") return json(route, { checked_at: "2026-10-25T10:00:00Z", ready: true, current: "v1.2.0", latest: null, blockers: [], checks: [] });
    if (p === "/api/system/domain") {
      return json(route, {
        available: true, status: "skip", code: "none",
        domain: { hostname: null, state: "none", mode: null, current: "d111test.cloudfront.net", target: "d111test.cloudfront.net", records: [] },
        check: { key: "domain", group: "Domain", label: "Your own domain", status: "skip", detail: "CoderHelm uses its AWS address d111test.cloudfront.net.", fix: { text: "Add it in Settings, then System.", href: "/settings/system#domain" } },
      });
    }

    // Hybrid
    if (p === "/api/system/hybrid" && method === "GET") return json(route, status(s));
    if (p === "/api/system/hybrid/register" && method === "POST") {
      s.registered = true;
      return json(route, status(s));
    }
    if (p === "/api/system/hybrid" && method === "DELETE") {
      Object.assign(s, { registered: false, verified: false, name: null, mode: "own", links: [] });
      return json(route, status(s));
    }
    const name = p.match(/^\/api\/system\/hybrid\/names\/(.+)$/);
    if (name) {
      const n = name[1];
      const known = NAMES[n] ?? { available: true, code: "ok", error: null };
      return json(route, { name: n, hostname: `${n}.coderhelm.com`, ...known });
    }
    if (p === "/api/system/hybrid/name" && method === "PUT") {
      const n = String(body?.name ?? "");
      s.name = { name: n, hostname: `${n}.coderhelm.com`, code: "cert_pending" };
      return json(route, status(s));
    }
    if (p === "/api/system/hybrid/name" && method === "DELETE") {
      s.name = null;
      return json(route, status(s));
    }
    if (p === "/api/system/hybrid/github/link" && method === "POST") {
      return json(route, { state: "hyb_abc123", install_url: "https://github.com/apps/coderhelm/installations/new?state=hyb_abc123" });
    }
    const gh = p.match(/^\/api\/system\/hybrid\/github\/(\d+)$/);
    if (gh) {
      const id = Number(gh[1]);
      if (method === "PUT") s.links = s.links.map((l) => (l.installation_id === id ? { ...l, repositories: (body?.repositories as string[]) ?? [] } : l));
      if (method === "DELETE") s.links = s.links.filter((l) => l.installation_id !== id);
      return json(route, status(s));
    }
    if (p === "/api/system/hybrid/settings" && method === "PUT") {
      if (body?.github_mode) s.mode = body.github_mode as State["mode"];
      // Other apps: one choice. An older gateway reads only the per-tool `apps`.
      const apps = Object.values((body?.apps as Record<string, string> | undefined) ?? {});
      if (!s.olderGateway && body?.apps_mode) s.appsMode = body.apps_mode as State["appsMode"];
      else if (apps.length) s.appsMode = apps.includes("coderhelm") ? "coderhelm" : "private";
      if (body?.sharing) s.sharing = body.sharing as State["sharing"];
      return json(route, status(s));
    }

    // The hosted API's hand-offs.
    if (p === "/hybrid/oauth/callback") {
      if (u.searchParams.get("fail") || (body?.state as string)?.startsWith("plain")) return json(route, { error: "not a hybrid sign-in" }, 404);
      return json(route, { redirect: `${u.origin}/settings/?from=hybrid` });
    }
    if (p === "/hybrid/github/setup") return route.fulfill({ status: 200, contentType: "text/html", body: "<p>handed off</p>" });

    // The normal OAuth finish and the integration pages.
    if (p === "/api/mcp-servers/oauth/callback") return json(route, { server: { id: "srv_1", name: "Example docs", catalog_id: "" }, tools_error: null });
    if (p === "/api/integrations") return json(route, { can_edit: true, migrated: 0, items: [{ id: "github", section: "code", name: "GitHub", does: "", status: "connected", reason: "", action: "none", last_check: "", manage_href: "" }] });
    if (p === "/api/repos") return json(route, { repos: [] });
    if (p === "/api/integrations/jira/check") return json(route, { ready: false, secret_configured: false, configured_repos: { total: 0, enabled: 0 }, enabled_repos: [], jira_events_seen: false, last_jira_event_at: null, jira_event_count: 0, installation_id: null, team_id: "t_1", forge_secret: "" });
    if (p === "/api/integrations/jira/config") return json(route, { default_project: "", trigger_label: "coderhelm", list_projects_url: "", create_ticket_url: "", add_comment_url: "", site_url: "https://example-org.atlassian.net", projects: [] });
    if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: "example-org", installation_id: 1 });
    return json(route, {});
  });
  const puts = () => calls.filter((c) => c.method === "PUT" && c.path === "/api/system/hybrid/settings").map((c) => c.body);
  return { s, calls, puts };
}

test("not registered: the three setups, what CoderHelm sees, then register", async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto("/settings/system/#hybrid");
  const section = page.getByTestId("hybrid-section");
  await expect(section).toHaveAttribute("data-registered", "false");
  await expect(section.getByTestId("hybrid-setups").locator("li[data-setup]")).toHaveCount(3);
  await expect(section.locator('[data-setup="private"]')).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("hybrid-register")).toContainText("It changes nothing in your AWS account");
  await expect(page.getByTestId("hybrid-register")).toContainText("d111test.cloudfront.net");
  // Nothing else to pick until the install is registered.
  await expect(page.getByTestId("hybrid-name")).toHaveCount(0);
  await page.getByTestId("hybrid-register-button").click();
  await expect(section).toHaveAttribute("data-registered", "true");
  expect(calls.some((c) => c.method === "POST" && c.path === "/api/system/hybrid/register")).toBe(true);
  await expect(page.getByTestId("hybrid-registered")).toContainText("ins_abcdefghijklmnopqrstuvwx");
  await expect(page.getByTestId("hybrid-verified")).toContainText("Waiting");
  await expect(section.locator('[data-setup="hybrid"]')).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("hybrid-checks").locator('[data-id="hybrid_relay"]')).toContainText("share the same signing key");
});

test("name: taken, reserved and too short say why; a free one is claimed with its checks; release", async ({ page }) => {
  const { calls } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-name");
  const input = row.getByTestId("hybrid-name-input");
  const state = row.getByTestId("hybrid-name-status");

  await input.fill("taken-name");
  await expect(state).toHaveAttribute("data-code", "taken");
  await expect(state).toContainText("Someone already uses taken-name.coderhelm.com.");
  await expect(row.getByTestId("hybrid-claim")).toBeDisabled();

  await input.fill("coderhelm");
  await expect(state).toHaveAttribute("data-code", "reserved");
  await expect(state).toContainText("kept back by CoderHelm");

  await input.fill("ab");
  await expect(state).toContainText("at least 3 characters");

  await input.fill("Example-Org");
  await expect(state).toHaveAttribute("data-code", "ok");
  await expect(state).toContainText("example-org.coderhelm.com is available.");
  await row.getByTestId("hybrid-claim").click();
  await expect(row).toHaveAttribute("data-claimed", "true");
  expect(calls.find((c) => c.method === "PUT" && c.path === "/api/system/hybrid/name")?.body).toEqual({ name: "example-org" });
  await expect(row.getByTestId("hybrid-hostname")).toHaveText("example-org.coderhelm.com");
  await expect(row.getByTestId("hybrid-name-checks")).toContainText("Certificate for example-org.coderhelm.com");
  await expect(row.getByTestId("hybrid-name-checks")).toContainText("Waiting");

  await row.getByTestId("hybrid-release").click();
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Release the address" }).click();
  await expect(row).toHaveAttribute("data-claimed", "false");
  expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/system/hybrid/name")).toBe(true);
});

test("GitHub: switch to CoderHelm's app, install on GitHub, edit repositories, unlink", async ({ page }) => {
  const { puts, calls, s } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-github");
  await expect(row).toHaveAttribute("data-mode", "own");
  await row.getByRole("radio", { name: /Use CoderHelm's GitHub App \(easiest\)/ }).check();
  await expect(row).toHaveAttribute("data-mode", "hosted");
  expect(puts()).toContainEqual({ github_mode: "hosted" });

  // Read before the click: once the browser is on its way to GitHub the
  // page's address can already be the next one.
  const origin = new URL(page.url()).origin;
  const toGithub = page.waitForRequest((r) => r.url().startsWith("https://github.com/apps/coderhelm/installations/new?state=hyb_abc123"));
  await row.getByTestId("hybrid-github-install").click();
  await toGithub;
  const link = calls.find((c) => c.method === "POST" && c.path === "/api/system/hybrid/github/link");
  expect(link?.body).toEqual({ return_url: `${origin}/settings/system/` });
});

test("GitHub links: repositories are edited and saved, and a link is removed", async ({ page }) => {
  const { calls } = await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 77, account: "example-org", repositories: ["example-org/web"] }] });
  await page.goto("/settings/system/");
  const card = page.getByTestId("hybrid-github-link");
  await expect(card).toContainText("example-org");
  await expect(card).toContainText("1 repository");
  await card.getByRole("textbox", { name: "Add a repository" }).fill("api");
  await card.getByRole("button", { name: "Add" }).click();
  await card.getByRole("button", { name: "Remove example-org/web" }).click();
  await card.getByTestId("hybrid-repos-save").click();
  await expect.poll(() => calls.find((c) => c.method === "PUT" && c.path === "/api/system/hybrid/github/77")?.body).toEqual({ repositories: ["example-org/api"] });
  await card.getByRole("button", { name: "Unlink" }).click();
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Unlink" }).click();
  await expect(page.getByTestId("hybrid-github-link")).toHaveCount(0);
  expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/system/hybrid/github/77")).toBe(true);
});

test("GitHub links: with no repositories chosen, every repository it can push to is shown, counted, and the events line is true", async ({ page }) => {
  const ceiling = ["web", "api", "terraform-infra"];
  const { calls } = await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 77, account: "acme-eng", repositories: [], ceiling }] });
  await page.goto("/settings/system/");
  const card = page.getByTestId("hybrid-github-link");
  await expect(card).toContainText("All 3 repositories");
  await expect(card).not.toContainText("0 repositories");
  await expect(card).not.toContainText("None yet");
  await expect(card).not.toContainText("Only these repositories send events");
  await expect(page.getByTestId("hybrid-repos-events")).toContainText("Every GitHub event from acme-eng reaches this install");
  await expect(page.getByTestId("hybrid-repos-scope")).toContainText("all 3 repositories you could push to in acme-eng");
  for (const r of ceiling) await expect(page.getByTestId("hybrid-repos-all")).toContainText(r);
  // Narrowing it still works, and shows "1 of 3".
  await card.getByRole("textbox", { name: "Add a repository" }).fill("web");
  await card.getByRole("button", { name: "Add" }).click();
  await expect(card).toContainText("1 of 3");
  await card.getByTestId("hybrid-repos-save").click();
  await expect.poll(() => calls.find((c) => c.method === "PUT" && c.path === "/api/system/hybrid/github/77")?.body).toEqual({ repositories: ["acme-eng/web"] });
  await expect(page.getByTestId("hybrid-repos-scope")).toContainText("only in this repository");
});

test("GitHub links: a long list folds after the first twelve", async ({ page }) => {
  const ceiling = Array.from({ length: 20 }, (_, i) => `repo-${i + 1}`);
  await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 77, account: "acme-eng", repositories: [], ceiling }] });
  await page.goto("/settings/system/");
  const all = page.getByTestId("hybrid-repos-all");
  await expect(page.getByTestId("hybrid-github-link")).toContainText("All 20 repositories");
  await expect(all.getByText("repo-20")).toBeHidden();
  await all.getByText("Show 8 more").click();
  await expect(all.getByText("repo-20")).toBeVisible();
});

test("GitHub links: a link from before the push list was recorded says to link it again", async ({ page }) => {
  await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 77, account: "acme-eng", repositories: [] }] });
  await page.goto("/settings/system/");
  const card = page.getByTestId("hybrid-github-link");
  await expect(card).toContainText("Link again");
  await expect(page.getByTestId("hybrid-repos-scope")).toContainText("gets no GitHub token for acme-eng");
  await expect(card).not.toContainText("None yet");
});

for (const [outcome, words, tone] of [
  ["linked", "GitHub is linked.", "success"],
  ["linked_elsewhere", "already linked to another install", "error"],
  ["used_by_hosted_team", "used by a team on CoderHelm's hosted service", "error"],
  ["signin_failed", "didn't confirm who you are", "error"],
  ["no_write_access", "can't push to any repository", "error"],
  ["declined", "you chose Cancel", "error"],
  ["install_off", "verified and active", "error"],
] as const) {
  test(`GitHub sent back ${outcome}: one sentence and the fix, and the address is cleaned`, async ({ page }) => {
    await setup(page, SELF, { registered: true, verified: true, mode: "hosted" });
    await page.goto(`/settings/system/?hybrid_github=${outcome}#hybrid`);
    const box = page.getByTestId("hybrid-github-outcome");
    await expect(box).toHaveAttribute("data-outcome", outcome);
    await expect(box).toContainText(words);
    await expect(box.getByRole(tone === "error" ? "alert" : "status")).toBeVisible();
    await expect(page).not.toHaveURL(/hybrid_github=/);
    await expect(page).toHaveURL(/#hybrid$/);
  });
}

const ALL_TOOLS = { jira: "coderhelm", notion: "coderhelm", confluence: "coderhelm", google_drive: "coderhelm", figma: "coderhelm" };
const ALL_OWN = { jira: "own", notion: "own", confluence: "own", google_drive: "own", figma: "own" };

test("other apps: one choice, CoderHelm's apps by default, for every tool the catalog lists", async ({ page }) => {
  const { puts } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-integrations");
  await expect(row).toHaveAttribute("data-apps-mode", "coderhelm");
  await expect(row.getByRole("button", { name: "Use CoderHelm's apps (easiest)" })).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByRole("button", { name: "Fully private" })).toHaveAttribute("aria-pressed", "false");
  // One choice: no per-tool switches and no per-tool paragraphs.
  await expect(row.getByRole("button")).toHaveCount(2);
  await expect(row).not.toContainText("Through CoderHelm");
  await expect(row).not.toContainText("Stays with you");
  await expect(row.getByTestId("hybrid-apps-line")).toContainText("and for any CoderHelm adds later");
  // The tools come from the gateway's catalog, Figma among them.
  const tools = row.getByTestId("hybrid-apps-tools");
  for (const id of ["jira", "notion", "confluence", "google_drive", "figma"]) {
    await expect(tools.getByTestId(`hybrid-integration-${id}`)).toHaveAttribute("data-uses-coderhelm", "true");
  }
  await expect(tools.getByTestId("hybrid-integration-figma")).toContainText("Figma");
  await expect(row.getByTestId("hybrid-apps-direct")).not.toContainText("Figma");
  await expect(row.getByTestId("hybrid-apps-direct")).toContainText("Slack and Teams notifications");
  await expect(row.getByTestId("hybrid-apps-unavailable")).toContainText("Slack and Teams commands");
  await expect(row.getByTestId("hybrid-apps-included")).toContainText("Sign in with GitHub");
  // GitHub has its own row above, so it isn't listed again.
  await expect(page.getByTestId("hybrid-integration-github")).toHaveCount(0);
  // Showing the default saves nothing.
  expect(puts()).toEqual([]);
});

test("other apps: a new hosted entry is on with nothing to choose", async ({ page }) => {
  // A release adds an app to the catalog: the page lists it under the same choice.
  const { puts } = await setup(page, SELF, { registered: true, verified: true, added: [{ id: "new_tool", name: "New tool" }] });
  await page.goto("/settings/system/");
  const tool = page.getByTestId("hybrid-apps-tools").getByTestId("hybrid-integration-new_tool");
  await expect(tool).toContainText("New tool");
  await expect(tool).toHaveAttribute("data-uses-coderhelm", "true");
  await expect(page.getByTestId("hybrid-integrations").getByRole("button")).toHaveCount(2);
  expect(puts()).toEqual([]);
});

test("other apps: fully private sends one choice (and the per-tool copy for an older gateway)", async ({ page }) => {
  const { puts } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-integrations");
  await row.getByRole("button", { name: "Fully private" }).click();
  await expect.poll(() => puts().at(-1)).toEqual({ apps_mode: "private", apps: ALL_OWN });
  await expect(row).toHaveAttribute("data-apps-mode", "private");
  await expect(row.getByTestId("hybrid-apps-line")).toContainText("No sign-in or tool traffic goes through CoderHelm");
  await expect(row.getByTestId("hybrid-integration-notion")).toHaveAttribute("data-uses-coderhelm", "false");
  await row.getByRole("button", { name: "Use CoderHelm's apps (easiest)" }).click();
  await expect.poll(() => puts().at(-1)).toEqual({ apps_mode: "coderhelm", apps: ALL_TOOLS });
  await expect(row).toHaveAttribute("data-apps-mode", "coderhelm");
});

test("other apps: an older gateway (no apps_mode) still shows and takes the choice", async ({ page }) => {
  const { puts } = await setup(page, SELF, { registered: true, verified: true, olderGateway: true, appsMode: "private" });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-integrations");
  await expect(row).toHaveAttribute("data-apps-mode", "private");
  await row.getByRole("button", { name: "Use CoderHelm's apps (easiest)" }).click();
  await expect.poll(() => puts().at(-1)).toEqual({ apps_mode: "coderhelm", apps: ALL_TOOLS });
  await expect(row).toHaveAttribute("data-apps-mode", "coderhelm");
});

test("other apps: a tool with its own app keeps it, and one CoderHelm can't offer yet says so", async ({ page }) => {
  await setup(page, SELF, { registered: true, verified: true, driveOffered: false, ownApps: new Set(["notion"]) });
  await page.goto("/settings/system/");
  const tools = page.getByTestId("hybrid-apps-tools");
  await expect(tools.getByTestId("hybrid-integration-notion")).toContainText("Notion, your own app");
  await expect(tools.getByTestId("hybrid-integration-notion")).toHaveAttribute("data-uses-coderhelm", "false");
  await expect(tools.getByTestId("hybrid-integration-google_drive")).toContainText("Google Drive, not ready yet");
  await expect(tools.getByTestId("hybrid-integration-confluence")).toHaveAttribute("data-uses-coderhelm", "true");
});

test("sharing with support: off by default, exactly what is sent, payloads only when asked", async ({ page }) => {
  const { puts } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const row = page.getByTestId("hybrid-sharing");
  await expect(row).toHaveAttribute("data-enabled", "false");
  await expect(row).toContainText("Never headers");
  await expect(row).toContainText("source, event type, status, reason code, attempts and timings");
  await expect(row.getByTestId("hybrid-payloads-switch")).toHaveCount(0);
  await row.getByRole("switch", { name: "Share failed deliveries with CoderHelm support" }).click();
  await expect(row).toHaveAttribute("data-enabled", "true");
  expect(puts().at(-1)).toEqual({ sharing: { enabled: true, payloads: false } });
  await row.getByRole("switch", { name: "Include payload previews" }).click();
  await expect.poll(() => puts().at(-1)).toEqual({ sharing: { enabled: true, payloads: true } });
  await row.getByRole("switch", { name: "Share failed deliveries with CoderHelm support" }).click();
  await expect.poll(() => puts().at(-1)).toEqual({ sharing: { enabled: false, payloads: false } });
});

test("check again asks for the deep checks", async ({ page }) => {
  const { calls } = await setup(page, SELF, { registered: true });
  await page.goto("/settings/system/");
  await expect(page.getByTestId("hybrid-checks")).toContainText("1 needs a fix.");
  await expect(page.getByTestId("hybrid-checks").locator('[data-id="hybrid_relay"]')).toHaveAttribute("data-status", "fail");
  const before = calls.filter((c) => c.path === "/api/system/hybrid?deep=1").length;
  await page.getByTestId("hybrid-recheck").click();
  await expect.poll(() => calls.filter((c) => c.path === "/api/system/hybrid?deep=1").length).toBe(before + 1);
});

test("leave hybrid asks first, then goes back to fully private", async ({ page }) => {
  const { calls } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  await page.getByTestId("hybrid-leave").click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("stop working until you set up your own app");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/system/hybrid")).toBe(false);
  await page.getByTestId("hybrid-leave").click();
  await dialog.getByRole("button", { name: "Leave hybrid" }).click();
  await expect(page.getByTestId("hybrid-section")).toHaveAttribute("data-registered", "false");
  expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/system/hybrid")).toBe(true);
});

test("domain: a CoderHelm address is the third choice and leads to the name picker", async ({ page }) => {
  await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/system/");
  const choices = page.getByTestId("address-choices");
  await expect(choices.locator("[data-choice]")).toHaveCount(3);
  await expect(choices.locator('[data-choice="aws"]')).toContainText("d111test.cloudfront.net");
  await choices.getByTestId("address-choose-coderhelm").click();
  await expect(page.getByTestId("hybrid-name-input")).toBeFocused();
  await expect(page).toHaveURL(/#hybrid-name$/);
  // The own-domain form is still there.
  await expect(page.getByTestId("domain-input")).toBeVisible();
});

test("integration pages: GitHub keeps its own choice; other tools say which app and link to the one choice", async ({ page }) => {
  const { puts } = await setup(page, SELF, { registered: true, verified: true });
  await page.goto("/settings/integrations/github/");
  const choice = page.getByTestId("hybrid-app-choice");
  await expect(choice).toHaveAttribute("data-state", "own");
  await choice.getByRole("button", { name: "Use CoderHelm's app (easiest)" }).click();
  await expect(choice).toHaveAttribute("data-state", "coderhelm");
  expect(puts().at(-1)).toEqual({ github_mode: "hosted" });

  await page.goto("/settings/integrations/jira/");
  // Jira follows the install's one choice: nothing about it on Jira's own page.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("hybrid-app-choice")).toHaveCount(0);
  expect(puts()).toHaveLength(1);
});

test("integration pages before registering point to Settings, System, Hybrid", async ({ page }) => {
  await setup(page, SELF);
  await page.goto("/settings/integrations/github/");
  const choice = page.getByTestId("hybrid-app-choice");
  await expect(choice).toHaveAttribute("data-state", "unregistered");
  await expect(choice.getByRole("link", { name: /Settings, Version and updates, Hybrid/ })).toHaveAttribute("href", /\/settings\/system\/?#hybrid$/);
});

test("the hosted service shows no app choice", async ({ page }) => {
  const { calls } = await setup(page, {});
  await page.goto("/settings/integrations/github/");
  await expect(page.getByRole("heading", { name: "GitHub", level: 1 })).toBeVisible();
  await expect(page.getByTestId("hybrid-app-choice")).toHaveCount(0);
  expect(calls.some((c) => c.path.startsWith("/api/system/hybrid"))).toBe(false);
});

// ── The hosted dashboard's hand-offs ────────────────────────────────

test("hosted: GitHub's setup page with a hyb_ state goes to the hosted API, never the team link", async ({ page }) => {
  const { calls } = await setup(page, {});
  const handed = page.waitForRequest((r) => new URL(r.url()).pathname === "/hybrid/github/setup");
  await page.goto("/settings/github/?installation_id=123&setup_action=install&state=hyb_xyz");
  const req = await handed;
  const q = new URL(req.url()).searchParams;
  expect(Object.fromEntries(q)).toEqual({ installation_id: "123", state: "hyb_xyz", setup_action: "install" });
  expect(calls.some((c) => c.path.startsWith("/api/github/link-installation"))).toBe(false);
});

test("hosted: an OAuth callback that belongs to an install is passed on to it", async ({ page }) => {
  const { calls } = await setup(page, {});
  await page.goto("/settings/integrations/mcp-callback/?code=c1&state=hyb_s1&iss=https%3A%2F%2Fauth.example.com");
  await expect(page).toHaveURL(/\/settings\/\?from=hybrid$/);
  const post = calls.find((c) => c.path === "/hybrid/oauth/callback");
  expect(post?.body).toEqual({ code: "c1", state: "hyb_s1", error: null, error_description: null, iss: "https://auth.example.com" });
  expect(calls.some((c) => c.path === "/api/mcp-servers/oauth/callback")).toBe(false);
});

test("hosted: any other OAuth callback (404 from the hand-off) finishes as before", async ({ page }) => {
  const { calls } = await setup(page, {});
  await page.goto("/settings/integrations/mcp-callback/?code=c2&state=plain_s2");
  await expect.poll(() => calls.some((c) => c.path === "/api/mcp-servers/oauth/callback")).toBe(true);
  expect(calls.find((c) => c.path === "/api/mcp-servers/oauth/callback")?.body).toEqual({ state: "plain_s2", code: "c2" });
  await expect(page).toHaveURL(/\/settings\/integrations\/#integration-mcp:srv_1$/);
  expect(calls.filter((c) => c.path === "/hybrid/oauth/callback")).toHaveLength(1);
});

for (const [label, viewport] of [["1440", { width: 1440, height: 1000 }], ["390", { width: 390, height: 844 }]] as const) {
  test(`linking refusals read plainly and fit at ${label}, and the install step names the Link confirmation`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await setup(page, SELF, { registered: true, verified: true, mode: "hosted" });
    await page.goto("/settings/system/#hybrid");
    await expect(page.getByTestId("hybrid-github")).toContainText("press Link");
    await expect(page.getByTestId("hybrid-github")).toContainText("only the repositories you can push to");
    for (const [outcome, title, fix] of [
      ["no_write_access", "can't push to any repository in that installation", "get write access on GitHub"],
      ["declined", "you chose Cancel on CoderHelm's confirmation page", "choose Link"],
      ["install_off", "verified and active, so nothing was linked", "Press Check again"],
    ] as const) {
      await page.goto(`/settings/system/?hybrid_github=${outcome}#hybrid`);
      const box = page.getByTestId("hybrid-github-outcome");
      await expect(box).toHaveAttribute("data-outcome", outcome);
      await expect(box).toContainText(title);
      await expect(box).toContainText(fix);
      expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

test("on a phone the Hybrid section fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 77, account: "example-org", repositories: ["example-org/web", "example-org/api"], ceiling: ["web", "api", "docs"] }], name: { name: "example-org", hostname: "example-org.coderhelm.com", code: "ok" } });
  await page.goto("/settings/system/#hybrid");
  await expect(page.getByTestId("hybrid-section")).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
});

// Screenshots for review: E2E_SHOTS_DIR=… npx playwright test hybrid -g screenshots
for (const [label, viewport] of [["1440", { width: 1440, height: 1000 }], ["390", { width: 390, height: 844 }]] as const) {
  test.describe(`screenshots at ${label}`, () => {
    test.use({ viewport });
    test(`hybrid screenshots ${label}`, async ({ page }) => {
      await setup(page, SELF, {
        registered: true, verified: true, mode: "hosted",
        links: [{ installation_id: 77, account: "example-org", repositories: ["example-org/web", "example-org/api"], ceiling: ["web", "api", "docs"] }],
        name: { name: "example-org", hostname: "example-org.coderhelm.com", code: "ok" },
      });
      await page.goto("/settings/system/");
      await expect(page.getByTestId("hybrid-section")).toBeVisible();
      fs.mkdirSync(SHOTS_DIR, { recursive: true });
      // The top bar sticks; let it scroll away so it isn't drawn over the section.
      await page.addStyleTag({ content: ".sticky{position:static!important}" });
      const section = page.locator("#hybrid");
      await section.screenshot({ path: path.join(SHOTS_DIR, `hybrid-registered-${label}.png`) });
      await page.locator("#domain").screenshot({ path: path.join(SHOTS_DIR, `domain-choices-${label}.png`) });
    });
    test(`hybrid unregistered screenshot ${label}`, async ({ page }) => {
      await setup(page, SELF);
      await page.goto("/settings/system/");
      await expect(page.getByTestId("hybrid-register")).toBeVisible();
      await page.addStyleTag({ content: ".sticky{position:static!important}" });
      fs.mkdirSync(SHOTS_DIR, { recursive: true });
      await page.locator("#hybrid").screenshot({ path: path.join(SHOTS_DIR, `hybrid-unregistered-${label}.png`) });
    });
  });
}


// ── Settings, System, Uninstall ─────────────────────────────────────────

test("uninstall: a link to the guided uninstall with this install filled in, never a choice to delete", async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto("/settings/system/");
  const section = page.getByTestId("uninstall-section");
  await expect(section).toContainText("coderhelm-acme in eu-west-1");
  await expect(section).toContainText("7-day minimum");
  await expect(page.getByTestId("uninstall-hybrid")).toHaveCount(0);
  const href = await page.getByTestId("uninstall-link").getAttribute("href");
  expect(href).toBe("https://docs.coderhelm.com/self-host/uninstall/?stage=acme&region=eu-west-1");
  expect(href).not.toMatch(/mode|everything|confirm/);
  expect(await page.getByTestId("uninstall-link").evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");
  // Opening the guide deletes nothing here.
  expect(calls.some((c) => c.method === "DELETE")).toBe(false);
});

test("uninstall: keep the data or delete everything, chosen here, deleted only with the stack", async ({ page }) => {
  const { calls } = await setup(page, SELF, { uninstall: { delete_data: false, changed_by: null, changed_at: null } });
  await page.goto("/settings/system/");
  await expect(page.getByTestId("uninstall-data-off")).toContainText("Keep my data");
  await page.getByTestId("uninstall-data-ask").click();
  const go = page.getByTestId("uninstall-data-delete");
  await expect(go).toBeDisabled();
  await page.getByTestId("uninstall-confirm").fill("acm");
  await expect(go).toBeDisabled();
  await page.getByTestId("uninstall-confirm").fill("acme");
  expect(await go.evaluate((e) => getComputedStyle(e).cursor)).toBe("pointer");
  await go.click();
  await expect(page.getByTestId("uninstall-data-on")).toContainText("Nothing is deleted until the stack is");
  await expect(page.getByTestId("uninstall-data-on")).toContainText("admin@example.org");
  expect(calls.filter((c) => c.path === "/api/system/uninstall-mode").map((c) => c.body)).toEqual([{ delete_data: true, confirm: "acme" }]);
  await page.getByTestId("uninstall-data-keep").click();
  await expect(page.getByTestId("uninstall-data-off")).toBeVisible();
  expect(calls.filter((c) => c.path === "/api/system/uninstall-mode").at(-1)?.body).toEqual({ delete_data: false, confirm: "" });
  // Nothing is deleted from here.
  expect(calls.some((c) => c.method === "DELETE")).toBe(false);
});

test("uninstall: an install without the switch (an older release) shows no choice", async ({ page }) => {
  await setup(page);
  await page.goto("/settings/system/");
  await expect(page.getByTestId("uninstall-section")).toContainText("KeepDataOnDelete");
  await expect(page.getByTestId("uninstall-data")).toHaveCount(0);
});

test("uninstall, hybrid: a plain warning that the forwarded GitHub installations and Jira site go back to CoderHelm hosted", async ({ page }) => {
  await setup(page, SELF, { registered: true, verified: true, mode: "hosted", links: [{ installation_id: 1, account: "example-org", repositories: [] }, { installation_id: 2, account: "example-two", repositories: [] }] });
  await page.goto("/settings/system/");
  await expect(page.getByTestId("uninstall-hybrid")).toContainText("2 GitHub installations");
  await expect(page.getByTestId("uninstall-hybrid")).toContainText("back to CoderHelm hosted");
  await expect(page.getByTestId("uninstall-link")).toHaveAttribute("href", "https://docs.coderhelm.com/self-host/uninstall/?stage=acme&region=eu-west-1");
  if (process.env.E2E_SHOTS_DIR) await page.getByTestId("uninstall-section").screenshot({ path: path.join(SHOTS_DIR, "system-uninstall.png") });
});

// ── The CoderHelm address card: one state, from the latest check ─────────

const ADDR = { name: "example-org", hostname: "example-org.coderhelm.com", code: "ok" };
const LIVE = { id: "hybrid_name", status: "pass", code: "ok", title: "example-org.coderhelm.com is live", fix: null };
const PARKED_NOTE = {
  id: "hybrid_name_parked",
  status: "fail",
  code: "origin_gone",
  title: "The CloudFront address this name pointed at stopped answering as this install, so CoderHelm put the address back on its holding page. Settings, System, Domain sets it up again.",
  fix: "Open Settings, System, Domain and press Try again. If the install moved to a new CloudFront address, set the name up again there.",
};
const CARD_SHOTS = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots", "domain-card");

async function cardShot(page: Page, name: string) {
  fs.mkdirSync(CARD_SHOTS, { recursive: true });
  for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const row = page.getByTestId("hybrid-name");
    await row.scrollIntoViewIfNeeded();
    // No sideways scroll at phone width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await row.screenshot({ path: path.join(CARD_SHOTS, `${name}-${w}.png`) });
  }
}

async function oneState(page: Page) {
  const row = page.getByTestId("hybrid-name");
  const lines = row.getByTestId("hybrid-name-checks").getByTestId("hybrid-check");
  await expect(lines).toHaveCount(1);
  // Never live and needing a fix at once, in the card or in the checks below it.
  for (const where of [row, page.getByTestId("hybrid-checks")]) {
    const text = (await where.innerText()).toLowerCase();
    expect(text.includes("passed") && text.includes("needs a fix") && text.includes("coderhelm.com is live") && text.includes("holding page")).toBe(false);
  }
  return lines.first();
}

test("address card: a live address with a stale parked note from an older gateway shows only that it is live", async ({ page }) => {
  await setup(page, SELF, {
    registered: true, verified: true, name: ADDR,
    nameChecks: [LIVE, PARKED_NOTE],
    nameWatch: { state: "parked", checked_at: "2026-11-11T15:45:00Z", parked: true, parked_code: "origin_gone", parked_reason: PARKED_NOTE.title, parked_at: "2026-11-11T15:45:00Z" },
  });
  await page.goto("/settings/system/");
  const line = await oneState(page);
  await expect(line).toHaveAttribute("data-status", "pass");
  await expect(line).toContainText("example-org.coderhelm.com is live");
  await expect(page.getByTestId("hybrid-name")).not.toContainText("holding page");
  await expect(page.getByTestId("hybrid-checks")).not.toContainText("holding page");
  await expect(page.getByTestId("hybrid-checks").locator('[data-status="fail"]')).toHaveCount(0);
  await cardShot(page, "live-stale-note-hidden");
});

test("address card: recovered shows live, with when it recovered as a quiet history line", async ({ page }) => {
  const recovered = new Date(Date.now() - 3 * 3600_000).toISOString();
  await setup(page, SELF, {
    registered: true, verified: true, name: ADDR,
    nameChecks: [LIVE],
    nameWatch: { state: "ok", checked_at: new Date().toISOString(), parked: false, parked_code: null, parked_reason: null, parked_at: null, recovered_at: recovered, recovered_code: "origin_gone", last_parked_at: recovered },
  });
  await page.goto("/settings/system/");
  const line = await oneState(page);
  await expect(line).toHaveAttribute("data-status", "pass");
  await expect(page.getByTestId("hybrid-name-history")).toContainText("Recovered at");
  await expect(page.getByTestId("hybrid-name-history")).toContainText("moved it back by itself");
  await cardShot(page, "recovered-history");
});

test("address card: a parked address that doesn't answer shows one line that needs a fix", async ({ page }) => {
  await setup(page, SELF, {
    registered: true, verified: true, name: ADDR,
    nameChecks: [{ ...PARKED_NOTE, id: "hybrid_name" }],
    nameWatch: { state: "parked", checked_at: "2026-11-11T15:45:00Z", parked: true, parked_code: "origin_gone", parked_reason: PARKED_NOTE.title, parked_at: "2026-11-11T15:45:00Z" },
  });
  await page.goto("/settings/system/");
  const line = await oneState(page);
  await expect(line).toHaveAttribute("data-status", "fail");
  await expect(line).toContainText("holding page");
  await expect(line).toContainText("How to fix");
  await expect(page.getByTestId("hybrid-name-history")).toHaveCount(0);
  await cardShot(page, "parked-one-line");
});

test("address card: offers your own domain plainly, with its docs", async ({ page }) => {
  await setup(page, SELF, { registered: true, verified: true, name: ADDR, nameChecks: [LIVE] });
  await page.goto("/settings/system/");
  const own = page.getByTestId("hybrid-own-domain");
  await expect(own.getByTestId("hybrid-own-domain-link")).toHaveText("Use your own domain");
  await expect(own.getByTestId("hybrid-own-domain-link")).toHaveAttribute("href", /\/settings\/system\/?#domain$/);
  await expect(own.getByRole("link", { name: /How it works/ })).toHaveAttribute("href", "https://docs.coderhelm.com/self-host/domains/");
});
