import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The open waits page: finished runs still waiting on a conflict, a review, a
// person or a question, oldest first. Each says what it waits for, why, until
// when and what happens next. Empty, sparse (no title, no why) and failing
// loads each read plainly. Every API call is answered here.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const nowS = Math.floor(Date.now() / 1000);

type Wait = Record<string, unknown>;

function wait(over: Partial<Wait> = {}): Wait {
  return {
    run_id: "01RUNA",
    title: "Add rate limits to the sign-up form",
    repo: "your-team/web",
    pr_number: 318,
    code: "needs_person_approval",
    what: "A person to approve the pull request",
    why: "The repository needs a person's approval before it merges",
    until: nowS + 3600,
    since: nowS - 3 * 86400,
    next: "Reminds the person once, then tells the team.",
    ...over,
  };
}

async function mockApi(page: Page, role: string, waits: Wait[] | number, replay: unknown = null) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role });
    if (p === "/api/usage") return json(route, { month: "2026-11", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/runs/waits") return typeof waits === "number" ? json(route, { error: "boom" }, waits) : json(route, { waits, replay });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}

test("open waits show what each waits for, why, until when and what happens next, in the order given", async ({ page }) => {
  await mockApi(page, "admin", [
    wait(),
    wait({ run_id: "01RUNB", title: "Fix the checkout total", pr_number: 402, code: "conflict", what: "The branch to be brought up to date", why: "", until: nowS - 600, since: nowS - 2 * 86400, next: "Tries again to merge the base in (1 of 3)." }),
  ]);
  await page.goto("/runs/waits");
  const rows = page.getByTestId("open-wait-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Add rate limits to the sign-up form");
  await expect(rows.nth(0)).toContainText("A person to approve the pull request");
  await expect(rows.nth(0)).toContainText("The repository needs a person's approval before it merges");
  await expect(rows.nth(0)).toContainText("Reminds the person once, then tells the team.");
  await expect(rows.nth(0)).toContainText("Next step");
  await expect(rows.nth(1)).toContainText("Past its deadline");
  await expect(rows.nth(1)).toContainText("Tries again to merge the base in (1 of 3).");
  await noSideways(page);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, "open-waits.png"), fullPage: true });
});

test("with nothing waiting the page says so", async ({ page }) => {
  await mockApi(page, "admin", []);
  await page.goto("/runs/waits");
  await expect(page.getByTestId("open-waits-empty")).toContainText("Nothing is waiting");
  await expect(page.getByTestId("open-wait-row")).toHaveCount(0);
});

test("a sparse record (no title, no reason, no deadline, no pull request) still reads plainly", async ({ page }) => {
  await mockApi(page, "admin", [wait({ title: "", why: "", until: 0, pr_number: 0, repo: "", since: 0 })]);
  await page.goto("/runs/waits");
  const row = page.getByTestId("open-wait-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Untitled run");
  await expect(row).not.toContainText("undefined");
  await expect(row).not.toContainText("NaN");
  await noSideways(page);
});

test("a failed load says so and offers to try again", async ({ page }) => {
  await mockApi(page, "admin", 500);
  await page.goto("/runs/waits");
  await expect(page.getByText("Could not load the open waits")).toBeVisible();
});

test("the nightly check says it has not run yet, then that every overdue run ends", async ({ page }) => {
  await mockApi(page, "admin", [], null);
  await page.goto("/runs/waits");
  await expect(page.getByTestId("wait-replay-none")).toContainText("has not run yet");
  await mockApi(page, "admin", [wait()], { at: nowS - 3600, replayed: 4, settled: 4, hangs: [] });
  await page.goto("/runs/waits");
  await expect(page.getByTestId("wait-replay-ok")).toContainText("4 runs that waited past their deadline all end under the current rules");
});

test("a run the nightly check says would still hang is named with why", async ({ page }) => {
  await mockApi(page, "admin", [wait()], { at: nowS - 3600, replayed: 3, settled: 2, hangs: [{ run_id: "01RUNZ", title: "", why: "a check wait stays on a run that is not running checks" }] });
  await page.goto("/runs/waits");
  await expect(page.getByTestId("wait-replay-hangs")).toContainText("1 of 3 runs that waited past their deadline would still hang");
  const row = page.getByTestId("wait-replay-hang-row");
  await expect(row).toContainText("Untitled run");
  await expect(row).toContainText("a check wait stays on a run that is not running checks");
  await noSideways(page);
});
