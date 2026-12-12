import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { learningFixture } from "./wide-data/learning";

// The strategy board on the Learning page: each agent's strategies with the
// budget factor they earned, their value per dollar, settled and provisional
// results, and why they moved; the admin controls to retire and bring back a
// strategy and to lift the hold the independent check put on every budget.
// Every API call is answered here. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const row = (key: string, label: string, over: Record<string, unknown> = {}) => ({
  key,
  label,
  proposed: false,
  retired: false,
  pinned: false,
  factor: 1,
  per_dollar: 0.6,
  spread: 0.1,
  settled: 20,
  provisional: 2,
  tries: 24,
  dollars: 40,
  under_sampled: false,
  why: "",
  ...over,
});

function board(over: Record<string, unknown> = {}) {
  return {
    agents: [
      {
        agent: "coder",
        frozen: false,
        strategies: [
          row("standard", "Standard", { factor: 0.62, per_dollar: 0.31, why: "Retired nothing; 0.31 value per dollar against 0.52 for the best." }),
          row("smallest_change", "Smallest change", { factor: 1.8, per_dollar: 0.74, settled: 31, provisional: 4, why: "The best value per dollar on small tickets." }),
          row("model_lighter", "Lighter model", { model: "claude-sonnet-5-5", per_dollar: 0.9, settled: 14 }),
          row("model_stronger", "Stronger model", { model: "claude-opus-5-5", per_dollar: 0.3, settled: 12 }),
          row("read_first", "Read first", { retired: true, factor: 0.5, per_dollar: 0.12, retire_change: "01HZZZZZZZZZZZZZZZZZZZZZZZ", why: "0.12 value per dollar over 14 results, against 0.74 for `smallest_change`; 97% sure it is worse" }),
        ],
      },
      {
        agent: "reviewer",
        frozen: false,
        strategies: [row("standard", "Standard", { factor: 1.2 }), row("focused", "Focused", { under_sampled: true, per_dollar: null, settled: 2, provisional: 0, tries: 3 })],
      },
      { agent: "planner", frozen: false, strategies: [row("standard", "Standard"), row("fewest_tasks", "Fewest tasks", { under_sampled: true, per_dollar: null, settled: 0, provisional: 0, tries: 0 })] },
      { agent: "plan_chat", frozen: false, strategies: [row("standard", "Standard", { per_dollar: null, settled: 0, provisional: 0 })] },
      { agent: "feedback", frozen: false, strategies: [row("standard", "Standard")] },
      { agent: "alert_fix", frozen: false, strategies: [row("standard", "Standard")] },
      { agent: "security_fix", frozen: false, strategies: [row("standard", "Standard")] },
    ],
    frozen: false,
    freeze: { change: "", reason: "" },
    can_manage: true,
    check: {
      judged: 12,
      checked: 12,
      disagreed: 1,
      outranked: 2,
      contradicted: 0,
      rate: 0.08,
      tolerance: 0.25,
      sample_share: 0.1,
      judge: { enabled: true, daily_usd: 2, spent_today_usd: 0.4, line: "Judged by a separate Claude model in a clean context." },
    },
    attempts: { off: false, supported: false, lighter: { settled: 14, per_dollar: 0.9 }, stronger: { settled: 12, per_dollar: 0.3 }, line: "Two attempts: on when the record supports it. Last pairs: ABC-12 kept #41; ABC-9 one stopped, the other went on.", last: [] },
    rescore: { done: true, changed: 218 },
    proposals: [],
    ranges: { min_factor: 0.5, max_factor: 2 },
    ...over,
  };
}

