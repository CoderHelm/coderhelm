import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Taking a cloud run over on its page: the terminal of its machine, what the
// holder types, who else sees what, and giving it back.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();
const now = () => Math.floor(Date.now() / 1000);
const E = "\u001b[";

const RUN = {
  run_id: "01RUNK", status: "running", ticket_source: "jira", ticket_id: "FERN-42",
  title: "Keep the basket when a customer signs in", repo: "fernway/shop", current_pass: "implement",
  tokens_in: 1200, tokens_out: 300, duration_s: 900, created_at: iso(30), updated_at: iso(1),
  pass_history: [{ pass: "implement", started_at: iso(28) }], progress_notes: [], questions: [], answers: [],
};
const FREE = {
  possible: true, may_take: true, may_end: false, active: false, stage: "stopping", by: "", yours: false, since: 0, ends_at: 0,
  stops_in_secs: null as number | null, minutes: 0, problem: "", patch: false, commit: "", files: 0, branch: "coderhelm/fern-42",
  limits: { warn_min: 10, stop_min: 15, max_min: 120 },
};
type Hold = typeof FREE;
const HELD: Hold = { ...FREE, may_take: false, may_end: true, active: true, stage: "held", by: "Dana Ortiz", yours: true, since: now() - 700, ends_at: now() + 6500, minutes: 12 };
const SCREEN = `${E}32mfernway/shop${E}0m (coderhelm/fern-42) $ npm test -- basket\r\n ${E}32m✓${E}0m keeps the basket on sign in\r\n ${E}31m✗${E}0m merges two baskets\r\n${E}32mfernway/shop${E}0m (coderhelm/fern-42) $ `;

interface Backend { hold: Hold; screens: string[]; typed: { id: string; text: string }[]; asked: { hold?: string; screen_at?: number }[]; gave: string[]; failTyping: number }
const event = (type: string, data: unknown = {}) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const screenEvent = (text: string, at = 0, over = {}) => event("screen", { hold: "h1", text, at, fresh: true, again: false, ...over });

async function mockApi(page: Page, db: Backend) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/shop", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/agents/approvals") return json(route, { approvals: [], can: { approve: false, always: false } });
    if (p === "/api/runs/terminal/token") return json(route, { token: "t" });
    if (p === "/api/runs/terminal/stream") {
      db.asked.push(req.postDataJSON());
      const answer = db.screens.shift();
      if (answer === undefined) return; // open, and nothing new yet
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: answer });
    }
    const m = p.match(/^\/api\/runs\/01RUNK(?:\/(.+))?$/);
    if (m) {
      if (!m[1]) return json(route, RUN);
      if (m[1] === "terminal") return json(route, { pieces: [], cursor: "", more: false, working: true, kept_days: 30 });
      if (m[1] === "takeover") {
        if (req.method() === "POST") db.hold = { ...HELD, stage: "stopping", since: 0, minutes: 0 };
        return json(route, db.hold);
      }
      if (m[1] === "takeover/input") {
        if (db.failTyping-- > 0) return json(route, { error: "Try again." }, 500);
        db.typed.push(req.postDataJSON());
        return route.fulfill({ status: 204 });
      }
      if (m[1] === "giveback") {
        db.gave.push(req.postDataJSON().note);
        db.hold = { ...db.hold, stage: "saving" };
        return json(route, db.hold);
      }
      if (m[1] === "takeover/patch") return json(route, { patch: "diff --git a/x b/x\n" });
      if (m[1] === "activity") return json(route, { entries: [], earlier: null, total: 0 });
      if (m[1] === "traces") return json(route, { traces: [] });
      if (m[1] === "agent-log") return json(route, { passes: [], live_events: [] });
      if (m[1] === "outputs") return json(route, { outputs: [] });
      if (m[1] === "openspec") return json(route, {});
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

const world = (over: Partial<Backend> = {}): Backend => ({ hold: FREE, screens: [], typed: [], asked: [], gave: [], failTyping: 0, ...over });
const open = (page: Page) => page.goto("/runs/detail?id=01RUNK&tab=terminal");
const screen = (page: Page) => page.getByTestId("held-terminal-screen").locator(".xterm-rows");
const typedText = (db: Backend) => db.typed.map((t) => t.text).join("");
async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}

