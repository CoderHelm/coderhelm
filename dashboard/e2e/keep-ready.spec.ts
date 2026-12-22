import { expect, test, type Page, type Route } from "@playwright/test";
import { quietForYou } from "./foryou-data";

// Asking CoderHelm to get a pull request ready to merge: the card on the
// pull request's page, and the two settings. Every API call is answered here.

const REPO = "fernway/shop";

type Care = Record<string, unknown>;

const OFF: Care = { state: "off", message: "CoderHelm isn't working on this pull request.", care: null };

const facts = (over: Care = {}) => ({
  status: "Fixing the failing checks",
  run_id: "01KEEPREADY",
  started_by: "dana-ortiz",
  started_at: new Date().toISOString(),
  red: [],
  red_on_base: [],
  base: "main",
  open_comments: 0,
  needs: null,
  tried: [],
  ...over,
});

const ON: Care = {
  state: "on",
  message: "Fixing the failing checks",
  care: facts({ red: ["unit tests"], red_on_base: ["link check"], open_comments: 1 }),
};

interface Db {
  care: Care;
  answer: (keep: boolean) => Care;
  settings: { mine: boolean; github_login: string | null; repos_off: string[] };
  role: string;
  sent: { path: string; body: unknown }[];
  gate: string;
  /** An install whose server doesn't have it yet. */
  old: boolean;
}

