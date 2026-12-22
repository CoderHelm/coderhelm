import { expect, test, type Page } from "@playwright/test";
import { machine, me, mockLocal } from "./local-runs-mock";
import { renameCompany } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Your machine right after connecting: "Pick the repos this machine runs".
// The clones the runner found on the machine come ticked, with their
// folder; the team's other repos follow, unticked. One org is named once;
// long names wrap. Later clones are suggested, never added. Invented data
// only. With PICK_SHOTS_DIR set, each state is also saved at 1440 and 390
// wide, light and dark.

const SHOTS = process.env.PICK_SHOTS_DIR;

/** A found clone, the way the runner reports it (names only). */
function found(repo: string, path: string) {
  return { repo, clones: [{ path, branch: "main" }], files: [], setup: [], checks: [], workdirs: [], shell: {}, ports: [] };
}

/** Just connected: one machine, nothing run, nothing picked, these clones found. */
async function open(page: Page, opts: { team: string[]; found?: { repo: string; path: string }[]; picked?: string[]; machineRepos?: { repo: string; ready: boolean }[] }) {
  const base = me();
  const m = machine({ repos: opts.machineRepos ?? [], running: [], projects: { repos: (opts.found ?? []).map((f) => found(f.repo, f.path)), copies: 0, disk_mb: 0 } });
  const db = await mockLocal(page, { me: me({ machines: [m], queue: [], recent: [], stats: null, settings: { ...(base.settings as object), repos: opts.picked ?? [] } }) });
  // The team's repos, after mockLocal's own answer (the later route wins).
  await page.route((url) => url.pathname === "/api/repos", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ repos: opts.team.map((name) => ({ name, enabled: true, ticket_source: "jira" })) }) }),
  );
  await page.goto("/machine");
  return db;
}

async function shot(page: Page, name: string, testId = "pick-repos") {
  if (!SHOTS) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), scheme);
    for (const width of [1440, 390]) {
      // The whole page on screen, so the phone's fixed tab bar sits at the bottom, not over the card.
      await page.setViewportSize({ width, height: 1000 });
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height: Math.max(1000, h) });
      await renameCompany(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const box = await page.getByTestId(testId).boundingBox();
      if (!box) continue;
      const pad = 16;
      await page.screenshot({
        path: `${SHOTS}/${name}-${width}-${scheme}.png`,
        fullPage: true,
        clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(width, box.width + 2 * pad), height: box.height + 2 * pad },
      });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

const saves = (db: Awaited<ReturnType<typeof mockLocal>>) =>
  db.calls.filter((c) => c.method === "PUT" && /me\/settings$/.test(c.path)).map((c) => (c.body as { repos: string[] }).repos);

test("found clones come ticked with their folder, the rest follow unticked, and the defaults save in one click", async ({ page }) => {
  const db = await open(page, {
    team: ["acme/web", "acme/api", "acme/billing", "acme/mobile", "fernway/infra"],
    found: [
      { repo: "acme/web", path: "~/code/web" },
      { repo: "acme/api", path: "~/code/api" },
    ],
  });
  const pick = page.getByTestId("pick-repos");
  await expect(pick).toHaveAttribute("data-found", "2");
  const foundList = pick.getByTestId("pick-found");
  await expect(foundList).toContainText("Found on this Mac");
  await expect(foundList.getByTestId("pick-repo")).toHaveCount(2);
  for (const box of await foundList.getByTestId("pick-repo").all()) await expect(box).toBeChecked();
  await expect(foundList).toContainText("~/code/web");
  await expect(foundList).toContainText("~/code/api");
  const others = pick.getByTestId("pick-others");
  await expect(others).toContainText("Other repos you can access");
  await expect(others.getByTestId("pick-repo")).toHaveCount(3);
  for (const box of await others.getByTestId("pick-repo").all()) await expect(box).not.toBeChecked();
  // Two orgs: full names, no org line.
  await expect(pick.getByTestId("pick-org")).toHaveCount(0);
  await expect(others.getByText("fernway/infra", { exact: true })).toBeVisible();
  // The defaults, saved with one click.
  const save = page.getByTestId("pick-repos-save");
  await expect(save).toHaveText("Run these 2 here");
  await save.click();
  await expect.poll(() => saves(db)).toEqual([["acme/api", "acme/web"]]);
  await expect(page.getByText("2 repos saved")).toBeVisible();
  await expect(page.getByTestId("machine-ready")).toBeVisible();
});

