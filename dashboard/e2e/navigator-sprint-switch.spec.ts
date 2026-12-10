import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { openCourse, type CourseOpts, type Sent } from "./navigator-data";
import { openForYou, type Sent as FySent } from "./foryou-data";

// Navigator's sprint switcher and its one-click Jira link (invented data).
// The list of active sprints is the same whichever sprint is chosen, the
// team's own is marked, one click goes back to it, the choice lives only in
// the address, and a person links their own Jira account right on the page.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const DIR = process.env.NAV_SHOTS;
const shot = async (page: Page, name: string) => {
  if (DIR) await page.screenshot({ path: path.join(DIR, `${name}.png`) });
};
const open = (page: Page, opts: CourseOpts = {}, p = "/navigator", viewport = DESKTOP, sent: Sent[] = []) => openCourse(page, "big", viewport, sent, opts, p);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const options = (page: Page) => page.getByTestId("navigator-sprint-option");
const names = async (page: Page) => (await options(page).locator("span").evaluateAll((els) => els.map((e) => e.textContent ?? ""))).join("|");

test.describe.configure({ mode: "parallel" });

test("switch to another sprint and back: the list stays, in the address, after a reload", async ({ page }) => {
  const requests: string[] = [];
  await open(page, { requests });
  await expect(options(page)).toHaveCount(3);
  const before = await options(page).evaluateAll((els) => els.map((e) => e.querySelector("span")?.textContent));
  await expect(page.getByTestId("navigator-sprint-team")).toHaveCount(1);
  await expect(options(page).first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-back-to-team")).toHaveCount(0);

  await options(page).filter({ hasText: "CPM Sprint 89 Mobile - Yala" }).click();
  await expect(page).toHaveURL(/sprint=s89/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("CPM Sprint 89 Mobile - Yala");
  // Still every sprint, with the chosen one pressed and the team's one marked.
  await expect(options(page)).toHaveCount(3);
  expect(await options(page).evaluateAll((els) => els.map((e) => e.querySelector("span")?.textContent))).toEqual(before);
  await expect(options(page).nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-sprint-team")).toHaveCount(1);
  await expect(page.getByTestId("navigator-back-to-team")).toBeVisible();
  expect(requests.some((r) => r.includes("sprint=s89"))).toBe(true);

  // A reload keeps the choice and the list.
  await page.reload();
  await expect(options(page)).toHaveCount(3);
  await expect(options(page).nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("CPM Sprint 89 Mobile - Yala");

  // Nothing about the choice is stored anywhere but the address.
  expect(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))).not.toMatch(/s89|sprint/i);

  // One click back to the team's sprint: the address has no sprint.
  await page.getByTestId("navigator-back-to-team").click();
  await expect(page).not.toHaveURL(/sprint=/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sprint 24");
  await expect(options(page)).toHaveCount(3);
  await expect(options(page).first()).toHaveAttribute("aria-pressed", "true");

  // Browser Back returns to the sprint just left.
  await page.goBack();
  await expect(page).toHaveURL(/sprint=s89/);
});

test("the board selector stays while another sprint is chosen", async ({ page }) => {
  await open(page, {}, "/navigator?sprint=s89");
  await expect(page.getByRole("combobox", { name: "Board and sprint" })).toBeVisible();
  await expect(options(page)).toHaveCount(3);
});

for (const [label, viewport] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  test(`full sprint names with a separate count badge at ${label} width`, async ({ page }) => {
    await open(page, {}, "/navigator?sprint=s89", viewport);
    await expect(options(page)).toHaveCount(3);
    const long = options(page).filter({ hasText: "CPM Sprint 89 Mobile - Yala" });
    await expect(long).toBeVisible();
    await expect(long.getByTestId("navigator-sprint-count")).toHaveText("54");
    // The name is whole: no ellipsis, nothing clipped.
    const clipped = await options(page).evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || /\.\.\.|…/.test(e.textContent ?? "")).length);
    expect(clipped).toBe(0);
    expect(await names(page)).not.toMatch(/\.\.\.|…/);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `sprint-switch-${label}`);
  });
}

test("Mine with a suggestion: Yes, that's me links the person's own account and Mine fills", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", DESKTOP, sent);
  const empty = page.getByTestId("navigator-mine-unlinked");
  await expect(empty).toContainText("Mine is empty because CoderHelm doesn’t know your Jira account");
  await expect(empty.getByTestId("jira-link-question")).toHaveText("Are you Dana Ortiz in Jira?");
  await expect(page.getByTestId("navigator-card")).toHaveCount(0);
  await shot(page, "mine-empty-card-desktop");
  await empty.getByTestId("jira-link-yes").click();
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Linked as Dana Ortiz");
  await expect(page.getByTestId("navigator-linked-as").getByRole("button", { name: "Change" })).toBeVisible();
  const picks = sent.filter((s) => s.path === "/api/foryou/link/jira/pick");
  expect(picks.map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana" }]);
  // Only the person's own link: nothing touches the team's connection.
  expect(sent.some((s) => s.path.includes("/hybrid/") || s.path.includes("integrations"))).toBe(false);
});

