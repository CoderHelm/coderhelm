import { expect, test } from "@playwright/test";
import { openCourse } from "./navigator-data";

// Pictures of the real-sized Navigator page (invented data) for a look at
// desktop and phone width. Only runs with NAVIGATOR_SHOTS_DIR set.
const DIR = process.env.NAVIGATOR_SHOTS_DIR;
test.skip(!DIR, "NAVIGATOR_SHOTS_DIR not set");

const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };

test("desktop mine", async ({ page }) => {
  await openCourse(page, "big", DESKTOP, [], {}, "/navigator");
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await page.screenshot({ path: `${DIR}/navigator-desktop-mine.png`, fullPage: true });
});

test("desktop everyone", async ({ page }) => {
  await openCourse(page, "big", DESKTOP, [], { age: 240 }, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await page.screenshot({ path: `${DIR}/navigator-desktop-everyone.png`, fullPage: true });
  await page.getByTestId("navigator-unplanned-toggle").click();
  await page.getByTestId("navigator-unplanned").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/navigator-desktop-unplanned-show.png`, fullPage: false });
});

test("desktop failed", async ({ page }) => {
  await openCourse(page, "unread", DESKTOP, [], {}, "/navigator");
  await expect(page.getByTestId("navigator-unread")).toBeVisible();
  await page.screenshot({ path: `${DIR}/navigator-desktop-failed.png`, fullPage: false });
});

test("phone mine and everyone", async ({ page }) => {
  await openCourse(page, "big", PHONE, [], {}, "/navigator");
  await expect(page.getByTestId("navigator-decide")).toBeVisible();
  await page.screenshot({ path: `${DIR}/navigator-phone-mine.png`, fullPage: true });
  await page.screenshot({ path: `${DIR}/navigator-phone-mine-top.png` });
  await page.getByTestId("navigator-view-everyone").click();
  await expect(page.getByTestId("navigator-likely")).toContainText("of 110");
  await page.screenshot({ path: `${DIR}/navigator-phone-everyone-top.png` });
  await page.screenshot({ path: `${DIR}/navigator-phone-everyone.png`, fullPage: true });
  await page.getByTestId("navigator-unplanned-toggle").click();
  await page.getByTestId("navigator-unplanned").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/navigator-phone-unplanned-show.png`, fullPage: false });
});
