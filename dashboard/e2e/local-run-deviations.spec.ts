import { expect, test } from "@playwright/test";
import { me, mockLocal, runDetail, RUN_STATES } from "./local-runs-mock";

// The run page says where a run on a person's machine left its plan, and
// why, in the run's own words. Invented data only.

test("the run page lists where the run left the plan", async ({ page }) => {
  const s = RUN_STATES["r05-running"];
  await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: me(s.me ?? {}) });
  await page.route((url) => url.pathname === "/api/local-runs/plan", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        run_id: "run_412",
        ticket: "ACME-412",
        repo: "acme/web",
        plan_version: "plan-0123456789ab",
        deviations: [
          { round: 1, task: "t2", change: "Rounded in the cart reducer", why: "The rounding helper is shared with invoices.", plan_version: "plan-0123456789ab", at: new Date().toISOString() },
          { round: 2, task: "new", change: "Added a test for gift notes", why: "The plan had none for the restored note.", plan_version: "plan-0123456789ab", at: new Date().toISOString() },
        ],
      }),
    }),
  );
  await page.goto("/runs/detail?id=run_412");
  const card = page.getByTestId("local-side-deviations");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Where it left the plan");
  await expect(card).toContainText("Rounded in the cart reducer");
  await expect(card).toContainText("Task t2, round 1: The rounding helper is shared with invoices.");
  await expect(card).toContainText("New work, round 2:");
});

test("a run that kept to its plan shows no card", async ({ page }) => {
  const s = RUN_STATES["r05-running"];
  await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: me(s.me ?? {}) });
  await page.route((url) => url.pathname === "/api/local-runs/plan", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ run_id: "run_412", ticket: "ACME-412", repo: "acme/web", deviations: [] }) }),
  );
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-side-where")).toBeVisible();
  await expect(page.getByTestId("local-side-deviations")).toHaveCount(0);
});
