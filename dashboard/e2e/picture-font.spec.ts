import { expect, test, type Page } from "@playwright/test";
import { assertPictureFont, setPictureFont } from "./picture-font";

// The guard on the pictures of the docs and coderhelm.com (picture-font.ts):
// a page in the test server's font, in a fallback, or at 1x can't be one.

// The page as a picture would show it: its own words, no longer "Loading...".
async function open(page: Page) {
  await page.goto("/404.html");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
}

test.describe("at 2x", () => {
  test.use({ deviceScaleFactor: 2 });

  test("a page in the pictures' fonts can be a picture", async ({ page }) => {
    await setPictureFont(page);
    await open(page);
    expect(await assertPictureFont(page, "a.png")).toMatchObject({ scale: 2 });
  });

  test("the test server's font is refused", async ({ page }) => {
    await open(page);
    await expect(assertPictureFont(page, "a.png")).rejects.toThrow(/not loaded.*[\s\S]*that is another font/);
  });

  test("one line in another font is refused, by its words", async ({ page }) => {
    await setPictureFont(page);
    await open(page);
    await page.evaluate(() => {
      const p = document.createElement("p");
      p.style.fontFamily = "Verdana, sans-serif";
      p.textContent = "Two gift cards";
      document.body.prepend(p);
    });
    await expect(assertPictureFont(page, "a.png")).rejects.toThrow('"Two gift cards" is in Verdana');
  });
});

test("1x is refused", async ({ page }) => {
  await setPictureFont(page);
  await open(page);
  await expect(assertPictureFont(page, "a.png")).rejects.toThrow("the page is at 1x, not 2x");
});
