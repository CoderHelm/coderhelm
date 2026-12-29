import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { guardPictures, TAKING, setPictureFont } from "./picture-font";

// The docs' pictures of the terminal (docs/public/images/local-runs/watch*):
// the screen as coderhelm-platform draws it (services/runner, the pictures of
// tests/watch_terminal.rs, invented data), kept in terminal-fixtures/ as one
// line of text per row. f1 to f6 are the terminal's colors, b, d and u bold,
// dim and underlined; an <i> is one character that must fill its cell in any
// font, an i.line a rule across and an i.bar the one between two columns.
// Only with TERMINAL_SHOTS_DIR set.

const DIR = process.env.TERMINAL_SHOTS_DIR;
test.skip(!DIR, "TERMINAL_SHOTS_DIR not set");
if (TAKING) test.use({ deviceScaleFactor: 2, viewport: { width: 1000, height: 720 } });

const THEMES = {
  "-dark": { bg: "#15171c", fg: "#d8dae0", dim: "#8f929b", f1: "#f2777a", f2: "#7fc98a", f3: "#e8c268", f6: "#5cc8d7" },
  "": { bg: "#ffffff", fg: "#24262b", dim: "#6b6e76", f1: "#c4313a", f2: "#23803a", f3: "#94670a", f6: "#0b7285" },
};

for (const [name, words, columns] of [["watch", "Needs you", 117], ["watch-run", "FERN-", 116]] as const)
  test(`${name}: the terminal screen`, async ({ page }) => {
    await setPictureFont(page);
    guardPictures(page);
    const rows = fs.readFileSync(path.join(__dirname, `terminal-fixtures/${name}.html`), "utf8");
    for (const [theme, c] of Object.entries(THEMES)) {
      const css = `body{margin:0;background:${c.bg}}
pre{margin:0;padding:14px;display:inline-block;width:${columns}ch;color:${c.fg};font:13px/20px var(--font-mono);font-variant-ligatures:none}
.b{font-weight:600}.d{color:${c.dim}}.u{text-decoration:underline;text-underline-offset:3px}
.f1{color:${c.f1}}.f2{color:${c.f2}}.f3{color:${c.f3}}.f6{color:${c.f6}}
i{display:inline-flex;justify-content:center;width:1ch;height:20px;vertical-align:top;font-style:normal}i.w{width:2ch}
i.line{height:10px;border-bottom:1px solid;opacity:.5}
i.bar{box-sizing:border-box;width:.5ch;margin-left:.5ch;border-left:1px solid;opacity:.5}`;
      const body = `<!DOCTYPE html><html><head><style>${css}</style></head><body><pre>${rows}</pre></body></html>`;
      await page.route("**/__terminal", (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body }));
      await page.goto("/__terminal");
      await expect(page.getByText(words).first()).toBeVisible();
      await page.locator("pre").screenshot({ path: path.join(DIR!, `${name}${theme}.png`) });
      await page.unroute("**/__terminal");
    }
  });
