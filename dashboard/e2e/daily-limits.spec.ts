import { expect, test, type Page, type Route } from "@playwright/test";
import type { AppMapSettings, DailyLimitFeature, DailyLimits } from "../src/lib/api";
import { MANY, TODAY } from "./spend-data";
import { mockSpendApi } from "./spend-mock";
import { modelUseShots } from "./model-use-shots";

// The Token limit page's daily limits: the whole team's, each feature's (its
// own or the default) and features turned off, with today's use against each;
// the App map's Settings tab; and the banner admins see when a daily limit
// pauses automatic work. Every number is invented, on December 10, 2026.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const SHOTS = process.env.DAILY_SHOTS_DIR;

function feature(f: string, label: string, over: Partial<DailyLimitFeature> = {}): DailyLimitFeature {
  return { feature: f, label, set_usd: null, default_usd: 25, usd: 25, usual_day_usd: 4.1, spent_usd: 3.2, calls: 40, off: false, paused: false, resumed: false, ...over };
}

const LIMITS: DailyLimits = {
  day: "2026-12-10",
  resets_at: "2026-12-11T00:00:00+00:00",
  default: { factor: 4, floor_usd: 25, baseline_days: 14 },
  team: { usd: null, spent_usd: 61.85, paused: false, resumed: false },
  features: [
    feature("run", "Ticket runs", { usual_day_usd: 11.4, default_usd: 45.6, usd: 45.6, spent_usd: 18.2, calls: 212 }),
    feature("review", "PR reviews", { set_usd: 30, usd: 30, usual_day_usd: 9.75, default_usd: 39, spent_usd: 27.4, calls: 96 }),
    feature("feedback", "PR follow-ups", { spent_usd: 2.15, calls: 18 }),
    feature("security_fix", "Security fix runs", { spent_usd: 0, calls: 0, usual_day_usd: 0.6 }),
    feature("app_map", "App map", { usual_day_usd: 2.5, spent_usd: 25.3, calls: 188, paused: true }),
    feature("alert", "Alerts", { spent_usd: 0.4, calls: 3 }),
    feature("log_analysis", "Log analysis", { spent_usd: 0.9, calls: 6, usual_day_usd: 0.8 }),
  ],
  exempt: [
    { feature: "chat", label: "Plan chat", spent_usd: 1.2 },
    { feature: "brain", label: "Chat", spent_usd: 6.4 },
    { feature: "agent_ask", label: "Team agent questions", spent_usd: 0.3 },
    { feature: "embedding", label: "Search embeddings", spent_usd: 0.05 },
  ],
};

const MAP: AppMapSettings = {
  rebuilds: { quiet_minutes: 30, every_hours: 3 },
  defaults: { quiet_minutes: 30, every_hours: 3 },
  week: { builds: 9, each_tokens: 342_000, total_tokens: 3_078_000 },
  recent: [
    { started: 1_765_390_000, ended: 1_765_390_900, state: "held", tokens: 110_000 },
    { started: 1_765_370_000, ended: 1_765_371_000, state: "ready", tokens: 395_000 },
    { started: 1_765_350_000, ended: 1_765_351_200, state: "ready", tokens: 0 },
  ],
  held: "App map reached its daily limit and its automatic work is paused until 00:00 UTC, when it starts again by itself. An admin can resume it or change the limit on Settings, Budget.",
  held_until: 1_765_411_200,
  pushes_waiting_since: 1_765_388_000,
  daily_limit: LIMITS.features[4],
  limits_href: "/settings/budget#daily-limits",
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** The page's other calls through the spend mock; the daily limits and the App map's settings here. */
async function mock(page: Page, limits: DailyLimits = LIMITS) {
  const calls: Call[] = [];
  await mockSpendApi(page, TODAY);
  let current = limits;
  let map = MAP;
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(/\/api\/(usage\/daily-limits|app-map\/settings|usage\/watch)(\?.*)?$/, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : null;
    calls.push({ method: req.method(), path, body });
    if (path === "/api/usage/watch") return route.fulfill({ status: 200, body: "" });
    if (path === "/api/app-map/settings") {
      if (req.method() === "PUT") map = { ...map, rebuilds: body as AppMapSettings["rebuilds"] };
      return json(route, map);
    }
    if (req.method() === "PUT") {
      const b = body as { team_usd: number | null; features: { feature: string; usd: number | null; off: boolean }[] };
      current = {
        ...current,
        team: { ...current.team, usd: b.team_usd },
        features: current.features.map((f) => {
          const n = b.features.find((x) => x.feature === f.feature)!;
          return { ...f, set_usd: n.usd, usd: n.usd ?? f.default_usd, off: n.off };
        }),
      };
    }
    return json(route, current);
  });
  return calls;
}

