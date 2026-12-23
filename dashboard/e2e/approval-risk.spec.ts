import { expect, test, type Page, type Route } from "@playwright/test";
import { quietForYou } from "./foryou-data";
import { keepReadyOff } from "./keep-ready-data";

// Approval by risk: the ratings beside what people did, the setting on each
// repository, and the card on a pull request. Every API call is answered here.

const REPO = "fernway/shop";
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const LOW_REASONS = [
  { about: "size", level: "low", text: "35 changed lines in 2 files" },
  { about: "tests", level: "low", text: "Changes tests with the code" },
  { about: "history", level: "low", text: "No revert of a change to these files is known in the last 90 days" },
  { about: "owners", level: "low", text: "No code owner is set for these files" },
];

const nobody = { approved_by: [], changes_by: [], merged: false, closed: false, reverted_by: null };

const rating = (over: Record<string, unknown> = {}) => ({
  repo: REPO,
  number: 41,
  title: "Show the delivery date in the basket",
  author: "dana-ortiz",
  head_sha: "4f1c2ab90d5e6f7081920a3b4c5d6e7f80910a1b",
  base: "main",
  risk: "low",
  reasons: LOW_REASONS,
  would_approve: true,
  blocked_by: [],
  policy: { from_file: true, base_sha: "aa11", error: null },
  rated_at: ago(3),
  approved_by_coderhelm: false,
  people: nobody,
  beside: "open",
  ...over,
});

const RATINGS = [
  rating(),
  rating({ number: 39, title: "Shorten the empty basket message", author: "sam-lee", rated_at: ago(26), people: { ...nobody, approved_by: ["dana-ortiz"], merged: true, closed: true }, beside: "same" }),
  rating({ number: 36, title: "Round the shipping estimate", rated_at: ago(50), people: { ...nobody, changes_by: ["sam-lee"] }, beside: "people_disagreed" }),
  rating({
    number: 35,
    title: "Keep people signed in for a week",
    author: "sam-lee",
    risk: "high",
    rated_at: ago(70),
    would_approve: false,
    reasons: [{ about: "touches", level: "high", text: "Touches sign in: `src/auth/session.ts`" }, ...LOW_REASONS],
    blocked_by: ["Its risk is high. Only low risk changes are approved without a person.", "`src/auth/session.ts` has code owners. They decide."],
    beside: "left_to_people",
  }),
];

interface Db {
  ratings: unknown[];
  one: unknown;
  modes: Record<string, string>;
  role: string;
  sent: unknown[];
  old: boolean;
}

