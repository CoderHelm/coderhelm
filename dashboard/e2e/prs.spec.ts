import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { PrDetail, PrsPage } from "../src/lib/api";
import { detail, many, page as prsPage, ROWS } from "./prs-data";
import { bothThemes } from "./theme-shots";
import { keepReadyOff } from "./keep-ready-data";

bothThemes();

// The Pull requests page (/prs): every open pull request grouped by whose
// turn it is, the sentence of what each needs and from whom, the detail with
// its path to merge, wait ledger and timeline, saved views, the keyboard,
// the windowed list, polling only while visible, the empty, error and older
// backend states, and the phone layout. Every API call is answered here.

interface Backend {
  calls: string[];
  /** The answer to /api/prs for its query; a number is an error status. Tests swap it mid-way. */
  list: (url: URL) => PrsPage | number;
  detail: PrDetail | number;
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { calls: [], list: () => prsPage(), detail: detail(), ...init };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    db.calls.push(`${req.method()} ${p}${url.search}`);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "octocat", email: "octocat@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/web", enabled: true }, { name: "acme/api", enabled: true }, { name: "acme/checkout", enabled: true }] });
    if (p === "/api/prs") {
      const answer = db.list(url);
      if (typeof answer === "number") return json(route, { error: "nope" }, answer);
      return json(route, answer);
    }
    if (keepReadyOff(p)) return json(route, keepReadyOff(p));
    if (p === "/api/prs/detail") {
      if (typeof db.detail === "number") return json(route, { error: "nope" }, db.detail);
      return json(route, db.detail);
    }
    return json(route, { error: `Not mocked: ${req.method()} ${p}` }, 404);
  });
  return db;
}

// The list's own reads: not the menu count's "your turn" read (the shell reads
// it on an older backend without For you).
const listCalls = (db: Backend) => db.calls.filter((c) => (c.startsWith("GET /api/prs?") || c === "GET /api/prs") && !c.includes("turn=you"));

const SHOTS = process.env.E2E_SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

test("pull requests are grouped by whose turn it is, each with what it needs and from whom", async ({ page }) => {
  await mockApi(page);
  await page.goto("/prs");
  await expect(page.getByRole("heading", { name: "Pull requests", level: 1 })).toBeVisible();

  // Turn groups in order: yours first, done last (and folded).
  const headings = page.locator("[data-testid^=list-section-turn-] h2");
  await expect(headings).toHaveText([/^Your turn/, /^CoderHelm working/, /^A person/, /^Machines/, /^Done/]);
  await expect(page.getByTestId("list-section-turn-done").getByTestId("pr-row")).toHaveCount(0);

  // Each row says the block, then who, and the rule's source.
  const mine = page.getByTestId("list-section-turn-you").getByTestId("pr-row");
  await expect(mine).toHaveCount(2);
  await expect(mine.first().getByTestId("pr-needs")).toHaveText("Needs your review: 1 approval (repo rule), asked 2 d ago.");
  await expect(mine.first().getByTestId("pr-next")).toContainText("You");

  // CoderHelm has its own face and an AI label, and says who it works for.
  const helm = page.locator("[data-pr-key='acme/web#212']");
  await expect(helm.getByTestId("coderhelm-avatar").first()).toBeVisible();
  await expect(helm.getByTitle("CoderHelm is an AI agent")).toHaveText("AI");
  await expect(helm.getByText("for @theo")).toBeVisible();
  await expect(helm.getByTestId("pr-next")).toContainText("CoderHelm");
  // The columns: checks, approvals, size, last action.
  await expect(helm).toContainText("10/12 checks");
  await expect(helm).toContainText("1/1 approvals");
  await expect(helm).toContainText("last: CoderHelm pushed a fix to lint");

  // The needs sentence sits right under the title, above the metadata line.
  const needsTop = (await helm.getByTestId("pr-needs").boundingBox())!.y;
  const metaTop = (await helm.getByText("10/12 checks").boundingBox())!.y;
  const titleTop = (await helm.getByRole("link", { name: "Round cart totals per currency" }).boundingBox())!.y;
  expect(titleTop).toBeLessThan(needsTop);
  expect(needsTop).toBeLessThan(metaTop);

  // Unknown is shown, never dropped.
  await expect(page.locator("[data-pr-key='acme/web#199']")).toContainText("Unknown: not synced");

  // The scope is one repo picker, on all repos by default.
  await expect(page.getByTestId("prs-scope-picker")).toContainText("All repos");
  await expect(page.getByTestId("prs-synced")).toContainText("Synced");
  await shot(page, "prs-desktop-list");
});

