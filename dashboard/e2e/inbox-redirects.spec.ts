import { expect, test } from "@playwright/test";
import { mockForYou } from "./foryou-data";
import { hideDevOverlay } from "./needs-data";

// The Inbox is retired: For you holds what needs you. Every old /inbox
// address still lands somewhere real, with its query kept where the page
// moved, so old links and bookmarks keep working.

test.describe.configure({ mode: "parallel" });

const CASES: [string, RegExp][] = [
  ["/inbox", /\/foryou\/?$/],
  ["/inbox/", /\/foryou\/?$/],
  ["/inbox/answer?run=run_101a", /\/foryou\/answer\/?\?run=run_101a$/],
  ["/inbox/pr?repo=acme%2Fweb&number=482", /\/foryou\/pr\/?\?repo=acme%2Fweb&number=482$/],
  ["/inbox/settings", /\/foryou\/?$/],
  ["/inbox/some/old/page", /\/foryou\/?$/],
];

for (const [from, to] of CASES) {
  test(`${from} redirects to For you`, async ({ page }) => {
    await mockForYou(page);
    await hideDevOverlay(page);
    await page.goto(from);
    await expect(page).toHaveURL(to);
  });
}

test("the menu has no Inbox, and the phone bar is For you, Runs, PRs, Chat, Menu", async ({ page }) => {
  await mockForYou(page);
  await hideDevOverlay(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/foryou");
  const nav = page.getByTestId("main-nav").first();
  await expect(nav.getByRole("link", { name: /^Inbox/ })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 760 });
  const bar = page.getByTestId("phone-bar");
  await expect(bar).toBeVisible();
  const labels = (await bar.locator("a, button").allInnerTexts()).map((t) => t.replace(/\d+/g, "").trim()).filter(Boolean);
  expect(labels).toEqual(["For you", "Runs", "PRs", "Chat", "Menu"]);
});
