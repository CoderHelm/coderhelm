import { expect, test, type Locator } from "@playwright/test";
import type { ForYou } from "../src/lib/foryou";
import { bottomOf, capture, prepare, SHOTS_DIR, topOf } from "./landing-shots-kit";
import { mockOverview } from "./prs-overview-mock";
import { ON_IT, openForYou, SIGNALS } from "./foryou-data";
import { hideDevOverlay, mockNeedSources, skipLanding } from "./needs-data";

// The Pull requests pages, and the same list and a merge on a phone, for
// coderhelm.com, from the same made up data as prs.spec.ts,
// prs-overview.spec.ts and phone-foryou.spec.ts and foryou.spec.ts (team Acme, invented people).
// Only runs with LANDING_SHOTS_DIR set (see landing-shots-kit.ts).

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));

// The busy For you page with a red main the viewer caused, above the reviews.
// The page's closing groups are left out so the picture ends on a whole card:
// the first screen is what needs the person, from the top.
const forYouTop = (b: ForYou) => {
  b.needs.fix = [{ ...SIGNALS.mainRed, on_it: ON_IT } as never];
  b.needs.asks = [];
  b.withdrawn = [];
  const n = b.needs.fix.length + b.needs.reviews.length + b.needs.returned.length;
  b.header = { ...b.header, needs: n };
  b.stats.waiting_on_you = { count: n, oldest: b.stats.waiting_on_you.oldest };
};

// Every picture ends on a whole row, card or group (never through a line of
// text) and keeps the page's own left gutter: capture() takes the page from
// the menu's edge, so nothing of the app is cut into.
test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 2400 } });

  // Wide enough for the list and the open pull request side by side. It ends
  // under the "CoderHelm working" group, where the open pull request's Path to
  // merge and Wait ledger have ended too, just above its Timeline.
  test("prs: grouped by whose turn it is, one open beside the list", async ({ page }) => {
    await mockOverview(page, "normal");
    await page.goto("/prs?pr=acme%2Fweb%23212");
    await expect(page.getByTestId("pr-row").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Path to merge" })).toBeVisible();
    const group = await bottomOf(page.getByTestId("pr-row").nth(2));
    const timeline = await topOf(page.getByRole("heading", { name: "Timeline", exact: true }));
    await capture(page, "prs", undefined, Math.max(group, timeline - 16) + 14);
  });

  // The busy fixture: the one thing to do next, then what else is yours,
  // what waits on others and what CoderHelm is doing, ending under that group.
  test("foryou: do this next, then the rest by whose turn it is", async ({ page }) => {
    await openForYou(page, "busy", { width: 1440, height: 2400 }, [], { open: [], mutate: forYouTop });
    await expect(page.getByTestId("fy-section-next")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, "foryou", undefined, (await bottomOf(page.getByTestId("fy-section-working"))) + 16);
  });

  // The headline and the groups a person can move first.
  test("prs-overview: what can be merged, what is stuck and on whom", async ({ page }) => {
    await mockOverview(page, "normal");
    await page.goto("/prs/overview");
    await expect(page.getByTestId("overview-headline")).toBeVisible();
    // Ends under the first row of groups: ready to merge and the largest one beside it.
    const end = Math.max(await bottomOf(page.getByTestId("group-ready")), await bottomOf(page.getByTestId("group-review")));
    await capture(page, "prs-overview", undefined, end + 16);
  });
});

test.describe("phone", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 375, height: 812 } });

  // The bottom bar sits on the viewport's bottom edge, so the viewport is made
  // as tall as the page down to a group's end plus the bar: the last thing
  // above the bar is a whole group, not half a row.
  async function endOnGroup(page: import("@playwright/test").Page, headings: Locator, min: number) {
    const bar = (await page.getByTestId("phone-bar").boundingBox())!.height;
    const tops = await headings.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top + window.scrollY));
    const end = tops.find((t) => t - 20 >= min);
    await page.setViewportSize({ width: 375, height: Math.round((end ? end - 20 : min) + bar) });
    await page.waitForTimeout(300);
  }

  // The overview's first screen as a phone draws it, down to the headline's
  // card with the bar of groups, for the home page on phones.
  test("phone-prs-overview: what can be merged, what is stuck and on whom", async ({ page }) => {
    await mockOverview(page, "normal");
    await skipLanding(page);
    await page.goto("/prs/overview");
    await expect(page.getByTestId("overview-headline")).toBeVisible();
    await page.addStyleTag({ content: "[data-testid=phone-bar]{display:none!important}" });
    await capture(page, "phone-prs-overview", undefined, (await bottomOf(page.getByTestId("overview-headline"))) + 16);
  });

  test("phone-prs: the Pull requests list above the bottom bar", async ({ page }) => {
    await mockOverview(page, "normal");
    await skipLanding(page);
    await page.goto("/prs");
    await expect(page.getByTestId("pr-row").first()).toBeVisible();
    await expect(page.getByTestId("phone-bar")).toBeVisible();
    // The filter chips scroll sideways on a phone, so one is always half shown.
    await page.addStyleTag({ content: "[data-testid=prs-views]{display:none!important}" });
    await endOnGroup(page, page.locator("main h2").filter({ hasText: /^(CoderHelm working|A person|Machines|Done)/ }), 620);
    await capture(page, "phone-prs");
  });

  // The merge sheet rises over the pull request. The viewport is trimmed so the
  // page behind ends on the Checks card instead of half a card.
  test("phone-merge: merging a pull request from the phone", async ({ page }) => {
    await mockNeedSources(page);
    await hideDevOverlay(page);
    await skipLanding(page);
    await page.goto("/foryou/pr?repo=acme%2Fweb&number=812&run=run_m1");
    await expect(page.getByTestId("pr-verdict")).toContainText("Approved");
    await page.getByTestId("pr-actions").getByRole("button", { name: "Merge" }).click();
    const dialog = page.getByRole("dialog", { name: "Merge #812?" });
    await expect(dialog).toBeVisible();
    const checks = await bottomOf(page.getByText("All passing"));
    const top = (await dialog.boundingBox())!.y;
    const cut = top - (checks + 24 + 8);
    if (cut > 0) {
      await page.setViewportSize({ width: 375, height: 812 - Math.round(cut) });
      await page.waitForTimeout(300);
    }
    await capture(page, "phone-merge");
  });
});