test("every state reads apart without colour, and every row is named by its sentence", async ({ page }) => {
  await mockApi(page);
  await page.goto("/prs");
  const row = page.locator("[data-pr-key='acme/web#204']");
  await expect(row).toHaveAttribute("aria-label", /acme\/web 204, Share a wishlist by link\. Changes requested\. Changes requested by @mara: @sam to answer them\. Next: @sam, waiting \d+ (h|d)\. Author @sam\./);
  await expect(row).toHaveAttribute("aria-posinset", "1");
  await expect(row).toHaveAttribute("aria-setsize", "3");
  // Shapes differ by state, and the state's words are beside them.
  const shapeOf = (key: string) => page.locator(`[data-pr-key='${key}'] svg[data-shape]`).first().getAttribute("data-shape");
  const shapes = new Set([await shapeOf("acme/web#204"), await shapeOf("acme/web#215"), await shapeOf("acme/web#212"), await shapeOf("acme/web#219"), await shapeOf("acme/api#418")]);
  expect(shapes.size).toBe(5);
  await expect(page.locator("[data-pr-key='acme/web#204']")).toContainText("Changes requested");
});

test("the detail shows the path to merge, the wait ledger and the timeline with CoderHelm's runs folded", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/prs");
  await page.locator("[data-pr-key='acme/web#212']").getByRole("link", { name: "Round cart totals per currency" }).click();
  await expect(page).toHaveURL(/pr=acme%2Fweb%23212/);
  const panel = page.getByTestId("pr-detail");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Round cart totals per currency" })).toBeFocused();
  expect(db.calls).toContain("GET /api/prs/detail?repo=acme%2Fweb&number=212");

  await expect(panel.getByTestId("pr-detail-needs")).toHaveText("Checks fail on lint: CoderHelm is fixing them, round 2.");
  const checklist = panel.getByTestId("pr-checklist").locator("li");
  await expect(checklist).toHaveCount(5);
  await expect(checklist.first()).toContainText("Blocked: Required checks 10 of 12");
  await expect(checklist.first()).toContainText("(required check)");

  const ledger = panel.getByTestId("pr-ledger");
  await expect(ledger).toContainText("open 1 d 3 h");
  await expect(ledger.getByRole("img")).toHaveAttribute("aria-label", "Who held it: @mara 13 h, Idle 8 h, CI 4 h, CoderHelm 1 h");

  // Runs fold: the running one is open, the finished one closed.
  const runs = panel.getByTestId("pr-run-block");
  await expect(runs).toHaveCount(2);
  await expect(runs.first().getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(runs.first()).toContainText("read the lint log");
  const older = runs.nth(1).getByRole("button");
  await expect(older).toHaveAttribute("aria-expanded", "false");
  await expect(runs.nth(1)).not.toContainText("opened the pull request");
  await older.click();
  await expect(runs.nth(1)).toContainText("opened the pull request");

  // Filters: People only hides CoderHelm's blocks.
  await panel.getByRole("group", { name: "Show in the timeline" }).getByRole("button", { name: "People" }).click();
  await expect(runs).toHaveCount(0);
  await expect(panel.getByTestId("pr-timeline")).toContainText("approved: looks right once CI is green");

  await expect(panel).toContainText("Waits on");
  await expect(panel).toContainText("acme/api#418");
  await shot(page, "prs-desktop-detail");

  // Esc closes and puts focus back on the row.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-pr-key='acme/web#212']")).toBeFocused();
});

test("on a wide screen the pull request opens beside the list, and j and k carry it along", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await mockApi(page);
  await page.goto("/prs?pr=acme%2Fweb%23212");
  const panel = page.getByRole("region", { name: "Round cart totals per currency" });
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await shot(page, "prs-desktop-split");
  await page.locator("[data-pr-key='acme/web#212']").focus();
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/pr=acme%2Fweb%23204/);
});

