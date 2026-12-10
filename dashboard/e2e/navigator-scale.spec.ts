import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openCourse, type CourseOpts, type CourseState } from "./navigator-data";

// Navigator on a real-sized sprint (invented: 110 tickets, eight people, long
// titles, empty stages, 24 tickets with no plan): the first load is Mine, the
// view a person picks is remembered, the tickets with no plan are one row with
// the tickets a click away, a sprint that can't be read is one plain line, and
// the page stays light and inside the screen at desktop and phone width.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(page: Page, state: CourseState = "big", opts: CourseOpts = {}, path = "/navigator", viewport = DESKTOP) {
  await openCourse(page, state, viewport, [], opts, path);
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const mineBtn = (page: Page) => page.getByTestId("navigator-view-mine");
const everyoneBtn = (page: Page) => page.getByTestId("navigator-view-everyone");

const headline = (page: Page) => page.getByTestId("navigator-headline");
/** The tickets by stage; the rows above name tickets too. */
const tickets = (page: Page) => page.getByTestId("navigator-main").getByTestId("navigator-card");

test.describe.configure({ mode: "parallel" });

test("a fresh load is Mine and asks the server for mine", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests });
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(mineBtn(page)).toContainText("7");
  await expect(everyoneBtn(page)).toContainText("110");
  expect(requests[0]).toContain("view=mine");
  await expect(tickets(page)).toHaveCount(7);
  await expect(headline(page)).toContainText("of your 7 tickets");
});

test("the view a person picks is remembered, and one click goes back", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests });
  await expect(headline(page)).toContainText("of your 7 tickets");
  await everyoneBtn(page).click();
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(headline(page)).toContainText("of 110 tickets");
  // A new load of the page asks for Everyone at once: no flash of Mine.
  requests.length = 0;
  await page.goto("/navigator");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(headline(page)).toContainText("of 110 tickets");
  expect(requests.every((r) => r.includes("view=everyone"))).toBe(true);
  // Back to Mine, and that is remembered too.
  await mineBtn(page).click();
  await expect(headline(page)).toContainText("of your 7 tickets");
  requests.length = 0;
  await page.goto("/navigator");
  await expect(headline(page)).toContainText("of your 7 tickets");
  expect(requests[0]).toContain("view=mine");
});

test("an address that names a view opens on it, whatever was picked before, and changes nothing that is remembered", async ({ page }) => {
  await open(page, "big", {}, "/navigator?view=everyone");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.goto("/navigator");
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
});

test("an address that says view=everyone opens on Everyone", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests }, "/navigator?view=everyone");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  expect(requests[0]).toContain("view=everyone");
  await expect(headline(page)).toContainText("of 110 tickets");
});

test("a switch to Everyone that fails goes back to Mine and keeps the Mine data", async ({ page }) => {
  await open(page, "big", { failView: "everyone" });
  await expect(tickets(page)).toHaveCount(7);
  await everyoneBtn(page).click();
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Couldn't switch the view")).toBeVisible();
  await expect(tickets(page)).toHaveCount(7);
  await expect(headline(page)).toContainText("of your 7 tickets");
});

