import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { openCourse, type CourseOpts, type Sent } from "./navigator-data";
import { openAccounts, openForYou, type Sent as FySent } from "./foryou-data";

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
const picker = (page: Page) => page.getByRole("combobox", { name: "Sprint or board" });
/** The menu's options, opened; each is a name and what it is. */
async function menu(page: Page) {
  await picker(page).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  return page.getByRole("option");
}
const unlinkedWords = "Say who you are in Jira to see your own tickets here";

test.describe.configure({ mode: "parallel" });

test("switch to another sprint and back: the menu keeps every sprint, the choice is in the address and survives a reload", async ({ page }) => {
  const requests: string[] = [];
  await open(page, { requests });
  await expect(picker(page)).toContainText("Sprint 24");
  await expect(page.getByTestId("navigator-back-to-team")).toHaveCount(0);
  let list = await menu(page);
  const before = await list.allInnerTexts();
  // The team's own sprint is first and says so; the rest of the menu follows.
  expect(before[0]).toContain("Sprint 24");
  expect(before[0]).toContain("Your team\u2019s sprint, 110 tickets");
  expect(before.join("|")).toContain("Platform sprint 9");
  expect(before.join("|")).toContain("Acme Platform flow");

  await list.filter({ hasText: "Mobile sprint 12" }).click();
  await expect(page).toHaveURL(/sprint=s89/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Mobile sprint 12");
  await expect(picker(page)).toContainText("Mobile sprint 12");
  await expect(page.getByTestId("navigator-back-to-team")).toHaveText("Back to Sprint 24");
  expect(requests.some((r) => r.includes("sprint=s89"))).toBe(true);
  // Still every sprint, in the same order.
  list = await menu(page);
  expect(await list.allInnerTexts()).toEqual(before);
  await page.keyboard.press("Escape");

  // A reload keeps the choice.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Mobile sprint 12");
  await expect(picker(page)).toContainText("Mobile sprint 12");

  // The sprint is stored nowhere but the address.
  expect(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))).not.toMatch(/s89|sprint/i);

  // One click back to the team's sprint: the address has no sprint.
  await page.getByTestId("navigator-back-to-team").click();
  await expect(page).not.toHaveURL(/sprint=/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sprint 24");
  await expect(page.getByTestId("navigator-back-to-team")).toHaveCount(0);

  // Browser Back returns to the sprint just left.
  await page.goBack();
  await expect(page).toHaveURL(/sprint=s89/);
});

test("a sprint that can't be read still has a way back", async ({ page }) => {
  await openCourse(page, "error", DESKTOP, [], {}, "/navigator?sprint=s89");
  await expect(page.getByTestId("navigator-error")).toBeVisible();
  await expect(page.getByTestId("navigator-back-to-team")).toHaveText("Back to your team\u2019s sprint");
});

test("the next sprint, not started yet, is in the menu and has a way back", async ({ page }) => {
  await open(page);
  const list = await menu(page);
  await expect(page.getByText("Not started yet")).toBeVisible();
  await list.filter({ hasText: "Sprint 25" }).click();
  await expect(page).toHaveURL(/sprint=s25/);
  await expect(page.getByTestId("navigator-back-to-team")).toBeVisible();
});

for (const [label, viewport] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  test(`the menu shows whole sprint names with their ticket counts at ${label} width`, async ({ page }) => {
    await open(page, { tweak: (d) => { d.sprints = d.sprints?.map((x) => (x.id === "s89" ? { ...x, name: "Mobile sprint 12, with the warehouse scanner pilot" } : x)); } }, "/navigator", viewport);
    const list = await menu(page);
    const long = list.filter({ hasText: "Mobile sprint 12, with the warehouse scanner pilot" });
    await expect(long).toBeVisible();
    await expect(long).toContainText("36 tickets");
    // The name is whole: no ellipsis, nothing clipped.
    const clipped = await list.evaluateAll((els) => els.flatMap((e) => [e, ...e.querySelectorAll("*")]).filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).overflowX !== "visible").length);
    expect(clipped).toBe(0);
    expect((await list.allInnerTexts()).join("|")).not.toMatch(/\.\.\.|\u2026/);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `sprint-switch-${label}`);
  });
}

