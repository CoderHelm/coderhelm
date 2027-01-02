import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { modelUseShots } from "./model-use-shots";

// The run page. Every API call is answered here; nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const now = Date.now();
const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

const LONG_BRANCH = "coderhelm/your-team-web-1234-show-stock-on-the-product-page-with-a-very-long-name";

function baseRun(over: Record<string, unknown> = {}) {
  return {
    run_id: "01RUNDONE000000000000000A",
    status: "completed",
    ticket_source: "github",
    ticket_id: "your-team/web#1234",
    title: "Show stock on the product page",
    repo: "your-team/web",
    branch: LONG_BRANCH,
    pr_url: "https://github.com/your-team/web/pull/101",
    pr_number: 101,
    pr_urls: null,
    pr_numbers: null,
    branches: null,
    current_pass: "review",
    tokens_in: 1_250_000,
    tokens_out: 42_000,
    cache_read_tokens: 800_000,
    cache_write_tokens: 12_000,
    cost_usd: 4.2,
    files_modified: [
      "src/app/books/details/stock/components/really-long-folder-name/stock-level-table.tsx",
      "src/lib/stock.ts",
    ],
    mcp_servers: ["linear"],
    duration_s: 754,
    error: null,
    created_at: iso(30),
    updated_at: iso(10),
    pass_history: [
      { pass: "triage", started_at: iso(30) },
      { pass: "plan", started_at: iso(28) },
      { pass: "implement", started_at: iso(25) },
      { pass: "test", started_at: iso(18) },
      { pass: "pr", started_at: iso(14) },
      { pass: "review", started_at: iso(12) },
    ],
    progress_notes: [
      { message: "Read src/lib/stock.ts", timestamp: iso(24) },
      { message: "Ran npm test -- --run src/lib/stock.test.ts and every test passed after the change", timestamp: iso(17) },
    ],
    // Null when the run has no open pull request or GitHub couldn't be read; null before a review.
    checks: null,
    pr_review: null,
    ...over,
  };
}

const OPENSPEC = {
  // No proposal on purpose: the first tab must still show a document.
  design: "## Design\n\nAdd a stock table to the product page.",
  spec: "## Spec\n\nThe table lists stock at each shop.",
  tasks: "## Implementation\n- [ ] Add the table in `stock-level-table.tsx`\n- [ ] Load counts in `stock.ts`\n## Verification\n- [ ] Run the tests",
};

const TRACES = [
  { pass: "triage", duration_ms: 4000, input_tokens: 2000, output_tokens: 300, timestamp: iso(30) },
  { pass: "implement", duration_ms: 400000, input_tokens: 1_000_000, output_tokens: 30000, cache_read_tokens: 600000, timestamp: iso(25) },
  { pass: "ci_fix:2", duration_ms: 90000, input_tokens: 0, output_tokens: 0, timestamp: iso(15) },
];

// The run's asks to the team's own agents. Review steps send the same
// framing question every time (worker `review_question`).
const REVIEW_Q = (subject: string) =>
  `Review this ${subject}, given in the context below, with your rubric. Apply only the parts of your rubric that fit a change of this size. Return the concrete gaps, one per line, each naming what is missing or wrong and where; or answer exactly 'none' when there are none. No praise, no summary, no rewrite.`;

type Ask = Record<string, unknown> & { id: string };

function ask(id: string, over: Record<string, unknown>): Ask {
  return {
    id, repo: "your-team/playbook", path: "agents/requirements-reviewer.md", by: "planner", origin: "your-team/web#1234",
    run_id: "01RUNDONE000000000000000A", sha: "abc1234", question: REVIEW_Q("draft plan"), context_chars: 5200,
    outcome: "answered", answer: "none", model: "claude-sonnet-4-6", input_tokens: 4200, output_tokens: 380, ms: 14200, at: iso(27), ...over,
  };
}

const PLAN_GAPS = [
  "- proposal.md: the goal never says which page the stock table replaces, so the scope can't be checked.",
  "- spec.md: no rule for a book with no stock; say whether the table is hidden or shows `Out of stock`.",
  "- tasks.md: nothing verifies the table on a phone width.",
].join("\n");

const ONE_ASK = [ask("a1", { answer: PLAN_GAPS })];

const MANY_ASKS = [
  ...ONE_ASK,
  ask("a2", { path: "agents/accessibility-checker.md", answer: "- design.md: the table has no caption or header cells for screen readers." }),
  ask("a3", { path: "agents/security-reviewer.md", answer: "None, fine for its size.", ms: 8100 }),
  ask("a4", { by: "writer", path: "agents/copy-editor.md", question: REVIEW_Q("pull request description"), answer: "- The summary says \"fixes\" twice; say what changed instead.", at: iso(13) }),
  ask("a5", { by: "writer", path: "agents/release-notes-checker.md", question: REVIEW_Q("pull request description"), answer: "none", at: iso(13) }),
  ask("a6", { by: "writer", path: "agents/link-checker.md", question: REVIEW_Q("pull request description"), outcome: "timed_out", answer: "", input_tokens: 0, output_tokens: 0, ms: 120000, at: iso(13) }),
  ask("a7", { by: "planner", path: "agents/domain-expert.md", question: "Does a book on back order count as sold out on the product page?", answer: "Yes. A book is **sold out** when only back orders are open; show `Back order` instead of the count.", at: iso(28) }),
  ask("a8", { by: "coder", path: "agents/domain-expert.md", question: "Which warehouse do stock counts come from?", outcome: "failed", answer: "", input_tokens: 0, output_tokens: 0, ms: 900, at: iso(22) }),
];

const reviewTrace = (pass: string, step: string, revised: boolean, reviews: { path: string; cost_usd: number }[], minsAgo: number) => ({
  pass, duration_ms: 20000, input_tokens: 9000, output_tokens: 900, timestamp: iso(minsAgo),
  detail: { step, revised, cost_usd: reviews.reduce((n, r) => n + r.cost_usd, 0), reviews: reviews.map((r) => ({ agent: r.path, repo: "your-team/playbook", path: r.path, outcome: "answered", cost_usd: r.cost_usd, input_tokens: Math.round(r.cost_usd * 870_000), output_tokens: Math.round(r.cost_usd * 130_000) })) },
});

const ASK_TRACES = [
  reviewTrace("plan_review", "plan", true, [
    { path: "agents/requirements-reviewer.md", cost_usd: 0.0184 },
    { path: "agents/accessibility-checker.md", cost_usd: 0.0061 },
    { path: "agents/security-reviewer.md", cost_usd: 0.0043 },
  ], 26),
  reviewTrace("pr_review", "prose", false, [
    { path: "agents/copy-editor.md", cost_usd: 0.0032 },
    { path: "agents/release-notes-checker.md", cost_usd: 0.0029 },
  ], 12),
];

