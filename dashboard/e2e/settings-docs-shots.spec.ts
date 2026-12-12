import { expect, test } from "@playwright/test";
import { capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { mockApi } from "./settings-mock";

// The Settings overview, for the docs' Settings page: every entry an owner
// sees, in its group, with its tabs and current values. Invented team and
// person. Only runs with LANDING_SHOTS_DIR set (see landing-shots-kit.ts);
// saved light and dark.

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");

test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 1500 } });

test("settings-overview: the groups, each entry's tabs and what needs attention", async ({ page }) => {
  await prepare(page);
  await mockApi(page, { role: "owner" });
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.pathname === "/api/me", (r) =>
    r.fulfill(json({ user_id: "u_1", team_id: "t_1", github_login: null, email: "sam@northwind.example", avatar_url: "", role: "owner", auth_provider: "email", mfa_enabled: true })),
  );
  await page.route((url) => url.pathname === "/api/teams", (r) => r.fulfill(json({ teams: [{ team_id: "t_1", org: "Northwind", status: "active", current: true }] })));
  await page.goto("/settings/");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.locator("#settings-group-connections")).toBeVisible();
  await capture(page, "settings-overview");
});