test("not matched yet: everyone's tickets with the question above them; Yes links the person's own account and shows Mine", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", DESKTOP, sent);
  const who = page.getByTestId("navigator-who");
  await expect(who.getByTestId("jira-link-question")).toHaveText("Are you Dana Ortiz in Jira?");
  await expect(page.getByTestId("navigator-view-everyone")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-headline")).toContainText("of 110 tickets");
  await shot(page, "who-card-desktop");
  await who.getByTestId("jira-link-yes").click();
  await expect(page.getByTestId("navigator-view-mine")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("navigator-headline")).toContainText("of your 7 tickets");
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Jira: Dana Ortiz");
  await expect(page.getByTestId("navigator-linked-as").getByRole("button", { name: "Change" })).toBeVisible();
  const picks = sent.filter((s) => s.path === "/api/foryou/link/jira/pick");
  expect(picks.map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana" }]);
  // Only the person's own link: nothing touches the team's connection.
  expect(sent.some((s) => s.path.includes("/hybrid/") || s.path.includes("integrations"))).toBe(false);
});

test("Mine, picked while not matched, says why it is empty and has a way to everyone's", async ({ page }) => {
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator?view=mine");
  const empty = page.getByTestId("navigator-mine-unlinked");
  await expect(empty).toContainText("CoderHelm doesn\u2019t know which tickets are yours");
  await expect(page.getByTestId("navigator-who").getByTestId("jira-link-yes")).toBeVisible();
  await shot(page, "mine-empty-card-desktop");
  await page.getByTestId("navigator-see-everyone").click();
  await expect(page.getByTestId("navigator-headline")).toContainText("of 110 tickets");
});

test("Not me takes the guess away and leaves the way to say who you are", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", DESKTOP, sent);
  const card = page.getByTestId("navigator-who").getByTestId("jira-link-card");
  await expect(card).toContainText("Are you Dana Ortiz in Jira?");
  await expect(page.getByRole("link", { name: /Link it in For you/ })).toHaveCount(0);
  await card.getByTestId("jira-link-not-me").click();
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira/not-me").map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana" }]);
  await expect(page.getByTestId("jira-link-question")).toHaveCount(0);
  await expect(page.getByTestId("jira-link-lead")).toHaveText(unlinkedWords);
});

test("Someone else, and Link with no suggestion, open the picker right there", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } }, "/navigator", DESKTOP, sent);
  await page.getByTestId("jira-link-pick").click();
  await expect(page).toHaveURL(/\/navigator\/?$/);
  const found = page.getByTestId("jira-link-picker");
  await found.getByTestId("fy-change-search").fill("ortiz");
  await expect(found.getByTestId("fy-change-results")).toContainText("Dana Ortiz-Reyes");
  await shot(page, "picker-desktop");
  await found.getByTestId("fy-change-pick").nth(1).click();
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Jira: Dana Ortiz-Reyes");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira/pick").map((s) => JSON.parse(s.body))).toEqual([{ account_id: "acct-dana2" }]);

  const bare = await page.context().newPage();
  await open(bare, { unlinked: true, suggestion: null });
  await expect(bare.getByTestId("jira-link-lead")).toHaveText(unlinkedWords);
  await bare.getByTestId("jira-link-open").click();
  await bare.getByTestId("fy-change-search").fill("dana");
  await expect(bare.getByTestId("fy-change-results")).toBeVisible();
  // The code from Jira stays as the secondary way, and opens its sheet here.
  await bare.getByTestId("jira-link-code").click();
  await expect(bare.getByTestId("fy-link-code")).toBeVisible();
});

test("phone: the card and the list of people fit the screen", async ({ page }) => {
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
  await expect(card).toBeVisible();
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
  await expect(box.getByTestId("jira-link-code")).toContainText("Use a code from a Jira issue instead");
  await box.getByTestId("jira-link-open").click();
  await box.getByTestId("fy-change-search").fill("dana");
  await expect(box.getByTestId("fy-change-results")).toContainText("Dana Ortiz");
  await shot(page, "foryou-picker-desktop");
  await box.getByTestId("fy-change-pick").first().click();
  await expect(page.getByTestId("fy-sprint")).toBeVisible();
  await expect(page.getByTestId("fy-accounts-line")).toContainText("Jira: Dana Ortiz");
});

test("Navigator and For you use the same card", async ({ page }) => {
  await open(page, { unlinked: true, suggestion: { account_id: "acct-dana", name: "Dana Ortiz" } });
  const nav = await page.getByTestId("jira-link-card").evaluate((e) => [...e.querySelectorAll("button")].map((b) => b.getAttribute("data-testid")));
  // The two pages' stand-ins are two sign-ins, and a browser has one: the first is closed.
  const fy = await page.context().newPage();
  await page.close();
  await openForYou(fy, "partial", DESKTOP);
  const same = await fy.getByTestId("jira-link-card").evaluate((e) => [...e.querySelectorAll("button")].map((b) => b.getAttribute("data-testid")));
  expect(same).toEqual(nav);
});

// ── The system guesses; the person only confirms ────────────────────────────

const GUESS = { account_id: "acct-dana", name: "Dana Ortiz", reason: "Your email dortiz looks like Dana Ortiz" };

