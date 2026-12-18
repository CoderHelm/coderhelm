import { expect, test, type Page, type Route } from "@playwright/test";
import { SHOTS_DIR, bottomOf, capture, captureInside, prepare } from "./landing-shots-kit";

// Pictures of one review for coderhelm.com's code review section: the
// review's session page (the verdict, what holds the merge, the checks it
// ran), every step it took, and its file by file overview. Made up data only
// (team Acme, acme/api, invented code). The step titles are the worker's own
// words (review_pr.rs, common/src/review_activity.rs).
//   LANDING_SHOTS_DIR=/tmp/landing npx playwright test e2e/landing-shots-review-session.spec.ts

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });

const SESSION_ID = "3b6e1f0a-5c2d-4e8f-9a71-2d4c6b8e0f13";
const SHA = "a41c9e27b0d35f6e8c1a2b4d6f8e0a1c3b5d7e9f";
const REPO = "acme/api";
const REVIEW_SK = `REVIEW#${REPO}#000486#2026-12-17T15:04:41Z`;
const ago = (secs: number) => new Date(Date.now() - secs * 1000).toISOString();
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const overview = {
  summary: "Holds an item's stock while a shopper pays, so it can't be sold to someone else in the meantime.",
  changes: [
    "Starting checkout holds each item in the cart for 15 minutes.",
    "Paying turns the hold into a sale, and closing the payment page lets it go.",
  ],
  files: [
    { path: "src/stock/hold.ts", description: "Takes an item's stock and records the hold." },
    { path: "src/checkout/start.ts", description: "Holds every item in the cart before the payment page opens." },
    { path: "src/checkout/pay.ts", description: "Turns the holds into a sale once the payment goes through." },
    { path: "db/migrations/0057_stock_holds.sql", description: "Adds the `stock_holds` table." },
    { path: "test/stock/hold.test.ts", description: "Covers a hold, a sale and a hold let go." },
  ],
  files_total: 5,
};

const activity = [
  {
    kind: "note", title: "Checking how stock is held", started_at: ago(170), ended_at: ago(170), items: [],
    text: "The stock is read, then written back in a second query. Two checkouts for the last item at the same moment could both see it in stock.",
  },
  {
    kind: "search", title: "Search 3 times", started_at: ago(166), ended_at: ago(158), text: "",
    items: [
      { at: ago(166), label: "callers of holdStock", detail: "", failed: false },
      { at: ago(162), label: "what depends on src/stock/hold.ts", detail: "", failed: false },
      { at: ago(158), label: "stock_holds", detail: "", failed: false },
    ],
  },
  {
    kind: "lookup", title: "Github history", started_at: ago(150), ended_at: ago(150), text: "",
    items: [{ at: ago(150), label: "", detail: "Github history", failed: false }],
  },
  {
    kind: "view", title: "View 3 files", started_at: ago(140), ended_at: ago(122), text: "",
    items: [
      { at: ago(140), label: "src/stock/hold.ts:20-96", detail: "", failed: false },
      { at: ago(131), label: "src/checkout/start.ts:1-70", detail: "", failed: false },
      { at: ago(122), label: "src/db/tx.ts:1-40", detail: "", failed: false },
    ],
  },
  {
    kind: "note", title: "Checking what happens when the payment page closes", started_at: ago(112), ended_at: ago(112), items: [],
    text: "Closing the page lets the hold go, and a hold left behind ends after 15 minutes, so stock comes back either way.",
  },
  {
    kind: "comment", title: "Store 2 comments", started_at: ago(70), ended_at: ago(70), text: "",
    items: [
      { at: ago(70), label: "src/stock/hold.ts:41", detail: "Two checkouts can hold the last item", failed: false },
      { at: ago(70), label: "src/checkout/pay.ts:63", detail: "Name the minutes", failed: false },
    ],
  },
];

const steps = [
  { at: ago(180), text: "Started reviewing `a41c9e2`", detail: "" },
  { at: ago(175), text: "Read the change: 5 files changed", detail: overview.files.map((f) => f.path).join("\n") },
  { at: ago(172), text: "Reviewing the code", detail: "Against the repository's rules, the team's standards and what earlier reviews taught." },
  { at: ago(72), text: "Checked the findings: kept 2 of 4, dropped 2 it couldn't back up", detail: "A second pass drops findings it can't back up." },
  { at: ago(20), text: "Posted the review on GitHub", detail: "" },
];

