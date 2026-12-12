import { expect, test } from "@playwright/test";

// The pricing page exists only in a build with NEXT_PUBLIC_PRICING_LIVE=1
// (src/content/flags.ts). CI builds the site both ways and runs this file
// against each: off, nothing about pricing shows anywhere; on, the page, its
// switch and its links work at desktop and phone widths.

const live = ["1", "true", "on", "yes"].includes((process.env.NEXT_PUBLIC_PRICING_LIVE ?? "").toLowerCase());
const shots = process.env.PRICING_SHOTS_DIR;

test.describe("pricing off (before go-live)", () => {
  test.skip(live, "this build has pricing on");

  test("no page, no twin, no link, no price anywhere", async ({ page, request }) => {
    const res = await page.goto("/pricing/");
    // The static export writes the not-found page there; it says nothing about plans.
    await expect(page.getByRole("heading", { name: "One price per team" })).toHaveCount(0);
    expect(await page.content()).not.toContain("$99");
    if (res) expect([200, 404]).toContain(res.status());

    const md = await request.get("/pricing.md");
    expect(await md.text()).not.toContain("$99");

    await page.goto("/");
    await expect(page.locator('a[href="/pricing/"]')).toHaveCount(0);
    expect(await page.locator("main").innerText()).not.toContain("$99 a month");
    for (const path of ["/llms.txt", "/llms-full.txt", "/sitemap.xml", "/terms.md", "/privacy.md"]) {
      const body = await (await request.get(path)).text();
      expect(body, path).not.toContain("/pricing");
      expect(body, path).not.toContain("$99");
      expect(body, path).not.toContain("| Stripe |");
      expect(body, path).not.toContain("Plans, Billing & Refunds");
    }
  });
});

test.describe("pricing on", () => {
  test.skip(!live, "this build has pricing off");

  test("three plans, before-tax prices, and the monthly or annual switch", async ({ page }) => {
    await page.goto("/pricing/");
    await expect(page.getByRole("heading", { level: 1, name: "One price per team" })).toBeVisible();
    await expect(page.getByText("Bring your own model key. Pay for CoderHelm, not for seats.")).toBeVisible();
    for (const name of ["Free", "Team", "Self-hosted"]) {
      await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
    }
    const team = page.locator("li", { has: page.getByRole("heading", { name: "Team", exact: true }) });
    await expect(team.getByText("$99", { exact: true })).toBeVisible();
    await expect(team.getByText("a month, plus tax where it applies")).toBeVisible();
    await expect(team.getByText("$79", { exact: true })).toBeHidden();

    const monthly = page.getByRole("radio", { name: "Monthly" });
    const annual = page.getByRole("radio", { name: /Annual/ });
    await expect(monthly).toBeChecked();
    await page.getByText("Save 20%").click();
    await expect(annual).toBeChecked();
    await expect(team.getByText("$79", { exact: true })).toBeVisible();
    await expect(team.getByText("a month, billed $948 yearly, plus tax where it applies")).toBeVisible();
    await expect(team.getByText("$99", { exact: true })).toBeHidden();

    // Keyboard: arrows move between the two.
    await annual.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(monthly).toBeChecked();
    await expect(team.getByText("$99", { exact: true })).toBeVisible();

    await expect(page.getByText("Self-hosted is free.", { exact: true })).toBeVisible();
    await expect(page.getByText(/That's the relay: \$19 a month per install/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Install guide", exact: true })).toHaveAttribute("href", /docs\.coderhelm\.com\/self-host\/install/);
    await expect(page.getByRole("link", { name: "Start free", exact: true })).toHaveAttribute("href", /app\.coderhelm\.com/);
    for (const q of ["Why one price per team?", "Do you charge for model usage?", "Refunds?", "Is self-hosted really free?", "Do you add tax?", "Which payment methods?"]) {
      await expect(page.getByText(q, { exact: true })).toBeVisible();
    }
  });

  test("linked from the nav, the footer, the home page, llms.txt and its twin", async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pricing" })).toBeVisible();
    await expect(page.locator("footer").getByRole("link", { name: "Pricing" })).toBeVisible();
    await expect(page.getByText("Free to start. $99 a month per team.")).toBeVisible();

    const llms = await (await request.get("/llms.txt")).text();
    expect(llms).toContain("https://coderhelm.com/pricing.md");
    expect(llms).toContain("CoderHelm charges one price per team, not per person.");
    const md = await (await request.get("/pricing.md")).text();
    expect(md).toContain("# One price per team");
    expect(md).toContain("$99 a month, or $948 a year ($79 a month), plus tax where it applies");
    expect(md).toContain("Self-hosted is free.");
    const terms = await (await request.get("/terms.md")).text();
    expect(terms).toContain("## 6. Plans, Billing & Refunds");
    expect(terms).toContain("### 6.4 Cancellation");
    const privacy = await (await request.get("/privacy.md")).text();
    expect(privacy).toContain("| Stripe |");
  });

  for (const [w, h] of [[1440, 900], [1280, 800], [390, 844]] as const) {
    test(`fits at ${w} wide`, async ({ page, browserName }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto("/pricing/");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const cards = page.locator("main ul").first().locator(":scope > li");
      await expect(cards).toHaveCount(3);
      const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
      if (w >= 1024) expect(new Set(boxes.map(Math.round)).size).toBe(1); // side by side
      else expect(boxes[1]).toBeGreaterThan(boxes[0]); // stacked
      if (shots && browserName === "chromium") {
        await page.screenshot({ path: `${shots}/pricing-${w}.png`, fullPage: true, animations: "disabled" });
        await page.getByText("Save 20%").click();
        await page.screenshot({ path: `${shots}/pricing-${w}-annual.png`, fullPage: false, animations: "disabled" });
      }
    });
  }
});
