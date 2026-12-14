import { expect, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Shared by the landing-shots specs: the pictures of the dashboard on
// coderhelm.com, taken from made up data only (team Acme, acme/web, acme/api,
// ACME tickets, invented people). They run only with LANDING_SHOTS_DIR set:
//   LANDING_SHOTS_DIR=/tmp/landing E2E_STATIC=1 npx playwright test e2e/landing-shots
// Each picture is written twice: `<name>.png` in the light colors of the
// public site (brand/BRAND.md: ink on paper) and `<name>-dark.png` as the
// dashboard ships. The light one is the same page with its color variables
// mirrored, nothing redrawn.

export const SHOTS_DIR = process.env.LANDING_SHOTS_DIR;

// The dashboard's neutrals, mirrored onto the site's paper tones.
const ZINC: Record<string, string> = {
  "950": "#ffffff",
  "900": "#f7f6f2",
  "800": "#e6e4dd",
  "700": "#d3d1c9",
  "600": "#a2a19b",
  "500": "#73737b",
  "400": "#5b5b63",
  "300": "#46464e",
  "200": "#2f2f34",
  "100": "#202024",
  "50": "#18181b",
};

// The design tokens (src/app/tokens.css) in the site's light colors: ink on
// paper, with the status colors deep enough to read on it.
const LIGHT_TOKENS: Record<string, string> = {
  canvas: "#ffffff", surface: "rgb(247 246 242 / 0.7)", raised: "#f7f6f2", inset: "rgb(247 246 242 / 0.6)",
  control: "#ece9e1", "control-hover": "#e0ddd3", hover: "rgb(230 228 221 / 0.6)", scrim: "rgb(0 0 0 / 0.35)",
  inverse: "#18181b", "inverse-hover": "#2f2f34",
  line: "#e6e4dd", "line-strong": "#d3d1c9", "line-emphasis": "#a2a19b",
  "fg-strong": "#18181b", fg: "#202024", "fg-secondary": "#2f2f34", "fg-muted": "#5b5b63", "fg-subtle": "#73737b", "fg-disabled": "#a2a19b", "fg-inverse": "#ffffff", "neutral-solid": "#73737b",
  good: "#047857", "good-strong": "#065f46", "good-solid": "#10b981", "good-soft": "rgb(16 185 129 / 0.1)", "good-line": "rgb(16 185 129 / 0.35)",
  warn: "#92400e", "warn-strong": "#78350f", "warn-solid": "#d97706", "warn-soft": "rgb(245 158 11 / 0.12)", "warn-line": "rgb(217 119 6 / 0.35)",
  bad: "#b91c1c", "bad-strong": "#991b1b", "bad-solid": "#ef4444", "bad-soft": "rgb(239 68 68 / 0.08)", "bad-line": "rgb(239 68 68 / 0.35)",
  info: "#0369a1", "info-strong": "#075985", "info-solid": "#0ea5e9", "info-soft": "rgb(14 165 233 / 0.1)", "info-line": "rgb(14 165 233 / 0.35)",
  severe: "#c2410c", "severe-strong": "#9a3412", "severe-solid": "#f97316", "severe-soft": "rgb(249 115 22 / 0.1)", "severe-line": "rgb(249 115 22 / 0.35)",
  done: "#6d28d9", "done-strong": "#5b21b6", "done-solid": "#8b5cf6", "done-soft": "rgb(139 92 246 / 0.1)", "done-line": "rgb(139 92 246 / 0.35)",
  accent: "#1d4ed8", "accent-strong": "#1e40af", "accent-solid": "#3b82f6", "accent-emphasis": "#2563eb", "accent-soft": "rgb(59 130 246 / 0.1)", "accent-line": "rgb(59 130 246 / 0.4)",
  focus: "#18181b",
};

/** Mirrors every Tailwind color variable on the page: dark shades become light ones and back. */
async function mirrorColors(page: Page) {
  await page.evaluate(([zinc, tokens]) => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--ch-${name}`, value);
    const vars = new Map<string, string>();
    const visit = (rules: CSSRuleList) => {
      for (const r of Array.from(rules)) {
        if ("cssRules" in r && (r as CSSGroupingRule).cssRules && !(r instanceof CSSStyleRule)) visit((r as CSSGroupingRule).cssRules);
        if (r instanceof CSSStyleRule && /:root|:host/.test(r.selectorText)) {
          for (const name of Array.from(r.style)) if (name.startsWith("--color-")) vars.set(name, r.style.getPropertyValue(name).trim());
        }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        visit(sheet.cssRules);
      } catch {
        /* a sheet from another origin */
      }
    }
    for (const [name, value] of vars) {
      const shade = /^--color-([a-z]+)-(\d+)$/.exec(name);
      if (shade && (shade[1] === "zinc" || shade[1] === "neutral")) {
        if (zinc[shade[2]]) root.style.setProperty(name, zinc[shade[2]]);
        continue;
      }
      const m = /^oklch\(([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\)$/.exec(value);
      if (!shade || !m) continue;
      const l = Number(m[1]) / (m[2] ? 100 : 1);
      const mirrored = Math.min(0.97, Math.max(0.3, 1.25 - l));
      root.style.setProperty(name, `oklch(${(mirrored * 100).toFixed(1)}% ${m[3]} ${m[4]})`);
    }
    root.style.setProperty("--color-white", "#18181b");
    root.style.setProperty("--color-black", "#ffffff");
    // The logo's two outer strokes are drawn in white on purpose.
    for (const el of Array.from(document.querySelectorAll('svg [fill="white"]'))) el.setAttribute("fill", "#18181b");
    root.style.colorScheme = "light";
    root.classList.remove("dark");
  }, [ZINC, LIGHT_TOKENS] as const);
}

/** Before the page loads: the system font in place of the test font, no dev overlays. */
export async function prepare(page: Page) {
  await page.route("**/__e2e/fonts.css", (route) => route.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.addInitScript(() => {
    const style = document.createElement("style");
    // The top bar is see-through over a scrolled page; in a still picture that
    // reads as smudged text, so it is set solid.
    style.textContent = "nextjs-portal,[data-testid=toast]{display:none!important}*{scrollbar-width:none}.sticky.top-0{backdrop-filter:none!important;background-color:var(--color-zinc-950)!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style));
  });
}

/**
 * Saves `<name>-dark.png`, then `<name>.png` in the site's light colors.
 * `target` crops to one element; without it the viewport is taken. The page
 * must not scroll sideways.
 *
 * `endAt` takes the app's own frame instead: the top bar and the page from
 * the menu's edge to the right edge (so the page's own left gutter stays),
 * down to `endAt` page pixels. Pick a boundary that ends a whole row, card
 * or group, never one that cuts through text.
 */
export async function capture(page: Page, name: string, target?: Locator, endAt?: number) {
  fs.mkdirSync(SHOTS_DIR!, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, `${name} scrolls sideways`).toBeLessThanOrEqual(1);
  let clip: { x: number; y: number; width: number; height: number } | undefined;
  if (endAt !== undefined) {
    const main = await page.locator("main").first().boundingBox();
    const vw = page.viewportSize()!.width;
    clip = { x: Math.round(main!.x), y: 0, width: vw - Math.round(main!.x), height: Math.round(endAt) };
  }
  const shot = (file: string) =>
    target
      ? target.screenshot({ path: file, animations: "disabled" })
      : page.screenshot({ path: file, animations: "disabled", ...(clip ? { clip, fullPage: true } : {}) });
  await shot(path.join(SHOTS_DIR!, `${name}-dark.png`));
  await mirrorColors(page);
  await page.waitForTimeout(200);
  await shot(path.join(SHOTS_DIR!, `${name}.png`));
}

/** The page's top, in page pixels, of the first element that matches. */
export async function topOf(loc: Locator): Promise<number> {
  return loc.first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

/** The page's bottom, in page pixels, of the first element that matches. */
export async function bottomOf(loc: Locator): Promise<number> {
  return loc.first().evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
}

/**
 * A picture of one card's inside: the card cropped just within its border, so
 * on coderhelm.com the site's frame is the card's only edge (no card inside a
 * card) and the page's own padding stays even on every side. `trimTop` leaves
 * out that many CSS pixels at the top, such as a heading the site's caption
 * already says.
 */
export async function captureInside(page: Page, name: string, card: Locator, trimTop = 0) {
  await card.scrollIntoViewIfNeeded();
  const b = await card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(el).borderTopWidth) || 0;
    return { x: r.left + window.scrollX + border, y: r.top + window.scrollY + border, width: r.width - 2 * border, height: r.height - 2 * border };
  });
  const clip = { x: b.x, y: b.y + trimTop, width: b.width, height: b.height - trimTop };
  fs.mkdirSync(SHOTS_DIR!, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS_DIR!, `${name}-dark.png`), animations: "disabled", clip, fullPage: true });
  await mirrorColors(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS_DIR!, `${name}.png`), animations: "disabled", clip, fullPage: true });
}

/**
 * A picture of a part of the page with the page's own padding around it:
 * `pad` CSS pixels on every side, from `from` (its top edge) to `to` (its
 * bottom edge), across `box`'s width. Nothing at its edges is cut.
 */
export async function captureArea(page: Page, name: string, box: Locator, from: number, to: number, pad = 24) {
  const r = await box.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left + window.scrollX, width: b.width };
  });
  const clip = { x: Math.max(0, r.x - pad), y: Math.max(0, from - pad), width: r.width + 2 * pad, height: to - from + 2 * pad };
  fs.mkdirSync(SHOTS_DIR!, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS_DIR!, `${name}-dark.png`), animations: "disabled", clip, fullPage: true });
  await mirrorColors(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS_DIR!, `${name}.png`), animations: "disabled", clip, fullPage: true });
}
