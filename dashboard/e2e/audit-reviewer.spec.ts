import { quietForYou } from "./foryou-data";
import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { keepReadyOff } from "./keep-ready-data";

// Reviewer list, review detail, reviewer settings and releases. Every API call
// is answered here; nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

const now = Date.now();
const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

function review(over: Record<string, unknown> = {}) {
  return {
    sk: "REVIEW#your-team/web#000101#2026-01-02T10:00:00Z",
    repo: "your-team/web",
    pr_number: 101,
    head_sha: "abcdef1234567",
    verdict: "APPROVE",
    risk: "LOW",
    body: "## Summary\n\nLooks good. One small note on the retry loop.",
    posted_as: "coderhelm[bot]",
    trigger: "labeled",
    action_summary: "",
    thumbs_up: 2,
    thumbs_down: 0,
    rating_comments: [{ by: "a-person", text: "Right call on the retry.", rating: "up", at: iso(30) }],
    created_at: iso(5),
    // Set only when the review's session page exists.
    session_id: null as string | null,
    ...over,
  };
}

const REVIEWS = [
  review(),
  review({ sk: "REVIEW#your-team/web#000101#2026-01-01T10:00:00Z", verdict: "REQUEST_CHANGES", risk: "HIGH", trigger: "synchronize", created_at: iso(120) }),
  review({ sk: "REVIEW#your-team/backend#000055#2026-01-01T09:00:00Z", repo: "your-team/backend", pr_number: 55, verdict: "QUESTION", risk: "N/A", trigger: "rerequest", thumbs_up: 0, thumbs_down: 1, created_at: iso(300) }),
];

// Reviews only the detail page opens (the list fixtures stay as they are).
// The first keeps its findings only in the text, as older reviews do; the
// second has them as data, with the PR's title.
const FINDINGS_BODY = [
  "The retry change is close, but one call can now run twice.",
  "",
  "- [blocking] src/app/checkout/page.tsx:84 — Payment can be sent twice",
  "  `submitOrder` runs again when the retry fires after a slow first answer.",
  "  Guard it with the `orderId` the first call returned.",
  "",
  "- [medium] src/lib/retry.ts:12 — The backoff never grows",
  "  `delay` is set once, outside the loop.",
  "",
  "- [nit] README.md:3 — Typo in the heading",
  "  \"Chekout\" should read \"Checkout\".",
].join("\n");

const DETAIL_REVIEWS = [
  review({
    sk: "REVIEW#your-team/web#000130#2026-01-03T10:00:00Z",
    pr_number: 130,
    verdict: "REQUEST_CHANGES",
    risk: "MEDIUM",
    trigger: "synchronize",
    posted_as: "COMMENT",
    head_sha: "1c9bba5d00d1e2f3",
    body: FINDINGS_BODY,
    thumbs_up: 0,
    rating_comments: [],
  }),
  review({
    sk: "REVIEW#your-team/backend#000140#2026-01-03T11:00:00Z",
    repo: "your-team/backend",
    pr_number: 140,
    verdict: "APPROVE",
    risk: "LOW",
    trigger: "opened",
    posted_as: "APPROVE",
    head_sha: "feedface0011",
    pr_title: "Cache the price list for an hour so the catalog page loads faster on a slow connection",
    body: "Approving. The cache is keyed by region.\n\n- [low] api/prices.rs:40 — Expiry is hard to read\n  ignored text",
    findings: [
      { severity: "low", kind: "concern", blocks: false, file: "api/prices.rs", line: 40, title: "Expiry is hard to read", body: "Name the `3600` as a constant." },
      { severity: "medium", kind: "question", blocks: false, file: "api/regions.rs", line: 0, title: "Are regions ever renamed?", body: "If so the old keys linger." },
    ],
    thumbs_up: 0,
    rating_comments: [],
  }),
];

// Where the reviewer is with each PR (GET /api/reviewer/live): two in flight,
// two waiting on auto-merge, one merged.
type LiveRow = { repo: string; pr_number: number; [field: string]: unknown };

function livePrs(): LiveRow[] {
  return [
    {
      repo: "your-team/web", pr_number: 120, pr_title: "Add retries to the payment client", status: "reviewing", group: "active",
      updated_at: iso(1), review: { phase: "reviewing", kind: "review", trigger: "labeled", attempt: 0, reason: "" }, gate: null,
    },
    {
      repo: "your-team/backend", pr_number: 77, pr_title: "Move nightly jobs to the new queue", status: "queued", group: "active",
      updated_at: iso(0), review: { phase: "queued", kind: "review", trigger: "synchronize" }, gate: null,
    },
    {
      repo: "your-team/web", pr_number: 101, pr_title: "Faster checkout with a clearer receipt page", status: "waiting_people", group: "waiting",
      updated_at: iso(4), review: { phase: "done", kind: "review", trigger: "labeled" },
      gate: {
        state: "waiting_approval", detail: "", head_sha: "abcdef1234567",
        checklist: [{ mark: "done", text: "CoderHelm approved" }, { mark: "waiting", text: "Waiting for a person's approval" }],
      },
    },
    {
      repo: "your-team/web", pr_number: 96, pr_title: "Upgrade the image pipeline", status: "ci_failing", group: "waiting",
      updated_at: iso(40), review: null,
      gate: {
        state: "blocked_ci", detail: "",
        checklist: [
          { mark: "done", text: "CoderHelm approved" }, { mark: "done", text: "Approved by @a-person" },
          { mark: "blocked", text: "CI failing: build, e2e (chromium)" },
        ],
      },
    },
    {
      repo: "your-team/backend", pr_number: 55, pr_title: "Explain the cache expiry", status: "merged", group: "done",
      updated_at: iso(200), review: { phase: "done" }, gate: { state: "merged", checklist: [] },
    },
  ];
}

const RELEASES = [
  {
    repo: "your-team/web", tag: "v2.3.0", prev_tag: "v2.2.9", pr_count: 4, headline: "Faster checkout and a clearer receipt page",
    entry_md: "Checkout is faster.", github_release_md: "## Changes\n- Faster checkout (#101)\n- Clearer receipt (#104)", unclear: "",
    github_release_url: "https://github.com/your-team/web/releases/tag/v2.3.0", confluence_url: "", email_sent_at: iso(60), updated_at: iso(60),
  },
  {
    repo: "your-team/backend", tag: "v1.4.2", prev_tag: "v1.4.1", pr_count: 1, headline: "Nightly jobs move to the new queue",
    entry_md: "Nightly jobs run on the new queue.", github_release_md: "## Changes\n- New queue for nightly jobs (#77)", unclear: "",
    github_release_url: "https://github.com/your-team/backend/releases/tag/v1.4.2", confluence_url: "", email_sent_at: "", updated_at: iso(180),
    last_error: "Confluence publish failed (403): no permission on the space", failed_at: iso(170),
  },
  {
    repo: "your-team/web", tag: "v2.2.9", prev_tag: "v2.2.8", pr_count: 2, headline: "Saved carts survive a sign out",
    entry_md: "Carts are kept.", github_release_md: "- Keep carts (#96)", unclear: "",
    github_release_url: "https://github.com/your-team/web/releases/tag/v2.2.9", confluence_url: "", email_sent_at: iso(3000), updated_at: iso(3000),
  },
];

const CONFIG = {
  enabled: true, label: "ch-review", trigger: "label", killed: false, instructions: "Watch database changes.", auto_merge: false, merge_method: "squash",
  require_human_approval: true, auto_tag: false, tag_mode: "semver", tag_prefix: "v", tag_batch_minutes: 15, health_check: false,
  verify_tests: false, require_tests: false, auto_labels: false, auto_label_allow: "", auto_label_requires: "", auto_label_guide: "",
  release_notes: false, release_notes_branch: "", release_notes_confluence_space: "", release_notes_confluence_parent_id: "",
  release_notes_confluence_container: "Changelog", release_notes_email_webhook_url: "", release_notes_email_webhook_secret_set: false,
  release_notes_guide: "", release_notes_instructions: "", graph_enabled: false, deploy_label: "", deploy_workflows: "", health_log_groups: [],
  reminders_enabled: false, reminder_cooldown_hours: 4,
  webhooks: { teams: { set: false, hint: "" }, slack: { set: false, hint: "" } },
};

