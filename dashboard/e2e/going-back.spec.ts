import { expect, test, type Page, type Route } from "@playwright/test";
import { openCourse } from "./navigator-data";
import { mockWideApi } from "./wide-data";

// Going into a page and back out: the page before is there at once, at the
// same place, with its filters, and nothing loads the whole app again.

const SLOW_MS = 500;

async function start(page: Page) {
  await mockWideApi(page);
  // Every answer takes a while, so anything that waits for one is seen waiting.
  await page.route((u) => u.hostname === "localhost" && /^\/(api|auth)\//.test(u.pathname), async (r) => {
    await new Promise((x) => setTimeout(x, SLOW_MS));
    await r.fallback();
  });
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("ch-landed", "1");
    } catch {
      /* ignore */
    }
  });
}

/** Marks this load of the app: gone when the browser loads it again. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { __same: boolean }).__same = true));
const same = (page: Page) => page.evaluate(() => (window as unknown as { __same?: boolean }).__same === true);

/** Watches the page from now on for a visible placeholder. */
async function watchForGrey(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __grey: number };
    w.__grey = 0;
    const tick = () => {
      for (const e of document.querySelectorAll<HTMLElement>("main .skeleton")) if (e.offsetWidth && Number(getComputedStyle(e).opacity) > 0.05) w.__grey++;
      requestAnimationFrame(tick);
    };
    tick();
  });
}
const grey = (page: Page) => page.evaluate(() => (window as unknown as { __grey: number }).__grey);

test("back to a list shows it at once, where you left it", async ({ page }) => {
  await start(page);
  await page.goto("/voyages");
  const row = page.locator('main a[href*="/voyages/detail"]').first();
  await expect(row).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 280));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  const y = await page.evaluate(() => window.scrollY);
  await row.evaluate((e: HTMLElement) => e.click());
  await expect(page).toHaveURL(/\/voyages\/detail/);
  await expect(page.locator("main h1").first()).toBeVisible();
  await watchForGrey(page);
  await page.getByTestId("topbar-back-wide").click();
  await expect(page).toHaveURL(/\/voyages\/?$/);
  // Shorter than any answer takes: what is shown was kept.
  await expect(row).toBeAttached({ timeout: SLOW_MS - 100 });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
  await page.waitForTimeout(SLOW_MS * 2);
  expect(await grey(page)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
});

test("Back leaves a run in one press, past its tabs, to the list with its filter", async ({ page }) => {
  await start(page);
  await page.goto("/?status=failed");
  await page.locator('main a[href*="/runs/detail"]').first().click();
  const tabs = page.getByRole("navigation", { name: "Run views" });
  await tabs.getByRole("link", { name: "Details" }).click();
  await expect(page).toHaveURL(/tab=details/);
  await tabs.getByRole("link", { name: "Agent log" }).click();
  await expect(page).toHaveURL(/tab=log/);
  // The browser's own Back still goes one view at a time.
  await page.goBack();
  await expect(page).toHaveURL(/tab=details/);
  const back = page.getByTestId("topbar-back-wide");
  await expect(back).toHaveAccessibleName("Back to Runs");
  await back.click();
  await expect(page).toHaveURL(/\/\?status=failed$/);

  // The name of the list above the page goes to the same place.
  await page.locator('main a[href*="/runs/detail"]').first().click();
  await expect(tabs).toBeVisible();
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Runs", exact: true }).click();
  await expect(page).toHaveURL(/\/\?status=failed$/);
});

test("opened from outside, Back goes one level up; with nowhere to go it is off", async ({ page }) => {
  await start(page);
  await page.goto("/");
  await expect(page.getByTestId("topbar-back-wide")).toBeDisabled();
  await page.goto("about:blank");
  const fresh = await page.context().newPage();
  await start(fresh);
  await fresh.goto("/runs/detail?id=01RUNWIDE00000000000000005");
  const back = fresh.getByTestId("topbar-back-wide");
  await expect(back).toHaveAccessibleName("Back to Runs");
  await back.click();
  await expect(fresh).toHaveURL(/localhost:\d+\/$/);
});