async function open(page: Page) {
  await page.goto("/settings/budget/");
  const section = page.getByTestId("daily-limits");
  await expect(section.getByRole("heading", { name: "Daily limits" })).toBeVisible();
  return section;
}

test("each feature and the whole team show today's use against their daily limit, with the default when none is set", async ({ page }) => {
  await mock(page);
  const s = await open(page);
  await expect(s).toContainText("starts again by itself at 7:00 PM EST (midnight UTC)");
  await expect(s).toContainText("about 4 times its usual day, and at least $25 a day");
  // The whole team: no limit yet, today's automatic work.
  await expect(s.getByTestId("daily-limit-team-today")).toHaveText("$61.85 of automatic work today");
  await expect(s.getByLabel("Whole team, dollars a day")).toHaveAttribute("placeholder", "No limit");
  // A feature on the default, and one with a limit the team set.
  await expect(s.getByTestId("daily-limit-run-today")).toHaveText("$18.20 of $45.60 today · the default (a usual day is $11.40)");
  await expect(s.getByLabel("Ticket runs, dollars a day")).toHaveAttribute("placeholder", "45.60 default");
  await expect(s.getByTestId("daily-limit-review-today")).toHaveText("$27.40 of $30 today · your limit");
  await expect(s.getByLabel("PR reviews, dollars a day")).toHaveValue("30");
  // The App map at its limit: paused until the day turns, and resumable.
  const map = s.getByTestId("daily-limit-app_map");
  await expect(map).toContainText("Paused until 7:00 PM EST");
  await expect(map.getByRole("button", { name: "Resume today" })).toBeVisible();
  await expect(s.getByRole("meter", { name: "App map today" })).toHaveAttribute("aria-valuetext", "$25.30 of $25");
  // Work a person asks for is never paused, and the page says so; the
  // limits on one run are linked, not repeated.
  const exempt = s.getByTestId("daily-limits-exempt");
  await expect(exempt).toContainText("Never paused: Plan chat, Chat, Team agent questions, Search embeddings.");
  await expect(exempt.getByRole("link", { name: "Limits on one run" })).toHaveAttribute("href", "#run-limits");
  await expect(s.getByTestId("daily-limit-chat")).toHaveCount(0);
});

test("an admin sets the team's limit, a feature's own and turns one off, in one save", async ({ page }) => {
  const calls = await mock(page);
  const s = await open(page);
  await s.getByLabel("Whole team, dollars a day").fill("150");
  await s.getByLabel("App map, dollars a day").fill("8");
  await s.getByLabel("PR reviews, dollars a day").fill("");
  await s.getByRole("switch", { name: "Security fix runs automatic work on" }).click();
  const bar = page.getByTestId("daily-limits-save");
  await expect(bar).toContainText("4 unsaved changes on the daily limits");
  await bar.getByRole("button", { name: "Save daily limits" }).click();
  await expect(page.getByText("Daily limits saved")).toBeVisible();
  const put = calls.find((c) => c.method === "PUT" && c.path === "/api/usage/daily-limits")!;
  expect(put.body!.team_usd).toBe(150);
  const sent = put.body!.features as { feature: string; usd: number | null; off: boolean }[];
  expect(sent.find((f) => f.feature === "app_map")).toEqual({ feature: "app_map", usd: 8, off: false });
  expect(sent.find((f) => f.feature === "review")).toEqual({ feature: "review", usd: null, off: false });
  expect(sent.find((f) => f.feature === "security_fix")).toEqual({ feature: "security_fix", usd: null, off: true });
  // What was saved shows: the team's limit with its meter, the App map on its own limit, the switch off.
  await expect(s.getByTestId("daily-limit-team-today")).toHaveText("$61.85 of automatic work today of $150");
  await expect(s.getByTestId("daily-limit-app_map-today")).toHaveText("$25.30 of $8 today · your limit");
  await expect(s.getByTestId("daily-limit-security_fix")).toContainText("Turned off: its automatic work doesn't start");
  await expect(bar).toHaveCount(0);
  // "Where tokens went" reads it again, so both say the same.
  expect(calls.filter((c) => c.path === "/api/usage/daily-limits").length).toBeGreaterThanOrEqual(2);
});