/** Release-notes settings per repo (merged over CONFIG). */
const RELEASE_SETTINGS: Record<string, Record<string, unknown>> = {
  "your-team/web": { release_notes: true, release_notes_email_webhook_url: "https://hooks.example.com/release" },
  "your-team/backend": { release_notes: true, release_notes_confluence_space: "ENG", release_notes_confluence_parent_id: "12345" },
};

interface Backend {
  calls: string[];
  bodies: Record<string, unknown>[];
  role: string;
  empty: boolean;
  failList: boolean;
  failMore: boolean;
  failConfig: boolean;
  failOrg: boolean;
  failDetail: boolean;
  missingDetail: boolean;
  /** What GET /api/reviewer/live answers. */
  live: LiveRow[];
  /** The backend has no live endpoint yet (404). */
  noLive: boolean;
  /** `synced_at` in GET /api/reviewer/live's answer; undefined leaves it out (an older backend). */
  syncedAt?: string;
  /** Extra reviews listed before the fixtures (a review that just finished). */
  newReviews: ReturnType<typeof review>[];
  /** What GET /api/skills/used answers. */
  used: { skills: unknown[]; agents: unknown[]; sources: unknown[]; standards: unknown[] };
  /** What GET /api/releases/pending answers. */
  pending: { waiting: unknown[]; blocked: unknown[] };
  /** Merged over GET /api/reviewer/gate's answer; `null` answers 404 (a repo the reviewer isn't on). */
  gate: Record<string, unknown> | null;
  /** GET /api/reviewer/session answers, by id. */
  sessions: Record<string, Record<string, unknown>>;
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = {
    calls: [], bodies: [], role: "admin", empty: false, failList: false, failMore: false,
    failConfig: false, failOrg: false, failDetail: false, missingDetail: false, live: livePrs(), noLive: false,
    newReviews: [], pending: { waiting: [], blocked: [] }, used: { skills: [], agents: [], sources: [], standards: [] },
    gate: {}, sessions: {}, ...init,
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    // The menu's For you count (read with the shell on every page).
    if (p === "/api/foryou") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(quietForYou()) });
    db.calls.push(`${req.method()} ${p}${url.search}`);
    if (req.method() !== "GET") db.bodies.push(JSON.parse(req.postData() || "{}"));
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "someone@example.com", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    // Security is off: no count beside it in the sidebar.
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/skills/used") return json(route, db.used);
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "github" }, { name: "your-team/backend", enabled: true, ticket_source: "github" }] });
    if (p === "/api/aws-connections") return json(route, { connections: [] });
    if (p === "/api/reviewer/reviews") {
      const cursor = url.searchParams.get("cursor");
      if (cursor) return db.failMore ? json(route, { error: "boom" }, 500) : json(route, { reviews: [], next: null });
      if (db.failList) return json(route, { error: "boom" }, 500);
      if (db.empty) return json(route, { reviews: [], next: null });
      const repo = url.searchParams.get("repo");
      const all = [...db.newReviews, ...REVIEWS];
      const list = repo ? all.filter((r) => r.repo === repo) : all;
      return json(route, { reviews: list, next: db.failMore ? "page2" : null });
    }
    if (p === "/api/reviewer/live") {
      if (db.noLive) return route.fulfill({ status: 404, body: "" });
      if (db.empty) return json(route, { prs: [] });
      const repo = url.searchParams.get("repo");
      const prs = repo ? db.live.filter((r) => r.repo === repo) : db.live;
      return json(route, db.syncedAt === undefined ? { prs } : { prs, synced_at: db.syncedAt });
    }
    if (p === "/api/reviewer/review") {
      if (db.failDetail) return json(route, { error: "boom" }, 500);
      if (db.missingDetail) return route.fulfill({ status: 404, body: "" });
      const sk = url.searchParams.get("sk");
      const r = [...db.newReviews, ...REVIEWS, ...DETAIL_REVIEWS].find((x) => x.sk === sk);
      return r ? json(route, r) : route.fulfill({ status: 404, body: "" });
    }
    if (p === "/api/reviewer/review/rate") return route.fulfill({ status: 200, body: "" });
    if (p === "/api/reviewer/gate") {
      if (!db.gate) return json(route, { error: "not found" }, 404);
      const pr = Number(url.searchParams.get("pr"));
      return json(route, { repo: url.searchParams.get("repo"), pr_number: pr, pr_title: "", session_id: "", auto_merge: false, status: "reviewed", group: "done", gate: null, ...db.gate });
    }
    if (p === "/api/reviewer/session") {
      const s = db.sessions[url.searchParams.get("id") ?? ""];
      return s ? json(route, s) : json(route, { error: "not found" }, 404);
    }
    if (p === "/api/reviewer/re-review") return json(route, { status: "queued" });
    // Stale pull requests: off, so the Reviewer page shows no stale line.
    if (p === "/api/reviewer/stale/config") {
      const off = { enabled: false, stale_days: 21, close_days: 7, label: "stale", warn_message: "", close_message: "", exempt_labels: [], exempt_drafts: true, exempt_authors: [], scope: "all", delete_branch: false, max_closes_per_run: 10, dry_run: true };
      return json(route, { team: off, team_saved: false, repo: null, effective: off, defaults: off });
    }
    if (p === "/api/reviewer/stale") return json(route, { plan: null, plans: [], log: [], kept_open: [] });
    if (keepReadyOff(p)) return json(route, keepReadyOff(p));
    if (p === "/api/reviewer/org-config") {
      if (req.method() === "PUT") return route.fulfill({ status: 200, body: "" });
      if (db.failOrg) return json(route, { error: "boom" }, 500);
      return json(route, { instructions: "Never log secrets." });
    }
    if (p.startsWith("/api/reviewer/config/")) {
      if (req.method() === "PUT") return db.role === "member" ? route.fulfill({ status: 403, body: "" }) : route.fulfill({ status: 200, body: "" });
      if (db.failConfig) return json(route, { error: "boom" }, 500);
      // The releases page reads each repo's release-notes settings; other pages get the plain fixture.
      const repo = decodeURIComponent(p.slice("/api/reviewer/config/".length));
      const referer = req.headers()["referer"] || "";
      return json(route, referer.includes("/releases") ? { ...CONFIG, ...RELEASE_SETTINGS[repo] } : CONFIG);
    }
    if (p === "/api/releases") {
      if (url.searchParams.get("cursor")) return db.failMore ? json(route, { error: "boom" }, 500) : json(route, { releases: [], next: null });
      if (db.failList) return json(route, { error: "boom" }, 500);
      if (db.empty) return json(route, { releases: [], next: null });
      const repo = url.searchParams.get("repo");
      return json(route, { releases: repo ? RELEASES.filter((r) => r.repo === repo) : RELEASES, next: db.failMore ? "page2" : null });
    }
    if (p === "/api/releases/send") return json(route, { status: "queued" });
    if (p === "/api/releases/pending") return json(route, db.pending);
    if (p === "/api/releases/now") return json(route, { status: "queued" });
    return json(route, { error: `Not mocked: ${req.method()} ${p}` }, 404);
  });
  return db;
}

/** Console errors and page errors. Deliberately failed responses are logged by the browser; tests that cause them pass `allowFailedLoads`. */
function watchConsole(page: Page, allowFailedLoads = false) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (text.includes("net::ERR_ABORTED") || text.includes("net::ERR_FAILED")) return;
    if (allowFailedLoads && text.startsWith("Failed to load resource")) return;
    errors.push(text);
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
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

// ── Reviewer list ────────────────────────────────────────────────────