async function mock(page: Page, over: Partial<Db> = {}): Promise<Db> {
  const db: Db = {
    care: OFF,
    answer: (keep) => (keep ? ON : { state: "stopped", message: "Stopped", care: facts({ status: "Stopped" }) }),
    settings: { mine: false, github_login: "dana-ortiz", repos_off: [] },
    role: "admin",
    sent: [],
    gate: "waiting_ci",
    old: false,
    ...over,
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (db.old && p.startsWith("/api/prs/care")) return json(route, { error: "not found" }, 404);
    if (req.method() !== "GET") {
      const body = JSON.parse(req.postData() || "{}");
      db.sent.push({ path: p, body });
      if (p === "/api/prs/care") {
        const r = db.answer(body.keep);
        if (r.state !== "refused") db.care = r;
        return json(route, r);
      }
      if (p === "/api/prs/care/mine") return json(route, { mine: (db.settings.mine = body.on) });
      if (p === "/api/prs/care/repo") return json(route, body);
    }
    if (p === "/api/prs/care") return json(route, db.care);
    if (p === "/api/prs/care/settings") return json(route, db.settings);
    if (p === "/api/foryou") return json(route, quietForYou());
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana-ortiz", email: "dana@fernway.example", avatar_url: "", role: db.role });
    if (p === "/api/repos") return json(route, { repos: [{ name: REPO, enabled: true, ticket_source: "github" }] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    if (p === "/api/reviewer/org-config") return json(route, { instructions: "" });
    if (p.startsWith("/api/reviewer/config/")) return json(route, { enabled: true, trigger: "label", label: "ch-review" });
    if (p === "/api/reviewer/gate") {
      return json(route, { repo: REPO, pr_number: 41, pr_title: "Show the delivery date in the basket", auto_merge: false, status: db.gate, gate: null, group: "waiting", can_control: true });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

const shot = async (page: Page, name: string) => {
  const dir = process.env.E2E_SHOTS_DIR;
  if (!dir) return;
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${name}-${w}.png`, fullPage: true });
  }
};

const noSideways = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

const PR = `/reviewer/pr?repo=${REPO}&pr=41`;

test("a pull request is started, says what it is doing, and stops", async ({ page }) => {
  const db = await mock(page);
  await page.goto(PR);
  const card = page.getByTestId("keep-ready");
  await expect(card.getByRole("button", { name: "Get it ready" })).toBeVisible();
  expect(db.sent).toEqual([]);
  // Auto-merge is off here and has nothing to tell: one line, no empty boxes.
  await expect(page.getByTestId("auto-merge-off")).toHaveText("Auto-merge is off for this repo. Turn it on in Reviewer settings.");
  await expect(page.getByText("What it waits on")).toHaveCount(0);
  await expect(page.getByText("Stops and re-arms")).toHaveCount(0);
  await shot(page, "keep-ready-off");
  await card.getByRole("button", { name: "Get it ready" }).click();
  await expect(card).toHaveAttribute("data-state", "on");
  await expect(card.getByText("Fixing the failing checks")).toBeVisible();
  await expect(card.getByTestId("keep-ready-facts").getByRole("listitem")).toHaveText([
    "Failing because of this pull request: unit tests",
    "Failing on main too: link check. Left alone.",
    "1 review comment to answer",
  ]);
  await expect(card.getByRole("link", { name: "See the run" })).toHaveAttribute("href", /01KEEPREADY/);
  await shot(page, "keep-ready-on");
  await card.getByRole("button", { name: "Stop" }).click();
  await expect(card).toHaveAttribute("data-state", "stopped");
  await expect(card.getByRole("button", { name: "Start again" })).toBeVisible();
  expect(db.sent).toEqual([
    { path: "/api/prs/care", body: { repo: REPO, number: 41, keep: true } },
    { path: "/api/prs/care", body: { repo: REPO, number: 41, keep: false } },
  ]);
  await noSideways(page);
});

test("a fix that waits is said as written, never as nothing found", async ({ page }) => {
  const care = facts({ red: ["unit tests"], unpushed: "ran out of time before its checks finished" });
  await mock(page, { care: { state: "on", message: "Fixing the failing checks", care } });
  await page.goto(PR);
  await expect(page.getByTestId("keep-ready-facts").getByRole("listitem")).toHaveText([
    "Failing because of this pull request: unit tests",
    "A fix is written and not pushed yet: ran out of time before its checks finished",
  ]);
  await shot(page, "keep-ready-unpushed");
  await noSideways(page);
});

test("a question is answered under it, and the work goes on", async ({ page }) => {
  const db = await mock(page, {
    care: {
      state: "handed_over",
      message: "Needs an answer",
      care: facts({
        status: "Needs an answer",
        red: ["unit tests"],
        needs: "Should a basket with two delivery dates show the later one, or both?",
        tried: ["Showed the later date: the basket test expects both", "Showed both: the email test expects one"],
      }),
    },
  });
  await page.goto(PR);
  const card = page.getByTestId("keep-ready");
  await expect(card.getByText("Should a basket with two delivery dates")).toBeVisible();
  await expect(card.getByText("Showed both: the email test expects one")).toBeVisible();
  // It hasn't stopped, so nothing starts again: it is answered or stopped.
  await expect(card.getByRole("button", { name: "Start again" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Stop" })).toBeVisible();
  await shot(page, "keep-ready-handover");
  await noSideways(page);
  await card.getByRole("button", { name: "Answer" }).click();
  await expect(card.getByRole("alert")).toHaveText("Write your answer first.");
  expect(db.sent).toEqual([]);
  await card.getByLabel("Your answer").fill("  Show both dates.  ");
  await card.getByRole("button", { name: "Answer" }).click();
  await expect(card).toHaveAttribute("data-state", "on");
  await expect(card.getByLabel("Your answer")).toHaveCount(0);
  expect(db.sent).toEqual([{ path: "/api/prs/care", body: { repo: REPO, number: 41, keep: true, answer: "Show both dates." } }]);
});

test("a refusal says why and changes nothing", async ({ page }) => {
  await mock(page, {
    answer: () => ({ state: "refused", reason: "no_github_login", message: "Link your GitHub account on the For you page first, so GitHub can say what you may do on this pull request.", care: null }),
  });
  await page.goto(PR);
  const card = page.getByTestId("keep-ready");
  await card.getByRole("button", { name: "Get it ready" }).click();
  await expect(card.getByTestId("keep-ready-problem")).toContainText("Link your GitHub account");
  await expect(card.getByRole("link", { name: "Link GitHub" })).toBeVisible();
  await expect(card).toHaveAttribute("data-state", "off");
  await shot(page, "keep-ready-refused");
});

test("a person turns it on for all their own pull requests", async ({ page }) => {
  const db = await mock(page, { role: "member" });
  await page.goto("/reviewer/config?scope=all");
  await expect(page.getByRole("switch", { name: "Get all my pull requests ready to merge" })).toHaveCount(0);
  await page.getByTestId("per-repo-note").getByRole("link", { name: "Your account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pull requests" })).toBeVisible();
  const mine = page.getByRole("switch", { name: "Get all my pull requests ready to merge" });
  await expect(mine).not.toBeChecked();
  await mine.click();
  await expect(mine).toBeChecked();
  await expect(page.getByTestId("keep-ready-mine")).toContainText("When you open or update a pull request");
  expect(db.sent).toEqual([{ path: "/api/prs/care/mine", body: { on: true } }]);
  await shot(page, "keep-ready-mine");
  await noSideways(page);
});

test("an admin forbids it on a repository, and a member can't", async ({ page }) => {
  const db = await mock(page);
  await page.goto(`/reviewer/config?repo=${REPO}`);
  const allow = page.getByRole("switch", { name: "Let people ask CoderHelm to get a pull request ready" });
  await expect(allow).toBeChecked();
  await allow.click();
  await expect(allow).not.toBeChecked();
  expect(db.sent).toEqual([{ path: "/api/prs/care/repo", body: { repo: REPO, allowed: false } }]);
  await shot(page, "keep-ready-repo");
  db.role = "member";
  await page.reload();
  await expect(allow).toBeDisabled();
});

test("on an install whose server doesn't have it yet, nothing of it shows and nothing fails", async ({ page }) => {
  const broken: string[] = [];
  page.on("pageerror", (e) => broken.push(e.message));
  const db = await mock(page, { old: true });
  const asked = (path: string) => page.waitForResponse((r) => new URL(r.url()).pathname === path);

  let answer = asked("/api/prs/care");
  await page.goto(PR);
  expect((await answer).status()).toBe(404);
  await expect(page.getByTestId("auto-merge-off")).toBeVisible();
  await expect(page.getByTestId("keep-ready")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);

  answer = asked("/api/prs/care/settings");
  await page.goto("/reviewer/config?scope=all");
  await answer;
  await expect(page.getByTestId("per-repo-note")).toBeVisible();
  await expect(page.getByTestId("per-repo-note")).not.toContainText("Your account");

  answer = asked("/api/prs/care/settings");
  await page.goto(`/reviewer/config?repo=${REPO}`);
  await answer;
  await expect(page.getByTestId("keep-ready-repo")).toHaveCount(0);

  await page.goto("/settings/notifications");
  await expect(page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Security" })).toBeVisible();
  await expect(page.locator('a[href^="/settings/pull-requests"]')).toHaveCount(0);

  await page.goto("/settings/pull-requests");
  await expect(page.getByText("This install doesn't have this yet. It comes with its next update.")).toBeVisible();
  expect(db.sent).toEqual([]);
  expect(broken).toEqual([]);
});
