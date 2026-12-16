import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { PrRow, PrsOverview, PrsPage } from "../src/lib/api";
import { many, page as prsPage, ROWS } from "./prs-data";
import { overview } from "./prs-overview-data";

// The Pull requests scope on both tabs (List /prs and Overview /prs/overview):
// one repo picker, "All repos" first, then every repo the installation can
// see (from /api/repos, not from the pull requests read so far); old
// `?org=` links; the menu anchored to its trigger; the older-backend and
// being-set-up states; and the List tab at three data sizes and four widths
// with nothing floating at rest and no sideways scroll. Every API call is
// answered here.

const ONE_OWNER = ["acme/web", "acme/api", "acme/checkout"];
const TWO_OWNERS = ["acme/web", "acme/api", "acme/checkout", "acme-labs/search", "acme-labs/recs"];

interface Backend {
  calls: string[];
  repos: string[];
  list: (url: URL) => PrsPage | number;
  overview: (url: URL) => PrsOverview | number;
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { calls: [], repos: ONE_OWNER, list: () => prsPage(), overview: () => overview("normal"), ...init };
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
    if (p === "/api/repos") return json(route, { repos: db.repos.map((name) => ({ name, enabled: true, ticket_source: "github" })) });
    if (p === "/api/prs") {
      const a = db.list(url);
      return typeof a === "number" ? json(route, { error: "nope" }, a) : json(route, a);
    }
    if (p === "/api/prs/overview") {
      const a = db.overview(url);
      return typeof a === "number" ? json(route, { error: "nope" }, a) : json(route, a);
    }
    return json(route, { error: `Not mocked: ${req.method()} ${p}` }, 404);
  });
  return db;
}

const calls = (db: Backend, path: string) => db.calls.filter((c) => c.startsWith(`GET ${path}?`) || c === `GET ${path}`);

/** No pull request read anywhere yet, but synced and done: the plain empty list. */
const nothing = () => prsPage([], { counts: { turn: {}, state: {}, repo: {}, org: {}, views: {} } });

