import { expect, test, type Page } from "@playwright/test";
import { openForYou } from "./foryou-data";
import { fullWeek } from "./foryou-week";

// One set of numbers: the sentence at the top, the groups under it, the rows
// each group shows or offers to show, and the number in the side menu.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const headCount = async (page: Page, id: string) => Number((await page.locator(`[data-testid="fy-group"][data-group="${id}"]`).getByRole("heading").first().innerText()).match(/(\d+)\s*$/)?.[1]);

for (const [name, size] of [["wide", DESKTOP], ["phone", PHONE]] as const) {
  test(`every count agrees on a full week (${name})`, async ({ page }) => {
    await openForYou(page, "busy", size, [], { mutate: (b) => fullWeek(b) });
    await expect(page.getByTestId("fy-section-next")).toBeVisible();
    const total = Number((await page.getByTestId("fy-status").innerText()).match(/^(\d+)/)![1]);
    const groups = await page.getByTestId("fy-group").evaluateAll((els) => els.map((e) => e.getAttribute("data-group")!));
    expect(groups).toEqual(["answer", "fix", "reviews", "security"]);

    let sum = 1; // Up next
    for (const id of groups) {
      const g = page.locator(`[data-testid="fy-group"][data-group="${id}"]`);
      const said = await headCount(page, id);
      const rows = await g.getByTestId("fy-need").count();
      const folded = await g.getByTestId("fy-alike").evaluateAll((els) => els.reduce((n, e) => n + e.querySelectorAll("li").length, 0));
      const more = g.getByTestId("fy-show-more");
      const rest = (await more.count()) ? Number((await more.innerText()).match(/Show (\d+) more/)![1]) : 0;
      // A row that stands for copies counts each of them.
      expect(rows + folded + rest, `${id}: shown + more = its count`).toBe(said);
      if (rest) {
        await more.click();
        await expect(g.getByTestId("fy-need")).toHaveCount(rows + rest);
      }
      sum += said;
    }
    expect(sum).toBe(total);
    await expect(page.locator("#h-also")).toContainText(String(total - 1));
    if (size === DESKTOP) await expect(page.locator("nav").getByRole("link", { name: /^For you/ }).first()).toContainText(String(total));
  });
}

test("a suggested review is never counted: it has its own heading", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => fullWeek(b) });
  await expect(page.getByTestId("fy-section-suggested")).toContainText("You could also review");
  await expect(page.locator('[data-group="reviews"]').getByTestId("fy-suggested")).toHaveCount(0);
});

test("a run paused on you is always in the list, even when the server sent no question for it", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.needs.asks = [];
      b.header.needs = 4;
    },
  });
  const row = page.getByTestId("fy-need").filter({ hasText: "Store stock counts as whole numbers" });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("fy-need-action")).toHaveAttribute("href", /\/foryou\/answer\/?\?run=run_101a$/);
  await expect(page.getByTestId("fy-status")).toContainText("5 things are your move");
  await expect(page.getByTestId("fy-section-next")).toContainText("Store stock counts as whole numbers");
  await expect(page.locator('[data-testid="fy-work"][data-run="run_101a"]')).toHaveCount(0);
});

test("a merged pull request never reads as in review", async ({ page }) => {
  await openForYou(page, "quiet", DESKTOP);
  const t = page.locator('[data-ticket="BOOK-101"]');
  await expect(t).toContainText("Merged, Jira still says In review");
  await expect(page.getByTestId("fy-sprint-counts")).toContainText("1 merged");
});
