import type { Page, Route } from "@playwright/test";
import { NOW } from "./run-endings-data";

type Run = Record<string, unknown> & { run_id: string; status: string };

/** Answers every API call the run page makes for one run, with the clock held at the fixtures' time. */
export async function mockRun(page: Page, r: Run, others: Run[] = [], role = "member"): Promise<{ posts: string[] }> {
  const db = { posts: [] as string[] };
  await page.clock.setFixedTime(NOW);
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (route.request().method() === "POST") db.posts.push(p);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana", email: "dana@fernway.example", avatar_url: "", role });
    if (p === "/api/usage") return json(route, { month: "2030-03", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/storefront", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/integrations/jira/config") return json(route, { site_url: "https://fernway.atlassian.net" });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/runs") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const found = [r, ...others].filter((x) => `${x.ticket_id} ${x.title}`.toLowerCase().includes(q));
      return json(route, { runs: found, next_cursor: null });
    }
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m && decodeURIComponent(m[1]) === r.run_id) {
      if (!m[2]) return json(route, r);
      if (m[2] === "openspec") return json(route, {});
      if (m[2] === "traces") return json(route, { traces: [] });
      if (m[2] === "agent-log") return json(route, { passes: [], live_events: [] });
      if (m[2] === "asks") return json(route, { asks: [] });
      if (m[2] === "retry") return json(route, { ok: true });
    }
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}
