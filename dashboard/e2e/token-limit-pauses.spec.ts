import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// A run held by the team's monthly token limit starts again by itself: the run
// page says so in one line, with the time in the viewer's own zone and a link
// to the limit, and never asks a person to act. Admins hear about a limit
// before it runs out, at 80% and again at 95%, once each per month. Every API
// call is answered here.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const SHOT_PREFIX = process.env.E2E_SHOT_PREFIX || "after";

// The viewer is in New York: 00:00 UTC on Dec 1 is 7:00 PM on Nov 30 there.
test.use({ timezoneId: "America/New_York", locale: "en-US", colorScheme: "dark" });

const MONTH = "2026-11";
const RESUMES = "2026-12-01T00:00:00Z";
const RESUMES_LOCAL = "Mon, Nov 30, 7:00 PM EST";
const PROJECTED = "2026-11-27T19:00:00Z";
const PROJECTED_LOCAL = "Fri, Nov 27, 2:00 PM EST";

type Run = Record<string, unknown> & { run_id: string; status: string };

function run(over: Partial<Run> = {}): Run {
  return {
    run_id: "01RUNPAUSE",
    status: "needs_input",
    ticket_source: "github",
    ticket_id: "acme/bookstore-web#12",
    title: "Show the gift card balance at checkout",
    repo: "acme/bookstore-web",
    current_pass: "implement",
    tokens_in: 1200,
    tokens_out: 300,
    cost_usd: 0.4,
    duration_s: 95,
    created_at: "2026-11-27T15:00:00Z",
    updated_at: "2026-11-27T15:20:00Z",
    pass_history: [
      { pass: "triage", started_at: "2026-11-27T15:00:00Z" },
      { pass: "plan", started_at: "2026-11-27T15:02:00Z" },
      { pass: "implement", started_at: "2026-11-27T15:08:00Z" },
    ],
    progress_notes: [],
    questions: [],
    answers: [],
    ...over,
  };
}

const LIMIT_LINE = "Paused: this month's token limit is used up (40.3M of 40M). Resumes by itself on Tue, Dec 1, 00:00 UTC when the month turns, or as soon as an admin raises the limit.";
const ROOM_LINE = "Waiting for token room: this month's limit has 1.5M left and a run like this takes about 4M. Starts by itself on Tue, Dec 1, 00:00 UTC when the month turns, or as soon as an admin raises the limit.";

const LIMIT_PAUSE = { kind: "token_limit", limit: "new tokens", used: 40_300_000, max: 40_000_000, resumes_at: RESUMES, line: LIMIT_LINE, settings_path: "/settings/budget" };
const ROOM_PAUSE = { kind: "token_room", limit: "new tokens", used: 38_500_000, max: 40_000_000, room: 1_500_000, need: 4_000_000, resumes_at: RESUMES, line: ROOM_LINE, settings_path: "/settings/budget" };

const RUNS: Record<string, Run> = {
  "01RUNPAUSE": run({
    waiting_on: { action: LIMIT_LINE, detail: "", pause: LIMIT_PAUSE },
    // The runs list and the search carry the pause itself.
    pause: LIMIT_PAUSE,
  }),
  "01RUNROOM": run({
    run_id: "01RUNROOM",
    title: "Add a reading list export",
    ticket_id: "acme/bookstore-web#14",
    current_pass: "triage",
    pass_history: [{ pass: "triage", started_at: "2026-11-27T15:00:00Z" }],
    waiting_on: { action: ROOM_LINE, detail: "", pause: ROOM_PAUSE },
    pause: ROOM_PAUSE,
  }),
  "01RUNPERSON": run({
    run_id: "01RUNPERSON",
    title: "Fix the shelf sort order",
    ticket_id: "acme/bookstore-web#15",
    waiting_on: { action: "Review pull request #31", detail: "The reviewer asked for a second look at the sort key.", url: "https://github.com/acme/bookstore-web/pull/31" },
  }),
};

type Limit = { kind: string; max: number; used: number; warn_level?: number; projected_at?: string | null };

function usage(limits: Limit[], month = MONTH) {
  const used = limits[0]?.used ?? 0;
  return { month, total_tokens: used, tokens_in: used, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0, total_runs: 3, max_tokens: 0, limits };
}

const AT_80: Limit = { kind: "new_tokens", max: 40_000_000, used: 33_000_000, warn_level: 80, projected_at: PROJECTED };
const AT_95: Limit = { kind: "new_tokens", max: 40_000_000, used: 38_500_000, warn_level: 95, projected_at: PROJECTED };
const REACHED: Limit = { kind: "new_tokens", max: 40_000_000, used: 40_300_000, warn_level: 100 };
const UNDER: Limit = { kind: "new_tokens", max: 40_000_000, used: 9_000_000, warn_level: 0 };

