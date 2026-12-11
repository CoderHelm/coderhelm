import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openForYou, type ForYouState } from "./foryou-data";
import { heavyWeek } from "./foryou-heavy";
import { fullWeek } from "./foryou-week";

// Screenshots of For you with invented data: a heavy week, a busy week, a
// sparse one and a quiet one, at 1440 and 390 wide. Written only when
// E2E_SHOTS_DIR is set; E2E_SHOTS_TAG goes in front of each name.

const DIR = process.env.E2E_SHOTS_DIR;
const TAG = process.env.E2E_SHOTS_TAG ?? "foryou";
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } } as const;

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(DIR!, `${TAG}-${name}-first.png`) });
  const vp = page.viewportSize()!;
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, ...Array.from(document.querySelectorAll("main, main *")).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight)));
  await page.setViewportSize({ width: vp.width, height: Math.min(h + 140, 7000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${TAG}-${name}-full.png`) });
  await page.setViewportSize(vp);
}

const CASES: { name: string; state: ForYouState; mutate?: Parameters<typeof openForYou>[4] }[] = [
  { name: "heavy", state: "busy", mutate: { open: [], mutate: heavyWeek } },
  { name: "busy", state: "busy", mutate: { open: [], mutate: (b) => fullWeek(b, { sizes: true }) } },
  { name: "sparse", state: "sparse", mutate: { open: [] } },
  { name: "quiet", state: "quiet", mutate: { open: [] } },
];

for (const [w, size] of Object.entries(SIZES)) {
  for (const c of CASES) {
    test(`For you shots, ${c.name}, at ${w}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      await openForYou(page, c.state, size, [], c.mutate ?? {});
      await expect(page.getByTestId("fy-status")).toBeVisible();
      await shot(page, `${c.name}-${w}`);
    });
  }
}
