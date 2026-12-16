import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The states the Plugins pages (Plugins, Review, Audit log) can be in, each
// said truthfully: on, off (with who can turn it on), no permission (naming
// it and who gives it), and a read that failed (a retry, never "off"). The
// audit log is the team's whole log, so it opens whatever the plugins flag.
// Every API call is answered here with invented data.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "plugins-gate-shots");
const NOW = new Date().toISOString();
const TABS = ["/plugins", "/plugins/review", "/audit"] as const;

interface Backend {
  role: string;
  capabilities?: string[];
  /** The team's flag as the server stores it. */
  flag: boolean;
  selfHosted: boolean;
  canToggle: boolean;
  /** `/api/me` fails. */
  meFails: boolean;
  /** `/api/me` answers but says off (a read that failed on the server). */
  meSaysOff: boolean;
  /** `GET /api/plugins/flag` fails this many more times. */
  flagFails: number;
  /** `GET /api/audit` fails this many more times. */
  auditFails: number;
  puts: unknown[];
}

const PERMISSIONS = {
  roles: [],
  capabilities: [
    { key: "plugins.view", label: "See installed plugins, their runs, drafts and approvals", short_label: "See plugins", min_role: "viewer" },
    { key: "plugins.audit", label: "Read the audit log", short_label: "Read the audit log", min_role: "admin" },
  ],
  your_role: "member",
  grantable_roles: [],
  manageable_roles: [],
};

const EVENTS = [
  { id: "01jz0000000000000000000003", at: NOW, actor: "runner:studio-mac", actor_kind: "system", action: "local_run_finished", result: "ok", detail: "A run finished on the machine." },
  { id: "01jz0000000000000000000002", at: NOW, actor: "runner:studio-mac", actor_kind: "system", action: "runner_registered", result: "ok", detail: "studio-mac connected." },
  { id: "01jz0000000000000000000001", at: NOW, actor: "admin@example.com", actor_kind: "person", action: "setup.applied", result: "ok", detail: "Setup run." },
];

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { role: "admin", flag: true, selfHosted: false, canToggle: false, meFails: false, meSaysOff: false, flagFails: 0, auditFails: 0, puts: [], ...init };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    if (p === "/api/me") {
      if (db.meFails) return json(route, { error: "Service unavailable" }, 503);
      return json(route, {
        user_id: "u_1", team_id: "t_1", github_login: null, email: "admin@example.com", avatar_url: "", role: db.role, capabilities: db.capabilities,
        flags: { plugins: db.flag && !db.meSaysOff },
      });
    }
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/users/permissions") return json(route, PERMISSIONS);
    if (p === "/api/plugins/flag" && method === "GET") {
      if (db.flagFails > 0) {
        db.flagFails -= 1;
        return json(route, { error: "Couldn't check whether plugins are on for this team. Try again.", code: "store" }, 500);
      }
      return json(route, { enabled: db.flag, can_toggle: db.canToggle, self_hosted: db.selfHosted });
    }
    if (p === "/api/plugins/flag" && method === "PUT") {
      const body = JSON.parse(req.postData() || "{}");
      db.puts.push(body);
      db.flag = !!body.enabled;
      return json(route, { enabled: db.flag, can_toggle: true });
    }
    // The audit log answers whatever the flag, for whoever holds its permission.
    if (p === "/api/audit") {
      if (db.auditFails > 0) {
        db.auditFails -= 1;
        return json(route, { error: "Couldn't read the audit log. Try again.", code: "store" }, 500);
      }
      return json(route, { events: EVENTS, next: null });
    }
    if (!db.flag && p.startsWith("/api/plugins/")) return json(route, { error: "Plugins are off for this team.", code: "flag_off" }, 403);
    if (p === "/api/plugins/installed") return json(route, { plugins: [] });
    if (p === "/api/plugins/available") return json(route, { plugins: [] });
    if (p === "/api/plugins/sources") return json(route, { sources: [] });
    if (p === "/api/plugins/settings") return json(route, { autonomy_cap: "write", admins: 2, slack_team_id: "", slack_signing_secret_set: false, teams_webhook_set: false });
    if (p === "/api/plugins/drafts") return json(route, { drafts: [] });
    if (method === "GET") return json(route, {});
    return json(route, { error: `Not mocked: ${method} ${p}` }, 404);
  });
  return db;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}

test.describe.configure({ mode: "parallel" });

test("on: every tab opens, with the Plugins tabs above it", async ({ page }) => {
  await mockApi(page);
  for (const tab of TABS) {
    await page.goto(tab);
    const tabs = page.getByRole("navigation", { name: "Plugins pages" });
    await expect(tabs.getByRole("link", { name: "Audit log" })).toBeVisible();
    await expect(page.getByTestId("plugins-off")).toHaveCount(0);
    await expect(page.getByTestId("plugins-flag-error")).toHaveCount(0);
  }
  await expect(page.getByTestId("audit-event")).toHaveCount(3);
});

