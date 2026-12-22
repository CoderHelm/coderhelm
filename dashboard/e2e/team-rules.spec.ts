import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openForYou } from "./foryou-data";
import { mockWideApi } from "./wide-data/index";
import { RUN_ID } from "./wide-data/ids";
import { captureArea, prepare, SHOTS_DIR as LANDING } from "./landing-shots-kit";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Rules people state, kept where they say them: a list pasted into Chat is
// split into rules, each scoped to the repositories it names, and kept with
// one confirm; Settings > Instructions lists every rule with who stated it
// where, to edit or remove; a rule proposed from a review comment is kept
// from For you with one click. The invented acme team (a website, a data
// sync job and an API). Every API call is answered here.

const SHOTS = process.env.E2E_SHOTS_DIR;

// With LANDING_SHOTS_DIR set, the rules list is also pictured for
// coderhelm.com (landing-shots-kit.ts): light, at 2x, in the site's font.
if (LANDING) {
  test.use({ deviceScaleFactor: 2 });
  test.beforeEach(({ page }) => prepare(page));
}
const iso = new Date().toISOString();
const ev = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const PASTED = `Here are our rules for CoderHelm:
- Vendor records that should not show anywhere are excluded in the data-sync repo by program ID.
- The web repo only filters records when the ticket is about how the website shows something.
- Keep pull request descriptions short.`;

const STATED = [
  { text: "Vendor records that should not show anywhere are excluded in the data-sync repo by program ID.", repos: ["acme/data-sync"] },
  { text: "The web repo only filters records when the ticket is about how the website shows something.", repos: ["acme/web"] },
  { text: "Keep pull request descriptions short.", repos: [] },
];

type Rule = {
  id: string;
  text: string;
  repos: string[];
  status: "kept" | "proposed";
  source: { kind: string; by: string; place: string; link: string; run_id?: string };
  created_at: string;
};

const KEPT: Rule[] = [
  { id: "r1", text: "Vendor records that should not show anywhere are excluded in the data-sync repo by program ID.", repos: ["acme/data-sync"], status: "kept", source: { kind: "chat", by: "Dana", place: "Chat", link: "/chat?thread=th_rules" }, created_at: "2026-12-09T15:02:00Z" },
  { id: "r2", text: "The web repo only filters records when the ticket is about how the website shows something.", repos: ["acme/web"], status: "kept", source: { kind: "chat", by: "Dana", place: "Chat", link: "/chat?thread=th_rules" }, created_at: "2026-12-09T15:02:00Z" },
  { id: "r3", text: "Never add a dependency without saying why in the pull request.", repos: [], status: "kept", source: { kind: "mcp", by: "Sam", place: "Claude", link: "" }, created_at: "2026-12-08T10:00:00Z" },
  { id: "r4", text: "Use the shared `Money` type for prices, never plain numbers.", repos: ["acme/api"], status: "kept", source: { kind: "review", by: "lee-park", place: "acme/api#212", link: "https://github.com/acme/api/pull/212#discussion_r9001" }, created_at: "2026-12-05T09:30:00Z" },
];

interface Db {
  rules: Rule[];
  posted: { rules: { text: string; repos: string[] }[]; source: { kind: string; place?: string; link?: string } }[];
  patched: { id: string; body: unknown }[];
  deleted: string[];
}

const REPOS = [
  { name: "acme/web", enabled: true, ticket_source: "github", onboard_status: "ready" },
  { name: "acme/data-sync", enabled: true, ticket_source: "github", onboard_status: "ready" },
  { name: "acme/api", enabled: true, ticket_source: "github", onboard_status: "ready" },
];

/** The team rules routes, over `db`. */
async function rulesRoutes(page: Page, db: Db) {
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/team-rules"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    if (p === "/api/team-rules" && m === "GET") return json(route, { rules: db.rules });
    if (p === "/api/team-rules" && m === "POST") {
      db.posted.push(body);
      const added: Rule[] = body.rules.map((r: { text: string; repos: string[] }, i: number) => ({ id: `n${db.rules.length + i}`, ...r, status: "kept", source: { ...body.source, by: "Dana" }, created_at: iso }));
      db.rules.push(...added);
      return json(route, { added, already: [] });
    }
    const id = decodeURIComponent(p.split("/").pop()!);
    if (m === "PATCH") {
      db.patched.push({ id, body });
      const r = db.rules.find((x) => x.id === id)!;
      Object.assign(r, body);
      return json(route, { rule: r });
    }
    if (m === "DELETE") {
      db.deleted.push(id);
      db.rules = db.rules.filter((x) => x.id !== id);
      return json(route, { removed: id });
    }
    return json(route, { error: "not mocked" }, 404);
  });
}