const session = {
  id: SESSION_ID, repo: REPO, pr_number: 486, pr_title: "Hold stock while the shopper pays", head_sha: SHA,
  trigger: "push", kind: "review", status: "done", in_flight: false, attempt: 0,
  started_at: ago(180), finished_at: ago(15), reason: "", verdict: "REQUEST_CHANGES", findings: 2,
  review_url: `https://github.com/${REPO}/pull/486#pullrequestreview-5512`, check_run_id: 41120001,
  steps, activity, activity_dropped: 0, overview, review_sk: REVIEW_SK, cost_usd: 0.61, tokens: 61_000,
  verification: {
    outcome: "passed",
    checks: [
      { kind: "install", dir: ".", cmd: "npm ci", result: "passed", why: "" },
      { kind: "check", dir: ".", cmd: "npx tsc --noEmit", result: "passed", why: "" },
      { kind: "test", dir: ".", cmd: "npx vitest run test/stock/hold.test.ts", result: "passed", why: "" },
    ],
    note: "",
    left_out: [],
  },
};

const blocking = {
  severity: "blocking", kind: "defect", blocks: true, file: "src/stock/hold.ts", line: 41,
  title: "Two checkouts can hold the last item",
  body:
    "`holdStock` reads the count, then writes the new one in a second query. With one left, two checkouts that start together both read `1` and both hold it, so the shop sells an item it doesn't have.\n\nTake the stock in one statement inside the hold's transaction, with `AND count >= $1` in its `WHERE`, so the second checkout gets nothing to hold.",
};
const nit = { severity: "nit", kind: "suggestion", blocks: false, file: "src/checkout/pay.ts", line: 63, title: "Name the minutes", body: "`15` is the hold's length in minutes; `HOLD_MINUTES` says so." };

const review = {
  sk: REVIEW_SK, repo: REPO, pr_number: 486, head_sha: SHA, verdict: "REQUEST_CHANGES", risk: "high", posted_as: "REQUEST_CHANGES",
  trigger: "synchronize", action_summary: "", thumbs_up: 0, thumbs_down: 0, rating_comments: [], created_at: ago(15),
  pr_title: session.pr_title, session_id: SESSION_ID, applied_standards: [],
  verdict_reason: "Changes requested for 1 blocking finding: two checkouts can hold the last item.",
  body: `## Summary\n${overview.summary} One change holds the merge: two checkouts for the last item can both hold it.\n`,
  findings: [blocking, nit],
};

async function mockApi(page: Page) {
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana", email: "dana@example.com", avatar_url: "", role: "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/skills/used") return json(route, { skills: [], agents: [], sources: [], standards: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/web", enabled: true, ticket_source: "jira" }, { name: REPO, enabled: true, ticket_source: "jira" }] });
    if (p === "/api/aws-connections") return json(route, { connections: [] });
    if (p === "/api/reviewer/session") return json(route, session);
    if (p === "/api/reviewer/review") return json(route, review);
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

test("review session: the verdict, every step it took and the overview", async ({ page }) => {
  await prepare(page);
  await mockApi(page);
  await page.goto(`/reviewer/session?id=${SESSION_ID}`);
  await expect(page.getByTestId("session-blocking")).toBeVisible();
  // The page from its title down to the end of what holds the merge and the
  // details beside it, wider than tall so the site sets it full width. The
  // checks card under the finding is left out, so no card is cut in half.
  await page.addStyleTag({ content: "section[aria-labelledby=session-checks-title]{display:none!important}" });
  const end = Math.max(await bottomOf(page.getByTestId("session-blocking")), await bottomOf(page.getByRole("link", { name: "Every review of this pull request" })));
  await capture(page, "review-session", undefined, end + 32);

  // Every step, with the searches it ran opened. With LANDING_PHONE set, it
  // and the overview are taken again as a phone draws them (narrow-<name>).
  const phone = !!process.env.LANDING_PHONE;
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId("session-activity")).toBeVisible();
  // A phone's bottom bar and top bar would sit over the card.
  if (phone) await page.addStyleTag({ content: "[data-testid=phone-bar],.sticky.top-0{display:none!important}" });
  const activityBox = page.getByTestId("session-activity");
  const details = activityBox.locator("details").first();
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await activityBox.locator("summary").first().click();
  for (const title of ["Search 3 times"]) await activityBox.getByText(title, { exact: true }).click();
  if (phone) await captureInside(page, "narrow-review-steps", activityBox);
  else await capture(page, "review-steps", activityBox);

  // What the pull request changes, file by file.
  const ov = page.getByTestId("session-overview");
  await ov.locator("summary").first().click();
  await expect(page.getByTestId("overview-files")).toBeVisible();
  await captureInside(page, phone ? "narrow-review-overview" : "review-overview", ov);
});
