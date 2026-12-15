import { expect, type Page, type Route } from "@playwright/test";

// One answer for every call Settings, Sign-in makes: the overview, the
// Members page and the Okta and Microsoft Entra pages. Hosted or a
// self-hosted install, Microsoft's app registration there or not, and members
// whose records hold a name, an email, both or neither. Nothing reaches a real
// backend, Okta or Microsoft.

export type Provider = "okta" | "microsoft";

export interface MockPerson {
  user_id: string;
  email: string;
  name: string;
  github_login?: string;
  label?: string;
  role?: string;
  two_factor?: "app" | "cognito" | null;
  okta_linked?: boolean;
  microsoft_linked?: boolean;
  last_active_at?: string;
}

export interface MockOption {
  provider: Provider;
  name: string;
  set_up: boolean;
  enabled: boolean;
  domains_verified: boolean;
  session_from_provider: boolean;
  is_owner: boolean;
}

export interface SignInMock {
  selfHosted: boolean;
  /** The deployment has its Microsoft app registration (`available`). */
  microsoftAvailable: boolean;
  /** A tenant is recorded on the Microsoft Entra page. */
  microsoftSetUp: boolean;
  options: MockOption[];
  required: Provider | null;
  people: MockPerson[];
  claims: Record<string, unknown>[];
  puts: Record<string, unknown>[];
  issued: string[];
  revoked: string[];
  resets: string[];
  keysUnread: boolean;
  /** The team's own Microsoft Entra app (`/api/sign-in/microsoft/app`), never with its secret. */
  msApp: { live: Record<string, unknown> | null; draft: Record<string, unknown> | null };
  /** The install's own Entra app is there as the fallback. */
  deploymentApp: boolean;
  appTests: Record<string, unknown>[];
  appSaves: Record<string, unknown>[];
  appRemoves: number;
}

/** A saved or draft Entra app as the gateway shows it. */
export function msAppSetup(over: Record<string, unknown> = {}) {
  return {
    tenant: "11111111-2222-3333-4444-555555555555",
    client_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    has_secret: true,
    tested_at: null,
    tested_email: null,
    updated_at: "2026-12-15T09:00:00Z",
    updated_by: "Avery Owner",
    ...over,
  };
}

export const READY = { set_up: true, enabled: true, domains_verified: true, session_from_provider: true, is_owner: true };

export const OWNER: MockPerson = {
  user_id: "owner",
  email: "owner@example.org",
  name: "Avery Owner",
  role: "owner",
  two_factor: "app",
  okta_linked: false,
  microsoft_linked: true,
  last_active_at: "2026-11-29T10:00:00Z",
};

/** Members whose records hold a name and email, one of them, or neither. */
export const MIXED: MockPerson[] = [
  OWNER,
  { user_id: "ann", email: "ann@example.org", name: "Ann Lee", role: "admin", two_factor: "app", last_active_at: "2026-11-28T09:00:00Z" },
  { user_id: "dev", email: "dev@example.org", name: "", role: "member", two_factor: null },
  { user_id: "sam", email: "", name: "Sam Example", role: "member", two_factor: "cognito" },
  { user_id: "octo", email: "", name: "", github_login: "octo-example", role: "member", two_factor: null },
  { user_id: "bare", email: "", name: "", role: "viewer", two_factor: null },
  { user_id: "kai", email: "kai.with.a.rather.long.address@engineering.example.org", name: "Kai Acme", role: "member", two_factor: "app" },
  { user_id: "lee", email: "lee@example.org", name: "Lee Acme", role: "member", two_factor: "app", okta_linked: true },
];

/** What the gateway sends as `label`: never empty. */
export function labelOf(p: MockPerson): string {
  if (p.label) return p.label;
  return p.name.trim() || p.email.trim() || (p.github_login ? `@${p.github_login}` : "A member without an email");
}

const RECOVERY = (name: string) =>
  `If ${name} is down or misconfigured, nobody can sign in until it's fixed. There is no way around it inside CoderHelm: an owner contacts CoderHelm support from outside the product, support verifies them out of band, and turns only this rule off.`;

