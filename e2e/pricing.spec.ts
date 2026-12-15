import { expect, test, type Page } from "@playwright/test";

// The pricing page is public in both states of NEXT_PUBLIC_PRICING_LIVE
// (src/content/flags.ts). Off (today), paid plans are "coming soon" and
// nothing says you can pay; on (billing's go-live), the coming-soon words go
// and the terms, privacy policy and links say what you can buy. CI builds the
// site both ways and runs this file against each.

const live = ["1", "true", "on", "yes"].includes((process.env.NEXT_PUBLIC_PRICING_LIVE ?? "").toLowerCase());
const shots = process.env.PRICING_SHOTS_DIR;

const team = (page: Page) => page.locator("li", { has: page.getByRole("heading", { name: "Team", exact: true }) });

test("three plans, before-tax prices, and the monthly or annual switch", async ({ page }) => {
  await page.goto("/pricing/");
  await expect(page.getByRole("heading", { level: 1, name: "One price per team" })).toBeVisible();
  await expect(page.getByText("Bring your own model key. Pay for CoderHelm, not for seats.")).toBeVisible();
  for (const name of ["Free", "Team", "Self-hosted"]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  await expect(team(page).getByText("$99", { exact: true })).toBeVisible();
  await expect(team(page).getByText("Plus tax where it applies", { exact: true })).toBeVisible();
  await expect(team(page).getByText("$79", { exact: true })).toBeHidden();
  // "$0", "$99" and "Free" are one face, size and weight, the sign included.
  const faces = await page.locator("[data-price]:visible").evaluateAll((els) => els.map((el) => {
    const c = getComputedStyle(el);
    return `${c.fontFamily}|${c.fontSize}|${c.fontWeight}`;
  }));
  expect(faces).toHaveLength(3);
  expect(new Set(faces).size).toBe(1);

  const monthly = page.getByRole("radio", { name: "Monthly" });
  const annual = page.getByRole("radio", { name: /Annual/ });
  await expect(monthly).toBeChecked();
  await page.getByText("Save 20%").click();
  await expect(annual).toBeChecked();
  await expect(team(page).getByText("$79", { exact: true })).toBeVisible();
  await expect(team(page).getByText("Billed $948 yearly, plus tax where it applies")).toBeVisible();
  await annual.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(monthly).toBeChecked();
  await expect(team(page).getByText("$99", { exact: true })).toBeVisible();

  await expect(page.getByText("Self-hosted is free.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Install guide", exact: true })).toHaveAttribute("href", /docs\.coderhelm\.com\/self-host\/install/);
  for (const q of ["Why one price per team?", "Do you charge for model usage?", "Refunds?", "Is self-hosted really free?", "Do you add tax?", "Which payment methods?"]) {
    await expect(page.getByText(q, { exact: true })).toBeVisible();
  }
});

test("linked from the nav, the footer, the home page, llms.txt and its twin", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pricing", exact: true })).toBeVisible();
  await expect(page.locator("footer").getByRole("link", { name: "Pricing" })).toBeVisible();
  const llms = await (await request.get("/llms.txt")).text();
  expect(llms).toContain("https://coderhelm.com/pricing.md");
  expect(llms).toContain("CoderHelm charges one price per team, not per person.");
  const md = await (await request.get("/pricing.md")).text();
  expect(md).toContain("# One price per team");
  expect(md).toContain("$948 a year ($79 a month), plus tax where it applies");
  expect(md).toContain("Self-hosted is free.");
});

