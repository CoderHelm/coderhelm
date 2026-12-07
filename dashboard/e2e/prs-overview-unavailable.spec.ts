import { expect, test } from "@playwright/test";
import type { PrsOverview } from "../src/lib/api";
import { overview } from "./prs-overview-data";
import { mockOverview } from "./prs-overview-mock";

// What GitHub didn't return reads "Not available" with a count and the
// permission to add: never 0, never "No review", never a warning colour, and
// the verdict is not driven by it. Merged pull requests whose reviews GitHub
// refused used to read as "no review".

const REASON = "Not available: GitHub didn't return reviews for 3 repos (56 pull requests). The GitHub App needs Pull requests: read for it; an admin can add it in the app's settings.";
const CHECKS = "Not available: GitHub didn't return checks for 3 repos (61 pull requests). The GitHub App needs Checks: read and Commit statuses: read for it; an admin can add it in the app's settings.";

/** The normal overview, with every review and check GitHub's answer lacked. */
function refused(): PrsOverview {
  const o = overview("normal");
  return {
    ...o,
    repos: o.repos.map((r) => ({ ...r, human_reviewed: null, ci_first_try: null, reviews_unavailable: 18, bypasses_unreviewed: 0 })),
    review: {
      ...o.review,
      gap: null,
      depth: { ...o.review.depth, merged_without_review: null },
      first_review_human: null,
      first_review_any: null,
      coverage: { merged: 56, human: 0, ai_only: 0, non_owner: 0, bypass: 0, none: 0, unknown: 56 },
    },
    failures: { ...o.failures, ci_first_try: null, ci_fail_rate: null },
    summary: { ...o.summary, tiles: o.summary.tiles.map((t) => (t.fact === "reviewed" ? { ...t, value: null, delta: null } : t)) },
    unavailable: [
      { what: "reviews", label: "reviews", prs: 56, repos: 3, repo_names: ["acme/web", "acme/checkout", "acme/api"], needs: "Pull requests: read", text: REASON },
      { what: "checks", label: "checks", prs: 61, repos: 3, repo_names: ["acme/web", "acme/checkout", "acme/api"], needs: "Checks: read and Commit statuses: read", text: CHECKS },
    ],
    missing: [
      ...o.missing.filter((m) => !["review.coverage", "failures.ci_first_try", "summary.tiles.reviewed"].includes(m.path)),
      { path: "review.coverage", reason: "unavailable", text: REASON },
      { path: "review.first_review_human", reason: "unavailable", text: REASON },
      { path: "summary.tiles.reviewed", reason: "unavailable", text: REASON },
      { path: "failures.ci_first_try", reason: "unavailable", text: CHECKS },
    ],
  };
}

test("reviews GitHub didn't return read Not available, never No review, and never red", async ({ page }) => {
  await mockOverview(page, () => refused());
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("overview-summary")).toBeVisible();

  const review = page.getByTestId("panel-review");
  // The count and the permission, in words.
  await expect(page.getByTestId("unavailable-reviews")).toContainText("Not available: GitHub didn't return reviews for 3 repos (56 pull requests)");
  await expect(page.getByTestId("unavailable-reviews")).toContainText("Pull requests: read");
  await expect(page.getByTestId("coverage-unknown")).toContainText("56 of 56: Not available");
  // Not a bar of reds and not a row of zeros.
  await expect(page.getByTestId("coverage-bar")).toHaveCount(0);
  await expect(review).not.toContainText("No review");
  await expect(review).not.toContainText("Human-approved 0");
  // Said in the muted text of every gap, not in a warning colour.
  for (const id of ["unavailable-reviews", "coverage-unknown"]) {
    await expect(page.getByTestId(id)).not.toHaveClass(/bad|danger|warn/);
    await expect(page.getByTestId(id).locator("[class*='bad-'], [class*='danger'], [class*='warn']")).toHaveCount(0);
  }

  // The tile and the repo rows say it too.
  const tile = page.getByTestId("summary-tile").filter({ has: page.locator('[data-fact="reviewed"]') });
  await expect(tile).toContainText("Not available");
  await expect(page.getByTestId("not-available").first()).toBeVisible();

  // CI first try is not 0%, and says why.
  const failures = page.getByTestId("panel-failures");
  await expect(failures).toContainText("CI green on the first try");
  await expect(failures.getByTestId("not-available")).toHaveText("Not available");
  await expect(failures).not.toContainText("0%");
  await expect(page.getByTestId("unavailable-checks")).toContainText("Checks: read and Commit statuses: read");

  // Unknown data drives no verdict.
  await expect(page.getByTestId("overview-summary")).not.toHaveAttribute("data-verdict", "slipping");
});

test("some reviews returned and some not: the known ones are counted, the rest said apart", async ({ page }) => {
  await mockOverview(page, () => {
    const o = refused();
    return { ...o, review: { ...o.review, coverage: { merged: 56, human: 13, ai_only: 6, non_owner: 0, bypass: 0, none: 7, unknown: 30 } } };
  });
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("coverage-unknown")).toContainText("30 of 56: Not available");
  await expect(page.getByTestId("coverage-bar")).toBeVisible();
  // The share of human-approved is over the 26 that were read, not the 56.
  await expect(page.getByTestId("panel-review")).toContainText("(50%)");
});

test("the stale panel and the waiting list count what could not be judged, said Not available", async ({ page }) => {
  await mockOverview(page, () => {
    const o = refused();
    return { ...o, stale: { ...o.stale, unknown: 4 }, review: { ...o.review, queue: { ...o.review.queue!, unknown: 3 } } };
  });
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("stale-unknown")).toHaveText("4 pull requests idle on a reviewer, not judged: Not available");
  await expect(page.getByTestId("review-queue")).toContainText("3 more: Not available");
  // None of it is a zero.
  await expect(page.getByTestId("stale-unknown")).not.toHaveClass(/bad|danger|warn/);
});

test("on a phone the review sentence says Not available, whole or in part, never a count of none", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockOverview(page, () => refused());
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("overview-phone")).toBeVisible();
  await expect(page.getByTestId("phone-review")).toHaveText("Review: Not available for 56 merged");

  await mockOverview(page, () => {
    const o = refused();
    return { ...o, review: { ...o.review, coverage: { merged: 56, human: 13, ai_only: 6, non_owner: 0, bypass: 0, none: 7, unknown: 30 } } };
  });
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("phone-review")).toHaveText("Review: 13 of 26 human-approved, AI only 6, none 7, 30 Not available");
});

test("when the names are cut short, only a named repo reads Not available for its checks", async ({ page }) => {
  await mockOverview(page, () => {
    const o = refused();
    // Seven repos refused, one named: the unnamed ones are not claimed.
    return { ...o, unavailable: o.unavailable!.map((u) => (u.what === "checks" ? { ...u, repos: 7, repo_names: [o.repos[0].repo] } : u)) };
  });
  await page.goto("/prs/overview?org=acme");
  const rows = page.getByTestId("repo-row");
  // Both rows say it for their reviews; only the named repo says it for checks.
  const said = async (i: number) => ((await rows.nth(i).innerText()).match(/Not available/g) ?? []).length;
  expect(await said(0)).toBe(2);
  expect(await said(1)).toBe(1);
});