const SHOTS = process.env.E2E_SHOTS_DIR;
async function shot(page: Page, name: string, fullPage = false) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Every repo the picker offers, by its full name (the option's title). */
async function offered(page: Page): Promise<string[]> {
  return page.getByTestId("combo-option").evaluateAll((els) => els.map((el) => el.getAttribute("data-option") ?? ""));
}

test.describe("the repo picker", () => {
  test("lists the installed repos even with no pull requests, and a pick filters the List", async ({ page }) => {
    const db = await mockApi(page, { list: nothing });
    await page.goto("/prs");
    const picker = page.getByTestId("prs-scope-picker");
    await expect(picker).toHaveText(/All repos$/);
    await picker.click();
    // All repos first, then every installed repo; one owner: no org anywhere.
    await expect.poll(() => offered(page)).toEqual(["*", "acme/api", "acme/checkout", "acme/web"]);
    await expect(page.getByTestId("combo-popover")).not.toContainText("acme ");
    await page.getByRole("option", { name: "acme/checkout" }).click();
    await expect(page).toHaveURL(/[?&]repo=acme%2Fcheckout/);
    await expect.poll(() => calls(db, "/api/prs").some((c) => /[?&]repo=acme%2Fcheckout/.test(c))).toBe(true);
    await expect(picker).toHaveText(/Repos: checkout$/);
    // The search narrows a long list.
    await picker.click();
    await page.getByTestId("combo-search").fill("web");
    await expect.poll(() => offered(page)).toEqual(["acme/web"]);
  });

  test("a pick filters the Overview the same way", async ({ page }) => {
    const db = await mockApi(page);
    await page.goto("/prs/overview");
    await expect(page.getByTestId("overview-headline")).toBeVisible();
    const picker = page.getByTestId("prs-scope-picker");
    await expect(picker).toHaveText(/All repos$/);
    await picker.click();
    await expect.poll(() => offered(page)).toEqual(["*", "acme/api", "acme/checkout", "acme/web"]);
    await page.getByRole("option", { name: "acme/web" }).click();
    await expect(page).toHaveURL(/[?&]repo=acme%2Fweb/);
    await expect.poll(() => calls(db, "/api/prs/overview").some((c) => /[?&]repo=acme%2Fweb/.test(c))).toBe(true);
    await expect(picker).toHaveText(/Repos: web$/);
  });

  test("more than one owner: repos grouped by owner, the owner as context, and an old ?org= link opens every repo under it", async ({ page }) => {
    const db = await mockApi(page, { repos: TWO_OWNERS });
    await page.goto("/prs?org=acme-labs");
    const picker = page.getByTestId("prs-scope-picker");
    await expect(picker).toHaveText(/acme-labs \/ All repos$/);
    await expect(page.getByTestId("prs-scope")).toHaveAttribute("data-scope", "owner");
    await expect.poll(() => calls(db, "/api/prs").some((c) => /[?&]org=acme-labs/.test(c))).toBe(true);
    await picker.click();
    const groups = page.getByTestId("combo-popover").getByTestId("combo-group");
    await expect(groups).toHaveCount(3);
    await expect(page.locator("[cmdk-group-heading]")).toHaveText(["acme", "acme-labs"]);
    await expect(page.getByRole("option", { name: "Every repo under acme-labs" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("option", { name: "acme-labs/search" }).click();
    await expect(page).toHaveURL(/[?&]repo=acme-labs%2Fsearch/);
    await expect(page).not.toHaveURL(/[?&]org=/);
    await expect(picker).toHaveText(/acme-labs \/ search$/);

    // The same old link on the Overview.
    await page.goto("/prs/overview?org=acme");
    await expect(page.getByTestId("prs-scope-picker")).toHaveText(/acme \/ All repos$/);
    await expect.poll(() => calls(db, "/api/prs/overview").some((c) => /[?&]org=acme(&|$)/.test(c))).toBe(true);
  });

  test("?org= with one owner is all repos, and the org is never shown", async ({ page }) => {
    const db = await mockApi(page);
    await page.goto("/prs?org=acme");
    await expect(page.getByTestId("prs-scope-picker")).toHaveText(/Repos: All repos$/);
    await expect(page.getByTestId("prs-scope")).toHaveAttribute("data-scope", "all");
    await expect.poll(() => calls(db, "/api/prs").length).toBeGreaterThan(0);
  });

  test("one repo only: All repos is still the default and no org is shown", async ({ page }) => {
    await mockApi(page, { repos: ["acme/web"], list: () => prsPage(ROWS.filter((r) => r.repo === "acme/web")) });
    await page.goto("/prs");
    const picker = page.getByTestId("prs-scope-picker");
    await expect(picker).toHaveText(/Repos: All repos$/);
    await picker.click();
    await expect.poll(() => offered(page)).toEqual(["*", "acme/web"]);
    await expect(page.locator("[cmdk-group-heading]")).toHaveText(["Repositories"]);
  });

  for (const [where, url] of [
    ["List", "/prs"],
    ["Overview", "/prs/overview"],
  ] as const) {
    for (const width of [1440, 1024]) {
      test(`the menu is anchored to its trigger on the ${where} at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await mockApi(page, { repos: TWO_OWNERS });
        await page.goto(url);
        const picker = page.getByTestId("prs-scope-picker");
        await expect(picker).toBeVisible();
        await page.waitForTimeout(200);
        await picker.click();
        const menu = page.getByTestId("combo-popover");
        await expect(menu).toBeVisible();
        const t = (await picker.boundingBox())!;
        const m = (await menu.boundingBox())!;
        expect(Math.abs(m.x - t.x)).toBeLessThanOrEqual(2);
        expect(m.width).toBeGreaterThanOrEqual(t.width - 0.5);
        expect(m.y).toBeGreaterThanOrEqual(t.y + t.height);
        if (where === "List") await shot(page, `list-picker-after-${width}`);
      });
    }
  }

  test("on a phone the picker is a sheet with the search first", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await mockApi(page, { repos: TWO_OWNERS });
    await page.goto("/prs");
    await expect(page.getByTestId("pr-row").first()).toBeVisible();
    const picker = page.getByTestId("prs-scope-picker");
    expect((await picker.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await picker.click();
    await expect(page.getByTestId("combo-sheet")).toBeVisible();
    await expect(page.getByTestId("combo-search")).toBeFocused();
    await shot(page, "list-picker-after-375");
  });
});

test.describe("states with nothing to show", () => {
  test("List, older backend: not available on this version yet, no controls and no zeros", async ({ page }) => {
    await mockApi(page, { list: () => 404 });
    await page.goto("/prs");
    const state = page.getByTestId("prs-not-available");
    await expect(state).toContainText("Pull requests is not available on this version yet");
    await expect(state).toContainText("An admin updates CoderHelm");
    await expect(state.getByRole("link", { name: "Open System settings" })).toHaveAttribute("href", /^\/settings\/system\/?$/);
    await expect(page.getByTestId("prs-turns")).toHaveCount(0);
    await expect(page.getByTestId("prs-views")).toHaveCount(0);
    await expect(page.getByTestId("prs-scope")).toHaveCount(0);
    await axe(page);
    await shot(page, "list-state-not-available");
  });

  test("List, being set up: says how far CoderHelm has read, with no zeros", async ({ page }) => {
    const backfill = [{ owner: "acme", months_read: 3, months_total: 12, done: false, repos: {} }];
    await mockApi(page, { list: () => ({ ...nothing(), synced_at: null, backfill }) });
    await page.goto("/prs");
    const state = page.getByTestId("prs-setting-up");
    await expect(state).toContainText("Pull requests is being set up");
    await expect(state).toContainText("CoderHelm is reading your repos (3 of 12 months of history).");
    await expect(state.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
    await expect(page.getByTestId("prs-turns")).toHaveCount(0);
    await expect(page.getByTestId("list-toolbar")).toHaveCount(0);
    // The picker still lists the installed repos.
    await expect(page.getByTestId("prs-scope-picker")).toBeVisible();
    await axe(page);
    await shot(page, "list-state-setting-up");
  });

  test("List, being set up without numbers: says it is reading the team's repos", async ({ page }) => {
    await mockApi(page, { list: () => ({ ...nothing(), synced_at: null }) });
    await page.goto("/prs");
    await expect(page.getByTestId("prs-setting-up-text")).toContainText("CoderHelm is reading your team's repos.");
    await expect(page.getByTestId("prs-setting-up").getByRole("progressbar")).not.toHaveAttribute("aria-valuenow", /.*/);
  });

  test("List, read and empty: no open pull requests, and no zero counts", async ({ page }) => {
    await mockApi(page, { list: nothing });
    await page.goto("/prs");
    await expect(page.getByTestId("list-empty")).toContainText("No open pull requests");
    await expect(page.getByTestId("prs-turns")).toHaveCount(0);
    await axe(page);
  });

  test("Overview, older backend: not available on this version yet", async ({ page }) => {
    await mockApi(page, { overview: () => 404 });
    await page.goto("/prs/overview");
    const state = page.getByTestId("overview-not-served");
    await expect(state).toContainText("The Pull requests overview is not available on this version yet");
    await expect(state).toContainText("An admin updates CoderHelm");
    await expect(state.getByRole("link", { name: "list" })).toHaveAttribute("href", /^\/prs\/?$/);
    await axe(page);
    await shot(page, "overview-state-not-available");
  });

  test("Overview, being set up: n of m repos read, never zero tiles or empty charts", async ({ page }) => {
    await mockApi(page, {
      overview: () => {
        const o = overview("empty");
        return { ...o, synced_at: null, history_read: false, first_read: { reading: true, repos_read: 5, repos_total: 14, done: false } };
      },
    });
    await page.goto("/prs/overview");
    const state = page.getByTestId("overview-setting-up");
    await expect(state).toContainText("Pull requests is being set up");
    await expect(state).toContainText("CoderHelm is reading your repos (5 of 14).");
    await expect(page.getByTestId("overview-headline")).toHaveCount(0);
    await expect(page.getByTestId("age-dot")).toHaveCount(0);
    await axe(page);
    await shot(page, "overview-state-setting-up");
  });

  for (const width of [320, 375]) {
    test(`the states have no sideways scroll at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const db = await mockApi(page, { list: () => 404, overview: () => 404 });
      for (const url of ["/prs", "/prs/overview"]) {
        await page.goto(url);
        await expect(page.getByTestId(url === "/prs" ? "prs-not-available" : "overview-not-served")).toBeVisible();
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      }
      db.list = () => ({ ...nothing(), synced_at: null });
      db.overview = () => overview("empty");
      await page.goto("/prs");
      await expect(page.getByTestId("prs-setting-up")).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.goto("/prs/overview");
      await expect(page.getByTestId("overview-empty")).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  }
});

const BIG_REPOS = [...TWO_OWNERS, "acme/admin", "acme/mobile", "acme/docs"];

/** Sparse: one repo, three pull requests. Medium: the usual nine over three repos. Big: 400 more over eight repos. */
const SIZES: Record<string, { repos: string[]; rows: PrRow[] }> = {
  sparse: { repos: ["acme/web"], rows: ROWS.filter((r) => r.repo === "acme/web").slice(0, 3) },
  medium: { repos: ONE_OWNER, rows: ROWS },
  big: {
    repos: BIG_REPOS,
    rows: [
      ...ROWS,
      ...many(400).map((r, i): PrRow => {
        const repo = BIG_REPOS[i % BIG_REPOS.length];
        return { ...r, repo, org: repo.split("/")[0], key: `${repo}#${r.number}`, url: `https://github.com/${repo}/pull/${r.number}`, turn: (["you", "coderhelm", "person", "machines"] as const)[i % 4] };
      }),
    ],
  },
};

/** Anything floating that nobody opened: a tooltip, a popper or a dialog. */
async function floating(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="tooltip"], [data-radix-popper-content-wrapper], [role="dialog"], [data-popover]'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0;
      })
      .map((el) => el.outerHTML.slice(0, 120)),
  );
}

for (const [size, data] of Object.entries(SIZES)) {
  for (const width of [1440, 1280, 1024, 375]) {
    test(`List polish, ${size} data at ${width}: nothing floats at rest, nothing scrolls sideways, labels stay whole`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockApi(page, { repos: data.repos, list: () => prsPage(data.rows) });
      await page.goto("/prs");
      await expect(page.getByTestId("pr-row").first()).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      expect(await floating(page)).toEqual([]);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      if (width > 640) {
        // The turn strip fits on one line from 1024 up.
        const tops = await page.getByTestId("prs-turns").locator("button").evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size);
        expect(tops).toBe(1);
      }
      // The picker is no taller than the other controls and no label is cut.
      const cut = await page.getByTestId("prs-scope-picker").evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(cut).toBe(false);
      await shot(page, `list-polish-${size}-${width}`);
    });
  }
}
