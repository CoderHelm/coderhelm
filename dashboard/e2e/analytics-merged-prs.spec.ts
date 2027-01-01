import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Every API call is answered here. Nothing reaches a real backend, and every
// number is invented.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const touches = (commits = 0, change_requests = 0, answers = 0, messages = 0, retries = 0, prs_not_recorded = 0) => ({
  total: commits + change_requests + answers + messages + retries,
  commits, change_requests, answers, messages, retries, prs_not_recorded,
});

function cost(merged_prs: number, tokens: number, unmerged_runs = 0, unmerged_tokens = 0, t = touches(), claude_plan_tokens = 0) {
  return {
    merged_prs, runs: merged_prs + unmerged_runs, unmerged_runs, tokens, cache_read_tokens: Math.round(tokens * 0.8), unmerged_tokens,
    tokens_per_pr: merged_prs ? Math.round(tokens / merged_prs) : null,
    claude_plan_tokens, claude_plan_tokens_per_pr: merged_prs ? Math.round(claude_plan_tokens / merged_prs) : null,
    touches: t, touches_per_pr: merged_prs ? Math.round((t.total / merged_prs) * 10) / 10 : null, enough: merged_prs >= 5,
  };
}

const HEAVY = {
  repo: "fernway/shop", pr_number: 140, pr_url: "https://github.com/fernway/shop/pull/140", title: "Move the checkout form to the new layout",
  run_id: "01RUNHEAVY000000000000000C", kind: "ticket_runs", runs: 4, attempts_before: 1, tokens: 15_000_000, claude_plan_tokens: 0, touches: touches(1, 2),
  why: ["It took 5 times the tokens of the middle merged pull request here.", "1 attempt on the same ticket came first and didn't merge: 4M tokens.", "CI went red and took 3 rounds of fixes.", "People asked for changes 2 times."],
};

const FULL = {
  start: "2026-11-22T00:00:00+00:00", end: "2026-12-22T00:00:00+00:00",
  total: cost(18, 72_000_000, 6, 14_000_000, touches(5, 4, 3, 2, 1), 27_000_000),
  previous: cost(15, 75_000_000, 7, 20_000_000, touches(9, 5, 3, 2, 1), 15_000_000),
  not_compared: null,
  not_counted: { open_prs: 2, open_runs: 3, open_tokens: 6_200_000, no_change_runs: 1, no_change_tokens: 300_000, claude_plan_tokens: 0 },
  by_repo: [
    { name: "fernway/shop", cost: cost(14, 60_000_000, 4, 11_000_000, touches(4, 4, 2, 2, 1), 27_000_000) },
    { name: "fernway/api", cost: cost(4, 11_500_000, 1, 2_500_000, touches(1, 0, 1)) },
    { name: "", cost: cost(0, 500_000, 1, 500_000) },
  ],
  by_kind: [
    { name: "ticket_runs", cost: cost(12, 55_000_000, 5, 13_000_000, touches(5, 4, 2, 2, 1), 27_000_000) },
    { name: "voyages", cost: cost(4, 12_000_000, 1, 1_000_000, touches(0, 0, 1)) },
    { name: "security", cost: cost(2, 5_000_000) },
  ],
  weeks: [
    { start: "2026-11-22", end: "2026-11-28", cost: cost(5, 26_000_000, 3, 8_000_000, touches(3, 2), 4_000_000) },
    { start: "2026-11-29", end: "2026-12-05", cost: cost(6, 23_000_000, 2, 5_000_000, touches(1, 1, 2), 9_000_000) },
    { start: "2026-12-06", end: "2026-12-12", cost: cost(5, 17_000_000, 1, 1_000_000, touches(1, 1, 1, 2, 1), 9_000_000) },
    { start: "2026-12-13", end: "2026-12-19", cost: cost(2, 6_000_000, 0, 0, touches(), 5_000_000) },
    { start: "2026-12-20", end: "2026-12-21", cost: cost(0, 0) },
  ],
  heaviest: [HEAVY, { ...HEAVY, pr_number: 152, pr_url: "https://github.com/fernway/shop/pull/152", title: "Update the image library", run_id: "01RUNHEAVY000000000000000B", kind: "security", runs: 1, attempts_before: 0, tokens: 7_400_000, claude_plan_tokens: 6_000_000, touches: touches(), why: ["One run did all of it, with no attempt before it and no CI fix: the change itself took this much."] }],
};