test("the no-plan row comes from the count when the server's unknowns text differs or is absent", async ({ page }) => {
  await open(page, "big", { tweak: (d) => { d.unknowns = ["Some other words about plans."]; } }, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-unplanned")).toContainText("24 of 110 tickets have no plan yet");
  const none = await page.context().newPage();
  await open(none, "big", { tweak: (d) => { d.unknowns = []; } }, "/navigator?view=everyone");
  await expect(none.getByTestId("navigator-unplanned")).toContainText("24 of 110 tickets have no plan yet");
  const bare = await page.context().newPage();
  await open(bare, "big", { tweak: (d) => { d.unknowns = []; delete d.unplanned_count; } }, "/navigator?view=everyone");
  await expect(bare.getByTestId("navigator-unplanned")).toContainText("24 of 110 tickets have no plan yet");
});

test("someone CoderHelm can't match sees everyone's tickets, with a one-click card that asks who they are", async ({ page }) => {
  await open(page, "big", { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } });
  const card = page.getByTestId("navigator-who").getByTestId("jira-link-card");
  await expect(card.getByTestId("jira-link-question")).toHaveText("Are you Dana Ortiz in Jira?");
  await expect(everyoneBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(headline(page)).toContainText("of 110 tickets");
  // Mine has no number: 0 would not be true.
  await expect(mineBtn(page)).toHaveText("Mine");
  await expect(page.getByRole("link", { name: "Link it in For you" })).toHaveCount(0);
});

test("with no account but nothing to suggest the line stands alone; when linked, nothing is added", async ({ page }) => {
  await open(page, "big", { tweak: (d) => { d.mine_basis = "none"; d.mine_suggested = null; } });
  await expect(page.getByTestId("jira-link-lead")).toHaveText("Say who you are in Jira to see your own tickets here");
  await expect(page.getByTestId("jira-link-question")).toHaveCount(0);
  const linked = await page.context().newPage();
  await open(linked, "big", { tweak: (d) => { d.mine_basis = "linked"; d.mine_suggested = null; } });
  await expect(linked.getByTestId("navigator-card").first()).toBeVisible();
  await expect(linked.getByTestId("jira-link-card")).toHaveCount(0);
  const older = await page.context().newPage();
  await open(older, "big");
  await expect(older.getByTestId("navigator-card").first()).toBeVisible();
  await expect(older.getByTestId("jira-link-card")).toHaveCount(0);
});

test("stuck rows state the fact, and the count and its list follow the view", async ({ page }) => {
  await open(page);
  const stuck = page.locator('[data-testid=navigator-fact][data-fact="stuck"]');
  const row = page.getByTestId("navigator-stuck");
  await expect(row).toHaveCount(1);
  await expect(stuck).toContainText("1");
  await expect(row).toContainText("has waited 2 days for a review since it was opened or marked ready");
  await everyoneBtn(page).click();
  await expect(row).toHaveCount(4);
  await expect(stuck).toContainText("4");
  // What a person holds up comes first.
  await expect(row.first()).toContainText("has waited 1 day for an answer");
  await stuck.click();
  await expect(tickets(page)).toHaveCount(4);
  await expect(page.locator('[data-testid=navigator-filter][data-filter="stuck"]')).toHaveAttribute("aria-pressed", "true");
  // The same number again takes the filter away.
  await stuck.click();
  await expect(page).not.toHaveURL(/show=/);
});

test("tickets with no plan are one row, their list a click away, with a tag on each card", async ({ page }) => {
  await open(page, "big", {}, "/navigator?view=everyone");
  const row = page.getByTestId("navigator-unplanned");
  await expect(row).toContainText("24 of 110 tickets have no plan yet");
  await expect(row.getByRole("button", { name: "Plan them" })).toBeVisible();
  // No wall of keys.
  await expect(row).not.toContainText("ACME-4");
  await row.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Show the 24 tickets" }).click();
  await expect(page).toHaveURL(/show=noplan/);
  await expect(page.locator('[data-testid=navigator-filter][data-filter="noplan"]')).toContainText("24");
  const shown = await page.getByTestId("navigator-column").locator("h3 span:last-child").allInnerTexts();
  expect(shown.reduce((n, x) => n + Number(x), 0)).toBe(24);
  await expect(page.getByTestId("navigator-noplan").first()).toBeVisible();
  // The plan suggestion says the same thing, so it is not a second row.
  await expect(page.locator('[data-testid=navigator-suggestion][data-kind="plan_more"]')).toHaveCount(0);
  await expect(page.getByTestId("navigator-unknowns")).toHaveCount(0);
});

test("in Mine the no-plan row counts only the viewer's tickets", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("navigator-unplanned")).toContainText("3 of 7 tickets have no plan yet");
  await page.locator('[data-testid=navigator-fact][data-fact="noplan"]').click();
  await expect(tickets(page)).toHaveCount(3);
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

test("the sprint menu is there whenever there is something to switch to", async ({ page }) => {
  await open(page, "big");
  await expect(page.getByRole("combobox", { name: "Sprint or board" })).toBeVisible();
  // The menu already lists the other sprints: no line says how many tickets are left out.
  await expect(page.getByText(/of other or future sprints/)).toHaveCount(0);
  const solo = await page.context().newPage();
  await open(solo, "scrum", { noBoards: true });
  await expect(solo.getByTestId("navigator-forecast")).toBeVisible();
  await expect(solo.getByRole("combobox", { name: "Sprint or board" })).toHaveCount(0);
});

test("an old read says how old it is and Refresh asks Jira again", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests, age: 300 });
  await expect(page.getByTestId("navigator-synced")).toHaveText("Jira read 5 minutes ago");
  await page.getByTestId("navigator-refresh").click();
  await expect.poll(() => requests.some((r) => r.includes("refresh=1"))).toBe(true);
});

test("a Refresh that fails says so and keeps the last read", async ({ page }) => {
  const requests: string[] = [];
  await open(page, "big", { requests, age: 300, failRefresh: true });
  await expect(tickets(page)).toHaveCount(7);
  await page.getByTestId("navigator-refresh").click();
  await expect(page.getByText("Couldn't read Jira again. Showing the last read.")).toBeVisible();
  await expect(tickets(page)).toHaveCount(7);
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
  await expect(page.getByTestId("navigator-column").first().getByRole("heading")).toBeVisible();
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
    await expect(headline(page)).toContainText("of 110 tickets");
    await expect(page.getByTestId("navigator-unplanned")).toContainText("24 of 110 tickets have no plan yet");
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    const cards = await page.getByTestId("navigator-card").count();
    expect(cards).toBeLessThan(110);
    for (const b of await page.getByTestId("navigator-unplanned").getByRole("button").all()) {
      expect((await b.boundingBox())!.height, "tap target height").toBeGreaterThanOrEqual(43.5);
    }
  });
});
