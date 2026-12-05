import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { hideDevOverlay, mockInbox, skipLanding } from "./inbox-data";

// Screenshots of the phone's Inbox and the flows it opens, at 375 wide, with
// the invented bookstore team, for a pull request. Written only when
// E2E_SHOTS_DIR is set; the checks are in phone-inbox.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;
const PREFIX = process.env.E2E_SHOTS_PREFIX ?? "phone2-";

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(DIR!, `${PREFIX}${name}.png`) });
}

test("phone screenshots: the Inbox, its states and its flows", async ({ page }) => {
  test.skip(!DIR, "E2E_SHOTS_DIR is not set");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await mockInbox(page);
  await hideDevOverlay(page);
  await skipLanding(page);

  await page.goto("/inbox");
  await expect(page.getByTestId("inbox-row")).toHaveCount(8);
  // The count on the Inbox tab is read a moment after the page.
  await expect(page.getByTestId("phone-bar-inbox")).toHaveAccessibleName(/decisions wait on you/);
  await shot(page, "inbox");

  await page.goto("/inbox/answer?run=run_q1");
  await expect(page.getByRole("button", { name: "Books only" })).toBeVisible();
  await page.getByRole("button", { name: "Books only" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "answer");

  await page.goto("/inbox/pr?repo=acme%2Fweb&number=812&run=run_m1");
  await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
  await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
  await expect(page.getByRole("dialog", { name: "Merge #812?" })).toBeVisible();
  await shot(page, "merge-sheet");
  await page.keyboard.press("Escape");

  await page.goto("/runs/detail?id=run_w1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "run-detail");

  await page.goto("/inbox");
  await page.getByTestId("phone-bar-menu").click();
  await page.getByRole("searchbox", { name: "Search the menu" }).fill("sec");
  await expect(page.getByTestId("menu-search-results")).toBeVisible();
  await shot(page, "menu-search");
  await page.keyboard.press("Escape");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockInbox(page, { runs: "empty", approvals: "empty", plans: "empty", prs: "empty", security: "empty" });
  await page.goto("/inbox");
  await expect(page.getByTestId("inbox-empty")).toBeVisible();
  await shot(page, "inbox-empty");
});
