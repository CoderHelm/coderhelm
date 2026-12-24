import type { Page, Route } from "@playwright/test";
import type { PrSettings, PrsOverview } from "../src/lib/api";
import { overview, rows, type Scenario } from "./prs-overview-data";
import { detail, page as prsPage } from "./prs-data";
import { keepReadyOff } from "./keep-ready-data";

export interface OverviewBackend {
  calls: string[];
  /** The team's pull request settings as last saved (PUT /api/prs/settings). */
  settings: PrSettings;
  /** The answer to /api/prs/overview for its query; a number is an error status. Tests swap it mid-way. */
  answer: (url: URL) => PrsOverview | number;
}

/** Answers every API call the overview and the list make, from the invented data. */
export async function mockOverview(
  page: Page,
  scenario: Scenario | ((url: URL) => PrsOverview | number) = "normal",
  capabilities?: string[],
): Promise<OverviewBackend> {
  const db: OverviewBackend = {
    calls: [],
    settings: { sensitive: {}, sla: { critical: 7, high: 30, medium: 90, low: 180 }, digest: { enabled: false, channel: "", to: [] }, nudges: { enabled: false } },
    answer: typeof scenario === "function" ? scenario : () => overview(scenario),
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    db.calls.push(`${route.request().method()} ${p}${url.search}`);
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "octocat", email: "octocat@example.com", avatar_url: "", role: "member", ...(capabilities ? { capabilities } : {}) });
    if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/security/overview") return json(route, { enabled: false, dry_run: true, counts: { open: 0, p0: 0, p1: 0 } });
    if (p === "/api/setup") return json(route, { repos: [], new_recommendations: [], auto_setup_new_repos: false });
    // The bell's inbox (top bar): no local runs, nothing kept, so no bell.
    if (p === "/api/local-runs/inbox") return json(route, { items: [], unread: 0, on: false });
    if (p === "/api/support/badge") return json(route, { waiting: 0, queue_open: null });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/web", enabled: true }, { name: "acme/checkout", enabled: true }] });
    if (p === "/api/prs/overview") {
      const a = db.answer(url);
      if (typeof a === "number") return json(route, { error: "nope" }, a);
      return json(route, a);
    }
    if (p === "/api/prs/settings") {
      if (route.request().method() === "PUT") {
        const body = JSON.parse(route.request().postData() ?? "{}") as PrSettings;
        if (body.digest.enabled && body.digest.channel === "email" && body.digest.to.length === 0) {
          return json(route, { error: "an email digest needs between 1 and 20 team members' addresses" }, 422);
        }
        db.settings = { ...body, updated_at: 1, updated_by: "octocat" };
      }
      return json(route, db.settings);
    }
    if (p === "/api/prs") {
      // The list's rows for the same records, narrowed as the server does.
      // Opened from a group: the same records' rows. Otherwise the list's own data.
      const want = (url.searchParams.get("status") ?? "").split(",").filter(Boolean);
      if (typeof scenario !== "string" || !want.length) return json(route, prsPage());
      const all = rows(scenario);
      const prs = all.filter((r) => want.includes(String(r.status)));
      return json(route, { ...prsPage(), prs, total: prs.length, next: null });
    }
    if (keepReadyOff(p)) return json(route, keepReadyOff(p));
    if (p === "/api/prs/detail") return json(route, detail());
    return json(route, { error: "Not mocked" }, 404);
  });
  return db;
}