test("the card says why it guesses, and Someone else lists the likeliest people before any typing", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, suggestion: GUESS, tweak: (d) => { d.mine_suggested = { ...GUESS }; } }, "/navigator", DESKTOP, sent);
  await expect(page.getByTestId("jira-link-reason")).toHaveText("Your email dortiz looks like Dana Ortiz");
  await page.getByTestId("jira-link-pick").click();
  const rows = page.getByTestId("fy-change-row");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("Dana Ortiz");
  await expect(rows.first().getByTestId("fy-change-reason")).toContainText("Your email dortiz looks like Dana Ortiz");
  // Nothing was typed: the search box only narrows.
  await expect(page.getByTestId("fy-change-search")).toHaveValue("");
  await shot(page, "guess-picker-desktop");
  await page.getByTestId("fy-change-search").fill("zzz");
  await expect(rows).toHaveCount(0);
  await page.getByTestId("fy-change-search").fill("lee");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Lee Park");
});

test("Yes with a kept answer from before the link: Linked as shows at once and Mine fills within one reload", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, keptUntilRefresh: true, suggestion: GUESS }, "/navigator", DESKTOP, sent);
  await expect(page.getByTestId("jira-link-yes")).toBeEnabled();
  await page.getByTestId("jira-link-yes").click();
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Jira: Dana Ortiz");
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  // The card has left and nothing is left greyed.
  await expect(page.getByTestId("jira-link-card")).toHaveCount(0);
  await expect(page.getByTestId("navigator-toolbar").locator("button:disabled")).toHaveCount(0);
});

test("Yes while the fresh read fails: the card says Linked, the page says it could not read, no grey buttons", async ({ page }) => {
  const sent: Sent[] = [];
  await open(page, { unlinked: true, failRefresh: true, suggestion: GUESS }, "/navigator", DESKTOP, sent);
  await page.getByTestId("jira-link-yes").click();
  await expect(page.getByTestId("toast").filter({ hasText: "Couldn't read Jira again" })).toBeVisible();
  await expect(page.getByTestId("navigator-linked-as")).toContainText("Jira: Dana Ortiz");
  await expect(page.getByTestId("navigator-toolbar").locator("button:disabled")).toHaveCount(0);
});

test("For you: the picker lists the likeliest people before typing", async ({ page }) => {
  await openForYou(page, "partial", DESKTOP, [], { mutate: (b) => { b.accounts.jira.suggestion = null; } });
  const box = page.getByTestId("fy-link-jira");
  await box.getByTestId("jira-link-open").click();
  await expect(box.getByTestId("fy-change-row")).toHaveCount(3);
  await expect(box.getByTestId("fy-change-reason").first()).toContainText("Your email dortiz looks like Dana Ortiz");
  await expect(box.getByTestId("fy-change-search")).toHaveValue("");
  await box.getByTestId("fy-change-pick").first().click();
  await expect(page.getByTestId("fy-accounts-line")).toContainText("Jira: Dana Ortiz");
});

for (const [label, viewport] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  test(`For you Connected accounts shows the whole linked name and the buttons under it at ${label} width`, async ({ page }) => {
    await openForYou(page, "partial", viewport, [], {
      mutate: (b) => {
        b.accounts.github = { state: "linked", login: "jdoe-smith-the-long-handle" };
        b.accounts.jira = { state: "linked", name: "Jordan Doe-Smith the Third of Northfield", account_id: "acct-jds", method: "manual", identity: "linked", email_hint: "jdoe-smith@acme.example", suggestion: null };
      },
    });
    await openAccounts(page);
    const jira = page.getByTestId("fy-acct-jira");
    await expect(jira.getByTestId("fy-acct-jira-status")).toHaveText("Linked as Jordan Doe-Smith the Third of Northfield");
    await expect(jira.getByTestId("fy-acct-jira-sub")).toHaveText("jdoe-smith@acme.example");
    await expect(jira.getByTestId("fy-change-jira")).toBeVisible();
    await expect(page.getByTestId("fy-acct-github-status")).toHaveText("Linked as @jdoe-smith-the-long-handle");
    // Nothing is cut: no text is wider than its box, and the buttons sit under the name.
    const cut = await page.getByTestId("fy-accounts").evaluate((el) => [...el.querySelectorAll("[data-testid$='-status'],[data-testid$='-sub']")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(cut).toBe(0);
    const [name, button] = await Promise.all([jira.getByTestId("fy-acct-jira-status").boundingBox(), jira.getByTestId("fy-change-jira").boundingBox()]);
    expect(button!.y).toBeGreaterThan(name!.y + name!.height - 1);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.getByTestId("fy-accounts").screenshot({ path: DIR ? path.join(DIR, `foryou-accounts-${label}.png`) : "/dev/null" }).catch(() => {});
    await shot(page, `foryou-accounts-page-${label}`);
  });
}

test("phone: the guess card and the ranked picker fit the screen", async ({ page }) => {
  await open(page, { unlinked: true, suggestion: GUESS, tweak: (d) => { d.mine_suggested = { ...GUESS }; } }, "/navigator", PHONE);
  await expect(page.getByTestId("jira-link-reason")).toBeVisible();
  await shot(page, "guess-card-phone");
  await page.getByTestId("jira-link-pick").click();
  await expect(page.getByTestId("fy-change-row")).toHaveCount(5);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "guess-picker-phone");
});
