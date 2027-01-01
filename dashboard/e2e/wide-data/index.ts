import type { Page, Route } from "@playwright/test";
import { limit, LONG, spender } from "../spend-data";
import { EMAIL, LONG_URL, ORG, TOKEN } from "./long";
import { runsData } from "./runs";
import { reviewData } from "./review";
import { settingsData } from "./settings";
import { logsData } from "./logs";
import { learningData } from "./learning";
import { brainData } from "./brain";
import { knowledgeData } from "./knowledge";
import { agentsData } from "./agents";
import { pluginsData } from "./plugins";
import { securityData } from "./security";
import { infraData } from "./infra";
import { setupData } from "./setup";
import { skillRunsData } from "./skill-runs";
import { prsData } from "./prs";
import { prsOverviewData } from "./prs-overview";
import { needSourcesData } from "./needs";
import { foryouData } from "./foryou";
import { courseData } from "./navigator";
import { teamRulesData } from "./team-rules";
import { billingData } from "./billing";
import { localRunsData } from "./local-runs";
import { voyagesData } from "./voyages";
import { chatAppsData } from "./chat-apps";

// An invented backend whose records are full of long, unbroken strings
// (long.ts), for the no-sideways-scroll spec. Each file answers one part of
// the API; a GET nobody answers is recorded so the spec can fail and name it,
// which is how a new page's data gets added here.

export interface Req {
  method: string;
  path: string;
  url: URL;
}

/** Answers a request with a JSON body, or returns undefined to pass it on. */
export type Handler = (req: Req) => unknown | undefined;

const base: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/me") return { user_id: "u_self", team_id: "t_1", github_login: "dana-developer-with-a-long-login", email: EMAIL, avatar_url: "", role: "owner", mfa_enabled: false, platform_admin: true, flags: { plugins: true } };
  // All three limits set, so the sidebar draws its three bars.
  if (path === "/api/usage") {
    return {
      month: "2026-01", total_tokens: 61_200_000, tokens_in: 700_000, tokens_out: 500_000, cache_read_tokens: 52_000_000, cache_write_tokens: 8_000_000,
      new_tokens: 1_200_000, total_runs: 4, max_tokens: 0, limits_legacy: false,
      limits: [
        { kind: "new_tokens", max: 10_000_000, used: 1_200_000 },
        { kind: "cache_read", max: 60_000_000, used: 52_000_000 },
        { kind: "cache_write", max: 8_000_000, used: 8_000_000 },
      ],
    };
  }
  // Where tokens went: long names for the features, runs and pull requests that spent.
  if (path === "/api/usage/spend") {
    return {
      ...LONG, features: LONG.features.map((f, i) => ({ ...f, label: i === 0 ? TOKEN : f.label, daily_limit: i < 3 ? limit({ paused: i === 1, spent_usd: 24 }) : null })),
      top: [spender({ repo: `${ORG}/${TOKEN}`, title: TOKEN }), spender({ kind: "run", repo: null, number: null, ticket: TOKEN, title: LONG_URL, run_id: "r_1", session_id: null })],
    };
  }
  // The daily limits: an unbroken feature name, limits in the thousands, paused rows.
  if (path === "/api/usage/daily-limits") {
    const row = (feature: string, label: string, over: Record<string, unknown> = {}) => ({ feature, label, set_usd: 12_500.75, default_usd: 25, usd: 12_500.75, usual_day_usd: 3_125.5, spent_usd: 12_600.25, calls: 123_456, off: false, paused: true, resumed: false, ...over });
    return {
      day: "2026-01-15", resets_at: "2026-01-16T00:00:00+00:00", default: { factor: 4, floor_usd: 25, baseline_days: 14 },
      team: { usd: 99_999.99, spent_usd: 99_999.99, paused: true, resumed: false },
      features: [row("run", TOKEN), row("review", "PR reviews", { set_usd: null }), row("app_map", "App map", { off: true, paused: false }), row("feedback", "PR follow-ups", { resumed: true, paused: false })],
      exempt: [{ feature: "brain", label: TOKEN, spent_usd: 1_234.56 }],
    };
  }
  if (path === "/api/app-map/settings") {
    return {
      rebuilds: { quiet_minutes: 1440, every_hours: 168 }, defaults: { quiet_minutes: 30, every_hours: 3 },
      week: { builds: 12_345, each_usd: 12_345.67, total_usd: 99_999.99 },
      recent: [{ started: 1_768_400_000, ended: 1_768_401_000, state: "held", usd: 12_345.67 }],
      held: `App map reached its daily limit ($12,500.75) and its automatic work is paused until 00:00 UTC. ${TOKEN}`, held_until: 1_768_521_600, pushes_waiting_since: 1_768_400_000,
      daily_limit: null, limits_href: "/settings/budget#daily-limits",
    };
  }
  if (path === "/api/settings/budget") return { max_new_tokens: 10_000_000, max_cache_read_tokens: 60_000_000, max_cache_write_tokens: 8_000_000, legacy: false, max_tokens: 0, limit_counts_cache: false };
  // A shell banner on every page, with an unbroken token and a long link.
  if (path === "/api/banners") return { banners: [{ id: "b_wide", type: "warning", dismissible: true, message: `Scheduled maintenance for ${TOKEN}`, link_text: LONG_URL, link_url: LONG_URL }] };
  if (path === "/api/teams") return { teams: [{ team_id: "t_1", org: ORG, status: "active", current: true }] };
  return undefined;
};

// Knowledge answers /api/knowledge before the chat's file does.
const HANDLERS: Handler[] = [base, runsData, reviewData, settingsData, logsData, learningData, knowledgeData, brainData, agentsData, pluginsData, securityData, infraData, setupData, skillRunsData, foryouData, courseData, needSourcesData, prsData, prsOverviewData, billingData, teamRulesData, localRunsData, voyagesData, chatAppsData];

/** Mocks the whole API. Returns the list of GETs no handler answered. */
export async function mockWideApi(page: Page): Promise<{ unanswered: string[] }> {
  const unanswered: string[] = [];
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const url = new URL(route.request().url());
    const req: Req = { method: route.request().method(), path: url.pathname, url };
    for (const h of HANDLERS) {
      const body = h(req);
      if (body !== undefined) return json(route, body);
    }
    if (req.method === "GET") unanswered.push(`${req.path}${url.search}`);
    return json(route, { error: `Not mocked: ${req.method} ${req.path}` }, 404);
  });
  return { unanswered };
}
