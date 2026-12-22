import type { Locator, Page } from "@playwright/test";

// The light colors and the invented company of the pictures on coderhelm.com
// and in the docs. Shared by landing-shots-kit.ts and theme-shots.ts; kept
// apart from the kit so importing them reads no shots folder.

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
export async function mirrorColors(page: Page) {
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
    // Highlighted code sets each token's color inline, chosen for the dark
    // background; on paper they are darkened to the same hue (the original is
    // kept in data-theme-shots-color so the page can be put back).
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("pre [style*='color'], code [style*='color']"))) {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(el).color);
      if (!m) continue;
      const [r, g, b] = [m[1], m[2], m[3]].map((v) => Number(v) / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      const d = max - min;
      const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      let h = 0;
      if (d !== 0) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      el.dataset.themeShotsColor = el.style.color;
      el.style.color = `hsl(${Math.round(h * 60 + 360) % 360} ${Math.round(Math.min(1, sat) * 100)}% ${Math.round(Math.min(0.42, Math.max(0.22, 1.1 - l)) * 100)}%)`;
    }
    root.style.colorScheme = "light";
    root.classList.remove("dark");
  }, [ZINC, LIGHT_TOKENS] as const);
}

// The invented company in every picture, in the docs and on coderhelm.com. The
// specs' data says "acme" (shared with the dashboard's own tests); just before
// each picture the words on the page are renamed, so one believable shop is
// shown everywhere. Ticket keys ACME-123 become FWY-123.
const RENAME: [RegExp, string][] = [
  [/ACME-(?=\d)/g, "FWY-"],
  [/ACME/g, "FERNWAY"],
  [/Acme/g, "Fernway"],
  [/acme/g, "fernway"],
  [/Northwind/g, "Fernway"],
  [/northwind/g, "fernway"],
  [/BOOK-(?=\d)/g, "FWY-"],
  [/bookstore/g, "store"],
  [/octocat/g, "dana-ortiz"],
];
// The first letters in the avatars beside those names.
const INITIALS: Record<string, [RegExp, string]> = { A: [/fernway/i, "F"], N: [/fernway/i, "F"], O: [/dana-ortiz/i, "D"] };
const OLD = "acme|northwind|BOOK-\\d|bookstore|octocat";

/** Puts back what renameCompany changed, so a spec can go on finding its own words. */
export async function restoreCompany(page: Page) {
  for (const frame of page.frames())
    await frame
      .evaluate(() => {
        const w = window as unknown as { __renamed?: (() => void)[] };
        for (const undo of (w.__renamed ?? []).reverse()) undo();
        w.__renamed = [];
      })
      .catch(() => {});
}

/** Renames the made up company in every frame's text and form values. */
export async function renameCompany(page: Page) {
  const pairs = RENAME.map(([re, to]) => [re.source, to] as const);
  for (const frame of page.frames()) {
    await frame
      .evaluate(({ pairs, initials, old }) => {
        const has = new RegExp(old, "i");
        const w = window as unknown as { __renamed?: (() => void)[] };
        const undo = (w.__renamed ??= []);
        // Sets a value and keeps the way back, unless the page changed it since.
        const set = <K extends string>(on: Record<K, string | null>, key: K, to: string) => {
          const was = on[key];
          on[key] = to;
          undo.push(() => {
            if (on[key] === to) on[key] = was;
          });
        };
        const swap = (t: string) => pairs.reduce((acc, [re, to]) => acc.replace(new RegExp(re, "g"), to), t);
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = n.nodeValue ?? "";
          if (has.test(t)) set(n as unknown as Record<"nodeValue", string | null>, "nodeValue", swap(t));
        }
        // The team's avatar shows its first letter beside its name.
        for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-initial='A']"))) el.setAttribute("data-initial", "F");
        for (const el of Array.from(document.querySelectorAll<HTMLElement>("span, div"))) {
          const letter = initials.find(([from]) => el.children.length === 0 && el.textContent?.trim() === from);
          if (!letter) continue;
          // Its name is within a few levels, in a short block such as the team switcher.
          for (let up: HTMLElement | null = el.parentElement, i = 0; up && i < 3; up = up.parentElement, i++) {
            const t = up.textContent ?? "";
            if (t.length < 80 && new RegExp(letter[1], "i").test(t)) {
              set(el.firstChild as unknown as Record<"nodeValue", string | null>, "nodeValue", letter[2]);
              break;
            }
          }
        }
        for (const el of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"))) {
          if (has.test(el.value)) set(el as unknown as Record<"value", string | null>, "value", swap(el.value));
          if (has.test(el.placeholder)) set(el as unknown as Record<"placeholder", string | null>, "placeholder", swap(el.placeholder));
        }
      }, { pairs, initials: Object.entries(INITIALS).map(([from, [near, to]]) => [from, near.source, to] as const), old: OLD })
      .catch(() => {});
  }
  await page.waitForTimeout(100);
}

/**
 * A picture of one part of a page with the page's own space around it, so no
 * word or border sits on the picture's edge. Bars that stay on screen (the
 * header, the phone's tab bar) are left out, never drawn across it.
 */
export async function partPicture(page: Page, part: Locator, path: string, pad = 20) {
  await part.scrollIntoViewIfNeeded();
  await renameCompany(page);
  await page.waitForTimeout(300);
  const clip = await part.evaluate((el, pad) => {
    const r = el.getBoundingClientRect();
    const x = Math.max(0, r.x + window.scrollX - pad);
    const y = Math.max(0, r.y + window.scrollY - pad);
    return { x, y, width: Math.min(document.documentElement.clientWidth - x, r.right + window.scrollX + pad - x), height: r.bottom + window.scrollY + pad - y };
  }, pad);
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") el.dataset.shotHidden = el.style.visibility || "-";
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-shot-hidden]"))) el.style.visibility = "hidden";
  });
  try {
    await page.screenshot({ path, fullPage: true, clip });
  } finally {
    await page.evaluate(() => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-shot-hidden]"))) {
        el.style.visibility = el.dataset.shotHidden === "-" ? "" : (el.dataset.shotHidden ?? "");
        delete el.dataset.shotHidden;
      }
    });
  }
}
