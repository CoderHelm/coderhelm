import { expect, test, type Page, type Route } from "@playwright/test";
import { bottomOf, capture, captureArea, captureInside, prepare, SHOTS_DIR, topOf } from "./landing-shots-kit";
import { learningFixture, learningHealthFixture, outcomeLessonsFixture, strategyBoardFixture } from "./wide-data/learning";
import { openCourse } from "./navigator-data";
import { mockGiveAll } from "./give-all-data";
import { mockOverview } from "./prs-overview-mock";
import { overview } from "./prs-overview-data";
import { SITE } from "./spend-data";
import { mockSpendApi } from "./spend-mock";

// The pictures for the Navigator, Pull requests, Rewards and Token limits sections of
// coderhelm.com, from made up data (team Acme, acme/web, acme/api, ACME
// tickets, invented people). Only runs with LANDING_SHOTS_DIR set (see
// landing-shots-kit.ts).

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));
test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 2400 } });

// Navigator's first screen, opened on Mine: is the sprint on track, what needs
// a decision and what to start next.
test("navigator-mine: is your sprint on track, what to decide and what is next", async ({ page }) => {
  await openCourse(page, "big", { width: 1440, height: 2400 }, [], {
    before: (p) => mockGiveAll(p),
    tweak: (d) => {
      d.sprints = [
        { id: "s24", name: "Acme Storefront Sprint 24", tickets: 110, chosen: true, team: true },
        { id: "s31", name: "Acme Platform Sprint 9", tickets: 14, chosen: false, team: false },
        { id: "s89", name: "Acme Mobile Sprint 89", tickets: 36, chosen: false, team: false },
      ];
      d.sprint = { id: "s24", ...d.sprint, name: "Acme Storefront Sprint 24" };
    },
  });
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  await page.evaluate(() => document.querySelector("[data-testid=navigator-unknowns]")?.remove());
  // Ends under the decisions, a whole card.
  const end = await bottomOf(page.getByTestId("navigator-decide"));
  await capture(page, "navigator-mine", undefined, end + 24);
});

