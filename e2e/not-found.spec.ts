import { expect, test } from "@playwright/test";

// The 404 page (src/app/not-found.tsx): any address the site does not have
// answers 404 with the site's header, footer and cookie card, the crew scene,
// and links to where people usually meant to go. The test server answers
// unknown pages the way CloudFront does (scripts/serve-out.mjs).

test("an unknown page answers 404 with the new page", async ({ page }) => {
  const res = await page.goto("/some-missing-page");
  expect(res?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found | CoderHelm");
  const robots = await page.locator('meta[name="robots"]').evaluateAll((m) => m.map((e) => e.getAttribute("content")));
  expect(robots.length).toBeGreaterThan(0);
  for (const r of robots) expect(r).toContain("noindex");
  await expect(page.getByRole("heading", { level: 1, name: "This page wandered off." })).toBeVisible();
  // The site's own header and footer.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  // The crew, and the address that was asked for.
  await expect(page.getByRole("img", { name: /little pixel people/ })).toBeVisible();
  await expect(page.locator("main figcaption")).toContainText("/some-missing-page");
  // Where to next.
  const next = page.getByRole("region", { name: "Where to next" });
  await expect(next.getByRole("link", { name: /^Home/ })).toHaveAttribute("href", "/");
  await expect(next.getByRole("link", { name: /^Docs/ })).toHaveAttribute("href", "https://docs.coderhelm.com");
  await expect(next.getByRole("link", { name: /^Pricing/ })).toHaveCount(0);
  await expect(next.getByRole("link", { name: /^Large projects/ })).toHaveAttribute("href", "/voyages/");
  await expect(next.getByRole("link", { name: /^Sign in/ })).toHaveAttribute("href", /^https:\/\/app\.coderhelm\.com/);
  await page.getByRole("main").getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("Next's own 404 paths and deep unknown paths get the same page", async ({ page }) => {
  for (const path of ["/404/", "/no/such/page/"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "This page wandered off." })).toBeVisible();
  }
});

test("the crew moves, and holds still under reduced motion", async ({ page }) => {
  const moving = () => page.locator("main figure svg").evaluate((svg) => svg.getAnimations({ subtree: true }).length);
  await page.goto("/some-missing-page");
  expect(await moving()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(moving).toBe(0);
});

test("the cookie card shows on the 404 page as on every page", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  await context.route("https://coderhelm.com/**", async (route) => {
    const u = new URL(route.request().url());
    try {
      await route.fulfill({ response: await route.fetch({ url: `${baseURL}${u.pathname}${u.search}` }) });
    } catch {
      // A prefetch the page dropped (it navigated or reloaded) has nobody to answer.
    }
  });
  await context.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => route.fulfill({ status: 204 }));
  const page = await context.newPage();
  const res = await page.goto("https://coderhelm.com/some-missing-page");
  expect(res?.status()).toBe(404);
  const card = page.getByTestId("cookie-banner");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Reject all cookies" }).click();
  await expect(card).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "This page wandered off." })).toBeVisible();
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await context.close();
});
