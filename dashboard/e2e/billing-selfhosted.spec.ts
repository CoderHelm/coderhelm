import { expect, test } from "@playwright/test";
import { mock4c } from "./billing-4c-mock";

// A self-hosted install has no billing (spec 5, 16.9, 16.10; PW-70, PW-71):
// Settings, System says it is free, the billing pages aren't there, nothing
// asks the billing API, and no page ever loads anything from stripe.com.

const OWNER = { user_id: "u_1", team_id: "t_1", github_login: null, email: "owner@example.org", name: "Dana Lee", avatar_url: "", role: "owner", capabilities: ["view", "own_account", "billing.view", "billing.manage"], platform_admin: true };

test("PW-70: Settings, System says self-hosted is free, and no billing page exists", async ({ page }) => {
  const db = await mock4c(page, { selfHosted: true, me: OWNER });
  await page.goto("/settings/system");
  await expect(page.getByTestId("self-hosted-free")).toHaveText("Self-hosted: free. No plan, no limits.");
  for (const path of ["/settings/billing/upgrade", "/relay/billing?l=TEST_TOKEN", "/relay/billing?install=ins_TEST_PROD"]) {
    await page.goto(path);
    await expect(page.getByText("Page not found")).toBeVisible();
  }
  await page.goto("/admin/billing/teams?id=TEAM%23acme");
  await expect(page.getByText("Page not found")).toBeVisible();
  expect(db.billing.calls.filter((c) => c.path.startsWith("/api/billing"))).toEqual([]);
  expect(db.calls.filter((c) => c.path.startsWith("/api/relay") || c.path.startsWith("/api/admin/billing"))).toEqual([]);
});

test("PW-70: the hosted dashboard doesn't show the self-hosted line", async ({ page }) => {
  await mock4c(page, { selfHosted: false, me: OWNER });
  await page.goto("/settings/system");
  await expect(page.getByTestId("self-hosted-free")).toHaveCount(0);
});

test("PW-71: no page of a self-hosted install asks stripe.com for anything", async ({ page }) => {
  const db = await mock4c(page, { selfHosted: true, me: OWNER });
  const stripe: string[] = [];
  page.on("request", (r) => {
    if (/(^|\.)stripe\.com$/.test(new URL(r.url()).hostname)) stripe.push(r.url());
  });
  for (const path of ["/", "/settings/system", "/settings/billing", "/settings/billing/upgrade", "/settings/billing/card", "/relay/billing?l=TEST_TOKEN", "/admin"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(stripe).toEqual([]);
  expect(db.billing.stripeRequests).toEqual([]);
});