test("a run's tabs don't move once they are there, and a tab opens where you are", async ({ page }) => {
  await start(page);
  await page.goto("/");
  await page.locator('main a[href*="/runs/detail"]').first().click();
  const tabs = page.getByRole("navigation", { name: "Run views" });
  await expect(tabs).toBeVisible();
  const at = (await tabs.boundingBox())!.y;
  await page.waitForTimeout(SLOW_MS * 3);
  expect(Math.abs((await tabs.boundingBox())!.y - at)).toBeLessThan(4);
  await page.evaluate(() => window.scrollTo(0, 260));
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(100);
  await tabs.getByRole("link", { name: "Details" }).click();
  await expect(page).toHaveURL(/tab=details/);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(Math.min(y, 100));
});

test("a row in For you opens inside the app", async ({ page }) => {
  await start(page);
  await page.goto("/foryou");
  const row = page.locator('main a[href*="/runs/detail"]').first();
  await expect(row).toBeVisible();
  await mark(page);
  await row.click();
  await expect(page).toHaveURL(/\/runs\/detail/);
  expect(await same(page)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/foryou/);
  expect(await same(page)).toBe(true);
  await expect(row).toBeVisible({ timeout: SLOW_MS - 100 });
});

const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** Runs in pages of 10, from a list the test can change; `down` makes the read fail. */
async function pagedRuns(page: Page) {
  const db = { down: false, ids: Array.from({ length: 25 }, (_, i) => `R${String(i + 1).padStart(2, "0")}`) };
  const at = new Date().toISOString();
  await page.route((u) => u.pathname === "/api/runs", async (r) => {
    await new Promise((x) => setTimeout(x, SLOW_MS));
    if (db.down) return json(r, { error: "down" }, 500);
    const from = Number(new URL(r.request().url()).searchParams.get("cursor") ?? 0);
    const next = from + 10 < db.ids.length ? String(from + 10) : null;
    return json(r, {
      runs: db.ids.slice(from, from + 10).map((id) => ({ run_id: id, status: "completed", title: `Task ${id}`, repo: "acme/web", ticket_id: id, created_at: at, updated_at: at })),
      next,
    });
  });
  return db;
}

test("after Load more, back shows every row, and one that is gone leaves", async ({ page }) => {
  await start(page);
  const db = await pagedRuns(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("Task R20")).toBeVisible();
  await page.getByText("Task R15").click();
  await expect(page).toHaveURL(/\/runs\/detail/);
  db.ids = db.ids.filter((x) => x !== "R12");
  await page.getByTestId("topbar-back-wide").click();
  await expect(page.getByText("Task R20")).toBeVisible({ timeout: SLOW_MS - 100 });
  // Read again, both pages: the row that left the list is gone, the rest stays.
  await expect(page.getByText("Task R12")).toHaveCount(0);
  await expect(page.getByText("Task R21")).toBeVisible();
  await expect(page.getByText("Task R22")).toHaveCount(0);
});

test("a list that couldn't be read again says so, and Try again reads it", async ({ page }) => {
  await start(page);
  const db = await pagedRuns(page);
  await page.goto("/");
  await page.getByText("Task R03").click();
  await expect(page).toHaveURL(/\/runs\/detail/);
  db.down = true;
  await page.getByTestId("topbar-back-wide").click();
  await expect(page.getByTestId("list-stale")).toBeVisible();
  await expect(page.getByText("Task R03")).toBeVisible();
  db.down = false;
  await page.getByTestId("list-stale").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("list-stale")).toHaveCount(0);
});