test("the reviewer list shows one row per PR: title first, verdict as a badge, what started it in words", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/reviewer");
  await expect(page.getByRole("heading", { level: 1, name: "Reviewer" })).toBeVisible();
  const prLink = page.getByRole("link", { name: "Faster checkout with a clearer receipt page" });
  await expect(prLink).toHaveAttribute("href", /\/reviewer\/detail\/?\?sk=REVIEW%23your-team%2Fweb%23000101/);
  const row = page.getByTestId("reviewer-pr").filter({ has: prLink });
  await expect(row.getByText("your-team/web #101")).toBeVisible();
  // One status and one verdict pill; the risk rides on the verdict, not a third badge.
  await expect(row.getByText("Approved")).toBeVisible();
  await expect(row.getByTitle("Low risk")).toBeVisible();
  await expect(row.getByText("Reviewed after the label was added")).toBeVisible();
  await expect(page.getByText("labeled", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Reviewed on request")).toBeVisible();
  // Row actions live in one menu, not as buttons beside the status.
  await expect(row.getByRole("button", { name: /again$/ })).toHaveCount(0);
  await row.getByRole("button", { name: "Actions for your-team/web #101" }).click();
  const menu = page.getByRole("menu", { name: "More" });
  await expect(menu.getByRole("menuitem", { name: "Review again" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Stop auto-merge/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Open on GitHub" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The state in short words, not the review's boilerplate.
  await expect(row.getByText("Auto-merge armed · waiting for 1 approval")).toBeVisible();
  // The earlier review of the same PR opens under it, with a named toggle.
  const toggle = row.getByRole("button", { name: /Show details and earlier reviews of your-team\/web #101/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveText(/2 reviews/);
  await toggle.click();
  await expect(row.getByRole("button", { name: /Hide details/ })).toHaveAttribute("aria-expanded", "true");
  await expect(row.getByRole("link", { name: "New commits" })).toBeVisible();
  await expect(row.getByTitle("High risk")).toBeVisible();
  await expect(row.getByText("Waiting for a person's approval")).toBeVisible();
  // "Review a PR" is a small dialog behind a button, not a card on the page.
  await expect(page.getByRole("textbox", { name: "Pull request number" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review a PR…" })).toBeVisible();
  await shot(page, "audit-reviewer-list");
  expect(errors).toEqual([]);
});

test("a PR merged by a person leaves Waiting, and the page says when it last checked GitHub", async ({ page }) => {
  const errors = watchConsole(page);
  // The gate was waiting on a person's approval when a person squash merged
  // it: done, with who merged it. The other one's check passed since its
  // gate last looked: it reads passing. A merge the gate made names nobody.
  const live = livePrs().map((r) =>
    r.pr_number === 101
      ? { ...r, status: "merged", group: "done", gate: { ...(r.gate as object), state: "merged", merged_by: "a-person" } }
      : r.pr_number === 96
        ? {
            ...r,
            status: "waiting_people",
            gate: {
              ...(r.gate as object),
              state: "waiting_approval",
              checklist: [{ mark: "done", text: "CoderHelm approved" }, { mark: "waiting", text: "Waiting for a person's approval" }, { mark: "done", text: "CI green" }],
            },
          }
        : r,
  );
  await mockApi(page, { live, syncedAt: new Date(Date.now() - 3 * 60_000).toISOString() });
  await page.goto("/reviewer");
  const waiting = page.getByRole("region", { name: /Waiting/ });
  const done = page.getByRole("region", { name: /Done/ });
  await expect(waiting.getByTestId("reviewer-pr")).toHaveCount(1);
  await expect(waiting.getByText("Faster checkout with a clearer receipt page")).toHaveCount(0);
  const byPerson = done.getByTestId("reviewer-pr").filter({ hasText: "Faster checkout with a clearer receipt page" });
  await expect(byPerson.getByText("Merged by @a-person")).toBeVisible();
  await expect(byPerson.getByText(/Auto-merge armed/)).toHaveCount(0);
  await expect(done.getByTestId("reviewer-pr").filter({ hasText: "Explain the cache expiry" }).getByText("Merged by auto-merge")).toBeVisible();
  await expect(waiting.getByText("Auto-merge armed · waiting for 1 approval · CI passing")).toBeVisible();
  await expect(page.getByTestId("reviewer-synced")).toHaveText("Checked against GitHub 3 min ago");
  await shot(page, "audit-reviewer-synced");
  expect(errors).toEqual([]);
});

test("a backend that never checked GitHub says so, and an older one says nothing", async ({ page }) => {
  await mockApi(page, { syncedAt: "" });
  await page.goto("/reviewer");
  await expect(page.getByTestId("reviewer-synced")).toHaveText("Not checked against GitHub yet");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page);
  await page.reload();
  await expect(page.getByRole("region", { name: /Waiting/ })).toBeVisible();
  await expect(page.getByTestId("reviewer-synced")).toHaveCount(0);
});

test("PRs being reviewed now sit at the top with their live status", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/reviewer");
  const inReview = page.getByRole("region", { name: /^Active/ });
  const waiting = page.getByRole("region", { name: /Waiting/ });
  const done = page.getByRole("region", { name: /Done/ });
  // A first review still running has no review page yet: it links to the PR.
  const running = inReview.getByTestId("reviewer-pr").filter({ hasText: "Add retries to the payment client" });
  await expect(running).toHaveAttribute("data-status", "reviewing");
  await expect(running.getByText("Reviewing", { exact: true })).toBeVisible();
  await expect(running.getByText("Reading the diff and writing the review…")).toBeVisible();
  await expect(running.getByRole("link", { name: "Add retries to the payment client" })).toHaveAttribute(
    "href",
    "https://github.com/your-team/web/pull/120",
  );
  const queued = inReview.getByTestId("reviewer-pr").filter({ hasText: "Move nightly jobs to the new queue" });
  await expect(queued.getByText("Queued", { exact: true })).toBeVisible();
  await expect(queued.getByText("Waits a minute in case more commits land")).toBeVisible();
  // Waiting on people and on CI; the CI failure names the checks.
  await expect(waiting.getByTestId("reviewer-pr")).toHaveCount(2);
  const failing = waiting.getByTestId("reviewer-pr").filter({ hasText: "Upgrade the image pipeline" });
  await expect(failing.getByText("CI failing", { exact: true })).toBeVisible();
  await expect(failing.getByText("Auto-merge armed · CI failing: build, e2e (chromium)")).toBeVisible();
  await expect(done.getByText("Merged", { exact: true })).toBeVisible();
  // In-flight first in the page order too.
  await expect(page.getByTestId("reviewer-pr").first()).toHaveAttribute("data-status", /reviewing|queued/);
  await shot(page, "audit-reviewer-live");
  // The tabs filter to one group.
  const tabs = page.getByRole("group", { name: "Show pull requests" });
  await tabs.getByRole("button", { name: "Active 2" }).click();
  await expect(page).toHaveURL(/status=active/);
  await expect(page.getByTestId("reviewer-pr")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Faster checkout with a clearer receipt page" })).toHaveCount(0);
  await shot(page, "audit-reviewer-tab-in-review");
  await tabs.getByRole("button", { name: "Waiting 2" }).click();
  await expect(page.getByTestId("reviewer-pr")).toHaveCount(2);
  await tabs.getByRole("button", { name: /^Done/ }).click();
  await expect(page.getByTestId("reviewer-pr")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("the status refreshes on its own while a review runs, and the finished review appears", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer");
  const running = page.getByTestId("reviewer-pr").filter({ hasText: "Add retries to the payment client" });
  await expect(running).toHaveAttribute("data-status", "reviewing");
  const liveCalls = () => db.calls.filter((c) => c.startsWith("GET /api/reviewer/live")).length;
  const before = liveCalls();
  // The review finishes: the live record says reviewed and a review record exists.
  db.live = db.live.map((p) => (p.pr_number === 120 ? { ...p, status: "reviewed", group: "done", review: { phase: "done", kind: "review" } } : p));
  db.newReviews = [
    review({ sk: "REVIEW#your-team/web#000120#2026-01-03T10:00:00Z", pr_number: 120, verdict: "REQUEST_CHANGES", risk: "MEDIUM", created_at: iso(0) }),
  ];
  await expect(running).toHaveAttribute("data-status", "reviewed", { timeout: 25_000 });
  expect(liveCalls()).toBeGreaterThan(before);
  await expect(running.getByText("Changes requested")).toBeVisible();
  await expect(running.getByRole("link", { name: "Add retries to the payment client" })).toHaveAttribute(
    "href",
    /\/reviewer\/detail\/?\?sk=REVIEW%23your-team%2Fweb%23000120/,
  );
  expect(errors).toEqual([]);
});

test("queueing a review from a row refreshes the status at once", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer");
  const merged = page.getByTestId("reviewer-pr").filter({ hasText: "Explain the cache expiry" });
  await expect(merged).toHaveAttribute("data-status", "merged");
  db.live = db.live.map((p) => (p.pr_number === 55 ? { ...p, status: "queued", group: "active", review: { phase: "queued", trigger: "rerequest" } } : p));
  await merged.getByRole("button", { name: "Actions for your-team/backend #55" }).click();
  await page.getByRole("menu", { name: "More" }).getByRole("menuitem", { name: "Review again" }).click();
  await expect(merged).toHaveAttribute("data-status", "queued");
  await expect(page.getByRole("region", { name: /^Active/ }).getByText("Explain the cache expiry")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a backend without live status still lists the reviews and does not poll", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { noLive: true });
  await page.goto("/reviewer");
  await expect(page.getByRole("link", { name: "Pull request #101" })).toBeVisible();
  await expect(page.getByText("Approved").first()).toBeVisible();
  await expect(page.getByRole("group", { name: "Show pull requests" })).toHaveCount(0);
  await expect(page.getByTestId("reviewer-pr")).toHaveCount(2);
  await shot(page, "audit-reviewer-no-live");
  const liveCalls = () => db.calls.filter((c) => c.startsWith("GET /api/reviewer/live")).length;
  const asked = liveCalls();
  await page.waitForTimeout(16_000);
  expect(liveCalls()).toBe(asked);
  expect(errors).toEqual([]);
});

test("a failed reviews load says so and retries, instead of claiming there are none", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { failList: true });
  await page.goto("/reviewer");
  await expect(page.getByText("Could not load reviews")).toBeVisible();
  await expect(page.getByText("No reviews yet")).toHaveCount(0);
  await shot(page, "audit-reviewer-list-error");
  db.failList = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "Faster checkout with a clearer receipt page" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("an empty reviewer list points to the settings", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { empty: true });
  await page.goto("/reviewer");
  await expect(page.getByText("No reviews yet")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).last()).toHaveAttribute("href", /\/reviewer\/config/);
  await shot(page, "audit-reviewer-empty");
  expect(errors).toEqual([]);
});

test("a failed next page of reviews says so and offers to try again", async ({ page }) => {
  const errors = watchConsole(page, true);
  await mockApi(page, { failMore: true });
  await page.goto("/reviewer");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("The next page did not load.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("?repo= opens the reviewer list filtered to that repo", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer?repo=your-team%2Fbackend");
  await expect(page.getByRole("link", { name: "Explain the cache expiry" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Faster checkout with a clearer receipt page" })).toHaveCount(0);
  // The repo is the filter, so rows show only the PR number.
  await expect(page.getByTestId("reviewer-pr").filter({ hasText: "Explain the cache expiry" }).getByText("#55", { exact: true })).toBeVisible();
  expect(db.calls.filter((c) => c.startsWith("GET /api/reviewer/reviews")).every((c) => c.includes("repo=your-team%2Fbackend"))).toBe(true);
  expect(db.calls.filter((c) => c.startsWith("GET /api/reviewer/live")).every((c) => c.includes("repo=your-team%2Fbackend"))).toBe(true);
  expect(errors).toEqual([]);
});


// ── Review detail ────────────────────────────────────────────────────

test("a review page leads with the PR's title, links it on GitHub and rates once", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(REVIEWS[0].sk)}`);
  // The record has no title; the live status does.
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toContainText("Faster checkout with a clearer receipt page");
  await expect(h1.getByRole("link")).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  const header = page.getByTestId("review-header");
  await expect(header.getByText("web #101")).toHaveAttribute("title", "your-team/web");
  await expect(page.getByTestId("page-actions").getByRole("link", { name: /Open PR on GitHub/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/101");
  await expect(header.getByRole("link", { name: "abcdef1" })).toHaveAttribute("href", "https://github.com/your-team/web/commit/abcdef1234567");
  await expect(header.getByText("Approved")).toBeVisible();
  await expect(header.getByText("Low risk")).toBeVisible();
  await expect(header.getByText("Triggered by the review label")).toBeVisible();
  // The body's own "## Summary" heading isn't said twice.
  await expect(page.getByRole("region", { name: "Summary" }).getByRole("heading")).toHaveCount(1);
  // The note box waits for an answer or "Add a note".
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText("CoderHelm also learns from your replies on the PR on its own")).toBeVisible();
  await shot(page, "audit-reviewer-detail");
  const yes = page.getByRole("button", { name: "Yes", exact: true });
  await yes.click();
  await expect(page.getByText("Thanks, your answer is saved.")).toBeVisible();
  await expect(yes).toHaveAttribute("aria-pressed", "true");
  // A second press would count the same person twice.
  await expect(yes).toBeDisabled();
  await expect(page.getByRole("button", { name: "No", exact: true })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "Tell the reviewer why (optional)" })).toBeFocused();
  expect(db.bodies.filter((b) => b.rating === "up")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("findings read from a review's text become cards, grouped into what to fix and notes", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, {
    used: {
      skills: [{ name: "checkout-flow", kind: "skill", repo: "your-team/playbook", path: "skills/checkout-flow/SKILL.md", count: 1 }],
      agents: [],
      sources: [{ id: "gh", name: "GitHub history", lookups: 9 }, { id: "web", name: "Public page check", lookups: 2 }],
      standards: [
        { name: "writing-style", kind: "skill", repo: "your-team/playbook", path: "standards/writing-style.md", count: 2 },
        { name: "code-standards", kind: "skill", repo: "your-team/playbook", path: "standards/code-standards.md", count: 2 },
      ],
    },
  });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(DETAIL_REVIEWS[0].sk)}`);
  const header = page.getByTestId("review-header");
  // No title anywhere: the repo and number lead.
  await expect(page.getByRole("heading", { level: 1 })).toContainText("web #130");
  await expect(header.getByText("Changes requested")).toBeVisible();
  await expect(header.getByText("Medium risk")).toBeVisible();
  await expect(header.getByText("Triggered by new commits")).toBeVisible();
  await expect(page.getByTestId("posted-note")).toHaveText(
    "Posted as a comment: CoderHelm opened this PR, and GitHub doesn't let a PR's author approve it.",
  );
  await expect(page.getByText("COMMENT", { exact: true })).toHaveCount(0);

  await expect(page.getByRole("region", { name: "Summary" })).toContainText("one call can now run twice");
  await expect(page.getByTestId("finding-counts")).toHaveText("1 to fix · 2 notes");
  const fix = page.getByRole("region", { name: /To fix/ });
  await expect(fix.getByTestId("finding")).toHaveCount(1);
  const card = fix.getByTestId("finding").first();
  await expect(card.getByText("Blocking")).toBeVisible();
  await expect(card.getByRole("heading", { level: 3 })).toHaveText("Payment can be sent twice");
  await expect(card.getByRole("link", { name: /src\/app\/checkout\/page\.tsx:84/ })).toHaveAttribute(
    "href",
    "https://github.com/your-team/web/blob/1c9bba5d00d1e2f3/src/app/checkout/page.tsx#L84",
  );
  // Code spans stay code; the title doesn't run into the body.
  await expect(card.locator("code", { hasText: "submitOrder" })).toBeVisible();
  await expect(card).not.toContainText("twice`submitOrder");
  const notes = page.getByRole("region", { name: /Notes/ });
  await expect(notes.getByTestId("finding")).toHaveCount(2);
  await expect(notes.getByRole("heading", { level: 3 })).toHaveText(["The backoff never grows", "Typo in the heading"]);

  // What the reviewer used: one quiet line that opens to chips.
  const used = page.getByTestId("work-used");
  await expect(used.getByText("1 skill · 2 data sources · 2 standards")).toBeVisible();
  await expect(used.getByRole("link")).toHaveCount(0);
  await used.getByText("What the reviewer used").click();
  await expect(used.getByRole("link", { name: "checkout-flow" })).toHaveAttribute("href", /\/skills\/item\/?\?repo=your-team%2Fplaybook/);
  await expect(used.getByRole("link", { name: /GitHub history/ })).toHaveAttribute("href", /\/data-sources\/activity\/?$/);
  // Two standards read twice each say so once.
  await expect(used.getByText("each twice", { exact: true })).toBeVisible();
  await expect(used.getByText("×2")).toHaveCount(1); // only on the data source read twice
  await expect(used.getByRole("link", { name: "writing-style" })).toBeVisible();
  await shot(page, "audit-reviewer-detail-findings");
  expect(errors).toEqual([]);
});

test("findings kept as data show their kind, and a note can be left without rating", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(DETAIL_REVIEWS[1].sk)}`);
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toContainText("Cache the price list for an hour");
  await expect(h1.getByRole("link")).toHaveAttribute("title", /so the catalog page loads faster/);
  await expect(page.getByTestId("posted-note")).toHaveText("Posted on GitHub as an approval.");
  // The kept findings win over the text; an approval's findings are notes.
  await expect(page.getByTestId("finding-counts")).toHaveText("2 notes");
  await expect(page.getByText("ignored text")).toHaveCount(0);
  const cards = page.getByTestId("finding");
  await expect(cards.nth(0).getByText("Question")).toBeVisible();
  await expect(cards.nth(0).getByText("Medium")).toBeVisible();
  await expect(cards.nth(0).getByRole("link", { name: /api\/regions\.rs/ })).toHaveAttribute("href", "https://github.com/your-team/backend/blob/feedface0011/api/regions.rs");
  await expect(cards.nth(1).getByText("Unverified concern")).toBeVisible();
  await expect(page.getByRole("region", { name: "To fix" })).toHaveCount(0);
  // Live status is only asked when the record has no title.
  expect(db.calls.some((c) => c.startsWith("GET /api/reviewer/live"))).toBe(false);
  await page.getByRole("button", { name: "Add a note" }).click();
  const box = page.getByRole("textbox", { name: "Leave a note so the reviewer learns" });
  await expect(box).toBeFocused();
  await box.fill("Right call on the cache key.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(db.bodies.filter((b) => b.rating === "none")).toEqual([{ sk: DETAIL_REVIEWS[1].sk, rating: "none", comment: "Right call on the cache key." }]);
  await shot(page, "audit-reviewer-detail-kept");
  expect(errors).toEqual([]);
});

// ── The review's session, inline ──────────────────────────────────────

const SESSION_ID = "3f2c9a1e-5b7d-4c8e-9a0b-1c2d3e4f5a6b";
const NEWER_ID = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** The session that posted REVIEWS[0] (commit abcdef1, finished as the review was kept). */
function sessionOf(over: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID, repo: "your-team/web", pr_number: 101, pr_title: "Faster checkout with a clearer receipt page",
    head_sha: "abcdef1234567", trigger: "label", kind: "review", status: "done", in_flight: false, attempt: 0,
    started_at: iso(7), finished_at: iso(5), reason: "", verdict: "APPROVE", findings: 1,
    review_url: "https://github.com/your-team/web/pull/101#pullrequestreview-1", steps: [
      { at: iso(7), text: "Started reviewing `abcdef1`", detail: "" },
      { at: iso(5), text: "Posted the review on GitHub", detail: "" },
    ],
    activity: [
      { kind: "note", title: "Checking the retry loop", started_at: iso(6.5), ended_at: iso(6.5), text: "The loop retries on every error, so a declined card is charged again.", items: [] },
      { kind: "view", title: "View 2 files", started_at: iso(6.4), ended_at: iso(6), text: "", items: [
        { at: iso(6.4), label: "src/checkout/pay.ts:1-80", detail: "", failed: false },
        { at: iso(6.2), label: "src/checkout/pay.test.ts", detail: "", failed: false },
      ] },
    ],
    review_sk: null,
    overview: { summary: "Shows a receipt page after checkout.", changes: ["Adds the receipt page"], files: [{ path: "src/checkout/receipt.tsx", description: "The new page" }], files_total: 1 },
    ...over,
  };
}

test("a review with its own session shows how it was done, Copilot style, then the comments", async ({ page }) => {
  const errors = watchConsole(page);
  const own = { ...REVIEWS[0], sk: "REVIEW#your-team/web#000101#2026-01-04T10:00:00Z", pr_title: "Faster checkout with a clearer receipt page", session_id: SESSION_ID };
  const db = await mockApi(page, { newReviews: [own], sessions: { [SESSION_ID]: sessionOf() }, gate: { status: "merged", session_id: NEWER_ID } });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(own.sk)}`);
  const activity = page.getByTestId("session-activity");
  await expect(activity.getByRole("heading", { name: "Reviewed pull request" })).toBeVisible();
  await expect(activity.getByRole("heading", { level: 3, name: "Checking the retry loop" })).toBeVisible();
  await activity.getByText("View 2 files").click();
  await expect(activity.getByText("src/checkout/pay.ts:1-80")).toBeVisible();
  await expect(page.getByTestId("session-overview").getByRole("table", { name: "Reviewed changes" })).toContainText("src/checkout/receipt.tsx");
  // The PR has moved on since: said beside the verdict, which stays the review's own.
  await expect(page.getByTestId("pr-now")).toContainText("Merged");
  await expect(page.getByTestId("review-header").getByText("Approved")).toBeVisible();
  await expect(page.getByTestId("session-page-link")).toHaveAttribute("href", new RegExp(`/reviewer/session/?\\?id=${SESSION_ID}`));
  // Its own session id wins: the PR's latest session is never asked for.
  expect(db.calls.some((c) => c.includes(`id=${NEWER_ID}`))).toBe(false);
  // Summary, then the session and its overview, then the rating.
  const order = await page.evaluate(() =>
    ["review-summary", "session-activity-title", "session-overview-title", "rate-review"].map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? -1),
  );
  expect(order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1]))).toBe(true);
  await shot(page, "audit-reviewer-detail-session");
  expect(errors).toEqual([]);
});