async function mock(page: Page, over: Partial<Db> = {}): Promise<Db> {
  const db: Db = { ratings: RATINGS, one: { state: "rated", mode: "watch", rating: rating() }, modes: {}, role: "admin", sent: [], old: false, ...over };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (db.old && p.startsWith("/api/prs/risk")) return json(route, { error: "not found" }, 404);
    if (p === "/api/prs/risk/mode") {
      const body = JSON.parse(req.postData() || "{}");
      db.sent.push(body);
      return json(route, body);
    }
    if (p === "/api/prs/risk/list") {
      const some = db.ratings.length > 0;
      return json(route, {
        days: 90,
        counts: some ? { rated: 4, would_approve: 3, same: 1, people_disagreed: 1, open: 1, low: 3, medium: 0, high: 1 } : { rated: 0, would_approve: 0, same: 0, people_disagreed: 0, open: 0, low: 0, medium: 0, high: 0 },
        pull_requests: db.ratings,
        modes: db.modes,
        default_mode: "watch",
        policy_path: ".coderhelm/approvals.yml",
        may_change: db.role === "admin",
      });
    }
    if (p === "/api/prs/risk") return json(route, db.one);
    const off = keepReadyOff(p);
    if (off) return json(route, off);
    if (p === "/api/foryou") return json(route, quietForYou());
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana-ortiz", email: "dana@fernway.example", avatar_url: "", role: db.role });
    if (p === "/api/repos") return json(route, { repos: [REPO, "fernway/api"].map((name) => ({ name, enabled: true, ticket_source: "github" })) });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    if (p === "/api/reviewer/gate") {
      return json(route, { repo: REPO, pr_number: 41, pr_title: "Show the delivery date in the basket", auto_merge: false, status: "waiting_ci", gate: null, group: "waiting", can_control: true });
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
  await page.setViewportSize({ width: 1440, height: 900 });
};

const noSideways = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test("the ratings show beside what people did", async ({ page }) => {
  await mock(page);
  await page.goto("/reviewer/risk");
  await expect(page.getByTestId("risk-counts")).toHaveText(
    "Your policy allows 3 of the 4 pull requests rated in the last 90 days. Of those, people agreed on 1, disagreed on 1, 1 still open.",
  );
  const rows = page.getByTestId("risk-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("dana-ortiz approved, merged");
  await expect(rows.nth(1)).toContainText("Would approve");
  await expect(rows.nth(3)).toContainText("Left to people");
  await rows.nth(3).getByRole("button", { name: /reasons for shop #35/i }).click();
  await expect(rows.nth(3).getByTestId("risk-reasons").getByRole("listitem").first()).toHaveText("Touches sign in: src/auth/session.ts (high)");
  await expect(rows.nth(3).getByTestId("risk-blocked").getByRole("listitem")).toHaveCount(2);
  await shot(page, "risk-list");
  await noSideways(page);
  await page.goto("/reviewer/risk?show=disagreed");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("sam-lee asked for changes");
});

test("approving starts off, and an admin turns it on after being told what it does", async ({ page }) => {
  const db = await mock(page);
  await page.goto("/reviewer/risk?view=settings");
  const row = page.getByTestId("risk-repo").filter({ hasText: REPO });
  await expect(row).toHaveAttribute("data-mode", "watch");
  await shot(page, "risk-settings");
  const pick = async (name: string) => {
    await row.getByRole("combobox", { name: `What CoderHelm does on ${REPO}` }).click();
    await page.getByRole("option", { name, exact: true }).click();
  };
  await pick("Approve");
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("some may merge without a person");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toHaveAttribute("data-mode", "watch");
  expect(db.sent).toEqual([]);
  await pick("Approve");
  await page.getByRole("button", { name: "Let it approve" }).click();
  await expect(row).toHaveAttribute("data-mode", "approve");
  // Turning it off asks nothing.
  await pick("Off");
  await expect(row).toHaveAttribute("data-mode", "off");
  expect(db.sent).toEqual([
    { repo: REPO, mode: "approve" },
    { repo: REPO, mode: "off" },
  ]);
  await noSideways(page);
});

test("someone who isn't an admin reads the setting and can't change it", async ({ page }) => {
  await mock(page, { role: "member" });
  await page.goto("/reviewer/risk?view=settings");
  await expect(page.getByRole("combobox", { name: `What CoderHelm does on ${REPO}` })).toBeDisabled();
  await expect(page.getByText("Only admins can change what CoderHelm does here.")).toBeVisible();
});

test("a pull request says its risk, why, and at which commit", async ({ page }) => {
  await mock(page);
  await page.goto(`/reviewer/pr?repo=${REPO}&pr=41`);
  const card = page.getByTestId("risk-card");
  await expect(card).toHaveAttribute("data-risk", "low");
  await expect(card).toContainText("It is only watching, so a person approves.");
  await expect(card).toContainText("Rated at 4f1c2ab");
  await expect(card.getByTestId("risk-reasons").getByRole("listitem")).toHaveCount(4);
  await shot(page, "risk-card");
  await noSideways(page);
});

test("nothing rated yet, and an install whose server doesn't have it", async ({ page }) => {
  const db = await mock(page, { ratings: [], one: { state: "none", mode: "watch", rating: null } });
  await page.goto("/reviewer/risk");
  await expect(page.getByText("Nothing rated yet")).toBeVisible();
  await expect(page.getByTestId("risk-counts")).toHaveCount(0);
  await shot(page, "risk-empty");
  await page.goto(`/reviewer/pr?repo=${REPO}&pr=41`);
  await expect(page.getByTestId("keep-ready")).toBeVisible();
  await expect(page.getByTestId("risk-card")).toHaveCount(0);
  db.old = true;
  await page.goto("/reviewer/risk");
  await expect(page.getByText("This install doesn't have this yet. It comes with its next update.")).toBeVisible();
});
