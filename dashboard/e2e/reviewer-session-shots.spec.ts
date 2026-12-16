import { test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { approved, approvedReview, changesRequested, failed, inParts, inProgress, review, SESSION_ID, type Json } from "./reviewer-session-data";

// Screenshots of the review session page in each state, at desktop and phone
// width, for a design review. Runs only when E2E_SHOTS_DIR is set; every API
// call is answered here with a made-up bookstore's review.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || "";
const LABEL = process.env.SHOTS_LABEL || "after";

async function mock(page: Page, session: Json, rev: Json | null) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-maintainer", email: "someone@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-11", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/skills/used") return json(route, { skills: [], agents: [], sources: [], standards: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/bookstore", enabled: true, ticket_source: "github" }] });
    if (p === "/api/aws-connections") return json(route, { connections: [] });
    if (p === "/api/reviewer/session") return json(route, session);
    if (p === "/api/reviewer/review") return rev ? json(route, rev) : json(route, { error: "nope" }, 404);
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width < 640 ? 844 : 900 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${LABEL}-${name}-${width}.png`), fullPage: true });
  }
}

const STATES: [string, () => Json, () => Json | null][] = [
  ["changes-requested", () => changesRequested(), () => review()],
  ["approved", () => approved(), () => approvedReview()],
  ["in-progress", () => inProgress(), () => null],
  ["failed", () => failed(), () => null],
  ["in-parts", () => inParts(), () => null],
];

for (const [name, session, rev] of STATES) {
  test(`session page screenshot: ${name}`, async ({ page }) => {
    test.skip(!SHOTS_DIR, "Screenshots only when E2E_SHOTS_DIR is set");
    await mock(page, session(), rev());
    await page.goto(`/reviewer/session?id=${SESSION_ID}`);
    await page.getByTestId("review-session").waitFor();
    await page.waitForTimeout(800);
    await shot(page, name);
  });
}
