import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The Terminal tab of a cloud run: every command and what it printed, read a
// page at a time and then streamed while the run works. A dropped stream
// connects again from the last piece, and no piece shows twice.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();

type Piece = { id: string; kind: string; command: string; text: string; exit?: number };
const id = (n: number) => `${1_790_000_000_000 + n * 1000}-000001-00aa`;
const E = "\u001b[";

const RUN = {
  run_id: "01RUNT",
  status: "completed",
  ticket_source: "jira",
  ticket_id: "FERN-42",
  title: "Keep the basket when a customer signs in",
  repo: "fernway/shop",
  current_pass: "pr",
  tokens_in: 1200,
  tokens_out: 300,
  duration_s: 900,
  created_at: iso(30),
  updated_at: iso(5),
  pass_history: [{ pass: "implement", started_at: iso(28) }],
  progress_notes: [],
  questions: [],
  answers: [],
};

const PIECES: Piece[] = [
  { id: id(1), kind: "start", command: "a", text: "npm ci" },
  { id: id(2), kind: "out", command: "a", text: "added 212 packages in 9s\n" },
  { id: id(3), kind: "end", command: "a", text: "", exit: 0 },
  { id: id(4), kind: "start", command: "b", text: "npm test -- basket" },
  { id: id(5), kind: "out", command: "b", text: `\n${E}1m RUN ${E}0m basket.test.ts\n ${E}32m✓${E}0m keeps the basket on sign in\n ${E}31m✗${E}0m merges two baskets\n   ${E}31mExpected 3 items, received 2${E}0m\n` },
  { id: id(6), kind: "end", command: "b", text: "", exit: 1 },
];
const FIXED: Piece[] = [
  { id: id(7), kind: "start", command: "c", text: "npm test -- basket" },
  { id: id(8), kind: "out", command: "c", text: ` ${E}32m✓${E}0m keeps the basket on sign in\n ${E}32m✓${E}0m merges two baskets\n\n ${E}1mTests${E}0m  ${E}32m2 passed${E}0m\n` },
  { id: id(9), kind: "end", command: "c", text: "", exit: 0 },
];

interface Backend {
  status: string;
  updated?: string;
  pieces: Piece[];
  /** What each stream answers, in order: its events, as sent. The last one repeats. */
  streams: string[];
  asked: { after?: string }[];
  /** A server from before terminals: it has none of their routes. */
  old?: boolean;
  /** The first output waits for the empty terminal to be on the page. */
  late?: boolean;
}

const event = (type: string, data: unknown = {}) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const sends = (pieces: Piece[], then = "") => event("pieces", { pieces, cursor: pieces[pieces.length - 1].id }) + then;

async function mockApi(page: Page, db: Backend) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/shop", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/agents/approvals") return json(route, { approvals: [], can: { approve: false, always: false } });
    if (db.old && /\/terminal(\/|$)/.test(p)) return json(route, { error: "Not found" }, 404);
    if (p === "/api/runs/terminal/token") return json(route, { token: "t" });
    if (p === "/api/runs/terminal/stream") {
      const body = route.request().postDataJSON() as { after?: string };
      db.asked.push(body);
      const answer = db.streams.length > 1 ? db.streams.shift()! : db.streams[0];
      if (answer === "hold") return; // open, and nothing new yet
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: answer });
    }
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m && decodeURIComponent(m[1]) === RUN.run_id) {
      if (!m[2]) return json(route, { ...RUN, status: db.status, updated_at: db.updated ?? RUN.updated_at });
      if (m[2] === "terminal") {
        const after = url.searchParams.get("after") ?? "";
        const left = db.pieces.filter((x) => x.id > after);
        if (db.late && !after) await page.locator(".xterm-rows").waitFor({ state: "attached" });
        const pieces = left.slice(0, 4);
        return json(route, { pieces, cursor: pieces.at(-1)?.id ?? after, more: left.length > 4, working: db.status === "running", kept_days: 30 });
      }
      if (m[2] === "activity") return json(route, { entries: [], earlier: null, total: 0 });
      if (m[2] === "openspec") return json(route, {});
      if (m[2] === "traces") return json(route, { traces: [] });
      if (m[2] === "agent-log") return json(route, { passes: [], live_events: [] });
      if (m[2] === "outputs") return json(route, { outputs: [] });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

const world = (over: Partial<Backend> = {}): Backend => ({ status: "completed", pieces: [...PIECES], streams: ["hold"], asked: [], ...over });
const open = (page: Page) => page.goto("/runs/detail?id=01RUNT&tab=terminal");
const screen = (page: Page) => page.getByTestId("run-terminal-screen").locator(".xterm-rows");

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}

