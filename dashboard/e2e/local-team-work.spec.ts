import { test, expect, type Locator, type Page, type Route } from "@playwright/test";
import { iso, machine, me, mockLocal, runDetail, runLocal } from "./local-runs-mock";
import { captureArea, prepare, SHOTS_DIR as LANDING } from "./landing-shots-kit";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// "Where work runs": the admin's table, a person's "Run team work here" on
// Your machine, and the run page's team work line. Invented data: team acme,
// Dana Ortiz and Sam Lee. With TEAM_SHOTS_DIR set, each screen is also
// pictured at 1440 and on a phone.

const DIR = process.env.TEAM_SHOTS_DIR;

// With LANDING_SHOTS_DIR set, the admin's table is also pictured for
// coderhelm.com (landing-shots-kit.ts): light, at 2x, in the site's font.
if (LANDING) {
  test.use({ deviceScaleFactor: 2 });
  test.beforeEach(({ page }) => prepare(page));
}
const SIZES = { desktop: { width: 1440, height: 1000 }, phone: { width: 390, height: 844 } } as const;

async function shot(page: Page, name: string, part?: Locator) {
  if (!DIR) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
  for (const [size, vp] of Object.entries(SIZES)) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(300);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
    // Cropped from the grown screen: nothing fixed (the header, the phone's
    // tab bar) lands across it.
    if (part) await partPicture(page, part, `${DIR}/${name}-${size}-crop.png`);
  }
  await page.setViewportSize(SIZES.desktop);
}

const SAM = { device_id: "dev_sam", machine_name: "Mac Studio", person_name: "Sam Lee", state: "ready", team_work: ["security", "alert", "flaky_test"] };
const DANA = { device_id: "dev_mac", machine_name: "Dana's MacBook", person_name: "Dana Ortiz", state: "offline", team_work: [] as string[] };

const LABELS: Record<string, string> = {
  assigned: "Tickets assigned to someone", unassigned: "Tickets nobody is assigned to", security: "Security fixes", aws_vulnerability: "AWS vulnerabilities",
  alert: "Alerts", flaky_test: "Flaky tests", ci_and_review: "CI fixes and review rounds", maintenance: "Maintenance", voyage: "Voyages items",
};
const KINDS = Object.keys(LABELS);
const HAS = new Set(["assigned", "voyage", "ci_and_review"]);

function view(rows: { kind: string; place: string; device_id?: string }[], machines = [SAM, DANA]) {
  return {
    machines,
    rows: KINDS.map((k) => {
      const r = rows.find((x) => x.kind === k);
      const m = r?.device_id ? machines.find((x) => x.device_id === r.device_id) : undefined;
      return {
        kind: k, label: LABELS[k], has_assignee: HAS.has(k), default: !r,
        place: r?.place ?? (k === "assigned" || k === "voyage" ? "assignee" : "cloud"),
        ...(r?.device_id ? { device_id: r.device_id, machine_name: m?.machine_name, person_name: m?.person_name, set_by: "Dana Ortiz" } : {}),
        ...(m && !m.team_work.includes(k) ? { problem: `${m.person_name.split(" ")[0]} turned this kind off on ${m.machine_name}: these run in CoderHelm's cloud until it is on again or you pick another machine.` } : {}),
      };
    }),
  };
}

async function mockRoutes(page: Page, start: ReturnType<typeof view>) {
  const db = { view: start, saved: [] as unknown[] };
  await page.route((url) => url.pathname === "/api/local-runs/work-routes", async (route: Route) => {
    const req = route.request();
    if (req.method() === "PUT") {
      const body = req.postDataJSON() as { rows: { kind: string; place: string; device_id?: string }[] };
      db.saved.push(body);
      db.view = view(body.rows);
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(db.view) });
  });
  return db;
}

