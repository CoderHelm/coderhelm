import { test, expect, type Page } from "@playwright/test";
import { me, mockLocal, policy } from "./local-runs-mock";

// Data from local runs: the admin's Data part of Settings, Local runs, and
// the person's Data part of Your machine, Settings. Invented team acme, Dana
// Ortiz, acme/web. With DATA_SHOTS_DIR set, also takes their pictures at 1440.

const SOURCES = [
  { id: "src_orders", kind: "database", aws: { account: "", region: "", role_arn: "", log_groups: [], cluster: "orders-staging", database: "orders", engine: "postgres" }, name: "orders-staging", url: "", status: "ready", enabled: true, setup_complete: true, key_hint: "", has_mutations: false, kinds: 12, schema_available: true, hidden_fields: ["email"], repos: [], last_checked_at: "", created_at: "", created_by: "" },
  { id: "src_logs", kind: "logs", aws: { account: "", region: "", role_arn: "", log_groups: ["/acme/web"], cluster: "", database: "" }, name: "app logs", url: "", status: "ready", enabled: true, setup_complete: true, key_hint: "", has_mutations: false, kinds: 1, schema_available: true, hidden_fields: [], repos: [], last_checked_at: "", created_at: "", created_by: "" },
  { id: "src_search", kind: "search", name: "catalog search", url: "", status: "ready", enabled: true, setup_complete: true, key_hint: "", has_mutations: false, kinds: 1, schema_available: true, hidden_fields: [], repos: [], last_checked_at: "", created_at: "", created_by: "" },
];

async function withSources(page: Page) {
  // Registered after mockLocal, so it answers first.
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/data-sources", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sources: SOURCES }) }),
  );
}

const DATA_ON = {
  team_sources: true,
  sources: [],
  infra_tools: false,
  team_tools: false,
  team_tool_connections: [],
  own_databases: false,
  allowed_hosts: ["localhost", "*.dev.acme.internal"],
  never_hosts: ["prod"],
  engines: [],
};

test.describe("admin: Data in Settings, Local runs", () => {
  test("everything is off for a new team, and saving turns on only what was chosen", async ({ page }) => {
    const db = await mockLocal(page);
    await withSources(page);
    await page.goto("/settings/local-runs");
    const section = page.locator("#data");
    await expect(section).toBeVisible();
    for (const id of ["data-team-sources", "data-own-databases", "data-infra", "data-team-tools"]) {
      await expect(page.getByTestId(id).getByRole("switch")).toHaveAttribute("aria-checked", "false");
    }
    // Only databases, logs and REST APIs are offered to local runs.
    await expect(page.getByTestId("data-team-sources")).toContainText("orders-staging (Postgres), app logs (CloudWatch)");
    await expect(page.getByTestId("data-team-sources")).not.toContainText("catalog search");
    // The trade, said plainly.
    await expect(page.getByTestId("data-plan-note")).toContainText("reach Anthropic through that person");

    await page.getByTestId("data-team-sources").getByRole("switch").click();
    await page.getByTestId("data-own-databases").getByRole("switch").click();
    const add = page.getByTestId("data-allowed-hosts").getByRole("textbox");
    await add.fill("*.dev.acme.internal");
    await add.press("Enter");
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect
      .poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/policy").length)
      .toBe(1);
    const sent = db.calls.find((c) => c.method === "PUT" && c.path === "/api/local-runs/policy")?.body as { data: typeof DATA_ON };
    expect(sent.data.team_sources).toBe(true);
    expect(sent.data.own_databases).toBe(true);
    expect(sent.data.infra_tools).toBe(false);
    expect(sent.data.team_tools).toBe(false);
    expect(sent.data.allowed_hosts).toEqual(["localhost", "*.dev.acme.internal"]);
    expect(sent.data.never_hosts).toEqual(["prod"]);
  });

  test("someone who can't edit sees the rules and can't change them", async ({ page }) => {
    await mockLocal(page, { role: "member", policy: policy({ data: { ...DATA_ON, own_databases: true } }) });
    await withSources(page);
    await page.goto("/settings/local-runs");
    await expect(page.getByTestId("data-team-sources").getByRole("switch")).toBeDisabled();
    await expect(page.getByTestId("data-own-databases")).toContainText("Hosts with prod in the name");
    await expect(page.getByTestId("data-own-databases")).toContainText("localhost, *.dev.acme.internal");
  });
});

