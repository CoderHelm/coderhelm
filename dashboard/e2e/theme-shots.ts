import { test, type Locator, type Page } from "@playwright/test";
import { mirrorColors, renameCompany, restoreCompany } from "./shot-colors";
import { guardAll, guardPictures, isScratch, pageOf, TAKING, setPictureFont, type Shoot } from "./picture-font";

// Pictures for the docs and coderhelm.com come in two themes: the docs show
// the dark one on a dark page and the light one on a light page, never mixed.
// A spec whose pictures go there calls `bothThemes()` once at its top. From
// then on every `page.screenshot` and `locator.screenshot` that saves a file
// saves it twice:
//   <name>-dark.png  the dashboard as it ships
//   <name>.png       the same page in the light colors of landing-shots-kit
//                    (mirrorColors), nothing redrawn
// and the page goes back to its dark colors before the spec goes on. Same
// crop, same size. A spec that names its file <name>-dark.png gets its light
// twin as <name>.png. A page already light, or a file under test-results/
// (where a spec keeps its pictures when no shots folder is given, as in CI),
// is saved once, as asked.
//
// Every picture is drawn in the pictures' font at 2x (picture-font.ts), and the
// specs' team "acme" is renamed to the invented shop Fernway just before it is
// taken (renameCompany). A picture in another font, or at 1x, fails the spec.

const PATCHED = Symbol.for("coderhelm.bothThemes");
// On only during the tests of a spec that asked for it: the patch itself stays
// on the worker's classes, so other specs in the same worker save once.
let active = false;

async function twice(self: Page | Locator, original: Shoot, options: { path?: string } & Record<string, unknown> = {}) {
  const file = options.path;
  if (!active || !file || !file.endsWith(".png") || isScratch(file)) return original.call(self, options);
  const page = pageOf(self);
  // A whole page is taken on a screen as tall as the page: the menu reaches
  // the bottom, as on a real screen, instead of ending partway down.
  const screen = page.viewportSize();
  if (options.fullPage && !options.clip && screen) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (height > screen.height) {
      await page.setViewportSize({ width: screen.width, height });
      await page.waitForTimeout(300);
      try {
        return await twice(self, original, { ...options, fullPage: false });
      } finally {
        await page.setViewportSize(screen);
      }
    }
  }
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark")).catch(() => false);
  await renameCompany(page);
  if (!dark) {
    try {
      return await original.call(self, options);
    } finally {
      await restoreCompany(page);
    }
  }
  const darkFile = file.endsWith("-dark.png") ? file : file.replace(/\.png$/, "-dark.png");
  const lightFile = darkFile.replace(/-dark\.png$/, ".png");
  const darkShot = await original.call(self, { ...options, path: darkFile });
  // What the mirroring changes, so the page can be put back after.
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.themeShotsStyle = root.getAttribute("style") ?? "";
    for (const el of Array.from(document.querySelectorAll('svg [fill="white"]'))) el.setAttribute("data-theme-shots-white", "");
  });
  await mirrorColors(page);
  for (const f of page.frames().slice(1)) await f.evaluate(() => document.documentElement.setAttribute("data-theme", "light")).catch(() => {});
  await page.waitForTimeout(250);
  try {
    const lightShot = await original.call(self, { ...options, path: lightFile });
    // A spec that reads the picture back gets the one it named.
    return file === darkFile ? darkShot : lightShot;
  } finally {
    await page.evaluate(() => {
      const root = document.documentElement;
      const style = root.dataset.themeShotsStyle ?? "";
      delete root.dataset.themeShotsStyle;
      if (style) root.setAttribute("style", style);
      else root.removeAttribute("style");
      root.classList.add("dark");
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-theme-shots-color]"))) {
        el.style.color = el.dataset.themeShotsColor ?? "";
        delete el.dataset.themeShotsColor;
      }
      for (const el of Array.from(document.querySelectorAll("[data-theme-shots-white]"))) {
        el.setAttribute("fill", "white");
        el.removeAttribute("data-theme-shots-white");
      }
    });
    for (const f of page.frames().slice(1)) await f.evaluate(() => document.documentElement.removeAttribute("data-theme")).catch(() => {});
    await restoreCompany(page);
    await page.waitForTimeout(100);
  }
}

/** Every saved screenshot in this spec file is saved light and dark. */
export function bothThemes() {
  // At 2x when the pictures are kept; a plain test run stays at 1x.
  if (TAKING) test.use({ deviceScaleFactor: 2 });
  test.afterEach(() => {
    active = false;
    guardAll(false);
  });
  test.beforeEach(async ({ page }) => {
    active = true;
    if (TAKING) {
      guardAll(true);
      await setPictureFont(page);
    }
    // Under the two themes, so each of the two pictures is checked and marked.
    guardPictures(page);
    for (const proto of [Object.getPrototypeOf(page), Object.getPrototypeOf(page.locator("html"))]) {
      if (proto[PATCHED]) continue;
      const original: Shoot = proto.screenshot;
      proto.screenshot = function (this: Page | Locator, options?: { path?: string } & Record<string, unknown>) {
        return twice(this, original, options);
      };
      proto[PATCHED] = true;
    }
  });
}
