import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { learningFixture, learningHealthFixture, outcomeLessonsFixture, reviewerAsksFixture, scorecardFixture, strategyBoardFixture } from "./wide-data/learning";
import { modelUseShots } from "./model-use-shots";

// The Learning overview: in plain words, whether CoderHelm is getting better
// at the team's work, per agent and per week; what it learned from the team
// with the pull requests that taught it; what it is trying and whether that
// worked; and what it costs. Every API call is answered here with invented
// data. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const REPO = "acme/web";
const REPO_2 = "acme/api";

interface Opts {
  empty?: boolean;
  legacy?: boolean;
  quiet?: string[];
  noBoard?: boolean;
  /** Repository names for every fixture (default acme/web and acme/api). */
  repos?: [string, string];
}

async function mockApi(page: Page, o: Opts = {}) {
  const calls: string[] = [];
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-person", email: "person@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    const [r1, r2] = o.repos ?? [REPO, REPO_2];
    if (p === "/api/learning") {
      calls.push(`${p}${url.search}`);
      const data = learningFixture({ repo: r1, repo2: r2, text: "", file: "src/payments/client.ts", canManage: true, empty: o.empty, legacy: o.legacy });
      return json(route, { ...data, days: Number(url.searchParams.get("days") || 30), repo: url.searchParams.get("repo") || "" });
    }
    if (p === "/api/learning/strategies") return o.noBoard ? json(route, { error: "Not found" }, 404) : json(route, strategyBoardFixture());
    if (p === "/api/learning/health") return json(route, learningHealthFixture({ repo: REPO, text: "", quiet: o.quiet ?? [] }));
    if (p === "/api/learning/lessons") return json(route, outcomeLessonsFixture({ repo: r1, text: "", file: "apps/web/src", empty: o.empty }));
    if (p === "/api/learning/scorecard") return json(route, scorecardFixture({ repo: r1, repo2: r2, months: 3 }));
    if (p === "/api/learning/reviewers") return json(route, reviewerAsksFixture({ repo: r1, text: "", canManage: true }));
    if (p === "/api/settings/guide-prs") return json(route, { enabled: true, repos: {}, can_manage: true });
    return json(route, { error: "Not mocked" }, 404);
  });
  return calls;
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}

test("the headline says how much landed well, against the period before, in plain words", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  await expect(page.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  const head = page.getByTestId("learning-headline");
  await expect(head).toContainText("75% of CoderHelm's work landed well in the last 30 days, up from 61%.");
  await expect(head).toContainText("Better");
  await expect(head).toContainText("188 outcomes landed well and 64 badly.");
  // What counts folds away.
  const counts = page.getByTestId("what-counts");
  await expect(counts.getByText(/Landed well means your team kept it/)).toBeHidden();
  await counts.getByText("What counts").click();
  await expect(counts.getByText(/Landed well means your team kept it/)).toBeVisible();
  // No internal words on the face of the page.
  const overview = page.getByTestId("learning-overview");
  for (const word of ["reward", "arm", "credited", "bandit", "+0."]) await expect(overview).not.toContainText(new RegExp(`\\b${word.replace("+", "\\+")}`, "i"));
});

test("every agent has its own card, with a verdict or one line on why it is too early", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const reviewer = page.getByTestId("agent-reviewer");
  await expect(reviewer).toContainText("77%");
  await expect(reviewer).toContainText("up from 60%");
  await expect(reviewer).toContainText("Better");
  await expect(reviewer).toContainText("150 of 196: review comments your team acted on");
  await expect(page.getByTestId("agent-coder")).toContainText("No clear change");
  const planner = page.getByTestId("agent-planner");
  await expect(planner).toContainText("Too early to say");
  await expect(planner).toContainText(/6 outcomes since .+; a verdict needs 20 this period and 20 the period before\./);
  await expect(page.getByTestId("agent-security_fix")).toContainText("Too early to say");
  // Agents with nothing yet are one quiet line, not empty cards.
  for (const a of ["feedback", "plan_chat", "alert_fix"]) await expect(page.getByTestId(`agent-${a}`)).toHaveCount(0);
  await expect(page.getByTestId("agents-without")).toContainText("No outcomes yet: Follow-up work, Plan chat, Alert and log fixes.");
});

