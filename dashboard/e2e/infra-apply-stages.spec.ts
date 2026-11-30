import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INFRA_FEEDS, infraFinding, infraOverview, iso } from "./infra-data";

// An approved database update in Security › Infrastructure says where it
// stands from what AWS answered, never from the approval: waiting its turn,
// waiting for access (AWS refused the role the permission), refused for
// another reason, sent and confirming, applied and confirmed by a read.
// Waiting for access shows one step for an AWS admin of the account, and the
// row moves on by itself once the role may. Every call is answered here.

const ACCOUNT = "111122223333";
const ARN = `arn:aws:rds:us-east-1:${ACCOUNT}:cluster:acme-orders-db`;
const ACCESS_URL = `https://console.aws.amazon.com/cloudformation/home?region=us-east-1#/stacks/quickcreate?stackName=CoderHelmLogReaderUpdate-5e6f7081&templateURL=x&param_RoleName=CoderHelmLogReader&param_InfrastructureVulnerabilities=on&param_ApplyMaintenance=on`;
const REFUSED_NOTE =
  "Approved, waiting for access: AWS refused because CoderHelm's role in this account may not apply database maintenance yet. Once an AWS admin of the account allows it, CoderHelm applies it with this approval.";

function osUpdate(over: Record<string, unknown> = {}) {
  return infraFinding({
    id: "f_os",
    kind: "rds_cluster",
    name: "acme-orders-db",
    group: "acme-orders-db",
    resources: ["acme-orders-db"],
    count: 1,
    title: "Aurora cluster acme-orders-db: operating system update (the cluster and its 1 instance) pending",
    cves: [],
    sources: [
      { id: "2030-017-AWS", kind: "bulletin", url: "https://aws.amazon.com/security/security-bulletins/", severity: "important" },
      { id: "os-upgrade:os-upgrade", kind: "maintenance", url: "", severity: "" },
    ],
    exposure: { public: false, why: "not publicly accessible" },
    tier: "P2",
    environment: "staging",
    fix: {
      kind: "apply",
      summary: "CoderHelm applies the operating system update (the cluster and its 1 instance) in AWS after your approval",
      location: null,
      from: "16.13",
      to: "",
      cli: [],
      console: "",
      apply_by: "",
      reason: "New Operating System patch is available",
      decision: "CoderHelm applies this in AWS after one approval.",
      meaning: "os_update",
      apply: { action: "os-upgrade", arns: [ARN], permission: "rds:ApplyPendingMaintenanceAction", default_opt_in: "next-maintenance", effect: "Each instance restarts while its operating system is patched." },
    },
    ...over,
  });
}

const approval = { opt_in: "immediate", approved_by: "admin@example.com", approved_at: iso(-2) };
const blocked = () => osUpdate({ apply: { ...approval, note: REFUSED_NOTE, missing_permission: "rds:ApplyPendingMaintenanceAction", refused_at: iso(-2), stage: "blocked_on_access" } });

const account = (over: Record<string, unknown> = {}) => ({
  account: ACCOUNT,
  region: "us-east-1",
  on: true,
  available: true,
  missing: [] as string[],
  update_url: ACCESS_URL,
  apply_access_url: ACCESS_URL,
  apply_maintenance: false,
  read: { read_at: iso(-1), resources: 4, errors: [] },
  ...over,
});

interface Db {
  overview: unknown;
  /** Whether the live permission check says the role may apply maintenance. */
  may: boolean;
  calls: string[];
}

function checkReply(may: boolean) {
  const group = (key: string, actions: string[], missing: string[]) => ({ key, name: key, why: "", actions, missing, optional: true, boundary_blocked: [] });
  return {
    account: { account: ACCOUNT },
    status: "connected",
    reason: "",
    last_check: iso(0),
    permissions: {
      account: ACCOUNT,
      region: "us-east-1",
      status: "up_to_date",
      method: "simulate",
      checked_at: iso(0),
      permissions_id: "3f9a1c2e",
      current: true,
      missing_count: 0,
      missing: [],
      missing_abilities: [],
      abilities: [
        group("infra", ["rds:DescribePendingMaintenanceActions"], []),
        group("maintenance", ["rds:ApplyPendingMaintenanceAction"], may ? [] : ["rds:ApplyPendingMaintenanceAction"]),
      ],
      update: null,
      problem: null,
    },
  };
}

