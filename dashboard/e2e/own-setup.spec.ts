import { test, expect, type Page } from "@playwright/test";
import { iso, machine, LINUX, me, mockLocal, policy, progress, runDetail, runLocal } from "./local-runs-mock";

// The local self-review before upload (the run page's "Local review" panel)
// and "Use my setup" (the person's per-item switches, the admin's "People's
// own setup", and the run page's "From Dana's setup" card), with the API
// mocked. Invented data: team acme, Dana Ortiz, ACME-412 in acme/web.
// With SETUP_SHOTS_DIR set, each screen is also saved at 1440 wide.

const SHOTS = process.env.SETUP_SHOTS_DIR;

const REVIEW = {
  findings: [
    { id: "f1", file: "web/src/cart/restore.ts", line: 12, severity: "medium", text: "Restored carts keep their gift note", fixed: true },
    { id: "f2", file: "web/src/cart/restore.ts", line: 31, severity: "medium", text: "restore.ts reads the cart twice in a loop", why_left: "outside the ticket" },
    { id: "f3", file: "web/src/cart/SaveForLater.test.tsx", line: 0, severity: "low", text: "No test for an expired saved cart" },
  ],
  fixed: ["f1"],
  tokens: 4100,
};

const USED = {
  skills: [{ name: "acme-migrations", sha256: "0123456789abcdef" }],
  agents: [],
  mcp: [{ server: "postgres-dev", tools: [{ name: "query", calls: 6 }] }],
  private_hosts: [],
  claude_md: false,
  auto_memory: false,
  toolchain_install: false,
  dropped: [{ item: "linear", why: "it needed a sign in; the run went on without it" }],
};

const INVENTORY = {
  skills: [
    { id: "user:acme-migrations", name: "acme-migrations", source: "~/.claude/skills", description: "read and run its steps", has_scripts: true },
    { id: "plugin:acme-tools:frontend-review", name: "frontend-review", source: "Plugin skill · acme-tools 2.3.0" },
    { id: "user:quick-shell", name: "quick-shell", source: "~/.claude/skills", refused: "it runs shell commands when it loads" },
  ],
  agents: [{ id: "user:db-explainer", name: "db-explainer", source: "~/.claude/agents" }],
  mcp: [
    { name: "postgres-dev", place: "local", tools: [{ name: "query", read_only: true }, { name: "describe_table", read_only: true }, { name: "execute", read_only: false }, { name: "drop_table", read_only: false }, { name: "vacuum", read_only: false }] },
    { name: "linear", place: "remote", tools: [], needs_login: true },
    { name: "filesystem", place: "local", tools: [{ name: "write_file", read_only: false }] },
  ],
  claude_md_lines: 42,
  memory: false,
  toolchains: ["node 22 from mise", "pnpm", "go 1.24", "uv"],
  mise: true,
};

const OWN_SETUP = { on: true, kinds: ["skills", "agents", "mcp", "claude_md", "toolchains"], mcp_servers: ["postgres-dev", "sentry", "linear"], private_hosts: ["*.dev.acme.internal"] };

function evidence(items: Record<string, unknown>[]) {
  return [{ round: 1, items: items.map((item) => ({ item: { produced_by: "runner", ...item }, trust: "recorded_by_runner", received_at: iso(1), content_sha256: "x" })) }];
}