test.describe("taking a cloud run over", () => {
  test("it says what happens, then stops the agent first", async ({ page }) => {
    const db = world();
    await mockApi(page, db);
    await open(page);
    await shot(page, "takeover-offer");
    await page.getByRole("button", { name: "Take over" }).click();
    const dialog = page.getByTestId("confirm-dialog");
    await expect(dialog).toContainText("fresh machine with the run's branch checked out");
    await dialog.getByRole("button", { name: "Take over" }).click();
    await expect(page.getByTestId("takeover")).toContainText("CoderHelm finishes its current step first.");
  });

  test("the holder types, and each key is sent once and in order", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const db = world({ hold: HELD, screens: [screenEvent(SCREEN)], failTyping: 1 });
    await mockApi(page, db);
    await open(page);
    await expect(screen(page)).toContainText("merges two baskets");
    await page.getByTestId("held-terminal-screen").click();
    await page.keyboard.type("git status");
    await page.keyboard.press("Enter");
    await expect.poll(() => typedText(db)).toBe("git status\r");
    expect(new Set(db.typed.map((t) => t.id)).size).toBe(db.typed.length);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, "takeover-held-1440");
  });

  test("a dropped stream goes on from its place and draws the last line once", async ({ page }) => {
    const db = world({ hold: HELD, screens: [screenEvent("one\r\n$ np", 5) + event("again"), screenEvent("$ npm", 5, { fresh: false, again: true })] });
    await mockApi(page, db);
    await open(page);
    await expect(screen(page)).toContainText("$ npm");
    await expect(screen(page)).not.toContainText("$ np$");
    expect(db.asked[1]).toMatchObject({ hold: "h1", screen_at: 5 });
  });

  test("everyone else watches and can't type", async ({ page }) => {
    const db = world({ hold: { ...HELD, yours: false, may_end: false }, screens: [screenEvent(SCREEN)] });
    await mockApi(page, db);
    await open(page);
    await expect(page.getByTestId("takeover")).toContainText("Dana Ortiz has this run");
    await expect(page.getByTestId("run-outcome")).toContainText("Dana Ortiz has this run");
    await expect(page.getByText("CoderHelm is working on this")).toHaveCount(0);
    await expect(page.getByTestId("run-terminal-empty")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Give it back" })).toHaveCount(0);
    await expect(screen(page)).toContainText("merges two baskets");
    await page.getByTestId("held-terminal-screen").click();
    await page.keyboard.type("ls");
    await page.waitForTimeout(500);
    expect(db.typed).toHaveLength(0);
    await shot(page, "takeover-watching");
  });

  test("giving it back takes a note", async ({ page }) => {
    const db = world({ hold: HELD, screens: [screenEvent(SCREEN)] });
    await mockApi(page, db);
    await open(page);
    await page.getByRole("button", { name: "Give it back" }).click();
    await page.getByLabel("Note for CoderHelm (optional)").fill("Merge baskets by product.");
    await shot(page, "takeover-give-back");
    await page.getByTestId("give-back").getByRole("button", { name: "Give it back" }).click();
    await expect(page.getByTestId("takeover")).toContainText("Saving the changes");
    expect(db.gave).toEqual(["Merge baskets by product."]);
    await expect(page.getByTestId("held-terminal")).toHaveCount(0);
  });

  test("it warns before it saves and gives back, and fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const db = world({ hold: { ...HELD, stops_in_secs: 290 }, screens: [screenEvent(SCREEN)] });
    await mockApi(page, db);
    await open(page);
    await expect(page.getByTestId("takeover")).toContainText("Saved and given back in 4:");
    await expect(screen(page)).toContainText("merges two baskets");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    await shot(page, "takeover-phone");
    db.typed.length = 0;
    await page.getByRole("button", { name: "I'm still here" }).click();
    await expect.poll(() => db.typed.length).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Control C" }).click();
    await expect.poll(() => typedText(db)).toContain("\u0003");
  });

  test("changes that couldn't be saved can be downloaded", async ({ page }) => {
    const db = world({ hold: { ...FREE, problem: "Someone else pushed to the branch meanwhile. They are kept as a patch to download.", patch: true } });
    await mockApi(page, db);
    await open(page);
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download the changes" }).click();
    expect((await file).suggestedFilename()).toBe("01RUNK.patch");
    await shot(page, "takeover-not-saved");
  });

  test("a team without it sees nothing of it", async ({ page }) => {
    await mockApi(page, world({ hold: { ...FREE, possible: false, may_take: false } }));
    await open(page);
    await expect(page.getByTestId("run-terminal-empty")).toBeVisible();
    await expect(page.getByTestId("takeover")).toHaveCount(0);
  });
});