test.describe("before paid plans start", () => {
  test.skip(live, "this build has pricing live");

  test("coming soon, free today, and nothing says you can pay", async ({ page, request }) => {
    await page.goto("/pricing/");
    await expect(page.getByText("Paid plans are coming soon. Everything is free while we finish them.")).toBeVisible();
    await expect(team(page).getByText("Coming soon", { exact: true })).toBeVisible();
    await expect(team(page).getByRole("link", { name: "Start free", exact: true })).toBeVisible();
    await expect(page.getByText(/That's the relay: \$19 a month per install, coming soon/)).toBeVisible();
    await expect(page.getByText("Is it free now?", { exact: true })).toBeVisible();
    expect((await team(page).innerText()).toLowerCase()).not.toContain("upgrade");
    for (const q of ["Can we cancel any time?", "Refunds?", "Do you add tax?", "Which payment methods?"]) {
      const answer = page.locator("dl > div", { has: page.getByText(q, { exact: true }) }).locator("dd");
      await expect(answer).toHaveText(/^When paid plans start: /);
    }

    // The home page keeps price talk off the hero; the pricing page says it.
    await page.goto("/");
    await expect(page.locator("#hero-h")).toBeVisible();
    await expect(page.getByText("One price per team: $99 a month, coming soon.")).toHaveCount(0);

    expect(await (await request.get("/llms.txt")).text()).toContain("paid plans are coming soon; everything is free while we finish them");
    expect(await (await request.get("/pricing.md")).text()).toContain("Paid plans are coming soon. Everything is free while we finish them.");
    // What waits for go-live: the terms' billing section, Stripe as a
    // sub-processor, and any way to pay.
    for (const path of ["/terms.md", "/privacy.md", "/llms-full.txt"]) {
      const body = await (await request.get(path)).text();
      expect(body, path).not.toContain("Plans, Billing & Refunds");
      expect(body, path).not.toContain("| Stripe |");
      expect(body, path).not.toContain("Start free, upgrade any time");
    }
  });
});

test.describe("after paid plans start", () => {
  test.skip(!live, "this build has pricing not live yet");

  test("no coming-soon words; terms and privacy say how paying works", async ({ page, request }) => {
    await page.goto("/pricing/");
    await expect(team(page).getByRole("link", { name: "Start free, upgrade any time" })).toBeVisible();
    await expect(page.getByText(/That's the relay: \$19 a month per install, the first month free/)).toBeVisible();
    for (const path of ["/pricing/", "/"]) {
      await page.goto(path);
      expect((await page.locator("main").innerText()).toLowerCase(), path).not.toContain("coming soon");
    }
    // Price lines live on the pricing page, not the home page hero.
    await expect(page.getByText("Free to start. $99 a month per team.")).toHaveCount(0);
    expect((await (await request.get("/pricing.md")).text()).toLowerCase()).not.toContain("coming soon");
    expect((await (await request.get("/llms.txt")).text()).toLowerCase()).not.toContain("coming soon");
    const terms = await (await request.get("/terms.md")).text();
    expect(terms).toContain("## 6. Plans, Billing & Refunds");
    expect(terms).toContain("### 6.4 Cancellation");
    expect(await (await request.get("/privacy.md")).text()).toContain("| Stripe |");
  });
});

for (const [w, h] of [[1440, 900], [1280, 800], [390, 844]] as const) {
  test(`fits at ${w} wide`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/pricing/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const cards = page.locator("main ul").first().locator(":scope > li");
    await expect(cards).toHaveCount(3);
    const tops = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    if (w >= 1024) {
      expect(new Set(tops.map(Math.round)).size).toBe(1);
      // The dividers over the features and the buttons line up across the cards.
      for (const part of [":scope > ul", ":scope > div:last-child a"]) {
        const ys = await cards.locator(part).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(new Set(ys).size, part).toBe(1);
      }
    } else expect(tops[1]).toBeGreaterThan(tops[0]);
    if (shots && browserName === "chromium") {
      const tag = live ? "live" : "soon";
      await page.screenshot({ path: `${shots}/pricing-${tag}-${w}.png`, fullPage: true, animations: "disabled" });
      await page.getByText("Save 20%").click();
      await page.screenshot({ path: `${shots}/pricing-${tag}-${w}-annual.png`, animations: "disabled" });
      await page.goto("/");
      await page.screenshot({ path: `${shots}/home-${tag}-${w}.png`, animations: "disabled" });
    }
  });
}