async function mockApi(page: Page, init: Partial<Db>): Promise<Db> {
  const db: Db = { overview: infraOverview(), may: false, calls: [], ...init };
  const json = (route: Route, body: unknown, code = 200) => route.fulfill({ status: code, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    db.calls.push(`${req.method()} ${p}`);
    if (p === `/api/aws-connections/${ACCOUNT}/permissions/check`) return json(route, checkReply(db.may));
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "admin@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2030-04", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/infra" }] });
    if (p === "/api/security/infrastructure") return json(route, db.overview);
    if (p === "/api/security/infrastructure/sources") return json(route, { feeds: INFRA_FEEDS });
    if (/^\/api\/security\/infrastructure\/findings\/[^/]+\/apply$/.test(p)) return json(route, { status: "queued", when: "immediate" });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

const overviewWith = (findings: unknown[], accounts: unknown[] = [account()]) =>
  infraOverview({ findings, accounts, counts: { open: 1, p0: 0, p1: 0, p2: 1, p3: 0, prs: 0, runbooks: 0, aws_managed: 0, fixed_30d: 0, applies: 1 } });

const openRows = (page: Page) => page.getByRole("list", { name: "Infrastructure findings" }).getByTestId("infra-row");

test.describe("An approved update in AWS says where it stands", () => {
  test("a refusal for the permission reads Approved · waiting for access, with one step for an AWS admin, never Applied", async ({ page }) => {
    const db = await mockApi(page, { overview: overviewWith([blocked()]) });
    await page.goto("/security/infrastructure");
    const row = openRows(page).first();
    await expect(row.getByTestId("infra-apply-stage")).toHaveAttribute("data-stage", "blocked_on_access");
    await expect(row.getByTestId("infra-apply-stage")).toHaveText("Approved · waiting for access");
    await expect(row).not.toContainText("Applied");
    await expect(row.getByTestId("fix-chip")).toHaveCount(0);
    // No re-approval offered: the approval stands.
    await expect(row.getByTestId("infra-apply")).toHaveCount(0);
    // The reference is AWS's own description and its date, never a bare bulletin number; no raw action name.
    await expect(row).toContainText("New Operating System patch is available · no date from AWS");
    await expect(row).not.toContainText("2030-017-AWS");
    await expect(row).not.toContainText("os-upgrade");
    // The one step: who, what it allows, the link with the parameter already on.
    const step = row.getByTestId("apply-access");
    await expect(step).toContainText(`CoderHelm's role in account ${ACCOUNT} may not apply database maintenance yet. Your approval is kept.`);
    await expect(step).toContainText(`Needs an AWS admin of account ${ACCOUNT}`);
    await expect(step).not.toContainText("ApplyMaintenance");
    await expect(step).not.toContainText("update stack");
    const link = step.getByTestId("apply-access-link");
    await expect(link).toHaveText("Allow database maintenance in AWS");
    await expect(link).toHaveAttribute("href", /param_ApplyMaintenance=on/);
    await expect(link).toHaveAttribute("target", "_blank");
    // The page checked the role live.
    await expect.poll(() => db.calls.filter((c) => c === `POST /api/aws-connections/${ACCOUNT}/permissions/check`).length).toBeGreaterThan(0);
  });

  test("once a check says the role may, the row says so and moves on by itself to Sent to AWS", async ({ page }) => {
    const db = await mockApi(page, { overview: overviewWith([blocked()]) });
    await page.clock.install();
    await page.goto("/security/infrastructure");
    const row = openRows(page).first();
    await expect(row.getByTestId("apply-access")).toBeVisible();
    // An AWS admin opens the step and creates the stack; the page checks again.
    await page.context().route(/console\.aws\.amazon\.com/, (r) => r.fulfill({ status: 200, body: "" }));
    const popup = page.waitForEvent("popup");
    await row.getByTestId("apply-access-link").click();
    await (await popup).close();
    db.may = true;
    // The worker sends the approved action on the check that saw the access.
    db.overview = overviewWith([osUpdate({ apply: { ...approval, applied_at: iso(0), applied: [ARN], stage: "sent", note: "AWS accepted the operating system update now. It counts as applied once CoderHelm reads the database again and AWS no longer lists it as pending." } })], [account({ apply_access_url: null, apply_maintenance: true })]);
    await page.clock.runFor(16_000);
    await expect(row.getByTestId("apply-access-granted")).toContainText("this row updates by itself");
    await page.clock.runFor(21_000);
    await expect(row.getByTestId("infra-apply-stage")).toHaveAttribute("data-stage", "sent");
    await expect(row.getByTestId("infra-apply-stage")).toHaveText("Sent to AWS · confirming");
    await expect(row.getByTestId("infra-apply-note")).toContainText("It counts as applied once CoderHelm reads the database again");
    await expect(row).not.toContainText("Applied, confirmed");
  });

  test("each stage has its own words: needs approval, waiting its turn, refused, sent, applied", async ({ page }) => {
    const unapproved = osUpdate({ id: "f_new", name: "acme-books-db", title: "Aurora cluster acme-books-db: operating system update pending" });
    const waiting = osUpdate({ id: "f_wait", name: "acme-cart-db", title: "Aurora cluster acme-cart-db: operating system update pending", apply: { ...approval, opt_in: "next-maintenance", stage: "waiting", note: "Waits for staging-cart-db to be fixed and read back healthy first." } });
    const refused = osUpdate({ id: "f_ref", name: "acme-search-db", title: "Aurora cluster acme-search-db: operating system update pending", apply: { ...approval, stage: "refused", refused_at: iso(-1), note: "AWS refused it: The DB cluster is not in the available state. (InvalidDBClusterStateFault)" } });
    const applied = osUpdate({ id: "f_done", name: "acme-ledger-db", title: "Aurora cluster acme-ledger-db: operating system update pending", status: "fixed", fixed_at: iso(-1), actionable: false, apply: { ...approval, applied_at: iso(-30), stage: "applied" } });
    // An older server leaves the stage out: the page works it out from what AWS answered.
    const oldServer = osUpdate({ id: "f_old", name: "acme-gift-db", title: "Aurora cluster acme-gift-db: operating system update pending", apply: { ...approval, note: REFUSED_NOTE, missing_permission: "rds:ApplyPendingMaintenanceAction" } });
    await mockApi(page, { overview: overviewWith([unapproved, waiting, refused, oldServer, applied]) });
    await page.goto("/security/infrastructure");
    const rows = openRows(page);
    const byName = (n: string) => rows.filter({ hasText: n });
    await expect(byName("acme-books-db").getByTestId("fix-chip")).toHaveText("Needs approval");
    await expect(byName("acme-books-db").getByTestId("infra-apply")).toBeVisible();
    await expect(byName("acme-cart-db").getByTestId("infra-apply-stage")).toHaveText("Approved · waiting its turn");
    await expect(byName("acme-cart-db").getByTestId("infra-apply-note")).toContainText("Waits for staging-cart-db");
    await expect(byName("acme-search-db").getByTestId("infra-apply-stage")).toHaveText("Approved · AWS refused");
    await expect(byName("acme-search-db").getByTestId("infra-apply-note")).toContainText("not in the available state");
    await expect(byName("acme-gift-db").getByTestId("infra-apply-stage")).toHaveAttribute("data-stage", "blocked_on_access");
    await expect(rows).not.toContainText(["Applied by CoderHelm"]);
    // Applied only under Fixed / Removed, confirmed by the read.
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /Fixed \/ Removed/ }).click();
    const closed = page.getByRole("list", { name: "Fixed or removed findings" }).getByTestId("infra-row");
    await expect(closed.getByTestId("infra-closed")).toHaveAttribute("data-stage", "applied");
    await expect(closed.getByTestId("infra-closed")).toContainText("Applied, confirmed");
  });

  test("without an access link the step points at the account in Settings", async ({ page }) => {
    await mockApi(page, { overview: overviewWith([blocked()], [account({ apply_access_url: null, update_url: null })]) });
    await page.goto("/security/infrastructure");
    const step = openRows(page).first().getByTestId("apply-access");
    await expect(step.getByTestId("apply-access-link")).toHaveCount(0);
    await expect(step.getByTestId("apply-access-settings")).toHaveAttribute("href", new RegExp(`/settings/integrations/aws/?\\?account=${ACCOUNT}$`));
  });

  // Before and after pictures, when E2E_STAGE_SHOTS is set: dark, 1440 and
  // 390 wide, the waiting-for-access row with its details open.
  test("screenshots", async ({ page }) => {
    const dir = process.env.E2E_STAGE_SHOTS;
    test.skip(!dir, "E2E_STAGE_SHOTS not set");
    const tag = process.env.E2E_STAGE_TAG || "after";
    await page.emulateMedia({ colorScheme: "dark" });
    // "before" replays what the server said then: the raw action in the summary and the old refusal line.
    const row0 =
      tag === "before"
        ? osUpdate({
            fix: { ...(osUpdate() as { fix: Record<string, unknown> }).fix, summary: "CoderHelm applies the operating system update (the cluster and its 1 instance) in AWS after your approval (`os-upgrade`)" },
            apply: {
              ...approval,
              missing_permission: "rds:ApplyPendingMaintenanceAction",
              note: "AWS refused: the CoderHelm role in this account may not call rds:ApplyPendingMaintenanceAction. Turn ApplyMaintenance on in the role's update stack (the account's Update link), or follow the runbook.",
            },
          })
        : blocked();
    await mockApi(page, { overview: overviewWith([row0]) });
    fs.mkdirSync(dir!, { recursive: true });
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/security/infrastructure");
      const row = openRows(page).first();
      await expect(row).toBeVisible();
      await page.addStyleTag({ content: "nextjs-portal,[data-testid=toast]{display:none!important}" });
      await row.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await row.screenshot({ path: path.join(dir!, `${tag}-row-${width}.png`) });
      await page.screenshot({ path: path.join(dir!, `${tag}-page-${width}.png`) });
    }
  });
});