test.describe("a cloud run's Terminal tab", () => {
  test("a finished run shows every command, its output and how it ended", async ({ page }) => {
    await mockApi(page, world({ pieces: [...PIECES, ...FIXED] }));
    await open(page);
    await expect(screen(page)).toContainText("$ npm ci");
    await expect(screen(page)).toContainText("Failed with exit code 1.");
    await expect(screen(page)).toContainText("2 passed");
    // As tall as what was printed: the last line ends the box.
    const [box, last] = await Promise.all([
      page.getByTestId("run-terminal-screen").boundingBox(),
      screen(page).locator("> div", { hasText: "Done." }).last().boundingBox(),
    ]);
    expect(Math.abs(box!.y + box!.height - (last!.y + last!.height))).toBeLessThan(12);
    await expect(page.getByTestId("run-terminal-state")).toHaveText("What its commands printed, kept for 30 days.");
    await shot(page, "run-terminal-finished");
  });

  for (const width of [1280, 390]) {
    test(`output that comes after the empty terminal keeps its lines whole at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockApi(page, world({ late: true }));
      await open(page);
      await expect(screen(page)).toContainText("Failed with exit code 1.");
      const lines = await screen(page).locator("> div").allTextContents();
      expect(lines.map((l) => l.trim())).toEqual(expect.arrayContaining(["$ npm ci", "added 212 packages in 9s", "$ npm test -- basket", "Expected 3 items, received 2"]));
    });
  }

  test("copying gives plain text, and find says when nothing matches", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await mockApi(page, world());
    await open(page);
    await expect(screen(page)).toContainText("Failed with exit code 1.");
    await page.getByRole("button", { name: "Copy all" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("Expected 3 items, received 2");
    expect(text).not.toContain("\u001b");
    expect(text.startsWith("$ npm ci")).toBe(true);
    const find = page.getByRole("searchbox", { name: "Find in the terminal" });
    await find.fill("merges two");
    await expect(page.getByText("Nothing in the terminal matches.")).toHaveCount(0);
    await find.fill("no such words");
    await expect(page.getByText("Nothing in the terminal matches.")).toBeVisible();
  });

  test("a working run streams, connects again from its last piece, and shows nothing twice", async ({ page }) => {
    const db = world({ status: "running", streams: [sends(FIXED.slice(0, 1)), sends([FIXED[0], ...FIXED.slice(1)]), "hold"] });
    await mockApi(page, db);
    await open(page);
    await expect(screen(page)).toContainText("2 passed", { timeout: 15_000 });
    await expect(page.getByTestId("run-terminal-state")).toHaveText("Live, a few seconds behind.", { timeout: 15_000 });
    expect(db.asked[0].after).toBe(id(6));
    expect(db.asked[1].after).toBe(id(7));
    const shown = await page.evaluate(() => document.querySelector(".xterm-rows")!.textContent!.split("$ npm test -- basket").length - 1);
    expect(shown).toBe(2);
    await shot(page, "run-terminal-live");
  });

  test("what a newer server sends is passed over, and the stream stays open", async ({ page }) => {
    const newer: Piece = { id: id(7), kind: "other", command: "z", text: "not for this page" };
    const db = world({ status: "running", streams: [event("other", { a: 1 }) + sends([newer, FIXED[1]], event("again")), "hold"] });
    await mockApi(page, db);
    await open(page);
    await expect(screen(page)).toContainText("2 passed");
    await expect(screen(page)).not.toContainText("not for this page");
    expect(db.asked).toHaveLength(2);
  });

  for (const status of ["running", "completed"]) {
    test(`a server that keeps no terminals yet: a ${status} run has no Terminal tab, and a link to it opens the Overview`, async ({ page }) => {
      const db = world({ old: true, status });
      const broke: string[] = [];
      page.on("pageerror", (e) => broke.push(String(e)));
      const said = page.waitForResponse((r) => /\/terminal$/.test(new URL(r.url()).pathname));
      await mockApi(page, db);
      await open(page);
      expect((await said).status()).toBe(404);
      await expect(page.getByRole("link", { name: "Overview", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("link", { name: "Agent log", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Terminal", exact: true })).toHaveCount(0);
      await expect(page.getByTestId("run-live-terminal")).toHaveCount(0);
      await expect(page.getByText("Couldn't load the terminal.")).toHaveCount(0);
      expect(db.asked).toHaveLength(0);
      expect(broke).toEqual([]);
    });
  }

  test("the terminal says when a session ended", async ({ page }) => {
    await mockApi(page, world({ status: "running", streams: [event("refused")] }));
    await open(page);
    await expect(page.getByText("Your session ended.")).toBeVisible();
  });

  test("a run with no output says so", async ({ page }) => {
    await mockApi(page, world({ pieces: [] }));
    await open(page);
    await expect(page.getByTestId("run-terminal-empty")).toContainText("No commands were recorded for this run.");
    await shot(page, "run-terminal-empty");
  });

  test("an old run says its terminal is no longer kept", async ({ page }) => {
    await mockApi(page, world({ pieces: [], updated: iso(40 * 24 * 60) }));
    await open(page);
    await expect(page.getByTestId("run-terminal-empty")).toHaveText("This run ended more than 30 days ago, so its terminal is no longer kept.");
  });

  test("a long terminal scrolls inside its box and opens at its end", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const lines = Array.from({ length: 200 }, (_, n) => `line ${n + 1}`).join("\n");
    await mockApi(page, world({ pieces: [...PIECES, { id: id(7), kind: "out", command: "a", text: `${lines}\n` }] }));
    await open(page);
    await expect(screen(page)).toContainText("line 200");
    expect((await page.getByTestId("run-terminal-screen").boundingBox())!.height).toBeLessThanOrEqual(900 * 0.6 + 1);
    await page.getByTestId("run-terminal-screen").hover();
    await page.mouse.wheel(0, -2000);
    await page.getByRole("button", { name: "Jump to latest" }).click();
    await expect(screen(page)).toContainText("line 200");
  });

  test("it fits a wide window", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page, world({ pieces: [...PIECES, ...FIXED] }));
    await open(page);
    await expect(screen(page)).toContainText("2 passed");
    await shot(page, "run-terminal-1440");
  });

  test("it fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, world({ pieces: [...PIECES, ...FIXED] }));
    await open(page);
    await expect(screen(page)).toContainText("2 passed");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    // Scrolled to the end, the bar at the bottom is under the last line, not over it.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = (await screen(page).locator("> div", { hasText: "Done." }).last().boundingBox())!;
    const uncovered = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest("[data-testid=run-terminal-screen]"),
      [last.x + 10, last.y + last.height / 2],
    );
    expect(uncovered).toBe(true);
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, "run-terminal-phone.png") });
  });
});
