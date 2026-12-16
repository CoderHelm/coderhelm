import { expect, test, type Page, type Route } from "@playwright/test";
import { quietForYou } from "./foryou-data";

// The plan chat's thumbs: each answer can be rated good or bad once, the
// rating goes to the gateway with the chat's id and the answer's id, a failed
// save unlocks the thumbs, and a viewer-sized phone layout does not scroll
// sideways. Every API call is answered here; nothing reaches a real backend.

interface Rating {
  chat_id: string;
  message_id: string;
  rating: string;
}

async function mockApi(page: Page, opts: { ratingStatus?: number } = {}) {
  const ratings: Rating[] = [];
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    if (p === "/api/foryou") return json(route, quietForYou());
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "member@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/integrations") return json(route, { can_edit: false, items: [], migrated: 0 });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "github" }] });
    if (p === "/api/integrations/jira/check") return json(route, { ready: false, secret_configured: false, configured_repos: { total: 0, enabled: 0 }, enabled_repos: [], jira_events_seen: false, installation_id: 1 });
    if (p === "/api/settings/workflow") return json(route, { commit_openspec: false, default_destination: "github", allow_plan_log_analyzer: false });
    if (p === "/api/plans/templates") return json(route, { templates: [] });
    if (p === "/api/plans/chat/token") return json(route, { token: "t" });
    if (p === "/api/plans/chat/stream" && m === "POST") {
      const ev = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: ev("text_delta", { text: "Start with the orders endpoint, then the page." }) + ev("done", {}),
      });
    }
    if (p === "/api/plans/chat/rating" && m === "POST") {
      ratings.push(JSON.parse(req.postData() || "{}"));
      if (opts.ratingStatus && opts.ratingStatus !== 200) return json(route, { error: "no" }, opts.ratingStatus);
      return json(route, { recorded: true, counted: true });
    }
    return json(route, { error: `Not mocked: ${m} ${p}` }, 404);
  });
  return ratings;
}

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.keyboard.press("Enter");
}

test("an answer can be rated once and the rating names the chat and the answer", async ({ page }) => {
  const ratings = await mockApi(page);
  await page.goto("/plans/new/");
  await ask(page, "How should we add order history?");
  const answer = page.getByTestId("assistant-message");
  await expect(answer).toContainText("Start with the orders endpoint");
  await answer.hover();
  const up = answer.getByTestId("plan-answer-up");
  const down = answer.getByTestId("plan-answer-down");
  await expect(up).toHaveAccessibleName("Good answer");
  await expect(down).toHaveAccessibleName("Bad answer");
  await up.click();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  // Final: both thumbs lock, so a second rating cannot be sent.
  await expect(up).toBeDisabled();
  await expect(down).toBeDisabled();
  expect(ratings).toHaveLength(1);
  expect(ratings[0].rating).toBe("up");
  expect(ratings[0].chat_id).toMatch(/^[\w-]{8,64}$/);
  expect(ratings[0].message_id).toMatch(/^msg_\d{12,}_\d+$/);
});

test("a thumbs down is sent as down, and a rating that did not save unlocks the thumbs", async ({ page }) => {
  const ratings = await mockApi(page, { ratingStatus: 500 });
  await page.goto("/plans/new/");
  await ask(page, "Plan the order history page");
  const answer = page.getByTestId("assistant-message");
  await expect(answer).toContainText("Start with the orders endpoint");
  await answer.hover();
  await answer.getByTestId("plan-answer-down").click();
  await expect.poll(() => ratings.length).toBe(1);
  expect(ratings[0].rating).toBe("down");
  await expect(answer.getByTestId("plan-answer-down")).toBeEnabled();
  await expect(answer.getByTestId("plan-answer-down")).toHaveAttribute("aria-pressed", "false");
});

test("the thumbs fit a phone without scrolling sideways", async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/plans/new/");
  await ask(page, "Add order history");
  await expect(page.getByTestId("assistant-message").getByTestId("plan-answer-up")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
