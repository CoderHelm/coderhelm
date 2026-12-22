import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockOverview } from "./prs-overview-mock";
import { partPicture, renameCompany } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Screenshots of the overview's headline figure and trend cards, at 1440 and
// 390 wide: as opened, and with a week, a month and a list opened. Written
// only when E2E_SHOTS_DIR is set (E2E_SHOTS_TAG names them, "after" by
// default); the checks are in prs-overview.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;
const TAG = process.env.E2E_SHOTS_TAG || "after";
const SIZES = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } } as const;

async function snap(page: Page, testId: string, name: string) {
  const el = page.getByTestId(testId);
  if (!(await el.count())) return;
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  // With a margin, so the section's place on the page shows.
  const b = (await el.boundingBox())!;
  const vp = page.viewportSize()!;
  await page.screenshot({ path: path.join(DIR!, `${TAG}-${name}.png`), fullPage: true, clip: { x: Math.max(0, b.x - 24), y: Math.max(0, b.y + (await page.evaluate(() => window.scrollY)) - 32), width: Math.min(vp.width, b.width + 48), height: b.height + 56 } });
}

// The docs pictures (docs/public/images/pull-requests-overview), with
// E2E_DOCS_SHOTS_DIR set: the first screen, the headline and the insights.
test("docs pictures of the overview", async ({ page }) => {
  const docs = process.env.E2E_DOCS_SHOTS_DIR;
  test.skip(!docs, "E2E_DOCS_SHOTS_DIR is not set");
  fs.mkdirSync(docs!, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockOverview(page, "normal");
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("overview-body")).toBeVisible();
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(docs!, "org-desktop.png") });
  const kept = page.getByTestId("overview-kept");
  await kept.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await partPicture(page, kept, path.join(docs!, "kept-desktop.png"));
  // Insights, the first one opened on its pull requests.
  const ins = page.getByTestId("overview-insights");
  await renameCompany(page);
  await ins.getByTestId("insight-toggle").first().click();
  await page.waitForTimeout(300);
  // The whole page with a clip, so the sticky bar at the top never covers the heading.
  const b = (await ins.boundingBox())!;
  const top = b.y + (await page.evaluate(() => window.scrollY));
  await page.screenshot({ path: path.join(docs!, "insights-desktop.png"), fullPage: true, clip: { x: b.x - 16, y: top - 16, width: b.width + 32, height: b.height + 32 } });
});

for (const [w, size] of Object.entries(SIZES)) {
  test(`trend cards at ${w}`, async ({ page }) => {
    test.skip(!DIR, "E2E_SHOTS_DIR is not set");
    fs.mkdirSync(DIR!, { recursive: true });
    await page.setViewportSize(size);
    await mockOverview(page, "normal");
    await page.goto("/prs/overview?org=acme");
    await expect(page.getByTestId("overview-body")).toBeVisible();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await snap(page, "overview-kept", `kept-${w}`);
    await snap(page, "overview-insights", `insights-${w}`);
    await page.getByTestId("overview-insights").getByTestId("insight-toggle").first().click();
    await snap(page, "overview-insights", `insights-${w}-open`);
    await snap(page, "overview-better", `cards-${w}`);
    if (TAG === "before") return;
    // A week of the headline chart, hovered and opened.
    const weeks = page.getByTestId("kept-week");
    const n = await weeks.count();
    await weeks.nth(n - 6).hover();
    await snap(page, "overview-kept", `kept-${w}-hover`);
    await weeks.nth(n - 6).click();
    await snap(page, "overview-kept", `kept-${w}-week`);
    await page.getByTestId("rework-people").click();
    await snap(page, "kept-rework", `rework-${w}-open`);
    // A month of the speed card and a week of the open chart.
    await page.getByTestId("speed-month").last().click();
    const open = page.getByTestId("open-week");
    await open.nth((await open.count()) - 4).click();
    await open.nth((await open.count()) - 4).hover();
    await snap(page, "overview-better", `cards-${w}-open`);
  });
}
