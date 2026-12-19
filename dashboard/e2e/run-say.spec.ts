import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// "Tell CoderHelm…" on the run page: a person sends a run a message, the run
// reads it at its next step and replies, and the conversation shows in "What
// happened" as it happens. A finished run says the message starts a round on
// its pull request. Every API call is answered here; invented data only.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const now = Date.now();
const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

type Run = Record<string, unknown> & { run_id: string; status: string };
type Entry = { id: string; at: string; actor: string; who?: string; kind: string; text: string; link?: string; tone: string };

function entry(minsAgo: number, text: string, over: Partial<Entry> = {}): Entry {
  const at = iso(minsAgo);
  return { id: `${at}#run#${text.length.toString().padStart(4, "0")}`, at, actor: "coderhelm", kind: "note", text, tone: "neutral", ...over };
}

function aRun(over: Partial<Run> = {}): Run {
  return {
    run_id: "01RUNA",
    status: "completed",
    ticket_source: "jira",
    ticket_id: "ABC-9",
    title: "Show the order total on the receipt",
    repo: "your-team/web",
    current_pass: "pr",
    tokens_in: 1200,
    tokens_out: 300,
    cost_usd: 0.4,
    duration_s: 600,
    created_at: iso(40),
    updated_at: iso(20),
    pass_history: [
      { pass: "triage", started_at: iso(40) },
      { pass: "implement", started_at: iso(35) },
    ],
    progress_notes: [{ message: "Tests pass; opening the pull request.", timestamp: iso(25) }],
    questions: [],
    answers: [],
    pr_url: "https://github.com/your-team/web/pull/12",
    ...over,
  };
}

const BASE: Entry[] = [
  entry(40, "Run started from Jira ABC-9", { actor: "jira", kind: "started", link: "https://your-team.example.com/browse/ABC-9" }),
  entry(35, "Started build", { kind: "step" }),
  entry(24, "Opened the pull request in 1m 5s", { kind: "step_done", tone: "good", link: "https://github.com/your-team/web/pull/12" }),
  entry(22, "CoderHelm's review of #12 approved", { kind: "review", tone: "good", link: "/reviewer/detail?sk=REVIEW%23x" }),
  entry(21, "Approved: Use deploy on staging", { actor: "person", who: "Pat Doe", kind: "approval_answered", tone: "good" }),
  entry(20, "Finished", { kind: "status", tone: "good" }),
];

interface Backend {
  run: Run;
  /** What a read of the activity answers now; a number is an HTTP error. */
  activity: Entry[] | number;
  activityReads: number;
  /** What a read of what the run used answers now. */
  used: Record<string, unknown>;
  usedReads: number;
  posts: Record<string, unknown>[];
  /** Answer a send with this refusal (403). */
  refuse?: string;
}

const NOTHING_USED = { skills: [], agents: [], sources: [], standards: [] };
const ONE_SKILL = {
  skills: [{ name: "debugging", kind: "skill", repo: "your-team/playbook", path: "skills/debugging.md", count: 1 }],
  agents: [],
  sources: [],
  standards: [],
};

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { run: aRun(), activity: BASE, activityReads: 0, used: NOTHING_USED, usedReads: 0, posts: [], ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-10", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/agents/approvals") return json(route, { approvals: [], can: { approve: false, always: false } });
    if (p === "/api/skills/asks") return json(route, { asks: [] });
    if (p === "/api/skills/used") {
      db.usedReads += 1;
      return json(route, db.used);
    }
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m && decodeURIComponent(m[1]) === db.run.run_id) {
      const action = m[2];
      if (!action) return json(route, db.run);
      if (action === "activity") {
        const a = db.activity;
        db.activityReads += 1;
        if (typeof a === "number") return json(route, { error: "Couldn't read the run. Try again." }, a);
        return json(route, { entries: a, earlier: null, total: a.length });
      }
      if (action === "messages" && route.request().method() === "POST") {
        db.posts.push(JSON.parse(route.request().postData() || "{}"));
        if (db.refuse) return json(route, { error: db.refuse }, 403);
        const said = db.run.status === "running" ? "CoderHelm reads it at its next step and replies here." : "CoderHelm starts a round on pull request #12 with it and replies here.";
        // The run reads it and replies: the next read of the story has both.
        const text = db.posts[db.posts.length - 1].text as string;
        db.activity = [
          ...(db.activity as Entry[]),
          entry(0.3, `Said on the run page: ${text}`, { actor: "person", who: "Pat Doe", kind: "said" }),
          entry(0.2, "Read the message at its next step", { kind: "heard" }),
          entry(0.1, "I'll leave the migration alone and use the existing parse_postcode helper.", { kind: "replied" }),
        ];
        return json(route, { run_id: db.run.run_id, route: db.run.status === "running" ? "live" : "fix_round", said, message: { id: "m1" } });
      }
      if (action === "openspec") return json(route, {});
      if (action === "traces") return json(route, { traces: [] });
      if (action === "agent-log") return json(route, { passes: [], live_events: [] });
      if (action === "outputs") return json(route, { outputs: [] });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true });
}