export async function mockSignIn(page: Page, over: Partial<SignInMock> = {}): Promise<SignInMock> {
  const state: SignInMock = {
    selfHosted: false,
    microsoftAvailable: true,
    microsoftSetUp: true,
    options: [
      { provider: "okta", name: "Okta", set_up: false, enabled: false, domains_verified: false, session_from_provider: false, is_owner: true },
      { provider: "microsoft", name: "Microsoft Entra", ...READY },
    ],
    required: null,
    people: MIXED,
    claims: [],
    puts: [],
    issued: [],
    revoked: [],
    resets: [],
    keysUnread: false,
    msApp: { live: null, draft: null },
    deploymentApp: true,
    appTests: [],
    appSaves: [],
    appRemoves: 0,
    ...over,
  };
  // An install without Microsoft's app can't have a tenant set up, on, or
  // anyone linked to it: the mock says the same thing everywhere.
  if (!state.microsoftAvailable) {
    state.microsoftSetUp = false;
    state.deploymentApp = false;
    state.options = state.options.map((o) =>
      o.provider === "microsoft" ? { ...o, set_up: false, enabled: false, domains_verified: false, session_from_provider: false } : o,
    );
    state.people = state.people.map((p) => ({ ...p, microsoft_linked: false }));
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const linkedTo = (p: MockPerson, provider: Provider) => (provider === "okta" ? !!p.okta_linked : !!p.microsoft_linked);

  if (state.selfHosted) {
    await page.route((url) => url.pathname === "/runtime-config.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: `window.__CODERHELM_CONFIG__ = ${JSON.stringify({ selfHosted: true, siteUrl: null })};` }),
    );
  }
  await page.route((url) => !["localhost", "127.0.0.1"].includes(url.hostname), (route) => route.abort());
  await page.route((url) => ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const body = () => JSON.parse(req.postData() || "{}");
    if (p === "/auth/methods") return json(route, { password: true, google: true, github: true, microsoft: true, okta: true });
    if (p === "/api/me") {
      return json(route, {
        user_id: "USER#owner",
        team_id: "TEAM#t1",
        github_login: null,
        email: OWNER.email,
        avatar_url: "",
        role: "owner",
        auth_provider: "microsoft",
        mfa_enabled: true,
        is_platform_admin: state.selfHosted,
      });
    }
    if (p === "/api/usage") return json(route, { month: "2026-11", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "TEAM#t1", org: "Acme", status: "active", current: true }] });
    if (p === "/api/users/2fa") {
      return json(route, { self_hosted: state.selfHosted, required: false, held: false, session_has_2fa: true, signed_in_with: "microsoft", set_up: "app", fits: "app" });
    }
    if (p === "/api/sign-in" && req.method() === "GET") {
      const unlinkedFor = (provider: Provider) =>
        state.people
          .filter((x) => !linkedTo(x, provider))
          .map((x) => ({ user_id: x.user_id, email: x.email, name: x.name, github_login: x.github_login ?? "", label: labelOf(x), role: x.role ?? "member" }));
      return json(route, {
        self_hosted: state.selfHosted,
        is_org: true,
        team_id: "TEAM#t1",
        domains: state.selfHosted ? ["example.org"] : [],
        require_2fa: false,
        require_2fa_since: null,
        pending_invites: 0,
        people: state.people.map((x) => ({
          github_login: "",
          role: "member",
          two_factor: null,
          ...x,
          label: labelOf(x),
          avatar_url: "",
          is_self: x.user_id === "owner",
        })),
        without_2fa: state.people.filter((x) => !x.two_factor).length,
        api_keys: [{ id: "k1", name: "nightly-ci", created_by: "Ann Lee" }],
        your_session_has_2fa: true,
        require_sso: state.required,
        require_sso_since: state.required ? "2026-11-20T09:00:00Z" : null,
        sso_options: state.options.map((o) => {
          const unlinked = unlinkedFor(o.provider);
          return {
            ...o,
            ready: o.set_up && o.enabled && (state.selfHosted || o.domains_verified) && o.session_from_provider && o.is_owner,
            unlinked,
            recovery: RECOVERY(o.name),
            suspended_keys: state.keysUnread ? null : unlinked.some((u) => u.user_id === "ann") ? [{ name: "nightly-ci", kind: "api" }] : [],
            keys_unread: state.keysUnread,
          };
        }),
        claim_links: state.claims,
      });
    }
    if (p === "/api/sign-in" && req.method() === "PUT") {
      const b = body();
      state.puts.push(b);
      if (typeof b.require_sso === "string") state.required = b.require_sso === "" ? null : b.require_sso;
      return json(route, { domains: [], require_2fa: false, require_2fa_since: null, require_sso: state.required, require_sso_since: state.required ? "2026-11-30T09:00:00Z" : null });
    }
    if (p === "/api/sign-in/claims" && req.method() === "POST") {
      const b = body();
      state.issued.push(b.user_id);
      state.claims = [
        { user_id: b.user_id, email: "", role: "member", provider: state.required, expires_at: "2026-12-03T09:00:00Z", used: false, used_at: null, issued_by: "Avery Owner", issued_at: "2026-11-30T09:00:00Z" },
      ];
      return json(route, { url: "http://localhost:3111/auth/sso/claim?token=abc.def.secret", expires_at: "2026-12-03T09:00:00Z", claim: state.claims[0] });
    }
    if (p.startsWith("/api/sign-in/claims/") && req.method() === "DELETE") {
      state.revoked.push(decodeURIComponent(p.split("/").pop() || ""));
      state.claims = [];
      return json(route, { revoked: true });
    }
    if (p.startsWith("/api/users/") && p.endsWith("/2fa/reset")) {
      state.resets.push(p);
      return json(route, { reset: true });
    }
    if (p === "/api/sign-in/okta") {
      return json(route, {
        callback_url: "http://localhost:3111/auth/okta/callback",
        sign_in_redirect_uri: "http://localhost:3111/auth/okta/callback",
        sign_out_redirect_uri: "http://localhost:3111",
        live: null,
        draft: null,
        self_hosted: state.selfHosted,
        domains: [],
      });
    }
    const appView = () => ({
      redirect_uri: "http://localhost:3111/auth/microsoft/callback",
      live: state.msApp.live,
      draft: state.msApp.draft,
      deployment_app: state.deploymentApp,
      tenant_id: state.microsoftSetUp ? "11111111-2222-3333-4444-555555555555" : null,
      self_hosted: state.selfHosted,
    });
    if (p === "/api/sign-in/microsoft/app" && req.method() === "GET") return json(route, appView());
    if (p === "/api/sign-in/microsoft/app/test") {
      const b = body();
      state.appTests.push(b);
      const draft = msAppSetup({ tenant: b.tenant, client_id: b.client_id });
      state.msApp = { ...state.msApp, draft };
      return json(route, { test_url: "http://localhost:3111/auth/microsoft/app/test?ticket=t1", draft });
    }
    if (p === "/auth/microsoft/app/test") {
      return route.fulfill({ status: 200, contentType: "text/html", body: "<title>microsoft test</title><h1>Microsoft test sign-in</h1>" });
    }
    if (p === "/api/sign-in/microsoft/app/save") {
      state.appSaves.push(body());
      state.msApp = { live: state.msApp.draft, draft: null };
      state.microsoftAvailable = true;
      return json(route, appView());
    }
    if (p === "/api/sign-in/microsoft/app/draft") {
      state.msApp = { ...state.msApp, draft: null };
      return json(route, appView());
    }
    if (p === "/api/sign-in/microsoft/app" && req.method() === "DELETE") {
      state.appRemoves += 1;
      state.msApp = { live: null, draft: null };
      return json(route, appView());
    }
    if (p === "/api/sign-in/microsoft") {
      return json(route, {
        own_app: !!state.msApp.live,
        available: state.microsoftAvailable,
        redirect_uri: "http://localhost:3111/auth/microsoft/callback",
        setup: state.microsoftSetUp
          ? { tenant_id: "11111111-2222-3333-4444-555555555555", domains: state.selfHosted ? [] : ["example.org"], enabled: true, tested_at: "2026-11-21T08:30:00Z", tested_email: OWNER.email, updated_at: null, updated_by: null }
          : null,
        self_hosted: state.selfHosted,
        domains: [],
      });
    }
    return json(route, {});
  });
  return state;
}

/** Nothing on the page is wider than the window. */
export async function noSidewaysScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
}