test("with tickets under Mine still unlinked, the card sits in the toolbar; Not me hides it", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { tweak: (d) => { d.mine_basis = "none"; d.mine_suggested = { account_id: "acct-dana", name: "Dana Ortiz" }; } }, "/navigator", DESKTOP, sent);
  const card = page.getByTestId("navigator-toolbar").getByTestId("jira-link-card");
  await expect(card).toContainText("Are you Dana Ortiz in Jira?");
  await expect(page.getByRole("link", { name: /Link it in For you/ })).toHaveCount(0);
  await card.getByTestId("jira-link-not-me").click();
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira/not-me").map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana" }]);
  await expect(page.getByTestId("jira-link-question")).toHaveCount(0);
  await expect(page.getByTestId("jira-link-lead")).toHaveText("Link your Jira account to see your tickets under Mine");
});

test("Pick someone else, and Link with no suggestion, open the picker right there", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", DESKTOP, sent);
  await page.getByTestId("jira-link-pick").click();
  await expect(page).toHaveURL(/\/navigator\/?$/);
  const picker = page.getByTestId("jira-link-picker");
  await picker.getByTestId("fy-change-search").fill("ortiz");
  await expect(picker.getByTestId("fy-change-results")).toContainText("Dana Ortiz-Reyes");
  await shot(page, "picker-desktop");
  await picker.getByTestId("fy-change-pick").nth(1).click();
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Linked as Dana Ortiz-Reyes");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira/pick").map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana2" }]);

  const bare = await page.context().newPage();
  await open(bare, { unlinked: true, suggestion: null });
  await expect(bare.getByTestId("jira-link-lead")).toHaveText("Link your Jira account to see your tickets under Mine");
  await bare.getByTestId("jira-link-open").click();
  await bare.getByTestId("fy-change-search").fill("dana");
  await expect(bare.getByTestId("fy-change-results")).toBeVisible();
  // The code from Jira stays as the secondary way, and opens its sheet here.
  await bare.getByTestId("jira-link-code").click();
  await expect(bare.getByTestId("fy-link-code")).toBeVisible();
});

test("phone: the card, the picker and the sprint list fit the screen", async ({ page }) => {
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", PHONE);
  await expect(page.getByTestId("jira-link-yes")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "mine-empty-card-phone");
  await page.getByTestId("jira-link-pick").click();
  await page.getByTestId("fy-change-search").fill("ortiz");
  await expect(page.getByTestId("fy-change-results")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "picker-phone");
});

test("For you with a suggestion: Yes links it and the sprint fills", async ({ page }) => {
  const sent: FySent[] = [];
  await openForYou(page, "partial", DESKTOP, sent);
  const card = page.getByTestId("fy-link-jira").getByTestId("jira-link-card");
  await expect(page.getByTestId("fy-sprint-link-above")).toBeVisible();
  await expect(page.getByTestId("fy-sprint-link-above")).toBeVisible();
  await expect(card.getByTestId("jira-link-question")).toHaveText(/Are you Dana Ortiz in Jira\?/);
  await shot(page, "foryou-suggestion-desktop");
  await card.getByTestId("jira-link-yes").click();
  await expect(page.getByTestId("fy-sprint")).toBeVisible();
  await expect(page.getByTestId("toast")).toContainText("Jira linked as Dana Ortiz");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira/pick").map((s) => JSON.parse(s.body))).toEqual([{ account_id: "557058:dana0001" }]);
  // The code method is never the only button, and Connect Jira is not there.
  await expect(page.getByTestId("jira-link-card")).toHaveCount(0);
});

test("For you with no suggestion: search, pick, linked", async ({ page }) => {
  const sent: FySent[] = [];
  await openForYou(page, "partial", DESKTOP, sent, { mutate: (b) => { b.accounts.jira.suggestion = null; } });
  const box = page.getByTestId("fy-link-jira");
  await expect(box.getByTestId("jira-link-lead")).toHaveText("Link your Jira account to see your sprint");
  await expect(box.getByTestId("jira-link-code")).toContainText("Link from Jira instead (strongest proof)");
  await box.getByTestId("jira-link-open").click();
  await box.getByTestId("fy-change-search").fill("dana");
  await expect(box.getByTestId("fy-change-results")).toContainText("Dana Ortiz");
  await shot(page, "foryou-picker-desktop");
  await box.getByTestId("fy-change-pick").click();
  await expect(page.getByTestId("fy-sprint")).toBeVisible();
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Linked as Dana Ortiz");
});

test("Navigator and For you use the same card", async ({ page }) => {
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } });
  const nav = await page.getByTestId("jira-link-card").evaluate((e) => [...e.querySelectorAll("button")].map((b) => b.getAttribute("data-testid")));
  const fy = await page.context().newPage();
  await openForYou(fy, "partial", DESKTOP);
  const same = await fy.getByTestId("jira-link-card").evaluate((e) => [...e.querySelectorAll("button")].map((b) => b.getAttribute("data-testid")));
  expect(same).toEqual(nav);
});
