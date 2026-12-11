import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockForYou, openForYou, type Sent } from "./foryou-data";
import { hideDevOverlay } from "./needs-data";

// For you's real plan, step checklist, nudge and desktop count, with the
// same invented team (acme/*, Dana Ortiz, @mara, @theo, @jun, BOOK tickets).

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 760 };

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe.configure({ mode: "parallel" });

test("a plan waiting for your OK opens as written: steps, repositories, files and tests; Approve answers the run", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { planAsk: true });
  const row = page.getByTestId("fy-need").filter({ hasText: "Add an empty state to the saved carts list" });
  await expect(row).toContainText("CoderHelm wrote the plan and waits for your OK before coding.");
  await row.getByTestId("fy-need-action").click();
  const sheet = page.getByTestId("fy-plan-sheet");
  await expect(sheet).toContainText("The plan, for your OK");
  await expect(sheet.getByTestId("fy-plan-step")).toHaveCount(3);
  await expect(sheet.getByTestId("fy-plan-repos")).toHaveText("acme/web");
  await expect(sheet.getByTestId("fy-plan-files")).toContainText("web/src/carts/__tests__/SavedCartsList.test.tsx");
  await expect(sheet.getByTestId("fy-plan-tests")).toContainText("Add tests for zero carts and one cart");
  await axe(page, "plan sheet");
  await sheet.getByTestId("fy-plan-approve").click();
  await expect(page.getByText("Approved. CoderHelm codes from this plan now.")).toBeVisible();
  const answer = sent.find((s) => s.path === "/api/runs/run_112p/answer");
  expect(JSON.parse(answer?.body ?? "{}")).toEqual({ answers: [{ question_id: "q1", answer: "Approve the plan and start coding" }] });
});

test("changing the plan sends the words and asks for another OK", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { planAsk: true });
  await page.getByTestId("fy-need").filter({ hasText: "Add an empty state" }).getByTestId("fy-need-action").click();
  const sheet = page.getByTestId("fy-plan-sheet");
  await sheet.getByTestId("fy-plan-change").click();
  await expect(sheet.getByTestId("fy-plan-send-change")).toBeDisabled();
  await sheet.getByTestId("fy-plan-change-words").fill("Keep the old empty text for the mobile app");
  await sheet.getByTestId("fy-plan-send-change").click();
  await expect(page.getByText("Sent. CoderHelm plans again and asks for your OK again.")).toBeVisible();
  const answer = sent.find((s) => s.path === "/api/runs/run_112p/answer");
  expect(JSON.parse(answer?.body ?? "{}").answers[0].answer).toBe("Change the plan first (say how): Keep the old empty text for the mobile app");
});

test("a run at work shows its plan's real steps, ticked as it goes", async ({ page }) => {
  await openForYou(page);
  const work = page.getByTestId("fy-work").filter({ hasText: "Add a gift-wrap note" });
  await work.getByTestId("fy-steps-toggle").click();
  await expect(work.getByTestId("fy-steps-count")).toHaveText("2 of 4 steps done");
  await expect(work.getByTestId("fy-plan-step")).toHaveCount(4);
  await expect(work.locator("[data-testid=fy-plan-step][data-done]")).toHaveCount(2);
  await axe(page, "steps open");
});

test("Give shows the plan the ticket's run already wrote", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { planWritten: true });
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByTestId("fy-give-plan").getByTestId("fy-plan-step")).toHaveCount(3);
  await expect(sheet.getByTestId("fy-give-plan")).toContainText("Tests: Add tests for zero carts");
});

test("Nudge reminds the one person on GitHub, says it was sent, and can be undone", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-waiting-toggle").click();
  const row = page.getByTestId("fy-waiting").filter({ hasText: "Paginate the orders export" });
  await row.getByTestId("fy-nudge").click();
  await expect(page.getByText("Reminded @mara on GitHub. Undo takes the comment back.")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/nudge" && s.method === "POST").map((s) => JSON.parse(s.body))).toEqual([{ repo: "acme/api", number: 477 }]);
  await expect(row.getByTestId("fy-nudged")).toContainText("You nudged @mara just now");
  await row.getByTestId("fy-unnudge").click();
  await expect(page.getByText("The reminder is taken back.")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/nudge" && s.method === "DELETE").map((s) => JSON.parse(s.body))).toEqual([{ repo: "acme/api", number: 477 }]);
  await expect(row.getByTestId("fy-nudge")).toBeVisible();
});

test("a nudge sent today shows instead of the button, at most one a day", async ({ page }) => {
  await openForYou(page);
  await page.getByTestId("fy-waiting-toggle").click();
  const row = page.getByTestId("fy-waiting").filter({ hasText: "Show proration when a plan changes" });
  await expect(row.getByTestId("fy-nudged")).toContainText(/You nudged @theo \d+ min ago\. One a day\./);
  await expect(row.getByTestId("fy-nudge")).toHaveCount(0);
  await axe(page, "nudged row");
});

test("on a phone the plan sheet and nudges fit without sideways scroll", async ({ page }) => {
  await openForYou(page, "busy", PHONE, [], { planAsk: true });
  await page.getByTestId("fy-waiting-toggle").click();
  await expect(page.getByTestId("fy-waiting").first()).toBeVisible();
  expect(await sideways(page)).toBe(0);
  await page.getByTestId("fy-need").filter({ hasText: "Add an empty state" }).getByTestId("fy-need-action").click();
  await expect(page.getByTestId("fy-plan-sheet").getByTestId("fy-plan-step")).toHaveCount(3);
  expect(await sideways(page)).toBe(0);
});

test("a wide screen shows the For you count with the menu, before For you is opened", async ({ page }) => {
  await mockForYou(page);
  await hideDevOverlay(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/plans/");
  const link = page.getByTestId("main-nav").first().getByRole("link").first();
  await expect(link).toHaveText(/^For you/);
  await expect(link.getByTestId("count-badge")).toContainText("6");
});
