import { expect, test, type Page } from "@playwright/test";
import type { UsageSpend } from "../src/lib/api";
import { LONG, MANY, NORMAL, OLD, ONE, SPARSE, ZERO } from "./spend-data";
import { mockSpendApi } from "./spend-mock";

// The token limit page's "Where tokens went": one period (today, 7 days, a
// month) in dollars, what they are worked out from, features largest first,
// daily limits and who spent. Every API call is answered here.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const money = (s: string) => Number(s.replace(/[^0-9.]/g, ""));

async function open(page: Page) {
  await page.goto("/settings/budget/");
  const where = page.getByTestId("where-tokens-went");
  await expect(where.getByRole("heading", { name: "Where tokens went" })).toBeVisible();
  return where;
}

test("this month: the total, what it is worked out from, and the month before", async ({ page }) => {
  const calls = await mockSpendApi(page, NORMAL);
  const where = await open(page);
  await expect(where.getByTestId("where-period")).toHaveText("December 2026: day 1 to 10 of 31 so far");
  await expect(where.getByTestId("where-compare")).toContainText("than November 1 to 10 ($150.25)");
  await expect(where.getByTestId("where-basis")).toContainText("An estimate from Anthropic's list prices, last checked Nov 30, 2026. It isn't your bill. Months start and end at midnight UTC");
  expect(calls.find((c) => c.path === "/api/usage/spend")?.query.get("period")).toBe("2026-12");

  // The parts of each model, the models, and the features all reach the total.
  await where.getByText("How this is worked out").click();
  const total = money(await where.getByTestId("where-total").innerText());
  const how = where.getByTestId("where-how");
  const models = (await how.getByTestId("model-cost").allInnerTexts()).map(money);
  expect(Math.abs(models.reduce((a, b) => a + b, 0) - total)).toBeLessThan(0.02);
  await expect(how.getByTestId("model-total")).toContainText(total.toFixed(2));
  const opus = how.getByTestId("model-claude-opus-5-5");
  await expect(opus).toContainText("Claude Opus 5.5 · 2,310 calls");
  for (const part of ["New input", "Output", "Cache read", "Cache write (5 min)", "Cache write (1 hour)"]) await expect(opus).toContainText(part);
  const parts = (await opus.locator("tr").filter({ has: page.locator("td:nth-child(4)") }).locator("td:nth-child(4)").allInnerTexts()).map(money);
  expect(Math.abs(parts.reduce((a, b) => a + b, 0) - models[0])).toBeLessThan(0.03);
  await expect(how).toContainText("The bill from your model provider can differ");
  await expect(how.getByRole("link", { name: "published list" })).toHaveAttribute("href", /^https:\/\/platform\.claude\.com/);
});

test("features are largest first with names people know, and unnamed calls are an ordinary last row", async ({ page }) => {
  await mockSpendApi(page, NORMAL);
  const where = await open(page);
  const rows = where.getByRole("list", { name: "Spend by feature" }).getByRole("listitem");
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(0)).toContainText("Ticket runs");
  await expect(rows.nth(4)).toContainText("Reward judge");
  await expect(rows.nth(6)).toContainText("Other");
  await expect(rows.nth(6)).toContainText("under 1%");
  // Nothing asks a person to look at it.
  await expect(where).not.toContainText(/no feature|needs a look|unattributed|ceiling/i);
  await expect(rows.nth(6).getByRole("button")).toHaveCount(0);
  // The page's other list of features uses the same names.
  await page.getByText("Details", { exact: true }).click();
  await expect(page.getByRole("list", { name: "Tokens by feature" })).toContainText("Reward judge");
  await expect(page.getByRole("list", { name: "Tokens by feature" })).toContainText("New thing");
});