interface Backend {
  board: ReturnType<typeof board> | null;
  calls: { method: string; path: string; body: unknown }[];
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { board: board(), calls: [], ...init };
  const setting = { judge: { enabled: true, daily_usd: 2 }, attempts_off: false };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = req.postData() ? JSON.parse(req.postData() as string) : null;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-person", email: "person@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/learning" && method === "GET") {
      return json(route, learningFixture({ repo: "acme/web", repo2: "acme/api", text: "x", file: "src/a.ts", canManage: true, empty: true, reverted: new Set(), pinned: "", weights: {} }));
    }
    if (p === "/api/learning/strategies" && method === "GET") {
      db.calls.push({ method, path: p, body });
      if (!db.board) return json(route, { error: "Not found" }, 404);
      return json(route, db.board);
    }
    if (p === "/api/settings/judge" && method === "PUT") {
      db.calls.push({ method, path: p, body });
      setting.judge = { ...setting.judge, ...body };
      if (db.board) {
        const b = JSON.parse(JSON.stringify(db.board));
        const line = setting.judge.enabled ? "Judged by a separate Claude model in a clean context." : "The judge is off for this team: results are checked from what people and CI did alone.";
        b.check.judge = { ...setting.judge, spent_today_usd: 0.4, line };
        db.board = b;
      }
      return json(route, setting.judge);
    }
    if (p === "/api/settings/two-attempts" && method === "PUT") {
      db.calls.push({ method, path: p, body });
      setting.attempts_off = body.off;
      if (db.board) {
        const b = JSON.parse(JSON.stringify(db.board));
        b.attempts.off = body.off;
        db.board = b;
      }
      return json(route, { off: body.off });
    }
    if (p.startsWith("/api/learning/strategies/") && method === "POST") {
      db.calls.push({ method, path: p, body });
      if (db.board) {
        const b = JSON.parse(JSON.stringify(db.board));
        if (p.endsWith("/retire")) {
          const a = b.agents.find((x: { agent: string }) => x.agent === body.agent);
          const s = a.strategies.find((x: { key: string }) => x.key === body.strategy);
          s.retired = true;
        }
        if (p.endsWith("/restore")) {
          const a = b.agents.find((x: { agent: string }) => x.agent === body.agent);
          const s = a.strategies.find((x: { key: string }) => x.key === body.strategy);
          s.retired = false;
        }
        if (p.endsWith("/unfreeze")) b.frozen = false;
        db.board = b;
      }
      return json(route, { retired: true, restored: true, unfrozen: true });
    }
    if (p.startsWith("/api/learning/")) return json(route, { error: "Not mocked" }, 404);
    return json(route, { error: "Not mocked" }, 404);
  });
  return db;
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}

test("shows every agent's strategies with their budget, value per dollar and results", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning?view=details&section=strategies");
  const b = page.getByTestId("strategy-board");
  await expect(b).toBeVisible();
  for (const name of ["Coding agent", "Reviewer", "Planner", "Plan chat", "Follow-up work", "Alert and log fixes", "Security fixes"]) {
    await expect(b.getByRole("heading", { name })).toBeVisible();
  }
  await expect(page.getByTestId("factor-coder-smallest_change")).toHaveText("1.8x");
  await expect(page.getByTestId("factor-coder-standard")).toHaveText("0.62x");
  const best = page.getByTestId("strategy-coder-smallest_change");
  await expect(best).toContainText("0.74 per $1");
  await expect(best).toContainText("31 settled, 4 provisional");
  await expect(best).toContainText("The best value per dollar on small tickets.");
  await expect(best).toHaveAttribute("data-state", "Earning more");
  await expect(page.getByTestId("strategy-coder-standard")).toHaveAttribute("data-state", "Earning less");
  await expect(page.getByTestId("strategy-coder-read_first")).toHaveAttribute("data-state", "Retired");
  await expect(page.getByTestId("strategy-reviewer-focused")).toContainText("no results yet");
  await expect(page.getByTestId("strategy-reviewer-focused")).toHaveAttribute("data-state", "Trying");
  await expect(page.getByTestId("strategy-check")).toContainText("12 checked, 1 disagreed");
  await noSideways(page);
});

test("the board shows the model each strategy runs on, and the step's own route for the rest", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByTestId("model-coder-model_lighter")).toHaveText("claude-sonnet-5-5");
  await expect(page.getByTestId("model-coder-model_stronger")).toHaveText("claude-opus-5-5");
  await expect(page.getByTestId("model-coder-standard")).toHaveText("The step's own route");
  await expect(page.getByTestId("strategy-coder-model_lighter")).toContainText("Lighter model");
  await noSideways(page);
});

test("the judge is described plainly and an admin turns it off and sets its budget", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/learning?view=details&section=strategies");
  const j = page.getByTestId("judge-setting");
  await expect(j).toContainText("Judged by a separate Claude model in a clean context.");
  await expect(j).toContainText("$2.00 a day; $0.40 used today");
  await expect(j).toContainText("2 of its \"no\" answers were outranked");
  await j.getByRole("button", { name: "Turn the judge off" }).click();
  await expect(page.getByTestId("judge-setting")).toHaveAttribute("data-enabled", "no");
  await expect(page.getByTestId("judge-setting")).toContainText("checked from what people and CI did alone");
  expect(db.calls.find((c) => c.path === "/api/settings/judge")).toMatchObject({ method: "PUT", body: { enabled: false } });
  await page.getByLabel("Daily budget in dollars").fill("5");
  await page.getByRole("button", { name: "Save budget" }).click();
  expect(db.calls.filter((c) => c.path === "/api/settings/judge")[1]).toMatchObject({ body: { daily_usd: 5 } });
});

