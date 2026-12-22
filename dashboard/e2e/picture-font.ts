import type { BrowserContext, Locator, Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FONTS, MIN_SCALE, stampPng } from "../scripts/picture-stamp.mjs";

// The font of every picture of the dashboard in the docs and on coderhelm.com.
//
// People see the dashboard in their system's own font: SF Pro on a Mac. A
// picture can't count on that. The test server puts a wide font (DejaVu) on
// every page so layout tests measure the same everywhere, and a Linux machine
// has no SF Pro. So pictures are drawn in Inter at 97.5% (its letters and
// widths are then within about 2% of SF Pro's at the sizes the dashboard
// uses) and Geist Mono, both from node_modules: the same picture on every
// machine.
//
// setPictureFont(page) puts the fonts on a page. guardPictures() then refuses
// to save a picture whose page isn't really drawn in them, or isn't at 2x,
// and marks the ones it saves (scripts/picture-stamp.mjs), which
// docs/scripts/pictures.test.mjs checks on every committed picture.

const SANS = "CoderHelm Picture Sans";
const MONO = "CoderHelm Picture Mono";
const MODULES = path.join(__dirname, "..", "node_modules", "@fontsource-variable");

let css: string | undefined;
function fontCss(): string {
  if (css) return css;
  const face = (family: string, file: string, style: string, extra = "") =>
    `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(MODULES, file)).toString("base64")}) format("woff2");font-weight:100 900;font-style:${style};font-display:block;${extra}}`;
  css = [
    face(SANS, "inter/files/inter-latin-opsz-normal.woff2", "normal", "size-adjust:97.5%"),
    face(SANS, "inter/files/inter-latin-opsz-italic.woff2", "italic", "size-adjust:97.5%"),
    face(MONO, "geist-mono/files/geist-mono-latin-wght-normal.woff2", "normal"),
    // Twice :root, so it wins over the theme and the test server's fonts.
    `:root:root{--font-sans:"${SANS}",sans-serif;--font-mono:"${MONO}",monospace;--default-font-family:var(--font-sans);--default-mono-font-family:var(--font-mono)}`,
  ].join("\n");
  return css;
}

const prepared = new WeakSet<BrowserContext>();

/** Before the page loads: the pictures' font, and no overlay of `next dev`. */
export async function setPictureFont(page: Page) {
  const context = page.context();
  if (prepared.has(context)) return;
  prepared.add(context);
  await context.addInitScript((text) => {
    const add = () => {
      const style = document.createElement("style");
      style.textContent = `${text}\nnextjs-portal{display:none!important}`;
      document.head.appendChild(style);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add);
    else add();
  }, fontCss());
}

// Words with wide, narrow and round letters and digits, and how wide they are
// at 100px in each font. Another font, or a fallback, gives another width.
const PROBE = "Should 2.5 gift cards round WAMil?";
const WIDTHS = { [SANS]: 1485.1, [MONO]: 2040 };

/** Throws unless the page is drawn in the pictures' fonts, at 2x. */
export async function assertPictureFont(page: Page, file: string) {
  const got = await page.evaluate(
    async ({ sans, mono, probe }) => {
      const want = [400, 500, 600].flatMap((w) => [`${w} 15px "${sans}"`, `${w} 15px "${mono}"`]);
      await Promise.all(want.map((f) => document.fonts.load(f, "Aa").catch(() => [])));
      await document.fonts.ready;
      // check() is also true for a font no @font-face declares, so look for the faces too.
      const loaded = new Set(Array.from(document.fonts).filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")));
      const missing = [sans, mono].filter((f) => !loaded.has(f)).concat(want.filter((f) => !document.fonts.check(f)));
      const width = (family: string) => {
        const s = document.createElement("span");
        s.style.cssText = `position:absolute;visibility:hidden;white-space:pre;letter-spacing:0;font:400 100px ${family}`;
        s.textContent = probe;
        document.body.appendChild(s);
        const w = s.getBoundingClientRect().width;
        s.remove();
        return Math.round(w * 10) / 10;
      };
      // Every piece of text that shows, by the first font it asks for.
      const other = new Map<string, string>();
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        if (!n.nodeValue?.trim() || !el || !el.checkVisibility() || el.closest("script,style,noscript,nextjs-portal")) continue;
        const first = getComputedStyle(el).fontFamily.split(",")[0].replace(/"/g, "").trim();
        if (first !== sans && first !== mono && !other.has(first)) other.set(first, n.nodeValue.trim().slice(0, 40));
      }
      return { missing, sans: width("var(--font-sans)"), mono: width("var(--font-mono)"), other: [...other], scale: window.devicePixelRatio };
    },
    { sans: SANS, mono: MONO, probe: PROBE },
  );
  const wrong: string[] = [];
  if (got.missing.length) wrong.push(`not loaded: ${got.missing.join(", ")}`);
  for (const [what, width, want] of [["text", got.sans, WIDTHS[SANS]], ["code", got.mono, WIDTHS[MONO]]] as const)
    if (Math.abs(width - want) > want * 0.004) wrong.push(`${what} is drawn ${width} wide, not ${want}: that is another font`);
  for (const [family, text] of got.other) wrong.push(`"${text}" is in ${family}`);
  if (got.scale < MIN_SCALE) wrong.push(`the page is at ${got.scale}x, not ${MIN_SCALE}x (deviceScaleFactor)`);
  if (wrong.length) throw new Error(`${path.basename(file)} can't be used as a picture:\n  ${wrong.join("\n  ")}\nCall setPictureFont(page) before the page loads (e2e/picture-font.ts).`);
  return { ...FONTS, scale: got.scale };
}

/** Pictures are being taken: a spec was given a folder for them. */
export const TAKING = Object.entries(process.env).some(([k, v]) => /(SHOTS|SWEEP)_DIR$/.test(k) && !!v);

export type Shoot = (this: unknown, options?: { path?: string } & Record<string, unknown>) => Promise<Buffer>;
const GUARDED = Symbol.for("coderhelm.guardPictures");
let guarding = false;

/** While on, no picture is saved in another font or below 2x. */
export function guardAll(on: boolean) {
  guarding = on;
}

export const pageOf = (target: Page | Locator): Page =>
  "page" in target && typeof (target as Locator).page === "function" ? (target as Locator).page() : (target as Page);

/** A file a spec keeps under test-results/ (no folder given, as in CI) is not a picture for people. */
export const isScratch = (file: string) => /(^|[\\/])test-results[\\/]/.test(file);

/** From here on, every picture saved from a prepared page is checked, then marked. */
export function guardPictures(page: Page) {
  for (const proto of [Object.getPrototypeOf(page), Object.getPrototypeOf(page.locator("html"))]) {
    if (proto[GUARDED]) continue;
    const original: Shoot = proto.screenshot;
    proto.screenshot = async function (this: Page | Locator, options?: { path?: string } & Record<string, unknown>) {
      const file = options?.path;
      const p = pageOf(this);
      if (!file || !file.endsWith(".png") || isScratch(file) || !(guarding || prepared.has(p.context()))) return original.call(this, options);
      const facts = await assertPictureFont(p, file);
      const shot = stampPng(await original.call(this, { ...options, path: undefined }), facts);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, shot);
      return shot;
    };
    proto[GUARDED] = true;
  }
}