test("a limit that isn't an amount is never sent", async ({ page }) => {
  const calls = await mock(page);
  const s = await open(page);
  await s.getByLabel("Ticket runs, dollars a day").fill("-5");
  await expect(s.getByText("Enter dollars over 0, or leave it empty for the default.")).toBeVisible();
  const bar = page.getByTestId("daily-limits-save");
  await expect(bar).toContainText("Fix the daily limits marked in red first.");
  await bar.getByRole("button", { name: "Save daily limits" }).click();
  expect(calls.some((c) => c.method === "PUT")).toBe(false);
});

/** The banner the gateway adds for admins while a daily limit pauses work; counts how often it is read. */
async function dailyBanner(page: Page, message: string) {
  const read = { n: 0 };
  await page.route(/\/api\/banners$/, (route) => {
    read.n += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ banners: [{ id: "daily-limit-2026-12-10", message, type: "warning", dismissible: true, link_text: "Daily limits", link_url: "/settings/budget#daily-limits" }] }),
    });
  });
  return read;
}

test("a paused feature is resumed for today, and the banner says what is paused", async ({ page }) => {
  const calls = await mock(page);
  const read = await dailyBanner(page, "App map reached its daily limit, so its automatic work is paused until 00:00 UTC. Chat isn't paused.");
  const s = await open(page);
  const banner = page.getByTestId("site-banner");
  await expect(banner).toContainText("App map reached its daily limit, so its automatic work is paused until 00:00 UTC. Chat isn't paused.");
  const before = read.n;
  await s.getByTestId("daily-limit-app_map").getByRole("button", { name: "Resume today" }).click();
  await expect(page.getByText("App map resumed for today")).toBeVisible();
  expect(calls.find((c) => c.path === "/api/usage/watch")?.body).toEqual({ feature: "app_map", resume: true });
  // The banners are read again at once, so a lifted pause leaves no stale banner.
  await expect.poll(() => read.n).toBeGreaterThan(before);
});

test("the whole team at its limit pauses all automatic work, and says so", async ({ page }) => {
  await mock(page, { ...LIMITS, team: { usd: 60, spent_usd: 61.85, paused: true, resumed: false } });
  await dailyBanner(page, "The team's daily limit is reached, so automatic work is paused until 00:00 UTC. Chat isn't paused.");
  const s = await open(page);
  await expect(s.getByTestId("daily-limit-team")).toContainText("Paused until 7:00 PM EST");
  await expect(page.getByTestId("site-banner")).toContainText("The team's daily limit is reached");
});

