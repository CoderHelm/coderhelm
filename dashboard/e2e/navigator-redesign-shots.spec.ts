import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openCourse, type CourseOpts, type CourseState } from "./navigator-data";

// Screenshots of Navigator, first screen and whole page, at 1440 and 390 wide.
// Written only when E2E_SHOTS_DIR is set; the checks are in navigator.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } } as const;
const guess = { account_id: "a1", name: "Dana Ortiz", reason: "Your sign-in email matches this Jira account." };

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(DIR!, `${name}-first.png`) });
  // The shell scrolls inside <main>: make the window as tall as the page.
  const vp = page.viewportSize()!;
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, ...Array.from(document.querySelectorAll("main, main *")).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight)));
  await page.setViewportSize({ width: vp.width, height: Math.min(h + 140, 6000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${name}-full.png`) });
  await page.setViewportSize(vp);
}

const CASES: [name: string, state: CourseState, testId: string, opts?: CourseOpts, path?: string][] = [
  ["mine", "week", "navigator-forecast"],
  ["everyone", "week", "navigator-forecast", {}, "/navigator?view=everyone"],
  ["early", "week", "navigator-forecast", { week: { forecast: "early" } }, "/navigator?view=everyone"],
  ["ontrack", "week", "navigator-forecast", { week: { forecast: "ok" } }, "/navigator?view=everyone"],
  ["undone", "week", "navigator-forecast", { week: { forecast: "undone" } }, "/navigator?view=everyone"],
  ["filtered", "week", "navigator-forecast", {}, "/navigator?view=everyone&show=stuck"],
  ["order", "week", "navigator-waves", {}, "/navigator?view=everyone&tab=order"],
  ["unlinked", "week", "navigator-who", { unlinked: true, suggestion: guess }],
  ["othersprint", "week", "navigator-back-to-team", {}, "/navigator?view=everyone&sprint=s31"],
  ["kanban", "kanban", "navigator-forecast"],
  ["empty", "empty", "navigator-mine-empty"],
  ["nosprint", "no_sprint", "navigator-no-sprint"],
  ["notconnected", "not_connected", "navigator-not-connected"],
  ["appold", "app_old", "navigator-app-old"],
  ["unread", "unread", "navigator-unread"],
  ["error", "error", "navigator-error"],
  ["old", "old", "navigator-old"],
  ["loading", "loading", "navigator-loading"],
];

for (const [w, size] of Object.entries(SIZES)) {
  for (const [name, state, testId, opts, at] of CASES) {
    test(`Navigator, ${name}, at ${w}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      await openCourse(page, state, size, [], opts ?? {}, at);
      await expect(page.getByTestId(testId).first()).toBeVisible();
      await shot(page, `navigator-${name}-${w}`);
    });
  }
}