test("on, though /api/me said off: the flag's own route decides, so nothing says off", async ({ page }) => {
  await mockApi(page, { meSaysOff: true });
  await page.goto("/plugins/review");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
});

test("off on the hosted service: Plugins and Review say who turns it on; the audit log still opens", async ({ page }) => {
  await mockApi(page, { flag: false });
  for (const tab of ["/plugins", "/plugins/review"]) {
    await page.goto(tab);
    const off = page.getByTestId("plugins-off");
    await expect(off).toContainText("Plugins are off for this team");
    await expect(off).toContainText("CoderHelm support turns plugins on");
    await expect(off).not.toContainText("team by team");
    await expect(page.getByTestId("plugins-turn-on")).toHaveCount(0);
  }
  await shot(page, "off-hosted");
  await page.goto("/audit");
  await expect(page.getByTestId("audit-event")).toHaveCount(3);
  await expect(page.getByTestId("audit-event").first()).toContainText("Local run finished");
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  // The menu has no Plugins entry while they're off, so no Plugins tabs either.
  await expect(page.getByRole("navigation", { name: "Plugins pages" })).toHaveCount(0);
  await shot(page, "audit-with-plugins-off");
});

test("off on a self-hosted install: its owner turns plugins on from the page", async ({ page }) => {
  const db = await mockApi(page, { flag: false, selfHosted: true, canToggle: true, role: "owner" });
  await page.goto("/plugins");
  const off = page.getByTestId("plugins-off");
  await expect(off).toContainText("Plugins are off for this organization");
  await shot(page, "off-self-hosted-owner");
  await page.getByTestId("plugins-turn-on").click();
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Plugins", exact: true })).toBeVisible();
  expect(db.puts).toEqual([{ enabled: true }]);
});

test("off on a self-hosted install, for someone who can't switch it: says who can", async ({ page }) => {
  await mockApi(page, { flag: false, selfHosted: true, canToggle: false, role: "member" });
  await page.goto("/plugins/review");
  await expect(page.getByTestId("plugins-off")).toContainText("The owner of this CoderHelm install can turn them on");
  await expect(page.getByTestId("plugins-turn-on")).toHaveCount(0);
});

test("no permission: the audit log names the permission and who can give it", async ({ page }) => {
  await mockApi(page, { role: "member" });
  await page.goto("/audit");
  const denied = page.getByTestId("role-denied");
  await expect(denied).toContainText("This page needs a different role");
  await expect(page.getByTestId("needed-permission")).toHaveText("Read the audit log");
  await expect(denied).toContainText("An owner or admin can give it to you with a custom role");
  await expect(denied.getByRole("link", { name: "Settings, Members and roles" })).toHaveAttribute("href", /\/settings\/team/);
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  await shot(page, "audit-no-permission");
});

test("no permission: a custom role without See plugins is told so on Plugins and Review", async ({ page }) => {
  await mockApi(page, { role: "member", capabilities: ["view", "view_team", "own_account"] });
  for (const tab of ["/plugins", "/plugins/review"]) {
    await page.goto(tab);
    await expect(page.getByTestId("needed-permission")).toHaveText("See plugins");
    await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  }
});

test("read failed: Plugins offers a retry and never says off; the retry recovers", async ({ page }) => {
  // `/api/me` couldn't read the flag (it says off), and the flag's own route
  // fails until the server is back.
  const db = await mockApi(page, { meSaysOff: true, flagFails: 1000 });
  await page.goto("/plugins");
  const err = page.getByTestId("plugins-flag-error");
  await expect(err).toContainText("We couldn't check whether plugins are on");
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  await shot(page, "flag-read-failed");
  db.flagFails = 0;
  await err.getByRole("button", { name: /try again/i }).click();
  await expect(page.getByTestId("plugins-flag-error")).toHaveCount(0);
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Plugins pages" }).getByRole("link", { name: "Review" })).toBeVisible();
});

test("read failed on Review: a retry, never off", async ({ page }) => {
  await mockApi(page, { meSaysOff: true, flagFails: 99 });
  await page.goto("/plugins/review");
  await expect(page.getByTestId("plugins-flag-error")).toBeVisible();
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
});

test("read failed on the audit log: a retry, never off, and the retry shows the log", async ({ page }) => {
  const db = await mockApi(page, { flag: false, auditFails: 1000 });
  await page.goto("/audit");
  const err = page.getByTestId("list-error");
  await expect(err).toContainText("We couldn't load the audit log");
  await expect(page.getByTestId("plugins-off")).toHaveCount(0);
  db.auditFails = 0;
  await err.getByRole("button", { name: /try again/i }).click();
  await expect(page.getByTestId("audit-event")).toHaveCount(3);
});