async function mockApi(page: Page, init: Partial<Db> = {}, role = "admin"): Promise<Db> {
  const db: Db = { rules: [], posted: [], patched: [], deleted: [], ...init };
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana-ortiz", email: "dana@example.com", name: "Dana Ortiz", avatar_url: "", role, auth_provider: "email", mfa_enabled: false });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: REPOS });
    if (p === "/api/instructions/global" || p === "/api/agents/global") return json(route, { content: "" });
    if (p.startsWith("/api/instructions/repo/") || p.startsWith("/api/agents/repo/")) return json(route, { content: "" });
    if (p === "/api/brain/token") return json(route, { token: "t" });
    if (p === "/api/brain/starters") return json(route, { starters: [] });
    if (p === "/api/brain/sources") return json(route, { knowledge: [], connections: [], repos: REPOS.map((r) => r.name), can_ask: true });
    if (p === "/api/brain/threads" && method === "GET") return json(route, { threads: [], can_ask: true });
    if (p === "/api/brain/threads/th_rules" && method === "GET") {
      return json(route, {
        thread: { id: "th_rules", title: "Here are our rules for CoderHelm", shared: false, mine: true, owner_email: "dana@example.com", created_at: iso, updated_at: iso, messages: 2 },
        messages: [
          { seq: 0, role: "user", content: PASTED, citations: [], grounded: true, attachments: [], used: [], at: iso },
          { seq: 1, role: "assistant", content: "Got it: three rules, shown below to keep.", citations: [], grounded: true, attachments: [], used: [], at: iso, rules: { items: STATED, can_keep: role === "admin", thread: "th_rules" } },
        ],
        can_ask: true,
      });
    }
    if (p === "/api/brain/stream" && method === "POST") {
      const text = "Got it: three rules. The first holds in data-sync, the second in web, the third in every repository. Keep them below and every agent follows them from the next run.";
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body:
          ev("thread", { id: "th_rules", title: String(body.question).slice(0, 40) }) +
          ev("text_delta", { text }) +
          ev("answer", { text, citations: [], grounded: true, map: null }) +
          ev("rules", { items: STATED, can_keep: role === "admin", thread: "th_rules" }) +
          ev("done", {}),
      });
    }
    return json(route, { error: `not mocked: ${method} ${p}` }, 404);
  });
  await rulesRoutes(page, db);
  return db;
}

async function shot(page: Page, name: string, el?: ReturnType<Page["locator"]>) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(300);
  if (el) await partPicture(page, el, path.join(SHOTS, `${name}.png`), 10);
  else await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  // The whole screen at desktop and phone width, for the shot check.
  const vp = page.viewportSize()!;
  for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    if (el) await el.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
  }
  await page.setViewportSize(vp);
}