test("one org is named once and each row shows only the repo name, wrapped, never cut", async ({ page }) => {
  const org = "northwind-logistics-platform";
  const team = [`${org}/fulfillment-orchestration-service`, `${org}/terraform_deployment_pipelines_shared`, `${org}/warehouse-slotting-optimizer-api`, `${org}/docs`];
  await open(page, { team, found: [{ repo: `${org}/warehouse-slotting-optimizer-api`, path: "~/src/northwind/warehouse-slotting-optimizer-api" }] });
  const pick = page.getByTestId("pick-repos");
  await expect(pick.getByTestId("pick-org")).toHaveText(org);
  const names = await pick.getByTestId("pick-repo-name").allTextContents();
  expect(names).toEqual(["warehouse-slotting-optimizer-api", "docs", "fulfillment-orchestration-service", "terraform_deployment_pipelines_shared"]);
  // Nothing is cut: no ellipsis, the whole name fits its box.
  for (const el of await pick.getByTestId("pick-repo-name").all()) {
    const cut = await el.evaluate((n) => n.scrollWidth > n.clientWidth + 1 || getComputedStyle(n).textOverflow === "ellipsis");
    expect(cut).toBe(false);
  }
  await expect(pick.getByTestId("pick-repo").first()).toHaveAccessibleName(`${org}/warehouse-slotting-optimizer-api`);
  await shot(page, "pick-repos-one-org-long");
  // On a phone too.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const el of await pick.getByTestId("pick-repo-name").all()) {
    expect(await el.evaluate((n) => n.scrollWidth > n.clientWidth + 1)).toBe(false);
  }
  const path = pick.getByTestId("pick-repo-path").first();
  expect(await path.evaluate((n) => n.scrollWidth > n.clientWidth + 1)).toBe(false);
});

test("a person can untick a found clone and tick another before saving", async ({ page }) => {
  const db = await open(page, { team: ["acme/web", "acme/api", "acme/billing"], found: [{ repo: "acme/web", path: "~/code/web" }] });
  const pick = page.getByTestId("pick-repos");
  await expect(page.getByTestId("pick-repos-save")).toHaveText("Run it here");
  await pick.getByRole("checkbox", { name: "acme/web" }).uncheck();
  await expect(page.getByTestId("pick-repos-save")).toBeDisabled();
  await pick.getByRole("checkbox", { name: "acme/billing" }).check();
  await page.getByTestId("pick-repos-save").click();
  await expect.poll(() => saves(db)).toEqual([["acme/billing"]]);
});

test("nothing found: says how to add one, and lists every repo unticked", async ({ page }) => {
  await open(page, { team: ["acme/web", "acme/api"] });
  const pick = page.getByTestId("pick-repos");
  await expect(pick).toHaveAttribute("data-found", "0");
  await expect(pick.getByTestId("pick-none-found")).toContainText("coderhelm add");
  await expect(pick.getByTestId("pick-found")).toHaveCount(0);
  await expect(pick.getByTestId("pick-others")).toContainText("Repos you can access");
  for (const box of await pick.getByTestId("pick-repo").all()) await expect(box).not.toBeChecked();
  await expect(page.getByTestId("pick-repos-save")).toBeDisabled();
  await shot(page, "pick-repos-none-found");
});

test("sparse: one repo, found here", async ({ page }) => {
  await open(page, { team: ["acme/web"], found: [{ repo: "acme/web", path: "~/code/web" }] });
  const pick = page.getByTestId("pick-repos");
  await expect(pick.getByTestId("pick-org")).toHaveText("acme");
  await expect(pick.getByTestId("pick-others")).toHaveCount(0);
  await expect(page.getByTestId("pick-repos-save")).toHaveText("Run it here");
  await shot(page, "pick-repos-sparse");
});

test("the docs picture: found and others", async ({ page }) => {
  await open(page, {
    team: ["acme/web", "acme/api", "acme/billing", "acme/mobile", "acme/design-system", "acme/infra"],
    found: [
      { repo: "acme/web", path: "~/code/web" },
      { repo: "acme/api", path: "~/code/api" },
    ],
  });
  await expect(page.getByTestId("pick-found").getByTestId("pick-repo")).toHaveCount(2);
  await shot(page, "pick-repos-found");
});

test("a clone found after repos were picked is suggested with Add, never added by itself", async ({ page }) => {
  const db = await open(page, {
    team: ["acme/web", "acme/api", "acme/docs"],
    picked: ["acme/web"],
    machineRepos: [{ repo: "acme/web", ready: true }],
    found: [
      { repo: "acme/web", path: "~/code/web" },
      { repo: "acme/docs", path: "~/code/docs" },
    ],
  });
  await expect(page.getByTestId("pick-repos")).toHaveCount(0);
  const s = page.getByTestId("found-suggestions");
  await expect(s).toContainText("Also on this Mac, not picked");
  await expect(s.getByTestId("found-suggestion")).toHaveCount(1);
  await expect(s).toContainText("acme/docs");
  await expect(s).toContainText("~/code/docs");
  expect(saves(db)).toEqual([]);
  await shot(page, "pick-repos-suggested", "machine-repos");
  await s.getByRole("button", { name: "Add acme/docs" }).click();
  await expect.poll(() => saves(db)).toEqual([["acme/web", "acme/docs"]]);
});

test("the machine's settings list a found clone that isn't picked, off, with its folder", async ({ page }) => {
  const base = me();
  const m = machine({ repos: [{ repo: "acme/web", ready: true }], projects: { repos: [found("acme/billing", "~/code/billing")], copies: 0, disk_mb: 0 } });
  await mockLocal(page, { me: me({ machines: [m], settings: { ...(base.settings as object), repos: ["acme/web"] } }) });
  await page.goto("/machine/settings?id=dev_mac");
  const section = page.locator("#repos");
  await expect(section).toContainText("acme/billing");
  await expect(section).toContainText("Found on this Mac at ~/code/billing. Turn it on to run it here.");
});
