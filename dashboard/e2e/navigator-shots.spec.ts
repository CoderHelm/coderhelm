import { expect, test } from "@playwright/test";
import { capture, prepare, SHOTS_DIR, bottomOf } from "./landing-shots-kit";
import { ago, mockCourse, openCourse, type Sent } from "./navigator-data";
import { mockReadiness, ticket, V1 } from "./navigator-readiness-data";
import { mockPlanned, NOW } from "./navigator-planned-data";
import { hideDevOverlay } from "./needs-data";
import type { Page } from "@playwright/test";
import { hers, mockGiveAll, queueOf } from "./give-all-data";
import { skipLanding } from "./needs-data";

// Navigator, for the docs and coderhelm.com, from the same made up data as
// navigator.spec.ts (team Acme, ACME tickets, invented people). Only runs with
// LANDING_SHOTS_DIR set (see landing-shots-kit.ts); each picture is saved
// light and dark.

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(async ({ page }) => {
  await prepare(page);
  // The pictures show the whole team's sprint, so the switch says so.
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
});

test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 2400 } });
  const open = (page: import("@playwright/test").Page, path = "/navigator", state: "scrum" | "kanban" = "scrum") => openCourse(page, state, { width: 1440, height: 2400 }, [], {}, path);

  /** Navigator with whether each ticket is ready, and ACME-251's plan. */
  const openReady = async (page: Page, path = "/navigator", height = 2400) => {
    const sent: Sent[] = [];
    await mockCourse(page, "scrum", sent, {});
    const v2 = { ...V1, n: 2, source: "claude", source_words: "Claude", by: "Marco Diaz", title: "Saved address on the receipt", steps: 4, paths: 3, questions: 1 };
    await mockReadiness(page, sent, { ticket: ticket({ plan_head: { state: "attached", current: 2, version: v2, versions: [v2, V1] } }) });
    await page.clock.setFixedTime(new Date(ago(0)));
    await hideDevOverlay(page);
    await skipLanding(page);
    await page.setViewportSize({ width: 1440, height });
    await page.goto(path);
  };

  test("navigator: the forecast, what needs a decision, what to start next and every ticket", async ({ page }) => {
    // Dana may give tickets: Give all to CoderHelm is beside the order; each ticket says whether it is ready.
    const sent: Sent[] = [];
    await openCourse(page, "scrum", { width: 1440, height: 2400 }, sent, { before: async (p) => { await mockGiveAll(p); await mockReadiness(p, sent, {}); } });
    await expect(page.getByTestId("navigator-give-all")).toBeVisible();
    await expect(page.getByTestId("navigator-ready-summary")).toBeVisible();
    await expect(page.getByTestId("navigator-card").first()).toBeVisible();
    await page.getByTestId("navigator-unknowns").evaluate((el) => el.remove());
    const end = await bottomOf(page.getByTestId("navigator-board"));
    await capture(page, "navigator-board", undefined, end + 16);
  });

  test("navigator-give-all: the list, in Navigator's order, with what is recommended and why", async ({ page }) => {
    await openCourse(page, "scrum", { width: 1440, height: 1000 }, [], { mutate: hers, before: (p) => mockGiveAll(p) });
    await page.getByTestId("navigator-give-all").click();
    const panel = page.getByTestId("give-all-panel");
    await expect(panel.getByTestId("give-all-row")).toHaveCount(3);
    await capture(page, "navigator-give-all");
  });

  test("navigator-give-all-running: the queue while it runs, with Pause and Stop", async ({ page }) => {
    await openCourse(page, "scrum", { width: 1440, height: 2400 }, [], {
      mutate: (d) => {
        hers(d);
        // The first one is at work: it has left Start next.
        Object.assign(d.items.find((i) => i.key === "ACME-246")!, { stage: "building", run: { id: "run_246", state: "running", step: 2, steps_total: 6 }, status_line: "Writing the code, 2 of 6 steps" });
      },
      before: (p) => mockGiveAll(p, { queue: queueOf(["ACME-246", "ACME-244", "ACME-250"]) }),
    });
    await expect(page.getByTestId("give-all-strip")).toBeVisible();
    await page.getByTestId("navigator-unknowns").evaluate((el) => el.remove());
    await capture(page, "navigator-give-all-running", undefined, (await bottomOf(page.getByTestId("navigator-next"))) + 24);
  });

  test("navigator-planned: a sprint planned in Claude, with the moves that wait for Jira", async ({ page }) => {
    const sent: Sent[] = [];
    await mockCourse(page, "scrum", sent, {});
    await mockPlanned(page, sent);
    await page.clock.setFixedTime(new Date(NOW));
    await hideDevOverlay(page);
    await page.setViewportSize({ width: 1440, height: 2400 });
    await page.goto("/navigator");
    await expect(page.getByTestId("navigator-planned")).toBeVisible();
    await expect(page.getByTestId("navigator-card").first()).toBeVisible();
    await page.getByTestId("navigator-unknowns").evaluate((el) => el.remove());
    await capture(page, "navigator-planned", undefined, (await bottomOf(page.getByTestId("navigator-forecast"))) + 24);
  });

  test("navigator-order: the order of work as waves", async ({ page }) => {
    await open(page, "/navigator?tab=order");
    await expect(page.getByTestId("navigator-wave").first()).toBeVisible();
    await capture(page, "navigator-order", undefined, (await bottomOf(page.getByTestId("navigator-add-rule").locator("xpath=.."))) + 24);
  });

  test("navigator-ticket: one ticket, its order rules and what CoderHelm read", async ({ page }) => {
    await openCourse(page, "scrum", { width: 1440, height: 1250 }, [], {}, "/navigator?item=ACME-247");
    await expect(page.getByTestId("navigator-rules")).toBeVisible();
    await capture(page, "navigator-ticket");
  });

  test("navigator-ready: a ticket that needs a decision, why, and its plan", async ({ page }) => {
    await openReady(page, "/navigator?item=ACME-251", 1250);
    await expect(page.getByTestId("ready-plan-version")).toHaveText("Plan v2");
    await capture(page, "navigator-ready");
  });

  test("navigator-kanban: throughput and how old work in progress is", async ({ page }) => {
    await open(page, "/navigator", "kanban");
    await expect(page.getByTestId("navigator-headline")).toBeVisible();
    await capture(page, "navigator-kanban", undefined, (await bottomOf(page.locator("[data-testid=navigator-card][data-key=ACME-318]"))) + 24);
  });
});

test.describe("phone", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

  test("phone-navigator: decide first, then what is next", async ({ page }) => {
    await openCourse(page, "scrum", { width: 390, height: 844 });
    await expect(page.getByTestId("navigator-decide")).toBeVisible();
    await page.getByTestId("navigator-unknowns").evaluate((el) => el.remove());
    // The bar sits on the viewport's bottom edge: the viewport ends under a whole card.
    const bar = (await page.getByTestId("phone-bar").boundingBox())!.height;
    const end = await bottomOf(page.getByTestId("navigator-decide").getByRole("article").nth(1));
    await page.setViewportSize({ width: 390, height: Math.round(end + 16 + bar) });
    await page.waitForTimeout(300);
    await capture(page, "phone-navigator");
  });

  test("phone-navigator-ticket: a ticket fills the screen", async ({ page }) => {
    await openCourse(page, "scrum", { width: 390, height: 844 }, [], {}, "/navigator?item=ACME-246");
    await expect(page.getByTestId("navigator-rules")).toBeVisible();
    await skipLanding(page);
    await capture(page, "phone-navigator-ticket");
  });
});