test("the weekly chart switches to repositories and to a table, with the changes that went live", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  await expect(page.getByTestId("trend-chart")).toHaveAttribute("data-grain", "week");
  // A flag on the date axis for the week the changes went live, its count in the hover only;
  // dashes are kept for lines drawn by month.
  await expect(page.getByTestId("trend-chart").getByTestId("change-flag")).not.toHaveCount(0);
  await expect(page.getByTestId("trend-chart").locator(".recharts-reference-line text")).toHaveCount(0);
  await expect(page.getByTestId("trend-chart").locator(".recharts-reference-line [stroke-dasharray]")).toHaveCount(0);
  // The title says what is drawn.
  await expect(page.getByTestId("trend").getByRole("heading")).toHaveText(/^Share that landed well, by week; .*Planner.* by month$/);
  // Every agent with outcomes is drawn; the planner's few a week are drawn by month.
  await expect(page.getByTestId("trend-chart").locator(".recharts-legend-wrapper")).toContainText("Planner");
  await expect(page.getByTestId("trend-by-month")).toContainText("Planner");
  // Points with few outcomes are hollow, not hidden.
  await expect(page.getByTestId("trend-chart").locator('circle[data-few="yes"]').first()).toBeAttached();
  await page.getByRole("button", { name: /^Show table: Share that landed well, by week/ }).click();
  const table = page.getByRole("table", { name: /^Share that landed well, by week/ });
  await expect(table).toContainText("Reviewer");
  await expect(table).toContainText("Coding agent");
  // The planner's months show their counts.
  await expect(table).toContainText(/\d+ of \d+, [A-Z][a-z]{2} \d{4}/);
  await expect(table).toContainText("Changes");
  await page.getByRole("button", { name: "By repository" }).click();
  // Both share the organization, so the columns read "web" and "api".
  await expect(table).toContainText("web");
  await expect(table).toContainText("api");
  await expect(table).not.toContainText(REPO);
});

test("the range goes back as far as outcomes are kept, and the repository narrows everything", async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto("/learning");
  await expect(page.getByTestId("learning-headline")).toBeVisible();
  for (const [label, days, words] of [["90 days", 90, "the last 90 days"], ["6 months", 182, "the last 6 months"], ["All", 400, "everything recorded"]] as const) {
    await page.getByRole("group", { name: "Period" }).getByRole("button", { name: label }).click();
    await expect(page.getByTestId("learning-headline")).toContainText(words);
    expect(calls.some((c) => c.startsWith(`/api/learning?days=${days}`))).toBe(true);
  }
});

test("what it learned shows each lesson with the pull requests that taught it", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const list = page.getByTestId("learned-list");
  await expect(list).toContainText("Build image addresses with the shared");
  await expect(list).toContainText("Learned from your team's own edits on CoderHelm's pull request");
  const pr = list.getByRole("link", { name: "web #12345" }).first();
  await expect(pr).toHaveAttribute("href", `https://github.com/${REPO}/pull/12345`);
  await expect(list).toContainText("Tests comments: the team acts on these, so the reviewer looks harder.");
  // An entry that only records what happened is not a lesson.
  await expect(list).not.toContainText("was closed without merging");
  await expect(page.getByRole("link", { name: /All \d+ lessons and changes/ })).toHaveAttribute("href", /\/learning\/?\?view=details&section=changes$/);
});

test("what it is trying says better, worse, too early or stopped, with the numbers on hover", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const list = page.getByTestId("trying-list");
  const evidence = list.getByRole("listitem").filter({ hasText: "Evidence first" });
  await expect(evidence).toContainText("Reviewer: Evidence first");
  await expect(evidence).toContainText("Working better");
  await expect(evidence).toContainText("More of your team's work kept for its cost than its other ways");
  await expect(evidence).toHaveAttribute("title", /20 settled and 3 waiting results, 60 tries, 97% chance it beats the others/);
  await expect(list.getByRole("listitem").filter({ hasText: "Focused" })).toContainText("3 results so far; a verdict needs 8.");
  await expect(list.getByRole("listitem").filter({ hasText: "Read first" })).toContainText("Stopped");
  // Never tried: one line, not a row each.
  await expect(list).not.toContainText("Read callers first");
  await expect(page.locator("#trying")).not.toContainText("Two attempts");
  await expect(page.locator("#trying")).not.toContainText("not tried yet");
});

