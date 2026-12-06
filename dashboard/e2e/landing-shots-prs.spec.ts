import { expect, test } from "@playwright/test";
import { capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { mockOverview } from "./prs-overview-mock";
import { hideDevOverlay, mockInbox, skipLanding } from "./inbox-data";

// The Pull requests pages, and the same list and a merge on a phone, for
// coderhelm.com, from the same made up data as prs.spec.ts,
// prs-overview.spec.ts and phone-inbox.spec.ts (team Acme, invented people).
// Only runs with LANDING_SHOTS_DIR set (see landing-shots-kit.ts).

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));

test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });

  // Wide enough for the list and the open pull request side by side.
  test("prs: grouped by whose turn it is, one open beside the list", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockOverview(page, "normal");
    await page.goto("/prs?org=acme&pr=acme%2Fweb%23212");
    await expect(page.getByTestId("pr-row").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Path to merge" })).toBeVisible();
    await capture(page, "prs");
  });

  test("prs-overview: the written summary of the org's pull requests", async ({ page }) => {
    await mockOverview(page, "normal");
    await page.goto("/prs/overview?org=acme");
    await expect(page.getByTestId("overview-summary")).toBeVisible();
    // The page title and the summary, under the tabs.
    await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, "prs-overview");
  });
});

test.describe("phone", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 375, height: 812 } });

  test("phone-prs: the Pull requests list above the bottom bar", async ({ page }) => {
    await mockOverview(page, "normal");
    await skipLanding(page);
    await page.goto("/prs?org=acme");
    await expect(page.getByTestId("pr-row").first()).toBeVisible();
    await expect(page.getByTestId("phone-bar")).toBeVisible();
    await capture(page, "phone-prs");
  });

  test("phone-merge: merging a pull request from the phone", async ({ page }) => {
    await mockInbox(page);
    await hideDevOverlay(page);
    await skipLanding(page);
    await page.goto("/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1");
    await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
    await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
    await expect(page.getByRole("dialog", { name: "Merge #812?" })).toBeVisible();
    await capture(page, "phone-merge");
  });
});
