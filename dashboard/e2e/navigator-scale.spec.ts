import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openCourse, type CourseOpts, type CourseState } from "./navigator-data";

// Navigator on a real-sized sprint (invented: 110 tickets, eight people, long
// titles, empty stages, 24 tickets with no plan): a page load is always Mine,
// Everyone is a toggle for that visit, the tickets with no plan are one line
// with the keys behind Show, a sprint that can't be read is one plain line,
// and the board stays light and inside the screen at desktop and phone width.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(page: Page, state: CourseState = "big", opts: CourseOpts = {}, path = "/navigator", viewport = DESKTOP) {
  await openCourse(page, state, viewport, [], opts, path);
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const mineBtn = (page: Page) => page.getByTestId("navigator-view-mine");
const everyoneBtn = (page: Page) => page.getByTestId("navigator-view-everyone");

test.describe.configure({ mode: "parallel" });

test("a fresh load is Mine and asks the server for mine", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests });
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(mineBtn(page)).toContainText("7");
  await expect(everyoneBtn(page)).toContainText("110");
  expect(requests[0]).toContain("view=mine");
  await expect(page.getByTestId("navigator-card")).toHaveCount(7);
  await expect(page.getByTestId("navigator-likely")).toContainText("of 7");
});

test("Everyone is for this visit only: a new page load is Mine again", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests });
  await everyoneBtn(page).click();
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-likely")).toContainText("of 110");
  expect(requests.some((r) => r.includes("view=everyone"))).toBe(true);
  // Nothing about the choice is written down anywhere.
  expect(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))).not.toMatch(/everyone/i);
  expect((await page.context().cookies()).filter((c) => /view|navigator|everyone/i.test(c.name))).toEqual([]);
  // A new load of the page: Mine.
  requests.length = 0;
  await page.goto("/navigator");
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-likely")).toContainText("of 7");
  expect(requests[0]).toContain("view=mine");
  expect(requests.some((r) => r.includes("everyone"))).toBe(false);
});

test("an address that says view=everyone opens on Everyone", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests }, "/navigator?view=everyone");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  expect(requests[0]).toContain("view=everyone");
  await expect(page.getByTestId("navigator-likely")).toContainText("of 110");
});

test("a switch to Everyone that fails goes back to Mine and keeps the Mine data", async ({ page }) => {
  await open(page, "big", { failView: "everyone" });
  await expect(page.getByTestId("navigator-card")).toHaveCount(7);
  await everyoneBtn(page).click();
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Couldn't switch the view")).toBeVisible();
  await expect(page.getByTestId("navigator-card")).toHaveCount(7);
  await expect(page.getByTestId("navigator-likely")).toContainText("of 7");
});

test("the unplanned line comes from the count when the server's unknowns text differs or is absent", async ({ page }) => {
  await open(page, "big", { tweak: (d) => { d.unknowns = ["Some other words about plans."]; } }, "/navigator?view=everyone");
  const line = page.getByTestId("navigator-unplanned");
  await expect(line).toContainText("24 tickets have no plan yet, so their order is unknown.");
  await line.getByTestId("navigator-unplanned-toggle").click();
  await expect(page.getByTestId("navigator-unplanned-keys").getByRole("link")).toHaveCount(24);
  const none = await page.context().newPage();
  await open(none, "big", { tweak: (d) => { d.unknowns = []; } }, "/navigator?view=everyone");
  await expect(none.getByTestId("navigator-unplanned")).toContainText("24 tickets have no plan yet");
  const bare = await page.context().newPage();
  await open(bare, "big", { tweak: (d) => { d.unknowns = []; delete d.unplanned_count; } }, "/navigator?view=everyone");
  await expect(bare.getByTestId("navigator-unplanned")).toContainText("24 tickets have no plan yet");
});

test("Mine says so when CoderHelm doesn't know the viewer's Jira account, and offers the likely one", async ({ page }) => {
  await open(page, "big", { tweak: (d) => { if (d.view === "mine") { d.mine_basis = "none"; d.mine_suggested = { account_id: "acct-dana", name: "Dana Ortiz" }; } } });
  const line = page.getByTestId("navigator-mine-basis");
  await expect(line).toContainText(/CoderHelm doesn.t know your Jira account, so Mine shows only your pull requests\./);
  await expect(page.getByTestId("navigator-mine-suggested")).toContainText(/Looks like you.re Dana Ortiz in Jira\. Is this you\?/);
  await expect(line.getByRole("link", { name: "Link it in For you" })).toHaveAttribute("href", /^\/foryou\/?$/);
  // Nothing on the Everyone view.
  await everyoneBtn(page).click();
  await expect(page.getByTestId("navigator-likely")).toContainText("of 110");
  await expect(page.getByTestId("navigator-mine-basis")).toHaveCount(0);
});

test("with no account but nothing to suggest the line stands alone; when linked, nothing is added", async ({ page }) => {
  await open(page, "big", { tweak: (d) => { d.mine_basis = "none"; d.mine_suggested = null; } });
  await expect(page.getByTestId("navigator-mine-basis")).toContainText("so Mine shows only your pull requests.");
  await expect(page.getByTestId("navigator-mine-suggested")).toHaveCount(0);
  const linked = await page.context().newPage();
  await open(linked, "big", { tweak: (d) => { d.mine_basis = "linked"; d.mine_suggested = null; } });
  await expect(linked.getByTestId("navigator-card").first()).toBeVisible();
  await expect(linked.getByTestId("navigator-mine-basis")).toHaveCount(0);
  const older = await page.context().newPage();
  await open(older, "big");
  await expect(older.getByTestId("navigator-card").first()).toBeVisible();
  await expect(older.getByTestId("navigator-mine-basis")).toHaveCount(0);
});

