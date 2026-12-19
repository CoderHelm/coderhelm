import { expect, test } from "@playwright/test";
import { mockVoyages } from "./voyages-data";

// Create's dry run checks Jira as the person signed in, who will press
// Create. Its heading names that person, never the voyage's owner. Invented
// team fernway: Dana owns the voyage, Sam creates its tickets.

test("a teammate who isn't the owner sees the check done as them", async ({ page }) => {
  await mockVoyages(page);
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user_id: "u_sam", team_id: "t_fernway", github_login: "sam-lee", name: "Sam Lee", email: "sam@fernway.dev", avatar_url: "", role: "member", platform_admin: false, flags: {} }),
    }),
  );
  await page.goto("/voyages/new?id=v_saved&step=create");
  await expect(page.getByTestId("create-step")).toBeVisible();
  await expect(page.getByText(/^Checked against .+ just now, as Sam\.$/)).toBeVisible();
  await expect(page.getByText(/just now, as Dana\./)).toHaveCount(0);
});

test("the owner sees their own name", async ({ page }) => {
  await mockVoyages(page);
  await page.goto("/voyages/new?id=v_saved&step=create");
  await expect(page.getByText(/^Checked against .+ just now, as Dana\.$/)).toBeVisible();
});