test("a plan that was deleted doesn't come back", async ({ page }) => {
  await start(page);
  let deleted = false;
  await page.route((u) => /^\/api\/plans\/[^/]+$/.test(u.pathname), async (r) => {
    if (r.request().method() === "DELETE") {
      deleted = true;
      return json(r, {});
    }
    return deleted ? json(r, { error: "not found" }, 404) : r.fallback();
  });
  await page.goto("/plans");
  await page.locator('main a[href*="/plans/detail"]').first().click();
  await page.locator("main").getByRole("button", { name: /^More/ }).first().click();
  await page.getByRole("menuitem", { name: "Delete plan" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/plans\/?$/);
  await page.goBack();
  await expect(page.getByText("Plan not found")).toBeVisible();
});

test("Navigator says when Jira refuses, whatever it showed before", async ({ page }) => {
  await openCourse(page);
  const refused = page.getByTestId("navigator-not-connected");
  const go = (href: string) => page.evaluate((h) => (window as unknown as { next: { router: { push(x: string): void } } }).next.router.push(h), href);
  await expect(refused).toHaveCount(0);
  let refuse = false;
  await page.route((u) => u.pathname === "/api/navigator", (r) => (refuse ? json(r, { error: "Jira isn't connected.", code: "jira_not_connected" }, 409) : r.fallback()));
  // To another board and back to the first, which is kept, on the same visit.
  const other = page.waitForResponse((r) => /\/api\/navigator\?.*board=b2/.test(r.url()));
  await go("/navigator?board=b2");
  await other;
  await page.waitForTimeout(300);
  refuse = true;
  await go("/navigator");
  await expect(refused).toBeVisible();
});

test("pull requests added with Load more stay through a refresh and on the way back", async ({ page }) => {
  await start(page);
  await page.clock.install();
  let reads = 0;
  await page.route((u) => u.pathname === "/api/prs", async (r) => {
    const from = Number(new URL(r.request().url()).searchParams.get("cursor") ?? 0);
    if (!from) reads++;
    const at = "2026-01-05T10:00:00Z";
    const prs = Array.from({ length: 100 }, (_, i) => ({
      key: `acme/web#${from + i + 1}`, repo: "acme/web", number: from + i + 1, title: `Change ${from + i + 1}`, url: "https://github.com/acme/web/pull/1",
      author: "dana", state: "open", draft: false, turn: "you", reason: "", since: at, updated_at: at, created_at: at, labels: [], reviewers: [],
    }));
    return json(r, { prs, next: from < 200 ? String(from + 100) : null, viewer: "dana", counts: { you: 300 } });
  });
  await page.goto("/prs");
  const more = page.getByRole("button", { name: "Load more" });
  await expect(more).toBeVisible();
  const height = () => page.evaluate(() => document.querySelector("main")!.scrollHeight);
  const one = await height();
  await more.click();
  await expect.poll(height).toBeGreaterThan(one * 1.5);
  const two = await height();
  const before = reads;
  await page.clock.runFor(31_000);
  await expect.poll(() => reads).toBeGreaterThan(before);
  await page.clock.runFor(2_000);
  expect(await height()).toBeGreaterThan(two * 0.95);
});

test("a settings text is there at once on the way back, and nobody types into the old one", async ({ page }) => {
  await start(page);
  let text = "First text";
  await page.route((u) => u.pathname === "/api/instructions/global", async (r) => {
    await new Promise((x) => setTimeout(x, SLOW_MS));
    return json(r, { content: text });
  });
  await page.goto("/settings/instructions");
  await expect(page.locator("main").getByText("First text").first()).toBeVisible();
  await page.getByRole("link", { name: "Notifications" }).first().click();
  await expect(page).toHaveURL(/notifications/);
  text = "Second text";
  await page.goBack();
  await expect(page.locator("main [inert]").getByText("First text").first()).toBeVisible({ timeout: SLOW_MS - 100 });
  await expect(page.locator("main").getByText("Second text").first()).toBeVisible();
  await expect(page.locator("main [inert]")).toHaveCount(0);
});

test("Load more waits for a new filter's own rows", async ({ page }) => {
  await start(page);
  const asked: string[] = [];
  await page.route((u) => u.pathname === "/api/prs", async (r) => {
    const s = new URL(r.request().url()).searchParams;
    const q = s.get("q") ?? "";
    const from = Number(s.get("cursor") ?? 0);
    if (from) asked.push(`${q}:${from}`);
    if (q) await new Promise((x) => setTimeout(x, SLOW_MS));
    const at = "2026-01-05T10:00:00Z";
    const prs = Array.from({ length: 100 }, (_, i) => ({
      key: `acme/${q || "web"}#${from + i + 1}`, repo: `acme/${q || "web"}`, number: from + i + 1, title: `${q || "Any"} change ${from + i + 1}`, url: "https://github.com/acme/web/pull/1",
      author: "dana", state: "open", draft: false, turn: "you", reason: "", since: at, updated_at: at, created_at: at, labels: [], reviewers: [],
    }));
    return json(r, { prs, next: from < 200 ? String(from + 100) : null, viewer: "dana", counts: { you: 300 } });
  });
  await page.goto("/prs");
  const more = page.getByRole("button", { name: "Load more" });
  await expect(more).toBeEnabled();
  await page.getByRole("searchbox", { name: "Search pull requests" }).fill("api");
  await expect(more).toBeDisabled();
  await expect(more).toBeEnabled();
  await expect(page.getByText("api change 1", { exact: true }).first()).toBeVisible();
  await more.click();
  await expect.poll(() => asked).toEqual(["api:100"]);
});