test("stuck rows state the fact and the count follows the view", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "Stuck (1)" })).toBeVisible();
  const row = page.getByTestId("navigator-stuck");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("has waited 2 days for a review since it was opened or marked ready");
  await everyoneBtn(page).click();
  await expect(page.getByRole("heading", { name: "Stuck (4)" })).toBeVisible();
  await expect(page.getByTestId("navigator-stuck").nth(2)).toContainText("has waited 1 day for an answer");
});

test("tickets with no plan are one line with the keys behind Show, and a chip on each card", async ({ page }) => {
  await open(page, "big", {}, "/navigator?view=everyone");
  const line = page.getByTestId("navigator-unplanned");
  await expect(line).toContainText("24 tickets have no plan yet, so their order is unknown.");
  await expect(line.getByRole("button", { name: "Plan them" })).toBeVisible();
  // The old wall of keys is gone: no key text in the line until Show.
  await expect(line).not.toContainText("ACME-4");
  await expect(page.getByTestId("navigator-unplanned-keys")).toHaveCount(0);
  await line.getByTestId("navigator-unplanned-toggle").click();
  await expect(page.getByTestId("navigator-unplanned-keys").getByRole("link")).toHaveCount(24);
  await expect(line.getByTestId("navigator-unplanned-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("navigator-card").filter({ hasText: "No plan yet" }).first()).toBeVisible();
  // The old callout title is not used for it.
  await expect(page.getByTestId("navigator-unknowns")).toHaveCount(0);
});

test("in Mine the unplanned line counts only the viewer's tickets", async ({ page }) => {
  await open(page);
  const line = page.getByTestId("navigator-unplanned");
  await expect(line).toContainText("3 tickets have no plan yet");
  await line.getByTestId("navigator-unplanned-toggle").click();
  await expect(page.getByTestId("navigator-unplanned-keys").getByRole("link")).toHaveCount(3);
  await expect(page.getByTestId("navigator-noplan")).toHaveCount(3);
});

test("a sprint Jira could not tell apart is one plain line, never a list of tickets", async ({ page }) => {
  await open(page, "unread");
  const p = page.getByTestId("navigator-unread");
  await expect(p).toContainText("Jira didn't say which sprint each ticket is in");
  await expect(p).toContainText("check that the CoderHelm app can read the Sprint field");
  await expect(page.getByTestId("navigator-card")).toHaveCount(0);
  await expect(page.getByTestId("navigator-unknowns")).toHaveCount(0);
});

test("the sprint switcher is there only when more than one sprint is active", async ({ page }) => {
  await open(page, "big");
  await expect(page.getByRole("combobox", { name: "Active sprint" })).toBeVisible();
  await expect(page.getByTestId("navigator-scope")).toContainText("63 tickets of other or future sprints are left out");
  const solo = await page.context().newPage();
  await open(solo, "scrum");
  await expect(solo.getByRole("combobox", { name: "Active sprint" })).toHaveCount(0);
});

test("an old read says how old it is and Refresh asks Jira again", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests, age: 300 });
  await expect(page.getByTestId("navigator-age")).toContainText("Read 5 minutes ago");
  await page.getByTestId("navigator-refresh").click();
  await expect.poll(() => requests.some((r) => r.includes("refresh=1"))).toBe(true);
});

test("a Refresh that fails says so and keeps the last read", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests, age: 300, failRefresh: true });
  await expect(page.getByTestId("navigator-card")).toHaveCount(7);
  await page.getByTestId("navigator-refresh").click();
  await expect(page.getByText("Couldn't read Jira again. Showing the last read.")).toBeVisible();
  await expect(page.getByTestId("navigator-card")).toHaveCount(7);
});

test("110 tickets stay light: a column shows a first batch and the rest on request", async ({ page }) => {
  await open(page, "big", {}, "/navigator?view=everyone");
  // The board has drawn: its columns and the first cards are there before they are counted.
  await expect(page.getByTestId("navigator-column").first()).toBeVisible();
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await expect.poll(() => page.getByTestId("navigator-column").count()).toBeGreaterThanOrEqual(4);
  const cols = await page.getByTestId("navigator-column").count();
  const cards = await page.getByTestId("navigator-card").count();
  expect(cards).toBeLessThanOrEqual(cols * 12);
  const more = page.getByTestId("navigator-show-more").first();
  await expect(more).toBeVisible();
  const t0 = Date.now();
  await more.click();
  await expect(page.getByTestId("navigator-card")).not.toHaveCount(cards);
  expect(Date.now() - t0).toBeLessThan(2500);
  // Empty stages are said, not left as holes.
  await expect(page.getByTestId("navigator-column").filter({ hasText: "Deployed" }).getByText("Nothing here.")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(1);
});

test("the real-sized page passes axe", async ({ page }) => {
  await open(page, "big", {}, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("Mine and Everyone fit the screen, are easy to tap, and the page does not scroll sideways", async ({ page }) => {
    await open(page, "big", {}, "/navigator", PHONE);
    await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
    for (const b of [mineBtn(page), everyoneBtn(page)]) {
      const box = (await b.boundingBox())!;
      expect(box.height, "tap target height").toBeGreaterThanOrEqual(44);
    }
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await everyoneBtn(page).click();
    await expect(page.getByTestId("navigator-likely")).toContainText("of 110");
    await expect(page.getByTestId("navigator-unplanned")).toContainText("24 tickets have no plan yet");
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    const cards = await page.getByTestId("navigator-card").count();
    expect(cards).toBeLessThan(110);
    const toggle = page.getByTestId("navigator-unplanned-toggle");
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