const open = (page: Page) => page.goto("/runs/detail?id=01RUNA&tab=activity");
const RUNNING = { status: "running", current_pass: "implement", pr_url: "", pr_number: 0, updated_at: iso(1) };

test.describe("Tell CoderHelm on the run page", () => {
  test("a working run takes a message, reads it and replies, live in What happened", async ({ page }) => {
    const db = await mockApi(page, { run: aRun(RUNNING), activity: BASE.slice(0, 2) });
    await open(page);
    const box = page.getByTestId("run-say");
    await expect(box).toBeVisible();
    await expect(page.getByTestId("run-say-hint")).toContainText("reads it at its next step");
    await expect(page.getByTestId("run-say-send")).toBeDisabled();
    await page.getByTestId("run-say-text").fill("Don't touch the migration; use the existing parse_postcode helper.");
    await page.getByTestId("run-say-send").click();
    await expect(page.getByTestId("run-say-said")).toContainText("CoderHelm reads it at its next step");
    expect(db.posts).toEqual([{ text: "Don't touch the migration; use the existing parse_postcode helper.", source: "page" }]);
    await expect(page.getByTestId("run-say-text")).toHaveValue("");
    const list = page.getByTestId("run-activity-list");
    await expect(list.locator('[data-kind="said"]')).toContainText("Don't touch the migration");
    await expect(list.locator('[data-kind="said"]')).toContainText("Pat Doe");
    await expect(list.locator('[data-kind="heard"]')).toContainText("Read the message at its next step");
    await expect(list.locator('[data-kind="replied"]')).toContainText("parse_postcode");
    await shot(page, "steer-run-page");
  });

  test("Ctrl+Enter sends, and a blank message doesn't", async ({ page }) => {
    const db = await mockApi(page, { run: aRun(RUNNING), activity: BASE.slice(0, 2) });
    await open(page);
    const text = page.getByTestId("run-say-text");
    await text.fill("   ");
    await text.press("Control+Enter");
    await expect(page.getByTestId("run-say-error")).toContainText("Write what CoderHelm should do.");
    await text.fill("Keep the old copy text");
    await text.press("Control+Enter");
    await expect(page.getByTestId("run-say-said")).toBeVisible();
    expect(db.posts.length).toBe(1);
  });

  test("a finished run with its pull request open says the message starts a round there", async ({ page }) => {
    await mockApi(page, { run: aRun({ pr_number: 12 }) });
    await open(page);
    await expect(page.getByTestId("run-say-hint")).toContainText("starts a round on pull request #12");
    await page.getByTestId("run-say-text").fill("Also keep the receipt total in cents");
    await page.getByTestId("run-say-send").click();
    await expect(page.getByTestId("run-say-said")).toContainText("starts a round on pull request #12");
  });

  test("a refusal says why and keeps the words", async ({ page }) => {
    await mockApi(page, { run: aRun(RUNNING), refuse: "Only members can send a run a message. Ask an admin for member access." });
    await open(page);
    await page.getByTestId("run-say-text").fill("Use the helper");
    await page.getByTestId("run-say-send").click();
    await expect(page.getByTestId("run-say-error")).toContainText("Only members can send a run a message");
    await expect(page.getByTestId("run-say-text")).toHaveValue("Use the helper");
  });

  test("on a phone the box fits", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, { run: aRun(RUNNING), activity: BASE.slice(0, 2) });
    await open(page);
    await expect(page.getByTestId("run-say")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
