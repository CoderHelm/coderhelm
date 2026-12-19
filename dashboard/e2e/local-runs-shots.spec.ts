import { test, expect, type Page } from "@playwright/test";
import { mockForYou } from "./foryou-data";
import { openCourse } from "./navigator-data";
import { skipLanding } from "./needs-data";
import { LINUX, machine, me, mockLocal, openRunState } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// Pictures of the local runs screens at 1440, 1280 and on a phone, from the
// invented data in local-runs-mock.ts, to compare with the design. Only runs
// with LOCAL_SHOTS_DIR set.

const DIR = process.env.LOCAL_SHOTS_DIR;
test.skip(!DIR, "LOCAL_SHOTS_DIR not set");

const SIZES = { d1440: { width: 1440, height: 1000 }, d1280: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } } as const;
type Size = keyof typeof SIZES;

async function shot(page: Page, name: string, size: Size) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  if (size === "phone") {
    // A full-page shot draws the fixed tab bar where the screen ends, in the
    // middle of the page: grow the screen to the page instead, so the bar
    // sits at the bottom as a person scrolling there sees it.
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: SIZES.phone.width, height: Math.max(SIZES.phone.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
    await page.setViewportSize(SIZES.phone);
    return;
  }
  await page.screenshot({ path: `${DIR}/${name}-${size}.png`, fullPage: true });
}

const RUNS = ["r05-running", "r03-offline-at-assign", "r07-needs-answer", "r09-moved-to-cloud", "r09b-moved-signed-out", "r09c-moved-secret-in-change", "r12-blocked-command", "r20-plan-limit", "r21-recheck-failed", "r22-review-fixes", "r25-finished", "r29-not-set-up", "r17-repo-not-allowed", "held-files", "taken-over"];

