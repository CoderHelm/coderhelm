import { test, expect, type Page } from "@playwright/test";
import { iso, machine, me, mockLocal, policy, progress, runDetail, runLocal, LINUX } from "./local-runs-mock";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Local services: the run page's panel, the person's "Docker and local
// services" settings and the admin's Docker bounds, from invented data (team
// acme, Dana Ortiz, ACME-412 in acme/web). With SERVICES_SHOTS_DIR set, each
// screen is also saved at 1440 wide.

const DIR = process.env.SERVICES_SHOTS_DIR;

/** The whole page from the top, and the part this spec is about on its own. */
async function shot(page: Page, name: string, part: string) {
  if (!DIR) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
  await partPicture(page, page.locator(part).first(), `${DIR}/${name}-part.png`);
}

test.use({ viewport: { width: 1440, height: 1000 } });

const SERVICES = {
  on: true,
  registries: ["docker.io/library/*", "ghcr.io/acme/*"],
  builds: false,
  max_cpus: 4,
  max_memory_gb: 4,
  max_disk_gb: 10,
  max_minutes: 30,
  engines: ["docker_desktop", "colima", "orbstack", "podman"],
  require_isolated_engine: false,
  job_container: false,
};

const used = (over: Record<string, unknown> = {}) => ({
  state: "running",
  engine: "Docker Desktop 4.52",
  source: "docker-compose.yml",
  services: [
    { name: "postgres", image: "postgres:16.4", state: "healthy", port: "127.0.0.1:55432", memory_mb: 312, peak_memory_mb: 312 },
    { name: "redis", image: "redis:7.4", state: "healthy", port: "127.0.0.1:56379", memory_mb: 9, peak_memory_mb: 9 },
  ],
  limits: { cpus: 2, memory_gb: 2, disk_gb: 5, max_minutes: 30 },
  minutes: 11,
  disk_mb: 640,
  ready_seconds: 9,
  ...over,
});

test("the run page shows what the round's services were", async ({ page }) => {
  const events = [...progress(1, 2), { seq: 40, at: iso(2), kind: "services", used: used() }];
  await mockLocal(page, { local: runLocal({ progress: events, round: 2 }), run: runDetail() });
  await page.goto("/runs/detail?id=run_412");
  const panel = page.getByTestId("local-services");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Local services");
  await expect(panel).toContainText("Docker Desktop 4.52 on Dana's MacBook");
  await expect(panel).toContainText("Limit 2 CPUs, 2 GB, 5 GB disk");
  await expect(panel.getByTestId("local-service-row")).toHaveCount(2);
  await expect(panel).toContainText("127.0.0.1:55432");
  await expect(panel).toContainText("Stopped and removed with their volumes when the round ends.");
  await expect(page.getByTestId("local-timeline")).toContainText("Started postgres and redis from docker-compose.yml: both healthy in 9 s");
  await shot(page, "run-local-services", '[data-testid="local-services"]');
});

test("a refused compose file says which setting, and the round goes on", async ({ page }) => {
  const events = [...progress(1, 2), { seq: 40, at: iso(2), kind: "services", used: used({ state: "refused", services: [], note: "The compose file was refused: service web sets privileged." }) }];
  await mockLocal(page, { local: runLocal({ progress: events }), run: runDetail() });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-services-note")).toContainText("service web sets privileged");
  await expect(page.getByTestId("local-services-note")).toContainText("The round went on without them");
});

test("services are on for a repo nobody chose, within the team's bounds, and turning them off is kept", async ({ page }) => {
  const db = await mockLocal(page, {
    policy: policy({ services: SERVICES }),
    me: me({ machines: [machine({ docker: { state: "running", engine: "Docker Desktop 4.52" } }), LINUX] }),
  });
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("machine-services-on");
  await expect(row).toContainText("Start this repo's services for tests");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row).toContainText("Docker Desktop 4.52, running");
  await expect(row).toContainText("2 CPUs, 2 GB memory, 5 GB disk, as your team allows");
  await expect(page.getByTestId("machine-services-pull")).toContainText("Docker Hub official images, ghcr.io/acme");
  await shot(page, "settings-person-services", "#services");
  await row.getByRole("switch").click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").length).toBe(1);
  const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
  const saved = (put?.body as { services?: Record<string, { repo: string; on: boolean }[]> }).services?.dev_mac ?? [];
  expect(saved.map((c) => [c.repo, c.on])).toEqual([["acme/web", false]]);
});

test("services are on for a team that never chose", async ({ page }) => {
  await mockLocal(page, { policy: policy() });
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("machine-services-on");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row).not.toContainText("When an admin turns it on");
});

test("services an admin turned off say who and when", async ({ page }) => {
  await mockLocal(page, { policy: policy({ services: { ...SERVICES, on: false }, turned_off: [{ what: "services", by: "Priya Nair", at: "2026-12-03T15:00:00Z" }] }) });
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("machine-services-on");
  await expect(row).toContainText("Off, turned off by Priya Nair on Dec 3");
  await expect(row.getByRole("switch")).toBeDisabled();
});

test("an admin sets the Docker bounds and the job's own container", async ({ page }) => {
  const db = await mockLocal(page, { policy: policy({ services: { ...SERVICES, on: false } }) });
  await page.goto("/settings/local-runs");
  const on = page.getByTestId("services-on");
  await expect(on).toContainText("Never allowed");
  await expect(on).toContainText("Host folders, privileged mode, host network, the Docker socket");
  await on.getByRole("switch").click();
  await expect(page.getByTestId("services-edit")).toBeVisible();
  await page.getByTestId("services-job-container").getByRole("switch").click();
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect.poll(() => db.calls.some((c) => c.method === "PUT" && c.path === "/api/local-runs/policy")).toBe(true);
  const sent = (db.policy as { services: typeof SERVICES }).services;
  expect(sent.on).toBe(true);
  expect(sent.job_container).toBe(true);
  expect(sent.builds).toBe(false);
  await shot(page, "settings-admin-docker", "#docker");
});
