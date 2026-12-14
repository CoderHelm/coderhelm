import type { Page, Route } from "@playwright/test";

// Invented data for the side panel tests: a team's webhook endpoints and
// event types, and its repositories with their per-repository settings.
// Every API call is answered here; nothing reaches a real backend.

const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();

export const ORG = "northwind";

export const EVENT_TYPES = [
  ["run.created", "Runs", "A run started"],
  ["run.completed", "Runs", "A run finished"],
  ["run.failed", "Runs", "A run failed"],
  ["run.needs_input", "Runs", "A run is waiting for a person"],
  ["pull_request.opened", "Pull requests", "CoderHelm opened a pull request"],
  ["pull_request.merged", "Pull requests", "A pull request was merged"],
  ["review.completed", "Reviews", "A review was posted"],
  ["ci_fix.started", "CI fixes", "A CI fix started"],
  ["ci_fix.completed", "CI fixes", "A CI fix finished"],
  ["alert.received", "Alerts", "An alert arrived"],
  ["log_finding.created", "Logs", "A new log finding"],
  ["log_finding.resolved", "Logs", "A log finding went away"],
  ["release_notes.published", "Releases", "Release notes went out"],
  ["plan.approved", "Plans", "A plan was approved"],
  ["plan.completed", "Plans", "Every task in a plan is done"],
  ["plugin.run.completed", "Plugins", "A plugin run finished"],
  ["webhook.test", "Testing", "A test event"],
].map(([type, group, summary]) => ({ type, group, summary, description: summary, subscribable: type !== "webhook.test", example: {} }));

export interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

export interface Db {
  endpoints: Record<string, unknown>[];
  repos: { name: string; enabled: boolean; ticket_source: string; onboard_status?: string; onboard_error?: string; role?: string }[];
  staging: Record<string, Record<string, unknown>>;
  preview: Record<string, Record<string, unknown>>;
  codegen: Record<string, { name: string; value: string }[]>;
  calls: Call[];
}

const endpoint = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  url: "https://hooks.example.com/coderhelm/deploy-bot",
  description: "Deploy bot",
  events: ["run.completed", "run.failed"],
  enabled: true,
  disabled_reason: "",
  secret_hint: "whsec_…Q2c=",
  last_success_at: iso(15),
  created_at: iso(60 * 24 * 4),
  created_by: "sam@example.com",
  updated_at: iso(60),
  ...over,
});

export function newDb(): Db {
  const r = (name: string, enabled: boolean, over: Partial<Db["repos"][number]> = {}) => ({
    name: `${ORG}/${name}`,
    enabled,
    ticket_source: "github",
    ...(enabled ? { onboard_status: "ready" } : {}),
    ...over,
  });
  return {
    endpoints: [endpoint("ep_one"), endpoint("ep_two", { url: "https://status.example.com/hooks/coderhelm", description: "Status page", events: ["*"] })],
    repos: [
      r("storefront-web", true, { role: "web" }),
      r("orders-api", true, { role: "backend" }),
      r("courier-app", true, { role: "mobile" }),
      r("help-center", true, { onboard_status: "pending" }),
      r("infra-live", true, { role: "infra", onboard_status: "failed", onboard_error: "GitHub answered 404" }),
      r("design-tokens", false),
      r("legacy-admin", false),
      r("data-pipelines", false),
    ],
    staging: {
      [`${ORG}/storefront-web`]: { configured: true, repo: `${ORG}/storefront-web`, provider: "sanity", project_id: "a1b2c3", dataset: "staging", production_dataset: "public", token_set: true },
    },
    preview: {
      [`${ORG}/storefront-web`]: { configured: true, repo: `${ORG}/storefront-web`, kind: "header", address: "", secret_set: true },
    },
    codegen: {
      [`${ORG}/storefront-web`]: [
        { name: "SANITY_STUDIO_PROJECT_ID", value: "a1b2c3" },
        { name: "SANITY_STUDIO_DATASET", value: "staging" },
      ],
    },
    calls: [],
  };
}