// Giving a ticket to CoderHelm to start after another one merges, as
// CoderHelm suggests: the sheet's start choice and the button that says it.
test("navigator-give: give a ticket, start after another merges", async ({ page }) => {
  await openCourse(page, "scrum", { width: 1440, height: 1100 }, [], {}, "/navigator?item=ACME-251");
  await page.getByTestId("navigator-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByTestId("fy-start-why")).toBeVisible();
  await capture(page, "navigator-give", sheet);
});

// How long the open pull requests have been open: one row per group, one mark
// per pull request in its group's shape, and how long most take to merge. The
// chart's card alone, inside its border: the site's frame is its one edge and
// the site's caption says its title. Phones get the chart as a phone draws it.
// The same pull requests at ages a busy team's would have: young ones in
// review and checks, a few days for most, and the forgotten ones months old.
const HOURS: Record<string, number[]> = {
  ready: [3, 20, 30, 52, 70],
  review: [1.5, 4, 9, 18, 26, 40, 60, 90, 130],
  conflicts: [50, 120, 200, 260],
  checks_failing: [2, 11, 36],
  changes: [16, 110],
  checks_running: [0.6],
  draft: [100, 300],
  forgotten: [960, 1180, 1320, 1550, 1800, 2050],
};
const spreadAges = () => {
  const o = overview("normal");
  const seen: Record<string, number> = {};
  o.ages.dots = o.ages.dots.map((d) => {
    const i = (seen[d.status] = (seen[d.status] ?? -1) + 1);
    const h = HOURS[d.status];
    return h ? { ...d, age_secs: Math.round(h[i % h.length] * 3600) } : d;
  });
  return o;
};

for (const [prefix, width] of [["", 1440], ["phone-", 390]] as const) {
  test(`${prefix}prs-aging: how old every open pull request is`, async ({ page }) => {
    await page.setViewportSize({ width, height: 2400 });
    await mockOverview(page, spreadAges);
    await page.goto("/prs/overview");
    const card = page.getByTestId("ages-card");
    await expect(card).toBeVisible();
    // Every mark is drawn in the shape its legend shows.
    const marks = await card.getByTestId("age-dot").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-status")}:${el.querySelector("[data-shape]")?.getAttribute("data-shape")}`));
    const keys = await card.locator("[data-legend-status]").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-legend-status")}:${el.querySelector("[data-shape]")?.getAttribute("data-shape")}`));
    for (const m of new Set(marks)) expect(keys, `legend has ${m}`).toContain(m);
    await captureInside(page, `${prefix}prs-aging`, card);
  });
}

// The overview's headline figure: merged and kept a week, people and
// CoderHelm stacked, the settling weeks lighter, and its two supporting cards,
// with the page's own padding on every side. The heading is left out: the
// site's caption says it.
// Taken at a laptop's width, so its words stay readable in the site's
// half-width column, and as a phone draws it for phones.
for (const [prefix, width] of [["", 1100], ["phone-", 390]] as const) {
  test(`${prefix}prs-kept: merged and kept, a week`, async ({ page }) => {
    await page.setViewportSize({ width, height: 2400 });
    await mockOverview(page, "normal");
    await page.goto("/prs/overview");
    const panel = page.getByTestId("overview-kept");
    await expect(panel).toBeVisible();
    await panel.evaluate((el) => ((el.firstElementChild as HTMLElement).style.display = "none"));
    await panel.scrollIntoViewIfNeeded();
    await captureArea(page, `${prefix}prs-kept`, panel, await topOf(panel), await bottomOf(panel), prefix ? 16 : 24);
  });
}

// The Strategies and earned budget board on the Learning page.
const row = (key: string, label: string, over: Record<string, unknown> = {}) => ({
  key, label, proposed: false, retired: false, pinned: false, dimension: "way", factor: 1, settled: 20, provisional: 2, tries: 24, kept: 15, kept_of: 20, kept_rate: 0.75, tokens: 8_200_000, tokens_per_result: 410_000, under_sampled: false, why: "", ...over,
});
const strategiesBoard = () => ({
  agents: [
    {
      agent: "coder",
      frozen: false,
      strategies: [
        row("smallest_change", "Smallest change", { factor: 1.8, settled: 31, provisional: 4, kept: 27, kept_of: 31, kept_rate: 0.871, tokens_per_result: 240_000, why: "Kept the most of small tickets for the tokens it used." }),
        row("standard", "Standard", { factor: 0.62, kept: 13, kept_of: 20, kept_rate: 0.65 }),
        row("model_lighter", "Lighter model", { dimension: "model", model: "claude-sonnet-5-5", factor: 1.35, settled: 14, kept: 11, kept_of: 14, kept_rate: 0.786, tokens_per_result: 190_000 }),
        row("model_stronger", "Stronger model", { dimension: "model", model: "claude-opus-5-5", factor: 0.7, settled: 12, kept: 10, kept_of: 12, kept_rate: 0.833, tokens_per_result: 1_200_000 }),
        row("read_first", "Read first", { retired: true, factor: 0.5, settled: 14, kept: 6, kept_of: 14, kept_rate: 0.429, why: "Stopped: Smallest change did more of the work that lasted for the tokens it used, over 14 results against 31. 98% sure it is worse." }),
      ],
    },
    {
      agent: "reviewer",
      frozen: false,
      strategies: [row("evidence_first", "Evidence first", { factor: 1.4, kept: 17, kept_of: 20, kept_rate: 0.85, tokens_per_result: 44_000, why: "More of its findings were acted on." }), row("standard", "Standard", { tokens_per_result: 48_000 }), row("focused", "Focused", { under_sampled: true, kept: 1, kept_of: 2, kept_rate: 0.5, tokens_per_result: 41_000, settled: 2, provisional: 0, tries: 3 })],
    },
    { agent: "planner", frozen: false, strategies: [row("standard", "Standard"), row("name_every_file", "Name every file", { factor: 1.25, kept: 17, kept_of: 20, kept_rate: 0.85, why: "Its pull requests landed more often." })] },
    { agent: "plan_chat", frozen: false, strategies: [row("standard", "Standard", { kept: 0, kept_of: 0, kept_rate: null, tokens_per_result: null, settled: 0, provisional: 0 })] },
    { agent: "feedback", frozen: false, strategies: [row("standard", "Standard")] },
    { agent: "alert_fix", frozen: false, strategies: [row("standard", "Standard")] },
    { agent: "security_fix", frozen: false, strategies: [row("standard", "Standard")] },
  ],
  frozen: false,
  freeze: { change: "", reason: "" },
  can_manage: true,
  check: { judged: 12, checked: 12, disagreed: 1, outranked: 2, contradicted: 0, rate: 0.08, tolerance: 0.25, sample_share: 0.1, judge: { enabled: true, daily_tokens: 133_000, spent_today_tokens: 27_000, line: "Judged by a separate Claude model in a clean context." } },
  trying: { summary: "", verdict_needs: 8, agents: [], second_reading: { enabled: false, daily_tokens: 200_000, spent_today_tokens: 0, line: "Off. Experiments are judged on live results only." }, settings_link: "/settings/models" },
  attempts: { off: false, supported: true, lighter: { settled: 14 }, stronger: { settled: 12 }, line: "Two attempts: on. Last pairs: ACME-212 kept #41; ACME-198 one stopped, the other went on.", last: [] },
  rescore: { done: true, changed: 218 },
  proposals: [],
  ranges: { min_factor: 0.5, max_factor: 2 },
});

async function mockLearning(page: Page) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-person", email: "person@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/learning") return json(route, learningFixture({ repo: "acme/web", repo2: "acme/api", text: "x", file: "src/a.ts", canManage: true, empty: true, reverted: new Set(), pinned: "", weights: {} }));
    if (p === "/api/learning/strategies") return json(route, strategiesBoard());
    return json(route, { error: "Not mocked" }, 404);
  });
}

