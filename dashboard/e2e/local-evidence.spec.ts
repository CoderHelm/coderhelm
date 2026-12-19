import { test, expect, type Page } from "@playwright/test";
import { skipLanding } from "./needs-data";
import { openEvidenceState } from "./local-evidence-data";
import { mockLocal, policy } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// A CI fix round on a person's machine: reproducing the failed check, the
// proof after the fix (a note, never a pass), a check that can't run on a
// laptop, and a machine's pass that CI failed. Invented data only. With
// EVIDENCE_SHOTS_DIR set, each state is also pictured at 1440 wide.

const DIR = process.env.EVIDENCE_SHOTS_DIR;

test.beforeEach(async ({ page }) => {
  await skipLanding(page);
});

async function shot(page: Page, name: string) {
  if (!DIR) return;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
}

test("reproducing the failed check on the machine", async ({ page }) => {
  await openEvidenceState(page, "v2-r01-ci-repro");
  await expect(page.getByTestId("local-headline")).toHaveText("Reproducing the failed check on Dana's MacBook");
  await expect(page.getByTestId("local-why")).toContainText("test (node 22) failed on #1287");
  const steps = page.getByTestId("local-repro-progress");
  await expect(steps).toContainText("Read the failure");
  await expect(steps).toContainText("Matched the job's setup");
  await expect(steps).toContainText("pnpm vitest run web/src/cart/SaveForLater.test.tsx");
  await expect(steps).toContainText("failed: 1 of 24");
  await expect(page.getByTestId("local-actions").getByRole("button", { name: "Send to cloud" })).toBeVisible();
  // The old promise of docker services is gone.
  await expect(page.getByText("Local services like docker compose")).toHaveCount(0);
  await shot(page, "v2-r01-ci-repro");
});

test("the proof after the fix is a note, never a pass", async ({ page }) => {
  await openEvidenceState(page, "v2-r02-repro-proof");
  await expect(page.getByTestId("local-headline")).toHaveText("Fixed on Dana's MacBook. CoderHelm's CI is checking it");
  const panel = page.getByTestId("local-evidence");
  await expect(panel.getByRole("heading", { name: "Reproduced locally, then passed locally" })).toBeVisible();
  await expect(panel.getByTestId("evidence-trust")).toHaveText("Checked on Dana's MacBook only");
  await expect(panel).toContainText("A laptop's result is a note for people, never a pass.");
  await expect(panel).toContainText("exit 1, 1 of 24 failed, the same test as CI");
  await expect(panel).toContainText("Same command: exit 0, 24 of 24 passed");
  await expect(panel).toContainText("The runner, not Claude");
  await expect(panel).toContainText("Tied to round 2 and commit 4be19c2");
  await page.getByTestId("evidence-tail").locator("summary").click();
  await expect(page.getByTestId("evidence-tail")).toContainText("AssertionError");
  await expect(page.getByTestId("local-actions").getByRole("link", { name: "See the commit" })).toHaveAttribute("href", /pull\/1287\/commits/);
  await shot(page, "v2-r02-repro-proof");
});

test("a check that needs secrets is worked from the log", async ({ page }) => {
  await openEvidenceState(page, "v2-r04-cannot-reproduce");
  await expect(page.getByTestId("local-headline")).toHaveText("This check can't run on a laptop, so Claude works from the log");
  await expect(page.getByTestId("local-why")).toHaveText("preview-deploy needs the team's deploy secrets and GitHub's sign-in for the cloud account. Neither ever reaches a laptop.");
  const panel = page.getByTestId("local-cannot");
  await expect(panel).toContainText("From the log only");
  await expect(panel).toContainText("secrets.VERCEL_TOKEN, and a GitHub OIDC token for the cloud account");
  await expect(panel).toContainText("Names only. Values stay on GitHub.");
  await expect(panel).toContainText("pnpm build");
  await expect(panel).toContainText("Steps that need secrets are skipped, never faked.");
  await shot(page, "v2-r04-cannot-reproduce");
});

test("passed on the machine, failed in CI, side by side", async ({ page }) => {
  await openEvidenceState(page, "v2-r05-differs");
  await expect(page.getByTestId("local-headline")).toHaveText("Passed on Dana's MacBook, failed in CI");
  await expect(page.getByTestId("local-why")).toHaveText("restores the gift note fails in CI after the fix. The likeliest difference is the time zone: the test builds a date at midnight.");
  const table = page.getByTestId("local-differs");
  await expect(table).toContainText("America/New_York");
  await expect(table).toContainText("UTC");
  await expect(table).toContainText("passed 3 of 3 times");
  await expect(table).toContainText("failed 1 of 1");
  await expect(table.locator("[data-likeliest=true]")).toContainText("Time zone");
  await expect(page.getByTestId("local-actions").getByRole("button", { name: "Fix on my MacBook" })).toBeVisible();
  await expect(page.getByTestId("local-actions").getByRole("button", { name: "Fix in the cloud" })).toBeVisible();
  await shot(page, "v2-r05-differs");
});

test("admins set CI on machines and what machines send back", async ({ page }) => {
  const db = await mockLocal(page, { policy: policy({ ci_reproduce: true, evidence_max_mb: 20 }) });
  await page.goto("/settings/local-runs");
  await expect(page.getByText("Reproduce failed checks on machines")).toBeVisible();
  await expect(page.getByText("Logs are cut to their last 8 KB after secrets are removed.")).toBeVisible();
  expect(db.policy.ci_reproduce).toBe(true);
  if (DIR) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByText("CI on machines").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/v2-settings-admin-ci.png`, fullPage: true });
  }
});
