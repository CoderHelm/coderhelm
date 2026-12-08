import { expect, test } from "@playwright/test";
import { capture, prepare, SHOTS_DIR, bottomOf } from "./landing-shots-kit";
import { openCourse } from "./course-data";
import { skipLanding } from "./needs-data";

// Course, for the docs and coderhelm.com, from the same made up data as
// course.spec.ts (team Acme, ACME tickets, invented people). Only runs with
// LANDING_SHOTS_DIR set (see landing-shots-kit.ts); each picture is saved
// light and dark.

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));

test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 2400 } });
  const open = (page: import("@playwright/test").Page, path = "/course", state: "scrum" | "kanban" = "scrum") => openCourse(page, state, { width: 1440, height: 2400 }, [], {}, path);

  test("course: the board, the forecast and what is stuck", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("course-card").first()).toBeVisible();
    await page.getByTestId("course-unknowns").evaluate((el) => el.remove());
    const end = await bottomOf(page.getByTestId("course-column").nth(1));
    await capture(page, "course-board", undefined, end + 16);
  });

  test("course-order: the order of work as waves", async ({ page }) => {
    await open(page, "/course?view=order");
    await expect(page.getByTestId("course-wave").first()).toBeVisible();
    await capture(page, "course-order", undefined, (await bottomOf(page.getByTestId("course-add-rule").locator("xpath=.."))) + 24);
  });

  test("course-ticket: one ticket, its order rules and what CoderHelm read", async ({ page }) => {
    await openCourse(page, "scrum", { width: 1440, height: 1250 }, [], {}, "/course?item=ACME-247");
    await expect(page.getByTestId("course-rules")).toBeVisible();
    await capture(page, "course-ticket");
  });

  test("course-kanban: throughput and how old work in progress is", async ({ page }) => {
    await open(page, "/course", "kanban");
    await expect(page.getByTestId("course-throughput")).toBeVisible();
    await capture(page, "course-kanban", undefined, (await bottomOf(page.locator("[data-testid=course-card][data-key=ACME-318]"))) + 24);
  });
});

test.describe("phone", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

  test("phone-course: decide first, then what is next", async ({ page }) => {
    await openCourse(page, "scrum", { width: 390, height: 844 });
    await expect(page.getByTestId("course-decide")).toBeVisible();
    await page.getByTestId("course-unknowns").evaluate((el) => el.remove());
    // The bar sits on the viewport's bottom edge: the viewport ends under a whole card.
    const bar = (await page.getByTestId("phone-bar").boundingBox())!.height;
    const end = await bottomOf(page.getByTestId("course-decide").locator("> *").nth(2));
    await page.setViewportSize({ width: 390, height: Math.round(end + 16 + bar) });
    await page.waitForTimeout(300);
    await capture(page, "phone-course");
  });

  test("phone-course-ticket: a ticket fills the screen", async ({ page }) => {
    await openCourse(page, "scrum", { width: 390, height: 844 }, [], {}, "/course?item=ACME-246");
    await expect(page.getByTestId("course-rules")).toBeVisible();
    await skipLanding(page);
    await capture(page, "phone-course-ticket");
  });
});