test("what it costs is one row per agent in tokens, agents with no count left out", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const cost = page.locator("#cost");
  const table = page.getByTestId("cost-list").getByRole("table", { name: "Tokens by agent" });
  await expect(table.getByRole("columnheader")).toHaveText(["Agent", "Tokens", "Runs and reviews", "Per outcome that landed well"]);
  const coder = table.getByRole("row").filter({ hasText: "Coding agent" });
  await expect(coder).toContainText("18.4M");
  await expect(coder).toContainText("41");
  // 18.44M over 32 that landed well.
  await expect(coder).toContainText("576K");
  await expect(table.getByRole("row").filter({ hasText: "Reviewer" })).toContainText("96 of 120");
  await expect(table.getByRole("row").filter({ hasText: "Planner" })).toContainText("None landed yet");
  // No dash card for an agent with nothing counted, and no box grid.
  await expect(cost).not.toContainText("Security");
  await expect(cost).not.toContainText("—");
  await expect(cost.locator("ul.grid")).toHaveCount(0);
  await expect(cost).toContainText("29.2M tokens in all where the count is known.");
  await expect(cost).not.toContainText("$");
  // Model use shows as tokens: no dollar sign anywhere on the overview.
  await expect(page.getByTestId("learning-overview")).not.toContainText("$");
  await expect(cost).not.toContainText("separate Claude model");
  await expect(cost.getByRole("link", { name: "Spend in dollars is under Settings, Budget" })).toHaveAttribute("href", /\/settings\/budget\/?$/);
  await modelUseShots(page, "learning-cost", (p) => p.locator("#cost"));
  await modelUseShots(page, "learning-overview");
});

test("a quiet learning loop is said at the top, with a link to which one", async ({ page }) => {
  await mockApi(page, { quiet: ["pr_outcomes"] });
  await page.goto("/learning");
  await expect(page.getByText("1 learning loop stopped hearing back")).toBeVisible();
  await expect(page.getByRole("link", { name: "See which and what to check" })).toHaveAttribute("href", /\/learning\/?\?view=details&section=health$/);
});

test("with nothing recorded yet, every section says what will appear and when", async ({ page }) => {
  await mockApi(page, { empty: true });
  await page.goto("/learning");
  await expect(page.getByTestId("learning-headline")).toContainText("Nothing to judge yet in the last 30 days.");
  await expect(page.getByTestId("agent-cards")).toHaveCount(0);
  await expect(page.getByTestId("agents-without")).toContainText("No outcomes yet: Reviewer, Coding agent, Planner");
  await expect(page.getByText(/Nothing to draw in this period yet/)).toBeVisible();
  await expect(page.getByText(/Nothing learned yet. The first lesson appears/)).toBeVisible();
  await expect(page.getByText(/No work with an outcome in this period yet/)).toBeVisible();
});

test("an older gateway without the overview's figures says so, and the details still work", async ({ page }) => {
  await mockApi(page, { legacy: true, noBoard: true });
  await page.goto("/learning");
  await expect(page.getByText("Update CoderHelm to see the overview")).toBeVisible();
  await page.getByRole("link", { name: "Details and settings" }).click();
  await expect(page.getByRole("heading", { name: "What changed and why" })).toBeVisible();
});

test("the overview fits 1440 and 390 without sideways scroll", async ({ page }) => {
  await mockApi(page);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
    await page.goto("/learning");
    await expect(page.getByTestId("trying-list")).toBeVisible();
    await expect(page.getByTestId("learned-list")).toBeVisible();
    await page.waitForTimeout(300);
    await noSideways(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, `learning-overview-${width > 500 ? "desktop" : "phone"}.png`), fullPage: true });
  }
  await mockApi(page, { empty: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/learning");
  await expect(page.getByTestId("learning-headline")).toContainText("Nothing to judge yet");
  await noSideways(page);
  await page.screenshot({ path: path.join(SHOTS_DIR, "learning-overview-empty-phone.png"), fullPage: true });
});

