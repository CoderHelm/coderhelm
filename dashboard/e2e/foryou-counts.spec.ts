import { expect, test, type Page } from "@playwright/test";
import { openForYou } from "./foryou-data";
import { fullWeek } from "./foryou-week";

// One set of numbers: the sentence at the top, the groups under it, the rows
// each group shows or offers to show, and the number in the side menu.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

for (const [name, size] of [["wide", DESKTOP], ["phone", PHONE]] as const) {
  test(`every count agrees on a full week (${name})`, async ({ page }) => {
    await openForYou(page, "busy", size, [], { mutate: (b) => fullWeek(b) });
    await expect(page.getByTestId("fy-section-next")).toBeVisible();
    const total = Number((await page.getByTestId("fy-status").innerText()).match(/^(\d+)/)![1]);
    const section = page.getByTestId("fy-section-needs");
    const said = Number((await page.locator("#h-needs").innerText()).match(/(\d+)\s*$/)![1]);
    // Do this next, then Yours now: together they are the number at the top.
    expect(said + 1).toBe(total);
    const more = section.getByTestId("fy-show-more");
    if (await more.count()) await more.click();
    const rows = await section.getByTestId("fy-need").count();
    // A row that stands for copies counts each of them.
    const copies = await section.getByTestId("fy-need").evaluateAll((els) => els.reduce((n, e) => n + Number(e.textContent?.match(/and (\d+) like it/)?.[1] ?? 0), 0));
    expect(rows + copies).toBe(said);
    const groups = await section.getByTestId("fy-need").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-group")))]);
    expect(groups).toEqual(["answer", "fix", "reviews", "security"]);
    if (size === DESKTOP) await expect(page.locator("nav").getByRole("link", { name: /^For you/ }).first()).toContainText(String(total));
  });
}

test("a suggested review is never counted: it is folded apart", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => fullWeek(b) });
  await expect(page.getByTestId("fy-suggested-toggle")).toContainText("Reviews you could pick up");
  await expect(page.getByTestId("fy-section-needs").getByTestId("fy-suggested")).toHaveCount(0);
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
  await expect(page.getByTestId("fy-status")).toContainText("5 things need you");
  await expect(page.getByTestId("fy-section-next")).toContainText("Store stock counts as whole numbers");
  await expect(page.locator('[data-testid="fy-work"][data-run="run_101a"]')).toHaveCount(0);
});

test("a merged pull request never reads as in review", async ({ page }) => {
  await openForYou(page, "quiet", DESKTOP);
  const t = page.locator('[data-ticket="BOOK-101"]');
  await expect(t).toContainText("Merged, Jira still says In review");
  await expect(page.getByTestId("fy-sprint-counts")).toContainText("1 merged");
});