test("an older review finds its session through the PR, and never borrows a newer one", async ({ page }) => {
  const errors = watchConsole(page);
  // No session_id on the record: the PR's latest session is the review's when it ran on the same commit.
  await mockApi(page, { sessions: { [SESSION_ID]: sessionOf() }, gate: { session_id: SESSION_ID } });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(REVIEWS[0].sk)}`);
  await expect(page.getByTestId("session-activity")).toBeVisible();
  await expect(page.getByTestId("newer-review")).toHaveCount(0);

  // The PR's latest session reviewed another commit: no timeline, a pointer to the newer review instead.
  await mockApi(page, { sessions: { [NEWER_ID]: sessionOf({ id: NEWER_ID, head_sha: "4e1a2b0c9d8e", started_at: iso(2), finished_at: iso(1) }) }, gate: { session_id: NEWER_ID, status: "waiting_ci" } });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(REVIEWS[0].sk)}`);
  await expect(page.getByTestId("newer-review")).toContainText("A newer review ran on 4e1a2b0");
  await expect(page.getByTestId("newer-review").getByRole("link", { name: "See it" })).toHaveAttribute("href", new RegExp(`id=${NEWER_ID}`));
  await expect(page.getByTestId("pr-now")).toContainText("Waiting for CI");
  await expect(page.getByTestId("session-activity")).toHaveCount(0);

  // A repo the reviewer isn't on (no gate): the review alone, nothing broken.
  await mockApi(page, { gate: null });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(REVIEWS[0].sk)}`);
  await expect(page.getByRole("region", { name: "Summary" })).toBeVisible();
  await expect(page.getByTestId("session-activity")).toHaveCount(0);
  await expect(page.getByTestId("pr-now")).toHaveCount(0);
  expect(errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
});

test("each finding is one line under the summary that jumps to its card", async ({ page }) => {
  await mockApi(page);
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(DETAIL_REVIEWS[0].sk)}`);
  const index = page.getByTestId("finding-index");
  await expect(index.getByRole("listitem")).toHaveCount(3);
  await expect(index.getByRole("listitem").first()).toContainText("Payment can be sent twice");
  await expect(index.getByRole("listitem").first()).toContainText("src/app/checkout/page.tsx:84");
  await index.getByRole("link").first().click();
  await expect(page).toHaveURL(/#finding-1$/);
  await expect(page.locator("#finding-1")).toContainText("Payment can be sent twice");
});