test("strategies: every strategy, its budget and why it moved", async ({ page }) => {
  await mockLearning(page);
  await page.goto("/learning?view=details&section=strategies");
  const board = page.getByTestId("strategy-board");
  await expect(board).toBeVisible();
  // The first row of agents, the coder and the reviewer, down to the last
  // strategy still in use.
  await captureArea(page, "strategies", page.getByTestId("strategy-board"), await topOf(page.getByTestId("strategy-agent-coder")), await bottomOf(page.getByTestId("strategy-coder-model_stronger")), 12);
});

// The Learning overview: the share of its work the team kept against the
// period before, a card per agent, and the share by week with the weeks
// CoderHelm changed how it works.
test("learning: is CoderHelm getting better, per agent and per week", async ({ page }) => {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-person", email: "person@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/learning") return json(route, learningFixture({ repo: "acme/web", repo2: "acme/api", text: "", file: "src/payments/client.ts", canManage: true }));
    if (p === "/api/learning/strategies") return json(route, strategyBoardFixture());
    if (p === "/api/learning/health") return json(route, learningHealthFixture({ repo: "acme/web", text: "", quiet: [], idle: [] }));
    if (p === "/api/learning/lessons") return json(route, outcomeLessonsFixture({ repo: "acme/web", text: "", file: "apps/web/src" }));
    return json(route, { error: "Not mocked" }, 404);
  });
  await page.goto("/learning");
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  // Ends under the chart's card, a whole card.
  await capture(page, "learning", undefined, (await bottomOf(page.getByTestId("trend"))) + 24);
});

// Where tokens went, on Today: one feature paused at its daily limit, one on a
// limit the team set, and how the dollars are worked out.
test.describe("token limits", () => {
  test.use({ timezoneId: "America/New_York", locale: "en-US" });
  for (const [prefix, width] of [["", 1440], ["phone-", 390]] as const) {
    test(`${prefix}token-limits and ${prefix}token-prices: daily limits and the prices behind the total`, async ({ page }) => {
      await page.setViewportSize({ width, height: 3000 });
      await mockSpendApi(page, SITE);
      await page.goto("/settings/budget/");
      const where = page.getByTestId("where-tokens-went");
      if (prefix) {
        await where.getByRole("combobox", { name: "Period" }).click();
        await page.getByRole("option", { name: "Today" }).click();
      } else await where.getByRole("button", { name: "Today", exact: true }).click();
      await expect(where.getByText("Paused at $25")).toBeVisible();
      await captureInside(page, `${prefix}token-limits`, where);
      // Back to the dashboard's own colors: the picture before mirrored them.
      await page.reload();
      await where.getByText("How this is worked out").click();
      await captureInside(page, `${prefix}token-prices`, where.locator("details"));
    });
  }
});
