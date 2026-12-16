import { expect, test } from "@playwright/test";
import { openRunState } from "./local-runs-mock";

// Work a manager assigned runs in CoderHelm's cloud until the assignee takes
// it, and the run page says so. Invented data only.

test("a run someone else assigned says it runs in the cloud until the assignee accepts", async ({ page }) => {
  await openRunState(page, "assigned-elsewhere");
  await expect(page.getByText("Assigned by Sam Lee, so it runs in CoderHelm's cloud until").first()).toBeVisible();
  await expect(page.getByText("Running in CoderHelm's cloud").first()).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/run-assigned-elsewhere.png`, fullPage: true });
});