/** Every table (and anything that scrolls) inside the page fits its own box: nothing scrolls sideways. */
async function noTableScrolls(page: Page, where: string) {
  const wide = await page.evaluate(() => {
    const out: string[] = [];
    const main = document.querySelector("main") ?? document.body;
    const right = main.getBoundingClientRect().right;
    for (const el of Array.from(main.querySelectorAll<HTMLElement>("*"))) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || el.offsetParent === null) continue;
      const scrolls = (cs.overflowX === "auto" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1;
      const table = el.tagName === "TABLE" && (el.getBoundingClientRect().right > right + 1 || el.scrollWidth > (el.parentElement?.clientWidth ?? 1e9) + 1);
      if (scrolls || table) out.push(`${el.tagName} ${el.getAttribute("aria-label") ?? el.getAttribute("data-testid") ?? el.className.toString().slice(0, 40)}`);
    }
    return out;
  });
  expect(wide, `${where}: these scroll sideways or run off the page`).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${where}: the page scrolls sideways`).toBeLessThanOrEqual(0);
}

test("no table on either view needs sideways scrolling, at 1280 and 390, with long repository names", async ({ page }) => {
  const LONG: [string, string] = ["acme-platform-engineering/storefront-web-application", "acme-platform-engineering/payments-api-service"];
  await mockApi(page, { repos: LONG });
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/learning");
    await page.getByRole("button", { name: /^Show table: Share that landed well, by week/ }).click();
    await noTableScrolls(page, `overview by agent at ${width}`);
    await page.getByRole("button", { name: "By repository" }).click();
    // The shared organization is dropped from every name.
    const weeks = page.locator('[aria-label^="Share that landed well, by week"]').filter({ visible: true });
    await expect(weeks).toContainText("storefront-web-application");
    await expect(weeks).not.toContainText("acme-platform-engineering/");
    await noTableScrolls(page, `overview by repository at ${width}`);
    // The last eight weeks, then the rest on request.
    await expect(page.getByRole("button", { name: /Show \d+ earlier weeks/ })).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, `learning-tables-overview-${width}.png`), fullPage: true });
    // Every tab of Details and settings.
    for (const section of ["changes", "lessons", "strategies", "health", "scoring"]) {
      await page.goto(`/learning?view=details&section=${section}`);
      await expect(page.getByTestId("section-says")).toBeVisible();
      if (section === "changes") {
        await expect(page.getByRole("heading", { name: "Review comments by category" })).toBeVisible();
        await expect(page.locator('[aria-label="Review comment categories"]').filter({ visible: true })).not.toContainText("acme-platform-engineering/");
      }
      if (section === "health") {
        await expect(page.getByTestId("scorecard-repos")).toBeVisible();
        await expect(page.getByTestId("scorecard-repos")).not.toContainText("acme-platform-engineering/");
      }
      if (section === "strategies") await expect(page.getByTestId("strategy-board")).toBeVisible();
      await noTableScrolls(page, `details ${section} at ${width}`);
      await page.screenshot({ path: path.join(SHOTS_DIR, `learning-details-${section}-${width}.png`), fullPage: true });
    }
  }
});

test("Details and settings is five tabs, each with its own address, and old links still land", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning?view=details");
  const tabs = page.getByRole("navigation", { name: "Details and settings" });
  // The first tab opens by default.
  await expect(tabs.getByRole("link", { name: "What changed", exact: true })).toHaveAttribute("aria-current", "page");
  for (const [name, section, heading] of [
    ["Lessons and examples", "lessons", "Examples in use"],
    ["Strategies and budgets", "strategies", "Strategies and earned budget"],
    ["Health and scorecard", "health", "Pull request scorecard"],
    ["Scoring", "scoring", "Scoring"],
    ["What changed", "changes", "What changed and why"],
  ] as const) {
    await tabs.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`section=${section}`));
    await expect(tabs.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  }
  // A deep link opens its tab, and so does an anchor from before the tabs.
  await page.goto("/learning?view=details&section=scoring");
  await expect(page.getByRole("table", { name: "Signal weights" })).toBeVisible();
  await page.goto("/learning?view=details#exemplars");
  await expect(tabs.getByRole("link", { name: "Lessons and examples", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto("/learning?view=details#variants");
  await expect(page.getByTestId("strategy-board")).toBeVisible();
  // On a phone the tabs are one select that keeps the address.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/learning?view=details");
  await page.getByRole("combobox", { name: "Details and settings" }).click();
  await page.getByRole("option", { name: "Scoring" }).click();
  await expect(page).toHaveURL(/section=scoring/);
  await page.setViewportSize({ width: 1280, height: 900 });
  // An unknown section falls back to the first tab.
  await page.goto("/learning?view=details&section=nope");
  await expect(page.getByRole("heading", { name: "What changed and why" })).toBeVisible();
});

test("the range goes back to the first week, and long ranges read by month", async ({ page }) => {
  await mockApi(page);
  // 90 days: weekly, and the table reaches the first week on request.
  await page.goto("/learning?days=90");
  await expect(page.getByTestId("trend-chart")).toHaveAttribute("data-grain", "week");
  await page.getByRole("button", { name: /^Show table: Share that landed well, by week/ }).click();
  await page.getByRole("button", { name: /Show \d+ earlier weeks/ }).click();
  const weeks = page.locator('[aria-label^="Share that landed well, by week"]').filter({ visible: true });
  const first = await page.evaluate(() => {
    const d = new Date();
    const back = (d.getUTCDay() + 6) % 7;
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back - 7 * 29));
    return m.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  });
  await expect(weeks).toContainText(first);
  // Before outcomes were recorded, points count pull requests only, and the page says so.
  await expect(page.getByTestId("trend-history")).toContainText("Outcomes are recorded since");
  // All: by month, from the first month.
  await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "All" }).click();
  await expect(page).toHaveURL(/days=400/);
  // The table is still open: its heading says the points are months now.
  await expect(page.getByText("Share that landed well, by month")).toBeVisible();
  const more = page.getByRole("button", { name: /Show \d+ earlier months?/ });
  if (await more.isVisible()) await more.click();
  const firstMonth = await page.evaluate(() => {
    const d = new Date();
    const back = (d.getUTCDay() + 6) % 7;
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back - 7 * 29));
    return m.toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
  });
  await expect(page.locator('[aria-label="Share that landed well, by month"]').filter({ visible: true })).toContainText(firstMonth);
  // 1 year sits beside All.
  await expect(page.getByRole("group", { name: "Period" }).getByRole("button", { name: "1 year" })).toBeVisible();
});

test("choosing a sparse agent draws it, with its counts, and the URL keeps the choice", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const chips = page.getByRole("group", { name: "Agents to show" });
  for (const name of ["Reviewer", "Coding agent", "Planner", "Security fixes"]) await expect(chips.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
  // Only the planner.
  for (const name of ["Reviewer", "Coding agent", "Security fixes"]) await chips.getByRole("button", { name }).click();
  await expect(page).toHaveURL(/agents=planner(&|$)/);
  await expect(chips.getByRole("button", { name: "Planner" })).toHaveAttribute("aria-pressed", "true");
  const chart = page.getByTestId("trend-chart");
  await expect(chart.locator(".recharts-legend-wrapper")).toContainText("Planner");
  await expect(chart.locator(".recharts-legend-wrapper")).not.toContainText("Reviewer");
  await expect(chart.locator("path.recharts-curve").first()).toBeAttached();
  await expect(page.getByTestId("trend-by-month")).toContainText("Planner");
  // Every point says its counts.
  // Everything shown is by month, and the title says so.
  await expect(page.getByTestId("trend").getByRole("heading")).toHaveText("Share that landed well, by month");
  await page.getByRole("button", { name: "Show table: Share that landed well, by month" }).click();
  await expect(page.locator('[aria-label="Share that landed well, by month"]').filter({ visible: true })).toContainText(/\d+ of \d+/);
  // The choice and the range survive a reload, from the URL alone.
  await page.goto("/learning?days=182&agents=planner,security_fix");
  await expect(page.getByRole("group", { name: "Period" }).getByRole("button", { name: "6 months" })).toHaveAttribute("aria-pressed", "true");
  await expect(chips.getByRole("button", { name: "Planner" })).toHaveAttribute("aria-pressed", "true");
  await expect(chips.getByRole("button", { name: "Security fixes" })).toHaveAttribute("aria-pressed", "true");
  await expect(chips.getByRole("button", { name: "Reviewer" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("trend-chart")).toHaveAttribute("data-grain", "month");
  // Show all brings every agent back.
  await chips.getByRole("button", { name: "Show all" }).click();
  await expect(page).not.toHaveURL(/agents=/);
});

test("trend pictures: default, the planner alone, all time, and a phone", async ({ page }) => {
  await mockApi(page);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const shoot = async (name: string) => {
    await expect(page.getByTestId("trend")).toBeVisible();
    await page.waitForTimeout(300);
    await noSideways(page);
    await page.getByTestId("trend").screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
  };
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/learning");
    await shoot(`trend-default-${width}`);
    await page.goto("/learning?agents=planner");
    await shoot(`trend-planner-${width}`);
    await page.goto("/learning?days=400");
    await shoot(`trend-all-${width}`);
  }
});
