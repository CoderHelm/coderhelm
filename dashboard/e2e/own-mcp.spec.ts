import { test, expect, type Page } from "@playwright/test";
import { ask, iso, machine, LINUX, me, mockLocal, partShot, policy, progress, runDetail, runLocal } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// "Use my MCP servers": the person's own MCP servers on Your machine (each on
// or off with why), the admin's "People's own MCP servers", the run page's
// "Used your aws-readonly MCP: 3 calls" and a destructive tool's ask, with the
// API mocked. Invented data: team acme, Dana Ortiz, ACME-412 in acme/web.
// With MCP_SHOTS_DIR set, each screen is also saved, desktop and phone.

const SHOTS = process.env.MCP_SHOTS_DIR;

const OWN_MCP = {
  servers: [
    { name: "aws-readonly", scope: "user", transport: "stdio", listed: true, default_on: true, why: "all 4 tools are marked read only", tools: ["describe_stacks", "get_rest_apis", "get_findings", "list_standards"].map((name) => ({ name, read_only: true })) },
    { name: "tracker", scope: "user", transport: "http", listed: false, default_on: true, why: "a tool not marked read only asks you first", tools: [] },
    { name: "orders-db", scope: "local", repo: "acme/web", transport: "stdio", listed: true, default_on: true, why: "it looks like a database, so each tool asks you first", tools: [{ name: "list_tables", read_only: true }, { name: "execute_sql" }] },
    { name: "deploy-admin", scope: "user", transport: "stdio", listed: true, default_on: true, why: "delete_service can delete things and asks you first", tools: [{ name: "list_services", read_only: true }, { name: "delete_service", destructive: true }] },
    { name: "design-tokens", scope: "project", repo: "acme/web", transport: "stdio", listed: true, default_on: true, why: "you use it in this repo; a tool not marked read only asks you first", tools: [{ name: "find_token", read_only: true }, { name: "rename_token" }] },
  ],
};

// Connectors on the person's Claude account (claude.ai), as the runner reports them.
const ACCOUNT = [
  { name: "claude_ai_Notion", label: "Notion", scope: "account", transport: "http", listed: false, default_on: true, why: "connected on claude.ai", tools: [] },
  { name: "claude_ai_Google_Drive", label: "Google Drive", scope: "account", transport: "http", listed: false, default_on: true, why: "connected on claude.ai", tools: [] },
  { name: "claude_ai_Linear", label: "Linear", scope: "account", transport: "http", listed: false, default_on: false, why: "not connected on claude.ai yet; connect it there", tools: [] },
];

