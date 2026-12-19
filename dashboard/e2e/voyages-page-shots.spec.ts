import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { VOYAGE_ID, mockVoyage } from "./voyages-page-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// Screenshots of the voyage page, its item panel, its settings, approve and
// replan, next to the mockups (09, 10, 11, 13, 14, 16). Only when
// VOYAGE_SHOTS_DIR is set; CI runs voyages-page.spec.ts for the behaviour.

const DIR = process.env.VOYAGE_SHOTS_DIR;
test.skip(!DIR, "set VOYAGE_SHOTS_DIR to take the shots");
test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const page_ = `/voyages/detail?id=${VOYAGE_ID}`;

async function shoot(page: Page, name: string, full = true) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR!, `${name}-dark.png`), fullPage: full });
}

test("09 voyage, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page);
  await page.goto(page_);
  await expect(page.getByTestId("forecast-card").first()).toBeVisible();
  await shoot(page, "09-voyage-desktop");
});

test("09 voyage at risk, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page, "at_risk");
  await page.goto(page_);
  await expect(page.getByTestId("forecast-card").first()).toBeVisible();
  await shoot(page, "09-voyage-at-risk-desktop", false);
});

test("09 voyage paused, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page, "paused");
  await page.goto(page_);
  await expect(page.getByTestId("paused-note")).toBeVisible();
  await shoot(page, "09-voyage-paused-desktop", false);
});

test("09 voyage over budget, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page, "over_budget");
  await page.goto(page_);
  await expect(page.getByTestId("budget-note")).toBeVisible();
  await shoot(page, "09-voyage-over-budget-desktop", false);
});

test("09 voyage done, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page, "done");
  await page.goto(page_);
  await expect(page.getByTestId("forecast-head").first()).toContainText("Done");
  await shoot(page, "09-voyage-done-desktop");
});

test("09 decisions and order tabs, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page);
  await page.goto(`${page_}&tab=decisions`);
  await expect(page.getByTestId("decision").first()).toBeVisible();
  await shoot(page, "09-voyage-decisions-desktop");
  await page.goto(`${page_}&tab=order`);
  await page.waitForTimeout(500);
  await shoot(page, "09-voyage-order-desktop");
  await page.goto(`${page_}&tab=items`);
  await shoot(page, "09-voyage-items-desktop");
  await page.goto(`${page_}&tab=spec`);
  await shoot(page, "09-voyage-spec-desktop");
});

for (const [id, name] of [["t517", "running"], ["t518", "stuck"], ["t523", "person"]] as const) {
  test(`10 item panel ${name}, desktop and phone`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await mockVoyage(page);
    await page.goto(`${page_}&item=${id}`);
    await expect(page.getByTestId("item-panel-body")).toBeVisible();
    await shoot(page, `10-item-panel-${name}-desktop`, false);
    await page.setViewportSize(PHONE);
    await shoot(page, `10-item-panel-${name}-phone`, false);
  });
}

test("11 settings, desktop and phone", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page);
  await page.goto(`${page_}&tab=settings`);
  await expect(page.getByTestId("settings-tab")).toBeVisible();
  await shoot(page, "11-settings-desktop");
  await page.setViewportSize(PHONE);
  await shoot(page, "11-settings-phone");
});

test("11 settings without auto-run permission, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page, "no_autorun");
  await page.goto(`${page_}&tab=settings`);
  await page.getByTestId("switch-autorun").click();
  await expect(page.getByTestId("autorun-refused")).toBeVisible();
  await shoot(page, "11-settings-no-autorun-desktop", false);
});

test("13 voyage, phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await mockVoyage(page);
  await page.goto(page_);
  await expect(page.getByTestId("forecast-card").last()).toBeVisible();
  await shoot(page, "13-phone-voyage-phone");
});

test("14 approve, phone and desktop", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await mockVoyage(page);
  await page.goto(`/voyages/approve?id=${VOYAGE_ID}`);
  await expect(page.getByTestId("plan-card")).toBeVisible();
  await shoot(page, "14-phone-approve-phone");
  await page.setViewportSize(DESKTOP);
  await shoot(page, "14-phone-approve-desktop");
});

test("16 replan, desktop and phone", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockVoyage(page);
  await page.goto(`/voyages/replan?id=${VOYAGE_ID}&item=t518`);
  await expect(page.getByTestId("choices")).toBeVisible();
  await shoot(page, "16-replan-desktop");
  await page.setViewportSize(PHONE);
  await shoot(page, "16-replan-phone");
});