test("a review page with no ?sk says the link is wrong instead of loading forever", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer/detail");
  await expect(page.getByText("Review not found")).toBeVisible();
  await expect(page.getByRole("link", { name: "See all reviews" })).toHaveAttribute("href", /\/reviewer\/?$/);
  expect(db.calls.some((c) => c.includes("/api/reviewer/review?"))).toBe(false);
  await shot(page, "audit-reviewer-detail-missing");
  expect(errors).toEqual([]);
});

test("a review that does not exist says not found", async ({ page }) => {
  const errors = watchConsole(page, true);
  await mockApi(page, { missingDetail: true });
  await page.goto("/reviewer/detail?sk=REVIEW%23gone");
  await expect(page.getByText("Review not found")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a review that fails to load offers to try again", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { failDetail: true });
  await page.goto(`/reviewer/detail?sk=${encodeURIComponent(REVIEWS[0].sk)}`);
  await expect(page.getByText("Could not load this review")).toBeVisible();
  db.failDetail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Faster checkout with a clearer receipt page");
  expect(errors).toEqual([]);
});

// ── Reviewer settings ────────────────────────────────────────────────

test("reviewer settings load for a repo, with labelled fields and switches", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("switch", { name: /Enable reviewer for this repo/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("textbox", { name: "Trigger label" })).toHaveValue("ch-review");
  // The summary says what the reviewer does here in plain words.
  const summary = page.getByTestId("reviewer-summary");
  await expect(summary).toContainText("Reviews pull requests labelled “ch-review”.");
  await expect(summary).toContainText("Leaves merging to people.");
  // Every repo section is one tab away across the top, as on the other pages, and only that section shows.
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  for (const name of ["Reviews", "Tests", "CI labels", "Auto-merge", "Tags and health check", "Release notes", "Review reminders"]) {
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: /^Reviews/ })).toHaveAttribute("aria-current", "page");
  // The row fits the page: no tab is cut off at desktop width.
  const row = await nav.getByTestId("tab-row").evaluate((el) => {
    const scroller = el.querySelector<HTMLElement>(".overflow-x-auto")!;
    return scroller.scrollWidth - scroller.clientWidth;
  });
  expect(row, "the tab row scrolls at 1280px").toBeLessThanOrEqual(0);
  // Stop everything is the danger zone at the foot of Reviews.
  await expect(page.getByRole("heading", { name: "Stop everything" })).toBeVisible();
  // One scope control, no header buttons: this repo, its settings set per repository.
  await expect(page.getByTestId("settings-scope")).toHaveAttribute("data-scope", "repo");
  await expect(page.getByTestId("scope-badge")).toHaveAttribute("data-state", "per-repo");
  await expect(page.getByRole("link", { name: "Every repository" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Stale pull requests" })).toHaveCount(0);
  await expect(page.getByTestId("standards-also-apply")).toContainText("The review standards for all repositories also apply here.");
  await expect(page.getByRole("switch", { name: /Auto-merge on approve/ })).toHaveCount(0);
  await nav.getByRole("link", { name: /^Auto-merge/ }).click();
  await expect(page).toHaveURL(/section=merge/);
  await expect(page.getByRole("textbox", { name: "Trigger label" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Stop everything" })).toHaveCount(0);
  // Options of a switched-off setting stay folded away until it is on.
  await expect(page.getByRole("group", { name: "Merge method" })).toHaveCount(0);
  await page.getByRole("switch", { name: /Auto-merge on approve/ }).click();
  await expect(page.getByRole("group", { name: "Merge method" })).toBeVisible();
  await page.getByRole("switch", { name: /Auto-merge on approve/ }).click();
  // The shared standards are "All repositories" in the same control.
  await page.getByTestId("settings-scope-picker").click();
  await page.getByRole("option", { name: /All repositories/ }).click();
  await expect(page).toHaveURL(/scope=all/);
  await expect(page.getByTestId("settings-scope")).toHaveAttribute("data-scope", "all");
  await expect(page.getByRole("navigation", { name: "Settings sections" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Review standards for every repo" })).toHaveValue("Never log secrets.");
  await shot(page, "audit-reviewer-config");
  expect(errors).toEqual([]);
});

test("an old ?section=stop link opens Reviews at Stop everything, and a phone gets the sections as a select", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb&section=stop");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  await expect(nav.getByRole("link", { name: /^Reviews/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("switch", { name: /Stop everything/ })).toBeInViewport();
  await page.setViewportSize({ width: 400, height: 800 });
  const pick = nav.getByRole("combobox", { name: "Settings sections" });
  await expect(pick).toBeVisible();
  await pick.click();
  await page.getByRole("option", { name: "Release notes" }).click();
  await expect(page).toHaveURL(/repo=your-team%2Fweb&section=release-notes/);
  await expect(page.getByRole("switch", { name: /Write release notes/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("reviewer settings with no repo picked open on All repositories and say what is per repository", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/reviewer/config");
  await expect(page.getByTestId("settings-scope")).toHaveAttribute("data-scope", "all");
  await expect(page.getByTestId("per-repo-note")).toContainText("set per repository");
  await shot(page, "audit-reviewer-config-empty");
  expect(errors).toEqual([]);
});

test("a failed settings load hides the form so defaults cannot overwrite saved settings", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { failConfig: true });
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  await expect(page.getByText("Could not load the settings for your-team/web")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  await shot(page, "audit-reviewer-config-error");
  db.failConfig = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Trigger label" })).toHaveValue("ch-review");
  expect(db.calls.some((c) => c.startsWith("PUT /api/reviewer/config/"))).toBe(false);
  expect(errors).toEqual([]);
});

test("a failed load of the shared review standards turns their save off", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { failOrg: true });
  await page.goto("/reviewer/config?scope=all");
  await expect(page.getByText("Could not load the review standards")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save standards" })).toHaveCount(0);
  db.failOrg = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Review standards for every repo" })).toHaveValue("Never log secrets.");
  expect(errors).toEqual([]);
});

test("a reminder webhook on the wrong host is caught before saving, and Slack works too", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb&section=reminders");
  await page.getByRole("switch", { name: /Remind reviewers in Microsoft Teams or Slack/ }).click();
  const picker = page.getByTestId("reminders-channels");
  // On with nowhere to post is allowed: nothing posts until a channel is connected, and the row says so.
  await expect(page.getByText(/With none connected, nothing is posted/)).toBeVisible();
  await picker.getByRole("checkbox", { name: "Microsoft Teams" }).check();
  await picker.getByRole("textbox", { name: "Microsoft Teams webhook address" }).fill("https://example.com/hook");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/Check the reminder webhook addresses/)).toBeVisible();
  expect(db.calls.some((c) => c.startsWith("PUT /api/reviewer/config/"))).toBe(false);
  await picker.getByRole("checkbox", { name: "Microsoft Teams" }).uncheck();
  await picker.getByRole("checkbox", { name: "Slack" }).check();
  await picker.getByRole("textbox", { name: "Slack webhook address" }).fill("https://hooks.slack.com/services/T0EXAMPLE/B0EXAMPLE/abcdefghijklmnop");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Reviewer settings saved")).toBeVisible();
  expect(db.calls.some((c) => c.startsWith("PUT /api/reviewer/config/your-team/web"))).toBe(true);
  expect(db.bodies.at(-1)).toMatchObject({ slack_webhook: { url: "https://hooks.slack.com/services/T0EXAMPLE/B0EXAMPLE/abcdefghijklmnop" } });
  expect(db.bodies.at(-1)).not.toHaveProperty("teams_webhook");
  expect(db.bodies.at(-1)).not.toHaveProperty("webhooks");
  expect(errors).toEqual([]);
});

test("the review trigger switches between the label and every pull request, and saves", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  const control = page.getByRole("group", { name: "Review" });
  const byLabel = control.getByRole("button", { name: "When labelled ch-review" });
  const every = control.getByRole("button", { name: "Every pull request" });
  // A repo saved before the setting existed reviews by label.
  await expect(byLabel).toHaveAttribute("aria-pressed", "true");
  await expect(every).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Only pull requests someone adds the label to are reviewed, and again on each push.")).toBeVisible();
  // The option names the label as it is typed.
  await page.getByRole("textbox", { name: "Trigger label" }).fill("needs-review");
  await expect(control.getByRole("button", { name: "When labelled needs-review" })).toBeVisible();
  await page.getByRole("textbox", { name: "Trigger label" }).fill("ch-review");

  await every.click();
  await expect(every).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Every pull request is reviewed when it is opened, marked ready or pushed to. Drafts wait until they are ready.")).toBeVisible();
  await expect(page.getByText("Only pull requests someone adds the label to are reviewed")).toHaveCount(0);
  // The label stays: it asks for a review by hand.
  await expect(page.getByText("Add this label to ask for a review by hand")).toBeVisible();
  await expect(page.getByTestId("reviewer-summary")).toContainText("Reviews every pull request, and any labelled “ch-review”.");
  await expect(page.getByTestId("save-bar")).toContainText("1 unsaved change on your-team/web");
  await shot(page, "audit-reviewer-config-every-pr");

  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Reviewer settings saved")).toBeVisible();
  const { webhooks: _saved, ...base } = CONFIG;
  expect(db.bodies.at(-1)).toMatchObject({ ...base, trigger: "every_pr", label: "ch-review" });
  expect(errors).toEqual([]);
});

test("saving sends the same settings body as before, with every edit in it", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  const save = page.getByRole("button", { name: "Save settings" });
  await expect(save).toBeDisabled();
  await expect(page.getByTestId("save-bar")).toContainText("All changes saved");

  const nav = page.getByRole("navigation", { name: "Settings sections" });
  await page.getByRole("textbox", { name: "Trigger label" }).fill("needs-review");
  await nav.getByRole("link", { name: /^Tests/ }).click();
  await page.getByRole("switch", { name: /Require tests/ }).click();
  await nav.getByRole("link", { name: /^Auto-merge/ }).click();
  await page.getByRole("switch", { name: /Auto-merge on approve/ }).click();
  await page.getByRole("group", { name: "Merge method" }).getByRole("button", { name: "Rebase" }).click();
  await page.getByRole("textbox", { name: /Deploy labels/ }).fill("deploy-staging");
  await nav.getByRole("link", { name: /^Tags and health check/ }).click();
  await page.getByRole("switch", { name: /Tag after merge/ }).click();
  await page.getByRole("group", { name: "Tag style" }).getByRole("button", { name: "Date and time" }).click();
  await page.getByRole("spinbutton", { name: /Batch window/ }).fill("30");
  await nav.getByRole("link", { name: /^Release notes/ }).click();
  await page.getByRole("switch", { name: /Write release notes/ }).click();
  await page.getByText("Publish to Confluence").click();
  await page.getByRole("textbox", { name: "Parent page id" }).fill("12a34");
  await nav.getByRole("link", { name: /^Review reminders/ }).click();
  await page.getByRole("switch", { name: /Remind reviewers in Microsoft Teams or Slack/ }).click();
  await page.getByTestId("reminders-channels").getByRole("checkbox", { name: "Microsoft Teams" }).check();
  await page.getByRole("textbox", { name: "Microsoft Teams webhook address" }).fill("https://acme.webhook.office.com/webhookb2/abc");
  await page.getByRole("spinbutton", { name: /Wait before reminding again/ }).fill("6");

  // Unsaved edits are counted, marked where they are, and each section with some has a dot in the nav.
  await expect(page.getByTestId("save-bar")).toContainText("13 unsaved changes on your-team/web");
  await expect(page.getByText("Unsaved", { exact: true }).first()).toBeVisible();
  await expect(nav.getByRole("link", { name: /^Tests/ }).getByLabel("unsaved")).toBeVisible();
  await nav.getByRole("link", { name: /^Reviews/ }).click();
  await expect(page.getByTestId("reviewer-summary")).toContainText(
    "Merges its own pull requests (rebase) once a person has approved them and the branch's rules are met. People's pull requests wait for a person's approval too.",
  );
  await shot(page, "audit-reviewer-config-editing");

  await save.click();
  await expect(page.getByText("Reviewer settings saved")).toBeVisible();
  const puts = db.calls.filter((c) => c.startsWith("PUT /api/reviewer/config/"));
  expect(puts).toEqual(["PUT /api/reviewer/config/your-team/web"]);
  const { webhooks: _saved, ...base } = CONFIG;
  expect(_saved.teams.set).toBe(false);
  expect(db.bodies.at(-1)).toEqual({
    ...base,
    label: "needs-review",
    require_tests: true,
    auto_merge: true,
    merge_method: "rebase",
    deploy_label: "deploy-staging",
    auto_tag: true,
    tag_mode: "date",
    tag_batch_minutes: 30,
    release_notes: true,
    release_notes_confluence_parent_id: "1234",
    reminders_enabled: true,
    teams_webhook: { url: "https://acme.webhook.office.com/webhookb2/abc" },
    reminder_cooldown_hours: 6,
  });
  expect(errors).toEqual([]);
});

test("unsaved edits can be discarded, and switching repos with them asks first", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  await nav.getByRole("link", { name: /^Tests/ }).click();
  await page.getByRole("switch", { name: /Check the change by running tests/ }).click();
  await expect(page.getByTestId("save-bar")).toContainText("1 unsaved change on your-team/web");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("switch", { name: /Check the change by running tests/ })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("save-bar")).toContainText("All changes saved");

  await nav.getByRole("link", { name: /^Reviews/ }).click();
  await page.getByRole("switch", { name: /Stop everything/ }).click();
  await expect(page.getByTestId("reviewer-summary")).toContainText("Every reviewer action on this repo is stopped");
  await expect(nav.getByRole("link", { name: /^Reviews/ }).getByLabel("unsaved")).toBeVisible();
  await page.getByRole("button", { name: /Settings for: your-team\/web/ }).click();
  await page.getByRole("option", { name: "your-team/backend" }).first().click();
  await expect(page.getByText("Leave without saving?")).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page).toHaveURL(/repo=your-team%2Fweb/);
  await expect(page.getByRole("switch", { name: /Stop everything/ })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: /Settings for: your-team\/web/ }).click();
  await page.getByRole("option", { name: "your-team/backend" }).first().click();
  await page.getByRole("button", { name: "Drop changes" }).click();
  await expect(page).toHaveURL(/repo=your-team%2Fbackend/);
  await expect(page.getByRole("switch", { name: /Stop everything/ })).toHaveAttribute("aria-checked", "false");
  await nav.getByRole("link", { name: /^Reviews/ }).click();
  await expect(page.getByRole("heading", { name: "On your-team/backend" })).toBeVisible();
  expect(db.calls.some((c) => c.startsWith("PUT /api/reviewer/config/"))).toBe(false);
  expect(errors).toEqual([]);
});