async function openRun(page: Page, items: Record<string, unknown>[]) {
  const db = await mockLocal(page, {
    local: runLocal({ state: "pushed", progress: progress(5, null, 9), trust: "verified_on_coderhelm", evidence: evidence(items) }),
    run: runDetail({ status: "completed", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" }),
  });
  await page.goto("/runs/detail?id=run_412");
  return db;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test.describe("the local review on the run page", () => {
  test("shows each note, fixed or left and why, and says it is advisory", async ({ page }) => {
    await openRun(page, [{ kind: "local_review", id: "ev_lr1", local_review: REVIEW }, { kind: "setup_used", id: "ev_su1", setup_used: USED }]);
    const panel = page.getByTestId("local-review");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Local review, on Dana's MacBook" })).toBeVisible();
    await expect(page.getByTestId("local-review-meta")).toHaveText("3 notes · 4k tokens on Dana’s plan");
    const notes = panel.getByTestId("local-review-note");
    await expect(notes).toHaveCount(3);
    await expect(notes.nth(0)).toHaveAttribute("data-fixed", "true");
    await expect(notes.nth(0)).toContainText("Fixed by the run");
    await expect(notes.nth(1)).toContainText("web/src/cart/restore.ts:31 · Medium · Claude left it: outside the ticket");
    await expect(notes.nth(2)).toContainText("Low");
    await expect(panel).toContainText("Advisory. It never approves or blocks");
    // Tokens, never money.
    await expect(panel).not.toContainText("$");

    const side = page.getByTestId("local-side-setup");
    await expect(side.getByRole("heading", { name: "From Dana’s setup" })).toBeVisible();
    await expect(side).toContainText("Skill: acme-migrations");
    await expect(side).toContainText("postgres-dev MCP, read only");
    await expect(side).toContainText("query 6 times");
    await expect(page.getByTestId("local-side-setup-dropped")).toContainText("linear: it needed a sign in; the run went on without it");
    await expect(side).toContainText("The cloud and the reviewer don’t have these.");
    await shot(page, "v2-r07-local-review");
  });

  test("a run without a local review shows no panel", async ({ page }) => {
    await openRun(page, []);
    await expect(page.getByTestId("local-headline")).toBeVisible();
    await expect(page.getByTestId("local-review")).toHaveCount(0);
    await expect(page.getByTestId("local-side-setup")).toHaveCount(0);
  });
});

test.describe("Use my setup, for the person", () => {
  async function open(page: Page, over: { policy?: Record<string, unknown>; setup?: unknown; settings?: Record<string, unknown> } = {}) {
    const m = machine({ setup: over.setup === undefined ? INVENTORY : over.setup });
    const base = me();
    const db = await mockLocal(page, {
      me: me({ machines: [m, LINUX], settings: { ...(base.settings as object), local_review: true, setup: { dev_mac: { "acme/web": { skills: ["user:acme-migrations"], mcp: [{ server: "postgres-dev", tools: ["query", "describe_table"] }], toolchain_install: true } } }, ...(over.settings ?? {}) } }),
      policy: policy({ local_review: true, own_setup: OWN_SETUP, ...(over.policy ?? {}) }),
    });
    await page.goto("/machine/settings?id=dev_mac");
    await expect(page.getByTestId("own-setup")).toBeVisible();
    return db;
  }

  const lastSettings = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
    db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").at(-1)?.body as Record<string, any>;

  test("per item, per repo, per machine switches save the person's picks", async ({ page }) => {
    const db = await open(page);
    const section = page.getByTestId("own-setup");
    await expect(section).toContainText("Off until you turn each one on. Only for acme/web on this Mac.");
    const skills = section.getByTestId("own-skill");
    await expect(skills.nth(0).getByRole("switch")).toBeChecked();
    await expect(skills.nth(1).getByRole("switch")).not.toBeChecked();
    // A skill the runner's check refused can't be turned on, and says why.
    await expect(skills.nth(2)).toContainText("Not offered: it runs shell commands when it loads");
    await expect(skills.nth(2).getByRole("switch")).toBeDisabled();

    await skills.nth(1).getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.setup?.dev_mac?.["acme/web"]?.skills).toEqual(["user:acme-migrations", "plugin:acme-tools:frontend-review"]);
    // Only this machine and this repo changed.
    expect(lastSettings(db).setup.dev_linux).toBeUndefined();
    expect(Object.keys(lastSettings(db).setup.dev_mac)).toEqual(["acme/web"]);

    // The helper agent, for another repo.
    await section.getByRole("combobox", { name: "Repo" }).click();
    await page.getByRole("option", { name: "acme/api" }).click();
    await expect(section).toContainText("Only for acme/api on this Mac.");
    await expect(section.getByTestId("own-skill").nth(0).getByRole("switch")).not.toBeChecked();
    await section.getByTestId("own-agent").getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.setup?.dev_mac?.["acme/api"]?.agents).toEqual(["user:db-explainer"]);
    expect(lastSettings(db).setup.dev_mac["acme/web"].skills).toContain("plugin:acme-tools:frontend-review");
  });

  test("MCP servers: read-only tools only, from the team's list, and sign-in first", async ({ page }) => {
    const db = await open(page);
    const servers = page.getByTestId("own-mcp");
    await expect(servers.nth(0)).toContainText("Local server · 2 of 5 tools: query, describe_table (read only)");
    await expect(servers.nth(1)).toContainText("needs a sign in first: run CLAUDE_CONFIG_DIR=~/.coderhelm/claude claude mcp login linear");
    await expect(servers.nth(1).getByRole("switch")).toBeDisabled();
    await expect(servers.nth(2)).toContainText("not offered: not on your team's list");
    await expect(servers.nth(2).getByRole("switch")).toBeDisabled();
    await servers.nth(0).getByRole("button", { name: "Choose tools" }).click();
    const tools = page.getByTestId("own-mcp-tools");
    await expect(tools.getByRole("checkbox")).toHaveCount(5);
    await expect(tools.getByRole("checkbox", { name: /execute/ })).toBeDisabled();
    await tools.getByRole("checkbox", { name: /describe_table/ }).uncheck();
    await expect.poll(() => lastSettings(db)?.setup?.dev_mac?.["acme/web"]?.mcp).toEqual([{ server: "postgres-dev", tools: ["query"] }]);
  });

  test("private hosts come from the team's list; what is never used is said", async ({ page }) => {
    const db = await open(page);
    const hosts = page.getByTestId("own-hosts");
    await expect(hosts).toContainText("*.dev.acme.internal · only hosts your team lists");
    await hosts.getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.setup?.dev_mac?.["acme/web"]?.private_hosts).toBe(true);
    await expect(page.getByTestId("own-setup-never")).toContainText("your hooks, your shell profile, .env files, cloud and GitHub credentials");
    await expect(page.getByTestId("own-claude-md")).toContainText("42 lines. Read by Claude, never sent to CoderHelm");
    // Auto memory is off unless the team lists it.
    await expect(page.getByTestId("own-memory")).toHaveCount(0);
    await shot(page, "v2-settings-person-use-my-setup");
  });

  test("with no team list, nothing is offered", async ({ page }) => {
    await open(page, { policy: { own_setup: { ...OWN_SETUP, on: false } } });
    await expect(page.getByTestId("own-setup-off")).toBeVisible();
    await expect(page.getByTestId("own-skill")).toHaveCount(0);
  });

  test("Review my change before it uploads is on by default and can be turned off", async ({ page }) => {
    const db = await open(page);
    const row = page.getByTestId("setting-local-review");
    await expect(row).toContainText("Its notes are advisory and use your plan.");
    await expect(row.getByRole("switch")).toBeChecked();
    await row.getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.local_review).toBe(false);
  });
});

