import { expect, test } from "@playwright/test";

// Local runs are a main feature: the hero names them with its own button, they
// are the first section under the hero, the first item of the Product menu
// with its own line, in the phone menu and the footer, and they have their own page.

const PAGE = "/run-on-your-machine/";
const DOCS = "https://docs.coderhelm.com/run-on-your-machine/";

test("the hero names local runs and links to their page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const hero = page.locator("section[aria-labelledby=hero-h]");
  await expect(hero).toContainText("have your own Claude code your tickets on your own machine");
  const button = hero.getByRole("link", { name: "Run it on your own Claude" });
  await expect(button).toHaveAttribute("href", PAGE);
  // It sits beside Get started, inside the first screen.
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(900);
  await button.click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your tickets, coded by your own Claude, on your own machine");
});

test("on a phone the hero button is in the first screen too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = page.locator("section[aria-labelledby=hero-h]").getByRole("link", { name: "Run it on your own Claude" });
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(844);
});

test("the local-runs section is the first section under the hero", async ({ page }) => {
  await page.goto("/");
  const first = page.locator("main > section").nth(1);
  await expect(first).toHaveAttribute("id", "on-your-machine");
  await expect(first.getByRole("heading", { level: 2 })).toHaveText("Your tickets, coded by your own Claude, on your own machine");
});

test("the Product menu opens with Your own Claude, with its line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("header summary", { hasText: "Product" }).click();
  const first = page.locator("header details[open] > div a").first();
  await expect(first).toBeVisible();
  await expect(first.locator("span").first()).toHaveText("Your own Claude");
  await expect(first.locator("span").nth(1)).toHaveText("Your own Claude Code writes the code on your machine, on your own Claude plan.");
  await expect(first).toHaveAttribute("href", PAGE);
  await first.click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
});

test("the phone menu and the footer list it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator('summary[aria-label="Menu"]').click();
  // First in the phone menu too, with its line.
  const first = page.locator("header details[open] > div a").first();
  await expect(first).toHaveAttribute("href", PAGE);
  await expect(first).toContainText("on your own Claude plan");
  await expect(page.locator("footer").getByRole("link", { name: "Your own Claude" })).toHaveAttribute("href", PAGE);
});

test("its page covers setup, what runs where, the laptop off, security and questions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(PAGE);
  await expect(page.locator("main h2")).toContainText([
    "What you get",
    "Set up in about two minutes",
    "What runs where",
    "When your laptop is off",
    "What a run can reach, and what never leaves CoderHelm",
    "Questions",
  ]);
  await expect(page.locator("#set-up")).toContainText("curl -fsSL https://coderhelm.com/install | sh");
  await expect(page.locator("#security")).toContainText("Never sent to your machine: credentials and keys, live database connections and log connections.");
  for (const q of ["Which Claude plans work?", "What does it cost?", "Which computers does it run on?"]) {
    await expect(page.locator("#faq summary", { hasText: q })).toBeVisible();
  }
  await expect(page.locator(`main a[href="${DOCS}"]`).first()).toBeVisible();
  // Model use is said in tokens, never in dollars, and the cloud has no time limit.
  const text = await page.locator("main").innerText();
  expect(text).toContain("tokens");
  expect(text).not.toMatch(/\$\d/);
  expect(text.toLowerCase()).not.toMatch(/minute limit|time limit/);
});

test("its page shows the three screens, the phone layout on a phone", async ({ page }) => {
  for (const [width, part] of [[1440, "/shots/home/local-"], [390, "/shots/home/narrow-local-"]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PAGE);
    const imgs = page.locator("main img");
    await expect(imgs).toHaveCount(3);
    for (const img of await imgs.all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).currentSrc)).toContain(part);
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  }
});

test("its page has its own title, description and link preview", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page).toHaveTitle("Run your tickets on your own Claude, on your own machine | CoderHelm");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).first().getAttribute("content");
  expect(await meta("description")).toContain("your own Claude Code writes the code");
  expect(await meta("og:url")).toBe(`https://coderhelm.com${PAGE}`);
  expect(await meta("og:title")).toBe("Run your tickets on your own Claude, on your own machine | CoderHelm");
  expect(await meta("twitter:card")).toBe("summary_large_image");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://coderhelm.com${PAGE}`);
});