test("two cheap attempts say they are not used without evidence, and an admin can switch them off", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/learning?view=details&section=strategies");
  const a = page.getByTestId("attempts-setting");
  await expect(a).toContainText("not used yet");
  await expect(page.getByTestId("attempts-line")).toContainText("Two attempts: on when the record supports it. Last pairs: ABC-12 kept #41");
  await a.getByRole("button", { name: "Turn two attempts off" }).click();
  await expect(page.getByTestId("attempts-setting")).toHaveAttribute("data-off", "yes");
  await expect(page.getByTestId("attempts-setting")).toContainText("turned off by an admin");
  expect(db.calls.find((c) => c.path === "/api/settings/two-attempts")).toMatchObject({ body: { off: true } });
});

test("a member sees the judge and attempts lines without the controls", async ({ page }) => {
  await mockApi(page, { board: board({ can_manage: false }) });
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByTestId("judge-setting")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn the judge off" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Turn two attempts off" })).toHaveCount(0);
});

test("an admin retires a strategy and brings it back, each after asking", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/learning?view=details&section=strategies");
  const s = page.getByTestId("strategy-coder-standard");
  await s.getByRole("button", { name: "Retire" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Retire Standard?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  expect(db.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  await s.getByRole("button", { name: "Retire" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Retire" }).click();
  await expect(page.getByTestId("strategy-coder-standard")).toHaveAttribute("data-state", "Retired");
  expect(db.calls.find((c) => c.method === "POST")).toMatchObject({ path: "/api/learning/strategies/retire", body: { agent: "coder", strategy: "standard" } });
  const back = page.getByTestId("strategy-coder-read_first");
  await back.getByRole("button", { name: "Restore" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Bring back" }).click();
  await expect(page.getByTestId("strategy-coder-read_first")).not.toHaveAttribute("data-state", "Retired");
});

test("a hold on every budget says why and an admin lifts it", async ({ page }) => {
  const db = await mockApi(page, {
    board: board({ frozen: true, freeze: { change: "01HZ", reason: "9 of 24 independently checked results disagreed with the credit" } }),
  });
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByTestId("strategy-board")).toHaveAttribute("data-frozen", "yes");
  await expect(page.getByText("Every budget is held at 1x")).toBeVisible();
  await expect(page.getByText("9 of 24 independently checked results disagreed")).toBeVisible();
  await page.getByRole("button", { name: "Lift the hold" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Lift the hold" }).click();
  await expect(page.getByTestId("strategy-board")).toHaveAttribute("data-frozen", "no");
  expect(db.calls.some((c) => c.path === "/api/learning/strategies/unfreeze")).toBe(true);
});

test("a member sees the board without the controls, and a gateway without it shows nothing", async ({ page }) => {
  await mockApi(page, { board: board({ can_manage: false }) });
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByTestId("strategy-board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retire" })).toHaveCount(0);
});

test("a gateway from before the board shows no board", async ({ page }) => {
  await mockApi(page, { board: null });
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByRole("heading", { level: 1, name: "Learning" })).toBeVisible();
  await expect(page.getByTestId("strategy-board")).toHaveCount(0);
});

test("the history is being scored again: budgets wait and the page says so", async ({ page }) => {
  await mockApi(page, { board: board({ rescore: { done: false, changed: 120, left: 98 } }) });
  await page.goto("/learning?view=details&section=strategies");
  await expect(page.getByText("Scoring the history again")).toBeVisible();
  await expect(page.getByText("120 past results re-scored so far")).toBeVisible();
});

for (const [width, height, name] of [
  [1280, 1000, "desktop"],
  [390, 844, "phone"],
] as const) {
  test(`the board fits at ${name} width`, async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width, height });
    await page.goto("/learning?view=details&section=strategies");
    const b = page.getByTestId("strategy-board");
    await expect(b).toBeVisible();
    await noSideways(page);
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await b.screenshot({ path: path.join(SHOTS_DIR, `strategies-${name}.png`) });
  });
}