test("members see reviewer settings read only, without save buttons that would fail", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { role: "member" });
  await page.goto("/reviewer/config?repo=your-team%2Fweb");
  await expect(page.getByText("You can view these settings")).toBeVisible();
  await expect(page.getByRole("switch", { name: /Enable reviewer for this repo/ })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "Trigger label" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save standards" })).toHaveCount(0);
  await shot(page, "audit-reviewer-config-member");
  expect(errors).toEqual([]);
});

// ── Releases ─────────────────────────────────────────────────────────

test("releases list each tag and open its notes and actions", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/releases");
  await expect(page.getByRole("heading", { level: 1, name: "Releases" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reviewer settings" })).toHaveAttribute("href", /\/reviewer\/config/);
  const row = page.getByTestId("release-row").filter({ hasText: "v2.3.0" });
  const toggle = row.getByRole("button", { name: /notes and destinations of your-team\/web v2\.3\.0/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // Counts read as words: "1 PR", "4 PRs"; the summary is not cut to one line.
  await expect(row).toContainText("4 PRs");
  await expect(page.getByTestId("release-row").filter({ hasText: "v1.4.2" })).toContainText("1 PR");
  await expect(page.getByText("1 PRs")).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: /GitHub release/ })).toHaveAttribute("href", "https://github.com/your-team/web/releases/tag/v2.3.0");
  await expect(page.getByRole("link", { name: /Changes since v2\.2\.9/ })).toHaveAttribute("href", "https://github.com/your-team/web/compare/v2.2.9...v2.3.0");
  await expect(page.getByRole("link", { name: /^#104/ })).toHaveAttribute("href", "https://github.com/your-team/web/pull/104");
  await expect(page.getByRole("button", { name: "Rewrite the notes" })).toBeVisible();
  await page.getByRole("button", { name: "GitHub release", exact: true }).click();
  await expect(page.getByText("Clearer receipt (#104)")).toBeVisible();
  await page.getByRole("button", { name: "Send the email again" }).click();
  await expect(page.getByText("Email queued for your-team/web v2.3.0")).toBeVisible();
  expect(db.bodies).toContainEqual({ repo: "your-team/web", tag: "v2.3.0", resend: "email" });
  await shot(page, "audit-releases");
  expect(errors).toEqual([]);
});

test("releases are grouped by repo, without the repo name on every row or monospace pickers", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/releases");
  await expect(page.getByRole("heading", { level: 2, name: /^web/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^backend/ })).toBeVisible();
  const web = page.getByRole("region", { name: /^web/ });
  await expect(web.getByTestId("release-row")).toHaveCount(2);
  // The repo is the group heading; rows show only the version.
  const shown = await web.getByTestId("release-row").first().evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".sr-only, [title]").forEach((n) => n.remove());
    return copy.textContent || "";
  });
  expect(shown).not.toContain("your-team/web");
  // Only tags and versions are monospace: the shared toolbar's repo filter is in the app font.
  const filter = page.getByTestId("list-toolbar").getByRole("button", { name: /Repository: All repos/ });
  const font = await filter.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font).not.toMatch(/mono/i);
  // One filter: picking a repo shows only its releases, without group headings.
  await filter.click();
  await page.getByRole("option", { name: "your-team/backend" }).first().click();
  await expect(page).toHaveURL(/repo=your-team%2Fbackend/);
  await expect(page.getByTestId("release-row")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: /^web/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("each destination says its real state: published, not set up, or failed with the reason", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/releases");
  const web = page.getByTestId("release-row").filter({ hasText: "v2.3.0" });
  await expect(web.locator('[data-dest="github"]')).toHaveAttribute("title", "GitHub release: published");
  await expect(web.locator('[data-dest="confluence"]')).toHaveAttribute("title", "Confluence: not set up for this repo");
  await expect(web.locator('[data-dest="email"]')).toHaveAttribute("title", /^Email: sent/);
  const backend = page.getByTestId("release-row").filter({ hasText: "v1.4.2" });
  await expect(backend.locator('[data-dest="confluence"]')).toHaveAttribute(
    "title",
    "Confluence: failed: Confluence publish failed (403): no permission on the space",
  );
  await expect(backend.locator('[data-dest="email"]')).toHaveAttribute("title", "Email: not set up for this repo");
  await expect(backend).toContainText("Confluence failed");
  // One pill says where each release went, not colour-only icons.
  await expect(web.getByTestId("release-published")).toContainText("Published to 2 of 2");
  await expect(backend.getByTestId("release-published")).toContainText("Confluence failed");
  await backend.getByRole("button").first().click();
  await expect(backend.getByRole("button", { name: "Post to Confluence" })).toBeVisible();
  await expect(backend.getByRole("button", { name: "Send the email again" })).toHaveCount(0);
  await shot(page, "audit-releases-failed");
  expect(errors).toEqual([]);
});

test("a release waiting out its batch window is a slim banner with Release now", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page, {
    pending: { waiting: [{ repo: "your-team/web", fires_at: Math.floor(now / 1000) + 555, merges: 1, base_branch: "main" }], blocked: [] },
  });
  await page.goto("/releases");
  const banner = page.getByTestId("pending-release");
  await expect(banner).toContainText("1 merge waiting");
  await expect(banner).toContainText(/next release from main in (about \d+ min|\d+ s)/);
  await banner.getByRole("button", { name: "Release now" }).click();
  await expect(page.getByText("Releasing your-team/web now")).toBeVisible();
  expect(db.bodies).toContainEqual({ repo: "your-team/web" });
  await shot(page, "audit-releases-pending");
  expect(errors).toEqual([]);
});

