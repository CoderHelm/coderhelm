import { expect, test, type Page } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";

// SHOTS_DIR and SHOTS_TAG make this spec also write the sidebar screenshots.
const IMG = process.env.SHOTS_DIR ?? "";
const tag = process.env.SHOTS_TAG ?? "after";

async function setup(page: Page) {
  await mockOverview(page);
  await page.addInitScript(() => {
    (window as unknown as { __CODERHELM_CONFIG__: object }).__CODERHELM_CONFIG__ = { version: "v0.8.199" };
  });
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/usage", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        month: "2026-12",
        total_tokens: 1_300_000_000,
        tokens_in: 1_000_000,
        tokens_out: 4_000_000,
        total_runs: 40,
        max_tokens: 0,
        limits: [
          { kind: "new_tokens", max: 95_000_000, used: 47_000_000 },
          { kind: "cache_read", max: 2_400_000_000, used: 1_153_100_000 },
          { kind: "cache_write", max: 100_000_000, used: 93_000_000 },
        ],
      }),
    }),
  );
  await page.route((u) => u.hostname === "localhost" && u.pathname === "/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user_id: "u_1", team_id: "t_1", github_login: "octocat", email: "octocat.longname@example-company.com", avatar_url: "", role: "owner" }) }),
  );
}

test("usage card: one line per meter, compact units, collapsible and remembered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  await page.goto("/prs/overview/");
  const card = page.getByTestId("sidebar-token-meter");
  // A tall window shows it open.
  await expect(card.getByTestId("usage-toggle")).toHaveAttribute("aria-expanded", "true");
  // A short one starts it folded to its line, so the whole menu fits; it opens on a press.
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(card.getByTestId("usage-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(card.getByTestId("usage-toggle")).toContainText("% used");
  await card.getByTestId("usage-toggle").click();
  await expect(card.getByTestId("token-meter-value")).toHaveText(["47M / 95M", "1.15B / 2.4B", "93M / 100M"]);
  for (const li of await card.getByRole("listitem").all()) {
    const heights = await li.evaluate((el) => Array.from(el.querySelectorAll("span")).map((s) => s.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeLessThan(20);
  }
  await expect(card).toContainText("Resets Jan 1");
  // The whole footer is inside the window, even at 720px high.
  for (const [w, h] of [[1440, 800], [1280, 720]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const foot = await page.getByTestId("sidebar-footer").boundingBox();
    expect(foot!.y + foot!.height).toBeLessThanOrEqual(h + 1);
    await expect(page.getByTestId("account-button")).toBeInViewport({ ratio: 1 });
    if (IMG) await page.screenshot({ path: `${IMG}/readable-sidebar-${tag}-${w}x${h}.png` });
  }
  await card.getByTestId("usage-toggle").click();
  await expect(card.getByRole("progressbar")).toHaveCount(0);
  await page.reload();
  await expect(card.getByTestId("usage-toggle")).toHaveAttribute("aria-expanded", "false");
  if (IMG) await page.screenshot({ path: `${IMG}/readable-sidebar-${tag}-collapsed.png` });
});

test("usage card on the phone menu", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await page.goto("/prs/overview/");
  await page.getByRole("button", { name: /menu/i }).first().click();
  const card = page.getByTestId("sheet-token-meter");
  await expect(card.getByTestId("token-meter-value").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await card.scrollIntoViewIfNeeded();
  if (IMG) await page.screenshot({ path: `${IMG}/readable-sidebar-${tag}-375.png` });
});