test("limits are on Today: a small feature that is paused is never folded away", async ({ page }) => {
  const calls = await mockSpendApi(page, (p) => (p === "today" ? MANY : NORMAL));
  const where = await open(page);
  // A month says nothing about today's limits, except what is paused right now.
  await expect(where.getByTestId("where-app_map")).toContainText("Paused at $25");
  await expect(where.getByTestId("where-app_map").getByRole("button", { name: "Resume today" })).toBeVisible();
  await expect(where.getByTestId("where-review")).not.toContainText("limit");
  await expect(where.getByTestId("where-review").getByRole("button")).toHaveCount(0);

  await where.getByRole("button", { name: "Today", exact: true }).click();
  const rows = where.getByRole("list", { name: "Spend by feature" }).getByRole("listitem");
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(0)).toContainText(/\$2\d\.\d\d of its \$25 daily limit used/);
  await expect(rows.nth(6)).toContainText("Log analysis");
  await expect(rows.nth(6)).toContainText("Paused at $1");
  // Nothing on any row is cut off, at either width.
  const cut = () => where.evaluate((el) => [...el.querySelectorAll("li *")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== "visible").map((n) => n.textContent));
  expect(await cut()).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await cut()).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });
  const fold = where.getByRole("button", { name: /^10 more, \$\d\.\d\d together$/ });
  await fold.click();
  await expect(rows).toHaveCount(17);
  await expect(rows.nth(16)).toContainText("Other");
  await where.getByRole("button", { name: "Show fewer" }).click();
  await expect(rows).toHaveCount(7);

  const review = where.getByTestId("where-review");
  await review.getByRole("button", { name: "Daily limit $25 for PR reviews" }).click();
  const dialog = page.getByRole("dialog", { name: "Daily limit for PR reviews" });
  await expect(dialog).toContainText("its automatic work pauses until 7:00 PM EST");
  await expect(dialog).toContainText("Now the default, $25.00");
  await dialog.getByRole("button", { name: "Save limit" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter a number above 0.");
  await dialog.getByLabel("Dollars a day").fill("12.5");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  const put = () => calls.filter((c) => c.method === "PUT" && c.path === "/api/usage/watch").map((c) => c.body);
  await expect.poll(put).toEqual([{ feature: "review", ceiling_usd: 12.5 }]);

  // A team's own limit can go back to the default; a paused feature resumes.
  await where.getByRole("button", { name: "Daily limit $40 for Ticket runs" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Use the default" }).click();
  await expect.poll(put).toContainEqual({ feature: "run", ceiling_usd: null });
  await where.getByTestId("where-log_analysis").getByRole("button", { name: "Resume today" }).click();
  await expect.poll(put).toContainEqual({ feature: "log_analysis", resume: true });
});

test("who spent is named and opens its review or its run", async ({ page }) => {
  await mockSpendApi(page, NORMAL);
  const where = await open(page);
  const top = where.getByRole("list", { name: "Top spenders" });
  await expect(top.getByRole("link", { name: "SHOP-118" })).toHaveAttribute("href", /^\/runs\/detail\/?\?id=01JEXAMPLERUN/);
  await expect(top).toContainText("Let shoppers save a delivery note");
  await expect(top.getByRole("link", { name: "acme/storefront #412" })).toHaveAttribute("href", /^\/reviewer\/session\/?\?id=rs_cart/);
  await expect(top.getByRole("link", { name: "acme/warehouse-sync #88" })).toHaveAttribute("href", /^\/prs\/?\?pr=/);
  await expect(top).toContainText("A run that is no longer kept");
  await expect(where.getByTestId("where-top-since")).toContainText("From Dec 4, 2026");
});

test("periods: only months with data, the viewer's own days, and the last pick wins", async ({ page }) => {
  const calls = await mockSpendApi(page, (p) => (p === "today" ? SPARSE : p === "2026-11" ? LONG : p === "2026-09" ? OLD : p === "2026-10" ? { ...ONE, period: "2026-10", months: NORMAL.months, month: { days_so_far: 31, days: 31, over: true } } : NORMAL));
  const where = await open(page);
  const picker = where.getByRole("group", { name: "Period" });
  await expect(picker.getByRole("button")).toHaveText(["Today", "7 days", "This month", "Last month"]);
  await picker.getByRole("button", { name: "Today" }).click();
  await expect(where.getByTestId("where-period")).toHaveText("Thu, Dec 10 so far");
  await expect(where.getByTestId("where-basis")).not.toContainText("UTC");
  // New York's midnight.
  expect(calls.filter((c) => c.path === "/api/usage/spend").at(-1)?.query.get("since")).toBe("2026-12-10T05:00:00.000Z");
  await expect(where.getByTestId("where-memory")).toContainText("1 call");
  await expect(where.getByTestId("where-memory")).not.toContainText("1 calls");

  await picker.getByRole("button", { name: "Last month" }).click();
  await expect(where.getByTestId("where-period")).toHaveText("November 2026");
  await expect(where.getByTestId("where-compare")).toContainText("No comparison with October");
  await expect(where.getByRole("button", { name: /daily limit/i })).toHaveCount(0);
  const list = where.getByRole("list", { name: "Spend by feature" });
  await expect(list.getByRole("listitem")).toHaveCount(7);
  await where.getByRole("button", { name: /^14 more/ }).click();
  await expect(list.getByRole("listitem")).toHaveCount(21);
  await expect(where.getByTestId("where-not-split")).toContainText("$14.35");

  await where.getByRole("combobox", { name: "Earlier months" }).click();
  await page.getByRole("option", { name: "October 2026" }).click();
  await expect(where.getByTestId("where-period")).toHaveText("October 2026");
  // One from before calls were counted one by one: its tokens, and no dollars.
  await where.getByRole("combobox", { name: "Earlier months" }).click();
  await page.getByRole("option", { name: "September 2026" }).click();
  await expect(where.getByRole("combobox", { name: "Earlier months" })).toContainText("September 2026");
  await expect(picker.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(where.getByTestId("where-total")).toHaveText("52.4M");
  await expect(where.getByTestId("where-tokens-only")).toContainText("This month has only its token total. Spend wasn't recorded reliably then");
  await expect(where).not.toContainText("$");
});

test("days that have to be UTC days say so", async ({ page }) => {
  await mockSpendApi(page, (p) => (p === "week" ? { ...SPARSE, period: "week", from: "2026-12-04T00:00:00+00:00", utc_days: "hours_not_kept" } : NORMAL));
  const where = await open(page);
  await where.getByRole("button", { name: "7 days" }).click();
  await expect(where.getByTestId("where-period")).toHaveText("Fri, Dec 4 to Thu, Dec 10 so far");
  await expect(where.getByTestId("where-basis")).toContainText("Days here are UTC days, which start at 7:00 PM your time.");
});

test("nothing spent, a failed read, and an older gateway", async ({ page }) => {
  let answer: UsageSpend | number = ZERO;
  await mockSpendApi(page, () => answer);
  const where = await open(page);
  await expect(where.getByTestId("where-total")).toHaveText("$0.00");
  await expect(where.getByTestId("where-empty")).toHaveText("Nothing was spent in this period.");
  answer = 500;
  await where.getByRole("button", { name: "Today" }).click();
  await expect(where).toContainText("Couldn't load this period");
  answer = SPARSE;
  await where.getByRole("button", { name: "Try again" }).click();
  await expect(where.getByTestId("where-total")).toHaveText("$0.32");
  answer = 404;
  await where.getByRole("button", { name: "7 days" }).click();
  await expect(where).toHaveCount(0);
});

test("a member sees no dollars and no controls", async ({ page }) => {
  const calls = await mockSpendApi(page, NORMAL, "member");
  await page.goto("/settings/budget/");
  await expect(page.getByRole("heading", { name: "Token limit" })).toBeVisible();
  await expect(page.getByTestId("where-tokens-went")).toHaveCount(0);
  expect(calls.some((c) => c.path === "/api/usage/spend")).toBe(false);
});