test.describe("People's own setup, for the admin", () => {
  test("off until turned on; servers and hosts are checked before they are listed", async ({ page }) => {
    const db = await mockLocal(page, { policy: policy({ local_review: true, own_setup: { on: false, kinds: ["skills", "agents", "mcp", "claude_md", "toolchains"], mcp_servers: [], private_hosts: [] } }) });
    await page.goto("/settings/local-runs");
    const row = page.getByTestId("admin-own-setup");
    await expect(row).toContainText("Hooks, credentials and shell profiles never.");
    await row.getByRole("switch").click();
    const servers = page.getByTestId("admin-own-mcp");
    for (const s of ["postgres-dev", "sentry", "linear"]) {
      await servers.getByRole("textbox").fill(s);
      await servers.getByRole("button", { name: "Add" }).click();
    }
    await servers.getByRole("textbox").fill("not a name");
    await servers.getByRole("button", { name: "Add" }).click();
    await expect(servers.getByRole("alert")).toBeVisible();
    const hosts = page.getByTestId("admin-own-hosts");
    await hosts.getByRole("textbox").fill("*");
    await hosts.getByRole("button", { name: "Add" }).click();
    await expect(hosts.getByRole("alert")).toContainText("*.dev.acme.internal");
    await hosts.getByRole("textbox").fill("*.dev.acme.internal");
    await hosts.getByRole("button", { name: "Add" }).click();
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect.poll(() => (db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/policy").at(-1)?.body as Record<string, any>)?.own_setup).toEqual({
      on: true,
      kinds: ["skills", "agents", "mcp", "claude_md", "toolchains"],
      mcp_servers: ["postgres-dev", "sentry", "linear"],
      private_hosts: ["*.dev.acme.internal"],
    });
    await shot(page, "v2-settings-admin-own-setup");
  });
});