for (const width of [1024, 1280, 1440]) {
  test(`the turn strip's labels are whole at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto("/prs");
    const labels = page.getByTestId("prs-turn-label");
    await expect(labels).toHaveText(["Your turn", "CoderHelm working", "A person", "Machines", "Done"]);
    const cut = await labels.evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === "ellipsis").map((el) => el.textContent),
    );
    expect(cut).toEqual([]);
    // Every button fits inside the strip.
    const out = await page.getByTestId("prs-turns").evaluate((strip) => {
      const r = strip.getBoundingClientRect();
      return Array.from(strip.querySelectorAll("button")).filter((b) => b.getBoundingClientRect().right > r.right + 1).length;
    });
    expect(out).toBe(0);
  });
}

test("saved views and turn filters go to the server and live in the address", async ({ page }) => {
  const db = await mockApi(page, {
    list: (url) =>
      url.searchParams.get("view") === "my_turn"
        ? prsPage(ROWS.filter((r) => r.turn === "you"))
        : url.searchParams.get("turn") === "coderhelm"
          ? prsPage(ROWS.filter((r) => r.turn === "coderhelm"))
          : prsPage(),
  });
  await page.goto("/prs");
  const views = page.getByRole("navigation", { name: "Saved views" });
  await expect(views.getByRole("button", { name: /^My turn 2$/ })).toBeVisible();
  await expect(views.getByRole("button", { name: /^Needs decision 1$/ })).toBeVisible();
  await expect(views.getByRole("button", { name: /^Ready 1$/ })).toBeVisible();
  await expect(views.getByRole("button", { name: /^Stale 1$/ })).toBeVisible();
  await views.getByRole("button", { name: /^My turn/ }).click();
  await expect(page).toHaveURL(/view=my_turn/);
  await expect.poll(() => listCalls(db).some((c) => c.includes("view=my_turn"))).toBe(true);
  await expect(views.getByRole("button", { name: /^My turn/ })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("group", { name: "Whose turn" }).getByRole("button", { name: /CoderHelm working/ }).click();
  await expect(page).toHaveURL(/turn=coderhelm/);
  await expect.poll(() => listCalls(db).some((c) => c.includes("turn=coderhelm"))).toBe(true);
});

test("the scope picker is the address: a repo, then back to all repos", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/prs?repo=acme/web");
  const picker = page.getByTestId("prs-scope-picker");
  // One owner: the trigger names the repo alone, without the org.
  await expect(picker).toHaveText(/Repos: web$/);
  await expect.poll(() => listCalls(db).some((c) => c.includes("repo=acme%2Fweb"))).toBe(true);
  await picker.click();
  await page.getByRole("option", { name: "All repos" }).click();
  await expect(page).not.toHaveURL(/repo=/);
  await expect(picker).toHaveText(/Repos: All repos$/);
});

test("the keyboard: j and k move, Enter opens, Esc closes, / searches", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/prs");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  await expect(page.locator("[data-pr-key='acme/checkout#88']")).toBeFocused();
  await page.keyboard.press("j");
  await expect(page.locator("[data-pr-key='acme/api#418']")).toBeFocused();
  await page.keyboard.press("j");
  await expect(page.locator("[data-pr-key='acme/web#212']")).toBeFocused();
  await page.keyboard.press("k");
  await expect(page.locator("[data-pr-key='acme/api#418']")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pr-detail")).toBeVisible();
  await expect(page).toHaveURL(/pr=acme%2Fapi%23418/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pr-detail")).toHaveCount(0);
  await expect(page.locator("[data-pr-key='acme/api#418']")).toBeFocused();
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox", { name: "Search pull requests" });
  await expect(search).toBeFocused();
  await search.fill("gift");
  await search.press("Enter");
  await expect.poll(() => listCalls(db).some((c) => c.includes("q=gift"))).toBe(true);
});

test("a long list draws only the rows near the screen", async ({ page }) => {
  const rows = many(500);
  await mockApi(page, { list: () => prsPage(rows) });
  await page.goto("/prs");
  const list = page.locator("#prs-group-person");
  await expect(list).toHaveAttribute("data-windowed", "true");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  const drawn = await page.getByTestId("pr-row").count();
  expect(drawn).toBeGreaterThan(5);
  expect(drawn).toBeLessThan(80);
  // Every row keeps its place in the whole list.
  await expect(page.getByTestId("pr-row").first()).toHaveAttribute("aria-setsize", "500");
  // Scrolled to the end, the last rows are drawn.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator("[data-pr-key='acme/web#1499']")).toBeVisible();
  expect(await page.getByTestId("pr-row").count()).toBeLessThan(80);
  // The keyboard reaches rows that weren't drawn.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("[data-pr-key='acme/web#1000']").focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("j");
  await expect(page.locator("[data-pr-key='acme/web#1040']")).toBeFocused();
});

test("the list is read again only while the tab is visible", async ({ page }) => {
  await page.clock.install();
  const db = await mockApi(page);
  await page.goto("/prs");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  const first = listCalls(db).length;
  await page.clock.runFor(31_000);
  await expect.poll(() => listCalls(db).length).toBe(first + 1);
  // Hidden: no reads.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hidden = listCalls(db).length;
  await page.clock.runFor(95_000);
  expect(listCalls(db).length).toBe(hidden);
  // Back: read at once.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => listCalls(db).length).toBe(hidden + 1);
});

test("a change between reads is said once, not row by row", async ({ page }) => {
  await page.clock.install();
  const moved = ROWS.map((r) => (r.key === "acme/web#210" ? { ...r, turn: "you", state: "needs_review" } : r));
  const db = await mockApi(page);
  await page.goto("/prs");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  db.list = () => prsPage(moved);
  await page.clock.runFor(31_000);
  await expect(page.getByTestId("prs-announce")).toHaveText("1 pull request changed: 1 now needs you.");
});

test("empty, error and older-backend states", async ({ page }) => {
  // My turn, empty: says what the others are doing.
  await mockApi(page, { list: () => prsPage([], { counts: { turn: { coderhelm: 4, person: 7 } } }) });
  await page.goto("/prs?view=my_turn");
  await expect(page.getByTestId("list-empty")).toContainText("Nothing needs you right now");
  await expect(page.getByTestId("list-empty")).toContainText("CoderHelm is working on 4; 7 are waiting on others.");

  // A filter that matches nothing offers to clear it.
  await page.goto("/prs?q=zebra");
  await expect(page.getByTestId("list-empty")).toContainText('Nothing matches "zebra"');
  await page.getByTestId("list-empty").getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/q=zebra/);
});

test("a failed read shows the problem and tries again", async ({ page }) => {
  const db = await mockApi(page, { list: () => 500 });
  await page.goto("/prs");
  await expect(page.getByTestId("list-error")).toContainText("Couldn't read the pull requests");
  db.list = () => prsPage();
  await page.getByTestId("list-error").getByRole("button", { name: /Try again/ }).click();
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  expect(listCalls(db).length).toBeGreaterThanOrEqual(2);
});

test("a backend without the endpoint says when it arrives, and stops asking", async ({ page }) => {
  await page.clock.install();
  const db = await mockApi(page, { list: () => 404 });
  await page.goto("/prs");
  await expect(page.getByTestId("prs-not-available")).toContainText("Pull requests is not available on this version yet");
  await expect(page.getByTestId("prs-not-available").getByRole("link", { name: "Reviewer" })).toHaveAttribute("href", /^\/reviewer\/?$/);
  const n = listCalls(db).length;
  await page.clock.runFor(95_000);
  expect(listCalls(db).length).toBe(n);
});

test("a held source is named, and the list still shows", async ({ page }) => {
  await mockApi(page, { list: () => prsPage(ROWS, { sources: [{ name: "reconcile", read: "held", detail: "it looks again in about 20 min" }] }) });
  await page.goto("/prs");
  await expect(page.getByTestId("prs-source-problem")).toContainText("GitHub's full list is waiting for GitHub's hourly budget: it looks again in about 20 min.");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
});

test("history being read is said quietly by the sync time, with each repo's count behind it", async ({ page }) => {
  const backfill = [{ owner: "acme", months_read: 9, months_total: 14, done: false, paused_until: new Date(2026, 0, 10, 14, 7).toISOString(), paused_why: "GitHub's hourly budget is spent", repos: { "acme/web": 212, "acme/api": 97 }, updated_at: new Date().toISOString() }];
  const db = await mockApi(page, { list: () => prsPage(ROWS, { backfill }) });
  await page.goto("/prs");
  const history = page.getByTestId("prs-history");
  await expect(history.getByTestId("prs-history-line")).toHaveText(/^Reading history: 9 of 14 months, paused until 0?2:07\s?PM: GitHub's hourly budget is spent$|^Reading history: 9 of 14 months, paused until 14:07: GitHub's hourly budget is spent$/);
  const perRepo = history.getByRole("list", { name: "Pull requests read into history, per repo" });
  await expect(perRepo).toBeHidden();
  await history.locator("summary").click();
  await expect(perRepo.getByRole("listitem")).toHaveText(["acme/web212", "acme/api97"]);
  // Done, or absent: nothing at all.
  db.list = () => prsPage(ROWS, { backfill: [{ ...backfill[0], done: true }] });
  await page.reload();
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await expect(page.getByTestId("prs-history")).toHaveCount(0);
});

test("a pull request that isn't the team's says so", async ({ page }) => {
  await mockApi(page, { detail: 404 });
  await page.goto("/prs?pr=acme%2Fweb%23999");
  await expect(page.getByTestId("pr-detail-missing")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });

  test("rows are three lines, the detail is full screen, targets are 44px, nothing scrolls sideways", async ({ page }) => {
    await mockApi(page);
    await page.goto("/prs");
    const row = page.locator("[data-pr-key='acme/web#212']");
    await expect(row).toBeVisible();
    // State and where, the title, the sentence. Meta and chips stay for wider screens.
    await expect(row.getByTestId("pr-next")).toBeHidden();
    await expect(row.getByText("10/12 checks")).toBeHidden();
    // The needs sentence is never cut: no ellipsis, no clamp, nothing hidden.
    const cut = await page.getByTestId("pr-needs").evaluateAll((els) =>
      els
        .map((el) => el.parentElement as HTMLElement)
        .filter((p) => {
          const cs = getComputedStyle(p);
          return cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none" || p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1;
        })
        .map((p) => p.textContent),
    );
    expect(cut).toEqual([]);
    // The title is what gives way: one line.
    const title = row.getByRole("link").first();
    expect(await title.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");

    // Saved views: no chip is cut at the edge without a cue that the row scrolls.
    const views = page.getByTestId("prs-views");
    const clipped = await views.evaluate((nav) => {
      const r = nav.getBoundingClientRect();
      return Array.from(nav.querySelectorAll("button")).filter((b) => b.getBoundingClientRect().right > r.right + 1).length;
    });
    expect(clipped).toBeGreaterThan(0);
    await expect(page.getByTestId("prs-views-more")).toBeVisible();
    await views.evaluate((nav) => nav.scrollTo({ left: nav.scrollWidth }));
    await expect(page.getByTestId("prs-views-more")).toHaveCount(0);
    await expect(page.getByTestId("prs-views-fade-left")).toBeVisible();
    await views.evaluate((nav) => nav.scrollTo({ left: 0 }));

    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(375);

    for (const target of [
      page.getByRole("navigation", { name: "Saved views" }).getByRole("button").first(),
      page.getByTestId("list-section-turn-you").getByRole("button", { name: /Hide/ }),
    ]) {
      const b = await target.boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
    }
    // The turn strip is the groups' headers on a phone.
    await expect(page.getByRole("group", { name: "Whose turn" })).toBeHidden();
    await shot(page, "prs-phone-list");

    await row.getByRole("link").first().click();
    const panel = page.getByRole("dialog", { name: "Round cart totals per currency" });
    await expect(panel).toBeVisible();
    const pb = await panel.boundingBox();
    expect(pb!.width).toBeGreaterThanOrEqual(374);
    expect(pb!.height).toBeGreaterThanOrEqual(759);
    const close = panel.getByRole("button", { name: "Close the pull request" });
    expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await expect(panel.getByTestId("pr-checklist")).toBeVisible();
    await shot(page, "prs-phone-detail");
    await close.click();
    await expect(panel).toHaveCount(0);
  });
});

// The docs pictures (docs/public/images/pull-requests), at 1440 by 900: the
// list, one pull request open, and the list scoped to one repository. Only
// with E2E_DOCS_SHOTS_DIR set.
test("docs pictures of the list, a pull request open and one repository", async ({ page }) => {
  const docs = process.env.E2E_DOCS_SHOTS_DIR;
  test.skip(!docs, "E2E_DOCS_SHOTS_DIR is not set");
  fs.mkdirSync(docs!, { recursive: true });
  const take = async (name: string) => {
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(docs!, `${name}.png`) });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  // The list answers for the repository picked, as the backend does.
  await mockApi(page, { list: (url) => { const repo = url.searchParams.get("repo"); return prsPage(repo ? ROWS.filter((r) => r.repo === repo) : ROWS); } });
  await page.goto("/prs");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await take("prs-desktop");
  await page.locator("[data-pr-key='acme/web#212']").getByRole("link", { name: "Round cart totals per currency" }).click();
  await expect(page.getByRole("region", { name: "Round cart totals per currency" })).toContainText("Waits on");
  await take("prs-detail");
  await page.goto("/prs");
  await page.getByTestId("prs-scope-picker").click();
  await page.getByRole("option", { name: "acme/web" }).click();
  await expect(page.getByTestId("prs-scope-picker")).toContainText("web");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await take("prs-repo");
  // The repo picker open on the List.
  await page.goto("/prs");
  await expect(page.getByTestId("pr-row").first()).toBeVisible();
  await page.getByTestId("prs-scope-picker").click();
  await expect(page.getByRole("option", { name: "acme/web" })).toBeVisible();
  await take("prs-scope");
});