for (const size of Object.keys(SIZES) as Size[]) {
  test.describe(size, () => {
    test.use({ viewport: SIZES[size], deviceScaleFactor: size === "phone" ? 2 : 1 });

    test("your machine", async ({ page }) => {
      const db = await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null }) });
      await page.goto("/machine");
      await expect(page.getByTestId(size === "phone" ? "phone-setup" : "install-hero")).toBeVisible();
      await shot(page, size === "phone" ? "machine-phone-setup" : "machine-1-install", size);
      if (size === "phone") return;
      db.me = me();
      await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "connected", { timeout: 10_000 });
      await shot(page, "machine-3-connected", size);
      await page.getByTestId("open-machine").click();
      await expect(page.getByTestId("control-centre")).toBeVisible();
      await shot(page, "machine-control-centre", size);
    });

    test("your machine, GitHub not linked", async ({ page }) => {
      await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null, github_linked: false }) });
      await page.goto("/machine");
      await expect(page.getByTestId(size === "phone" ? "phone-setup" : "install-hero")).toBeVisible();
      if (size === "phone") return;
      await expect(page.getByTestId("waiting-github")).toBeVisible();
      await shot(page, "machine-1-install-no-github", size);
      await page.getByTestId("machine-commands-toggle").click();
      await expect(page.getByTestId("machine-command").first()).toBeVisible();
      // A full-page capture paints only what was laid out before the click, so
      // grow the screen to the opened page and take it as a person sees it.
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: SIZES[size].width, height: h });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${DIR}/machine-1-install-commands-open-${size}.png` });
      await page.setViewportSize(SIZES[size]);
      await page.goto("/machine/connect?request=req_1");
      await expect(page.getByTestId("consent-no-github")).toBeVisible();
      await shot(page, "connect-2-consent-no-github", size);
    });

    test("your machine, just connected", async ({ page }) => {
      const base = me();
      const fresh = (repos: string[], machineRepos: { repo: string; ready: boolean }[]) =>
        me({ machines: [machine({ repos: machineRepos, running: [] })], queue: [], recent: [], stats: null, settings: { ...base.settings, repos } });
      const db = await mockLocal(page, { me: fresh([], []) });
      await page.goto("/machine");
      await expect(page.getByTestId("pick-repo").first()).toBeVisible();
      await page.getByTestId("pick-repo").first().check();
      await shot(page, "machine-4-pick-repos", size);
      db.me = fresh(["acme/web", "acme/api"], [{ repo: "acme/web", ready: true }, { repo: "acme/api", ready: true }]);
      await page.reload();
      await expect(page.getByTestId("machine-ready")).toBeVisible();
      await shot(page, "machine-5-ready", size);
    });

    test("your machine, control centre and fixes", async ({ page }) => {
      const db = await mockLocal(page, { push: true });
      await page.goto("/machine");
      await expect(page.getByTestId("control-centre")).toBeVisible();
      if (size === "phone") await expect(page.getByTestId("phone-push")).toBeVisible();
      if (size === "phone") await shot(page, "machine-control-centre", size);
      db.me = me({ machines: [machine({ state: "not_ready", readiness: ["claude_signed_out"], repos: [{ repo: "acme/web", ready: false, code: "toolchain_missing", tool: "pnpm 9" }, { repo: "acme/api", ready: true }] }), LINUX] });
      await page.reload();
      await expect(page.getByTestId("machine-status")).toBeVisible();
      await shot(page, "machine-fixes", size);
    });

    test("off by team and consent", async ({ page }) => {
      await mockLocal(page, { role: "member", me: me({ team: { policy_on: false, paused: false }, machines: [] }) });
      await page.goto("/machine");
      await expect(page.getByTestId("machine-off-by-team")).toBeVisible();
      await shot(page, "machine-off-by-team", size);
      await page.goto("/machine/connect?request=req_1");
      await expect(page.getByTestId("consent-code")).toBeVisible();
      await shot(page, "connect-2-consent", size);
    });

    for (const name of RUNS) {
      test(`run ${name}`, async ({ page }) => {
        await openRunState(page, name);
        await expect(page.getByTestId("local-headline")).toBeVisible();
        await shot(page, `run-${name}`, size);
      });
    }

    test("for you", async ({ page }) => {
      await mockForYou(page, "busy", []);
      await mockLocal(page);
      await page.addInitScript(() => window.localStorage.setItem("coderhelm.foryou.open", JSON.stringify(["sprint", "suggested", "later", "stats"])));
      await skipLanding(page);
      await page.goto("/foryou");
      await expect(page.getByTestId("fy-local")).toBeVisible();
      await shot(page, "foryou", size);
      await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
      await page.getByTestId("fy-give").click();
      await expect(page.getByTestId("give-where")).toBeVisible();
      await page.getByTestId("give-where").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${DIR}/foryou-give-menu-${size}.png` });
    });

    test("for you, not set up", async ({ page }) => {
      await mockForYou(page, "busy", []);
      await mockLocal(page, { me: me({ machines: [] }) });
      await skipLanding(page);
      await page.goto("/foryou");
      await expect(page.getByTestId("fy-local-banner")).toBeVisible();
      await shot(page, "foryou-not-set-up", size);
    });

    test("navigator", async ({ page }) => {
      await openCourse(page, "scrum", SIZES[size], [], {
        mutate: (d) => {
          const people = ["Dana's MacBook", "sam-thinkpad"];
          d.items.forEach((it, i) => {
            if (i % 2 === 0) {
              it.runs_on = i % 2 === 0 ? { executor: "local", machine_name: people[i % 2 === 0 ? 0 : 1], task: (i % 4) + 1, of: 5 } : { executor: "cloud", task: 2, of: 4 };
            }
          });
        },
      });
      await expect(page.getByTestId("navigator-where")).toBeVisible();
      await shot(page, "navigator-sprint", size);
    });

    test("setup, admin, notifications, learning", async ({ page }) => {
      await mockLocal(page, { push: true });
      await page.goto("/settings/local-runs");
      await expect(page.getByTestId("local-machine-row").first()).toBeVisible();
      await shot(page, "admin-local-runs", size);
      await page.goto("/machine/settings?id=dev_mac");
      await expect(page.getByTestId("machine-settings-page")).toBeVisible();
      await shot(page, "runner-settings", size);
      await page.goto("/settings/notifications");
      await expect(page.getByText("Quiet hours").first()).toBeVisible();
      await expect(page.getByTestId("notify-health-push")).toBeVisible();
      await shot(page, "notification-settings", size);
      await page.goto("/learning?view=where");
      await expect(page.getByText("Local coder pool").first()).toBeVisible();
      await shot(page, "learning", size);
    });
  });
}
