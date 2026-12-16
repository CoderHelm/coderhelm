import { expect, test } from "@playwright/test";
import { openRunState } from "./local-runs-mock";

// Work a manager assigned runs in CoderHelm's cloud until the assignee
// accepts it, and the run page says so: to the assignee in "you", with their
// Accept as the main button, and "Where it runs" shows the cloud.
// Invented data only.

test("a run someone else assigned says it runs in the cloud until the assignee accepts", async ({ page }) => {
  await openRunState(page, "assigned-elsewhere");
  await expect(page.getByText("Assigned by Sam Lee, so it runs in CoderHelm's cloud until you accept.").first()).toBeVisible();
  await expect(page.getByText("Running in CoderHelm's cloud").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Accept and run on my machine" }).or(page.getByRole("button", { name: "Accept and run on my machine" })).first()).toBeVisible();
  const where = page.getByTestId("local-side-where");
  await expect(where).toHaveAttribute("data-held", "cloud");
  await expect(where).toContainText("CoderHelm's cloud");
  await expect(where).not.toContainText("Online");
  await expect(page.getByTestId("local-side-reach")).toHaveCount(0);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/run-assigned-elsewhere.png`, fullPage: true });
});