test.describe("person: Data in Your machine, Settings", () => {
  test("own dev database stays off while the team doesn't allow it", async ({ page }) => {
    await mockLocal(page, { me: me({ team: { policy_on: true, paused: false, fallback_minutes: 10, data: { team_sources: false, own_databases: false } } }) });
    await page.goto("/machine/settings?id=dev_mac");
    await expect(page.getByTestId("machine-data-team-pill")).toContainText("Off, set by your team");
    await expect(page.getByTestId("machine-data-allowed")).toHaveText("Not allowed by your team");
    await expect(page.getByTestId("machine-data-own").getByRole("switch")).toBeDisabled();
  });

  test("turning it on saves for this machine only and says how to add it", async ({ page }) => {
    const db = await mockLocal(page, {
      me: me({ team: { policy_on: true, paused: false, fallback_minutes: 10, data: { team_sources: true, own_databases: true, allowed_hosts: ["localhost", "*.dev.acme.internal"], never_hosts: ["prod"] } } }),
    });
    await page.goto("/machine/settings?id=dev_mac");
    await expect(page.getByTestId("machine-data-team-pill")).toContainText("On, from your team");
    await expect(page.getByTestId("machine-data-allowed")).toHaveText("Allowed by your team");
    await expect(page.getByTestId("machine-data-own-how")).toHaveCount(0);
    await page.getByTestId("machine-data-own").getByRole("switch").click();
    await expect
      .poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").length)
      .toBe(1);
    const sent = db.calls.find((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings")?.body as { my_dev_database: Record<string, boolean> };
    expect(sent.my_dev_database).toEqual({ dev_mac: true });
    await expect(page.getByTestId("machine-data-own-how")).toContainText("coderhelm data add");
  });
});

const DIR = process.env.DATA_SHOTS_DIR;

/** A full-page picture cut to one section, so the sticky header never covers it. */
async function part(page: Page, id: string, path: string) {
  await page.waitForTimeout(400);
  const box = await page.locator(`#${id}`).boundingBox();
  const y = await page.evaluate(() => window.scrollY);
  if (!box) throw new Error(`no #${id}`);
  await page.screenshot({ path, fullPage: true, clip: { x: Math.max(0, box.x - 24), y: box.y + y - 24, width: box.width + 48, height: box.height + 48 } });
}

test.describe("pictures at 1440", () => {
  test.skip(!DIR, "DATA_SHOTS_DIR not set");
  test.use({ viewport: { width: 1440, height: 1000 } });

  test("admin and person Data parts", async ({ page }) => {
    await mockLocal(page, { policy: policy({ data: DATA_ON }) });
    await withSources(page);
    await page.goto("/settings/local-runs");
    await expect(page.getByTestId("data-team-sources")).toContainText("orders-staging");
    await part(page, "data", `${DIR}/admin-data.png`);
    await page.screenshot({ path: `${DIR}/admin-local-runs-full.png`, fullPage: true });

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockLocal(page, {
      me: me({ team: { policy_on: true, paused: false, fallback_minutes: 10, data: { team_sources: true, own_databases: true, allowed_hosts: ["localhost", "*.dev.acme.internal"], never_hosts: ["prod"] } } }),
    });
    await page.goto("/machine/settings?id=dev_mac");
    await expect(page.getByTestId("machine-data-own")).toBeVisible();
    await part(page, "data", `${DIR}/person-data-off.png`);
    await page.getByTestId("machine-data-own").getByRole("switch").click();
    await expect(page.getByTestId("machine-data-own-how")).toBeVisible();
    await part(page, "data", `${DIR}/person-data-on.png`);
    await page.screenshot({ path: `${DIR}/person-machine-settings-full.png`, fullPage: true });
  });
});