interface Backend {
  asks: Ask[];
  traces: unknown[];
  calls: string[];
  posts: string[];
  run: Record<string, unknown> | null;
  runStatus: number;
  role: string;
  actionStatus: number;
  /** What a refused action answers besides its status. */
  actionBody?: Record<string, unknown>;
  agentLogFail: boolean;
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { asks: [], traces: TRACES, calls: [], posts: [], run: baseRun(), runStatus: 200, role: "admin", actionStatus: 200, agentLogFail: false, ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const method = route.request().method();
    db.calls.push(`${method} ${p}${url.search}`);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "person@example.com", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    // Security is off: no count beside it in the sidebar.
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/integrations/jira/config") return json(route, { default_project: "ACME", trigger_label: "coderhelm", list_projects_url: "", create_ticket_url: "", add_comment_url: "", site_url: "https://acme.atlassian.net", projects: [] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [{ id: "linear", name: "Linear" }] });
    if (p === "/api/skills/asks") return json(route, { asks: db.asks });
    if (p === "/api/skills/used") return json(route, { skills: [], agents: [], sources: [], standards: [] });
    const m = p.match(/^\/api\/runs\/([^/]+)(\/.*)?$/);
    if (m) {
      const sub = m[2] ?? "";
      if (method === "POST") {
        db.posts.push(sub);
        if (db.actionStatus !== 200) return db.actionBody ? json(route, db.actionBody, db.actionStatus) : route.fulfill({ status: db.actionStatus, body: "" });
        return json(route, { status: "ok" });
      }
      if (sub === "") {
        if (db.runStatus !== 200) return route.fulfill({ status: db.runStatus, body: "" });
        return json(route, db.run);
      }
      if (sub === "/openspec") return json(route, OPENSPEC);
      if (sub === "/traces") return json(route, { traces: db.traces });
      if (sub === "/agent-log") {
        if (db.agentLogFail) return route.fulfill({ status: 500, body: "" });
        return json(route, {
          passes: [{ pass: "implement", conversation: [{ turn: 1, role: "assistant", content: [{ type: "text", text: "Adding the table." }, { type: "tool_use", name: "write_file" }], usage: { input_tokens: 1200, output_tokens: 300, cache_read: 0, cache_write: 0 } }] }],
          live_events: [{ tool: "read_file", input_summary: "src/lib/stock.ts and a very long summary that keeps going past the edge of a phone", duration_ms: 12, is_error: false, timestamp: iso(24) }],
        });
      }
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/favicon|net::ERR_ABORTED|net::ERR_FAILED/.test(text)) return;
    // The page's own mocked failures (404/500) are logged by the browser as failed loads.
    if (/Failed to load resource/.test(text)) return;
    errors.push(text);
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

/** Opens one of the run page's tabs. */
async function openTab(page: Page, name: "Overview" | "Changes" | "Activity" | "Details") {
  await page.getByRole("navigation", { name: "Run views" }).getByRole("link", { name }).click();
  await expect(page.getByRole("navigation", { name: "Run views" }).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
}

/** Opens the page's More menu and picks an item. */
async function fromMore(page: Page, item: string | RegExp) {
  await page.getByTestId("page-actions").getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** The page as a person sees it after the refusal, on a laptop and a phone (REFUSED_SHOTS_DIR). */
async function refusedShot(page: Page, name: string) {
  const dir = process.env.REFUSED_SHOTS_DIR;
  if (!dir) return;
  const before = page.viewportSize();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.getByTestId("run-refused").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, `${name}-${width}.png`) });
  }
  if (before) await page.setViewportSize(before);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} scrolls sideways at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("a finished run shows its pull request, steps, documents and tasks without errors", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");

  await expect(page.getByRole("heading", { name: "Show stock on the product page" })).toBeVisible();
  await expect(page.getByText("Done", { exact: true }).first()).toBeVisible();
  // The outcome leads, with the one next step: open the pull request.
  const outcome = page.getByTestId("run-outcome");
  await expect(outcome).toContainText("Pull request #101 is ready for review");
  // This answer has no merge standing (an older gateway): the page says what it always said.
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("run-next")).toContainText("Merging it is your team's call: review it and merge.");
  await expect(page.getByTestId("merge-standing")).toHaveCount(0);
  await expect(page.getByTestId("merge-standing-link")).toHaveCount(0);
  await expect(outcome.getByRole("link", { name: /Open pull request #101/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  // The steps read as what CoderHelm did, in words, not the worker's ids, ending on where the run is.
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(steps.getByTestId("run-step")).toHaveText([/Read the ticket/, /Planned the change/, /Built the change/, /Ran the tests/, /Opened pull request #101/, /Checked the pull request/, /Handed pull request #101 over for review/]);
  await expect(steps.locator('[data-state="done"]')).toHaveCount(7);
  // Each step's notes fold behind a count; the build's opens to what it did.
  const build = steps.getByTestId("run-step").nth(2);
  await expect(build).toContainText("1 note");
  await expect(build).toContainText("7m 0s");
  await build.getByText("Built the change").click();
  await expect(build.getByTestId("step-notes")).toContainText("Read src/lib/stock.ts");
  // The files the run changed, with the diff on GitHub.
  await expect(page.getByTestId("run-files")).toContainText("stock.ts");
  await expect(page.getByTestId("run-files").getByRole("link", { name: /See the diff on GitHub/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/101/files");
  // Tasks are never guessed from the run's status: with no plan check result
  // and nothing ticked, a finished run says where the work is, not empty boxes.
  await expect(page.getByTestId("run-tasks-count")).toHaveText("Done in pull request #101");
  await expect(page.getByText("Tasks", { exact: true })).toBeVisible();
  await expect(page.getByTestId("stat-time")).toContainText("20m 0s");
  // Token parts are technical detail: not on the overview.
  await expect(page.getByText("Read from cache")).toHaveCount(0);
  await shot(page, "runs-detail-completed");

  await openTab(page, "Changes");
  await expect(page).toHaveURL(/tab=changes/);
  await expect(page.getByText("Linear")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Files changed/ })).toBeVisible();
  await openTab(page, "Activity");
  // The steps live on the overview; Activity doesn't repeat them.
  await expect(page.getByRole("list", { name: "Steps" })).toHaveCount(0);
  await openTab(page, "Details");
  // Trace names read as words too ("CI fix #2", not "ci_fix:2").
  await expect(page.getByText("CI fix #2")).toBeVisible();
  await expect(page.getByText("Read from cache")).toBeVisible();
  await expect(page.getByText("01RUNDONE000000000000000A")).toBeVisible();
  expect(errors).toEqual([]);
});

// The report a run posts when the code works as designed and the fix is a
// setting in the source system (the worker's outside-the-code fixture).
const OUTSIDE_REPORT = [
  "**Needs a change outside the code**",
  "",
  "**Cause:** The product's catalog is set to not be visible online in the inventory system, so the sync marks the product hidden, as it is designed to.",
  "",
  "**What I checked**",
  "- products where sku = BK-1001: one row, catalog_id 40, hidden = true",
  "- catalogs where id = 40: visible_online = false",
  "",
  "**What the code is meant to do:** The sync hides a product when its catalog is not visible online.",
  "",
  "**What the data shows:** Catalog 40 has visible_online = false in the inventory system, so product BK-1001 is correctly hidden.",
  "",
  "**The change to make**",
  "- **Where:** the inventory system (the catalog's settings page in its admin)",
  "- **What to change:** Set catalog 40 (the catalog of product BK-1001) to visible online.",
  "- **How to confirm:** After the next sync runs, product BK-1001 is shown and the blue jacket is back in the store.",
  "",
  "No code was changed and no pull request was opened: the code works as designed, and changing it would override the data in the source system. Once the change above is made, nothing else is needed here.",
].join("\n");

/** The Details tab's "Run ID" value (the row after its label). */
function runIdRow(page: Page) {
  return page.getByRole("region", { name: "Run" }).getByText("Run ID", { exact: true }).locator("xpath=following-sibling::dd[1]");
}

test("the details show the run's id from the server, with a copy button", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ run_id: "01RUNFROMSERVER0000000000A" }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=details");
  await expect(runIdRow(page)).toContainText("01RUNFROMSERVER0000000000A");
  await expect(runIdRow(page).getByRole("button", { name: "Copy run ID" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the details show the run's id from the link when the answer leaves it out", async ({ page }) => {
  const errors = watchConsole(page);
  const bare: Record<string, unknown> = baseRun();
  delete bare.run_id;
  await mockApi(page, { run: bare });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=details");
  await expect(page.getByRole("heading", { name: "Show stock on the product page" })).toBeVisible();
  await expect(runIdRow(page)).toContainText("01RUNDONE000000000000000A");
  await expect(runIdRow(page).getByRole("button", { name: "Copy run ID" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a run whose fix is outside the code shows what to change there and opens no pull request", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, {
    run: baseRun({
      status: "needs_outside_change",
      title: "Blue jacket missing from the store",
      current_pass: "done",
      branch: null,
      pr_url: null,
      pr_number: null,
      files_modified: [],
      fix_location: "outside_code",
      outside_change_report: OUTSIDE_REPORT,
      pass_history: [{ pass: "triage", started_at: iso(6) }, { pass: "plan", started_at: iso(5) }],
    }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByText("Needs a change outside the code", { exact: true }).first()).toBeVisible();
  const report = page.getByRole("region", { name: "The fix is a change outside the code" });
  await expect(report).toBeVisible();
  await expect(report).toContainText("Set catalog 40 (the catalog of product BK-1001) to visible online.");
  await expect(report).toContainText("After the next sync runs");
  await expect(report).toContainText("catalogs where id = 40: visible_online = false");
  // The box has its own heading; the report's first line is not repeated as text.
  await expect(report.getByText("Needs a change outside the code")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /pull request #/i })).toHaveCount(0);
  // Triage and plan ran; nothing after them ran, on purpose, and the steps end on the report.
  const steps = page.getByRole("list", { name: "Steps" }).getByTestId("run-step");
  await expect(steps).toHaveText([/Read the ticket/, /Planned the change/, /Reported the change to make outside the code/]);
  await shot(page, "runs-detail-outside-code");
  await page.getByTestId("page-actions").getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: /Start over from scratch/ })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("a run that learned the fix was elsewhere shows the lesson it saved", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({ lesson: "Products missing from the store are often because their catalog is not visible online in the inventory system; check that setting first." }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByText("CoderHelm learned")).toBeVisible();
  await expect(page.getByText(/catalog is not visible online in the inventory system/)).toBeVisible();
});

test("the spec documents open on a document that exists, never an empty tab", async ({ page }) => {
  await mockApi(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=plan");
  await expect(page.getByTestId("run-tab-plan")).toBeVisible();
  await expect(page.getByRole("button", { name: "design" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Add a stock table to the product page.")).toBeVisible();
  await expect(page.getByText("undefined")).toHaveCount(0);
  await page.getByRole("button", { name: "spec" }).click();
  await expect(page.getByText("The table lists stock at each shop.")).toBeVisible();
});

test("a merged run offers no start over, since that would close a merged pull request", async ({ page }) => {
  await mockApi(page, { run: baseRun({ status: "merged" }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByText("Merged", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("run-outcome")).toContainText("The change was merged");
  await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Address PR comments" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Steps" }).getByTestId("run-step").last()).toContainText("Pull request #101 merged");
});

// The checks on the run's pull request, as GitHub's merge box says them:
// sorted failed, running, queued, passed, skipped by the server.
// Where a finished run's pull request stands, as the gateway words it.
const STANDING = {
  auto_merge_off: {
    code: "auto_merge_off",
    text: "Auto-merge is off for this repo, so CoderHelm leaves the merge to your team.",
    next: "Merge it, or turn auto-merge on and CoderHelm merges approved pull requests itself.",
    needs_person: true,
    link: "/reviewer/config",
  },
  needs_person_approval: {
    code: "needs_person_approval",
    text: "This repo's auto-merge setting requires an approving review from a person before CoderHelm merges.",
    next: "Once a person approves this commit, CoderHelm merges it and follows the deploy.",
    needs_person: true,
    link: "/reviewer/config",
  },
  repo_requires_person_review: {
    code: "repo_requires_person_review",
    text: "Your repo's branch rules block the merge: they require an approving review from a person (or another rule GitHub enforces on this branch).",
    next: "Once the branch's rules are met, CoderHelm merges it and follows the deploy.",
    needs_person: true,
    link: "https://github.com/your-team/web/settings/branches",
  },
  reviewing: {
    code: "reviewing",
    text: "CoderHelm is reviewing the head `9f8e7d6` (its last review was of `1111111`).",
    next: "Its verdict on this commit decides what follows: a fix round, or the merge.",
    needs_person: false,
    link: null,
  },
  // Written while a fix round was queued; the run finished since.
  fixing_review: {
    code: "fixing_review",
    text: "CoderHelm's review asked for changes on `6470f1d` and a fix round is taking them.",
    next: "The fix is pushed and the new head is reviewed.",
    needs_person: false,
    link: null,
  },
  review_changes_requested: {
    code: "review_changes_requested",
    text: "CoderHelm's review asks for changes on `9f8e7d6`; CoderHelm takes them in its next fix round.",
    next: "The fix is pushed and its review reads the new head.",
    needs_person: false,
    link: null,
  },
  building_plan: {
    code: "building_plan",
    text: "The plan still has tasks in `your-team/api`: CoderHelm is building them.",
    next: "Its pull request opens linked to this one, with the order they merge in.",
    needs_person: false,
    link: null,
  },
  merging: {
    code: "merging",
    text: "Approved, checks green, and the repo's rules allow it: CoderHelm merges it.",
    next: "After the merge CoderHelm watches the deploy of the merge commit.",
    needs_person: false,
    link: null,
  },
  closed: {
    code: "closed",
    text: "The pull request was closed without merging.",
    next: "Nothing further runs on it.",
    needs_person: false,
    link: null,
  },
};

async function openStanding(page: Page, standing: Record<string, unknown>) {
  await mockApi(page, { run: baseRun({ merge_standing: standing }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("merge-standing")).toHaveAttribute("data-code", String(standing.code));
  await expect(page.getByText("Merging it is your team's call")).toHaveCount(0);
  return page.getByTestId("run-outcome");
}

test("auto-merge off names the setting as the reason a person merges, and links to it", async ({ page }) => {
  const errors = watchConsole(page);
  const outcome = await openStanding(page, STANDING.auto_merge_off);
  await expect(outcome).toHaveAttribute("data-tone", "success");
  await expect(outcome).toContainText("Pull request #101 is ready to merge");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing")).toHaveText(STANDING.auto_merge_off.text);
  await expect(page.getByTestId("run-next")).toHaveText(`Next: ${STANDING.auto_merge_off.next}`);
  const link = page.getByTestId("merge-standing-link");
  await expect(link).toHaveText("Open the reviewer settings");
  await expect(link).toHaveAttribute("href", /^\/reviewer\/config\/?$/);
  await expect(outcome.getByRole("link", { name: /Open pull request #101/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  await shot(page, "run-standing-auto-merge-off");
  expect(errors).toEqual([]);
});

test("a repo that asks for a person's approval says so: its own setting, or its branch rules on GitHub", async ({ page }) => {
  let outcome = await openStanding(page, STANDING.needs_person_approval);
  await expect(outcome).toContainText("Pull request #101 is ready for review");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing")).toHaveText(STANDING.needs_person_approval.text);
  await expect(page.getByTestId("run-next")).toHaveText(`Next: ${STANDING.needs_person_approval.next}`);
  await expect(page.getByTestId("merge-standing-link")).toHaveAttribute("href", /^\/reviewer\/config\/?$/);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  outcome = await openStanding(page, STANDING.repo_requires_person_review);
  await expect(outcome).toContainText("Pull request #101 is ready for review");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing")).toHaveText(STANDING.repo_requires_person_review.text);
  await expect(page.getByTestId("run-next")).toHaveText(`Next: ${STANDING.repo_requires_person_review.next}`);
  const link = page.getByTestId("merge-standing-link");
  await expect(link).toContainText("Open the branch rules on GitHub");
  await expect(link).toHaveAttribute("href", "https://github.com/your-team/web/settings/branches");
  await expect(link).toHaveAttribute("target", "_blank");
  await shot(page, "run-standing-branch-rules");
});

test("CoderHelm reviewing a newer commit asks nobody: no person chip and no setting link", async ({ page }) => {
  const outcome = await openStanding(page, STANDING.reviewing);
  await expect(outcome).toHaveAttribute("data-tone", "waiting");
  await expect(outcome).toContainText("Pull request #101 is open; CoderHelm is reviewing its newest commit");
  await expect(outcome).not.toContainText("still working");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await expect(page.getByText("Needs a person")).toHaveCount(0);
  // The commits read as code, without the backticks.
  await expect(page.getByTestId("merge-standing")).toHaveText("CoderHelm is reviewing the head 9f8e7d6 (its last review was of 1111111).");
  await expect(page.getByTestId("run-next")).toHaveText(`Next: ${STANDING.reviewing.next}`);
  await expect(page.getByTestId("merge-standing-link")).toHaveCount(0);
  await expect(outcome.getByRole("link", { name: /Open pull request #101/ })).toBeVisible();
  await shot(page, "run-standing-reviewing");
});

test("a finished run never says a fix round is taking its review's findings", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.fixing_review }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const outcome = page.getByTestId("run-outcome");
  await expect(page.getByTestId("merge-standing")).toHaveAttribute("data-code", "review_changes_requested");
  await expect(outcome).toContainText("Pull request #101 is open; CoderHelm's review asks for changes");
  await expect(outcome).not.toContainText("still working");
  await expect(outcome).not.toContainText("a fix round is taking them");
  await expect(page.getByTestId("merge-standing")).toHaveText("CoderHelm's review asks for changes on 6470f1d and no fix round is running on them.");
  await expect(page.getByTestId("run-next")).toHaveText("Next: Its reviewer, or a person on the pull request, decides on them. A new push is reviewed again.");
  await expect(outcome).not.toContainText("next fix round");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await shot(page, "run-standing-finished-not-working");
  expect(errors).toEqual([]);
});

test("the other standings that need nobody say what CoderHelm does, each under its own title", async ({ page }) => {
  for (const [standing, title, tone] of [
    [STANDING.merging, "Pull request #101 is approved; CoderHelm merges it", "success"],
    [STANDING.review_changes_requested, "Pull request #101 is open; CoderHelm's review asks for changes", "waiting"],
    [STANDING.closed, "Pull request #101 was closed without merging", "neutral"],
  ] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const outcome = await openStanding(page, standing);
    await expect(outcome).toContainText(title);
    await expect(outcome).toHaveAttribute("data-tone", tone);
    await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
    await expect(page.getByTestId("run-next")).toHaveText(`Next: ${standing.next}`);
    await expect(page.getByTestId("merge-standing-link")).toHaveCount(0);
  }
});

// A failing check that only something outside the code turns green: as the server words it.
const OUTSIDE = {
  code: "checks_wait_outside",
  text: "`E2E` waits on a change outside this repository: keep `panel` in the CDN cache key (in the acme-infra repository).",
  next: "Make that change there: no code change on this branch fixes it. CoderHelm runs the check again by itself, less often as time passes, and goes on when it passes.",
  needs_person: true,
  link: null,
};
const PERMISSION = {
  code: "checks_wait_outside",
  text: "`E2E` needs the GitHub permission `actions:write` to start the preview, which CoderHelm's GitHub App doesn't have.",
  next: "An organization owner grants `actions:write` to the app once. CoderHelm runs the check again as soon as the permission is there, and goes on when it passes.",
  needs_person: true,
  link: "https://github.com/organizations/your-team/settings/installations",
  outside: { class: "permission", what: "actions:write", place: "to start the preview", starts_again: true },
};
const REFUSED_CONFLICT = {
  code: "conflict_refused",
  text: "CoderHelm didn't merge the base branch in: both sides changed the same lines of `web/cart.ts`.",
  next: "A person picks which lines stand and pushes the merge. CoderHelm goes on from there.",
  needs_person: true,
  link: null,
};

test("a check that waits on something outside the code names its cause and the step, and is never ready for review", async ({ page }) => {
  const errors = watchConsole(page);
  const outcome = await openStanding(page, OUTSIDE);
  await expect(outcome).toHaveAttribute("data-tone", "attention");
  await expect(outcome.getByRole("heading")).toHaveText("Pull request #101 is open; a check waits on something outside the code");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing")).toHaveText(OUTSIDE.text.replace(/`/g, ""));
  await expect(page.getByTestId("run-next")).toHaveText(`Next: ${OUTSIDE.next}`);
  // Names in backticks read as code in the line too, with the pull request linked.
  const line = page.getByTestId("run-waiting-line");
  await expect(line).toHaveText(`Needs a change outside the code before the checks on #101 can pass. ${OUTSIDE.text.replace(/`/g, "")}`);
  await expect(line.locator("code")).toHaveText(["E2E", "panel"]);
  await expect(page.getByTestId("run-waiting-line-pr")).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  await expect(page.getByText(/ready for review|fix round/i)).toHaveCount(0);
  await shot(page, "run-standing-outside");

  // A permission: where it is given is one press away.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const given = await openStanding(page, PERMISSION);
  await expect(given.getByRole("heading")).toHaveText("Pull request #101 is open; a check needs a GitHub permission");
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Needs the GitHub permission actions:write on CoderHelm's app before the checks on #101 can pass.");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing")).toContainText("needs the GitHub permission actions:write");
  await expect(page.getByTestId("merge-standing-link")).toContainText("Open the setting on GitHub");
  await shot(page, "run-standing-outside-permission");

  // A server that doesn't say what kind of cause it is: the general words, with the cause after them.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const untyped = await openStanding(page, { ...PERMISSION, outside: undefined });
  await expect(untyped.getByRole("heading")).toHaveText("Pull request #101 is open; a check waits on something outside the code");
  await expect(page.getByTestId("run-waiting-line")).toContainText("Needs a change outside the code before the checks on #101 can pass. E2E needs the GitHub permission actions:write");

  // What it names is CoderHelm's own to change: nobody is asked.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const own = await openStanding(page, { ...OUTSIDE, needs_person: false });
  await expect(own).toHaveAttribute("data-tone", "waiting");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await expect(page.getByTestId("run-waiting-line")).toContainText("Waiting on: the failing check on #101 to pass, which no code change there fixes.");
  expect(errors).toEqual([]);
});

test("a refused conflict, and a code this page doesn't know, are never called ready for review", async ({ page }) => {
  for (const [standing, title] of [
    [REFUSED_CONFLICT, "Pull request #101 is open; its conflict with the base branch needs a person"],
    [{ ...REFUSED_CONFLICT, code: "something_newer" }, "Pull request #101 is open; it needs a person"],
  ] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const outcome = await openStanding(page, standing);
    await expect(outcome.getByRole("heading")).toHaveText(title);
    await expect(outcome).toHaveAttribute("data-tone", "attention");
    await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
    await expect(page.getByTestId("run-waiting-line")).toContainText("Needs a person on #101.");
    await expect(page.getByText(/ready for review/i)).toHaveCount(0);
    await shot(page, `run-standing-${standing.code}`);
  }
});

test("failing checks whose fix rounds have ended promise no other fix", async ({ page }) => {
  const failing = { code: "checks_failing", text: "Checks fail on `9f8e7d6`: lint.", next: "A new push is read again.", needs_person: false, link: null };
  await openStanding(page, { ...failing, ended: true });
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Waiting on: a new push to #101 (CoderHelm's fix rounds on its failing checks have ended; the pull request says what they found).");
  // A server that doesn't say they ended.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openStanding(page, failing);
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Waiting on: CoderHelm's fix for the failing checks on #101.");
});

test("a long cause wraps on a phone, and one without words still reads", async ({ page }) => {
  const long = `payments-reconciliation/${"end-to-end-on-the-preview-environment-".repeat(4)}`;
  await openStanding(page, { ...OUTSIDE, text: `\`${long}\` waits on a change outside this repository: allow https://${long}.example.com.`, next: `Make that change in ${long}.` });
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "run-standing-outside-long");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openStanding(page, { ...OUTSIDE, text: "", next: "" });
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Needs a change outside the code before the checks on #101 can pass.");
  await expect(page.getByTestId("run-next")).toHaveCount(0);
});

test("a standing's link is followed only to the dashboard or GitHub, and a null standing reads as before", async ({ page }) => {
  const outcome = await openStanding(page, { ...STANDING.auto_merge_off, link: "https://example.com/settings" });
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("merge-standing-link")).toHaveCount(0);
  await expect(outcome.getByRole("link", { name: /Open pull request #101/ })).toBeVisible();

  // Null until the worker has looked at the pull request.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, { run: baseRun({ merge_standing: null }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toContainText("Pull request #101 is ready for review");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  await expect(page.getByTestId("run-next")).toContainText("Merging it is your team's call: review it and merge.");
  await expect(page.getByTestId("merge-standing")).toHaveCount(0);
});

const GREEN_CHECKS = {
  sha: "4e1a2b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a",
  items: [
    { name: "build", state: "passed", conclusion: "success", required: true, started_at: iso(9), completed_at: iso(7), url: "https://github.com/your-team/web/actions/runs/1" },
    { name: "E2E on preview", state: "passed", conclusion: "success", required: false, started_at: iso(6), completed_at: iso(3), url: "https://github.com/your-team/web/actions/runs/5" },
  ],
  counts: { passed: 2, failed: 0, running: 0, queued: 0, skipped: 0 },
};

const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const PREVIEW = {
  stage: "checked",
  url: "https://pr-101.preview-web.example.com",
  labels_added: ["E2E:stock"],
  checks: [
    { name: "Deploy Preview Web App", outcome: "passed", url: "https://github.com/your-team/web/actions/runs/4" },
    { name: "E2E on preview", outcome: "passed", url: "https://github.com/your-team/web/actions/runs/5" },
  ],
  shots: [
    { page: "/books", width: "desktop", src: "https://github.com/your-team/web/blob/abc1234/shots/books-desktop.png" },
    { page: "/books", width: "phone", src: "https://github.com/your-team/web/blob/abc1234/shots/books-phone.png" },
  ],
  why: "",
  e2e_required: true,
  e2e_covered: true,
};

async function stubShots(page: Page) {
  // The shots live on GitHub; the page shows them as they are (a stand-in image here).
  await page.route(/github\.com\/your-team\/web\/blob\/.*\.png/, (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from(PIXEL.split(",")[1], "base64") }),
  );
}

test("the top line says what the pull request waits on: a person's approval reads in plain words", async ({ page }) => {
  const errors = watchConsole(page);
  // An older gateway: no line from the server, so the page builds it from the standing.
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: null }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-waiting-line")).toHaveText(
    "Needs 1 approval from a person (repo rule) on #101. Ready for review: checks passed.",
  );
  // It sits above the outcome card, which keeps its own detail.
  const line = await page.getByTestId("run-waiting-line").boundingBox();
  const card = await page.getByTestId("run-outcome").boundingBox();
  expect(line && card && line.y < card.y).toBeTruthy();
  await expect(page.getByTestId("merge-standing")).toHaveText(STANDING.needs_person_approval.text);
  expect(errors).toEqual([]);
});

test("the server's line is shown as written, and a preview shows its checks and both widths", async ({ page }) => {
  const errors = watchConsole(page);
  const line =
    "Needs 1 approval from a person (repo rule) on #101. Ready for review: checks passed, preview checked.";
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, waiting_line: line }) });
  await stubShots(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-waiting-line")).toHaveText(line);
  const panel = page.getByTestId("run-preview");
  await expect(panel).toHaveAttribute("data-stage", "checked");
  await expect(page.getByTestId("run-preview-stage")).toContainText("Preview checked: deployed, end-to-end passed, pages captured");
  await expect(page.getByTestId("run-preview-url")).toHaveAttribute("href", PREVIEW.url);
  await expect(page.getByTestId("run-preview-labels")).toContainText("E2E:stock");
  await expect(page.getByTestId("run-preview-check")).toHaveCount(2);
  await expect(panel.getByRole("link", { name: "E2E on preview" })).toHaveAttribute("href", "https://github.com/your-team/web/actions/runs/5");
  await expect(page.getByTestId("run-preview-shot")).toHaveCount(2);
  await expect(page.locator('[data-testid="run-preview-shot"][data-width="desktop"]')).toHaveAttribute("alt", "/books at desktop width");
  await expect(page.locator('[data-testid="run-preview-shot"][data-width="phone"]')).toHaveAttribute("alt", "/books at phone width");
  await shot(page, "run-preview-checked");
  expect(errors).toEqual([]);
});

test("a preview whose pages weren't captured never says they were, and one waiting for approval says so", async ({ page }) => {
  const why = "the preview's checks passed but no address was published, so its pages couldn't be captured";
  const run = baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: { ...PREVIEW, url: "", shots: [], why } });
  await mockApi(page, { run });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-preview-stage")).toHaveText(
    "Preview checked: deployed, end-to-end passed. The preview's checks passed but no address was published, so its pages couldn't be captured.",
  );
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, { run: { ...run, preview: { ...PREVIEW, stage: "approval", shots: [] } } });
  await page.reload();
  await expect(page.getByTestId("run-preview-stage")).toHaveText("Preview waits for a person's approval on GitHub.");
});

test("a preview still deploying keeps the line from saying ready, and a check not run yet is no result", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({
      merge_standing: STANDING.needs_person_approval,
      checks: GREEN_CHECKS,
      preview: { ...PREVIEW, stage: "deploying", shots: [], checks: [{ name: "E2E on preview", outcome: "skipped", url: "" }] },
    }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Needs 1 approval from a person (repo rule) on #101.");
  await expect(page.getByTestId("run-preview-check")).toContainText("not run yet");
  await expect(page.getByTestId("run-preview-shot")).toHaveCount(0);
});

// One state: the "Needs a person" badge and the top line read the same standing, so the page
// never says a person is needed and "Nothing needed from you" at once.
test("CoderHelm's own review asking for changes is CoderHelm's wait: never a person in the line or the badge", async ({ page }) => {
  const errors = watchConsole(page);
  // An older gateway's line that named a person for CoderHelm's own review: never shown against the badge.
  const stale = "Waiting on: a person, CoderHelm's review asks for changes on #101 it could not make (listed on the pull request).";
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.review_changes_requested, waiting_line: stale }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  const line = page.getByTestId("run-waiting-line");
  await expect(line).toHaveText("Waiting on: CoderHelm's review notes on #101 to be read by its reviewer (no fix round runs on them).");
  await expect(line).not.toContainText("a person");
  await expect(page.getByText("Needs a person")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a run still building the other repository of its plan says so, and asks nobody", async ({ page }) => {
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.building_plan }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toContainText("Pull request #101 is open; CoderHelm is building the rest of the plan");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await expect(page.getByTestId("run-waiting-line")).toHaveText("Waiting on: CoderHelm building the rest of the plan (its pull request opens linked to #101).");
});

test("the repo's required approval is the only wait left: it reads exactly that, with the pull request linked", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ merge_standing: { ...STANDING.needs_person_approval, approvals: 1 }, checks: GREEN_CHECKS, preview: null }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const line = page.getByTestId("run-waiting-line");
  await expect(line).toHaveText("Needs 1 approval from a person (repo rule) on #101. Ready for review: checks passed.");
  await expect(page.getByTestId("run-waiting-line-pr")).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
  expect(errors).toEqual([]);
});

test("a held draft whose reasons are CoderHelm's own never asks a person", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({
      merge_standing: null,
      draft_hold: {
        kind: "held",
        summary: "Finished, but pull request #101 stays a draft: the security audit didn't run.",
        reasons: [{ what: "The security audit didn't run", todo: "" }],
        pr_number: 101,
        since: iso(5),
        needs_person: false,
      },
    }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await expect(page.getByTestId("run-waiting-line")).toContainText("Waiting on: CoderHelm");
  await expect(page.getByText("Needs a person")).toHaveCount(0);
});

test("a run with no preview and no standing has no top line and no preview block", async ({ page }) => {
  await mockApi(page, { run: baseRun({ merge_standing: null, preview: { ...PREVIEW, stage: "not_needed" } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toBeVisible();
  await expect(page.getByTestId("run-waiting-line")).toHaveCount(0);
  await expect(page.getByTestId("run-preview")).toHaveCount(0);
});

const CHECKS = {
  sha: "4e1a2b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a",
  items: [
    { name: "e2e (chromium)", state: "running", conclusion: null, required: true, started_at: iso(6), completed_at: null, url: "https://github.com/your-team/web/actions/runs/4" },
    { name: "deploy-preview", state: "queued", conclusion: null, required: true, started_at: null, completed_at: null, url: null },
    { name: "build", state: "passed", conclusion: "success", required: true, started_at: iso(9), completed_at: iso(7), url: "https://github.com/your-team/web/actions/runs/1" },
    { name: "lint", state: "passed", conclusion: "success", required: false, started_at: iso(9), completed_at: iso(8), url: "https://github.com/your-team/web/actions/runs/2" },
  ],
  counts: { passed: 2, failed: 0, running: 1, queued: 1, skipped: 0 },
};

test("a run waiting for CI says the pull request is open and which checks are still running", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ status: "awaiting_ci", duration_s: null, checks: CHECKS }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const outcome = page.getByTestId("run-outcome");
  await expect(outcome).toContainText("Pull request #101 is open; waiting for its checks");
  // Never "the change is ready" while checks run.
  await expect(outcome).not.toContainText("The change is ready");
  await expect(page.getByTestId("checks-line")).toHaveText("1 running, 1 queued, 2 passed.");
  await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
  await expect(page.getByTestId("run-next")).toContainText("If a check fails, CoderHelm fixes it");
  // The steps end on the wait, with the checks: still to finish first, the passed ones folded.
  const last = page.getByRole("list", { name: "Steps" }).getByTestId("run-step").last();
  await expect(last).toHaveAttribute("data-state", "waiting");
  await expect(last).toContainText("Waiting for the checks on pull request #101");
  const panel = page.getByTestId("run-checks");
  await expect(panel).toContainText("Some checks haven't finished yet");
  await expect(panel.getByTestId("checks-sentence")).toHaveText("1 running, 1 queued, 2 passed on 4e1a2b0");
  await expect(panel.getByTestId("check").filter({ visible: true })).toHaveText([/e2e \(chromium\)\s*\(running\)\s*Required/, /deploy-preview\s*\(queued\)\s*Required\s*waiting to start/]);
  await expect(panel.getByRole("link", { name: /Details for e2e \(chromium\)/ })).toHaveAttribute("href", "https://github.com/your-team/web/actions/runs/4");
  await panel.getByText("2 passed or skipped checks").click();
  await expect(panel.getByTestId("check").filter({ hasText: "build" })).toHaveAttribute("data-group", "passed");
  await shot(page, "runs-detail-awaiting-ci");
  expect(errors).toEqual([]);
});

test("a failed check comes first, and an older backend without checks still reads plainly", async ({ page }) => {
  const failed = {
    ...CHECKS,
    items: [{ ...CHECKS.items[0], state: "failed", conclusion: "failure", completed_at: iso(2) }, ...CHECKS.items.slice(2)],
    counts: { passed: 2, failed: 1, running: 0, queued: 0, skipped: 0 },
  };
  await mockApi(page, { run: baseRun({ status: "awaiting_ci", duration_s: null, checks: failed }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const panel = page.getByTestId("run-checks");
  await expect(panel).toContainText("1 check failed");
  await expect(panel.getByTestId("check").first()).toHaveAttribute("data-group", "failed");

  // checks: null (no open pull request, or GitHub couldn't be read): a plain line, no panel.
  await mockApi(page, { run: baseRun({ status: "awaiting_ci", duration_s: null, checks: null }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toContainText("CoderHelm is watching the checks on GitHub.");
  await expect(page.getByTestId("checks-unknown")).toBeVisible();
  await expect(page.getByTestId("run-checks")).toHaveCount(0);
});

test("a run links the reviewer's verdict on its own pull request", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({ pr_review: { verdict: "REQUEST_CHANGES", review_sk: "REVIEW#your-team/web#000101#2026-01-02T10:00:00Z", session_id: null, reviewed_sha: "4e1a2b0c9d8e", at: iso(11) } }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const line = page.getByTestId("run-pr-review");
  await expect(line).toContainText("Changes requested");
  await expect(line).toContainText("on 4e1a2b0");
  await expect(line.getByRole("link", { name: "See the review" })).toHaveAttribute("href", /\/reviewer\/detail\/?\?sk=REVIEW%23your-team%2Fweb%23000101/);
  // "Review" means one thing: the reviewer. The run's own button says what it does.
  await expect(page.getByRole("button", { name: "Address PR comments" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review again" })).toHaveCount(0);
});

test("a running run ticks its time, pulses the step it is on and says what is still to come", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({ status: "running", current_pass: "implement", pr_url: null, pr_number: null, duration_s: null, created_at: iso(5), pass_history: [{ pass: "triage", started_at: iso(5) }, { pass: "implement", started_at: iso(2) }], progress_notes: [{ message: "Edited src/lib/stock.ts", timestamp: iso(1) }] }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const steps = page.getByRole("list", { name: "Steps" }).getByTestId("run-step");
  await expect(steps.last()).toHaveAttribute("data-state", "running");
  await expect(steps.last()).toContainText("Building the change");
  // The running step is open on what it is doing.
  await expect(steps.last().getByTestId("step-notes")).toContainText("Edited src/lib/stock.ts");
  await expect(page.getByTestId("run-upcoming")).toHaveText("Still to come: tests, a security check, the pull request, its checks");
  const before = await page.getByTestId("run-elapsed").textContent();
  await expect.poll(async () => page.getByTestId("run-elapsed").textContent(), { timeout: 5_000 }).not.toBe(before);
});

test("start over asks in the app's own dialog, then calls reset", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await fromMore(page, /Start over from scratch/);
  await expect(page.getByText("Start this run over?")).toBeVisible();
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  await expect.poll(() => db.posts).toContain("/reset");
  await expect(page).toHaveURL(/\/$/);
});

test("a running run can be cancelled and the step list wraps on a phone", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, {
    run: baseRun({ status: "running", current_pass: "implement", pr_url: null, pr_number: null, files_modified: [], pass_history: [{ pass: "triage", started_at: iso(5) }, { pass: "plan", started_at: iso(4) }, { pass: "implement", started_at: iso(2) }] }),
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByText("Running", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("run-outcome")).toContainText("CoderHelm is working on this");
  await expect(page.getByTestId("run-outcome")).toContainText("build step");
  await expect(page.getByRole("menuitem", { name: /Start over/ })).toHaveCount(0);
  await shot(page, "runs-detail-running");
  await page.getByRole("button", { name: "Cancel run" }).click();
  await expect.poll(() => db.posts).toContain("/cancel");
  await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a queued run keeps refreshing until it starts", async ({ page }) => {
  const db = await mockApi(page, { run: baseRun({ status: "queued", current_pass: null, pass_history: [], pr_url: null }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByText("Queued", { exact: true }).first()).toBeVisible();
  db.run = baseRun({ status: "running", current_pass: "triage", pr_url: null });
  await expect(page.getByText("Running", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
});

test("a failed run shows what went wrong with one retry, and a refused retry says why", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, {
    run: baseRun({ status: "failed", current_pass: "test", pr_url: null, pr_number: null, error: "Tests failed: https://ci.example.com/your-team/web/runs/123456789/jobs/987654321/a-very-long-log-link-that-would-push-the-page-wide" }),
    actionStatus: 429,
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  // A plain headline and the next step; the raw error waits behind Details.
  const outcome = page.getByTestId("run-outcome");
  await expect(outcome).toContainText("CoderHelm couldn't finish this run");
  await expect(outcome).toContainText("It stopped during the test step: Tests failed.");
  await expect(outcome.getByText(/ci\.example\.com/)).toBeHidden();
  await outcome.getByText("Details", { exact: true }).click();
  await expect(outcome.getByText(/ci\.example\.com/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(1);
  await shot(page, "runs-detail-failed");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("The monthly token limit is reached, so no new work can start.")).toBeVisible();
  expect(db.posts).toContain("/retry");
  expect(errors).toEqual([]);
});

test("a refused start over keeps the server's reason on the page, with the run to go to", async ({ page }) => {
  const newer = "01RUNNEWER00000000000000B";
  const db = await mockApi(page, {
    run: baseRun({ status: "failed", current_pass: "test" }),
    actionStatus: 409,
    actionBody: { error: "Priya is working on this ticket. Its run goes on when they give it back.", code: "conflict", run_id: newer },
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const startOver = async () => {
    await fromMore(page, /Start over from scratch/);
    await page.getByRole("button", { name: "Start over", exact: true }).click();
  };
  await startOver();
  const refused = page.getByTestId("run-refused");
  await expect(refused).toContainText("This run wasn't started over");
  await expect(refused).toContainText("Priya is working on this ticket.");
  await expect(refused.getByRole("link", { name: "Open that run" })).toHaveAttribute("href", new RegExp(`id=${newer}`));
  await expect(page).toHaveURL(/01RUNDONE/);
  await refusedShot(page, "refused-person");
  // A reason with a branch in it, and no other run to go to.
  db.actionBody = {
    error: "`coderhelm/stock-label` holds work by priya and sam, and Start over would delete it. Retry goes on from it. To start over without it, rename or delete the branch on GitHub first.",
    code: "conflict",
  };
  await startOver();
  await expect(refused).toContainText("holds work by priya and sam");
  await expect(refused.locator("code")).toHaveText("coderhelm/stock-label");
  await expect(refused.getByRole("link")).toHaveCount(0);
  await refusedShot(page, "refused-branch");
  // Retry has its own words, and a refusal without a reason stays short.
  db.actionBody = undefined;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("This run changed meanwhile. Refresh the page to see where it is now.")).toBeVisible();
  await expect(refused).toHaveCount(0);
});

test("after a refusal the page shows where the run is now, and the reason stays", async ({ page }) => {
  const db = await mockApi(page, {
    run: baseRun({ status: "failed", current_pass: "test" }),
    actionStatus: 409,
    actionBody: { error: "This run is still working. Cancel it first.", code: "conflict" },
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  // Somebody else's Retry put it back to work meanwhile.
  db.run = baseRun({ status: "running", current_pass: "test" });
  await fromMore(page, /Start over from scratch/);
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  const refused = page.getByTestId("run-refused");
  await expect(refused).toContainText("This run is still working. Cancel it first.");
  await expect(refused.locator("..")).toBeFocused();
  const cancel = page.getByRole("button", { name: "Cancel run" });
  await expect(cancel).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  // The refreshes after it leave the focus where the person put it.
  await cancel.focus();
  const reads = () => db.calls.filter((c) => /^GET \/api\/runs\/[^/]+$/.test(c.split("?")[0])).length;
  const before = reads();
  await expect.poll(reads, { timeout: 10_000 }).toBeGreaterThan(before + 1);
  await expect(cancel).toBeFocused();
  await expect(refused).toBeVisible();
});

test("a late answer about one run never shows on the next one's page", async ({ page }) => {
  const newer = "01RUNNEWER00000000000000B";
  await mockApi(page, {
    run: baseRun({ status: "failed", current_pass: "test" }),
    actionStatus: 409,
    actionBody: { error: "This ticket has a newer run.", code: "conflict", run_id: newer },
  });
  let hold = false;
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  const reads = (id: string) => (url: URL) => url.hostname === "localhost" && url.pathname === `/api/runs/${id}`;
  await page.route(reads("01RUNDONE000000000000000A"), async (route) => {
    if (hold) await held;
    await route.fallback();
  });
  await page.route(reads(newer), (route) => route.fulfill({ json: baseRun({ run_id: newer, title: "Show stock in the cart" }) }));
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const title = (name: string) => page.getByRole("heading", { level: 1, name });
  await expect(title("Show stock on the product page")).toBeVisible();
  hold = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await page.getByTestId("run-refused").getByRole("link", { name: "Open that run" }).click();
  await expect(title("Show stock in the cart")).toBeVisible();
  const late = page.waitForResponse((r) => reads("01RUNDONE000000000000000A")(new URL(r.url())));
  release();
  await (await late).finished();
  await page.waitForTimeout(500);
  await expect(title("Show stock in the cart")).toBeVisible();
  await expect(title("Show stock on the product page")).toHaveCount(0);
  await expect(page.getByTestId("run-refused")).toHaveCount(0);
});

test.describe("going to another run", () => {
  const FIRST = "01RUNDONE000000000000000A";
  const OTHER = "01RUNOTHER000000000000000B";
  const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
  /** From one run to another without loading the page again, as a link does. */
  const go = async (page: Page, id: string, name: string) => {
    await page.evaluate((to) => window.history.pushState(null, "", `/runs/detail/?id=${to}`), id);
    await expect(title(page, name)).toBeVisible();
  };
  /** Two runs, and a Retry whose answer comes when the test says. */
  const twoRuns = async (page: Page, init: Partial<Backend> = {}) => {
    const db = await mockApi(page, { run: baseRun({ status: "failed", current_pass: "test" }), ...init });
    await page.route((url) => url.pathname === `/api/runs/${OTHER}`, (route) => route.fulfill({ json: baseRun({ run_id: OTHER, title: "Show stock in the cart" }) }));
    let answer = () => {};
    const held = new Promise<void>((done) => { answer = done; });
    await page.route((url) => url.pathname.endsWith("/retry"), async (route) => {
      await held;
      await route.fallback();
    });
    return { db, answer };
  };

  test("a refusal that comes after it is still said, with the run's name", async ({ page }) => {
    const { answer } = await twoRuns(page, { actionStatus: 409, actionBody: { error: "Priya is working on this ticket.", code: "conflict" } });
    await page.goto(`/runs/detail/?id=${FIRST}`);
    await page.getByRole("button", { name: "Retry" }).click();
    await go(page, OTHER, "Show stock in the cart");
    answer();
    await expect(page.getByText("Show stock on the product page: This run wasn't started again. Priya is working on this ticket.")).toBeVisible();
    await expect(page.getByTestId("run-refused")).toHaveCount(0);
    await expect(title(page, "Show stock in the cart")).toBeVisible();
  });

  test("a Retry that worked doesn't take the person away from it", async ({ page }) => {
    const { answer } = await twoRuns(page);
    await page.goto(`/runs/detail/?id=${FIRST}`);
    await page.getByRole("button", { name: "Retry" }).click();
    await go(page, OTHER, "Show stock in the cart");
    answer();
    await expect(page.getByText("Run started again.")).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL(new RegExp(OTHER));
    await expect(title(page, "Show stock in the cart")).toBeVisible();
  });

  test("the question about a run closes when its page does", async ({ page }) => {
    const { db } = await twoRuns(page);
    await page.goto(`/runs/detail/?id=${OTHER}`);
    await expect(title(page, "Show stock in the cart")).toBeVisible();
    await go(page, FIRST, "Show stock on the product page");
    await fromMore(page, /Start over from scratch/);
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(OTHER));
    await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
    await expect(title(page, "Show stock in the cart")).toBeVisible();
    expect(db.posts).toEqual([]);
    // It opens again for the run it is asked about.
    await fromMore(page, /Start over from scratch/);
    await page.getByRole("button", { name: "Start over", exact: true }).click();
    await expect.poll(() => db.calls.filter((c) => c.startsWith("POST"))).toEqual([`POST /api/runs/${OTHER}/reset`]);
  });
});

test("a refusal leaves the focus with somebody who is typing", async ({ page }) => {
  await mockApi(page, {
    run: baseRun({ status: "failed", current_pass: "test" }),
    actionStatus: 409,
    actionBody: { error: "This run is still working. Cancel it first.", code: "conflict" },
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await page.getByRole("button", { name: "Retry" }).click();
  const refused = page.getByTestId("run-refused");
  await expect(refused.locator("..")).toBeFocused();
  // Any field of the page will do; this one is the test's own.
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "typing";
    document.body.append(field);
  });
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route((url) => url.pathname.endsWith("/retry"), async (route) => {
    await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(refused).toHaveCount(0);
  await page.locator("#typing").focus();
  release();
  await expect(refused).toBeInViewport();
  await expect(page.locator("#typing")).toBeFocused();
});

test("a viewer sees the run but no buttons the server would refuse", async ({ page }) => {
  await mockApi(page, { role: "viewer", run: baseRun({ status: "failed", current_pass: "test" }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByRole("heading", { name: "Show stock on the product page" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Open pull request #101/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Start over/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Address PR comments" })).toHaveCount(0);
});

test("a link without a run id explains itself", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/runs/detail/");
  await expect(page.getByText("No run picked")).toBeVisible();
  await expect(page.getByTestId("breadcrumb").getByRole("link", { name: "Runs" })).toBeVisible();
  await shot(page, "runs-detail-no-id");
  expect(errors).toEqual([]);
});

test("a run that doesn't exist says so, and a server error offers a retry", async ({ page }) => {
  const db = await mockApi(page, { runStatus: 404 });
  await page.goto("/runs/detail/?id=01RUNMISSING0000000000000");
  await expect(page.getByText("Run not found")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);

  db.runStatus = 500;
  await page.reload();
  await expect(page.getByText("Couldn't load this run")).toBeVisible();
  await shot(page, "runs-detail-error");
  db.runStatus = 200;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Show stock on the product page" })).toBeVisible();
});

test("the agent log tab shows a failed load that can be retried", async ({ page }) => {
  const db = await mockApi(page, { agentLogFail: true });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=log");
  await expect(page.getByRole("link", { name: "Agent log" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Couldn't load the agent log.")).toBeVisible();
  db.agentLogFail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  // An old log: a call with no id and no result still reads as a sentence under the agent's words.
  const panel = page.getByTestId("agent-log-panel");
  await expect(panel.getByRole("heading", { name: /^Build/ })).toBeVisible();
  await expect(panel.getByText("Adding the table.")).toBeVisible();
  await expect(panel.getByTestId("log-step")).toContainText("Wrote");
  await shot(page, "runs-detail-agent-log");
});

// ── Team agents asked ────────────────────────────────────────────────

/** The section alone at both widths, plus the whole page. */
async function asksShot(page: Page, name: string) {
  await shot(page, name);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(200);
    await page.getByTestId("team-asks").screenshot({ path: path.join(SHOTS_DIR, `${name}-section-${width}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("one ask to a team agent is one row: who asked, which agent, its gaps, and what the planner did", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { asks: ONE_ASK, traces: [...TRACES, ...ASK_TRACES.slice(0, 1)] });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=activity");
  const section = page.getByTestId("team-asks");
  await expect(section.getByRole("heading", { name: /Team agents asked/ })).toContainText("(1)");
  await expect(page.getByTestId("asks-summary")).toHaveText("1 team agent reviewed the plan · 3 gaps · plan revised once");
  const row = section.getByTestId("ask-row");
  await expect(row.getByRole("link", { name: "requirements-reviewer" })).toHaveAttribute("href", /\/skills\/agent\/?\?repo=your-team%2Fplaybook&path=agents%2Frequirements-reviewer\.md/);
  await expect(row).toContainText("Asked by the Planner");
  await expect(row).toContainText("14s");
  await expect(row).toContainText("18K tokens");
  await modelUseShots(page, "run-team-asks", (p) => p.getByTestId("team-asks"));
  await expect(row).not.toContainText("$");
  await expect(row).toContainText("3 gaps");
  // The framing question is never on the row; it is behind one disclosure.
  await expect(section.getByText("Apply only the parts of your rubric")).toBeHidden();
  await expect(section.getByText("What the reviewing agents were asked")).toBeVisible();
  await expect(page.getByTestId("asks-next-plan")).toHaveText("Planner revised the plan on these notes.");
  // Collapsed until asked.
  await expect(section.getByTestId("gap")).toHaveCount(0);
  await row.getByRole("button", { name: "Show requirements-reviewer's answer" }).click();
  await expect(section.getByTestId("gap")).toHaveCount(3);
  await expect(section.getByTestId("gap-file")).toHaveText(["proposal.md", "spec.md", "tasks.md"]);
  // The chip names the file; the line doesn't say it again.
  await expect(section.getByTestId("gap").first()).toContainText("The goal never says which page");
  await expect(section.getByTestId("gap").first()).not.toContainText("proposal.md:");
  await expect(section.getByTestId("gap").nth(1).locator("code")).toHaveText("Out of stock");
  await asksShot(page, "run-asks-one");
  expect(errors).toEqual([]);
});

test("eight asks group by step, open one at a time, and say what each step did", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { asks: MANY_ASKS, traces: [...TRACES, ...ASK_TRACES] });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=activity");
  const section = page.getByTestId("team-asks");
  await expect(page.getByTestId("asks-summary")).toHaveText(
    "8 asks to 7 team agents · 5 gaps · plan revised · 2 without an answer",
  );
  await expect(section.getByRole("heading", { level: 3 })).toHaveText([/Plan review\s*3/, /PR description review\s*3/, /Questions\s*2/]);
  await expect(section.getByTestId("ask-row")).toHaveCount(8);
  await expect(page.getByTestId("asks-next-plan")).toHaveText("Planner revised the plan on these notes.");
  await expect(page.getByTestId("asks-next-prose")).toHaveText("Writer kept the draft: the revision didn't hold.");
  const rows = section.getByTestId("ask-row");
  await expect(rows.filter({ hasText: "security-reviewer" })).toContainText("No gaps");
  await expect(rows.filter({ hasText: "link-checker" })).toContainText("Timed out");
  await expect(rows.filter({ hasText: "link-checker" })).toContainText("2m");
  await expect(rows.filter({ hasText: "Asked by the Coder" })).toContainText("Failed");
  // One open at a time.
  await rows.filter({ hasText: "accessibility-checker" }).getByRole("button", { name: /Show accessibility-checker/ }).click();
  await expect(section.getByTestId("gap")).toHaveCount(1);
  await rows.filter({ hasText: "Asked by the Planner" }).filter({ hasText: "domain-expert" }).getByRole("button", { name: /Show domain-expert/ }).click();
  await expect(section.getByTestId("gap")).toHaveCount(0);
  await expect(section.getByText("Does a book on back order count as sold out on the product page?")).toBeVisible();
  await expect(section.locator("strong", { hasText: "sold out" })).toBeVisible();
  await asksShot(page, "run-asks-many");
  expect(errors).toEqual([]);
});

test("a finished run with an old error says it's done; the old error waits in Activity", async ({ page }) => {
  await mockApi(page, { run: baseRun({ status: "completed", error: "TypeError: Cannot read properties of undefined (reading 'times')" }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toContainText("Pull request #101 is ready for review");
  await expect(page.getByText(/TypeError/)).toHaveCount(0);
  await expect(page.getByText("CoderHelm couldn't finish this run")).toHaveCount(0);
  await openTab(page, "Activity");
  await expect(page.getByText("A problem earlier in this run")).toBeVisible();
});

test("the run tabs fit a phone, and the tasks sit right under the progress", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const steps = await page.getByRole("list", { name: "Steps" }).boundingBox();
  const tasks = await page.getByText("Tasks", { exact: true }).boundingBox();
  const time = await page.getByTestId("stat-time").boundingBox();
  expect(tasks!.y).toBeGreaterThan(steps!.y);
  expect(tasks!.y).toBeLessThan(time!.y);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});


test("a Jira run's ticket is a link to the team's own Jira site, and its pull request link goes to GitHub", async ({ page }) => {
  await mockApi(page, { run: baseRun({ ticket_source: "jira", ticket_id: "ACME-12", trigger: { kind: "jira" } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=details");
  const ticket = page.getByTestId("run-ticket-link");
  await expect(ticket).toHaveAttribute("href", "https://acme.atlassian.net/browse/ACME-12");
  await expect(ticket).toHaveAttribute("target", "_blank");
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByRole("link", { name: /Open pull request #101/ }).first()).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
});

test("a GitHub issue run's id stays plain text: no Jira link is built for it", async ({ page }) => {
  await mockApi(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A&tab=details");
  await expect(page.getByText("your-team/web#1234").first()).toBeVisible();
  await expect(page.getByTestId("run-ticket-link")).toHaveCount(0);
});

// ── The UI proof ────────────────────────────────────────────────────────────
// The proof of a made-up shop's cart change, shaped like a run of CoderHelm's
// driver: the cart shows one total line, and Place order opens the order page.

const UI_MEDIA = "https://media.coderhelm.example/ui-proof";

function uiAssert(s: number, side: "head" | "base", i: number, says: string, passed: boolean | null, error = "", film: [number, number] = [0, 0]) {
  const at = (w: string) => (passed === null ? "" : `s${s}/${side}/a${i}-${w}.png`);
  return { says, does: [], passed, error, desktop: at("desktop"), phone: at("phone"), desktop_full: at("desktop-full"), phone_full: at("phone-full"), dropped: "", film_from: film[0], film_at: film[1] };
}

function uiLeg(s: number, side: "head" | "base", assertions: ReturnType<typeof uiAssert>[], extra: Record<string, unknown> = {}) {
  return { ran: true, skipped: false, why: "", assertions, video: "", film_secs: 0, gif: "", trace: s === 0 ? `s${s}/${side}/trace.zip` : "", console_errors: [] as string[], failed_requests: [] as string[], secs: 9.4, ...extra };
}

const NOT_RUN = { ran: false, skipped: false, why: "", assertions: [] as ReturnType<typeof uiAssert>[], video: "", film_secs: 0, gif: "", trace: "", console_errors: [] as string[], failed_requests: [] as string[], secs: 0 };

const UI_PROOF = {
  head: "abc1234def56",
  base_ref: "main",
  screen: true,
  why: "",
  head_side: { how: "preview", label: "the preview", why: "" },
  base_side: { how: "staging", label: "staging", why: "" },
  criteria: [
    {
      criterion: "The cart shows one total line",
      page: "/cart",
      verdict: "shown",
      verdict_text: "Works now: broken on `main`, works on this pull request.",
      steps: ["Open `/cart`", "Expect: The cart opens", "Expect: The total shows", "Expect: The cart shows one total line"],
      head: uiLeg(0, "head", [uiAssert(0, "head", 0, "The cart opens", true), uiAssert(0, "head", 1, "The total shows", true), uiAssert(0, "head", 2, "The cart shows one total line", true)]),
      base: uiLeg(0, "base", [
        uiAssert(0, "base", 0, "The cart opens", true),
        uiAssert(0, "base", 1, "The total shows", true),
        uiAssert(0, "base", 2, "The cart shows one total line", false, "it is still visible"),
      ]),
    },
    {
      criterion: "Place order opens the order page",
      page: "/checkout",
      verdict: "shown",
      verdict_text: "Works now: broken on `main`, works on this pull request.",
      steps: ["Open `/checkout`", "Type \"buyer@example.com\" in the field labelled \"Email\"", "Click the button \"Place order\"", "Expect: The order page opens", "Expect: The order is placed"],
      head: uiLeg(1, "head", [uiAssert(1, "head", 0, "The order page opens", true, "", [0, 5.9]), uiAssert(1, "head", 1, "The order is placed", true, "", [6.3, 6.6])], { video: "s1/head/video.mp4", film_secs: 7.6, console_errors: ["Failed to load the gift wrap options: 503"] }),
      base: uiLeg(1, "base", [uiAssert(1, "base", 0, "The order page opens", false, "the address is http://staging.shop.example/checkout", [0, 6.5]), uiAssert(1, "base", 1, "The order is placed", null, "an earlier assertion failed")], { video: "s1/base/video.mp4", film_secs: 6.7 }),
    },
    {
      criterion: "The order email is sent once",
      page: "",
      verdict: "unverified",
      verdict_text: "Couldn't check: it can't be shown in a browser: a mail job with no page.",
      steps: [],
      head: NOT_RUN,
      base: NOT_RUN,
    },
  ],
  unverified: [
    { what: "\"The order email is sent once\"", why: "it can't be shown in a browser: a mail job with no page" },
    { what: "Hidden for privacy", why: "the trace of \"Place order opens the order page\" on this pull request: it holds a value typed into a masked field" },
  ],
  title: "2 of 3 checked: both work on this pull request and were broken on `main`. 1 couldn't be checked.",
  conclusion: "neutral",
  required: false,
  recording: false,
  video: true,
  asked_by: "",
  video_asked: false,
  limit: "",
  made_on: "abc1234def56",
  build_secs: 214,
  tokens: 9200,
  bytes: 640_000,
  kept_until: "2099-01-21",
  media_gone: false,
};

const ON_GITHUB = "https://github.com/acme/shop/blob/refs/coderhelm/screenshots/pr-7";

/** An Expo app's proof on a simulator: tall frames at their address on GitHub, the pull request alone. */
const SIM_PROOF = (() => {
  const a = (i: number, says: string) => ({ ...uiAssert(0, "head", i, says, true), desktop: `${ON_GITHUB}/sim-a${i}.png?raw=true`, desktop_full: `${ON_GITHUB}/sim-a${i}.png?raw=true`, phone: "", phone_full: "" });
  const leg = { ...NOT_RUN, ran: true, secs: 31, assertions: [a(0, "The cart opens"), a(1, "The gift note shows under the total")], gif: `${ON_GITHUB}/sim.gif?raw=true` };
  return {
    ...UI_PROOF,
    head_side: { how: "simulator", label: "an iOS simulator", why: "" },
    base_side: { how: "none", label: "", why: "" },
    criteria: [
      {
        criterion: "A gift note shows in the cart",
        page: "",
        verdict: "head_only",
        verdict_text: "Works on this pull request.",
        steps: ["Tap \"Cart\"", "Expect: The cart opens", "Type \"Happy birthday\" in the field labelled \"Gift note\"", "Expect: The gift note shows under the total"],
        head: leg,
        base: { ...NOT_RUN, skipped: true },
      },
    ],
    unverified: [],
    title: "1 of 1 checked: it works on this pull request.",
    video: false,
    build_secs: 262,
    bytes: 0,
    kept_until: "",
  };
})();

/** The proof as a server on an earlier release answers it: frames by address, and none of the newer fields. */
function earlier(proof: typeof UI_PROOF) {
  const at = (n: string) => (n ? `${ON_GITHUB}/${n}?raw=true` : "");
  const leg = (l: ReturnType<typeof uiLeg>) => ({
    ran: l.ran,
    why: l.why,
    assertions: l.assertions.map((a) => ({ says: a.says, passed: a.passed, error: a.error, desktop: at(a.desktop), phone: at(a.phone), desktop_full: at(a.desktop_full), phone_full: at(a.phone_full), dropped: a.dropped })),
    video: at(l.video),
    gif: "",
    trace: at(l.trace),
    console_errors: l.console_errors,
    failed_requests: l.failed_requests,
    secs: l.secs,
  });
  const { head, base_ref, screen, why, head_side, base_side, unverified, title, conclusion, required } = proof;
  const criteria = proof.criteria.map((c) => ({ ...c, head: leg(c.head), base: leg(c.base) }));
  return { head, base_ref, screen, why, head_side, base_side, unverified, title, conclusion, required, criteria };
}

async function stubUiMedia(page: Page, proof: unknown = UI_PROOF) {
  // Each name's address is asked for once, then read from the store: a
  // stand-in here, or a recorded run of CoderHelm's driver when
  // E2E_UI_PROOF_MEDIA names its folder.
  const dir = process.env.E2E_UI_PROOF_MEDIA;
  const asked: string[] = [];
  await page.route(/\/api\/runs\/[^/]+\/ui-proof\/(media|video)$/, (route) => {
    asked.push(`${route.request().method()} ${new URL(route.request().url()).pathname.split("/").pop()}`);
    if (route.request().method() === "POST") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ asked: true }) });
    const names = JSON.stringify(proof).match(/s\d\/(?:head|base)\/[a-z0-9-]+\.(?:png|mp4|zip)/g) ?? [];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ head: UI_PROOF.head, urls: Object.fromEntries(names.map((n) => [n, `${UI_MEDIA}/${n}`])) }) });
  });
  await page.route(/media\.coderhelm\.example\/ui-proof\/|github\.com\/acme\/shop\/blob\//, (route) => {
    const rel = new URL(route.request().url()).pathname.split(/\/ui-proof\/|\/pr-7\//)[1] ?? "";
    const file = dir ? path.join(dir, rel) : "";
    const type = rel.endsWith(".mp4") ? "video/mp4" : rel.endsWith(".zip") ? "application/zip" : rel.endsWith(".gif") ? "image/gif" : "image/png";
    if (file && fs.existsSync(file)) return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(file) });
    return route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from(PIXEL.split(",")[1], "base64") });
  });
  return asked;
}

/** A look at the page: a video and a picture of each side, and nothing that passed or failed. */
const lookLeg = (side: "head" | "base", extra: Record<string, unknown> = {}) => ({
  ...NOT_RUN,
  ran: true,
  assertions: [{ ...uiAssert(1, side, 0, "Scroll to what changed", null), desktop: `s1/${side}/a0-desktop-full.png` }],
  video: `s1/${side}/video.mp4`,
  film_secs: 6,
  ...extra,
});
const LOOK_PROOF = {
  ...UI_PROOF,
  alone: true,
  asked_by: "octocat",
  look: { page: "/cart", head: lookLeg("head"), base: lookLeg("base") },
  criteria: [{ ...UI_PROOF.criteria[0], verdict: "unverified", verdict_text: "Couldn't check: the page asks `cdn.shop.example`, which the sandbox couldn't reach; add it to the hosts the sandbox may reach.", head: NOT_RUN, base: NOT_RUN }],
  unverified: [{ what: "\"The cart shows one total line\"", why: "the page asks `cdn.shop.example`, which the sandbox couldn't reach; add it to the hosts the sandbox may reach" }],
  title: "A look at `/cart`: nothing could be checked.",
};

/** The panel alone, the page tall enough that nothing sticky covers it. */
async function panelShots(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const panel = page.getByTestId("run-ui-proof");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const box = await panel.boundingBox();
    if (!box) continue;
    await page.setViewportSize({ width, height: Math.ceil(box.y + box.height + 120) });
    await panel.evaluate((e) => { for (let p: Element | null = e; p; p = p.parentElement) p.scrollTop = 0; });
    await page.waitForTimeout(500);
    await panel.screenshot({ path: path.join(dir, `${name}-${width}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("the UI proof panel shows each criterion's before and after frames, with the rest one click away", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: UI_PROOF }) });
  await stubShots(page);
  const asked = await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const panel = page.getByTestId("run-ui-proof");
  await expect(panel).toHaveAttribute("data-conclusion", "neutral");
  await expect(panel.getByText("Doesn't block merging")).toBeVisible();
  await expect(page.getByTestId("ui-proof-title")).toContainText("2 of 3 checked: both work on this pull request and were broken on main.");
  const criteria = page.getByTestId("ui-proof-criterion");
  await expect(criteria).toHaveCount(3);
  const cart = criteria.nth(0);
  await expect(cart).toHaveAttribute("data-verdict", "shown");
  await expect(cart.getByText("Works now: broken on main, works on this pull request.")).toBeVisible();
  await expect(cart.getByText("Before: main on staging")).toBeVisible();
  await expect(cart.getByText("After: this pull request on the preview")).toBeVisible();
  // The deciding frames, side by side, each opening the whole page.
  const frames = cart.locator('[data-testid="ui-proof-side"] [data-testid="ui-proof-frame"]');
  await expect(frames).toHaveCount(2);
  await expect(frames.nth(0)).toHaveAttribute("src", `${UI_MEDIA}/s0/base/a2-desktop.png`);
  await expect(frames.nth(1)).toHaveAttribute("src", `${UI_MEDIA}/s0/head/a2-desktop.png`);
  await expect(cart.locator('[data-testid="ui-proof-side"] a').nth(1)).toHaveAttribute("href", `${UI_MEDIA}/s0/head/a2-desktop-full.png`);
  // The one filmed flow is first: after the change, then before it, with a
  // button for each check that ran.
  const film = page.getByTestId("ui-proof-film");
  await expect(film).toHaveCount(1);
  await expect(film.getByTestId("ui-proof-video")).toHaveAttribute("src", `${UI_MEDIA}/s1/head/video.mp4`);
  await expect(film.getByTestId("ui-proof-chapter")).toHaveCount(2);
  await expect(film.getByTestId("ui-proof-chapter").nth(1)).toHaveText("The order is placedPassed at 0:06");
  await film.getByRole("button", { name: "Before" }).click();
  await expect(film.getByTestId("ui-proof-video")).toHaveAttribute("src", `${UI_MEDIA}/s1/base/video.mp4`);
  await expect(film.getByTestId("ui-proof-chapter")).toHaveCount(1);
  // What wasn't reached is said, never as failed or passed.
  await expect(film.getByRole("list", { name: "What was checked" })).toContainText("The order is placedCouldn't be checked");
  await film.getByRole("button", { name: "After" }).click();
  await expect(cart.getByRole("link", { name: "Download this pull request's trace" })).toHaveAttribute("href", `${UI_MEDIA}/s0/head/trace.zip`);
  await expect(page.getByTestId("ui-proof-use")).toHaveText("Used 4 minutes in the sandbox, 9K tokens, 0.6 MB kept. Pictures and videos are deleted on January 21.");
  const reads = asked.length;
  // Phone width: the same frames at 390.
  await page.getByTestId("ui-proof-width").getByRole("button", { name: "Phone" }).click();
  await expect(frames.nth(1)).toHaveAttribute("src", `${UI_MEDIA}/s0/head/a2-phone.png`);
  await page.getByTestId("ui-proof-width").getByRole("button", { name: "Desktop" }).click();
  // Every frame and what the browser said are there when opened.
  await cart.getByText("Every frame, 3 checks").click();
  await expect(cart.getByTestId("ui-proof-assertion")).toHaveCount(3);
  await cart.getByText("Every frame, 3 checks").click();
  const order = criteria.nth(1);
  await order.getByText("What the browser reported on this pull request, 1").click();
  await expect(order.getByText("Failed to load the gift wrap options: 503")).toBeVisible();
  await order.getByText("What the browser reported on this pull request, 1").click();
  // What wasn't verified is always said, once: in its card, or in the list when no card says it.
  const open = page.getByTestId("ui-proof-unverified");
  await expect(criteria.nth(2)).toContainText("a mail job with no page");
  await expect(open).not.toContainText("a mail job with no page");
  await expect(open).toContainText('"The order is placed" on main: an earlier assertion failed.');
  await expect(open).toContainText("a value typed into a masked field");
  // Read when the page opened, never again: a new address would start the video over.
  expect(asked).toEqual(Array(reads).fill("GET media"));
  await shot(page, "run-ui-proof");
  await panelShots(page, "run-ui-proof-panel");
  expect(errors).toEqual([]);
});

async function openProof(page: Page, proof: Record<string, unknown>) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: proof }) });
  await stubShots(page);
  await stubUiMedia(page, proof);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-ui-proof")).toBeVisible();
  return page.getByTestId("run-ui-proof");
}

test("a look at the page shows both sides' videos, with no result and nothing to follow", async ({ page }) => {
  const errors = watchConsole(page);
  const panel = await openProof(page, LOOK_PROOF);
  await expect(page.getByTestId("ui-proof-title")).toHaveText("A look at /cart: nothing could be checked. Opened on abc1234: this pull request on the preview, main on staging.");
  const look = page.getByTestId("ui-proof-look");
  await expect(look).toContainText("A look at the page/cart");
  await expect(look.getByTestId("ui-proof-look-side")).toHaveCount(2);
  await expect(look.getByTestId("ui-proof-look-side").nth(0)).toContainText("Before: main on staging");
  await expect(look.getByTestId("ui-proof-look-side").nth(1)).toContainText("After: this pull request on the preview");
  await expect(look.getByTestId("ui-proof-look-video").nth(0)).toHaveAttribute("src", `${UI_MEDIA}/s1/base/video.mp4`);
  await expect(look.getByTestId("ui-proof-look-video").nth(1)).toHaveAttribute("src", `${UI_MEDIA}/s1/head/video.mp4`);
  await expect(look.getByTestId("ui-proof-look-video").nth(1)).toHaveAttribute("poster", `${UI_MEDIA}/s1/head/a0-desktop-full.png`);
  await expect(look).not.toContainText(/passed|failed|couldn't be checked/i);
  await expect(page.getByTestId("ui-proof-alone")).toContainText("it starts no work and holds no merge");
  await expect(panel).not.toContainText(/fixing|sent back|still broken/i);
  // The host to allow is named.
  await expect(page.getByTestId("ui-proof-criterion")).toContainText("the page asks cdn.shop.example, which the sandbox couldn't reach");
  // The card says it already, word for word.
  await expect(page.getByTestId("ui-proof-unverified")).toHaveCount(0);
  await panelShots(page, "run-ui-proof-look");
  expect(errors).toEqual([]);
});

test("a side of a look with nothing to show says why in one sentence, and a picture stands in for a video", async ({ page }) => {
  const proof = {
    ...LOOK_PROOF,
    criteria: [],
    unverified: [],
    base_side: { how: "none", label: "", why: "the base couldn't be reached" },
    look: {
      page: "/cart",
      base: { ...NOT_RUN, why: "`/cart` didn't open in 60 seconds in the app started in the sandbox" },
      head: lookLeg("head", { video: "", film_secs: 0, no_video: "the page stayed blank" }),
    },
  };
  const panel = await openProof(page, proof);
  const sides = page.getByTestId("ui-proof-look-side");
  await expect(sides.nth(0)).toHaveText("Before: main/cart didn't open in 60 seconds in the app started in the sandbox.");
  await expect(sides.nth(0).locator("img, video")).toHaveCount(0);
  await expect(sides.nth(1).getByTestId("ui-proof-look-picture")).toHaveAttribute("src", `${UI_MEDIA}/s1/head/a0-desktop-full.png`);
  await expect(sides.nth(1).getByTestId("ui-proof-look-why")).toHaveText("No video of it: the page stayed blank.");
  // The look says that nothing was checked; no second box does.
  await expect(page.getByTestId("ui-proof-unverified")).toHaveCount(0);
  await panelShots(page, "run-ui-proof-look-one-side");

  // A server from before the reason of its own: it came as the side's, or not at all.
  await openProof(page, { ...proof, look: { ...proof.look, head: lookLeg("head", { video: "", film_secs: 0, why: "no video of it: the page stayed blank" }) } });
  await expect(sides.nth(1).getByTestId("ui-proof-look-why")).toHaveText("No video of it: the page stayed blank.");
  await openProof(page, { ...proof, look: { ...proof.look, head: lookLeg("head", { video: "", film_secs: 0 }) } });
  await expect(sides.nth(1).getByTestId("ui-proof-look-why")).toHaveText("No video of it was kept.");

  // A side left out on purpose, and its reason when there is one.
  await openProof(page, { ...proof, look: { ...proof.look, head: lookLeg("head"), base: { ...NOT_RUN, skipped: true } } });
  await expect(sides.nth(0)).toContainText("Left out on purpose: only the pull request was opened.");
  await expect(sides.nth(0).locator("img, video")).toHaveCount(0);
  // Deleted after a month: the title stays, without the two sides.
  await openProof(page, { ...LOOK_PROOF, media_gone: true });
  await expect(page.getByTestId("ui-proof-look")).toHaveCount(0);
  await expect(panel).toContainText("The pictures and videos were deleted after 30 days.");
});

test("a video one person asked for says what didn't work, and never that it is being fixed", async ({ page }) => {
  const failed = { ...UI_PROOF.criteria[1], verdict: "fails", verdict_text: "Didn't work on this pull request: \"The order page opens\" failed: the address is http://staging.shop.example/checkout.", head: UI_PROOF.criteria[1].base };
  const panel = await openProof(page, { ...UI_PROOF, alone: true, look: null, criteria: [failed], unverified: [], title: "1 of 1 checked: it didn't work on this pull request." });
  await expect(page.getByTestId("ui-proof-criterion")).toContainText("Didn't work");
  await expect(panel).not.toContainText(/fixing|sent back|still broken/i);
  await expect(panel).toContainText("Doesn't block merging");
  await expect(page.getByTestId("ui-proof-look")).toHaveCount(0);
  // A check without a result is listed with its reason, and nothing claims that every check ran.
  const gaps = page.getByTestId("ui-proof-unverified");
  await expect(gaps.locator("li")).toHaveText(['"The order is placed" on main: an earlier assertion failed.', '"The order is placed" on this pull request: an earlier assertion failed.']);
  await expect(gaps).not.toContainText("every criterion ran");
  await panelShots(page, "run-ui-proof-alone-failed");
});

test("a check's side with no picture says its reason in a sentence, not an empty box", async ({ page }) => {
  const c = UI_PROOF.criteria[0];
  await openProof(page, { ...UI_PROOF, criteria: [{ ...c, verdict: "head_only", verdict_text: "Works on this pull request; `main` couldn't be checked.", base: { ...NOT_RUN, ran: true, why: "the time for this side ran out before its first check" } }], unverified: [], title: "1 of 1 checked: it works on this pull request, with `main` not checked." });
  const side = page.getByTestId("ui-proof-side").nth(0);
  await expect(side.getByTestId("ui-proof-hidden")).toHaveText("The time for this side ran out before its first check.");
  await expect(side.locator("img")).toHaveCount(0);
  // The card says it, and the panel doesn't claim every check ran.
  await expect(page.getByTestId("ui-proof-unverified")).toHaveCount(0);
  await panelShots(page, "run-ui-proof-side-without-picture");
});

const EMAIL = "an email address still showed after masking";
const SIGN_IN = "the page asked to sign in; save a test account in Preview access";
const NO_FILM = { video: "", film_secs: 0 };

/** One criterion of the made-up shop alone, as the server counts it. */
const only = (c: unknown, unverified: { what: string; why: string }[] = [], title = "1 of 1 checked: it works on this pull request and was broken on `main`.") => ({ ...UI_PROOF, criteria: [c], unverified, title });

test("a side with no video says why under the other side's, once", async ({ page }) => {
  const c = UI_PROOF.criteria[1];
  const passed = uiLeg(1, "base", [uiAssert(1, "head", 0, "The order page opens", true), uiAssert(1, "head", 1, "The order is placed", true)], { ...NO_FILM, no_video: "it went the same way there as on the pull request, whose video shows it" });
  const panel = await openProof(page, only({ ...c, verdict: "already_true", verdict_text: "Works on this pull request, and on `main` too.", base: passed }, [], "1 of 1 checked: it works on this pull request and worked on `main` before."));
  const film = page.getByTestId("ui-proof-film");
  await expect(film.getByTestId("ui-proof-video")).toHaveAttribute("src", `${UI_MEDIA}/s1/head/video.mp4`);
  await expect(film.getByTestId("ui-proof-no-video")).toHaveText("There is no video before the change: it went the same way there as on the pull request, whose video shows it.");
  await expect(film.getByRole("group", { name: "Which video" })).toHaveCount(0);
  // Nothing is missing: every check ran, with its pictures.
  await expect(page.getByTestId("ui-proof-unverified")).toContainText("Nothing: every criterion ran on this pull request and on main, with every picture kept.");
  await panelShots(page, "no-video-before-the-change");

  // The pull request's own, which the server also lists as cut short.
  const why = "it couldn't be encoded (the encoder ended with code 1)";
  await openProof(page, only({ ...c, head: { ...c.head, ...NO_FILM, no_video: why } }, [{ what: "Cut short", why: `no video of "${c.criterion}" on this pull request: ${why}` }]));
  await expect(film.getByTestId("ui-proof-video")).toHaveAttribute("src", `${UI_MEDIA}/s1/base/video.mp4`);
  await expect(film.getByTestId("ui-proof-no-video")).toHaveText(`There is no video of this pull request: ${why}.`);
  await expect(panel.getByText(why)).toHaveCount(1);
  await panelShots(page, "no-video-of-the-pull-request");

  // An older server gives no reason, and the page none.
  await openProof(page, only({ ...c, head: { ...c.head, ...NO_FILM } }, [{ what: "Cut short", why: `no video of "${c.criterion}" on this pull request: ${why}` }]));
  await expect(film.getByTestId("ui-proof-video")).toHaveCount(1);
  await expect(film.getByTestId("ui-proof-no-video")).toHaveCount(0);
  await expect(page.getByTestId("ui-proof-unverified")).toContainText(why);
});

test("with no video on either side the reasons stand where it would be, one reason as one sentence", async ({ page }) => {
  const c = UI_PROOF.criteria[1];
  const video = (on: string) => ({ what: "Hidden for privacy", why: `the video of "${c.criterion}" on ${on}: ${EMAIL}` });
  const panel = await openProof(page, only({ ...c, head: { ...c.head, ...NO_FILM, no_video: EMAIL }, base: { ...c.base, ...NO_FILM, no_video: EMAIL } }, [video("main"), video("this pull request")]));
  const film = page.getByTestId("ui-proof-film");
  await expect(film).toHaveText(`${c.criterion}There is no video: ${EMAIL}.`);
  await expect(film.locator("video")).toHaveCount(0);
  await expect(panel.getByText(EMAIL)).toHaveCount(1);
  await panelShots(page, "no-video-on-either-side");

  await openProof(page, only({ ...c, head: { ...c.head, ...NO_FILM, no_video: "its file couldn't be kept" }, base: { ...c.base, ...NO_FILM, no_video: EMAIL } }, [video("main")]));
  await expect(film.getByTestId("ui-proof-no-video")).toHaveText([`There is no video before the change: ${EMAIL}.`, "There is no video of this pull request: its file couldn't be kept."]);
  await panelShots(page, "no-video-two-reasons");

  // None was wanted, or an older server: no card for a video.
  await openProof(page, only({ ...c, head: { ...c.head, ...NO_FILM, no_video: "" }, base: { ...c.base, ...NO_FILM } }));
  await expect(film).toHaveCount(0);
});

test("a picture that was left out says why in its place, at its width, and not again in the list", async ({ page }) => {
  const c = UI_PROOF.criteria[0];
  const without = (leg: typeof c.head, i: number, clear: Record<string, string>) => ({ ...leg, assertions: leg.assertions.map((a, k) => (k === i ? { ...a, ...clear, dropped: EMAIL } : a)) });
  const line = (frame: string, on: string) => ({ what: "Hidden for privacy", why: `the ${frame} frame of "${c.criterion}" on ${on}: ${EMAIL}` });
  const desktop = { desktop: "", desktop_full: "" };
  const trace = { what: "Hidden for privacy", why: `the trace of "${c.criterion}" on main: it holds a secret value or a value typed into a masked field` };
  await openProof(page, only({ ...c, head: without(c.head, 2, desktop) }, [line("desktop", "this pull request"), line("desktop whole-page", "this pull request"), trace]));
  const after = page.getByTestId("ui-proof-side").nth(1);
  const gaps = page.getByTestId("ui-proof-unverified");
  await expect(after.getByTestId("ui-proof-hidden")).toHaveText(`No picture: ${EMAIL}.`);
  await expect(page.getByTestId("ui-proof-side").nth(0).locator("img")).toHaveCount(1);
  // What no place on the page says stays in the list.
  await expect(gaps.locator("li")).toHaveText([`Hidden for privacy: ${trace.why}.`]);
  await page.getByRole("button", { name: "Every frame, 3 checks" }).or(page.getByText("Every frame, 3 checks")).first().click();
  await expect(page.getByTestId("ui-proof-assertion").nth(2).getByTestId("ui-proof-frame-dropped")).toHaveText(`No picture on this pull request: ${EMAIL}.`);
  await expect(page.getByTestId("ui-proof-assertion").nth(2).locator("img")).toHaveCount(1);
  await panelShots(page, "picture-left-out");
  // Its phone picture was kept.
  await page.getByTestId("ui-proof-width").getByRole("button", { name: "Phone" }).click();
  await expect(after.locator("img")).toHaveCount(1);
  await expect(page.getByTestId("ui-proof-frame-dropped")).toHaveCount(0);

  // Only the phone's is missing.
  await openProof(page, only({ ...c, base: without(c.base, 2, { phone: "", phone_full: "" }) }, [line("phone", "main"), line("phone whole-page", "main")]));
  const before = page.getByTestId("ui-proof-side").nth(0);
  await expect(before.locator("img")).toHaveCount(1);
  await expect(gaps).toHaveCount(0);
  await page.getByTestId("ui-proof-width").getByRole("button", { name: "Phone" }).click();
  await expect(before.getByTestId("ui-proof-hidden")).toHaveText(`No picture: ${EMAIL}.`);
  await panelShots(page, "phone-picture-left-out");

  // The cut picture is there and only the whole page behind it isn't: the list says it.
  await openProof(page, only({ ...c, head: without(c.head, 2, { desktop_full: "" }) }, [line("desktop whole-page", "this pull request")]));
  await expect(after.locator("img")).toHaveCount(1);
  await expect(gaps).toContainText(EMAIL);
  // After a month no picture has a place, so the list says it.
  await openProof(page, { ...only({ ...c, head: without(c.head, 2, desktop) }, [line("desktop", "this pull request")]), media_gone: true });
  await expect(gaps).toContainText(EMAIL);
});

test("a page that asked to sign in shows no picture and no video, and says it once in a card", async ({ page }) => {
  const c = UI_PROOF.criteria[1];
  const asked = (side: "head" | "base") => uiLeg(1, side, [{ ...uiAssert(1, side, 0, "The order page opens", null, SIGN_IN), dropped: SIGN_IN }, uiAssert(1, side, 1, "The order is placed", null, "an earlier check failed")], { ...NO_FILM, why: SIGN_IN, no_video: `${SIGN_IN}, and such a page is never shown` });
  const line = (on: string) => ({ what: "Hidden for privacy", why: `the recording of "${c.criterion}" on ${on}: ${SIGN_IN}, and such a page is never shown` });
  await openProof(page, { ...only({ ...c, verdict: "unverified", verdict_text: `Couldn't check: ${SIGN_IN}.`, head: asked("head"), base: asked("base") }, [{ what: `"${c.criterion}"`, why: SIGN_IN }, line("this pull request"), line("main")], "Nothing could be checked."), alone: true });
  await expect(page.getByTestId("ui-proof-film")).toHaveText(`${c.criterion}There is no video: ${SIGN_IN}, and such a page is never shown.`);
  await expect(page.getByTestId("ui-proof-criterion").getByText(SIGN_IN).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("ui-proof-hidden")).toHaveText(["No picture was kept.", "No picture was kept."]);
  await expect(page.getByTestId("ui-proof-unverified")).not.toContainText(SIGN_IN);
  await expect(page.getByTestId("run-ui-proof")).not.toContainText(/fixing|sent back|still broken/i);
  await panelShots(page, "page-asked-to-sign-in");
});

test("a look says why a side has no video and no picture, and the list doesn't say it again", async ({ page }) => {
  const at = (what: string, on: string) => ({ what: "Hidden for privacy", why: `${what} on ${on}: ${EMAIL}` });
  const picture = (side: "head" | "base") => [{ ...lookLeg(side).assertions[0], desktop: "", dropped: EMAIL }];
  const look = (base: unknown) => ({ ...LOOK_PROOF, criteria: [], look: { page: "/cart", head: lookLeg("head"), base } });
  const frame = at('the desktop frame of "Scroll to what changed" (The look at /cart)', "main");
  const why = page.getByTestId("ui-proof-look-side").nth(0).getByTestId("ui-proof-look-why");
  await openProof(page, { ...look(lookLeg("base", { ...NO_FILM, no_video: EMAIL, assertions: picture("base") })), unverified: [frame, at('the video of "The look at /cart"', "main")] });
  await expect(why).toHaveText(`No video or picture of it: ${EMAIL}.`);
  await expect(page.getByTestId("ui-proof-unverified")).toHaveCount(0);
  await expect(page.getByTestId("ui-proof-look")).not.toContainText(/passed|failed/i);
  await panelShots(page, "look-without-video-and-picture");
  // Two reasons, one sentence each.
  await openProof(page, { ...look(lookLeg("base", { ...NO_FILM, no_video: "the page stayed blank", assertions: picture("base") })), unverified: [frame] });
  await expect(why).toHaveText(`No video of it: the page stayed blank. No picture: ${EMAIL}.`);
  await expect(page.getByTestId("ui-proof-unverified")).toHaveCount(0);
  // Beside its video nothing is missing, so the list says what was left out.
  await openProof(page, { ...look(lookLeg("base", { assertions: picture("base") })), unverified: [frame] });
  await expect(page.getByTestId("ui-proof-look-video")).toHaveCount(2);
  await expect(why).toHaveCount(0);
  await expect(page.getByTestId("ui-proof-unverified")).toContainText(EMAIL);
});

const HELD_LIMIT = "the team has used its 10 UI proofs for today; it is tried again after Jan 2, 00:00 UTC";

test("a run whose change touches no screen shows no UI proof panel, and a limit or deleted media are said", async ({ page }) => {
  await mockApi(page, { run: baseRun({ ui_proof: { ...UI_PROOF, screen: false, why: "the change touches no screen", criteria: [], unverified: [] } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toBeVisible();
  await expect(page.getByTestId("run-ui-proof")).toHaveCount(0);
  await mockApi(page, { run: baseRun({ ui_proof: { ...UI_PROOF, criteria: [], unverified: [], limit: "the team has used its 10 UI proofs for today" } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-limit")).toHaveText("Nothing was made: the team has used its 10 UI proofs for today.");
  await expect(page.getByTestId("run-ui-proof")).not.toContainText("equire");
  // Where a merge waits for it, the panel says so, and why nothing is there.
  const held = { ...UI_PROOF, criteria: [], unverified: [], required: true, conclusion: "failure" };
  await mockApi(page, { run: baseRun({ ui_proof: { ...held, limit: HELD_LIMIT } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-limit")).toHaveText(`Nothing was made: ${HELD_LIMIT}. This repository requires the UI proof to merge.`);
  await expect(page.getByTestId("run-ui-proof")).toContainText("Required to merge: not passing");
  await mockApi(page, { run: baseRun({ ui_proof: { ...held, waits_for: "deploy to finish" } }) });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-waits")).toHaveText("None was made yet. It waits for deploy to finish. This repository requires the UI proof to merge.");
  // One that couldn't be checked can be tried again on the same commit.
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: { ...held, criteria: [UI_PROOF.criteria[2]], title: "Couldn't be checked: the page asked for a sign-in" } }) });
  await stubShots(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-title")).toContainText("the page asked for a sign-in");
  await expect(page.getByTestId("ui-proof-ask")).toBeEnabled();
  // An ask that made nothing leaves the proof there, and says why.
  await mockApi(page, { run: baseRun({ ui_proof: { ...UI_PROOF, not_made: "this pull request has used its 3 UI proofs" } }) });
  await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-not-made")).toHaveText("The video that was asked for wasn't made: this pull request has used its 3 UI proofs. This is the proof made before.");
  await expect(page.getByTestId("ui-proof-criterion")).toHaveCount(3);
  await mockApi(page, { run: baseRun({ ui_proof: { ...UI_PROOF, media_gone: true } }) });
  const asked = await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-use")).toContainText("9K tokens. The pictures and videos were deleted after 30 days.");
  await expect(page.getByTestId("ui-proof-video")).toHaveCount(0);
  // The results stay; no empty frame stands where a picture was.
  await expect(page.getByTestId("ui-proof-criterion")).toHaveCount(3);
  await expect(page.getByTestId("ui-proof-side")).toHaveCount(0);
  await expect(page.getByTestId("run-ui-proof")).not.toContainText("No picture was taken");
  expect(asked).toEqual([]);
});

test("an Expo app's proof shows its tall frames from GitHub, and nothing of a base that was left out on purpose", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: SIM_PROOF }) });
  await stubShots(page);
  const asked = await stubUiMedia(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
    const panel = page.getByTestId("run-ui-proof");
    await expect(page.getByTestId("ui-proof-title")).toHaveText("1 of 1 checked: it works on this pull request. Checked on abc1234: this pull request on an iOS simulator.");
    await expect(panel.getByTestId("ui-proof-side")).toHaveCount(1);
    await expect(panel.getByText("This pull request on an iOS simulator", { exact: true })).toBeVisible();
    await expect(panel.getByTestId("ui-proof-frame").first()).toHaveAttribute("src", `${ON_GITHUB}/sim-a1.png?raw=true`);
    await expect(panel.getByTestId("ui-proof-gif")).toHaveAttribute("src", `${ON_GITHUB}/sim.gif?raw=true`);
    // One width, no video of its own, and not a word of main.
    await expect(panel.getByTestId("ui-proof-width")).toHaveCount(0);
    await expect(panel.getByTestId("ui-proof-ask")).toHaveCount(0);
    await panel.getByText("Every frame, 2 checks").click();
    await expect(panel.getByTestId("ui-proof-assertion").first()).toContainText("1. The cart opens this pull request passed");
    await expect(panel).not.toContainText("main");
    await expect(page.getByTestId("ui-proof-skipped")).toHaveText("Only the pull request was opened: this repository doesn't compare it with the version it replaces.");
    await expect(panel).not.toContainText("Before");
    await expect(page.getByTestId("ui-proof-unverified")).toContainText("Nothing: every criterion ran on this pull request, with every picture kept.");
  }
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test("a video asked of a repository proved on a simulator is refused with the label to add, and the ask stays", async ({ page }) => {
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: null }) });
  await stubShots(page);
  await page.route(/\/ui-proof\/video$/, (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "This repository's UI proofs run on a simulator. Add the `ui-proof` label to the pull request for one.", code: "conflict" }) }));
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await page.getByTestId("ui-proof-ask").click();
  await expect(page.getByTestId("toast")).toContainText("This repository's UI proofs run on a simulator. Add the ui-proof label to the pull request for one.");
  await expect(page.getByTestId("ui-proof-ask")).toBeEnabled();
});

test("a server on an earlier release: its proof shows in full, and nothing it can't do is offered", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: earlier(UI_PROOF) }) });
  await stubShots(page);
  const asked = await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const panel = page.getByTestId("run-ui-proof");
  await expect(panel.getByTestId("ui-proof-side").first().getByTestId("ui-proof-frame")).toHaveAttribute("src", `${ON_GITHUB}/s0/base/a2-desktop.png?raw=true`);
  await expect(panel.getByTestId("ui-proof-video")).toHaveAttribute("src", `${ON_GITHUB}/s1/head/video.mp4?raw=true`);
  await expect(panel.getByRole("list", { name: "What was checked" })).toContainText("The order is placedPassed");
  await expect(panel.getByTestId("ui-proof-chapter")).toHaveCount(0);
  await expect(panel.getByTestId("ui-proof-ask")).toHaveCount(0);
  await expect(panel.getByTestId("ui-proof-use")).toHaveCount(0);
  await expect(panel).not.toContainText(/undefined|NaN|null/);
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test("a video asked for over a proof with pictures keeps the proof until it is made", async ({ page }) => {
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: { ...UI_PROOF, video: false, video_asked: true } }) });
  await stubShots(page);
  await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("ui-proof-asked")).toContainText("records it once the other checks on this pull request are done");
  await expect(page.getByTestId("ui-proof-criterion")).toHaveCount(3);
  await expect(page.getByTestId("ui-proof-ask")).toHaveCount(0);
});

test("the filmed flow is offered as a test of the repository's own, and asked for only when pressed", async ({ page }) => {
  await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: UI_PROOF }) });
  await stubShots(page);
  await stubUiMedia(page);
  const said: string[] = [];
  await page.route(/\/api\/runs\/[^/]+\/messages$/, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    said.push(JSON.parse(route.request().postData() ?? "{}").text);
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const keep = page.getByTestId("ui-proof-keep");
  await expect(keep).toHaveText("Keep as a test");
  expect(said).toEqual([]);
  await shot(page, "run-ui-proof-keep");
  await keep.click();
  await expect(keep).toHaveText("Test asked for");
  await expect(keep).toBeDisabled();
  expect(said).toHaveLength(1);
  expect(said[0]).toContain('end-to-end test, in the test setup this repository already has: "Place order opens the order page"\n1. Open');
});

test("UI proof off: a pull request that changes a page offers one video, and nothing else is shown", async ({ page }) => {
  const run = baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: null });
  await mockApi(page, { run });
  await stubShots(page);
  const asked = await stubUiMedia(page);
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  const panel = page.getByTestId("run-ui-proof-ask");
  await expect(panel).toContainText("None was made for this pull request.");
  await shot(page, "run-ui-proof-off");
  await panel.getByRole("button", { name: "Record a video" }).click();
  await expect.poll(() => asked).toEqual(["POST video"]);
  // Asked: said until it is made, with no second ask.
  await mockApi(page, { run: { ...run, ui_proof: { ...UI_PROOF, criteria: [], unverified: [], video_asked: true, waits_for: "test to pass and deploy to finish" } } });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(panel).toContainText("records it once the other checks on this pull request are done. It waits for test to pass and deploy to finish.");
  await expect(panel.getByRole("button")).toHaveCount(0);
  // No page changed: not a word.
  await mockApi(page, { run: { ...run, preview: { ...PREVIEW, stage: "not_needed" } } });
  await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
  await expect(page.getByTestId("run-outcome")).toBeVisible();
  await expect(panel).toHaveCount(0);
});

// The pictures for a person's review of the panel: E2E_FINAL_SHOTS names the folder.
test.describe("UI proof pictures", () => {
  test.skip(!process.env.E2E_FINAL_SHOTS, "only when pictures are asked for");
  const dir = process.env.E2E_FINAL_SHOTS ?? "";

  async function open(page: Page, proof: Record<string, unknown>) {
    await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: null, ui_proof: proof }) });
    await stubUiMedia(page);
    await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
    await expect(page.getByTestId("run-ui-proof")).toBeVisible();
  }

  async function panel(page: Page, file: string, width: number) {
    const el = page.getByTestId("run-ui-proof");
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const box = await el.boundingBox();
    await page.setViewportSize({ width, height: Math.ceil((box?.y ?? 0) + (box?.height ?? 0) + 120) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    await el.screenshot({ path: path.join(dir, file) });
  }

  const one = (c: Record<string, unknown>, unverified: { what: string; why: string }[], title: string) => ({ ...UI_PROOF, criteria: [c], unverified, title });

  test("the panel, its open criterion, and each state", async ({ page }) => {
    await open(page, UI_PROOF);
    await panel(page, "run-panel-1440.png", 1440);
    // On a phone the panel opens on the phone-width frames.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.reload();
    await expect(page.getByTestId("run-ui-proof")).toBeVisible();
    await expect(page.getByTestId("ui-proof-width").getByRole("button", { name: "Phone" })).toHaveAttribute("aria-pressed", "true");
    await panel(page, "run-panel-390.png", 390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
    await expect(page.getByTestId("run-ui-proof")).toBeVisible();
    const cart = page.getByTestId("ui-proof-criterion").nth(0);
    for (const t of ["The scenario, 4 steps", "Every frame, 3 checks"]) await cart.getByText(t).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const box = await cart.boundingBox();
    await page.setViewportSize({ width: 1440, height: Math.ceil((box?.y ?? 0) + (box?.height ?? 0) + 120) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(800);
    // The players have read their length before the picture is taken.
    await page.waitForFunction(() => [...document.querySelectorAll("video")].every((v) => v.readyState >= 1 && v.duration > 0));
    await cart.screenshot({ path: path.join(dir, "run-panel-expanded-1440.png") });

    // Passes on the head, failed on the base.
    await open(page, one(UI_PROOF.criteria[0], [], "1 of 1 checked: it works on this pull request and was broken on `main`."));
    await panel(page, "state-shown-1440.png", 1440);
    // Fails on the head: the head still shows two total lines.
    const failing = {
      ...UI_PROOF.criteria[0],
      verdict: "fails",
      verdict_text: "Still broken on this pull request: \"The cart shows one total line\" failed: it is still visible. CoderHelm is fixing it.",
      head: uiLeg(0, "base", [uiAssert(0, "base", 0, "The cart opens", true), uiAssert(0, "base", 1, "The total shows", true), uiAssert(0, "base", 2, "The cart shows one total line", false, "it is still visible")]),
    };
    await open(page, one(failing, [], "1 of 1 checked: it is still broken on this pull request."));
    await panel(page, "state-failing-1440.png", 1440);
    // Not verified.
    await open(page, one(UI_PROOF.criteria[2], [UI_PROOF.unverified[0]], "It couldn't be checked."));
    await panel(page, "state-not-verified-1440.png", 1440);
    // The redaction dropped the head's frame: an email address showed.
    const dropped = { ...UI_PROOF.criteria[0], head: { ...UI_PROOF.criteria[0].head, assertions: UI_PROOF.criteria[0].head.assertions.map((a, i) => (i === 2 ? { ...a, desktop: "", desktop_full: "", dropped: "an email address still showed after masking" } : a)) } };
    await open(page, one(dropped, [{ what: "Hidden for privacy", why: "the desktop frame of \"The cart shows one total line\" on this pull request: an email address still showed after masking" }, { what: "Hidden for privacy", why: "the video of \"The cart shows one total line\" on this pull request: an email address still showed after masking" }], "1 of 1 checked: it works on this pull request and was broken on `main`."));
    await expect(page.getByTestId("ui-proof-hidden")).toHaveText("No picture: an email address still showed after masking.");
    await panel(page, "state-redaction-dropped-1440.png", 1440);
  });

  // Each state, at two widths. The dashboard is dark whatever the system's setting.
  const cart = UI_PROOF.criteria[0];
  const pictures = { ...UI_PROOF, video: false, criteria: [cart], unverified: [], title: "1 of 1 checked: it works on this pull request and was broken on `main`." };
  const STATES: [string, Record<string, unknown> | null][] = [
    ["off", null],
    ["screenshots", pictures],
    ["video", UI_PROOF],
    ["recording-now", { ...UI_PROOF, recording: true, title: "Recording it now", unverified: [], kept_until: "", criteria: UI_PROOF.criteria.slice(0, 2).map((c) => ({ ...c, verdict: "unverified", verdict_text: "Being recorded now.", head: NOT_RUN, base: NOT_RUN })) }],
    ["asked-for", { ...UI_PROOF, criteria: [], unverified: [], video_asked: true, waits_for: "test to pass and deploy to finish" }],
    ["asked-for-over-screenshots", { ...pictures, video_asked: true }],
    ["waiting-for-checks", { ...pictures, waits_for: "test to pass" }],
    ["limit-reached", { ...UI_PROOF, criteria: [], unverified: [], limit: "the team has used its 10 UI proofs for today" }],
    ["required-waiting", { ...UI_PROOF, criteria: [], unverified: [], required: true, conclusion: "failure", waits_for: "deploy to finish" }],
    ["required-limit-reached", { ...UI_PROOF, criteria: [], unverified: [], required: true, conclusion: "failure", limit: HELD_LIMIT }],
    ["asked-but-not-made", { ...pictures, not_made: "this pull request has used its 3 UI proofs" }],
    ["deleted-after-30-days", { ...UI_PROOF, media_gone: true }],
    ["failed-check", {
      ...pictures,
      required: true,
      conclusion: "failure",
      title: "1 of 1 checked: it is still broken on this pull request.",
      criteria: [{ ...cart, verdict: "fails", verdict_text: "Still broken on this pull request: \"The cart shows one total line\" failed: it is still visible. CoderHelm is fixing it.", head: cart.base }],
    }],
    ["could-not-check", { ...pictures, criteria: [UI_PROOF.criteria[2]], unverified: [UI_PROOF.unverified[0]], title: "It couldn't be checked." }],
    ["simulator", SIM_PROOF],
    ["earlier-release", earlier(UI_PROOF)],
  ];
  for (const width of [1440, 390])
    test(`each state, ${width} wide`, async ({ page }) => {
      test.setTimeout(240_000);
      for (const [name, proof] of STATES) {
        await page.setViewportSize({ width, height: 900 });
        await mockApi(page, { run: baseRun({ merge_standing: STANDING.needs_person_approval, checks: GREEN_CHECKS, preview: PREVIEW, ui_proof: proof }) });
        await stubShots(page);
        await stubUiMedia(page);
        await page.goto("/runs/detail/?id=01RUNDONE000000000000000A");
        const el = page.locator("#ui-proof");
        await expect(el).toBeVisible();
        // Every picture is loaded and every player has read its length.
        await page.evaluate(() => document.querySelectorAll("#ui-proof img").forEach((i) => ((i as HTMLImageElement).loading = "eager")));
        await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("#ui-proof img")].every((i) => i.offsetParent === null || (i.complete && i.naturalWidth > 0)));
        await page.waitForFunction(() => [...document.querySelectorAll("video")].every((v) => v.readyState >= 1 && v.duration > 0));
        const box = await el.boundingBox();
        await page.setViewportSize({ width, height: Math.ceil((box?.y ?? 0) + (box?.height ?? 0) + 120) });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(500);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        await el.screenshot({ path: path.join(dir, `${name}-${width}.png`) });
      }
    });
});