test.describe("Team rules", () => {
  test("a list pasted into Chat is kept as one rule per item, each scoped to the repositories it names", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const db = await mockApi(page);
    await page.goto("/chat");
    const box = page.getByRole("textbox", { name: "Message" });
    await box.fill(PASTED);
    await box.press("Enter");
    const card = page.getByTestId("stated-rules");
    await expect(card).toContainText("Keep these 3 as team rules?");
    await expect(card.getByRole("checkbox")).toHaveCount(3);
    await expect(card).toContainText("data-sync");
    await expect(card).toContainText("Every repository");
    await shot(page, "chat-rules-confirm", page.getByTestId("answer").last());
    await card.getByTestId("stated-rules-keep").click();
    await expect(card).toContainText("Kept as team rules");
    expect(db.posted).toHaveLength(1);
    expect(db.posted[0].rules).toEqual(STATED);
    expect(db.posted[0].source).toEqual({ kind: "chat", place: "Chat", link: "/chat?thread=th_rules" });
    await shot(page, "chat-rules-kept", page.getByTestId("answer").last());
  });

  test("an unchecked rule is left out, and a saved chat shows its rules as kept", async ({ page }) => {
    const db = await mockApi(page);
    await page.goto("/chat?thread=th_rules");
    const card = page.getByTestId("stated-rules");
    await card.getByRole("checkbox", { name: /Keep pull request descriptions short/ }).uncheck();
    await card.getByTestId("stated-rules-keep").click();
    await expect(card).toContainText("Keep pull request descriptions short.");
    expect(db.posted[0].rules.map((r) => r.text)).toEqual([STATED[0].text, STATED[1].text]);
    // Opened again: what the team keeps shows as kept.
    await page.reload();
    await expect(page.getByTestId("stated-rules").getByRole("checkbox")).toHaveCount(1);
  });

  test("someone who can't change agent settings sees the rules but not the button", async ({ page }) => {
    await mockApi(page, {}, "member");
    await page.goto("/chat?thread=th_rules");
    const card = page.getByTestId("stated-rules");
    await expect(card).toContainText("An admin, or a role that can edit agent settings, can keep them.");
    await expect(card.getByTestId("stated-rules-keep")).toHaveCount(0);
  });

  test("Settings > Instructions lists every rule with its source, to edit or remove", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    const db = await mockApi(page, { rules: KEPT.map((r) => ({ ...r })) });
    await page.goto("/settings/instructions/");
    const list = page.getByTestId("team-rules-list");
    await expect(list.getByRole("listitem")).toHaveCount(4);
    await expect(list).toContainText("Dana in Chat");
    await expect(list).toContainText("lee-park on acme/api#212");
    await expect(list).toContainText("Sam from Claude");
    await expect(list.getByRole("link", { name: /lee-park on acme\/api#212/ })).toHaveAttribute("href", "https://github.com/acme/api/pull/212#discussion_r9001");
    await shot(page, "instructions-rules", page.getByTestId("team-rules"));
    if (LANDING) {
      const box = page.getByTestId("team-rules");
      const top = await box.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      const bottom = await box.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
      await captureArea(page, "team-rules", box, top, bottom, 12);
      // For coderhelm.com on phones: the same list as a phone draws it.
      if (process.env.LANDING_PHONE) {
        await page.setViewportSize({ width: 390, height: 1600 });
        await page.waitForTimeout(300);
        const r = await box.evaluate((el) => ({ top: el.getBoundingClientRect().top + window.scrollY, bottom: el.getBoundingClientRect().bottom + window.scrollY }));
        await captureArea(page, "narrow-team-rules", box, r.top, r.bottom, 12);
        await page.setViewportSize({ width: 1280, height: 1000 });
      }
    }

    // Edit: the words and where it holds.
    const row = list.getByRole("listitem").filter({ hasText: "Never add a dependency" });
    await row.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("textbox", { name: "Rule" }).fill("Never add a dependency without saying why.");
    await page.getByRole("checkbox", { name: "acme/api" }).check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => db.patched).toEqual([{ id: "r3", body: { text: "Never add a dependency without saying why.", repos: ["acme/api"] } }]);
    await expect(list).toContainText("Never add a dependency without saying why.");

    // Remove.
    await list.getByRole("button", { name: /Remove: Use the shared/ }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    expect(db.deleted).toEqual(["r4"]);

  });

  test("a rule proposed from a review comment is kept from For you with one click", async ({ page }) => {
    await openForYou(page, "busy", { width: 1280, height: 900 }, [], { open: [] });
    const db: Db = {
      rules: [
        { id: "rv-1", text: "Going forward, never filter vendor records in the frontend; exclude them in the sync job.", repos: ["acme/data-sync"], status: "proposed", source: { kind: "review", by: "lee-park", place: "acme/web#318", link: "https://github.com/acme/web/pull/318#discussion_r7001", run_id: "run_318" }, created_at: iso },
      ],
      posted: [],
      patched: [],
      deleted: [],
    };
    await rulesRoutes(page, db);
    await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/me", (route) =>
      json(route, { user_id: "u_dana", team_id: "t_acme", github_login: "dana-ortiz", email: "dana@example.com", name: "Dana Ortiz", avatar_url: "", role: "admin", mfa_enabled: false, platform_admin: false, flags: {} }),
    );
    await page.reload();
    const box = page.getByTestId("rule-proposals");
    await expect(box).toContainText("never filter vendor records in the frontend");
    await expect(box.getByRole("link", { name: /lee-park on acme\/web#318/ })).toHaveAttribute("href", "https://github.com/acme/web/pull/318#discussion_r7001");
    await box.scrollIntoViewIfNeeded();
    await shot(page, "foryou-rule-proposal", box);
    await box.getByTestId("rule-keep").click();
    await expect(page.getByTestId("rule-proposals")).toHaveCount(0);
    expect(db.patched).toEqual([{ id: "rv-1", body: { status: "kept" } }]);
  });

  test("Learning leads with stated rules, and a run's page offers its review's proposal", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockWideApi(page);
    const db: Db = {
      rules: [
        ...KEPT.slice(0, 2).map((r) => ({ ...r })),
        { id: "rv-2", text: "We never add a filter in the website for data the sync job should exclude.", repos: ["acme/data-sync"], status: "proposed", source: { kind: "review", by: "lee-park", place: "acme/web#318", link: "https://github.com/acme/web/pull/318#discussion_r7002", run_id: RUN_ID }, created_at: iso },
      ],
      posted: [],
      patched: [],
      deleted: [],
    };
    await rulesRoutes(page, db);
    await page.goto("/learning");
    const learned = page.getByTestId("learned-list");
    await expect(learned.getByRole("listitem").first()).toContainText("Vendor records that should not show anywhere");
    await expect(learned).toContainText("Stated by Dana in Chat, for data-sync.");
    await shot(page, "learning-stated-rules", learned);
    await page.goto(`/runs/detail?id=${RUN_ID}`);
    const box = page.getByTestId("rule-proposals");
    await expect(box).toContainText("We never add a filter in the website");
    await expect(box).toContainText("Rules from the review of this run");
    await shot(page, "run-rule-proposal", box);
  });
});