test("the admin picks where each kind of work runs, and only a consenting machine can be picked", async ({ page }) => {
  const routes = await mockRoutes(page, view([{ kind: "alert", place: "machine", device_id: "dev_sam" }]));
  await mockLocal(page);
  await page.goto("/settings/local-runs");
  const section = page.getByTestId("where-work-runs");
  await expect(section).toBeVisible();
  for (const k of KINDS) await expect(page.getByTestId(`wwr-row-${k}`)).toContainText(LABELS[k]);
  await expect(page.getByTestId("wwr-choice-alert")).toContainText("Sam's Mac Studio");
  await expect(page.getByTestId("wwr-choice-assigned")).toContainText("The assignee's machine");
  await shot(page, "team-1-settings-table", section);
  if (LANDING) {
    const top = await section.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const bottom = await section.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    await captureArea(page, "where-work-runs", section, top, bottom);
  }

  await page.getByTestId("wwr-choice-security").click();
  // Dana allows no team work on her MacBook: it can't be picked.
  await expect(page.getByRole("option", { name: /Dana's MacBook/ })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("option", { name: /The assignee's machine/ })).toHaveCount(0);
  await page.getByRole("option", { name: /Sam's Mac Studio/ }).click();
  await page.getByTestId("wwr-save").click();
  await expect.poll(() => routes.saved.length).toBe(1);
  expect(routes.saved[0]).toEqual({
    rows: [
      { kind: "security", place: "machine", device_id: "dev_sam" },
      { kind: "alert", place: "machine", device_id: "dev_sam" },
    ],
  });
  await expect(page.getByTestId("wwr-choice-security")).toContainText("Sam's Mac Studio");
});

test("a row whose machine's owner turned the kind off says so", async ({ page }) => {
  const off = { ...SAM, team_work: ["security"] };
  await mockRoutes(page, view([{ kind: "alert", place: "machine", device_id: "dev_sam" }], [off, DANA]));
  await mockLocal(page);
  await page.goto("/settings/local-runs");
  await expect(page.getByTestId("wwr-problem-alert")).toContainText("Sam turned this kind off on Mac Studio");
});

test("a person turns on team work for their machine, with what it means", async ({ page }) => {
  const db = await mockLocal(page, { me: me({ machines: [machine({ running: [{ run_id: "run_7", ticket_key: "SEC-3F2A", team: "Team work: Security fix for Bump lodash, routed by Priya Nair" }] })] }) });
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("setting-team-work");
  await expect(row).toContainText("Run team work on this Mac");
  await expect(row).toContainText("your own Claude plan");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("team-work-running")).toContainText("routed by Priya Nair");
  await row.getByRole("switch").click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").length).toBe(1);
  const put = db.calls.find((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings")!.body as { team_work: Record<string, string[]> };
  expect(put.team_work.dev_mac).toEqual(KINDS);
  await expect(page.getByTestId("team-work-security")).toBeVisible();
  // One kind off.
  await page.getByTestId("team-work-maintenance").getByRole("switch").click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").length).toBe(2);
  await shot(page, "team-2-machine-consent", page.locator("#team-work"));
});

test("the run page says it is team work and who routed it", async ({ page }) => {
  await mockLocal(page, {
    run: runDetail({ ticket_id: "SEC-3F2A9C01B7DE", title: "Bump lodash to 4.17.21 [SECURITY]", ticket_source: "alert", created_at: iso(12) }),
    local: runLocal({ route_reason: "team_machine", team: { kind: "security", line: "Team work: Security fix for Bump lodash to 4.17.21 [SECURITY], routed by Priya Nair", routed_by: "Priya Nair" }, can_choose_local: false }),
  });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("run-team-work")).toContainText("Team work: Security fix for Bump lodash to 4.17.21 [SECURITY], routed by Priya Nair");
  await shot(page, "team-3-run-page-line", page.getByTestId("run-team-work"));
});

test("team work that went to the cloud says why on the run page", async ({ page }) => {
  await mockLocal(page, {
    run: runDetail({ ticket_id: "SEC-3F2A9C01B7DE", title: "Bump lodash to 4.17.21 [SECURITY]", ticket_source: "alert", status: "running" }),
    local: runLocal({ executor: "cloud", state: undefined, route_reason: "team_machine_offline", machine_name: "Mac Studio", person_name: "Sam Lee", progress: [], can_choose_local: false, team: { kind: "security", line: "Team work: Security fix for Bump lodash to 4.17.21 [SECURITY], routed by Priya Nair" } }),
  });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("run-team-work-why")).toContainText("Mac Studio was offline, so it runs in CoderHelm's cloud.");
  await shot(page, "team-4-run-page-fallback", page.getByTestId("run-team-work"));
});