interface Backend {
  role: string;
  usage: ReturnType<typeof usage>;
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { role: "admin", usage: usage([UNDER]), ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, db.usage);
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/bookstore-web", enabled: true, ticket_source: "github" }] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const runs = Object.values(RUNS)
        .filter((r) => String(r.title).toLowerCase().includes(q))
        .map((r) => ({ run_id: r.run_id, title: r.title, ticket_id: r.ticket_id, repo: r.repo, status: r.status, created_at: r.created_at, pause: r.pause ?? null }));
      return json(route, { q, runs, reviews: [], releases: [], plans: [] });
    }
    if (p === "/api/runs" && req.method() === "GET") return json(route, { runs: Object.values(RUNS), next: null });
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m) {
      const r = RUNS[decodeURIComponent(m[1])];
      if (!r) return json(route, { error: "No run with this id in the team.", code: "not_found" }, 404);
      const action = m[2];
      if (!action) return json(route, r);
      if (action === "openspec") return json(route, {});
      if (action === "traces") return json(route, { traces: [] });
      if (action === "agent-log") return json(route, { passes: [], live_events: [] });
      if (action === "asks") return json(route, { asks: [] });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

const openRun = (page: Page, id: string) => page.goto(`/runs/detail?id=${id}`);

async function shot(page: Page, name: string, fullPage = true) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${SHOT_PREFIX}-${name}.png`), fullPage });
}

test.describe("a run held by the token limit", () => {
  test("a paused run says when it resumes, in the viewer's zone, and needs no person", async ({ page }) => {
    await mockApi(page, { usage: usage([REACHED]) });
    await openRun(page, "01RUNPAUSE");
    const outcome = page.getByTestId("run-outcome");
    await expect(outcome).toHaveAttribute("data-tone", "info");
    await expect(page.getByTestId("run-pause-line")).toHaveText(
      `Paused: this month's token limit is used up (40.3M of 40M). Resumes by itself on ${RESUMES_LOCAL} when the month turns, or as soon as an admin raises the limit.`,
    );
    await expect(outcome.getByTestId("run-who")).toHaveText("Resumes by itself");
    await expect(page.getByText("Needs a person")).toHaveCount(0);
    await expect(page.getByText("Needs your answer")).toHaveCount(0);
    await expect(page.getByText("Waiting on you")).toHaveCount(0);
    await expect(page.getByText("Waiting on a person")).toHaveCount(0);
    // The gateway's UTC wording is the fallback only; the page shows the viewer's zone.
    await expect(page.getByText(/00:00 UTC/)).toHaveCount(0);
    // The status badge in the header.
    await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
    // No Retry: it starts again by itself.
    await expect(outcome.getByRole("button", { name: "Retry" })).toHaveCount(0);
    const link = page.getByTestId("run-pause-settings");
    await expect(link).toHaveText("Token limit settings");
    await expect(link).toHaveAttribute("href", /\/settings\/budget\/?$/);
    // The full sentence is said once, in the box; the last step says only what holds it.
    await expect(page.getByText(/Resumes by itself on/)).toHaveCount(1);
    const last = page.locator('[data-testid="run-step"][data-pass="end"]');
    await expect(last).toContainText("Paused by the token limit");
    await expect(last).toContainText("Waiting");
    await expect(last).not.toContainText("this month's token limit");
  });

  test("a run waiting for token room says how much is left and what it needs", async ({ page }) => {
    await mockApi(page, { usage: usage([AT_95]) });
    await openRun(page, "01RUNROOM");
    await expect(page.getByTestId("run-pause-line")).toHaveText(
      `Waiting for token room: this month's limit has 1.5M left and a run like this takes about 4M. Starts by itself on ${RESUMES_LOCAL} when the month turns, or as soon as an admin raises the limit.`,
    );
    await expect(page.getByTestId("run-outcome").getByTestId("run-who")).toHaveText("Resumes by itself");
    await expect(page.getByText("Waiting for token room", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Needs a person")).toHaveCount(0);
    await expect(page.getByTestId("run-pause-settings")).toBeVisible();
  });

  test("a run waiting on a person still says so", async ({ page }) => {
    await mockApi(page);
    await openRun(page, "01RUNPERSON");
    const outcome = page.getByTestId("run-outcome");
    await expect(outcome).toContainText("Review pull request #31");
    await expect(outcome.getByTestId("run-who")).toHaveText("Needs a person");
    await expect(page.getByTestId("run-pause-line")).toHaveCount(0);
  });
});

