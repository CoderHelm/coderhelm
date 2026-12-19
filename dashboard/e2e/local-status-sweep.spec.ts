import { test, expect, type Page } from "@playwright/test";
import { iso, LINUX, machine, me, mockLocal, runDetail, runLocal } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// The local-runs pages a person reads to know whether their machine runs
// tickets, in every state the server can report, at 1440 and 390 wide.
// Invented data: team acme, Dana Ortiz, Dana's MacBook. Only runs with
// LOCAL_SWEEP_DIR set (a picture of each page per state).

const DIR = process.env.LOCAL_SWEEP_DIR;
test.skip(!DIR, "LOCAL_SWEEP_DIR not set");

const WIDTHS = [1440, 390] as const;

async function shoot(page: Page, name: string) {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
    if (w === 390) {
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: 390, height: Math.max(844, h) });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${DIR}/${name}-${w}.png` });
    } else {
      await page.screenshot({ path: `${DIR}/${name}-${w}.png`, fullPage: true });
    }
  }
}

const V = {
  ready: { state: "ready", headline: "Ready: tickets run on this Mac.", reason: "", fix: "", fix_command: "", os: "macos" },
  not_ready: { state: "not_ready", headline: "Not running tickets: Disk encryption is off on this Mac.", reason: "Disk encryption is off on this Mac.", fix: "Turn on FileVault in System Settings, then run coderhelm fix.", fix_command: "coderhelm fix", os: "macos" },
  couldnt_check: { state: "couldnt_check", headline: "Ready: tickets run on this Mac, but CoderHelm couldn't check disk encryption.", reason: "The disk encryption check didn't answer.", fix: "Run coderhelm fix in a terminal.", fix_command: "coderhelm fix", os: "macos" },
  offline: { state: "offline", headline: "Not running tickets: this Mac isn't connected.", reason: "Last heard from 2 days ago. It may be asleep, or the runner stopped.", fix: "Open the Mac. If it's awake, run coderhelm status there.", fix_command: "coderhelm status", os: "macos" },
  paused: { state: "paused", headline: "Paused: new tickets run in CoderHelm's cloud.", reason: "You paused this Mac.", fix: "Press Resume, or run coderhelm resume.", fix_command: "coderhelm resume", os: "macos" },
  off: { state: "off", headline: "Not running tickets: Run my tickets here is off.", reason: "Run my tickets here is off.", fix: "Turn it on below, or in a terminal.", fix_command: "coderhelm settings set run-here on", os: "macos" },
} as const;

type K = keyof typeof V;

/** The machine and the person's answer for one state, as the server sends them. */
function world(k: K) {
  const base = me();
  const st = k === "couldnt_check" ? "not_ready" : k === "off" ? "ready" : k;
  const m = machine({
    state: st,
    readiness: k === "not_ready" ? ["disk_not_encrypted"] : [],
    last_seen: k === "offline" ? iso(60 * 48) : iso(0),
    running: [],
    verdict: V[k],
  });
  return me({
    machines: [m, LINUX],
    settings: { ...(base.settings as object), on: k !== "off", paused: k === "paused" },
    verdict: V[k],
    queue: [],
  });
}

for (const k of Object.keys(V) as K[]) {
  test(`your machine, ${k}`, async ({ page }) => {
    await mockLocal(page, { me: world(k) });
    await page.goto("/machine");
    await expect(page.getByTestId("control-centre")).toBeVisible();
    await shoot(page, `machine-${k}`);
  });
}

test("your machine, older server without a verdict", async ({ page }) => {
  const w = world("not_ready") as Record<string, unknown>;
  delete w.verdict;
  (w.machines as Record<string, unknown>[]).forEach((m) => delete m.verdict);
  await mockLocal(page, { me: w });
  await page.goto("/machine");
  await expect(page.getByTestId("control-centre")).toBeVisible();
  await shoot(page, "machine-noverdict");
});

test("machine settings, a clone in Documents", async ({ page }) => {
  const m = machine({
    projects: {
      repos: [{ repo: "acme/web", clones: [{ path: "~/Documents/code/web", branch: "main", uncommitted: 0, protected: true, lfs: true }], files: [], setup: [], checks: [], workdirs: [], shell: { shell: "zsh", ok: true }, ports: [] }],
    },
  });
  await mockLocal(page, { me: me({ machines: [m, LINUX] }) });
  await page.goto("/machine/settings?id=dev_mac");
  await expect(page.getByTestId("project-section")).toBeVisible();
  await shoot(page, "machine-settings");
});

test("settings, local runs", async ({ page }) => {
  await mockLocal(page, {});
  await page.goto("/settings/local-runs");
  await page.waitForTimeout(1500);
  await shoot(page, "settings-local-runs");
});

test("run page, running on the Mac", async ({ page }) => {
  await mockLocal(page, { run: runDetail(), local: runLocal() });
  await page.goto("/runs/detail?id=run_412&tab=overview");
  await page.waitForTimeout(1500);
  await shoot(page, "run-local");
});

test("for you", async ({ page }) => {
  await mockLocal(page, {});
  await page.goto("/foryou");
  await page.waitForTimeout(2000);
  await shoot(page, "foryou");
});

// The docs' pictures (docs/public/images/local-runs/machine-status.png and
// machine-status-dark.png): the top of Your machine, not ready, at the
// docs' size; bothThemes saves the light twin beside the dark one.
test("docs picture: the status at the top of Your machine", async ({ page }) => {
  await mockLocal(page, { me: world("not_ready") });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${DIR}/docs-machine-status-dark.png` });
});

// The menu's "Your Mac" in each state, at 1440 (the sidebar) and 390 (the Menu sheet).
for (const k of Object.keys(V) as K[]) {
  test(`menu, ${k}`, async ({ page }) => {
    await mockLocal(page, { me: world(k) });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/machine");
    const dot = page.getByTestId("nav-machine-status").first();
    await expect(dot).toHaveAttribute("data-state", V[k].state);
    const row = page.getByTestId("main-nav").getByRole("link", { name: /^Your/ }).first();
    await row.screenshot({ path: `${DIR}/menu-${k}-1440.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /Menu/ }).last().click().catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${DIR}/menu-${k}-390.png` });
  });
}