const FEW = {
  ...FULL,
  total: cost(2, 9_000_000, 1, 1_500_000, touches(1, 0, 1, 0, 0, 1)), previous: null, not_compared: "too_few_merged",
  not_counted: { open_prs: 1, open_runs: 1, open_tokens: 900_000, no_change_runs: 0, no_change_tokens: 0, claude_plan_tokens: 0 },
  by_repo: [{ name: "fernway/shop", cost: cost(2, 9_000_000, 1, 1_500_000, touches(1, 0, 1, 0, 0, 1)) }],
  by_kind: [{ name: "ticket_runs", cost: cost(2, 9_000_000, 1, 1_500_000, touches(1, 0, 1, 0, 0, 1)) }],
  weeks: FULL.weeks.map((w, i) => ({ ...w, cost: i === 1 ? cost(2, 9_000_000, 1, 1_500_000, touches(1, 0, 1, 0, 0, 1)) : cost(0, 0) })),
  heaviest: [{ ...HEAVY, tokens: 6_000_000, why: HEAVY.why.slice(1) }],
};

const EMPTY = { ...FEW, total: cost(0, 0), not_counted: { ...FEW.not_counted, open_prs: 0, open_runs: 0, open_tokens: 0 }, by_repo: [], by_kind: [], weeks: FULL.weeks.map((w) => ({ ...w, cost: cost(0, 0) })), heaviest: [] };

async function mockApi(page: Page, body: unknown, status = 200) {
  const calls: string[] = [];
  const json = (route: Route, b: unknown, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    calls.push(p + url.search);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "admin@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/analytics") return json(route, { repo_names: ["fernway/api", "fernway/shop"] });
    if (p === "/api/analytics/merged-prs") return json(route, body, status);
    if (p === "/api/analytics/merged-prs.csv") return route.fulfill({ status: 200, contentType: "text/csv", body: "outcome,counted\r\nmerged,yes\r\n" });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return calls;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("a merged PR's cost counts the attempts that didn't merge, keeps Claude plans apart and shows no money", async ({ page }) => {
  await mockApi(page, FULL);
  await page.goto("/analytics?tab=merged-prs");
  await expect(page.getByTestId("tile-cost-tokens")).toContainText("4.0M");
  await expect(page.getByTestId("tile-cost-tokens")).toContainText("72.0M tokens over 18 merged PRs");
  await expect(page.getByTestId("tile-cost-tokens")).toContainText("▼ 20% vs previous 30 days");
  await expect(page.getByTestId("tile-cost-unmerged")).toContainText("6 runs failed or had the pull request closed");
  await expect(page.getByTestId("tile-cost-people")).toContainText("5 commits, 4 requests for changes, 3 answers, 2 messages, 1 retry");
  await expect(page.getByTestId("tile-cost-plans")).toContainText("1.5M");
  await expect(page.getByTestId("tile-cost-plans")).toContainText("not in the other numbers");
  await expect(page.getByTestId("cost-not-counted")).toHaveText("Not counted: 3 runs still open (6.2M tokens so far); 1 run that needed no change (300K tokens).");

  const repos = page.getByRole("table", { name: "What merged pull requests took, by repository" });
  await expect(repos.locator("tbody tr")).toHaveCount(3);
  // Four merged is not enough for an average.
  await expect(repos.locator("tbody tr").nth(1).locator("td").nth(2)).toHaveText("Too few");
  await expect(repos.locator("tbody tr").nth(2)).toContainText("No repository picked");
  const kinds = page.getByRole("table", { name: "What merged pull requests took, by kind of work" });
  await expect(kinds.locator("tbody tr td:first-child")).toHaveText(["Ticket runs", "Voyages", "Security fixes"]);

  const heavy = page.getByTestId("cost-heaviest-list").locator("li");
  await expect(heavy).toHaveCount(2);
  await expect(heavy.first()).toContainText("1 attempt on the same ticket came first and didn't merge: 4M tokens. CI went red and took 3 rounds of fixes.");
  await expect(heavy.first().getByRole("link", { name: "#140" })).toHaveAttribute("href", "https://github.com/fernway/shop/pull/140");
  await expect(page.getByText("$")).toHaveCount(0);
  // Two weeks have no average: the chart says so instead of leaving a gap that reads as zero.
  await expect(page.getByTestId("cost-week-too-few")).toHaveText(["Too few", "Too few"]);
  await shot(page, "merged-pr-cost");

  await page.getByRole("button", { name: "Show table: Tokens per merged PR, by week" }).click();
  await expect(page.getByRole("table", { name: "What merged pull requests took, by week" }).locator("tbody tr").first()).toContainText("Nov 22 to Nov 28");
  await expect(page.getByRole("table", { name: "What merged pull requests took, by week" }).locator("tbody tr").nth(3).locator("td").nth(2)).toHaveText("Too few");
});

test("a few merged PRs read as counts: no average, no change, no chart", async ({ page }) => {
  await mockApi(page, FEW);
  await page.goto("/analytics?tab=merged-prs");
  const tile = page.getByTestId("tile-cost-tokens");
  await expect(tile).toContainText("Tokens used");
  await expect(tile).toContainText("9.0M");
  await expect(tile).toContainText("On 2 merged PRs. The average shows from 5.");
  await expect(page.getByTestId("tile-cost-people")).toContainText("At least 2");
  await expect(page.getByTestId("tile-cost-people")).toContainText("Commits and reviews aren't on record for 1 PR");
  await expect(page.getByTestId("tile-cost-plans")).toHaveCount(0);
  await expect(page.getByTestId("merged-pr-cost")).not.toContainText("vs previous");
  await expect(page.getByRole("button", { name: /Show table/ })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "What merged pull requests took, by week" })).toBeVisible();
  await shot(page, "merged-pr-cost-few");
});

