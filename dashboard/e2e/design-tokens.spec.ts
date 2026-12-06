import { expect, test, type Page } from "@playwright/test";
import { mockWideApi } from "./wide-data";
import { SAMPLE_QUERY } from "./wide-data/addresses";

// The design system as the browser draws it (DESIGN.md). The shell and three
// key pages are opened on a wide screen and a phone, and every piece of text
// on them must sit on the type ramp in one of three weights, the page title
// must be the one title style, and the shell's paddings and corners must come
// from the spacing scale and the radii. The lint holds the source to the
// tokens; this holds what actually renders, including what a component
// computes or inherits.

/** px sizes on the ramp: text-xs to text-3xl (tokens.css). */
const RAMP = [13, 15, 16, 18, 20, 24, 32];
const WEIGHTS = ["400", "500", "600"];
/** 0 to 96px on the 4px grid, with the 1px and 2px and 6px and 10px half steps. */
const SPACING = [0, 1, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96];
/** rounded-sm, md, lg, xl; and full. */
const RADII = [0, 4, 6, 8, 12];

const PAGES = ["/inbox", "/settings/team", "/runs/detail"];

async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await mockWideApi(page);
  await page.goto(path + (SAMPLE_QUERY[path] || ""));
  await expect(page.getByTestId("page-header").first()).toBeVisible();
}

/** Every visible element that holds text of its own, with what it draws. */
function textLooks(page: Page) {
  return page.evaluate(() => {
    const out: { size: number; weight: string; what: string }[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      // Code and diagrams set their own sizes (inline code is 0.9em of its line).
      if (el.closest("code, pre, svg, kbd, [data-chart], .recharts-wrapper")) continue;
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      out.push({ size: Math.round(parseFloat(cs.fontSize) * 100) / 100, weight: cs.fontWeight, what: `${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 40)}"` });
    }
    return out;
  });
}

for (const width of [1440, 375]) {
  for (const path of PAGES) {
    test(`${path} at ${width}px: every text on the ramp, in three weights`, async ({ page }) => {
      await open(page, path, width);
      const looks = await textLooks(page);
      expect(looks.length).toBeGreaterThan(10);
      const offRamp = looks.filter((l) => !RAMP.includes(l.size)).map((l) => `${l.size}px ${l.what}`);
      expect(offRamp, "text off the type ramp (DESIGN.md, Type)").toEqual([]);
      const offWeight = looks.filter((l) => !WEIGHTS.includes(l.weight)).map((l) => `${l.weight} ${l.what}`);
      expect(offWeight, "a weight other than 400, 500 or 600").toEqual([]);
    });
  }

  test(`the page title is one style at ${width}px`, async ({ page }) => {
    for (const path of PAGES) {
      await open(page, path, width);
      const title = page.getByTestId("page-header").locator("h1").first();
      await expect(title).toHaveCSS("font-size", "24px");
      await expect(title).toHaveCSS("line-height", "32px");
      await expect(title).toHaveCSS("font-weight", "600");
      // The first block under the header sits 24px below it, on every page.
      const gap = await page.evaluate(() => {
        const header = document.querySelector('[data-page] > [data-testid="page-header"]');
        const next = header?.nextElementSibling;
        return header && next ? Math.round(next.getBoundingClientRect().top - header.getBoundingClientRect().bottom) : null;
      });
      if (gap !== null) expect(gap, `${path}: header to content`).toBe(24);
    }
  });

  test(`the shell's spacing and corners come from the tokens at ${width}px`, async ({ page }) => {
    await open(page, "/inbox", width);
    const bad = await page.evaluate(
      ({ spacing, radii }) => {
        const out: string[] = [];
        const shell = Array.from(document.querySelectorAll("aside, header, nav, [data-testid=page-header], [data-testid=phone-bar]"));
        for (const root of shell) {
          for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height || el.closest("svg")) continue;
            const cs = getComputedStyle(el);
            for (const p of ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "columnGap", "rowGap"] as const) {
              const v = parseFloat(cs[p]);
              if (!Number.isNaN(v) && !spacing.includes(Math.round(v * 100) / 100) && !cs[p].includes("env")) out.push(`${p} ${cs[p]} on ${el.tagName.toLowerCase()}.${(el.getAttribute("class") || "").split(" ").slice(0, 4).join(".")}`);
            }
            const radius = parseFloat(cs.borderTopLeftRadius);
            if (radius > 0 && radius < 1000 && !radii.includes(radius) && radius * 2 < Math.min(r.width, r.height)) {
              out.push(`radius ${cs.borderTopLeftRadius} on ${el.tagName.toLowerCase()}.${(el.getAttribute("class") || "").split(" ").slice(0, 4).join(".")}`);
            }
          }
        }
        return [...new Set(out)];
      },
      { spacing: SPACING, radii: RADII },
    );
    expect(bad, "the shell uses only the spacing scale and the radii (DESIGN.md)").toEqual([]);
  });
}