test.describe("a paused run in the runs list and the palette", () => {
  test("the runs list says when a paused run resumes, never that it needs an answer", async ({ page }) => {
    await mockApi(page, { usage: usage([REACHED]) });
    await page.goto("/");
    const row = (title: string) => page.getByTestId("run-row").filter({ hasText: title });
    await expect(row("Show the gift card balance at checkout")).toContainText(`Paused, resumes ${RESUMES_LOCAL}`);
    await expect(row("Show the gift card balance at checkout")).not.toContainText("Needs your answer");
    await expect(row("Add a reading list export")).toContainText(`Waiting for token room, starts ${RESUMES_LOCAL}`);
    // A run waiting on a person keeps its own words.
    await expect(row("Fix the shelf sort order")).not.toContainText("Paused");
  });

  test("the command palette says the same", async ({ page }) => {
    await mockApi(page, { usage: usage([REACHED]) });
    await page.goto("/");
    await expect(page.getByTestId("run-row").first()).toBeVisible();
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Search and commands" });
    await palette.getByRole("combobox").fill("gift card");
    const hit = palette.getByRole("group", { name: "Runs" }).getByRole("option", { name: /Show the gift card balance/ });
    await expect(hit).toContainText(`Paused, resumes ${RESUMES_LOCAL}`);
    await expect(hit).not.toContainText("Needs your answer");
  });
});

test.describe("warning admins before the limit runs out", () => {
  test("80%, then 95%: each shows the projected date, dismisses, and stays dismissed that month", async ({ page }) => {
    const db = await mockApi(page, { usage: usage([AT_80]) });
    await openRun(page, "01RUNPERSON");
    const warn = page.getByTestId("token-limit-warn-banner");
    await expect(warn).toContainText("80% of this month's limit on new tokens is used: 33M of 40M");
    await expect(warn.getByTestId("token-limit-projected")).toHaveText(`At this pace it runs out on ${PROJECTED_LOCAL}. `);
    await expect(warn.getByRole("link", { name: "Raise the limit" })).toHaveAttribute("href", /\/settings\/budget\/?$/);
    await warn.getByRole("button", { name: "Dismiss this message" }).click();
    await expect(warn).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("run-outcome")).toBeVisible();
    await expect(page.getByTestId("token-limit-warn-banner")).toHaveCount(0);

    // 95% is a new level: it shows again, louder.
    db.usage = usage([AT_95]);
    await page.reload();
    await expect(warn).toContainText("This month's limit on new tokens is almost used up: 38.5M of 40M");
    await expect(warn).toContainText(`At this pace it runs out on ${PROJECTED_LOCAL}.`);
    await warn.getByRole("button", { name: "Dismiss this message" }).click();
    await page.reload();
    await expect(page.getByTestId("run-outcome")).toBeVisible();
    await expect(page.getByTestId("token-limit-warn-banner")).toHaveCount(0);

    // A new month: the 80% warning is news again.
    db.usage = usage([{ ...AT_80, projected_at: null }], "2026-12");
    await page.reload();
    await expect(warn).toContainText("80% of this month's limit on new tokens is used");
    await expect(warn.getByTestId("token-limit-projected")).toHaveCount(0);
  });

  test("members don't get the warning", async ({ page }) => {
    await mockApi(page, { role: "member", usage: usage([AT_95]) });
    await openRun(page, "01RUNPERSON");
    await expect(page.getByTestId("run-outcome")).toBeVisible();
    await expect(page.getByTestId("token-limit-warn-banner")).toHaveCount(0);
  });

  test("a reached limit keeps its own banner, which says paused runs resume by themselves", async ({ page }) => {
    await mockApi(page, { usage: usage([REACHED]) });
    await openRun(page, "01RUNPAUSE");
    const reached = page.getByTestId("token-limit-banner");
    await expect(reached).toContainText("This month's limit on new tokens is used up, so new runs are paused");
    await expect(reached).toContainText("Raise the limit to keep runs going.");
    await expect(reached).toContainText("Paused runs resume by themselves as soon as it is raised, or on Dec 1.");
    await expect(page.getByTestId("token-limit-warn-banner")).toHaveCount(0);
  });
});

// The screenshots for review: the paused run and the 95% banner, at desktop
// and phone widths. Only pictures, so the same test runs on main for a before.
test.describe("screens", () => {
  for (const width of [1440, 390]) {
    test(`paused run and warning banner at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      const db = await mockApi(page, { usage: usage([REACHED]) });
      await openRun(page, "01RUNPAUSE");
      await expect(page.getByTestId("run-outcome")).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, `run-${width}-dark`);
      // A run waiting for room while the limit is at 95%.
      db.usage = usage([AT_95]);
      await openRun(page, "01RUNROOM");
      await expect(page.getByTestId("run-outcome")).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, `banner-${width}-dark`, false);
    });
  }
});
