import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { bothThemes } from "./theme-shots";

bothThemes();

// The Memory page's review list: what local runs suggested for a
// repository's memory. Every API call is answered here; invented data only.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const REPO = "acme/web";
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

interface Proposal {
  id: string; repo: string; kind: string; kind_label: string; text: string; files: string[];
  run_id: string; round: number; ticket: string; proposed_by: string; via: string; created_at: string;
  state: string; agreeing_runs: string[]; memory_id: string; decided_by: string; decided_at: string; waiting_for: string;
}

function seed(): Proposal[] {
  const base = { repo: REPO, round: 2, agreeing_runs: [], memory_id: "", decided_by: "", decided_at: "", state: "proposed" };
  return [
    { ...base, id: "p1", kind: "flaky", kind_label: "Flaky test", text: "`SaveForLater.test.tsx` restores-gift-note failed once and passed twice on one commit.",
      files: ["src/cart/SaveForLater.test.tsx"], run_id: "RUN412", ticket: "ACME-412", proposed_by: "Dana Ortiz", via: "run", created_at: iso(1),
      waiting_for: "Waits for ACME-412's pull request to merge." },
    { ...base, id: "p2", kind: "build_needs", kind_label: "Build needs", text: "The integration tests in `src/cart` need Redis 7 running.",
      files: [], run_id: "RUN415", ticket: "ACME-415", proposed_by: "Dana Ortiz", via: "run", created_at: iso(2),
      waiting_for: "Waits for a second run to find the same." },
    { ...base, id: "p3", kind: "lesson", kind_label: "Lesson", text: "Totals in `src/cart/total.ts` round once at the end, never per line.",
      files: ["src/cart/total.ts"], run_id: "", ticket: "", proposed_by: "lee@acme.example", via: "session", created_at: iso(3),
      waiting_for: "Suggested from a person's own session: an admin decides." },
  ];
}

interface Backend { calls: string[]; bodies: Record<string, unknown>[]; items: Proposal[]; role: string; fail: boolean }

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { calls: [], bodies: [], items: seed(), role: "admin", fail: false, ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    db.calls.push(`${method} ${p}${url.search}`);
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    if (body) db.bodies.push(body);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana-ortiz", email: "dana@acme.example", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: REPO, enabled: true, ticket_source: "jira" }] });
    if (p === "/api/memories/agents") return json(route, { repo: REPO, profiles: [] });
    if (p === "/api/memories" && method === "GET") {
      return json(route, { memories: [{
        id: "m1", content: "Run unit tests with npm run test:unit.", memory_type: "semantic", tags: [], confidence: 1,
        created_at: (Date.now() - 86_400_000) * 1000, accessed_at: 0, access_count: 0, topic: "procedure", topic_label: "procedure",
        pinned: true, origin: { source: "person", added_by: "dana@acme.example" }, uses: 4, last_used: null, flagged: null,
      }], total: 1, page: 1, page_size: 100 });
    }
    if (p === "/api/memories/proposals" && method === "GET") {
      if (db.fail) return json(route, { error: "Proposals couldn't be read just now." }, 503);
      const open = db.items.filter((x) => x.state === "proposed");
      return json(route, { proposals: open, waiting: open.length, can_decide: db.role === "admin" });
    }
    const decide = p.match(/^\/api\/memories\/proposals\/([^/]+)\/(keep|dismiss)$/);
    if (decide && method === "POST") {
      const it = db.items.find((x) => x.id === decide[1])!;
      it.state = decide[2] === "keep" ? "kept" : "dismissed";
      return json(route, decide[2] === "keep" ? { state: "kept", memory_id: "m9" } : { state: "dismissed" });
    }
    return json(route, { error: `Not mocked: ${method} ${p}` }, 404);
  });
  return db;
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-1440.png`), fullPage: true });
}

test("the review list says who suggested each memory, from which run, and what it waits for", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto(`/memory?repo=${encodeURIComponent(REPO)}`);
  const list = page.getByTestId("memory-proposals");
  await expect(list.getByText("Suggested by local runs")).toBeVisible();
  const rows = list.getByTestId("memory-proposal");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("SaveForLater.test.tsx");
  await expect(rows.nth(0).getByTestId("proposal-from")).toHaveText("Dana Ortiz's run on ACME-412");
  await expect(rows.nth(0)).toContainText("Waits for ACME-412's pull request to merge.");
  await expect(rows.nth(0)).toContainText("Flaky test");
  await expect(rows.nth(0).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", "/runs/detail?id=RUN412");
  await expect(rows.nth(1)).toContainText("Waits for a second run to find the same.");
  await expect(rows.nth(2).getByTestId("proposal-from")).toHaveText("lee@acme.example, from their own Claude session");
  expect(db.calls).toContain(`GET /api/memories/proposals?repo=${encodeURIComponent(REPO)}&show=open`);
  await shot(page, "memory-review-list");
});

test("an admin keeps one and dismisses another", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto(`/memory?repo=${encodeURIComponent(REPO)}`);
  const rows = page.getByTestId("memory-proposal");
  await expect(rows).toHaveCount(3);
  await rows.nth(1).getByRole("button", { name: "Keep or dismiss this suggestion" }).click();
  await page.getByRole("menuitem", { name: "Keep as a memory" }).click();
  await expect(page.getByText("Kept: it is a memory now")).toBeVisible();
  await expect(rows).toHaveCount(2);
  expect(db.calls).toContain("POST /api/memories/proposals/p2/keep");
  expect(db.bodies).toContainEqual({ repo: REPO });
  await rows.nth(0).getByRole("button", { name: "Keep or dismiss this suggestion" }).click();
  await page.getByRole("menuitem", { name: "Dismiss" }).click();
  await expect(rows).toHaveCount(1);
  expect(db.calls).toContain("POST /api/memories/proposals/p1/dismiss");
});

test("a member sees the suggestions but can't decide", async ({ page }) => {
  await mockApi(page, { role: "member" });
  await page.goto(`/memory?repo=${encodeURIComponent(REPO)}`);
  const rows = page.getByTestId("memory-proposal");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Keep or dismiss this suggestion" })).toHaveCount(0);
  await expect(rows.nth(0).getByRole("link", { name: "Open the run" })).toBeVisible();
});

test("with nothing suggested the section stays out of the way, and a failed load says so", async ({ page }) => {
  await mockApi(page, { items: [] });
  await page.goto(`/memory?repo=${encodeURIComponent(REPO)}`);
  await expect(page.getByRole("heading", { name: "Memories" })).toBeVisible();
  await expect(page.getByTestId("memory-proposals")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, { fail: true });
  await page.reload();
  await expect(page.getByText("We couldn't load the suggestions")).toBeVisible();
});
