import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openForYou, SIGNALS as S, ON_IT, withSignals } from "./foryou-data";

// Screenshots of the For you signals with the invented bookstore team:
// sparse (one red main), busy (every signal) and phone. Written only when
// E2E_SHOTS_DIR is set; the checks are in foryou-signals.spec.ts.

const DIR = process.env.E2E_SHOTS_DIR;

async function shot(page: Page, name: string) {
  fs.mkdirSync(DIR!, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(DIR!, `foryou-signals-${name}.png`), fullPage: true });
}

test("signal screenshots: sparse, busy and phone", async ({ page }) => {
  test.skip(!DIR, "E2E_SHOTS_DIR is not set");
  test.setTimeout(120_000);
  const summary = [{ key: "red:acme/web", text: "3 of your PRs wait on red main in acme/web", repo: "acme/web", count: 3, href: "/prs?repo=acme/web" }];
  await openForYou(page, "sparse", { width: 1440, height: 900 }, [], { mutate: (b) => withSignals(b, [S.mainRed]) });
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await shot(page, "sparse");

  const every = [{ ...S.mainRed, on_it: ON_IT }, S.deployFailed, S.securitySla, S.sprintRisk, S.reReview, S.checksFailing, S.needsMergeMain, S.readyToMerge, S.approvalDismissed, S.updateHeld, S.mergeBlocked];
  const mutate = (b: Parameters<typeof withSignals>[0]) => withSignals(b, every as never, { waiting_summary: summary, waiting: b.waiting.slice(0, 1).map((w) => ({ ...w, notes: [{ text: "e2e/cart.spec failed then passed on retry; known flaky" }] })) });
  await openForYou(page, "busy", { width: 1440, height: 900 }, [], { mutate });
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await shot(page, "busy");

  await openForYou(page, "busy", { width: 375, height: 812 }, [], { mutate });
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await shot(page, "phone");
});
