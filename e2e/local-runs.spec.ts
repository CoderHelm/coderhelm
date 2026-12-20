import { expect, test } from "@playwright/test";

// Local runs are a main feature: a home section of their own, in the Product
// menu under Takes on the work, in the phone menu and the footer, and a page of their own.

const PAGE = "/run-on-your-machine/";
const DOCS = "https://docs.coderhelm.com/run-on-your-machine/";

test("the home page has a section on runs on your machine, on your Claude plan, linking to its page", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#machine");
  await expect(s.getByRole("heading", { level: 2 })).toHaveText("Dana keeps working while her Mac takes the ticket");
  await expect(s.getByRole("link")).toHaveAttribute("href", PAGE);
  await expect(s.locator("figure")).toHaveCount(1);
});

test("the Product menu lists it under Takes on the work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("header summary", { hasText: "Product" }).click();
  const link = page.locator("header details[open] > div").getByRole("link", { name: "Runs on your machine", exact: true });
  await expect(link).toHaveAttribute("href", PAGE);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
});

test("the phone menu and the footer list it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator('summary[aria-label="Menu"]').click();
  await expect(page.locator("header details[open] > div").getByRole("link", { name: "Runs on your machine", exact: true })).toHaveAttribute("href", PAGE);
  await expect(page.locator("footer").getByRole("link", { name: "Runs on your machine" })).toHaveAttribute("href", PAGE);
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
  expect(await meta("description")).toContain("Your own Claude Code codes your tickets");
  expect(await meta("og:url")).toBe(`https://coderhelm.com${PAGE}`);
  expect(await meta("og:title")).toBe("Run your tickets on your own Claude, on your own machine | CoderHelm");
  expect(await meta("twitter:card")).toBe("summary_large_image");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://coderhelm.com${PAGE}`);
});