test("the CSV follows the period and the repository picked", async ({ page }) => {
  const calls = await mockApi(page, FULL);
  await page.goto("/analytics?tab=merged-prs");
  await expect(page.getByTestId("tile-cost-tokens")).toBeVisible();
  await page.getByTestId("repo-filter").click();
  await page.getByTestId("combo-popover").getByRole("option", { name: "fernway/shop", exact: true }).first().click();
  await expect.poll(() => calls).toContain("/api/analytics/merged-prs?days=30&repo=fernway%2Fshop");
  const saved = page.waitForEvent("download");
  await page.getByTestId("merged-pr-csv").click();
  expect((await saved).suggestedFilename()).toBe("merged-pull-requests-30-days.csv");
  expect(calls).toContain("/api/analytics/merged-prs.csv?days=30&repo=fernway%2Fshop");
});

test("no finished work and an older server each say so", async ({ page }) => {
  await mockApi(page, EMPTY);
  await page.goto("/analytics?tab=merged-prs");
  await expect(page.getByText("No work started in the last 30 days has finished yet.")).toBeVisible();
  await expect(page.getByTestId("merged-pr-csv")).toBeDisabled();
  await page.unrouteAll();
  await mockApi(page, { error: "Not found" }, 404);
  await page.reload();
  await expect(page.getByText("This server doesn't report this yet. Update CoderHelm to see it.")).toBeVisible();
});

test("13 weeks on a phone: each week without an average is still marked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const day = (n: number) => new Date(Date.UTC(2026, 8, 27 + n)).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 13 }, (_, i) => ({ start: day(i * 7), end: day(i * 7 + 6), cost: i % 3 === 0 ? cost(1, 2_000_000) : cost(6, 24_000_000 + i * 1_000_000) }));
  await mockApi(page, { ...FULL, weeks });
  await page.goto("/analytics?tab=merged-prs");
  await expect(page.getByTestId("cost-week-too-few")).toHaveCount(5);
  await shot(page, "merged-pr-cost-13-weeks");
});
