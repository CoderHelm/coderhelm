import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { BUDGET_ERROR, iso, mockKnowledge, newBackend } from "./knowledge-page-data";

// No source problem waits for a person. A source the team's monthly token
// limit stopped says why and the day it resumes by itself, links straight
// to the limit, and has a Retry that starts a sync now, says "Retrying…"
// and then how it went. A source whose last sync timed out says when it
// retries on its own. Drawn dark at 1440 and 390.

const SHOTS = process.env.KB_SHOTS_DIR || path.join("test-results", "kb-shots");

async function noSideways(page: Page) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, "nothing scrolls sideways").toBeLessThanOrEqual(1);
}

async function shot(page: Page, name: string, target?: string) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(150);
  if (target) await page.getByTestId(target).screenshot({ path: path.join(SHOTS, `${name}.png`) });
  else await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

for (const width of [1440, 390]) {
  test(`a budget stop says when it resumes and Retry starts a sync, at ${width}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width, height: 900 });
    const db = newBackend("budget");
    await mockKnowledge(page, db);
    await page.goto("/knowledge/base/?id=kb_dw");

    // Why it stopped and when it goes on by itself, with the limit one click away.
    const problems = page.getByTestId("problems");
    const problem = problems.getByTestId("problem").filter({ hasText: "Bookstore catalog" });
    await expect(problem).toContainText("Stopped because the monthly token limit is reached. Resumes by itself on April 1, or as soon as the limit is raised.");
    await expect(problem).not.toContainText("wait for next month");
    await expect(problem.getByTestId("problem-limit")).toHaveAttribute("href", /\/settings\/budget\/#limits$/);
    await expect(problem.getByTestId("source-retry")).toHaveText("Retry");

    // The other source timed out: it says when it retries by itself.
    const handbook = page.getByTestId("source-card").filter({ hasText: "Store handbook" });
    await expect(handbook.getByTestId("source-health")).toContainText(/Retrying (at|in a moment)/);
    await expect(handbook.getByTestId("source-retry")).toHaveText("Retry");
    await noSideways(page);
    await shot(page, `after-dark-${width}`);
    await shot(page, `after-problems-dark-${width}`, "problems");
    const catalogRow = page.getByTestId("source-card").filter({ hasText: "Bookstore catalog" });
    await expect(catalogRow.getByTestId("source-budget")).toHaveText("Raise the limit");
    await expect(catalogRow.getByTestId("source-retry")).toHaveText("Retry");
    await catalogRow.scrollIntoViewIfNeeded();
    await shot(page, `after-connections-dark-${width}`);
    await page.evaluate(() => window.scrollTo(0, 0));

    // Still no room: Retry runs, then says it is still stopped.
    db.settle = { src_catalog: { status: "error", error: { ...BUDGET_ERROR, at: iso(0) }, last_sync_at: iso(0) } };
    await problem.getByTestId("source-retry").click();
    await expect(problem.getByTestId("source-retry")).toHaveText("Retrying…");
    await expect(problem.getByTestId("source-retry")).toBeDisabled();
    expect(db.calls).toContain("POST /api/knowledge/kb_dw/sources/src_catalog/sync");
    await shot(page, `after-retrying-dark-${width}`, "problems");
    const result = problem.getByTestId("retry-result");
    await expect(result).toHaveText(/^Still stopped: Your team's monthly token limit is reached/);
    await expect(result).toHaveAttribute("data-ok", "false");
    await expect(problem.getByTestId("source-retry")).toHaveText("Retry");
    await shot(page, `after-still-stopped-dark-${width}`, "problems");

    // The limit was raised: Retry brings it back, and the problem goes.
    db.settle = { src_catalog: { status: "ready", error: null, retry_at: "", last_sync_at: iso(-1), last_success_at: iso(-1), items: 240 } };
    await problem.getByTestId("source-retry").click();
    const catalog = page.getByTestId("source-card").filter({ hasText: "Bookstore catalog" });
    await expect(catalog.getByTestId("retry-result")).toHaveText("Synced. It's up to date.");
    await expect(catalog).toHaveAttribute("data-status", "ready");
    await expect(problems.getByTestId("problem").filter({ hasText: "Bookstore catalog" })).toHaveCount(0);
    await noSideways(page);
    await catalog.scrollIntoViewIfNeeded();
    await shot(page, `after-synced-dark-${width}`);
  });
}

test("Retry on a timed-out source starts a sync and says when it tries again if it still fails", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const db = newBackend("budget");
  await mockKnowledge(page, db);
  await page.goto("/knowledge/base/?id=kb_dw");
  const handbook = page.getByTestId("source-card").filter({ hasText: "Store handbook" });
  db.settle = {
    src_handbook: {
      status: "ready",
      retrying: { message: "Confluence didn't answer in time; retrying.", fix: "", action: "retry", at: iso(0) },
      stops: 3,
      last_sync_at: iso(0),
      retry_at: iso(-4),
    },
  };
  await handbook.getByTestId("source-retry").click();
  await expect(handbook.getByTestId("source-retry")).toHaveText("Retrying…");
  expect(db.calls).toContain("POST /api/knowledge/kb_dw/sources/src_handbook/sync");
  await expect(handbook.getByTestId("retry-result")).toHaveText(/^Not yet: Confluence didn't answer in time; retrying\. Retrying at /);
});

test("a viewer sees when a stopped source resumes, without Retry", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const db = newBackend("budget", "member");
  await mockKnowledge(page, db);
  await page.goto("/knowledge/base/?id=kb_dw");
  const problem = page.getByTestId("problems").getByTestId("problem").filter({ hasText: "Bookstore catalog" });
  await expect(problem).toContainText("Resumes by itself on April 1");
  await expect(page.getByTestId("source-retry")).toHaveCount(0);
});
