import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openForYou, pickFromMenu } from "./foryou-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// Screenshots of For you with the invented bookstore team, at 1440 and 375
// wide, for the pull request and the docs. Written only when E2E_SHOTS_DIR
// is set; the checks are in foryou.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;

/** The whole page: the shell scrolls inside <main>, so the window grows to hold it. */
async function whole(page: Page, name: string) {
  const vp = page.viewportSize()!;
  const h = await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll("body, body *")).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) || e === document.body).map((e) => e.scrollHeight)));
  await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, h + 60) });
  await shot(page, name);
  await page.setViewportSize(vp);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(DIR!, `${name}.png`) });
}

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };

test("desktop screenshots: For you and its states", async ({ page }) => {
  test.skip(!DIR, "E2E_SHOTS_DIR is not set");
  test.setTimeout(300_000);
  await openForYou(page, "busy", DESKTOP, [], { open: [] });
  await expect(page.getByTestId("fy-need")).toHaveCount(6);
  await whole(page, "desktop-busy");
  await page.getByTestId("fy-sprint-toggle").click();

  // Why CoderHelm suggests a ticket, then the dismiss reasons.
  await pickFromMenu(page, page.getByTestId("fy-offer"), "Why these");
  await page.getByTestId("fy-offer").scrollIntoViewIfNeeded();
  await shot(page, "desktop-suggestion-why");
  const t = page.getByTestId("fy-ticket").filter({ hasText: "BOOK-118" });
  await t.getByTestId("fy-fit").click();
  await page.getByTestId("fy-sug-dismiss").click();
  await t.getByTestId("fy-sug-reasons").scrollIntoViewIfNeeded();
  await shot(page, "desktop-dismiss-reasons");

  // Why a ticket needs a plan first.
  await openForYou(page, "busy", DESKTOP);
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-fit").click();
  await expect(page.getByTestId("fy-fit-why")).toBeVisible();
  await shot(page, "desktop-fit-popover");
  await page.keyboard.press("Escape");

  // Give to CoderHelm: the preview, then the run starting.
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
  await expect(page.getByTestId("fy-plan-text")).toBeVisible();
  await shot(page, "desktop-give-sheet");
  await page.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("fy-work").first()).toContainText("Add an empty state");
  await page.getByTestId("fy-section-working").scrollIntoViewIfNeeded();
  await shot(page, "desktop-after-give");

  // Its message has gone, so it doesn't lie over the panel's title.
  await expect(page.getByTestId("toast")).toHaveCount(0, { timeout: 20_000 });
  await pickFromMenu(page, page, "Customize", "More for this page");
  await expect(page.getByTestId("fy-customize")).toBeVisible();
  await shot(page, "desktop-customize");

  // The plan a "Draft a plan first" run waits on, as written.
  await openForYou(page, "busy", DESKTOP, [], { planAsk: true });
  await page.getByTestId("fy-need").filter({ hasText: "Add an empty state" }).getByTestId("fy-need-action").click();
  await expect(page.getByTestId("fy-plan-step")).toHaveCount(3);
  await shot(page, "desktop-plan-sheet");
  await page.keyboard.press("Escape");

  // Waiting on others, with a nudge sent.
  await openForYou(page, "busy", DESKTOP, [], { open: [] });
  await page.getByTestId("fy-waiting").last().scrollIntoViewIfNeeded();
  await shot(page, "desktop-waiting-nudge");

  for (const st of ["quiet", "partial", "nc"] as const) {
    await openForYou(page, st, DESKTOP);
    await expect(page.getByTestId("fy-status")).toBeVisible();
    await whole(page, `desktop-${st}`);
  }
  await page.route("**/api/foryou", async () => {
    /* never answers: the loading state */
  });
  await page.goto("/foryou");
  await expect(page.getByTestId("fy-loading")).toBeVisible();
  await shot(page, "desktop-loading");
});

test("phone screenshots: For you at 375", async ({ page }) => {
  test.skip(!DIR, "E2E_SHOTS_DIR is not set");
  test.setTimeout(180_000);
  await openForYou(page, "busy", PHONE);
  await expect(page.getByTestId("fy-need")).toHaveCount(6);
  await shot(page, "phone-busy");
  await page.getByTestId("fy-section-suggested").scrollIntoViewIfNeeded();
  await shot(page, "phone-suggestion");
  await openForYou(page, "nc", PHONE);
  await expect(page.getByTestId("fy-ask-github")).toBeVisible();
  await shot(page, "phone-not-connected");
});
