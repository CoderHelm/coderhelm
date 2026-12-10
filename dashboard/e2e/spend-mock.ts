import type { Page, Route } from "@playwright/test";
import type { UsageSpend } from "../src/lib/api";

export type Answer = UsageSpend | number | ((period: string) => UsageSpend | number);

/** Answers every API call of the token limit page, on December 10, 2026. Returns the calls made. */
export async function mockSpendApi(page: Page, answer: Answer, role: "member" | "admin" = "admin") {
  const calls: { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> | null }[] = [];
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.clock.setFixedTime(new Date("2026-12-10T21:00:00Z"));
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : null;
    calls.push({ method: req.method(), path: p, query: url.searchParams, body });
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "person@example.com", avatar_url: "", role, auth_provider: "email", mfa_enabled: false });
    if (p === "/api/usage")
      return json(route, {
        month: "2026-12", total_tokens: 1_000_000, tokens_in: 400_000, tokens_out: 100_000, cache_read_tokens: 400_000, cache_write_tokens: 100_000, new_tokens: 500_000, limits: [], limits_legacy: false, total_runs: 3, max_tokens: 0,
        features: [{ feature: "reward_judge", label: "Reward judge", total_tokens: 700_000, tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0 }, { feature: "new_thing", total_tokens: 300_000, tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0 }],
      });
    if (p === "/api/settings/budget") return json(route, { max_new_tokens: 0, max_cache_read_tokens: 0, max_cache_write_tokens: 0, legacy: false, max_tokens: 0, limit_counts_cache: false });
    if (p === "/api/usage/spend") {
      const a = typeof answer === "function" ? answer(url.searchParams.get("period") ?? "") : answer;
      return typeof a === "number" ? json(route, { error: "no" }, a) : json(route, a);
    }
    if (p === "/api/usage/watch") return route.fulfill({ status: 200, body: "" });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [] });
    if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: "your-team", installation_id: 7 });
    return json(route, { error: `not mocked: ${req.method()} ${p}` }, 404);
  });
  return calls;
}