/** Answers every API call the webhooks and repositories pages make, from `db`. */
export async function mockSidePanelApi(page: Page, db: Db = newDb(), role = "admin"): Promise<Db> {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route(
    (url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const p = decodeURIComponent(new URL(req.url()).pathname);
      const method = req.method();
      let body: Record<string, unknown> | null = null;
      try {
        body = req.postDataJSON();
      } catch {
        body = null;
      }
      db.calls.push({ method, path: p, body });
      if (p === "/api/me")
        return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "sam@example.com", avatar_url: "", role, auth_provider: "email", mfa_enabled: true });
      if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
      if (p === "/api/banners") return json(route, { banners: [] });
      if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: ORG, status: "active", current: true }] });
      if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: ORG, installation_id: 7 });
      // Webhooks
      if (p === "/api/webhooks/event-types") return json(route, { api_version: "2026-10-26", event_types: EVENT_TYPES });
      if (p === "/api/webhooks/endpoints" && method === "GET") return json(route, { endpoints: db.endpoints, max: 20, disable_after_days: 5, retention_days: 14 });
      if (p === "/api/webhooks/endpoints" && method === "POST") {
        const made = endpoint("ep_new", { url: String(body?.url), description: String(body?.description ?? ""), events: body?.events, enabled: body?.enabled, last_success_at: null });
        db.endpoints.push(made);
        return json(route, { endpoint: made, secret: "whsec_example_new_secret" }, 201);
      }
      const ep = p.match(/^\/api\/webhooks\/endpoints\/([^/]+)(\/.*)?$/);
      if (ep) {
        const e = db.endpoints.find((x) => x.id === ep[1]);
        if (!e) return json(route, { error: "No such webhook endpoint." }, 404);
        if (!ep[2] && method === "GET") return json(route, e);
        if (!ep[2] && method === "PUT") {
          Object.assign(e, body);
          return json(route, e);
        }
        if (ep[2] === "/deliveries") return json(route, { deliveries: [] });
        return json(route, {});
      }
      // Repositories
      if (p === "/api/repos" && method === "GET") return json(route, { repos: db.repos });
      if (p === "/api/repos/sync") return json(route, { total: db.repos.length, added: 0 });
      const rp = p.match(/^\/api\/repos\/([^/]+\/[^/]+)(\/.*)?$/);
      if (rp) {
        const name = rp[1];
        const rest = rp[2] ?? "";
        const repo = db.repos.find((x) => x.name === name);
        if (!repo) return json(route, { error: "No such repository." }, 404);
        if (!rest && method === "POST") {
          repo.enabled = !!body?.enabled;
          repo.onboard_status = repo.enabled ? "pending" : undefined;
          return json(route, {});
        }
        if (rest === "/role") {
          repo.role = String(body?.role ?? "") || undefined;
          return json(route, {});
        }
        if (rest === "/staging-cms") {
          if (method === "GET") return json(route, db.staging[name] ?? { configured: false, repo: name, providers: ["sanity"] });
          if (method === "PUT") {
            db.staging[name] = { configured: true, repo: name, provider: "sanity", project_id: body?.project_id, dataset: body?.dataset, production_dataset: body?.production_dataset, token_set: true };
            return json(route, db.staging[name]);
          }
          delete db.staging[name];
          return json(route, { configured: false, repo: name });
        }
        if (rest === "/preview-access") {
          if (method === "GET") return json(route, db.preview[name] ?? { configured: false, repo: name });
          if (method === "PUT") {
            db.preview[name] = { configured: true, repo: name, kind: body?.kind, address: body?.address, secret_set: body?.kind !== "none" };
            return json(route, db.preview[name]);
          }
          delete db.preview[name];
          return json(route, { configured: false, repo: name });
        }
        if (rest === "/codegen-env") {
          if (method === "GET") return json(route, { repo: name, vars: db.codegen[name] ?? [] });
          db.codegen[name] = (body?.vars as { name: string; value: string }[]) ?? [];
          return json(route, { repo: name, count: db.codegen[name].length });
        }
      }
      return json(route, { error: `Not mocked: ${method} ${p}` }, 404);
    },
  );
  return db;
}