test("the App map's settings: the tokens a rebuild uses, how often pushes rebuild it, and why it is held", async ({ page }) => {
  const calls = await mock(page);
  await page.goto("/app-map/?tab=settings");
  const tab = page.getByTestId("app-map-settings");
  await expect(tab.getByTestId("app-map-week-builds")).toHaveText("9");
  await expect(tab.getByTestId("app-map-each")).toHaveText("342K tokens");
  await expect(tab.getByTestId("app-map-week-total")).toHaveText("3.1M tokens");
  // A rebuild from before tokens were kept says so, never a zero.
  await expect(tab.getByRole("list", { name: "Recent rebuilds" })).toContainText("Not counted");
  await expect(tab.getByTestId("app-map-settings-held")).toContainText("App map reached its daily limit and");
  await expect(tab.getByTestId("app-map-daily-limit")).toContainText("100% of today's limit used, the default limit");
  // Dollars only on Settings, Budget.
  await expect(tab).not.toContainText("$");
  await expect(tab.getByRole("link", { name: /Settings, Budget/ })).toHaveAttribute("href", /\/settings\/budget\/?#daily-limits/);
  await modelUseShots(page, "app-map-settings");
  await tab.getByLabel("Quiet spell").fill("45");
  await tab.getByLabel("At most every").fill("6");
  await page.getByTestId("save-bar").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("App map settings saved")).toBeVisible();
  expect(calls.find((c) => c.method === "PUT" && c.path === "/api/app-map/settings")?.body).toEqual({ quiet_minutes: 45, every_hours: 6 });
  await tab.getByLabel("At most every").fill("0");
  await expect(tab.getByText("A whole number from 1 to 168.")).toBeVisible();
});

for (const [size, viewport] of [["1440", { width: 1440, height: 2600 }], ["390", { width: 390, height: 3600 }]] as const) {
  test(`pictures of the daily limits at ${size}`, async ({ page }) => {
    test.skip(!SHOTS, "DAILY_SHOTS_DIR not set");
    await page.setViewportSize(viewport);
    await mock(page);
    const s = await open(page);
    await expect(s.getByTestId("daily-limit-app_map")).toContainText("Paused");
    await s.getByLabel("App map, dollars a day").fill("8");
    await s.screenshot({ path: `${SHOTS}/daily-limits-${size}.png` });
    await page.screenshot({ path: `${SHOTS}/token-limit-page-${size}.png`, fullPage: true });
    await page.goto("/app-map/?tab=settings");
    await expect(page.getByTestId("app-map-week-builds")).toHaveText("9");
    await page.screenshot({ path: `${SHOTS}/app-map-settings-${size}.png`, fullPage: true });
  });
}

test("nothing on the Token limit page is wider than a 320 wide phone, daily limits and paused rows included", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 2400 });
  await mock(page);
  // Today, with paused features: each row carries Resume today and its Daily limit button.
  // The widest amounts a row can carry: every limit in the thousands, every row paused.
  const big = { ...MANY, features: MANY.features.map((f) => (f.daily_limit ? { ...f, daily_limit: { ...f.daily_limit, usd: 12_500.75, paused: true } } : f)) };
  await page.route(/\/api\/usage\/spend(\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(big) }));
  const s = await open(page);
  await expect(s.getByTestId("daily-limit-app_map")).toContainText("Paused");
  const where = page.getByTestId("where-tokens-went");
  await expect(where.getByRole("button", { name: "Resume today" }).first()).toBeVisible();
  // Wider than the screen anywhere: the page, or an element past its right edge.
  const wide = () =>
    page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const past = [...document.querySelectorAll("main *")].filter((n) => n.getBoundingClientRect().right > w + 0.5).map((n) => `${n.tagName} ${n.textContent?.slice(0, 40)}`);
      return [document.documentElement.scrollWidth - w, ...past.slice(0, 5)];
    });
  expect(await wide()).toEqual([0]);
  // Today, where every row carries its Daily limit button beside Resume today.
  await where.getByRole("combobox", { name: "Period" }).click();
  await page.getByRole("option", { name: "Today" }).click();
  await expect(where.getByRole("button", { name: /^Daily limit \$/ }).first()).toBeVisible();
  expect(await wide()).toEqual([0]);
  // With a limit being typed (the save bar up) too.
  await s.getByLabel("App map, dollars a day").fill("8");
  await expect(page.getByTestId("daily-limits-save")).toBeVisible();
  expect(await wide()).toEqual([0]);
});