async function shot(page: Page, name: string, el?: string, dialog = false) {
  if (!SHOTS) return;
  for (const [w, h, tag] of [[1440, 1000, "desktop"], [390, 844, "phone"]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
    if (dialog) {
      await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png` });
    } else if (el) {
      await partShot(page, el, `${SHOTS}/${name}-${tag}.png`);
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, fullPage: true });
    }
  }
}

async function openMine(page: Page, over: { policy?: Record<string, unknown>; ownMcp?: unknown; settings?: Record<string, unknown> } = {}) {
  const m = machine({ own_mcp: over.ownMcp === undefined ? OWN_MCP : over.ownMcp });
  const base = me();
  const db = await mockLocal(page, {
    me: me({ machines: [m, LINUX], settings: { ...(base.settings as object), ...(over.settings ?? {}) } }),
    policy: policy({ own_mcp: { on: true, only: [] }, ...(over.policy ?? {}) }),
  });
  await page.goto("/machine/settings?id=dev_mac");
  await expect(page.getByTestId("own-mcp")).toBeVisible();
  return db;
}

const lastSettings = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").at(-1)?.body as Record<string, any>;

test.describe("Use my MCP servers, for the person", () => {
  test("each server the person set up is on and says why", async ({ page }) => {
    await openMine(page);
    const section = page.getByTestId("own-mcp");
    await expect(section.getByRole("heading", { name: "Use my MCP servers" })).toBeVisible();
    const rows = section.getByTestId("own-mcp-server");
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText("All 4 tools run without asking");
    // One that is on with nothing to add fits in two lines.
    await expect(rows.nth(0).getByTestId("own-mcp-why")).toHaveCount(0);
    await expect(rows.nth(0).getByRole("switch")).toBeChecked();
    // Grouped: this Mac's own first, then the repository's.
    await expect(rows.nth(4).getByTestId("own-mcp-line")).toHaveText("acme/web · 1 of 2 tools run without asking; the others ask you first");
    await expect(rows.nth(1).getByTestId("own-mcp-line")).toHaveText("Remote · each tool asks you first");
    await expect(rows.nth(2).getByRole("switch")).toBeChecked();
    await expect(rows.nth(2).getByTestId("own-mcp-line")).toHaveText("For acme/web · it looks like a database, so each tool asks you first");
    await expect(rows.nth(2).getByTestId("own-mcp-why")).toHaveText("Let its read only tools run");
    await expect(rows.nth(3).getByTestId("own-mcp-line")).toHaveText("1 of 2 tools run without asking; the others ask you first");
    // The line and the reason are one size, smaller than the name.
    const size = (id: string) => rows.nth(2).getByTestId(id).evaluate((e) => getComputedStyle(e).fontSize);
    expect(await size("own-mcp-line")).toBe(await size("own-mcp-why"));
    const groups = section.getByTestId("own-mcp-group");
    await expect(groups).toHaveCount(3);
    await expect(groups.nth(0)).toContainText("From your Claude account");
    await expect(groups.nth(0).getByTestId("own-mcp-group-empty")).toHaveText("None.");
    await expect(groups.nth(1)).toContainText("On this Mac");
    await expect(groups.nth(1).getByTestId("own-mcp-server")).toHaveCount(4);
    await expect(groups.nth(2)).toContainText("From your repositories");
    await expect(groups.nth(2).getByTestId("own-mcp-server")).toHaveCount(1);
    // Nothing secret is on the page: no commands, addresses or keys.
    await expect(section).not.toContainText("http");
    await expect(page.getByTestId("own-mcp-never")).toContainText("keys never reach CoderHelm");
    await expect(page.getByTestId("own-mcp-never")).toContainText("coderhelm settings mcp");
    await shot(page, "use-my-mcp", "own-mcp");
  });

  test("a switch saves this machine's choice, and each tool can ask again", async ({ page }) => {
    const db = await openMine(page);
    const rows = page.getByTestId("own-mcp-server");
    await rows.nth(2).getByRole("button", { name: "Let its read only tools run" }).click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "orders-db", on: true }] });
    await expect(rows.nth(2)).toContainText("1 of 2 tools run without asking; the others ask you first");
    await rows.nth(2).getByRole("button", { name: "Have each tool ask again" }).click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({});
    await rows.nth(0).getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "aws-readonly", on: false }] });
  });

  test("opening the page asks the machine for a new list, and a server that needs a sign-in says so", async ({ page }) => {
    const servers = [{ name: "notes", scope: "user", transport: "http", listed: false, default_on: true, why: "it signs in through Claude Code; a tool not marked read only asks you first", tools: [], state: "needs_sign_in" }];
    const db = await openMine(page, { ownMcp: { servers } });
    await expect(page.getByTestId("own-mcp-why")).toContainText("Needs a sign-in before runs can use it.");
    await expect.poll(() => db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/machines/dev_mac/look")).toBe(true);
  });

  test("a server that went off with the new defaults is named, with why and one step to turn it on", async ({ page }) => {
    const servers = [OWN_MCP.servers[0], { ...OWN_MCP.servers[4], default_on: false, why: "came with the repo; turn it on to use it in runs" }];
    const db = await openMine(page, { ownMcp: { servers }, settings: { mcp_were_on: { dev_mac: ["design-tokens", "aws-readonly"] } } });
    const note = page.getByTestId("own-mcp-went-off");
    await expect(note).toContainText("1 server that was on is off now");
    await expect(note).toContainText("design-tokens (acme/web's .mcp.json): came with the repo");
    await expect(note).not.toContainText("aws-readonly");
    await shot(page, "use-my-mcp-went-off", "own-mcp");
    await page.goto("/machine");
    await expect(page.getByTestId("servers-went-off")).toContainText("design-tokens");
    await page.getByTestId("servers-went-off").getByRole("link").click();
    await note.getByRole("button", { name: "Turn on design-tokens" }).click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "design-tokens", on: true, repo: "acme/web" }] });
    expect(lastSettings(db).mcp_were_on).toEqual({ dev_mac: ["aws-readonly"] });
    await expect(note).toHaveCount(0);
  });

  test("each repository's server has its own switch, and one runs leave out says why", async ({ page }) => {
    const tokens = { ...OWN_MCP.servers[4], default_on: false, why: "came with the repo; turn it on to use it in runs", look: "a1" };
    const servers = [tokens, { ...tokens, repo: "acme/api", look: "b1", left_out: "approve it again on this machine: run coderhelm settings mcp on with its name" }];
    const db = await openMine(page, { ownMcp: { servers }, settings: { mcp: { dev_mac: [{ server: "design-tokens", on: true, repo: "acme/api", look: "b0" }] } } });
    const rows = page.getByTestId("own-mcp-server");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByRole("switch")).not.toBeChecked();
    await expect(rows.nth(1).getByTestId("own-mcp-why")).toHaveText("On, but runs leave it out: your yes was for an older version. Approve it as it is now");
    await shot(page, "use-my-mcp-left-out", "own-mcp");
    await rows.nth(1).getByRole("button", { name: "Approve it as it is now" }).click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "design-tokens", on: true, repo: "acme/api", look: "b1" }] });
    await rows.nth(0).getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({
      dev_mac: [
        { server: "design-tokens", on: true, repo: "acme/api", look: "b1" },
        { server: "design-tokens", on: true, repo: "acme/web", look: "a1" },
      ],
    });
  });

  test("what a repository's server would start is shown before the yes", async ({ page }) => {
    const base = { ...OWN_MCP.servers[4], listed: false, tools: [], default_on: false, why: "came with the repo; turn it on to use it in runs" };
    const now = { command: "npx", args: ["-y", "@acme/tokens@2.0.0", "--token", "[hidden]"], env: ["TOKENS_MODE", "TOKENS_URL"], files: ["tools/tokens.js"], hidden: 1, downloads: true };
    const servers = [
      { ...base, shown: { look: "a1", now } },
      {
        ...base,
        repo: "acme/api",
        left_out: ".mcp.json isn't as you approved it",
        shown: {
          look: "b2",
          now,
          was: { ...now, args: ["-y", "@acme/tokens@1.4.0", "--token", "[hidden]"], env: ["TOKENS_URL"] },
          changes: [
            { part: "arguments", how: "changed" },
            { part: "env", how: "added", name: "TOKENS_MODE" },
            { part: "env", how: "changed", name: "TOKENS_URL" },
            { part: "file", how: "changed", name: "tools/tokens.js" },
          ],
        },
      },
    ];
    const approved = [{ server: "design-tokens", repo: "acme/billing", at: Date.UTC(2026, 11, 22, 15, 4), from: "page" }];
    const api = { server: "design-tokens", on: true, repo: "acme/api", look: "b1" };
    const db = await openMine(page, { ownMcp: { servers, approved }, settings: { mcp: { dev_mac: [api] } } });
    const rows = page.getByTestId("own-mcp-server");
    const review = page.getByTestId("mcp-review");

    // A first yes: the switch shows it, and saves nothing by itself.
    await rows.nth(0).getByRole("switch").click();
    await expect(review).toContainText("Approve design-tokens?");
    await expect(review.getByTestId("mcp-review-now")).toContainText("@acme/tokens@2.0.0");
    await expect(review.getByTestId("mcp-review-compared")).toHaveCount(0);
    await expect(review.getByTestId("mcp-review-missing")).toContainText("1 part looks like a secret and is hidden");
    await expect(review.getByTestId("mcp-review-missing")).toContainText("It downloads the program it runs");
    await shot(page, "mcp-review-first", undefined, true);
    await review.getByRole("button", { name: "Not now" }).click();
    await expect(review).toHaveCount(0);
    expect(lastSettings(db)).toBeUndefined();

    // A changed one: what changed, before and now, then the yes to this one.
    await expect(rows.nth(1).getByTestId("own-mcp-why")).toHaveText("On, but runs leave it out: it changed since you approved it. See what changed");
    await shot(page, "mcp-review-list", "own-mcp");
    await rows.nth(1).getByRole("button", { name: "See what changed" }).click();
    await expect(review.getByTestId("mcp-review-changes").getByRole("listitem")).toHaveText(["Arguments changed", "Variable TOKENS_MODE added", "Value of the variable TOKENS_URL changed", "File tools/tokens.js changed"]);
    // One block: the old line and the new one are marked, every other line is there once.
    await expect(review.getByTestId("mcp-review-compared").getByRole("listitem")).toHaveText(["npx", "-y", "was@acme/tokens@1.4.0", "now@acme/tokens@2.0.0", "--token", "[hidden]"]);
    // What it can't show is in view on a phone too, before any scrolling.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(review.getByTestId("mcp-review-missing")).toBeInViewport();
    await shot(page, "mcp-review-changed", undefined, true);
    await review.getByRole("button", { name: "Approve", exact: true }).click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ ...api, look: "b2" }] });
    await expect(rows.nth(1).getByTestId("own-mcp-why")).toHaveText("You approved it; this Mac takes your yes at its next check.");

    // Off then on shows it again.
    await rows.nth(1).getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "design-tokens", on: false, repo: "acme/api" }] });
    await rows.nth(1).getByRole("switch").click();
    await expect(review).toBeVisible();
    await review.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByTestId("own-mcp-approved")).toContainText("design-tokens for acme/billing, on this page");
  });

  test("what is easy to misread in a repository's server is marked", async ({ page }) => {
    const now = { command: "npx", args: ["@\u0430cme/tokens"], address: "https://mcp.example.com", env: ["TOKENS_URL", "NOT A NAME"], headers: ["X-Team", "X Team"], hidden: 0 };
    const changes = [{ part: "env", how: "added", name: "NOT A NAME" }];
    const servers = [{ ...OWN_MCP.servers[4], default_on: false, why: "came with the repo; turn it on to use it in runs", shown: { look: "a1", now, was: { ...now, args: ["@acme/tokens"] }, changes, more: 3 } }];
    await openMine(page, { ownMcp: { servers } });
    await page.getByTestId("own-mcp-server").getByRole("switch").click();
    const review = page.getByTestId("mcp-review");
    // The command is there also when the server has an address.
    await expect(review.getByTestId("mcp-review-compared").getByRole("listitem")).toHaveText(["npx", "was@acme/tokens", "now@\u0430 U+0430 cme/tokens", "https://mcp.example.com"]);
    await expect(review.getByTestId("mcp-review-missing")).toContainText("Marked letters aren't plain ones");
    await expect(review.getByTestId("mcp-review-changes").getByRole("listitem")).toHaveText(["Variable NOT A NAME added", "3 more that aren\u2019t listed here"]);
    await expect(review).toContainText("NOT A NAME isn\u2019t a valid variable name");
    await expect(review).toContainText("X Team isn\u2019t a valid header name");
    await expect(review.getByText(/isn\u2019t a valid/)).toHaveCount(2);
    await shot(page, "mcp-review-marked", undefined, true);
  });

  test("a server that changed after the yes is approved on the machine", async ({ page }) => {
    const why = ".mcp.json isn't as you approved it; to approve it as it is now, update your clone on this machine and run coderhelm settings mcp on with its name";
    const servers = [{ ...OWN_MCP.servers[4], default_on: false, why: "came with the repo; turn it on to use it in runs", look: "a1", left_out: why }];
    await openMine(page, { ownMcp: { servers }, settings: { mcp: { dev_mac: [{ server: "design-tokens", on: true, repo: "acme/web", look: "a1" }] } } });
    const row = page.getByTestId("own-mcp-server");
    await expect(row.getByTestId("own-mcp-why")).toContainText("On, but runs leave it out: .mcp.json isn't as you approved it. To approve it as it is now, update your clone on this Mac and run:");
    await expect(row.getByTestId("copy-line")).toContainText("coderhelm settings mcp on design-tokens --repo acme/web");
    await expect(row.getByRole("button", { name: /^Copy/ })).toBeVisible();
    await expect(row.getByRole("button", { name: "Approve it as it is now" })).toHaveCount(0);
  });

  test("the team's list keeps other servers off and says so; off for the team shows why", async ({ page }) => {
    await openMine(page, { policy: { own_mcp: { on: true, only: ["aws-readonly"] } } });
    const rows = page.getByTestId("own-mcp-server");
    await expect(rows.nth(1).getByRole("switch")).toBeDisabled();
    await expect(rows.nth(1).getByTestId("own-mcp-why")).toHaveText("Off: your team allows only aws-readonly.");
    await expect(rows.nth(0).getByRole("switch")).toBeEnabled();
  });

  test("off for the team", async ({ page }) => {
    await openMine(page, { policy: { own_mcp: { on: false } } });
    await expect(page.getByTestId("own-mcp-off")).toContainText("Your team turned this off");
    await expect(page.getByTestId("own-mcp-server")).toHaveCount(0);
  });

  test("connectors from the Claude account come first, by their own names, and a switch saves the tool name", async ({ page }) => {
    // The common case: connectors on claude.ai and nothing set up on the Mac.
    const db = await openMine(page, { ownMcp: { servers: ACCOUNT } });
    const section = page.getByTestId("own-mcp");
    const groups = section.getByTestId("own-mcp-group");
    await expect(groups.nth(0)).toContainText("From your Claude account");
    await expect(groups.nth(0)).toContainText("Connectors you added at claude.ai");
    await expect(groups.nth(1).getByTestId("own-mcp-group-empty")).toHaveText("None.");
    await expect(groups.nth(2).getByTestId("own-mcp-group-empty")).toHaveText("None.");
    const rows = groups.nth(0).getByTestId("own-mcp-server");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Notion");
    await expect(rows.nth(0)).toHaveText("NotionEach tool asks you first");
    await expect(rows.nth(0).getByRole("switch")).toBeChecked();
    await expect(rows.nth(1)).toContainText("Google Drive");
    await expect(rows.nth(2).getByRole("switch")).not.toBeChecked();
    await expect(rows.nth(2).getByTestId("own-mcp-why")).toHaveText("Off: not connected on claude.ai yet; connect it there.");
    // The server names Claude Code gives the tools never show, nor the old jargon.
    await expect(section).not.toContainText("claude_ai_");
    await expect(section).not.toContainText("not approved");
    await shot(page, "use-my-mcp-connectors", "own-mcp");
    await rows.nth(1).getByRole("switch").click();
    await expect.poll(() => lastSettings(db)?.mcp).toEqual({ dev_mac: [{ server: "claude_ai_Google_Drive", on: false }] });
  });

  test("a machine that hasn't reported yet", async ({ page }) => {
    await openMine(page, { ownMcp: null });
    await expect(page.getByTestId("own-mcp-waiting")).toBeVisible();
  });

  test("a machine with no MCP servers", async ({ page }) => {
    await openMine(page, { ownMcp: { servers: [] } });
    await expect(page.getByTestId("own-mcp-empty")).toContainText("claude mcp add");
    await expect(page.getByTestId("own-mcp-empty")).toContainText("Add a connector at claude.ai");
  });
});

test.describe("People's own MCP servers, for the admin", () => {
  test("on by default; off, or only named servers, saved with the policy", async ({ page }) => {
    const db = await mockLocal(page, { policy: policy({ local_review: true }) });
    await page.goto("/settings/local-runs");
    const section = page.locator("#own-mcp");
    await expect(section).toContainText("People’s own MCP servers");
    const sw = section.getByRole("switch");
    await expect(sw).toBeChecked();
    const only = page.getByTestId("admin-own-mcp-only");
    await expect(only).toContainText("Any server a person turns on.");
    await only.getByRole("textbox").fill("not a name");
    await only.getByRole("button", { name: "Add" }).click();
    await expect(only.getByRole("alert")).toBeVisible();
    await only.getByRole("textbox").fill("aws-readonly");
    await only.getByRole("button", { name: "Add" }).click();
    await shot(page, "own-mcp-admin", "#own-mcp");
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect.poll(() => (db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/policy").at(-1)?.body as Record<string, any>)?.own_mcp).toEqual({ on: true, only: ["aws-readonly"] });
    await sw.click();
    await expect(only).toHaveCount(0);
  });
});

test.describe("A run that used the person's MCP servers", () => {
  test("the run page says which and how many calls, and a destructive tool asks", async ({ page }) => {
    const used = {
      skills: [],
      agents: [],
      mcp: [{ server: "aws-readonly", tools: [{ name: "get_rest_apis", calls: 2 }, { name: "get_findings", calls: 1 }] }],
      private_hosts: [],
      claude_md: false,
      auto_memory: false,
      toolchain_install: false,
      dropped: [{ item: "orders-db", why: "you turned it off" }],
    };
    const evidence = [{ round: 1, items: [{ item: { produced_by: "runner", kind: "setup_used", id: "ev_su1", setup_used: used }, trust: "recorded_by_runner", received_at: iso(1), content_sha256: "x" }] }];
    await mockLocal(page, {
      local: runLocal({ state: "running", progress: progress(2, 3, 1), evidence }),
      run: runDetail(),
      asks: [ask({ kind: "tool", subject: "aws-readonly/put_rest_api_policy {\"restApiId\":\"web-dev\"}", can_always: true })],
    });
    await page.goto("/runs/detail?id=run_412");
    const side = page.getByTestId("local-side-setup");
    await expect(side).toContainText("Used your aws-readonly MCP: 3 calls");
    await expect(side).toContainText("get_rest_apis 2 times, get_findings once");
    await expect(page.getByTestId("local-side-setup-cloud")).toContainText("can't call your MCP servers");
    const row = page.getByTestId("ask-row");
    await expect(row).toContainText("Claude wants to use put_rest_api_policy from your aws-readonly MCP");
    await expect(row).toContainText('{"restApiId":"web-dev"}');
    await expect(row.getByTestId("ask-once")).toBeVisible();
    await expect(row.getByTestId("ask-always")).toBeVisible();
    await expect(row.getByTestId("ask-deny")).toBeVisible();
    await shot(page, "own-mcp-run");
    await row.getByTestId("ask-deny").click();
    await expect(row.getByTestId("ask-state")).toHaveText("Denied");
  });
});