test("a failed releases load says so and retries, instead of claiming there are none", async ({ page }) => {
  const errors = watchConsole(page, true);
  const db = await mockApi(page, { failList: true });
  await page.goto("/releases");
  await expect(page.getByText("Could not load release notes")).toBeVisible();
  await expect(page.getByText("No release notes yet")).toHaveCount(0);
  await shot(page, "audit-releases-error");
  db.failList = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: /your-team\/web v2\.3\.0/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("an empty releases list says when notes appear", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page, { empty: true });
  await page.goto("/releases");
  await expect(page.getByText("No release notes yet")).toBeVisible();
  await shot(page, "audit-releases-empty");
  expect(errors).toEqual([]);
});

test("writing notes for a tag opens a small form and catches a tag the backend refuses", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  await page.goto("/releases");
  await expect(page.getByRole("textbox", { name: "Release tag" })).toHaveCount(0);
  await page.getByRole("button", { name: "Write notes for a tag" }).click();
  const form = page.locator("#write-notes");
  await expect(page.getByRole("dialog", { name: "Write notes for a tag" })).toBeVisible();
  const writeDialog = page.getByRole("dialog", { name: "Write notes for a tag" });
  await form.getByRole("button", { name: /Pick a repo/ }).click();
  await writeDialog.getByRole("option", { name: "your-team/web", exact: true }).click();
  const tag = form.getByRole("textbox", { name: "Release tag" });
  await tag.fill("v2.3.0!");
  await expect(page.getByText("A tag can use letters, numbers and . _ - + / only.")).toBeVisible();
  await expect(writeDialog.getByRole("button", { name: "Write notes" })).toBeDisabled();
  await tag.fill("v2.3.1");
  await shot(page, "audit-releases-write");
  await writeDialog.getByRole("button", { name: "Write notes" }).click();
  await expect(page.getByText("Release notes queued for your-team/web v2.3.1")).toBeVisible();
  expect(db.bodies).toContainEqual({ repo: "your-team/web", tag: "v2.3.1", resend: "" });
  await expect(page.locator("#write-notes")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("releases use the shared toolbar: search, state toggles with counts, and ?write=1 from the palette", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApi(page);
  await page.goto("/releases");
  const toolbar = page.getByTestId("list-toolbar");
  const states = toolbar.getByRole("group", { name: "Show releases" });
  await expect(states.getByRole("button", { name: "Failed 1" })).toBeVisible();
  await states.getByRole("button", { name: "Failed 1" }).click();
  await expect(page).toHaveURL(/status=failed/);
  await expect(page.getByTestId("release-row")).toHaveCount(1);
  await expect(page.getByTestId("release-row")).toContainText("v1.4.2");
  await states.getByRole("button", { name: /^All/ }).click();
  await toolbar.getByRole("searchbox", { name: "Search releases" }).fill("v2.3");
  await expect(page).toHaveURL(/q=v2\.3/);
  await expect(page.getByTestId("release-row")).toHaveCount(1);
  await page.goto("/releases?write=1");
  await expect(page.getByRole("dialog", { name: "Write notes for a tag" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("merging without a person's approval takes an extra yes, from either switch, and the save carries it", async ({ page }) => {
  const errors = watchConsole(page);
  const db = await mockApi(page);
  const sent: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/reviewer/config/")) sent.push(r.postDataJSON());
  });
  await page.goto("/reviewer/config?repo=your-team%2Fweb&section=merge");
  const merge = page.getByRole("switch", { name: /Auto-merge on approve/ });
  const person = page.getByRole("switch", { name: /Also require a person's approval/ });
  await expect(person).toBeChecked();
  // From a known start: auto-merge on.
  if (!(await merge.isChecked())) await merge.click();
  await expect(merge).toBeChecked();
  const ask = page.getByTestId("confirm-dialog");
  await expect(ask).toHaveCount(0);

  // No: nothing changes.
  await person.click();
  await expect(ask).toContainText("Merge without a person's approval?");
  await expect(ask).toContainText("even if no person has looked at them");
  await shot(page, "audit-reviewer-merge-without-approval");
  await ask.getByRole("button", { name: "Keep approval on" }).click();
  await expect(ask).toHaveCount(0);
  await expect(person).toBeChecked();

  // The other way round: the approval off first asks nothing, then auto-merge does.
  await merge.click();
  await person.click();
  await expect(ask).toHaveCount(0);
  await expect(person).not.toBeChecked();
  await merge.click();
  await ask.getByRole("button", { name: "Keep approval on" }).click();
  await expect(merge).not.toBeChecked();
  await merge.click();
  await ask.getByRole("button", { name: "Merge without approval" }).click();
  await expect(merge).toBeChecked();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Reviewer settings saved")).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ auto_merge: true, require_human_approval: false, confirm_merge_without_approval: true });
  expect(db.calls.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
