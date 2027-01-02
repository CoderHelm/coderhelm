import { sayTeamChanged } from "./team-changed";
import type { RunPlace, RunningNow } from "./run-place";
import { apiBase } from "@/lib/runtime-config";
import type {
  AgentEvent, AgentKey, Approval, ApprovalCan, Choice, PolicyView, Preset, Rule, TestResult, Via,
} from "@/lib/agent-policy";
import type { AcceptResult, BoardChoice, CourseData, NewRule, Rule as CourseRule } from "@/lib/navigator";

/**
 * Words for a failed request when the server sent no message of its own (the
 * gateway often answers with a bare status). Pages used to show
 * "API 500: Internal Server Error". The code stays in the text, because some
 * pages pick their own message by it ("403", "409").
 */
export function httpErrorMessage(status: number): string {
  if (status === 401) return "You are signed out. Sign in again (error 401).";
  if (status === 403) return "Your role does not allow this. Ask an admin on your team (error 403).";
  if (status === 404) return "Not found. It may have been deleted (error 404).";
  if (status === 409) return "That conflicts with the current state. Refresh and try again (error 409).";
  if (status === 429) return "Too many requests, or the token limit is reached. Wait a moment and try again (error 429).";
  if (status >= 500) return `The server had a problem. Try again in a moment (error ${status}).`;
  return `The request was not accepted (error ${status}).`;
}

/** A failed request, with its HTTP status for pages that branch on it. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly url?: string,
    /** The whole JSON answer, for a page that shows more than the message (a fix, a link). */
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The HTTP status of a failed request, if `e` is one. */
export function errorStatus(e: unknown): number | undefined {
  return e instanceof ApiError ? e.status : undefined;
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let serverMsg = "";
    let serverCode: string | undefined;
    let serverUrl: string | undefined;
    let parsedBody: Record<string, unknown> | undefined;
    try {
      const parsed = body ? JSON.parse(body) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) parsedBody = parsed;
      serverMsg = parsed.error || "";
      serverCode = typeof parsed.code === "string" ? parsed.code : undefined;
      serverUrl = typeof parsed.url === "string" ? parsed.url : undefined;
    } catch {}
    // The team (or a self-hosted organization) requires two-factor sign-in
    // and this session has none: the shell shows the setup screen.
    if (res.status === 403 && serverCode === "two_factor_required" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(TWO_FACTOR_REQUIRED));
    }
    // The team requires single sign-on and this session started another way:
    // the server ended it, and the sign-in page offers only the team's provider.
    if (res.status === 401 && serverCode === "sso_required" && typeof window !== "undefined") {
      const teamId = typeof parsedBody?.team_id === "string" ? parsedBody.team_id : "";
      const provider = parsedBody?.provider === "microsoft" ? "microsoft" : "okta";
      const to = ssoRequiredPath(teamId, provider);
      if (!window.location.search.includes("signin_error=sso_required")) window.location.assign(to);
    }
    // The team moved to its own install: the shell sends people there.
    if (res.status === 403 && serverCode === "team_moved" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(TEAM_MOVED, { detail: movedUrl(serverUrl) }));
    }
    throw new ApiError(serverMsg || httpErrorMessage(res.status), res.status, serverCode, serverUrl, parsedBody);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : (undefined as T);
}

/** One file a run kept as its outputs. */
export interface RunOutput {
  name: string;
  bytes: number;
}

/** Where one of a run's outputs downloads from (the session cookie goes with it). */
export function runOutputUrl(runId: string, name: string): string {
  return `${apiBase()}/api/runs/${encodeURIComponent(runId)}/outputs/file?name=${encodeURIComponent(name)}`;
}

/** The sign-in page for a team that requires single sign-on. The URL carries the team's id and
 *  the provider's slug only (so the page starts the right sign-in), never text the page shows. */
export function ssoRequiredPath(teamId: string, provider: "okta" | "microsoft"): string {
  return `/?signin_error=sso_required&sso=${provider}${teamId ? `&team_id=${encodeURIComponent(teamId)}` : ""}`;
}

/** Fired when the server holds this session until it has a second factor. */
export const TWO_FACTOR_REQUIRED = "coderhelm:two-factor-required";

/** Fired when the team moved to its own install; `detail` is its address. */
export const TEAM_MOVED = "coderhelm:team-moved";

/** A moved team's install address, only when it is https (else none). */
export function movedUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname ? u.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

/**
 * Like `request`, but a non-2xx response with a JSON body is returned instead of
 * thrown. Used where the failure body carries detail the screen must show next
 * to its cause (the named checks of a data source), not just a message.
 */
async function requestWithBody<T, E>(
  path: string,
  options?: RequestInit,
): Promise<({ ok: true } & T) | ({ ok: false; error: string; httpStatus: number } & Partial<E>)> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  const text = await res.text().catch(() => "");
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {}
  if (!res.ok) {
    const error = typeof body.error === "string" && body.error ? body.error : httpErrorMessage(res.status);
    return { ...(body as Partial<E>), ok: false, error, httpStatus: res.status };
  }
  return { ...(body as T), ok: true };
}

/** A person's own two-factor sign-in (both deployments). */
export interface MyTwoFactor {
  self_hosted: boolean;
  /** The organization (hosted: the team this session acts in) requires it. */
  required: boolean;
  /** This session can only set it up until it has a second factor. */
  held: boolean;
  /** A team they're on (or the organization) requires it, so it can't be turned off. */
  must_keep?: boolean;
  session_has_2fa?: boolean;
  signed_in_with?: "password" | "google" | "github";
  /** What they have set up: Cognito's codes (password sign-in) or CoderHelm's (Google, GitHub). */
  set_up?: "cognito" | "app" | null;
  /** The kind that fits how they signed in. */
  fits?: "cognito" | "app";
}

/** Settings, Sign-in: the two-factor rule (hosted: this team's), and on a self-hosted install who may join. */
export interface SignInSettings {
  self_hosted: boolean;
  is_org?: boolean;
  domains?: string[];
  require_2fa?: boolean;
  require_2fa_since?: string | null;
  pending_invites?: number;
  people?: {
    user_id: string;
    email: string;
    name: string;
    github_login: string;
    /** The best words for this member: name, email, GitHub login, or how they sign in. Never empty. */
    label?: string;
    avatar_url?: string;
    /** When they last signed in or used CoderHelm ("" never). */
    last_active_at?: string;
    role: string;
    two_factor: "cognito" | "app" | null;
    is_self: boolean;
    /** Linked to the team's live Okta (an Okta sign-in reaches this member). */
    okta_linked?: boolean;
    /** Linked to the team's own Microsoft Entra tenant. */
    microsoft_linked?: boolean;
  }[];
  /** How many people on the team have no second factor yet. */
  without_2fa?: number;
  api_keys?: {
    id: string;
    name: string;
    created_by: string;
    created_at?: string;
    /** Made before two-factor sign-in was required (a key never signs in). */
    made_before_rule?: boolean;
    /** Whether the person who made it is still on the team. */
    maker_on_team?: boolean;
    /** The second factor the person who made it has now. */
    maker_two_factor?: "cognito" | "app" | null;
  }[];
  your_session_has_2fa?: boolean;
  /** The team these rules are for (the sign-in page's team tenant link names it). */
  team_id?: string;
  /** Every member must sign in with this team's (self-hosted: the organization's) own provider. */
  require_sso?: SsoProvider | null;
  require_sso_since?: string | null;
  /** Each provider the rule can name: what turning it on needs, who isn't linked, recovery. */
  sso_options?: SsoOption[];
  /** One-time links for members who aren't linked (never their secret). */
  claim_links?: ClaimLink[];
}

export type SsoProvider = "okta" | "microsoft";

export interface SsoOption {
  provider: SsoProvider;
  /** "Okta" or "Microsoft Entra". */
  name: string;
  set_up: boolean;
  enabled: boolean;
  /** Hosted: every email domain of the setup is verified (always true on self-host). */
  domains_verified: boolean;
  /** This session came from this provider and is linked to the caller. */
  session_from_provider: boolean;
  is_owner: boolean;
  /** All of the above: the owner may turn the rule on with this provider. */
  ready: boolean;
  /** Active members not linked to this provider. */
  unlinked: UnlinkedMember[];
  /** What happens when the provider is down, in plain words. */
  recovery: string;
  /** API and knowledge keys whose maker isn't linked to this provider: suspended while it is required. */
  suspended_keys?: { name: string; kind: "api" | "knowledge" }[] | null;
  /** The team's keys couldn't be read: which would be suspended is unknown. */
  keys_unread?: boolean;
}

export interface UnlinkedMember {
  user_id: string;
  email: string;
  name: string;
  github_login?: string;
  avatar_url?: string;
  /** The best words for this member: name, email, GitHub login, or how they sign in. Never empty. */
  label?: string;
  role: string;
}

export interface ClaimLink {
  user_id: string;
  email: string;
  role: string;
  provider: SsoProvider | null;
  expires_at: string | null;
  used: boolean;
  used_at: string | null;
  issued_by: string;
  issued_at: string;
}

/** The team's own Microsoft Entra tenant (`GET /api/sign-in/microsoft`). */
export interface MicrosoftTenantSettings {
  /** An Entra app is there to sign in through: the team's own, or the deployment's. */
  available: boolean;
  /** The team (self-hosted: the organization) has its own Entra app saved. */
  own_app?: boolean;
  redirect_uri: string;
  setup: {
    tenant_id: string;
    domains: string[];
    enabled: boolean;
    tested_at: string | null;
    tested_email: string | null;
    updated_at: string | null;
    updated_by: string | null;
  } | null;
  self_hosted: boolean;
  domains: OktaDomainProof[];
}

/** A team's (self-hosted: the organization's) own Microsoft Entra app, live or draft. Never its secret. */
export interface MicrosoftAppSetup {
  /** A tenant ID, or `organizations` (self-hosted, multi-tenant). */
  tenant: string;
  client_id: string;
  has_secret: boolean;
  /** When a Test sign-in of exactly these values passed, and as whom. */
  tested_at: string | null;
  tested_email: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

/** `GET /api/sign-in/microsoft/app`: the app, its unsaved draft, and the redirect URI to copy into Entra. */
export interface MicrosoftAppSettings {
  redirect_uri: string;
  live: MicrosoftAppSetup | null;
  draft: MicrosoftAppSetup | null;
  /** The install's own app (from its secret) is there as the fallback. */
  deployment_app: boolean;
  /** The team's tenant, when one is set up below. */
  tenant_id: string | null;
  self_hosted: boolean;
}

/** A member's own link to the team's tenant (`GET /api/users/microsoft/link`). */
export interface MicrosoftLinkStatus {
  available: boolean;
  tenant_id: string | null;
  linked: boolean;
  linked_at: string | null;
}

/** A team's (self-hosted: the organization's) Okta sign-in, live or draft. Never its secret. */
export interface OktaSetup {
  issuer: string;
  client_id: string;
  has_secret: boolean;
  domains: string[];
  enabled: boolean;
  /** When a Test sign-in of exactly these values passed, and as whom. */
  tested_at: string | null;
  tested_email: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

/** `GET /api/sign-in/okta`: the setup, its unsaved draft, and the address to copy into Okta. */
export interface OktaSettings {
  callback_url: string;
  sign_in_redirect_uri: string;
  sign_out_redirect_uri: string;
  live: OktaSetup | null;
  draft: OktaSetup | null;
  self_hosted: boolean;
  /** Hosted: each email domain's DNS TXT proof. */
  domains?: OktaDomainProof[];
}

/** A member's own Okta link (`GET /api/users/okta/link`). */
export interface OktaLinkStatus {
  /** This team (self-hosted: the organization) has Okta sign-in on. */
  available: boolean;
  issuer: string | null;
  linked: boolean;
  linked_at: string | null;
  /** This session was signed in with Okta: linking needs another way in. */
  from_okta: boolean;
}

/** Hosted: the TXT record that proves a team owns an email domain, and whether it was seen. */
export interface OktaDomainProof {
  domain: string;
  txt_name: string;
  txt_value: string;
  verified_at: string | null;
  /** Another team already proved this domain. */
  other_team: boolean;
  /** Kept while Okta sign-in is required, but its TXT record is gone (since then). */
  failing_since?: string | null;
  /** When a failing proof is released unless its record is back. */
  release_after?: string | null;
}

/** The sign-in methods that work on this deployment (`GET /auth/methods`, public). */
export interface SignInMethods {
  password: boolean;
  google: boolean;
  github: boolean;
  /** Sign in with Microsoft: the deployment has its own Entra app registration. */
  microsoft?: boolean;
  /** Sign in with Okta: a team (hosted) or the organization (self-hosted) turned it on. */
  okta?: boolean;
  /** Self-hosted: the organization requires single sign-on with this provider (only it shows). */
  sso_required?: SsoProvider | null;
  /**
   * Self-hosted: where the sign-in page's emails come from, so a person can ask IT to allow
   * them. `setup` is the install's own sender (the set-up email), `reset_codes` Amazon
   * Cognito's (reset codes). Null when it couldn't be read.
   */
  senders?: SignInSenders;
}

export interface SignInSenders {
  setup: string | null;
  reset_codes: string | null;
}

/**
 * Forgot-password's answer: `sent`, the same for every email, so it never says whether one has
 * an account or is on the team.
 */
export type ForgotStatus = "sent";

/** A repository's agent file: what CoderHelm learned about it, and when and
 * why it was last written. CoderHelm writes it again by itself after
 * changes to the files it is written from; one saved by hand is only marked
 * out of date. */
export interface AgentFile {
  content: string;
  updated_at?: string | null;
  /** install, manual, push or age. */
  regenerated_reason?: string | null;
  /** What changed before an automatic update ("package.json", "CI"). */
  regenerated_after?: string[];
  edited?: boolean;
  out_of_date?: boolean;
  out_of_date_reasons?: string[];
}

export const api = {
  // Auth
  signInMethods: () => request<SignInMethods>("/auth/methods"),
  me: () =>
    request<{
      user_id: string;
      team_id: string;
      github_login: string | null;
      email: string;
      avatar_url: string;
      /** The name their sign-in gave (Google, Microsoft, Okta or GitHub); null when it gave none. */
      name?: string | null;
      role: string;
      status?: string;
      auth_provider?: string;
      mfa_enabled?: boolean;
      /** Set in a read-only support view. */
      support_view?: { team_id: string; until: number } | null;
      /** The capability keys this person holds (lib/capabilities.ts). */
      capabilities?: string[];
      /** Set when their role is one of the team's custom roles. */
      custom_role?: { id: string; name: string } | null;
      /** The team's switches; `plugins` turns plugins on. */
      flags?: { plugins?: boolean };
      /** An admin of the whole install (the server's PLATFORM_ADMIN_EMAILS). */
      platform_admin?: boolean;
    }>("/api/me"),
  signup: (email: string, password: string) =>
    request<{ status: string; message: string }>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  loginEmail: (email: string, password: string) =>
    request<{ status: string; session?: string; team_id?: string; carry_over?: boolean }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
    ),
  verifyEmail: (email: string, code: string) =>
    request<{ status: string; message: string }>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),
  forgotPassword: (email: string) =>
    request<{ status: ForgotStatus; message: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmReset: (email: string, code: string, new_password: string) =>
    request<{ status: string; message: string }>("/auth/confirm-reset", {
      method: "POST",
      body: JSON.stringify({ email, code, new_password }),
    }),
  /** A sign-in carried over from another CoderHelm: the same email and password, with the
   *  authenticator code of the account there. The password is sent, never stored. */
  loginCarryOverCode: (email: string, password: string, code: string) =>
    request<{ status: string; session?: string; team_id?: string }>("/auth/login/code", {
      method: "POST",
      body: JSON.stringify({ email, password, code }),
    }),
  mfaVerify: (session: string, code: string, email: string) =>
    request<{ status: string; team_id?: string }>("/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ session, code, email }),
    }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),

  // Allowlist
  /** Every team with its runs, cost and members. Platform admin only (403 otherwise). */
  adminTeams: () => request<AdminTeamsReply>("/api/admin/teams"),
  /** Everyone who joined the waitlist before the beta opened, read only. Platform admin only. */
  adminBetaSignups: () => request<BetaSignupsReply>("/api/admin/beta-signups"),

  // Support tickets: the team's own, and the platform admin's queue (403 for anyone else)
  supportTickets: () => request<{ tickets: SupportTicket[] }>("/api/support/tickets"),
  supportTicket: (id: string) => request<SupportDetail>(`/api/support/tickets/${encodeURIComponent(id)}`),
  openSupportTicket: (body: NewSupportTicket) =>
    request<SupportDetail>("/api/support/tickets", { method: "POST", body: JSON.stringify(body) }),
  /** A team admin asks CoderHelm to move the team to its self-hosted install (opens a ticket). */
  requestMove: (body: MoveRequest) =>
    request<SupportDetail>("/api/support/move", { method: "POST", body: JSON.stringify(body) }),
  replySupportTicket: (id: string, body: string, items: SupportItemRef[] = []) =>
    request<SupportDetail>(`/api/support/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: JSON.stringify({ body, items }),
    }),
  /** The filer or a team admin marks the ticket resolved. */
  resolveSupportTicket: (id: string) =>
    request<SupportDetail>(`/api/support/tickets/${encodeURIComponent(id)}/resolve`, { method: "POST", body: "{}" }),
  /** Adds a team member (`user_id`) or copies an address (`email`). Adding yourself is following. */
  addSupportPerson: (id: string, who: SupportPersonRef, admin = false) =>
    request<SupportDetail>(`/api/${admin ? "admin/" : ""}support/tickets/${encodeURIComponent(id)}/participants`, {
      method: "POST",
      body: JSON.stringify(who),
    }),
  /** Takes someone off the ticket. Taking yourself off is unfollowing. */
  removeSupportPerson: (id: string, who: SupportPersonRef, admin = false) =>
    request<SupportDetail>(`/api/${admin ? "admin/" : ""}support/tickets/${encodeURIComponent(id)}/participants/remove`, {
      method: "POST",
      body: JSON.stringify(who),
    }),
  supportBadge: () => request<{ waiting: number; queue_open: number | null }>("/api/support/badge"),
  adminSupportTickets: () =>
    request<{ tickets: SupportTicket[]; support_access?: Record<string, string> }>("/api/admin/support/tickets"),
  adminSupportTicket: (id: string) => request<SupportDetail>(`/api/admin/support/tickets/${encodeURIComponent(id)}`),
  // Support access: the team lets CoderHelm support see its workspace for a while.
  supportAccess: () => request<SupportAccess>("/api/support/access"),
  grantSupportAccess: (body: { hours: number; note?: string; ticket_id?: string }) =>
    request<{ grant: SupportGrant }>("/api/support/access", { method: "POST", body: JSON.stringify(body) }),
  revokeSupportAccess: () => request<{ grant: SupportGrant | null }>("/api/support/access", { method: "DELETE" }),
  /** Platform admins: open a read-only support view of a team that allowed it. */
  startSupportView: (team_id: string, ticket_id?: string) =>
    request<{ team_id: string; team_name: string; until: string; grant_until: string }>("/api/admin/support/view", {
      method: "POST",
      body: JSON.stringify({ team_id, ticket_id }),
    }),
  supportViewStatus: () => request<SupportViewStatus>("/api/support/view"),
  exitSupportView: () => request<{ active: false }>("/api/support/view", { method: "DELETE" }),
  adminReplySupportTicket: (id: string, body: string, status?: SupportStatus) =>
    request<SupportDetail>(`/api/admin/support/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: JSON.stringify({ body, status }),
    }),
  adminSetSupportTicket: (id: string, change: { status?: SupportStatus; priority?: SupportPriority }) =>
    request<SupportDetail>(`/api/admin/support/tickets/${encodeURIComponent(id)}/status`, {
      method: "POST",
      body: JSON.stringify(change),
    }),

  // Health
  getHealth: () => request<HealthCheck>("/api/health"),

  // Failed messages (the team's part of the shared DLQ). Redrive and delete
  // name the message by id; the gateway reads it back and checks the team.
  getDlqMessages: () => request<DlqList>("/api/dlq"),
  redriveDlqMessage: (message_id: string) =>
    request<void>("/api/dlq/redrive", {
      method: "POST",
      body: JSON.stringify({ message_id }),
    }),
  deleteDlqMessage: (message_id: string) =>
    request<void>("/api/dlq/delete", {
      method: "POST",
      body: JSON.stringify({ message_id }),
    }),
  purgeDlq: () => request<void>("/api/dlq/purge", { method: "POST" }),
  /** The whole shared DLQ, every team's and the global jobs'. Platform admin only. */
  adminDlq: () => request<AdminDlqList>("/api/admin/dlq"),
  /** The daily check of recorded model usage against Anthropic's report. Platform admin only. */
  adminUsageCheck: () => request<UsageCheck>("/api/admin/usage-check"),
  adminDlqDelete: (message_id: string) =>
    request<void>("/api/admin/dlq/delete", {
      method: "POST",
      body: JSON.stringify({ message_id }),
    }),

  // Banners
  getBanners: () => request<{ banners: Banner[] }>("/api/banners"),

  // Account
  resetAccount: () => request<void>("/api/account/reset", { method: "POST" }),
  listTeams: () => request<{ teams: TeamInfo[] }>("/api/teams"),
  switchTeam: async (teamId: string) => {
    const team = await request<{ team_id: string }>("/api/teams/switch", {
      method: "POST",
      body: JSON.stringify({ team_id: teamId }),
    });
    sayTeamChanged(team.team_id);
    return team;
  },
  renameTeam: (name: string) =>
    request<{ status: string; name: string }>("/api/teams/rename", {
      method: "PUT",
      body: JSON.stringify({ name }),
    }),

  // Navigator: the team's board, its order rules and CoderHelm's suggestions.
  course: (board?: string, sprint?: string, view: "mine" | "everyone" = "mine", refresh = false) => {
    const q = new URLSearchParams();
    if (board) q.set("board", board);
    if (sprint) q.set("sprint", sprint);
    // Always said: a page load is Mine unless it asked for everyone.
    q.set("view", view);
    if (refresh) q.set("refresh", "1");
    const query = q.toString();
    return request<CourseData>(`/api/navigator${query ? `?${query}` : ""}`);
  },
  courseBoards: () => request<{ boards: BoardChoice[] }>("/api/navigator/boards"),
  courseAddRule: (body: NewRule) => request<CourseRule>("/api/navigator/rules", { method: "POST", body: JSON.stringify(body) }),
  courseRemoveRule: (id: string) => request<void>(`/api/navigator/rules/${encodeURIComponent(id)}`, { method: "DELETE" }),
  courseAccept: (id: string) => request<AcceptResult>(`/api/navigator/suggestions/${encodeURIComponent(id)}/accept`, { method: "POST", body: "{}" }),
  courseDismiss: (id: string) => request<void>(`/api/navigator/suggestions/${encodeURIComponent(id)}/dismiss`, { method: "POST", body: "{}" }),
  /** Not in the first contract: the ticket's owner takes it back from CoderHelm. An older server answers 404. */
  courseGiveBack: (key: string) => request<{ message?: string | null }>(`/api/navigator/items/${encodeURIComponent(key)}/give-back`, { method: "POST", body: "{}" }),
  // Runs
  /**
   * One page of runs, newest first. `q` searches ticket key or number, title,
   * repo, PR number and status; `status` is comma-separated exact statuses;
   * `repo` keeps one repo and `started_by` the runs started one of these
   * ways (comma-separated `RunTriggerKind`s); older backends ignore both.
   * The server reads a bounded number of runs per call, so a filtered page
   * can be short or empty while `next` is still set.
   */
  listRuns: (cursor?: string, filters: { q?: string; status?: string; repo?: string; started_by?: string; where?: string } = {}) =>
    request<{ runs: RunListItem[]; next?: string | null; /** What runs now, by place; the first page only, and older backends leave it out. */ running?: RunningNow | null }>(
      `/api/runs${qs({ cursor, q: filters.q, status: filters.status, repo: filters.repo, started_by: filters.started_by, where: filters.where })}`,
    ),
  /**
   * The command palette's search: a few runs, reviewed PRs, releases and plans
   * matching every word of `q`, for the signed-in team. `types` limits the
   * families (comma-separated). Older backends answer 404.
   */
  search: (q: string, opts: { limit?: number; types?: string } = {}, init?: RequestInit) =>
    request<SearchResults>(`/api/search${qs({ q, limit: opts.limit, types: opts.types })}`, init),
  listJiraEvents: () =>
    request<{ events: JiraEvent[]; total: number }>(
      "/api/integrations/jira/events?limit=20",
    ),
  /** `watching`: the run's page is in front of the person, so CoderHelm sends them no notification about it. */
  getRun: (id: string, watching = false) => request<RunDetail>(`/api/runs/${id}${watching ? "?watching=true" : ""}`),
  getRunOpenspec: (id: string) => request<Openspec>(`/api/runs/${id}/openspec`),
  /** An address for each of a run's UI proof pictures, videos and traces, good for an hour. */
  getUiProofMedia: (id: string) => request<{ head: string; urls: Record<string, string> }>(`/api/runs/${encodeURIComponent(id)}/ui-proof/media`),
  /** Ask for a video of this pull request alone. */
  askUiProofVideo: (id: string) => request<{ asked: boolean }>(`/api/runs/${encodeURIComponent(id)}/ui-proof/video`, { method: "POST" }),
  /** Files the run kept as its outputs (a skill's reports and tables). */
  getRunOutputs: (id: string) => request<{ outputs: RunOutput[] }>(`/api/runs/${id}/outputs`),
  getAgentLog: (id: string) => request<AgentLog>(`/api/runs/${id}/agent-log`),
  retryRun: (id: string) =>
    request<{ status: string }>(`/api/runs/${id}/retry`, { method: "POST" }),
  answerRun: (id: string, answers: { question_id: string; answer: string }[]) =>
    request<AnswerRunResult>(`/api/runs/${id}/answer`, {
      method: "POST",
      body: JSON.stringify({ answers }),
    }),
  /** Tell a run what to do differently (`POST /api/runs/:id/messages`). */
  messageRun: (id: string, text: string) =>
    request<RunSaid>(`/api/runs/${encodeURIComponent(id)}/messages`, {
      method: "POST",
      body: JSON.stringify({ text, source: "page" }),
    }),
  resetRun: (id: string) =>
    request<{ status: string }>(`/api/runs/${id}/reset`, { method: "POST" }),
  reReviewRun: (id: string) =>
    request<{ status: string }>(`/api/runs/${id}/re-review`, {
      method: "POST",
    }),
  cancelRun: (id: string) =>
    request<{ status: string }>(`/api/runs/${id}/cancel`, { method: "POST" }),
  /**
   * Close a run on purpose. Closing a closed run again is fine; a run that is
   * over already comes back `ok: false` with the reason in `message`.
   */
  closeRun: (id: string, body: CloseRunRequest) =>
    requestWithBody<CloseResult, CloseResult>(`/api/runs/${encodeURIComponent(id)}/close`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  /** Close up to 100 runs; one result per run, in the order sent. */
  closeRuns: (ids: string[], body: CloseRunRequest) =>
    request<BulkCloseAnswer>("/api/runs/close", { method: "POST", body: JSON.stringify({ run_ids: ids, ...body }) }),
  /** Undo a close: the run shows as before (or waiting on a person); nothing restarts. */
  /**
   * Close the ticket's earlier pull request a covered run superseded. Only
   * CoderHelm's own pull request is closed (the gateway reads it from GitHub
   * first); anything else comes back `ok: false` with the reason.
   */
  closeSupersededPr: (id: string) =>
    requestWithBody<{ closed?: boolean; message?: string }, { message?: string }>(
      `/api/runs/${encodeURIComponent(id)}/close-superseded`,
      { method: "POST" },
    ),
  reopenRun: (id: string) =>
    requestWithBody<{ status: string; message?: string }, { status?: string; message?: string }>(
      `/api/runs/${encodeURIComponent(id)}/reopen`,
      { method: "POST" },
    ),
  getRunTraces: (id: string) =>
    request<{ traces: PassTrace[] }>(`/api/runs/${id}/traces`),
  /** The run's story in time order, newest last, a page from the newest end. */
  getRunActivity: (id: string, q: { before?: string; limit?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.before) p.set("before", q.before);
    if (q.limit) p.set("limit", String(q.limit));
    const qs = p.toString();
    return request<RunActivityPage>(`/api/runs/${encodeURIComponent(id)}/activity${qs ? `?${qs}` : ""}`);
  },

  // Repos
  listRepos: () => request<{ repos: Repo[] }>("/api/repos"),
  syncRepos: () =>
    request<{ total: number; added: number }>("/api/repos/sync", {
      method: "POST",
    }),
  toggleRepo: (repo: string, enabled: boolean) =>
    request<void>(`/api/repos/${repo}`, {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }),
  /** A repository's public codegen environment (admins). */
  getCodegenEnv: (repo: string) =>
    request<{ repo: string; vars: CodegenVar[] }>(`/api/repos/${repo}/codegen-env`),
  /** Replaces it; the gateway refuses anything that looks like a secret, with the reason. */
  setCodegenEnv: (repo: string, vars: CodegenVar[]) =>
    request<{ repo: string; count: number }>(`/api/repos/${repo}/codegen-env`, {
      method: "PUT",
      body: JSON.stringify({ vars }),
    }),
  setRepoRole: (repo: string, role: string) =>
    request<void>(`/api/repos/${repo}/role`, {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
  deleteRepo: (repo: string) =>
    request<void>(`/api/repos/${repo}`, { method: "DELETE" }),
  /** The repository's staging-only CMS write connection (never its token). */
  getStagingCms: (repo: string) => request<StagingCms>(`/api/repos/${repo}/staging-cms`),
  saveStagingCms: (repo: string, body: StagingCmsInput) =>
    request<StagingCms>(`/api/repos/${repo}/staging-cms`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteStagingCms: (repo: string) =>
    request<StagingCms>(`/api/repos/${repo}/staging-cms`, { method: "DELETE" }),
  /** The repository's preview address template and protection (never its secret). */
  getPreviewAccess: (repo: string) => request<PreviewAccess>(`/api/repos/${repo}/preview-access`),
  savePreviewAccess: (repo: string, body: PreviewAccessInput) =>
    request<PreviewAccess>(`/api/repos/${repo}/preview-access`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deletePreviewAccess: (repo: string) =>
    request<PreviewAccess>(`/api/repos/${repo}/preview-access`, { method: "DELETE" }),

  // Stats
  getStats: () => request<{ month: Stats; all_time: Stats }>("/api/stats"),
  getStatsHistory: () =>
    request<{ months: MonthStats[] }>("/api/stats/history"),
  /** The stop judge's decisions: unnecessary stops and nuisance blocks over 7, 30 or 90 days. */
  getDecisions: (days: 7 | 30 | 90) => request<DecisionsAnalytics>(`/api/analytics/decisions?days=${days}`),
  /** Every confirmed-wrong decision as a replay case (names as written: scrub before committing one). */
  exportDecisions: (days: 7 | 30 | 90) => request<{ cases: unknown[] }>(`/api/analytics/decisions/export?days=${days}`),
  /** The analytics page: one period (7, 30 or 90 days, or this month so far) and the one before it. */
  getAnalytics: (period: AnalyticsPeriod, repo?: string) =>
    request<Analytics>(
      `/api/analytics?${analyticsQuery(period, repo)}`,
    ),

  /** What a merged pull request took, with failed and closed attempts counted in. */
  getMergedPrCost: (period: AnalyticsPeriod, repo?: string) => request<MergedPrCost>(`/api/analytics/merged-prs?${analyticsQuery(period, repo)}`),
  /** The same as a CSV file, one row for each pull request and each run that opened none. */
  downloadMergedPrCost: async (period: AnalyticsPeriod, repo?: string) => {
    const res = await fetch(`${apiBase()}/api/analytics/merged-prs.csv?${analyticsQuery(period, repo)}`, { credentials: "include", cache: "no-store" });
    if (!res.ok) throw new ApiError(httpErrorMessage(res.status), res.status);
    return res.text();
  },

  // Learning: what CoderHelm learned from outcomes and what it changed because of them.
  /** The Learning page: rewards, finding categories, behavior changes, exemplars and variants. */
  getLearning: (days: number, repo?: string) =>
    request<Learning>(`/api/learning?days=${days}${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`),
  /** Each learning loop's last signal and its count over the last week; `red` when one that should have learned did not. */
  getLearningHealth: () => request<LearningHealth>("/api/learning/health"),
  /** Pin one variant for an agent (admin), or `null` to let results choose again. */
  pinVariant: (agent: string, arm: string | null) =>
    request<{ ok: boolean }>("/api/learning/pin", { method: "POST", body: JSON.stringify({ agent, arm }) }),
  /** The strategy board: every agent's strategies, their budget factors, how much of their work was kept and the tokens it used, and the "What it's trying now" view. */
  getStrategies: () => request<StrategyBoard>("/api/learning/strategies"),
  /** Retire a strategy (admin); the allocator stops picking it. */
  retireStrategy: (agent: string, strategy: string) =>
    request<{ retired: boolean }>("/api/learning/strategies/retire", { method: "POST", body: JSON.stringify({ agent, strategy }) }),
  /** Bring a retired strategy back (admin). */
  restoreStrategy: (agent: string, strategy: string) =>
    request<{ restored: boolean }>("/api/learning/strategies/restore", { method: "POST", body: JSON.stringify({ agent, strategy }) }),
  /** Lift the hold the independent check put on every budget factor (admin). */
  /** The independent judge's setting (admin). */
  setJudge: (body: { enabled?: boolean; daily_tokens?: number }) =>
    request<{ enabled: boolean }>("/api/settings/judge", { method: "PUT", body: JSON.stringify(body) }),
  /** Second readings (admin): off by default, with a daily token cap. */
  setSecondReading: (body: { enabled?: boolean; daily_tokens?: number }) =>
    request<{ enabled: boolean; daily_tokens: number }>("/api/settings/second-reading", { method: "PUT", body: JSON.stringify(body) }),
  /** The two attempts switch (admin): off always wins. */
  setTwoAttempts: (off: boolean) =>
    request<{ off: boolean }>("/api/settings/two-attempts", { method: "PUT", body: JSON.stringify({ off }) }),
  unfreezeBudgets: () => request<{ unfrozen: boolean }>("/api/learning/strategies/unfreeze", { method: "POST" }),
  /** Turn one behavior change off (admin). */
  revertChange: (id: string) =>
    request<{ reverted: number }>("/api/learning/revert", { method: "POST", body: JSON.stringify({ id }) }),
  /** Turn every active behavior change off for one repository (admin). */
  revertRepo: (repo: string) =>
    request<{ reverted: number }>("/api/learning/revert", { method: "POST", body: JSON.stringify({ repo }) }),
  /** Turn a reverted change back on (admin). */
  restoreChange: (id: string) =>
    request<{ ok: boolean }>("/api/learning/restore", { method: "POST", body: JSON.stringify({ id }) }),
  /** The team's signal weights (admin); `{}` goes back to the defaults. */
  putRewardWeights: (weights: Record<string, number>) =>
    request<{ weights: Record<string, number> }>("/api/learning/weights", { method: "PUT", body: JSON.stringify({ weights }) }),
  /** What became of the pull requests CoderHelm opened, per team and per repository. `months` 0 is all time. */
  getScorecard: (months: number, repo?: string) =>
    request<Scorecard>(`/api/learning/scorecard?months=${months}${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`),
  /** The coding agent's lessons with their evidence, and each repository's guide pull request. */
  getOutcomeLessons: (repo?: string) =>
    request<OutcomeLessons>(`/api/learning/lessons${repo ? `?repo=${encodeURIComponent(repo)}` : ""}`),
  /** What each reviewer repeatedly asks for on CoderHelm's pull requests. */
  getReviewerAsks: () => request<ReviewerAsks>("/api/learning/reviewers"),
  /** Whether CoderHelm may open guide pull requests: for the team, and per repository set apart. */
  getGuideSetting: () => request<GuideSetting>("/api/settings/guide-prs"),
  /** Save it (admin). The whole setting is sent. */
  putGuideSetting: (setting: { enabled: boolean; repos: Record<string, boolean> }) =>
    request<GuideSetting>("/api/settings/guide-prs", { method: "PUT", body: JSON.stringify(setting) }),
  /** Forget one ask, or everything kept about a reviewer (admin). */
  forgetReviewer: (login: string, id?: string) =>
    request<{ forgotten: number }>("/api/learning/reviewers/forget", { method: "POST", body: JSON.stringify(id ? { login, id } : { login }) }),

  // GitHub App installation
  getInstallationStatus: () =>
    request<{ status: string; github_org?: string; installation_id?: number }>(
      "/api/github/installation-status",
    ),
  /** What GitHub just sent back for an account this team doesn't use. */
  githubTeamChoice: () => request<GithubTeamChoice>("/api/github/team-choice"),
  /** Makes the team the choice is for, with this person alone in it, and connects its account. Once. */
  createGithubTeam: () => request<{ team_id: string; org: string }>("/api/github/team-choice", { method: "POST" }),
  linkGithubInstallation: (installation_id: number) =>
    request<{
      status?: string;
      error?: string;
      github_org?: string;
      installation_id?: number;
      repos_synced?: number;
      /** `github_auth_required`: the installation isn't linked yet. Only a
       * GitHub sign-in at `auth_url` links it, once GitHub confirms the
       * person can access it. */
      code?: string;
      auth_url?: string;
    }>("/api/github/link-installation", {
      method: "POST",
      body: JSON.stringify({ installation_id }),
    }),

  // Rules (guardrails)
  getGlobalRules: () => request<{ rules: string[] }>("/api/rules/global"),
  updateGlobalRules: (rules: string[]) =>
    request<void>("/api/rules/global", {
      method: "PUT",
      body: JSON.stringify({ rules }),
    }),
  getRepoRules: (repo: string) =>
    request<{ rules: string[] }>(`/api/rules/repo/${repo}`),
  updateRepoRules: (repo: string, rules: string[]) =>
    request<void>(`/api/rules/repo/${repo}`, {
      method: "PUT",
      body: JSON.stringify({ rules }),
    }),

  // Voice
  getGlobalVoice: () => request<{ content: string }>("/api/voice/global"),
  updateGlobalVoice: (content: string) =>
    request<void>("/api/voice/global", {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  getRepoVoice: (repo: string) =>
    request<{ content: string }>(`/api/voice/repo/${repo}`),
  updateRepoVoice: (repo: string, content: string) =>
    request<void>(`/api/voice/repo/${repo}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),

  // Agents
  getGlobalAgents: () => request<{ content: string }>("/api/agents/global"),
  getRepoAgents: (repo: string) =>
    request<AgentFile>(`/api/agents/repo/${repo}`),
  updateRepoAgents: (repo: string, content: string) =>
    request<void>(`/api/agents/repo/${repo}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),

  // Instructions
  getGlobalInstructions: () =>
    request<{ content: string }>("/api/instructions/global"),
  updateGlobalInstructions: (content: string) =>
    request<void>("/api/instructions/global", {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  getRepoInstructions: (repo: string) =>
    request<{ content: string }>(`/api/instructions/repo/${repo}`),
  updateRepoInstructions: (repo: string, content: string) =>
    request<void>(`/api/instructions/repo/${repo}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),

  // Rules people stated (Chat, apps, review comments), kept with the instructions
  listTeamRules: () => request<{ rules: TeamRule[] }>("/api/team-rules"),
  addTeamRules: (rules: { text: string; repos: string[] }[], source: { kind: TeamRuleSourceKind; place?: string; link?: string }) =>
    request<{ added: TeamRule[]; already: TeamRule[] }>("/api/team-rules", {
      method: "POST",
      body: JSON.stringify({ rules, source }),
    }),
  updateTeamRule: (id: string, change: { text?: string; repos?: string[]; status?: "kept" }) =>
    request<{ rule: TeamRule }>(`/api/team-rules/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(change),
    }),
  removeTeamRule: (id: string) =>
    request<{ removed: string }>(`/api/team-rules/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Regenerate (re-run onboard for a repo)
  regenerateRepo: (repo: string) =>
    request<{ status: string }>(`/api/repos/${repo}/regenerate`, {
      method: "POST",
    }),

  // Notifications
  getNotifications: () => request<NotificationPrefs>("/api/notifications"),
  updateNotifications: (prefs: NotificationPrefs) =>
    request<void>("/api/notifications", {
      method: "PUT",
      body: JSON.stringify(prefs),
    }),

  // Jira integration
  getJiraCheck: () => request<JiraCheck>("/api/integrations/jira/check"),
  generateJiraSecret: () =>
    request<{ token: string; webhook_secret: string }>(
      "/api/integrations/jira/secret",
      { method: "POST" },
    ),
  deleteJiraSecret: () =>
    request<void>("/api/integrations/jira/secret", { method: "DELETE" }),
  deleteJiraIntegration: () =>
    request<void>("/api/integrations/jira/check", { method: "DELETE" }),
  getJiraConfig: () => request<JiraConfig>("/api/integrations/jira/config"),
  /** Whether the team's Jira site runs an older CoderHelm app: `behind` is null when it is current or nothing is known. */
  getJiraAppStatus: () => request<{ behind: JiraAppUpdate | null }>("/api/integrations/jira/app"),
  updateJiraConfig: (body: Partial<JiraConfig>) =>
    request<void>("/api/integrations/jira/config", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  fetchJiraProjects: () =>
    request<{ projects: JiraProject[] }>(
      "/api/integrations/jira/projects/fetch",
    ),
  updateJiraProjects: (projects: JiraProject[]) =>
    request<void>("/api/integrations/jira/projects", {
      method: "PUT",
      body: JSON.stringify({ projects }),
    }),

  // Usage
  getUsage: () => request<UsageInfo>("/api/usage"),
  /** One period of "Where tokens went": `today`, `week` or a month (`2026-11`). `since` is the viewer's own midnight the period starts at. */
  getUsageSpend: (period: string, since?: string) =>
    request<UsageSpend>(`/api/usage/spend?${new URLSearchParams({ period, ...(since ? { since } : {}) }).toString()}`),
  /** Sets (or with null clears) a feature's daily limit, or resumes a paused feature for the day. */
  updateUsageWatch: (body: { feature: string; ceiling_usd: number | null } | { feature: string; resume: true }) =>
    request<void>("/api/usage/watch", { method: "PUT", body: JSON.stringify(body) }),
  /** The Token limit page's daily limits: the team's, each feature's, the features turned off, and today's use against each. */
  getDailyLimits: () => request<DailyLimits>("/api/usage/daily-limits"),
  /** Saves every daily limit together; answers with them as saved. */
  updateDailyLimits: (body: DailyLimitsInput) => request<DailyLimits>("/api/usage/daily-limits", { method: "PUT", body: JSON.stringify(body) }),

  // Token limits: three monthly limits, each optional.
  getBudget: () => request<BudgetInfo>("/api/settings/budget"),
  /** Saves the limits it is given: the three monthly ones together, the ones on a single run each on its own. */
  updateBudget: (limits: (TokenLimitsInput & RunLimitsInput) | RunLimitsInput) =>
    request<void>("/api/settings/budget", {
      method: "PUT",
      body: JSON.stringify(limits),
    }),

  // Model Provider
  getModelProvider: () =>
    request<ModelProviderConfig>("/api/settings/model-provider"),
  updateModelProvider: (config: {
    api_key?: string;
    primary_model: string;
    heavy_model: string;
    /** The planning model; "" for the default (the best model the key allows). */
    plan_model?: string;
  }) =>
    request<{ status: string; provider: string; warnings?: KeyWarning[] }>(
      "/api/settings/model-provider",
      { method: "PUT", body: JSON.stringify(config) },
    ),
  deleteModelProvider: () =>
    request<void>("/api/settings/model-provider", { method: "DELETE" }),

  // Workflow
  getWorkflowSettings: () =>
    request<WorkflowSettings>("/api/settings/workflow"),
  updateWorkflowSettings: (settings: WorkflowSettings) =>
    request<void>("/api/settings/workflow", {
      method: "PUT",
      body: JSON.stringify(settings),
    }),

  // Git conventions: branch, commit and PR title templates
  getGitConventions: () =>
    request<GitConventions>("/api/settings/git-conventions"),
  updateGitConventions: (templates: GitConventionTemplates) =>
    requestWithBody<GitConventions, { field: keyof GitConventionTemplates }>("/api/settings/git-conventions", {
      method: "PUT",
      body: JSON.stringify(templates),
    }),

  // Plans
  listPlans: (cursor?: string) =>
    request<{ plans: Plan[]; next_cursor?: string | null }>(
      // The cursor is a sort key like "PLAN#01…": unencoded, "#" starts a URL fragment.
      `/api/plans${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  planChat: (messages: { role: string; content: string }[]) =>
    request<{ content: string; mcp_servers?: string[] }>("/api/plans/chat", {
      method: "POST",
      body: JSON.stringify({ messages }),
    }),
  /** A thumbs up or down on one plan chat answer; the first rating of an answer counts. */
  ratePlanChatAnswer: (body: { chat_id: string; message_id: string; rating: "up" | "down" }) =>
    request<{ recorded: boolean; counted?: boolean }>("/api/plans/chat/rating", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createPlan: (body: {
    title: string;
    description?: string;
    repo?: string;
    destination?: "github" | "jira";
    tasks?: Partial<Task>[];
    mcp_servers?: string[];
    /** The plan chat it was made in. */
    chat_id?: string;
  }) =>
    request<{ plan_id: string }>("/api/plans", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getPlan: (planId: string) =>
    request<FullPlan>(`/api/plans/${planId}`),
  updatePlan: (
    planId: string,
    body: Partial<{
      title: string;
      description: string;
      status: string;
      destination: string;
    }>,
  ) =>
    request<void>(`/api/plans/${planId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deletePlan: (planId: string) =>
    request<void>(`/api/plans/${planId}`, { method: "DELETE" }),
  addTask: (planId: string, body: Partial<Task>) =>
    request<{ task_id: string }>(`/api/plans/${planId}/tasks`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateTask: (planId: string, taskId: string, body: Partial<Task>) =>
    request<void>(`/api/plans/${planId}/tasks/${taskId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteTask: (planId: string, taskId: string) =>
    request<void>(`/api/plans/${planId}/tasks/${taskId}`, { method: "DELETE" }),
  approveTask: (planId: string, taskId: string) =>
    request<void>(`/api/plans/${planId}/tasks/${taskId}/approve`, {
      method: "POST",
    }),
  rejectTask: (planId: string, taskId: string) =>
    request<void>(`/api/plans/${planId}/tasks/${taskId}/reject`, {
      method: "POST",
    }),
  forceRunTask: (planId: string, taskId: string) =>
    request<{ status: string }>(
      `/api/plans/${planId}/tasks/${taskId}/force-run`,
      { method: "POST" },
    ),
  executePlan: (planId: string) =>
    request<{ status: string; tasks_queued: number }>(
      `/api/plans/${planId}/execute`,
      { method: "POST" },
    ),
  approveAllAndExecute: (planId: string) =>
    request<{ status: string; tasks_queued: number }>(
      `/api/plans/${planId}/approve-and-execute`,
      { method: "POST" },
    ),
  generatePlanOpenspec: (planId: string) =>
    request<{ files: string[] }>(`/api/plans/${planId}/openspec/generate`, {
      method: "POST",
    }),
  getPlanOpenspec: (planId: string) =>
    request<{ proposal: string; design: string; tasks: string; spec: string }>(
      `/api/plans/${planId}/openspec`,
    ),

  // Plan Templates
  listTemplates: (params?: { limit?: number; cursor?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const q = qs.toString();
    return request<{ templates: Template[]; next_cursor?: string }>(
      `/api/plans/templates${q ? `?${q}` : ""}`,
    );
  },
  createTemplate: (body: {
    title: string;
    description?: string;
    category?: string;
    tags?: string[];
    task_templates?: TaskTemplate[];
  }) =>
    request<{ template_id: string }>("/api/plans/templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createTemplateFromPlan: (
    planId: string,
    body: {
      title?: string;
      description?: string;
      category?: string;
      tags?: string[];
    },
  ) =>
    request<{ template_id: string }>(
      `/api/plans/templates/from-plan/${planId}`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  getTemplate: (templateId: string) =>
    request<Template>(`/api/plans/templates/${templateId}`),
  deleteTemplate: (templateId: string) =>
    request<void>(`/api/plans/templates/${templateId}`, { method: "DELETE" }),
  useTemplate: (
    templateId: string,
    body: {
      title?: string;
      description?: string;
      repo?: string;
      destination?: string;
    },
  ) =>
    request<{ plan_id: string }>(`/api/plans/templates/${templateId}/use`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Infrastructure
  getInfrastructure: () => request<InfraAnalysis>("/api/infrastructure"),
  refreshInfrastructure: () =>
    request<{ status: string }>("/api/infrastructure/refresh", {
      method: "POST",
    }),
  getRepoInfrastructure: (repo: string) =>
    request<InfraAnalysis>(`/api/infrastructure/repo/${repo}`),
  refreshRepoInfrastructure: (repo: string) =>
    request<{ status: string }>(`/api/infrastructure/repo/${repo}/refresh`, {
      method: "POST",
    }),

  // User management
  listUsers: () => request<{ users: TeamUser[] }>("/api/users"),
  inviteUser: (email: string, role?: string) =>
    request<{ status: string; user_id: string }>("/api/users/invite", {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),
  updateUserRole: (userId: string, role: string) =>
    request<{ status: string }>(
      `/api/users/${encodeURIComponent(userId)}/role`,
      { method: "PUT", body: JSON.stringify({ role }) },
    ),
  removeUser: (userId: string) =>
    request<{ status: string }>(`/api/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    }),
  resendInvite: (userId: string) =>
    request<{ status: string }>(
      `/api/users/${encodeURIComponent(userId)}/resend`,
      { method: "POST" },
    ),
  changePassword: (current_password: string, new_password: string) =>
    request<{ status: string }>("/api/users/password", {
      method: "PUT",
      body: JSON.stringify({ current_password, new_password }),
    }),
  mfaSetup: (password: string) =>
    request<{ secret: string; qr_uri: string; session: string }>(
      "/api/users/mfa/setup",
      { method: "POST", body: JSON.stringify({ password }) },
    ),
  mfaVerifySetup: (password: string, code: string, session: string) =>
    request<{ status: string }>("/api/users/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ password, code, session }),
    }),
  mfaDisable: () =>
    request<{ status: string }>("/api/users/mfa", { method: "DELETE" }),
  // Two-factor sign-in (both deployments); on a self-hosted install, who may join too.
  myTwoFactor: () => request<MyTwoFactor>("/api/users/2fa"),
  appTwoFactorSetup: () =>
    request<{ secret: string; qr_uri: string }>("/api/users/2fa/app/setup", { method: "POST" }),
  appTwoFactorVerify: (code: string) =>
    request<{ status: string }>("/api/users/2fa/app/verify", { method: "POST", body: JSON.stringify({ code }) }),
  appTwoFactorDisable: (code: string) =>
    request<{ status: string }>("/api/users/2fa/app", { method: "DELETE", body: JSON.stringify({ code }) }),
  replaceTwoFactorStart: (code: string, password?: string) =>
    request<{ secret: string; qr_uri: string; expires_in: number }>("/api/users/2fa/replace/start", {
      method: "POST",
      body: JSON.stringify(password ? { code, password } : { code }),
    }),
  replaceTwoFactorVerify: (code: string) =>
    request<{ status: string }>("/api/users/2fa/replace/verify", { method: "POST", body: JSON.stringify({ code }) }),
  verifySecondStep: (code: string) =>
    request<{ status: string; team_id: string }>("/auth/2fa/verify", { method: "POST", body: JSON.stringify({ code }) }),
  signInSettings: () => request<SignInSettings>("/api/sign-in"),
  /** `require_sso`: a provider's slug turns it on, "" turns it off. */
  updateSignInSettings: (body: { domains?: string[]; require_2fa?: boolean; require_sso?: SsoProvider | ""; acknowledge_unlinked?: boolean }) =>
    request<{
      domains: string[];
      require_2fa: boolean;
      require_2fa_since: string | null;
      notified?: number;
      require_sso?: SsoProvider | null;
      require_sso_since?: string | null;
    }>("/api/sign-in", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  oktaSettings: () => request<OktaSettings>("/api/sign-in/okta"),
  /** Saves the values as a draft and answers the Test sign-in link (nothing changes for anyone signing in). */
  oktaTest: (body: { issuer: string; client_id: string; client_secret?: string; domains: string[] }) =>
    request<{ test_url: string; draft: OktaSetup }>("/api/sign-in/okta/test", { method: "POST", body: JSON.stringify(body) }),
  /** The tested draft becomes the live setup. */
  /** Owner only. Names the draft being saved, so a draft changed since it was shown is refused. */
  oktaSave: (enabled: boolean, draft: { issuer: string; client_id: string; updated_at: string | null }) =>
    request<OktaSettings>("/api/sign-in/okta/save", { method: "POST", body: JSON.stringify({ enabled, ...draft }) }),
  /** Hosted: reads each domain's TXT record and records the ones that show this team's value. */
  oktaVerifyDomains: () => request<OktaSettings>("/api/sign-in/okta/domains/verify", { method: "POST" }),
  oktaReleaseDomain: (domain: string) =>
    request<OktaSettings>(`/api/sign-in/okta/domains/${encodeURIComponent(domain)}`, { method: "DELETE" }),
  oktaLinkStatus: () => request<OktaLinkStatus>("/api/users/okta/link"),
  oktaLinkStart: () => request<{ url: string }>("/api/users/okta/link", { method: "POST" }),
  oktaUnlink: () => request<{ linked: boolean }>("/api/users/okta/link", { method: "DELETE" }),
  oktaToggle: (enabled: boolean) =>
    request<OktaSettings>("/api/sign-in/okta", { method: "PUT", body: JSON.stringify({ enabled }) }),
  oktaRemove: () => request<OktaSettings>("/api/sign-in/okta", { method: "DELETE" }),
  oktaDiscardDraft: () => request<OktaSettings>("/api/sign-in/okta/draft", { method: "DELETE" }),
  microsoftTenant: () => request<MicrosoftTenantSettings>("/api/sign-in/microsoft"),
  microsoftTenantSave: (tenantId: string, domains: string[]) =>
    request<MicrosoftTenantSettings>("/api/sign-in/microsoft", { method: "PUT", body: JSON.stringify({ tenant_id: tenantId, domains }) }),
  microsoftTenantTest: () => request<{ test_url: string }>("/api/sign-in/microsoft/test", { method: "POST" }),
  microsoftTenantEnabled: (enabled: boolean) =>
    request<MicrosoftTenantSettings>("/api/sign-in/microsoft/enabled", { method: "PUT", body: JSON.stringify({ enabled }) }),
  microsoftTenantRemove: () => request<MicrosoftTenantSettings>("/api/sign-in/microsoft", { method: "DELETE" }),
  microsoftApp: () => request<MicrosoftAppSettings>("/api/sign-in/microsoft/app"),
  /** Saves the values as a draft (the secret sealed on the server) and answers the Test sign-in link. */
  /** `with_tenant`: the page's one tenant field changed the team's tenant too: write it to both. */
  microsoftAppTest: (body: { tenant: string; client_id: string; client_secret?: string; with_tenant?: boolean }) =>
    request<{ test_url: string; draft: MicrosoftAppSetup }>("/api/sign-in/microsoft/app/test", { method: "POST", body: JSON.stringify(body) }),
  /** Owner only, after their own Test sign-in within the hour. Names the draft being saved. */
  microsoftAppSave: (draft: { tenant: string; client_id: string; updated_at: string | null }) =>
    request<MicrosoftAppSettings>("/api/sign-in/microsoft/app/save", { method: "POST", body: JSON.stringify(draft) }),
  microsoftAppRemove: () => request<MicrosoftAppSettings>("/api/sign-in/microsoft/app", { method: "DELETE" }),
  microsoftAppDiscardDraft: () => request<MicrosoftAppSettings>("/api/sign-in/microsoft/app/draft", { method: "DELETE" }),
  microsoftLinkStatus: () => request<MicrosoftLinkStatus>("/api/users/microsoft/link"),
  microsoftLinkStart: () => request<{ url: string }>("/api/users/microsoft/link", { method: "POST" }),
  microsoftUnlink: () => request<{ linked: boolean }>("/api/users/microsoft/link", { method: "DELETE" }),
  /** A one-time link for one unlinked member; the URL is shown once. */
  issueClaimLink: (userId: string) =>
    request<{ url: string; expires_at: string; claim: ClaimLink | null }>("/api/sign-in/claims", { method: "POST", body: JSON.stringify({ user_id: userId }) }),
  revokeClaimLink: (userId: string) => request<{ revoked: boolean }>(`/api/sign-in/claims/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  resetTwoFactor: (userId: string, verifiedHow: string) =>
    request<{ status: string }>(`/api/users/${encodeURIComponent(userId)}/2fa/reset`, {
      method: "POST",
      body: JSON.stringify({ verified_how: verifiedHow }),
    }),

  // AWS Connections (Log Analyzer)
  // Alert routes: SNS topic → repo, turning alerts into pull requests
  listAlertRoutes: () =>
    request<{ endpoint_path: string; routes: AlertRoute[] }>(
      "/api/alert-routes",
    ),
  saveAlertRoute: (route: Omit<AlertRoute, "updated_at" | "webhooks"> & ChannelsInput) =>
    request<{ ok: boolean }>("/api/alert-routes", {
      method: "PUT",
      body: JSON.stringify(route),
    }),
  getAlertBudget: () => request<AlertBudget>("/api/alert-budget"),
  saveAlertBudget: (daily_tokens: number) =>
    request<{ ok: boolean }>("/api/alert-budget", {
      method: "PUT",
      body: JSON.stringify({ daily_tokens }),
    }),
  listTopicAlarms: (topic_arn: string) =>
    request<{ alarms: TopicAlarm[]; messages?: string[]; error?: string }>(
      `/api/alert-routes/alarms?topic_arn=${encodeURIComponent(topic_arn)}`,
    ),
  /** The repo a rule for these alarms should fix in, from what the alarms watch. */
  resolveAlertRepo: (topic_arn: string, alarms: string[]) =>
    request<RepoResolution>("/api/alert-routes/resolve-repo", {
      method: "POST",
      body: JSON.stringify({ topic_arn, alarms }),
    }),
  deleteAlertRoute: (topic_arn: string) =>
    request<void>(
      `/api/alert-routes?topic_arn=${encodeURIComponent(topic_arn)}`,
      { method: "DELETE" },
    ),
  getAlertNotify: () => request<AlertNotifySettings>("/api/alert-notify"),
  /** Left out, `kinds` keeps what the channel takes. */
  saveAlertNotify: (s: { enabled: boolean; kinds?: NotifyKind[] } & ChannelsInput) =>
    request<{ ok: boolean }>("/api/alert-notify", {
      method: "PUT",
      body: JSON.stringify(s),
    }),
  /** The team channel for updates and requests for a person. */
  getUpdatesNotify: () => request<AlertNotifySettings>("/api/updates-notify"),
  saveUpdatesNotify: (s: { enabled: boolean; kinds?: NotifyKind[] } & ChannelsInput) =>
    request<{ ok: boolean }>("/api/updates-notify", {
      method: "PUT",
      body: JSON.stringify(s),
    }),
  /** Post a sample message to one channel: a URL being typed, or the destination's saved one. */
  testNotify: (t: NotifyDestination & { channel: ChatChannel; url?: string }) =>
    request<{ ok: boolean; error?: string }>("/api/notify/test", {
      method: "POST",
      body: JSON.stringify(t),
    }),
  listAlerts: (after?: string) =>
    request<{ alerts: AlertEvent[]; next?: string | null }>(
      `/api/alerts${after ? `?after=${encodeURIComponent(after)}` : ""}`,
    ),
  getAlert: (id: string) =>
    request<AlertEventDetail>(`/api/alerts/event?id=${encodeURIComponent(id)}`),
  listAwsConnections: () =>
    request<{ connections: AwsConnection[] }>("/api/aws-connections"),
  createAwsConnection: (role_arn: string, region?: string) =>
    request<{
      connection_id?: string;
      external_id?: string;
      status?: string;
      error?: string;
      message?: string;
    }>("/api/aws-connections", {
      method: "POST",
      body: JSON.stringify({ role_arn, region }),
    }),
  getRecNotify: () =>
    request<{
      /** The mode in effect: never saved reads as "team" (the alerts channel). */
      notify_mode: "team" | "custom" | "off";
      /** Whether a person saved it (older servers leave it out). */
      saved?: boolean;
      webhooks: WebhooksView;
    }>("/api/recommendations/notify"),
  saveRecNotify: (
    notify_mode: "team" | "custom" | "off",
    channels: ChannelsInput,
  ) =>
    request<{ ok: boolean }>("/api/recommendations/notify", {
      method: "PUT",
      body: JSON.stringify({ notify_mode, ...channels }),
    }),
  updateAwsConnection: (
    id: string,
    body: Partial<{ role_arn: string; region: string; log_groups: string[] }>,
  ) =>
    request<{ status: string }>(`/api/aws-connections/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteAwsConnection: (id: string) =>
    request<{ status: string }>(`/api/aws-connections/${id}`, {
      method: "DELETE",
    }),
  testAwsConnection: (id: string) =>
    request<{ status: string; message: string }>(
      `/api/aws-connections/${id}/test`,
      { method: "POST" },
    ),
  discoverLogGroups: (id: string) =>
    request<{ log_groups: LogGroup[] }>(
      `/api/aws-connections/${id}/log-groups`,
    ),
  getCfnUrl: () => request<AwsRoleSetup>("/api/aws-connections/cfn-url"),
  /** The role template built into this install's release, with its account filled in. */
  downloadAwsTemplate: async (which: "role" | "update" = "role") => {
    const res = await fetch(`${apiBase()}/api/aws-connections/template?which=${which}`, { credentials: "include", cache: "no-store" });
    if (!res.ok) throw new ApiError(httpErrorMessage(res.status), res.status);
    return res.text();
  },

  // Recommendations
  listRecommendations: (params?: { status?: string; severity?: string }) =>
    request<{ recommendations: Recommendation[] }>(
      `/api/recommendations${params ? `?${new URLSearchParams(params as Record<string, string>)}` : ""}`,
    ),
  createPlanFromRecommendation: (id: string) =>
    request<{ plan_id: string; status: string }>(
      `/api/recommendations/${id}/plan`,
      { method: "POST" },
    ),
  dismissRecommendation: (id: string) =>
    request<{ status: string }>(`/api/recommendations/${id}/dismiss`, {
      method: "POST",
    }),

  // Logs: the log analyzer's findings and the fix runs started from them
  listLogFindings: () => request<LogFindingsList>("/api/log-findings"),
  logFindingSamples: (id: string) =>
    request<{ samples: LogSample[]; error?: string }>(`/api/log-findings/${encodeURIComponent(id)}/samples`),
  /** Start a fix run. `repo` empty: the repo mapped to the finding's log group. */
  createLogFix: (id: string, body: { repo?: string; remember?: boolean; where?: string }) =>
    request<{ status: string; ticket_id: string; repo: string }>(`/api/log-findings/${encodeURIComponent(id)}/fix`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  /** Which repo the finding's code lives in: saved, or worked out from the evidence. */
  getLogFindingRepo: (id: string, refresh = false) =>
    request<RepoResolution>(`/api/log-findings/${encodeURIComponent(id)}/repo${refresh ? "?refresh=1" : ""}`),
  setLogFindingStatus: (id: string, action: "ignore" | "acknowledge" | "reopen") =>
    request<{ ok: boolean }>(`/api/log-findings/${encodeURIComponent(id)}/${action}`, { method: "POST", body: "{}" }),
  getLogAutofix: () => request<LogAutofixState>("/api/log-findings/autofix"),
  saveLogAutofix: (autofix: LogAutofix) =>
    request<{ ok: boolean; autofix: LogAutofix }>("/api/log-findings/autofix", {
      method: "PUT",
      body: JSON.stringify(autofix),
    }),

  // Plugins
  getPluginCatalog: () =>
    request<{ plugins: PluginDef[] }>("/api/plugins/catalog"),
  listEnabledPlugins: () =>
    request<{ plugins: EnabledPlugin[] }>("/api/plugins"),
  enablePlugin: (id: string) =>
    request<{ status: string; plugin_id: string }>(
      `/api/plugins/${id}/enable`,
      { method: "POST" },
    ),
  disablePlugin: (id: string) =>
    request<{ status: string; plugin_id: string }>(`/api/plugins/${id}`, {
      method: "DELETE",
    }),
  updatePluginCredentials: (id: string, credentials: Record<string, string>) =>
    request<{ status: string; error?: string }>(
      `/api/plugins/${id}/credentials`,
      { method: "PUT", body: JSON.stringify({ credentials }) },
    ),
  updatePluginPrompt: (id: string, custom_prompt: string) =>
    request<{ status: string; error?: string }>(`/api/plugins/${id}/prompt`, {
      method: "PUT",
      body: JSON.stringify({ custom_prompt }),
    }),
  testPluginConnection: (id: string) =>
    request<{ status: string; tool_count?: number; message?: string }>(
      `/api/plugins/${id}/test`,
      { method: "POST" },
    ),

  // Memory
  listMemories: (
    repo: string,
    page = 1,
    pageSize = 50,
    search?: string,
    memoryType?: string,
    filters: MemoryFilters = {},
  ) => {
    const params = new URLSearchParams({
      repo,
      page: String(page),
      page_size: String(pageSize),
    });
    if (search) params.set("search", search);
    if (memoryType) params.set("memory_type", memoryType);
    if (filters.source) params.set("source", filters.source);
    if (filters.topic) params.set("topic", filters.topic);
    if (filters.pinned !== undefined) params.set("pinned", String(filters.pinned));
    if (filters.sort) params.set("sort", filters.sort);
    return request<MemoryListResponse>(`/api/memories?${params}`);
  },
  createMemory: (data: { repo: string; content: string; topic: string; pinned: boolean }) =>
    request<{ id: string }>(`/api/memories`, { method: "POST", body: JSON.stringify(data) }),
  updateMemory: (id: string, data: { repo: string; content?: string; topic?: string; pinned?: boolean }) =>
    request<{ updated: string }>(`/api/memories/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(data) }),
  previewMemoryRecall: (repo: string, text: string) =>
    request<MemoryPreview>(`/api/memories/preview`, { method: "POST", body: JSON.stringify({ repo, text }) }),
  getAgentProfiles: (repo: string) =>
    request<{ repo: string; profiles: AgentProfile[] }>(`/api/memories/agents?repo=${encodeURIComponent(repo)}`),
  getMemoryStats: (repo: string) =>
    request<MemoryStats>(
      `/api/memories/stats?repo=${encodeURIComponent(repo)}`,
    ),
  getLocalRunPlan: (runId: string) =>
    request<LocalRunPlan>(`/api/local-runs/plan?run=${encodeURIComponent(runId)}`),
  listMemoryProposals: (repo: string, show: "open" | "all" = "open") =>
    request<MemoryProposalList>(
      `/api/memories/proposals?repo=${encodeURIComponent(repo)}&show=${show}`,
    ),
  keepMemoryProposal: (id: string, repo: string) =>
    request<{ state: string; memory_id: string }>(
      `/api/memories/proposals/${encodeURIComponent(id)}/keep`,
      { method: "POST", body: JSON.stringify({ repo }) },
    ),
  dismissMemoryProposal: (id: string, repo: string) =>
    request<{ state: string }>(
      `/api/memories/proposals/${encodeURIComponent(id)}/dismiss`,
      { method: "POST", body: JSON.stringify({ repo }) },
    ),
  deleteMemory: (id: string, repo: string) =>
    request<{ deleted: string }>(
      `/api/memories/${id}?repo=${encodeURIComponent(repo)}`,
      { method: "DELETE" },
    ),

  // Reviewer agent
  // Code graph — its own feature (the planner, the coding agent, CI fixes
  // and the reviewer all use it)
  getGraphRepos: () => request<{ repos: GraphRepo[] }>(`/api/graph/repos`),
  getGraphStatus: (repo: string) =>
    request<GraphStatus>(`/api/graph/status?repo=${encodeURIComponent(repo)}`),
  searchGraphSymbol: (repo: string, q: string) =>
    request<GraphSymbolResult>(
      `/api/graph/symbol?repo=${encodeURIComponent(repo)}&q=${encodeURIComponent(q)}`,
    ),
  getGraphNeighborhood: (repo: string, path: string) =>
    request<GraphNeighborhood>(
      `/api/graph/neighborhood?repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}`,
    ),
  setGraphEnabled: (repo: string, enabled: boolean) =>
    request<void>(`/api/graph/config/${repo}`, {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    }),
  rebuildGraph: (repo: string) =>
    request<void>(`/api/graph/rebuild/${repo}`, { method: "POST" }),
  // App map: the team's app across its repositories (the first visit starts
  // the first build). The answer says where to read the map
  // (lib/app-map-load.ts).
  getAppMap: (opts: { recent?: boolean; health?: boolean } = {}, signal?: AbortSignal) =>
    request<AppMapResponse>(`/api/app-map?recent=${opts.recent ? 1 : 0}&health=${opts.health ? 1 : 0}`, { signal }),
  /** How the map has been used: kept rows only, never the map. */
  getAppMapUsage: () => request<AppMapUsage>(`/api/app-map/usage`),
  /** Only where the build is (no map), for watching a build. */
  getAppMapStatus: () => request<AppMapResponse>(`/api/app-map?graph=0`),
  /**
   * Builds the map again. One build at a time: while one is queued or
   * running the answer is 409 (`already_building`) with that build's status.
   */
  rebuildAppMap: () => request<{ status?: AppMapStatus } | undefined>(`/api/app-map/rebuild`, { method: "POST" }),
  /** How often pushes rebuild the map, what that cost this week, and its daily limit (admins). */
  getAppMapSettings: () => request<AppMapSettings>(`/api/app-map/settings`),
  updateAppMapSettings: (body: { quiet_minutes: number; every_hours: number }) => request<AppMapSettings>(`/api/app-map/settings`, { method: "PUT", body: JSON.stringify(body) }),
  getReviewerConfig: (repo: string) =>
    request<ReviewerConfig>(`/api/reviewer/config/${repo}`),
  /** `confirm_merge_without_approval`: the extra yes auto-merge without a person's approval needs. */
  updateReviewerConfig: (repo: string, config: ReviewerConfig & ChannelsInput & { confirm_merge_without_approval?: true }) =>
    request<void>(`/api/reviewer/config/${repo}`, {
      method: "PUT",
      body: JSON.stringify(config),
    }),
  /** Stale pull request cleanup: the team's settings, the repository's own (null: it follows the team) and what applies. */
  getStaleConfig: (repo?: string) =>
    request<StaleConfigView>(`/api/reviewer/stale/config${repo ? `?repo=${encodeURIComponent(repo)}` : ""}`),
  /** Saves the team's settings (no repo), or one repository's; `config: null` makes the repository follow the team. Admin. */
  saveStaleConfig: (config: StaleConfig | null, repo?: string) =>
    request<{ config: StaleConfig | null }>(`/api/reviewer/stale/config`, {
      method: "PUT",
      body: JSON.stringify(repo ? { repo, config } : { config }),
    }),
  /** The latest plan for a repository (every repository's without one), the actions taken and the pull requests kept open. */
  getStaleActivity: (repo?: string) =>
    request<StaleActivity>(`/api/reviewer/stale${repo ? `?repo=${encodeURIComponent(repo)}` : ""}`),
  /** The team's open waits, oldest first: what each waits for, why, until when and what happens next. Admin. */
  getOpenWaits: () => request<OpenWaits>(`/api/runs/waits`),
  /** Works the plan out again now, changing nothing on GitHub. */
  previewStale: (repo: string) =>
    request<{ queued: boolean }>(`/api/reviewer/stale/preview`, { method: "POST", body: JSON.stringify({ repo }) }),
  /** Keeps one pull request open (never closed as stale), or lets it be closed again. Admin. */
  setStaleKeepOpen: (repo: string, pr: number, keep: boolean, title = "", url = "") =>
    request<{ pr: number; keep: boolean }>(`/api/reviewer/stale/keep-open`, {
      method: "PUT",
      body: JSON.stringify({ repo, pr, keep, title, url }),
    }),
  getOrgReviewInstructions: () =>
    request<{ instructions: string }>(`/api/reviewer/org-config`),
  updateOrgReviewInstructions: (instructions: string) =>
    request<void>(`/api/reviewer/org-config`, {
      method: "PUT",
      body: JSON.stringify({ instructions }),
    }),
  /** The team's own public domains agents may check pages on; each covers its subdomains. */
  getWebDomains: () => request<{ web_domains?: string[] }>(`/api/reviewer/org-config`).then((r) => r.web_domains ?? []),
  /** Replaces the list (admin). Entries that aren't domains are refused with a 400 naming them. */
  setWebDomains: (domains: string[]) =>
    request<{ web_domains: string[] }>(`/api/reviewer/org-config`, {
      method: "PUT",
      body: JSON.stringify({ web_domains: domains }),
    }).then((r) => r.web_domains ?? []),
  listReviews: (repo?: string, cursor?: string, limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (repo) params.set("repo", repo);
    if (cursor) params.set("cursor", cursor);
    return request<{ reviews: Review[]; next?: string | null }>(
      `/api/reviewer/reviews?${params}`,
    );
  },
  getReview: (sk: string) =>
    request<Review>(`/api/reviewer/review?sk=${encodeURIComponent(sk)}`),
  /** Where the reviewer is with each PR now (queued, reviewing, waiting for CI or people, merged…). */
  listLivePrs: (repo?: string) => api.listLive(repo).then((r) => r.prs),
  /**
   * The live rows and when the backend last read the waiting ones against
   * GitHub (`synced_at`: "" when never, undefined from a backend that
   * doesn't say).
   */
  listLive: (repo?: string) => {
    const params = new URLSearchParams();
    if (repo) params.set("repo", repo);
    const q = params.toString();
    return request<{ prs?: LivePr[]; synced_at?: string }>(`/api/reviewer/live${q ? `?${q}` : ""}`).then((r) => ({
      prs: r.prs ?? [],
      synced_at: r.synced_at,
    }));
  },
  /**
   * Every open pull request in the team's installed repos, people's and
   * CoderHelm's, each with its one state and what it needs next from whom.
   * The team comes from the session. A 404 means this backend doesn't serve it yet.
   */
  listPrs: (q: PrsQuery = {}) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    const s = params.toString();
    return request<PrsPage>(`/api/prs${s ? `?${s}` : ""}`);
  },
  /** Whether CoderHelm keeps this pull request ready to merge, and what it is doing there. */
  getPrCare: (repo: string, number: number) =>
    request<PrCare>(`/api/prs/care?repo=${encodeURIComponent(repo)}&number=${number}`),
  /** Asks CoderHelm to keep it ready, or stops it at once. */
  /** Starts it, stops it, or (with `answer`) answers what it was handed over with. */
  setPrCare: (repo: string, number: number, keep: boolean, answer?: string) =>
    request<PrCare>(`/api/prs/care`, { method: "POST", body: JSON.stringify({ repo, number, keep, answer }) }),
  getPrCareSettings: () => request<PrCareSettings>(`/api/prs/care/settings`),
  setPrCareMine: (on: boolean) => request<{ mine: boolean }>(`/api/prs/care/mine`, { method: "PUT", body: JSON.stringify({ on }) }),
  /** Allows or forbids it on one repository. Admin. */
  setPrCareRepo: (repo: string, allowed: boolean) =>
    request<{ repo: string; allowed: boolean }>(`/api/prs/care/repo`, { method: "PUT", body: JSON.stringify({ repo, allowed }) }),
  /** How risky a pull request is at its newest rated commit, and why. */
  getPrRisk: (repo: string, number: number) =>
    request<PrRisk>(`/api/prs/risk?repo=${encodeURIComponent(repo)}&number=${number}`),
  /** The ratings of the last 90 days beside what people did, and each repository's setting. */
  getPrRisks: (repo?: string) => request<PrRisks>(`/api/prs/risk/list${repo ? `?repo=${encodeURIComponent(repo)}` : ""}`),
  /** What CoderHelm does with ratings on one repository. Admin. */
  setPrRiskMode: (repo: string, mode: RiskMode) =>
    request<{ repo: string; mode: RiskMode }>(`/api/prs/risk/mode`, { method: "PUT", body: JSON.stringify({ repo, mode }) }),
  /** One pull request: the path to merge, the wait ledger and the timeline. */
  getPr: (repo: string, number: number) =>
    request<PrDetail>(`/api/prs/detail?repo=${encodeURIComponent(repo)}&number=${number}`),
  /**
   * Where every open pull request is, in plain words: the headline, the
   * groups by plain status, the forgotten ones, whether things are getting
   * better and alerts when there are any. A 404 means this backend doesn't
   * serve it yet.
   */
  prsSettings: () => request<PrSettings>("/api/prs/settings"),
  savePrSettings: (body: PrSettings) =>
    request<PrSettings>("/api/prs/settings", { method: "PUT", body: JSON.stringify(body) }),
  prsOverview: (q: { org?: string; repo?: string } = {}) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) params.set(k, v);
    const s = params.toString();
    return request<PrsOverview>(`/api/prs/overview${s ? `?${s}` : ""}`);
  },
  /** A repo's open pull requests, most recently updated first (read from GitHub through the app). */
  listOpenPrs: (repo: string) =>
    request<{ prs?: OpenPr[] }>(`/api/reviewer/open-prs?repo=${encodeURIComponent(repo)}`).then((r) => r.prs ?? []),
  rateReview: (sk: string, rating: "up" | "down" | "none", comment?: string) =>
    request<void>(`/api/reviewer/review/rate`, {
      method: "POST",
      body: JSON.stringify({ sk, rating, comment }),
    }),
  /** One review job step by step: where a PR's "CoderHelm review" check links. */
  getReviewSession: (id: string) =>
    request<ReviewSession>(`/api/reviewer/session?id=${encodeURIComponent(id)}`),
  /** One PR's auto-merge gate: state, checklist, who stopped it, every stop and re-arm. */
  getGate: (repo: string, pr: number) =>
    request<GateDetail>(`/api/reviewer/gate?${new URLSearchParams({ repo, pr: String(pr) })}`),
  /** Stop or re-arm one PR's auto-merge. A re-arm checks every condition again before merging. */
  controlGate: (repo: string, pr: number, action: GateAction) =>
    request<GateControlResult>(`/api/reviewer/gate`, {
      method: "POST",
      body: JSON.stringify({ repo, pr, action }),
    }),
  reReview: (repo: string, pr: number) =>
    request<{ status: "queued" | "skipped"; reason?: string }>(
      `/api/reviewer/re-review`,
      {
        method: "POST",
        body: JSON.stringify({ repo, pr }),
      },
    ),
  listReleases: (repo?: string, cursor?: string) => {
    const params = new URLSearchParams();
    if (repo) params.set("repo", repo);
    if (cursor) params.set("cursor", cursor);
    const qs = params.toString();
    return request<{ releases: Release[]; next?: string | null }>(
      `/api/releases${qs ? `?${qs}` : ""}`,
    );
  },
  sendRelease: (repo: string, tag: string, resend: "" | "email" | "all") =>
    request<{ status: string }>(`/api/releases/send`, {
      method: "POST",
      body: JSON.stringify({ repo, tag, resend }),
    }),
  pendingReleases: (repo?: string) =>
    request<{ waiting: WaitingRelease[]; blocked: BlockedRelease[] }>(
      `/api/releases/pending${repo ? `?repo=${encodeURIComponent(repo)}` : ""}`,
    ),
  releaseNow: (repo: string) =>
    request<{ status: string }>(`/api/releases/now`, {
      method: "POST",
      body: JSON.stringify({ repo }),
    }),

  // Data sources
  listDataSources: () => request<{ sources: DataSource[] }>("/api/data-sources"),
  probeDataSourceApi: (url: string) =>
    request<DataSourceProbe>("/api/data-sources/api/probe", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  checkDataSourceApi: (url: string, key: string) =>
    request<DataSourceCheckResult>("/api/data-sources/api/check", {
      method: "POST",
      body: JSON.stringify({ url, key }),
    }),
  /** Does not throw on failed checks: the body (with `checks`) is returned so they can be shown. */
  createDataSourceApi: (data: { url: string; key: string; name?: string }) =>
    requestWithBody<{ source: DataSource; checks: DataSourceCheck[] }, { checks: DataSourceCheck[] }>(
      "/api/data-sources/api",
      { method: "POST", body: JSON.stringify(data) },
    ),
  /** A REST API or OpenSearch cluster: checked, then saved switched off. Does not throw on failed checks. */
  createDataSourceReader: (
    kind: "rest" | "search",
    data: DataSourceReaderSettings & { name: string; key: string; instructions?: string; hidden_fields?: string[] },
  ) =>
    requestWithBody<{ source: DataSource; checks: DataSourceCheck[] }, { checks: DataSourceCheck[] }>(
      `/api/data-sources/${kind}`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  updateDataSource: (
    id: string,
    data: DataSourceReaderSettings & {
      enabled?: boolean;
      hidden_fields?: string[];
      repos?: string[];
      name?: string;
      log_groups?: string[];
      instructions?: string;
      /** Search: "" for the internet, or a private network ("1" to "3"). */
      network?: string;
    },
  ) =>
    request<{ source: DataSource }>(`/api/data-sources/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  /** Does not throw on failed checks, like `createDataSourceApi`. */
  replaceDataSourceKey: (id: string, key: string) =>
    requestWithBody<{ source: DataSource; checks: DataSourceCheck[] }, { checks: DataSourceCheck[] }>(
      `/api/data-sources/${encodeURIComponent(id)}/key`,
      { method: "POST", body: JSON.stringify({ key }) },
    ),
  /** The install's private networks (self-hosted only: available is false elsewhere). */
  getPrivateNetworks: () =>
    request<{ available: boolean; networks: PrivateNetworkPlacement[] }>("/api/data-sources/private-networks"),
  /** Search sources: the domain's VPC, which private network reads it, and the rule its security group needs. */
  getPrivateNetworkPlan: (id: string) =>
    request<PrivateNetworkPlan>(`/api/data-sources/${encodeURIComponent(id)}/private-network`),
  testDataSource: (id: string) =>
    request<DataSourceCheckResult & { source: DataSource }>(
      `/api/data-sources/${encodeURIComponent(id)}/test`,
      { method: "POST" },
    ),
  deleteDataSource: (id: string) =>
    request<{ ok: true }>(`/api/data-sources/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getIntegrations: () => request<IntegrationsResponse>("/api/integrations"),
  /** Self-hosted installs (install admins): this build, the latest release, settings, history. */
  getSystemVersion: () => request<SystemVersion>("/api/system/version"),
  /** Check for updates: the updater reads GitHub's release list now (at most once per 30 seconds), and answers with the same status. */
  checkReleases: () => request<SystemVersion>("/api/system/releases/check", { method: "POST", body: "{}" }),
  setAutoUpdate: (settings: Partial<AutoUpdateSettings>) =>
    request<{ settings: AutoUpdateSettings }>("/api/system/auto-update", { method: "PUT", body: JSON.stringify(settings) }),
  /**
   * What happens to the data when the install's stack is deleted: kept (the
   * default) or deleted with it. Turning it on needs the install's name typed back.
   */
  setUninstallMode: (deleteData: boolean, confirm = "") =>
    request<{ ok: boolean; uninstall: UninstallMode }>("/api/system/uninstall-mode", { method: "PUT", body: JSON.stringify({ delete_data: deleteData, confirm }) }),
  /**
   * Update to `version` (default: the newest release, read from GitHub at
   * that moment, never the copy the page showed). Pressed while the
   * release's check runs, the press is recorded (`state: "checking"`) and
   * the update starts by itself once the check passes. Refused (409) with
   * the model check when a model the release calls was refused; `skipCheck`
   * passes only a failure on a model the release doesn't call.
   */
  updateNow: (version?: string, skipCheck = false, acceptPermissions = false) =>
    requestWithBody<UpdateNowAnswer, { model_check: ModelCheck; waiting: boolean }>("/api/system/update", {
      method: "POST",
      body: JSON.stringify({
        ...(version ? { version } : {}),
        ...(skipCheck ? { skip_check: true } : {}),
        // The press agrees to changes of what CoderHelm's own roles may do,
        // inside the install's permission limit; never to data changes.
        ...(acceptPermissions ? { accept_permissions: true } : {}),
      }),
    }),
  /** The next release's model check, run again now. */
  checkUpdateModels: () => request<{ model_check: ModelCheck | null }>("/api/system/update-check", { method: "POST", body: "{}" }),
  /** How the install calls Claude (install admins, self-hosted). */
  getSystemModels: () => request<SystemModels>("/api/system/models"),
  /** The test calls a switch would make, nothing saved. */
  checkSystemModels: (to: ModelsChoice) =>
    request<{ ok: boolean; results: ModelAccess[] }>("/api/system/models/check", { method: "POST", body: JSON.stringify(to) }),
  /** Switch, once every model answers; refused with the results otherwise. */
  setSystemModels: (to: ModelsChoice) =>
    requestWithBody<SystemModels, { results: ModelAccess[] }>("/api/system/models", { method: "PUT", body: JSON.stringify(to) }),
  rollbackInstall: () => request<UpdateEntry>("/api/system/rollback", { method: "POST", body: "{}" }),
  /**
   * Apply the prepared update waiting for an admin (a one-stack install).
   * `confirm` is the token of the data and permission changes the admin
   * confirmed; the updater applies only when it names exactly those.
   */
  /**
   * Switch what the install reads in its own account (a one-stack install):
   * the updater prepares a change set of only these parameters on the
   * running release, which waits for the admin to confirm its permission
   * changes (applyUpdate with the pending switch's id and confirm token).
   */
  setInstallOptions: (options: Partial<Record<InstallOption, "on" | "off">> | Partial<Record<PrivateNetworkParam, string>>) =>
    request<UpdateEntry>("/api/system/options", { method: "POST", body: JSON.stringify({ options }) }),
  applyUpdate: (id: string, confirm = "") =>
    request<UpdateEntry>("/api/system/update/apply", { method: "POST", body: JSON.stringify({ id, ...(confirm ? { confirm } : {}) }) }),
  // Setup checks and update readiness (install admins), each with its fix.
  getSystemChecks: () => request<SystemChecks>("/api/system/checks"),
  getSystemPreflight: () => request<SystemPreflight>("/api/system/preflight"),
  sendTestEmail: () => request<{ sent: boolean; to?: string; reason?: string }>("/api/system/test-email", { method: "POST", body: "{}" }),
  // Your own domain (install admins): status with the records to add, set, back to the AWS address.
  getSystemDomain: () => request<SystemDomain>("/api/system/domain"),
  setSystemDomain: (hostname: string) =>
    request<DomainView>("/api/system/domain", { method: "PUT", body: JSON.stringify({ hostname }) }),
  removeSystemDomain: () => request<DomainView>("/api/system/domain", { method: "DELETE" }),
  // Settings, Emails (self-hosted installs, install admins): optional emails and how the install sends.
  getSystemEmails: () => request<SystemEmails>("/api/system/emails"),
  setSystemEmails: (change: { optional?: Record<string, boolean>; transport?: EmailTransport }) =>
    request<SystemEmails>("/api/system/emails", { method: "PUT", body: JSON.stringify(change) }),
  /** Who the install's email says it is from (install admins). An empty string clears a value. */
  getEmailSender: () => request<EmailSender>("/api/system/emails/sender"),
  setEmailSender: (change: { sender_name?: string; organization?: string }) =>
    request<EmailSender>("/api/system/emails/sender", { method: "PUT", body: JSON.stringify(change) }),
  // Self-hosted installs on CoderHelm's hosted parts (platform admins, hosted deployment).
  adminSelfHostSummary: () => request<SelfHostSummary>("/api/admin/hybrid/summary"),
  adminSelfHostInstall: (id: string) => request<SelfHostDetail>(`/api/admin/hybrid/${encodeURIComponent(id)}`),
  adminPauseInstallEmail: (id: string, paused: boolean, reason = "") =>
    request<{ ok: boolean; paused: boolean }>(`/api/admin/hybrid/${encodeURIComponent(id)}/email/pause`, {
      method: "POST",
      body: JSON.stringify({ paused, reason }),
    }),
  adminRevokeInstall: (id: string, reason = "") =>
    request<unknown>(`/api/admin/hybrid/${encodeURIComponent(id)}/revoke`, { method: "POST", body: JSON.stringify({ reason }) }),

  // Deliveries (team admins): every webhook and notice in and out, with why each failed.
  listDeliveries: (f: DeliveryFilter = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && v !== "all") q.set(k, String(v));
    const s = q.toString();
    return request<DeliveriesReply>(`/api/deliveries${s ? `?${s}` : ""}`);
  },
  getDelivery: (id: string) => request<DeliveryDetailReply>(`/api/deliveries/${encodeURIComponent(id)}`),
  /** The Deliveries overview: counts per hour or day for a period, against the period before. */
  getDeliveryAnalytics: (f: DeliveryAnalyticsFilter = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && v !== "all") q.set(k, String(v));
    const s = q.toString();
    return request<DeliveryAnalytics>(`/api/deliveries/analytics${s ? `?${s}` : ""}`);
  },
  redeliver: (id: string) =>
    requestWithBody<{ message?: string }, { code?: string }>(`/api/deliveries/${encodeURIComponent(id)}/redeliver`, { method: "POST", body: "{}" }),

  // Hybrid (install admins, self-hosted only): connect this install to CoderHelm's apps and address.
  getHybrid: (deep = false) => request<HybridStatus>(`/api/system/hybrid${deep ? "?deep=1" : ""}`),
  registerHybrid: () => request<HybridStatus>("/api/system/hybrid/register", { method: "POST", body: "{}" }),
  leaveHybrid: () => request<HybridStatus>("/api/system/hybrid", { method: "DELETE" }),
  checkHybridName: (name: string) => request<HybridNameCheck>(`/api/system/hybrid/names/${encodeURIComponent(name)}`),
  claimHybridName: (name: string) => request<HybridStatus>("/api/system/hybrid/name", { method: "PUT", body: JSON.stringify({ name }) }),
  releaseHybridName: () => request<HybridStatus>("/api/system/hybrid/name", { method: "DELETE" }),
  linkHybridGithub: (return_url?: string) =>
    request<{ state: string; install_url: string }>("/api/system/hybrid/github/link", { method: "POST", body: JSON.stringify(return_url ? { return_url } : {}) }),
  setHybridGithubRepos: (installationId: number, repositories: string[]) =>
    request<HybridStatus>(`/api/system/hybrid/github/${installationId}`, { method: "PUT", body: JSON.stringify({ repositories }) }),
  unlinkHybridGithub: (installationId: number) => request<HybridStatus>(`/api/system/hybrid/github/${installationId}`, { method: "DELETE" }),
  setHybridSettings: (s: HybridSettingsPatch) => request<HybridStatus>("/api/system/hybrid/settings", { method: "PUT", body: JSON.stringify(s) }),
  /** A hybrid install: the CoderHelm page where a hosted team admin confirms linking their Jira site. */
  linkHybridJira: (site_url: string, return_url?: string) =>
    request<{ state: string; code: string; link_url: string }>("/api/system/hybrid/jira/link", { method: "POST", body: JSON.stringify({ site_url, ...(return_url ? { return_url } : {}) }) }),
  unlinkHybridJira: () => request<HybridStatus>("/api/system/hybrid/jira/link", { method: "DELETE" }),
  /** CoderHelm's hosted dashboard: what linking this team's Jira site to an install would do. */
  getJiraLinkRequest: (state: string) => request<JiraLinkRequest>(`/api/hybrid/jira-link/${encodeURIComponent(state)}`),
  /** CoderHelm's hosted dashboard: where this team's Jira site is linked, and unlinking it. */
  getTeamJiraLink: () => request<{ linked: boolean; install_address?: string | null; linked_at?: string | null }>("/api/hybrid/jira-link"),
  unlinkTeamJira: () => request<{ linked: boolean }>("/api/hybrid/jira-link", { method: "DELETE" }),
  answerJiraLinkRequest: (state: string, choice: "link" | "cancel", code = "") =>
    request<{ outcome: "linked" | "declined"; return_url: string }>(`/api/hybrid/jira-link/${encodeURIComponent(state)}`, { method: "POST", body: JSON.stringify({ choice, code }) }),

  // Remote MCP servers
  listMcpServers: () =>
    request<{ servers: McpServer[]; can_edit: boolean; redirect_uri: string }>("/api/mcp-servers"),
  detectMcpServer: (url: string) =>
    request<{ url: string; detected: McpDetected; redirect_uri: string }>("/api/mcp-servers/detect", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  addMcpServer: (body: McpAddRequest) =>
    request<{ server: McpServer; detected: McpDetected }>("/api/mcp-servers", { method: "POST", body: JSON.stringify(body) }),
  // ── Agent permissions ──────────────────────────────────────────────
  getAgentPolicy: () => request<PolicyView>("/api/agents/policy"),
  saveAgentSettings: (body: {
    version: number;
    autonomy?: string;
    ask_timeout_secs?: number;
    limit_egress?: boolean;
    egress?: string[];
  }) => request<PolicyView>("/api/agents/policy", { method: "PUT", body: JSON.stringify(body) }),
  addAgentRule: (version: number, rule: Omit<Rule, "id" | "source" | "created_by" | "created_at">) =>
    request<PolicyView>("/api/agents/policy/rules", { method: "POST", body: JSON.stringify({ version, rule }) }),
  removeAgentRule: (version: number, id: string) =>
    request<PolicyView>(`/api/agents/policy/rules/${encodeURIComponent(id)}?version=${version}`, { method: "DELETE" }),
  applyAgentPreset: (version: number, preset: Preset) =>
    request<PolicyView>("/api/agents/policy/preset", { method: "POST", body: JSON.stringify({ version, preset }) }),
  setAgentSwitch: (version: number, agent: AgentKey, on: boolean, repo?: string) =>
    request<PolicyView>("/api/agents/policy/switches", { method: "PUT", body: JSON.stringify({ version, agent, on, repo }) }),
  setSandboxCommands: (version: number, repo: string, commands: string[]) =>
    request<PolicyView>("/api/agents/policy/commands", { method: "PUT", body: JSON.stringify({ version, repo, commands }) }),
  decideCommandSuggestion: (version: number, repo: string, command: string, accept: boolean) =>
    request<PolicyView>("/api/agents/policy/suggestions", { method: "POST", body: JSON.stringify({ version, repo, command, accept }) }),
  testAgentCall: (body: { agent: AgentKey; tool?: string; repo?: string; command?: string; kind?: string }) =>
    request<TestResult>("/api/agents/policy/test", { method: "POST", body: JSON.stringify(body) }),
  pauseAgents: (reason: string, until?: string) =>
    request<PolicyView>("/api/agents/pause", { method: "POST", body: JSON.stringify({ reason, until }) }),
  resumeAgents: () => request<PolicyView>("/api/agents/pause", { method: "DELETE" }),
  listApprovals: (q: { status?: "pending" | "all"; run_id?: string; thread_id?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.status) p.set("status", q.status);
    if (q.run_id) p.set("run_id", q.run_id);
    if (q.thread_id) p.set("thread_id", q.thread_id);
    const qs = p.toString();
    return request<{ approvals: Approval[]; can: ApprovalCan }>(`/api/agents/approvals${qs ? `?${qs}` : ""}`);
  },
  getApproval: (id: string) =>
    request<{ approval: Approval; can: ApprovalCan }>(`/api/agents/approvals/${encodeURIComponent(id)}`),
  decideApproval: (id: string, body: { approve: boolean; choice?: Choice; via?: Via; note?: string }) =>
    request<{ approval: Approval }>(`/api/agents/approvals/${encodeURIComponent(id)}/decide`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  agentActivity: (limit = 50) => request<{ events: AgentEvent[] }>(`/api/agents/activity?limit=${limit}`),
  declineSignIn: (thread_id: string, server_id: string) =>
    request<{ declined: boolean }>("/api/agents/sign-in/decline", { method: "POST", body: JSON.stringify({ thread_id, server_id }) }),

  /** Where to send the browser to sign in, and how long the sign-in can still be finished. */
  connectMcpServer: (id: string) =>
    request<SignInStart>(`/api/mcp-servers/${encodeURIComponent(id)}/connect`, { method: "POST" }),
  /** Ends the sign-ins this person started for a connection and didn't finish; nothing connected changes. */
  cancelMcpSignIn: (id: string) =>
    request<{ cancelled: number }>(`/api/mcp-servers/${encodeURIComponent(id)}/sign-in`, { method: "DELETE" }),
  /** Finishes any sign-in that came back to the callback page; `flow` and `return_to` say where it goes next. */
  finishMcpSignIn: (body: { state: string; code?: string; error?: string; error_description?: string; iss?: string }) =>
    request<{ server: McpServer; tools_error: string | null; own_app?: boolean; flow?: string; return_to?: string }>("/api/mcp-servers/oauth/callback", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  disconnectMcpServer: (id: string) =>
    request<{ server: McpServer; revoked: boolean }>(`/api/mcp-servers/${encodeURIComponent(id)}/connection`, { method: "DELETE" }),
  removeMcpServer: (id: string) =>
    request<{ status: string }>(`/api/mcp-servers/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Saves the team's own OAuth app for a catalog server (a blank secret keeps the saved one for the same client id). */
  saveOwnApp: (catalogId: string, client_id: string, client_secret: string) =>
    request<{ own_app: OwnAppState }>(`/api/mcp-servers/apps/${encodeURIComponent(catalogId)}`, {
      method: "PUT",
      body: JSON.stringify({ client_id, client_secret }),
    }),
  /** Signs in with CoderHelm's own app for a catalog server (Figma): replaces the team's own app, if one was saved, and answers where to send the browser. */
  connectCoderhelmApp: (catalogId: string) =>
    request<SignInStart & { own_app: OwnAppState }>(`/api/mcp-servers/apps/${encodeURIComponent(catalogId)}/coderhelm`, { method: "POST" }),
  setMcpClient: (id: string, client_id: string, client_secret: string) =>
    request<{ server: McpServer }>(`/api/mcp-servers/${encodeURIComponent(id)}/client`, {
      method: "PUT",
      body: JSON.stringify({ client_id, client_secret }),
    }),
  setMcpKey: (id: string, header_name: string, header_value: string) =>
    request<{ server: McpServer }>(`/api/mcp-servers/${encodeURIComponent(id)}/key`, {
      method: "PUT",
      body: JSON.stringify({ header_name, header_value }),
    }),
  setMcpTools: (id: string, allowed: string[]) =>
    request<{ server: McpServer }>(`/api/mcp-servers/${encodeURIComponent(id)}/tools`, {
      method: "PUT",
      body: JSON.stringify({ allowed }),
    }),
  approveMcpTools: (id: string) =>
    request<{ server: McpServer }>(`/api/mcp-servers/${encodeURIComponent(id)}/approve`, { method: "POST" }),
  checkMcpServer: (id: string) =>
    request<{ server: McpServer; error: string | null }>(`/api/mcp-servers/${encodeURIComponent(id)}/check`, { method: "POST" }),
  setMcpPrompt: (id: string, custom_prompt: string) =>
    request<{ server: McpServer }>(`/api/mcp-servers/${encodeURIComponent(id)}/prompt`, {
      method: "PUT",
      body: JSON.stringify({ custom_prompt }),
    }),
  getMcpActivity: (id: string) =>
    request<{ calls: McpCall[] }>(`/api/mcp-servers/${encodeURIComponent(id)}/activity`),
  /** Live check of the role against this release's permissions. `pressed`: someone pressed Update, so name a missing or failed stack. */
  checkAwsPermissions: (account: string, pressed = false) =>
    request<AwsAbilityReply & { permissions: AwsPermissions | null }>(
      `/api/aws-connections/${encodeURIComponent(account)}/permissions/check`,
      { method: "POST", body: JSON.stringify({ pressed }) },
    ),
  checkAwsAbilities: (account: string) =>
    request<AwsAbilityReply>(`/api/aws-connections/${encodeURIComponent(account)}/abilities/check`, { method: "POST" }),
  setAwsAbilities: (account: string, body: { metrics?: boolean; airflow?: boolean; airflow_environments?: string[]; infrastructure?: boolean }) =>
    request<AwsAbilityReply>(`/api/aws-connections/${encodeURIComponent(account)}/abilities`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  getAwsAccess: (account: string) => request<AwsAccessView>(`/api/aws-connections/${encodeURIComponent(account)}/access`),
  putAwsAccess: (account: string, body: AwsAccessChoice) =>
    request<AwsAccessView>(`/api/aws-connections/${encodeURIComponent(account)}/access`, { method: "PUT", body: JSON.stringify(body) }),
  checkAwsAccess: (account: string) =>
    request<AwsAccessView & { woken?: number }>(`/api/aws-connections/${encodeURIComponent(account)}/access/check`, { method: "POST" }),
  validateAwsAccess: (body: { text?: string; actions?: string[]; resources?: string[] }) =>
    request<{ statements: AwsAccessStatement[] }>(`/api/aws-access/validate`, { method: "POST", body: JSON.stringify(body) }),
  awsAccessCatalog: (q: string, service = "") =>
    request<AwsAccessCatalog>(`/api/aws-access/catalog?q=${encodeURIComponent(q)}&service=${encodeURIComponent(service)}`),
  saveConnector: (id: ConnectorId, body: Record<string, unknown>) =>
    request<{ connector: Connector }>(`/api/connectors/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  testConnector: (id: ConnectorId) =>
    request<{ connector: Connector }>(`/api/connectors/${encodeURIComponent(id)}/test`, { method: "POST" }),
  removeConnector: (id: ConnectorId) =>
    request<{ ok: true }>(`/api/connectors/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getHiddenSuggestions: (id: string) =>
    request<HiddenSuggestions>(`/api/data-sources/${encodeURIComponent(id)}/hidden-suggestions`),
  /** Accepted entries join the hidden list; dismissed ones are never suggested again. */
  decideHiddenSuggestions: (id: string, body: { accept?: string[]; dismiss?: string[]; refresh?: boolean }) =>
    request<HiddenSuggestions & { source: DataSource }>(
      `/api/data-sources/${encodeURIComponent(id)}/hidden-suggestions`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  getDataSourceSamples: (id: string) =>
    request<{ samples: DataSourceSample[] }>(`/api/data-sources/${encodeURIComponent(id)}/samples`),
  tryDataSource: (id: string, query: string, opts: { log_groups?: string[]; since?: string; database?: string } = {}) =>
    request<DataSourceTryResult>(`/api/data-sources/${encodeURIComponent(id)}/try`, {
      method: "POST",
      body: JSON.stringify({ query, ...opts }),
    }),
  getAwsSetup: () => request<AwsSetup>("/api/data-sources/aws/setup"),
  /** Checks a role and lists what it can reach. Saves nothing. Failed checks come back with `ok: false`. */
  connectAws: (access: AwsAccess) =>
    request<AwsConnectResult>("/api/data-sources/aws/connect", {
      method: "POST",
      body: JSON.stringify(access),
    }),
  /** Does not throw on failed checks, like `createDataSourceApi`. */
  createLogsSource: (data: AwsAccess & { log_groups: string[]; name?: string }) =>
    requestWithBody<{ source: DataSource; checks: DataSourceCheck[] }, { checks: DataSourceCheck[] }>(
      "/api/data-sources/logs",
      { method: "POST", body: JSON.stringify(data) },
    ),
  /** Does not throw on failed checks, like `createDataSourceApi`. */
  createDatabaseSource: (data: { code: string; name?: string; engine?: "postgres" | "redshift" }) =>
    requestWithBody<{ source: DataSource; checks: DataSourceCheck[] }, { checks: DataSourceCheck[] }>(
      "/api/data-sources/database",
      { method: "POST", body: JSON.stringify(data) },
    ),
  listDataSourceActivity: (limit = 50, before?: string, filter: DataSourceActivityFilter = {}) =>
    request<{ events: DataSourceActivityEvent[]; next?: string | null }>(
      `/api/data-sources/activity${qs({ limit, before, ...filter })}`,
    ),

  // E2E test intelligence
  getTestSettings: () => request<TestSettings>("/api/tests/settings"),
  updateTestSettings: (settings: TestSettings) =>
    request<TestSettings>("/api/tests/settings", { method: "PUT", body: JSON.stringify(settings) }),
  getTestSummary: (repo?: string) => request<TestSummary>(`/api/tests/summary${qs({ repo })}`),
  /** Each tracked repo's CI setup: what is in the workflow, what has arrived, the setup PR. */
  getTestSetup: (opts: { repo?: string; refresh?: boolean } = {}) =>
    request<{ repos: TestRepoSetup[]; github: boolean }>(
      `/api/tests/setup${qs({ repo: opts.repo, refresh: opts.refresh ? "1" : undefined })}`,
    ),
  /** The exact change a setup PR would hold. Nothing is written. */
  previewTestSetup: (body: TestSetupAsk) =>
    request<TestSetupPreview>("/api/tests/setup/preview", { method: "POST", body: JSON.stringify(body) }),
  openTestSetupPr: (body: TestSetupAsk) =>
    request<{ pr: TestSetupPr }>("/api/tests/setup/pr", { method: "POST", body: JSON.stringify(body) }),
  listTestRuns: (opts: { repo?: string; branch?: string; pr?: number; before?: string; limit?: number } = {}) =>
    request<{ runs: TestRun[]; next?: string | null }>(`/api/tests/runs${qs(opts)}`),
  getTestRun: (runKey: string) =>
    request<{ run: TestRun; executions: TestRunExecution[] }>(`/api/tests/runs/${encodeURIComponent(runKey)}`),
  listTests: (opts: { repo?: string; state?: TestState; q?: string; sort?: TestSort; before?: string; limit?: number } = {}) =>
    request<{ tests: TestCase[]; next?: string | null; auto_fixes?: AutoFixBudget[]; auto_fixes_reason?: string }>(`/api/tests${qs(opts)}`),
  getTest: (id: string) =>
    request<{ test: TestCase; history: TestHistoryRun[]; events: TestStateEvent[]; auto_fixes?: AutoFixBudget | null; auto_fixes_reason?: string }>(
      `/api/tests/${encodeURIComponent(id)}`,
    ),
  quarantineTest: (id: string, on: boolean, reason?: string) =>
    request<{ test: TestCase }>(`/api/tests/${encodeURIComponent(id)}/quarantine`, {
      method: "POST",
      body: JSON.stringify({ on, reason }),
    }),
  pinTest: (id: string, neverQuarantine: boolean) =>
    request<{ test: TestCase }>(`/api/tests/${encodeURIComponent(id)}/pin`, {
      method: "POST",
      body: JSON.stringify({ never_quarantine: neverQuarantine }),
    }),
  /** Starts a fix run now. `test` is the row as it stands after, from servers that send it. */
  fixTest: (id: string, where?: string) =>
    request<{ queued: boolean; test?: TestCase }>(`/api/tests/${encodeURIComponent(id)}/fix`, { method: "POST", body: JSON.stringify(where ? { where } : {}) }),
  /** Opens a pull request that removes a quarantined test. The team merges it; CoderHelm never does. */
  removeTest: (id: string, where?: string) =>
    request<{ queued: boolean; test?: TestCase }>(`/api/tests/${encodeURIComponent(id)}/remove`, { method: "POST", body: JSON.stringify(where ? { where } : {}) }),
  listFailureGroups: (repo?: string) => request<{ groups: FailureGroup[] }>(`/api/tests/failure-groups${qs({ repo })}`),
  getTestCoverage: (repo?: string) =>
    request<TestCoverage>(`/api/tests/coverage${qs({ repo })}`),
  acceptTestRecommendation: (id: string) =>
    request<{ queued: boolean }>(`/api/tests/recommendations/${encodeURIComponent(id)}/accept`, { method: "POST", body: "{}" }),
  dismissTestRecommendation: (id: string, reason?: string) =>
    request<{ ok: boolean }>(`/api/tests/recommendations/${encodeURIComponent(id)}/dismiss`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  dismissTestRecommendations: (ids: string[]) =>
    request<{ ok: boolean; dismissed: number }>(`/api/tests/recommendations/dismiss`, { method: "POST", body: JSON.stringify({ ids }) }),
};

/** A query string from the set values only, e.g. `?repo=a%2Fb&limit=50`. */
function qs(params: Record<string, string | number | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export interface Release {
  repo: string;
  tag: string;
  prev_tag: string;
  pr_count: number;
  headline: string;
  entry_md: string;
  github_release_md: string;
  unclear: string;
  github_release_url: string;
  confluence_url: string;
  email_sent_at: string;
  updated_at: string;
  /** The latest failed run's error (cleared once a run finishes). */
  last_error?: string;
  failed_at?: string;
}

/** A release waiting out the repo's batch window. */
export interface WaitingRelease {
  repo: string;
  /** Unix seconds. */
  fires_at: number;
  merges: number;
  base_branch: string;
}

/** A release tag CoderHelm couldn't cut after its retries. */
export interface BlockedRelease {
  repo: string;
  error: string;
  failed_at: string;
  attempts: number;
  base_branch: string;
}

/** Where a repo's code graph is: turned off, not built yet, queued,
 * indexing, ready, or failed (with `reason`). */
export type GraphState = "off" | "not_built" | "queued" | "indexing" | "ready" | "failed";

export interface GraphRepo {
  repo: string;
  graph_enabled: boolean;
  /** Missing from an older gateway: read from `graph_enabled`/`indexed`. */
  state?: GraphState;
  /** Why the last build failed. */
  reason?: string;
  /** A built graph is being rebuilt or updated. */
  updating?: boolean;
  indexed: boolean;
  files: number;
  symbols: number;
  branch: string;
  indexed_sha: string;
  updated_at: string;
}

export interface GraphTopFile {
  path: string;
  rank: number;
  defs: number;
}

export interface GraphStatus {
  indexed: boolean;
  files?: number;
  symbols?: number;
  names_referenced?: number;
  branch?: string;
  indexed_sha?: string;
  updated_at?: string;
  top_files?: GraphTopFile[];
}

export interface GraphSymbolDef {
  name: string;
  path: string;
  kind: string;
  line: number;
  rank: number;
}

export interface GraphSymbolResult {
  definitions: GraphSymbolDef[];
  callers: string[];
}

export interface GraphNeighborhood {
  path: string;
  imports: string[];
  importers: string[];
  symbols: { name: string; callers: string[] }[];
}

/** Stale pull request cleanup settings (a team's, or one repository's). */
export interface StaleConfig {
  enabled: boolean;
  stale_days: number;
  close_days: number;
  label: string;
  warn_message: string;
  close_message: string;
  exempt_labels: string[];
  exempt_drafts: boolean;
  exempt_authors: string[];
  scope: "all" | "own";
  delete_branch: boolean;
  max_closes_per_run: number;
  dry_run: boolean;
}

export interface StaleConfigView {
  team: StaleConfig;
  /** False: nothing is saved for all repositories, so `team` is the defaults (off). */
  team_saved: boolean;
  repo: StaleConfig | null;
  effective: StaleConfig;
  defaults: StaleConfig;
  /** Without a repo: every repository with its own settings (Setup saves them per repository). */
  repo_configs?: { repo: string; config: StaleConfig }[];
}

/** One pull request in the plan: what happens to it next and why. */
export interface StalePlanItem {
  pr: number;
  title: string;
  author: string;
  url: string;
  action: "mark" | "close" | "unmark" | "wait" | "exempt";
  why: string;
  last_activity: string;
  last_what: string;
  next_at?: string;
  /** The repository (added by the list). */
  repo?: string;
  /** Whole days since the last activity, as of the read. */
  days_quiet?: number | null;
  /** When it closes (RFC 3339): marked and waiting, about to be marked, or closing on the next sweep. */
  closes_at?: string | null;
}

/** One repository's latest plan. */
export interface StalePlan {
  repo?: string;
  computed_at: string;
  dry_run: boolean;
  enabled?: boolean;
  stopped: string;
  items: StalePlanItem[];
}

export interface StaleKeptOpen {
  repo?: string;
  pr: number;
  title: string;
  url: string;
  by: string;
  via: string;
  at: string;
}

export interface StaleLogEntry {
  at: string;
  repo: string;
  pr: number;
  action: "marked" | "closed" | "unstaled" | "kept_open" | "allowed_to_close";
  title: string;
  url: string;
  author: string;
  why: string;
  by: string;
  run_id: string;
}

/** One finished run still waiting on something, as the open waits page lists it. */
export interface OpenWait {
  run_id: string;
  title: string;
  repo: string;
  pr_number: number;
  code: string;
  /** Plain words for what it waits on. */
  what: string;
  /** Why, in the run's own words; empty when the record does not say. */
  why: string;
  /** When its next step is due, in epoch seconds. */
  until: number;
  /** When the wait began, in epoch seconds. */
  since: number;
  /** What happens next. */
  next: string;
}

/** One real run the nightly replay found would still hang under the current rules. */
export interface ReplayHang {
  run_id: string;
  title: string;
  why: string;
}

/** The last nightly replay of this install's own overdue runs. It stays in the install. */
export interface WaitReplay {
  /** When it ran, in epoch seconds. */
  at: number;
  replayed: number;
  settled: number;
  hangs: ReplayHang[];
}

export interface OpenWaits {
  waits: OpenWait[];
  /** Null before the first nightly replay. */
  replay: WaitReplay | null;
}

export interface StaleActivity {
  /** With a repository: its plan. */
  plan: StalePlan | null;
  /** Every repository's plan (the one repository's when asked for one). */
  plans?: StalePlan[];
  log: StaleLogEntry[];
  kept_open: StaleKeptOpen[];
}

/** What starts a review of a person's pull request: the label, or every pull request. */
export type ReviewTrigger = "label" | "every_pr";

export interface ReviewerConfig {
  enabled: boolean;
  label: string;
  /** "label" (the default): only pull requests carrying `label`. "every_pr": every pull request opened, readied or pushed to; the label still asks by hand. */
  trigger: ReviewTrigger;
  killed: boolean;
  instructions: string;
  auto_merge: boolean;
  merge_method: string;
  require_human_approval: boolean;
  auto_tag: boolean;
  tag_mode: string;
  tag_prefix: string;
  tag_batch_minutes: number;
  health_check: boolean;
  verify_tests: boolean;
  /** New or changed behavior must come with new/updated tests (blocking finding). */
  require_tests: boolean;
  /** Reviewer picks CI labels (e.g. E2E areas, staging deploy) from what the PR changes. */
  auto_labels: boolean;
  /** Labels it may add: exact names or PREFIX*, comma-separated. */
  auto_label_allow: string;
  /** One rule per line: `pattern -> companion, companion`. */
  auto_label_requires: string;
  /** When to use which label (free text for the reviewer). */
  auto_label_guide: string;
  /** Write + publish release notes when CoderHelm cuts a release tag. */
  release_notes: boolean;
  /** Only tags on this branch get notes; empty = the default branch. */
  release_notes_branch: string;
  release_notes_confluence_space: string;
  /** Confluence page id the changelog lives under; empty = no Confluence step. */
  release_notes_confluence_parent_id: string;
  release_notes_confluence_container: string;
  /** HTTPS webhook that emails the notes (e.g. Atlassian Automation); empty = no email. */
  release_notes_email_webhook_url: string;
  /** Write-only: sent as X-Automation-Webhook-Token. Empty on save = keep the stored one. */
  release_notes_email_webhook_secret?: string;
  /** Read-only: whether a secret is stored. */
  release_notes_email_webhook_secret_set?: boolean;
  /** Set true on save to remove the stored secret. */
  release_notes_email_webhook_secret_clear?: boolean;
  /** Repo path of the writing guide; empty = auto-detect. */
  release_notes_guide: string;
  release_notes_instructions: string;
  deploy_label: string;
  /** Workflows that deploy though their names don't say where: `file.yml=production`, comma separated. */
  deploy_workflows?: string;
  health_log_groups: string[];
  reminders_enabled: boolean;
  /** Where reminders and release notes failures post. Read only: shown as a hint. */
  webhooks?: WebhooksView;
  reminder_cooldown_hours: number;
}

export interface ReviewRatingComment {
  by: string;
  text: string;
  rating?: string;
  at: string;
}

export interface Review {
  sk: string;
  repo: string;
  pr_number: number;
  head_sha: string;
  verdict: string;
  risk: string;
  body: string;
  posted_as: string;
  trigger: string;
  action_summary: string;
  thumbs_up: number;
  thumbs_down: number;
  rating_comments: ReviewRatingComment[];
  created_at: string;
  /** Team standards the review was given in full ("Always apply"). */
  applied_standards?: string[];
  /** One line on why the review approved or requested changes, naming the findings that decided it (empty on older reviews). */
  verdict_reason?: string;
  /** The PR's title when the review was written (empty on older reviews). */
  pr_title?: string;
  /** The findings, one object each (null on older reviews: read them from `body`). */
  findings?: ReviewFinding[] | null;
  /** The session (review job) that produced this review (`getReviewSession`); null when its session page doesn't exist (missing on older backends). */
  session_id?: string | null;
}

/** One finding of a review, as the reviewer kept it. */
export interface ReviewFinding {
  /** blocking · high · medium · low · nit */
  severity: string;
  /** What it rests on: defect · concern · question. */
  kind?: string;
  /** It holds the merge (the verdict requests changes for it). */
  blocks?: boolean;
  file: string;
  line: number;
  title: string;
  body: string;
}

/** One line of the auto-merge checklist ("CI green", "Waiting for a person's approval"). */
export interface MergeChecklistLine {
  mark: "done" | "waiting" | "blocked";
  text: string;
}

/**
 * One PR the reviewer handles, with the one status it shows. Every field past
 * the key may be missing (older backends, records written before a field existed).
 */
export interface LivePr {
  repo: string;
  pr_number: number;
  pr_title?: string;
  /** reviewing · queued · retrying · waiting_ci · ci_failing · waiting_people · merge_blocked · merge_conflict · paused · failed · stalled · merged · closed · new_commits · skipped · reviewed */
  status?: string;
  /** active (being reviewed or queued) · waiting · done */
  group?: "active" | "waiting" | "done" | string;
  updated_at?: string;
  review?: {
    phase?: string;
    kind?: "review" | "question" | string;
    trigger?: string;
    head_sha?: string;
    attempt?: number;
    reason?: string;
    queued_at?: string;
    started_at?: string;
    finished_at?: string;
  } | null;
  gate?: {
    state?: string;
    detail?: string;
    head_sha?: string;
    armed_at?: string;
    checklist?: MergeChecklistLine[];
    stopped?: GateStop | null;
    /** Who merged the PR, once merged ("" when unknown). */
    merged_by?: string;
    /** When the backend last read this PR on GitHub ("" never). */
    synced_at?: string;
  } | null;
}

/** Filters for `GET /api/prs`; every one optional. */
export interface PrsQuery {
  org?: string;
  repo?: string;
  turn?: PrTurn | "";
  state?: string;
  person?: string;
  q?: string;
  view?: PrView | "";
  /** Plain statuses, comma separated: what an overview group opens. */
  status?: string;
  /** A link from the old overview: one of its stages. */
  stage?: PrStage | "";
  /** Open past the scope's cycle-time percentile: `p85` or `p95`. */
  past?: "p85" | "p95" | "";
  limit?: number;
  cursor?: string;
}

/** Who has the next move on a pull request. "you" is "person" seen by the viewer. */
export type PrTurn = "you" | "person" | "coderhelm" | "machines" | "done";

/** The saved views every team has. */
export type PrView = "my_turn" | "coderhelm_working" | "needs_decision" | "ready" | "stale";

/** Exactly one per pull request, first match wins (the server decides). */
export type PrState =
  | "merged" | "closed" | "in_queue" | "left_queue" | "coderhelm_working" | "needs_decision" | "draft" | "waiting_on_pr"
  | "conflicts" | "checks_failing" | "changes_requested" | "re_review" | "needs_reviewer" | "needs_review"
  | "needs_code_owner" | "open_threads" | "checks_running" | "ready_auto_merge" | "ready_to_merge" | "unknown";

/** Where a rule behind the next step is set. */
export type PrRuleSource = "repo_rule" | "codeowners" | "required_check" | "team_rule" | "branch_rule";

export interface PrNext {
  code: string;
  /** The needs sentence: the block, then who. */
  text: string;
  /** `coderhelm`, `ci`, `queue`, `nobody`, `author`, `person:<login>`, `team:<org>/<slug>`. */
  from: string[];
  since?: string | null;
  rule?: PrRuleSource | string | null;
}

export interface PrPerson {
  login: string;
  /** author, committer, reviewer, commenter, requested, requester, coderhelm */
  roles: string[];
  coderhelm?: boolean;
}

export interface PrLink {
  /** stack_base, stack_child, plan, depends */
  kind: string;
  repo: string;
  number: number;
  url?: string;
  state?: PrState | string | null;
}

/** One open pull request as the list shows it. Fields past the key may be missing on older backends. */
export interface PrRow {
  key: string;
  org: string;
  repo: string;
  number: number;
  title: string;
  url?: string;
  author: { login: string; coderhelm?: boolean };
  /** The person a CoderHelm pull request is for. */
  for?: string | null;
  draft?: boolean;
  base?: string;
  head?: string;
  created_at?: string;
  updated_at?: string;
  state: PrState | string;
  state_label?: string;
  /** The one plain status (`PrStatus`); null once merged or closed. Older backends send `stage` instead. */
  status?: PrStatus | string | null;
  /** Who approved it, and what to say when nobody did. */
  approval?: PrApproval | null;
  /** Sent by backends before the plain statuses. */
  stage?: PrStage | string | null;
  /** Left draft, else created: every age starts here. */
  ready_at?: string | null;
  turn: PrTurn | string;
  next: PrNext;
  /** stale, stacked, agent_authored, large */
  modifiers?: string[];
  people?: PrPerson[];
  checks?: { total: number; passed: number; failed: number; running: number; required_failed?: string[]; known?: boolean } | null;
  reviews?: { approvals: number; required: number; changes_requested_by?: string[]; requested?: string[]; coderhelm_verdict?: string | null } | null;
  conflict?: boolean | null;
  open_threads?: number;
  labels?: string[];
  size?: { additions: number; deletions: number } | null;
  last_action?: { actor: string; text: string; at: string } | null;
  coderhelm?: { run_id?: string | null; session_id?: string | null; round?: number; working?: boolean; what?: string } | null;
  links?: PrLink[];
  waiting_since?: string | null;
}

export interface PrSource {
  name: string;
  read: "ok" | "held" | "failed" | string;
  detail?: string;
}

/** One organization's reading of its closed and merged pull requests into history. */
export interface PrBackfill {
  owner: string;
  months_read: number;
  months_total: number;
  done: boolean;
  paused_until?: string | null;
  paused_why?: string | null;
  /** Pull requests read so far, per repo. */
  repos?: Record<string, number>;
  updated_at?: string | null;
}

export interface PrsPage {
  prs: PrRow[];
  total: number;
  next?: string | null;
  counts?: {
    turn?: Partial<Record<PrTurn, number>>;
    state?: Record<string, number>;
    repo?: Record<string, number>;
    org?: Record<string, number>;
    views?: Partial<Record<PrView, number>>;
  };
  viewer?: string | null;
  synced_at?: string | null;
  sources?: PrSource[];
  /** History reading per organization; absent or empty shows nothing. */
  backfill?: PrBackfill[];
}

/** A pull request's one plain status (`common::pr_needs::Status` on the
 * server): the same code and label on the overview, the list, the detail,
 * For you, Chat and the API. */
export type PrStatus =
  | "ready" | "needs_answer" | "review" | "changes" | "checks_failing" | "conflicts" | "waiting_on_pr"
  | "checks_running" | "coderhelm" | "merging" | "draft" | "forgotten" | "unknown";

/** The old overview's stages: links made before the plain statuses still carry one. */
export type PrStage = "draft" | "first_review" | "in_review" | "blocked" | "coderhelm_working" | "approved";

/** Who stands behind a pull request: said beside "Ready to merge" so it never reads as approved when nobody approved it. */
export interface PrApproval {
  /** people, coderhelm, github, reviewed, nobody, unknown */
  by: string;
  text: string;
}

/** A metric the backend can't give yet, and why. Nothing is estimated in its place. */
export interface OverviewMissing {
  path: string;
  reason: "history" | "not_recorded" | "few" | "unavailable" | string;
  text: string;
}

/** Data GitHub didn't return, by kind: what is built from it reads "Not available", never zero. */
export interface OverviewUnavailable {
  what: "reviews" | "checks" | "rules" | string;
  label: string;
  prs: number;
  repos: number;
  repo_names?: string[];
  needs: string;
  text: string;
}

/** One open pull request named in a group. */
export interface OverviewPr {
  key: string;
  repo: string;
  number: number;
  title: string;
  url?: string;
  coderhelm?: boolean;
  /** Who has to act: the only place a login appears. */
  owner?: string | null;
  owner_kind?: "person" | "team" | null;
  /** Said where a name would be when no one person holds it. */
  who?: string | null;
  note?: string;
  waiting_since?: string | null;
  /** How long it has waited where it is, when the answer was made. */
  waited_secs?: number;
  /** The comment that asks CoderHelm to fix it, on its own pull requests. */
  ask?: string | null;
}

/** Every open pull request of one plain status. */
export interface OverviewGroup {
  code: PrStatus | string;
  label: string;
  count: number;
  stuck?: boolean;
  moving?: boolean;
  why: string;
  act?: string;
  prs: OverviewPr[];
  more: number;
}

export interface OverviewForgotten extends OverviewGroup {
  drafts: number;
  text: string;
}

/** Half within `half_secs`, most (85 in 100) within `most_secs`. */
export interface OverviewUsual {
  half_secs: number;
  most_secs: number;
  of: number;
}

export interface OverviewDot {
  key: string;
  repo: string;
  number: number;
  title: string;
  url?: string;
  status: PrStatus | string;
  label: string;
  age_secs: number;
  coderhelm?: boolean;
}

export interface MergeTally {
  rate: number | null;
  merged: number;
  dropped: number;
  cleaned_up: number;
  replaced: number;
  closed: number;
}

export type ClosedFate = "dropped" | "cleaned_up" | "replaced";

export interface ClosedPr {
  key: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  fate: ClosedFate | string;
  why: string;
  by?: { repo: string; number: number; url: string } | null;
  author_type: string;
  closed_at: string;
}

/** The merge rate, one definition (`common::merge_rate`). */
export interface OverviewMergeRate {
  days: number;
  now: MergeTally;
  before: MergeTally;
  people: { now: MergeTally; before: MergeTally } | null;
  coderhelm: { now: MergeTally; before: MergeTally } | null;
  merged_week: number;
  merged_week_before: number;
  text: string;
  rest: string;
  weekly: string;
  split: string;
  burst: { count: number; at: string } | null;
  rule: string;
  closed: ClosedPr[];
  /** The newest merged ones (at most 50); absent from older servers. */
  merged_prs?: MergedPr[];
}

/** A merged pull request named by a trend: how long it took from ready for review to merged. */
export interface MergedPr {
  key: string;
  repo?: string;
  number?: number;
  title: string;
  url: string;
  secs?: number | null;
  merged_at?: string | null;
  author_type?: string;
  coderhelm?: boolean;
}

/** One pull request open at the end of a week of the open trend. */
export interface WeekOpenPr {
  key: string;
  title: string;
  url: string;
  open_secs: number;
  still_open: boolean;
}

export type TrendTone = "better" | "worse" | "same";

export interface OverviewSpeed {
  text: string;
  tone: TrendTone;
  half_secs: number;
  /** `prs`: the month's slowest (at most 10); absent from older servers. */
  series: { label: string; secs: number; merged: number; prs?: MergedPr[] }[];
}

export interface OverviewOpenTrend {
  text: string;
  tone: TrendTone;
  open: number;
  before: number;
  weeks: number;
  /** `prs`: the oldest open that week (at most 10), `more` the rest; absent from older servers. */
  series: { day: string; open: number; prs?: WeekOpenPr[]; more?: number }[];
}

/** How a kept-looking merge was undone: reverted, or fixed by a later pull request within the window. */
export interface KeptUndone {
  revert: boolean;
  key: string;
  url: string;
  at: string | null;
  reason: string;
}

export interface KeptPr {
  key: string;
  title: string;
  url: string;
  coderhelm: boolean;
  merged_at: string | null;
  undone: KeptUndone | null;
}

export interface KeptWeek {
  start: string;
  people: number;
  coderhelm: number;
  undone: number;
  settled: boolean;
  prs: KeptPr[];
  more: number;
}

export interface KeptSide {
  merged: number;
  undone: number;
  rate: number | null;
  prs: KeptPr[];
}

export interface KeptSpeedSide {
  merged: number;
  half_secs: number | null;
  p90_secs: number | null;
  /** How long until a person's first review (CoderHelm's own review never counts); null on fewer than 5. */
  first_review_secs: number | null;
  /** How many of them a person reviewed; absent from older servers. */
  first_review_of?: number;
}

/** One pull request behind an insight, with what to say beside it. */
export interface InsightPr {
  key: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  coderhelm: boolean;
  note: string;
}

/** What changed, why, and what would help (`common::pr_insights`). */
export interface InsightItem {
  kind: "repo_review_wait" | "merge_time" | "coderhelm_wait" | "coderhelm_unreviewed" | "big_prs" | "stale_pile" | string;
  key: string;
  headline: string;
  evidence: string;
  help: string;
  /** How many pull requests stand behind it; `prs` lists at most 20, `more` the rest. */
  count: number;
  prs: InsightPr[];
  more: number;
  /** A small supporting line, oldest week first; empty when it wouldn't help. */
  spark?: { label: string; secs: number; n: number }[];
  /** The number to read first and what it is set against; absent from older servers. */
  figure?: InsightFigure | null;
  /** The small chart behind it; null when there is too little to draw. */
  chart?: InsightChart | null;
}

export interface InsightFigure {
  unit: "secs" | "count" | string;
  now: number;
  now_label: string;
  was: number | null;
  was_label: string;
}

export interface InsightChart {
  /** `line`: one or two weekly series, oldest first; `bars`: one series of counts. */
  kind: "line" | "bars" | string;
  unit: "secs" | "count" | string;
  series: { name: string; points: { label: string; value: number | null; n: number }[] }[];
}

export interface OverviewInsights {
  days: number;
  /** At most five, the strongest first; empty when nothing stands out. */
  items: InsightItem[];
  /** "Nothing unusual in the last 30 days." when `items` is empty. */
  empty: string;
}

/** The headline figure: pull requests merged and kept, a week (`common::pr_kept`). */
export interface OverviewKept {
  window_days: number;
  measured_from: string;
  weeks: KeptWeek[];
  avg: number | null;
  avg_before: number | null;
  tone: "better" | "worse" | "steady" | null;
  text: string;
  change: string;
  ai: { share: number; share_before: number | null; text: string } | null;
  rework: { weeks: number; from: string; to: string; people: KeptSide; coderhelm: KeptSide; text: string } | null;
  speed: { days: number; people: KeptSpeedSide | null; coderhelm: KeptSpeedSide | null } | null;
  detail: string;
}

export interface OverviewAlert {
  kind: "main_red" | "security_late" | "security_unfixed" | "around_rules" | string;
  text: string;
  detail?: string;
  url?: string;
  prs: { key: string; repo: string; number: number; title: string; url: string }[];
}

export interface OverviewRepo {
  repo: string;
  open: number;
  ready: number;
  stuck: number;
  forgotten: number;
  merged: number;
  half_secs: number | null;
}

/** `GET /api/prs/overview`: where every open pull request is, in plain words. */
export interface PrsOverview {
  scope: { org: string | null; repo: string | null; orgs?: string[] };
  generated_at?: string;
  total: number;
  headline: {
    text: string;
    detail: string;
    ready: number;
    stuck: number;
    review: number;
    moving: number;
    draft: number;
    forgotten: number;
    unknown: number;
  };
  groups: OverviewGroup[];
  forgotten: OverviewForgotten | null;
  ages: {
    dots: OverviewDot[];
    shown: number;
    usual: OverviewUsual | null;
    longer: number | null;
    text: string;
  };
  /** Absent from older servers. */
  kept?: OverviewKept | null;
  /** Absent from older servers; null while the history is still being read. */
  insights?: OverviewInsights | null;
  better: {
    rate: OverviewMergeRate | null;
    speed: OverviewSpeed | null;
    open: OverviewOpenTrend | null;
  };
  alerts: OverviewAlert[];
  details: {
    usual: { label: string; usual: OverviewUsual | null; days: number }[];
    borrowed: boolean;
    reviewed: { merged: number; people: number; coderhelm: number; nobody: number; unknown: number };
    checks: { check: string; repo: string; holding: number; retried: number }[];
    repos: OverviewRepo[];
    days: number;
  };
  history_read: boolean;
  missing: OverviewMissing[];
  unavailable: OverviewUnavailable[];
  synced_at?: string | null;
  sources?: PrSource[];
  /** The team's first read of every open pull request (outside the cache). */
  first_read?: { reading?: boolean; repos_read?: number; repos_total?: number; done?: boolean; outcome?: string | null } | null;
}

/** A team's pull request settings: sensitive paths per repository, the
 * security deadlines, and the opt-in digest and nudges (both off by default). */
export interface PrSettings {
  sensitive: Record<string, string[]>;
  sla: { critical: number; high: number; medium: number; low: number };
  digest: { enabled: boolean; channel: "slack" | "teams" | "email" | ""; to: string[] };
  nudges: { enabled: boolean };
  updated_at?: number;
  updated_by?: string;
}

export interface PrChecklistLine {
  key: string;
  mark: "done" | "waiting" | "blocked" | "none" | string;
  text: string;
  source?: PrRuleSource | string | null;
}

export interface PrLedgerSpan {
  /** coderhelm, ci, queue, nobody, person:<login> */
  who: string;
  from: string;
  to?: string | null;
  secs: number;
}

export interface PrTimelineEvent {
  at: string;
  actor: string;
  coderhelm?: boolean;
  kind: string;
  text: string;
  run_id?: string | null;
}

export interface PrRun {
  run_id: string;
  title: string;
  status: string;
  started_at?: string | null;
  ended_at?: string | null;
  url?: string;
}

export type RiskMode = "off" | "watch" | "approve";
export type RiskLevel = "low" | "medium" | "high";

/** A pull request's risk at one commit, and whether the policy would let it be approved without a person. */
export interface RiskRating {
  repo: string;
  number: number;
  title: string;
  author: string;
  head_sha: string;
  base: string;
  risk: RiskLevel;
  reasons: { about: string; level: RiskLevel; text: string }[];
  would_approve: boolean;
  /** What stands in the way of an approval; empty when the policy allows it. */
  blocked_by: string[];
  policy: { from_file: boolean; base_sha: string; error?: string | null };
  rated_at: string;
  approved_by_coderhelm: boolean;
  people: { approved_by: string[]; changes_by: string[]; merged: boolean; closed: boolean; reverted_by?: number | null };
  /** How what the policy would do sits beside what people did. */
  beside: "open" | "same" | "people_disagreed" | "left_to_people";
}

export interface PrRisk {
  /** none: CoderHelm hasn't rated it. */
  state: "rated" | "none";
  mode: RiskMode;
  rating?: RiskRating | null;
}

export interface PrRisks {
  days: number;
  counts: { rated: number; would_approve: number; same: number; people_disagreed: number; open: number; low: number; medium: number; high: number };
  pull_requests: RiskRating[];
  /** Repositories (lower case) an admin set; every other one has `default_mode`. */
  modes: Record<string, RiskMode>;
  default_mode: RiskMode;
  policy_path: string;
  may_change: boolean;
}

/** What CoderHelm does on a pull request it was asked to get ready to merge. */
export interface PrCare {
  /** off: nobody asked. refused: this answer changed nothing, and `message` says why. */
  state: "off" | "on" | "stopped" | "handed_over" | "finished" | "refused";
  message: string;
  reason?: string | null;
  care?: {
    status: string;
    run_id?: string | null;
    started_by: string;
    started_at: string;
    /** Checks red because of the pull request, and red on its base branch too. */
    red: string[];
    red_on_base: string[];
    base: string;
    open_comments: number;
    needs?: string | null;
    tried: string[];
    /** Why a fix that is written isn't pushed yet. */
    unpushed?: string | null;
  } | null;
}

/** Keeping pull requests ready: the person's own switch and the repositories an admin turned it off for. */
export interface PrCareSettings {
  mine: boolean;
  github_login?: string | null;
  repos_off: string[];
}

export interface PrDetail {
  pr: PrRow;
  checklist: PrChecklistLine[];
  ledger: { open_secs: number; spans: PrLedgerSpan[]; totals: { who: string; secs: number }[] };
  timeline: PrTimelineEvent[];
  runs: PrRun[];
  synced_at?: string | null;
}

/** A person's stop of auto-merge. `by` is a GitHub login when `is_login`, else the user's email. */
export interface GateStop {
  by: string;
  is_login?: boolean;
  /** comment · dashboard */
  via: string;
  at: string;
}

/** One stop or re-arm in a gate's audit log. */
export interface GateControlEntry {
  /** stop · rearm */
  action: string;
  by: string;
  is_login?: boolean;
  via: string;
  at: string;
  /** stopped · rearmed · recheck */
  outcome?: string;
}

export type GateAction = "stop" | "rearm";

/** GET /api/reviewer/gate: one PR's auto-merge gate. */
export interface GateDetail {
  repo: string;
  pr_number: number;
  pr_title?: string;
  /** The latest review job's session (`getReviewSession`); empty before any. */
  session_id?: string;
  auto_merge: boolean;
  status?: string;
  group?: string;
  can_control?: boolean;
  gate: {
    state?: string;
    detail?: string;
    head_sha?: string;
    armed_at?: string;
    updated_at?: string;
    checklist?: MergeChecklistLine[];
    stopped?: GateStop | null;
    /** Newest first. */
    controls?: GateControlEntry[];
  } | null;
}

/** One step a review went through. */
export interface SessionStep {
  /** RFC 3339. */
  at: string;
  /** What happened, in one line. */
  text: string;
  /** More about it; empty when there is nothing more. */
  detail: string;
}

/**
 * GET /api/reviewer/session: one review job, step by step. Each job has its
 * own session, so an older check on a PR keeps showing its own review.
 */
export interface ReviewSession {
  id: string;
  /** owner/name */
  repo: string;
  pr_number: number;
  pr_title: string;
  head_sha: string;
  /** label · push · rerequest · reply · … */
  trigger: string;
  /** review · question */
  kind: string;
  /** reviewing · done · skipped · retrying · failed · stalled */
  status: string;
  /** True while the review is still running. */
  in_flight: boolean;
  /** Which try this job is, from 0. */
  attempt: number;
  started_at: string;
  /** Empty while it runs. */
  finished_at: string;
  /** Why it ended without a review; empty otherwise. */
  reason: string;
  /** APPROVE · REQUEST_CHANGES; empty until there is one. */
  verdict: string;
  /** How many findings the review kept, once there is a verdict. */
  findings?: number | null;
  /** The review posted on GitHub; empty when nothing new was posted. */
  review_url: string;
  check_run_id?: number | null;
  /** Oldest first. */
  steps: SessionStep[];
  /**
   * What the reviewer did while it read the PR, in groups of one kind
   * ("Search 3 times", "View 4 files") and the notes it wrote. Oldest first;
   * live while it runs. Only where it looked, never what it read.
   */
  activity?: ActivityGroup[];
  /** Steps left out of `activity` past the review's cap. */
  activity_dropped?: number;
  /** The "PR Overview" the review posted, once there is one. */
  overview?: ReviewOverview | null;
  /** The review this session posted (`getReview`'s `sk`); missing before one is posted and on older backends. */
  review_sk?: string | null;
  /** The checks the review ran on the change; null while it runs, when it ran none, and on older sessions. */
  verification?: SessionVerification | null;
  /** What the review's model calls cost, in US dollars; null on older sessions. Shown only on Settings, Budget. */
  cost_usd?: number | null;
  /** New input plus output tokens of the review's model calls; null on older sessions. */
  tokens?: number | null;
  /** This session read one part of a large PR; the review goes on in a new session. */
  goes_on?: boolean;
}

/** The review's verification run: each command, and what it left to the PR's CI. */
export interface SessionVerification {
  /** passed · failed (holds the merge) · incomplete (some couldn't run: CoderHelm's own problem) · off */
  outcome: string;
  checks: SessionCheck[];
  /** Why the run as a whole couldn't run; empty when it ran. */
  note: string;
  /** What wasn't run here, and why. */
  left_out: string[];
}

/** One command of the verification run. */
export interface SessionCheck {
  /** install · check · test */
  kind: string;
  /** The package's folder, "." for the root. */
  dir: string;
  cmd: string;
  /** passed · failed · couldnt_run · skipped */
  result: string;
  /** Why it failed or couldn't run; empty when it passed. */
  why: string;
}

/** One entry of an activity group: a query, a `path:lines`, a comment's place. */
export interface ActivityItem {
  /** RFC 3339. */
  at: string;
  /** Empty for a tool shown by its name only. */
  label: string;
  /** A comment's title, or the tool's name in words. */
  detail: string;
  failed: boolean;
}

/** Consecutive steps of one kind, or one note the reviewer wrote. */
export interface ActivityGroup {
  /** search · view · find · lookup · note · comment */
  kind: string;
  /** "Search 3 times", or a note's heading. */
  title: string;
  started_at: string;
  ended_at: string;
  /** A note's sentences. */
  text: string;
  items: ActivityItem[];
}

export interface OverviewFile {
  path: string;
  description: string;
}

/** One group of the overview's reading order. */
export interface ReviewReadingGroup {
  title: string;
  /** Why these files go together, or why to read them here. May be empty. */
  why: string;
  /** Changed files in this group; each file is in one group only. */
  files: string[];
}

/** Code the pull request moved from one file to another unchanged. */
export interface ReviewMovedCode {
  from: string;
  to: string;
  lines: number;
}

/** The "PR Overview" a review leads with on GitHub. */
export interface ReviewOverview {
  /** What the PR does, in one sentence. */
  summary: string;
  changes: string[];
  /** One line per changed file, in the diff's order (at most 100). */
  files: OverviewFile[];
  files_total: number;
  /** The files in the order to read them. Empty on older reviews, or when the reviewer gave none. */
  groups?: ReviewReadingGroup[];
  /** Code moved between files unchanged, largest first. */
  moves?: ReviewMovedCode[];
}

export interface GateControlResult {
  /** stopped · already_stopped · rearmed · rechecking · finished · off */
  status: string;
  ok: boolean;
  message: string;
}

export interface TeamUser {
  user_id: string;
  email: string | null;
  github_login: string | null;
  avatar_url: string | null;
  role: string;
  name: string | null;
  status?: string;
  updated_at: string | null;
}

/** Which models planned and coded a run, and why when one wasn't the one asked (`GET /api/runs/:id`). */
export interface RunModels {
  planned_with: string;
  /** "Sonnet 5.6: your Claude plan doesn't include Opus 5.6"; "" when it ran on the one asked. */
  plan_model_note: string;
  coded_with: string;
  code_model_note: string;
}

/** Where a run's plan is written, and why (`GET /api/runs/:id`). `on` is "" until decided. */
export interface RunPlanWhere {
  on: "mac" | "cloud" | "";
  /** `runner_api::plan_here::PlanReason`. */
  reason: string;
  /** The reason in words: "your Mac was offline". */
  reason_words?: string;
  machine: string;
  /** As the person reads it: "~/code". */
  folder: string;
  /** The one-off choice for this run, from the give or the run page. */
  choice: "mac" | "cloud" | "";
  state: "waiting" | "running" | "done" | "";
}

/**
 * Which models planned and coded a run, and where its plan was written: on
 * `GET /api/runs/:id` from the platform release that adds them. Kept off
 * `Run` until the public document has them (src/lib/api-contract.ts holds
 * `Run` to it); read with `planFieldsOf`.
 */
export interface RunPlanFields {
  models?: RunModels;
  plan_where?: RunPlanWhere;
}

/** A run's planning fields, when its server sends them. */
export function planFieldsOf(run: object): RunPlanFields {
  const r = run as RunPlanFields;
  return { models: r.models, plan_where: r.plan_where };
}

export interface Run {
  run_id: string;
  status: string;
  ticket_source?: string;
  ticket_id: string;
  title: string;
  repo: string;
  pr_url?: string;
  pr_number?: number;
  cost_usd?: number;
  tokens_in?: number;
  tokens_out?: number;
  duration_s?: number;
  created_at: string;
  current_pass?: string;
  /** How the run was started and by whom; older backends leave it out. */
  trigger?: RunTrigger;
}

/** A run as the runs list returns it (`RunSummary`). */
export interface RunListItem extends Run {
  /** Held by the team's monthly token limit: shown as paused, never as waiting on a person. Older backends leave it out. */
  pause?: RunPause | null;
  /** Where it runs. Null while that isn't decided or known; older backends leave it out. */
  place?: RunPlace | null;
}

/** What started a run, as the runs list filters it. */
export type RunTriggerKind = "jira" | "github" | "coderhelm" | "alert" | "plan" | "dashboard" | "chat";

/** How a run was started, worked out by the gateway. */
export interface RunTrigger {
  /** A kind this dashboard doesn't know reads as CoderHelm's own work. */
  kind: RunTriggerKind | (string & {});
  /** "Jira", "GitHub issue", "Started by CoderHelm · flaky test", … */
  label: string;
  /** The ticket key, "#42", or a plan's, alert's or log group's name. */
  ref?: string | null;
  /** A dashboard path ("/tests/test?id=…") or an https address. */
  ref_url?: string | null;
  /** The person who started it; null for CoderHelm's own work. */
  by?: string | null;
}

export interface CloseRunRequest {
  /** A preset ("Not needed", "Duplicate", …) and the optional note, as one line. */
  reason?: string;
  /** Also close the run's pull request on GitHub, with a comment. */
  close_pr?: boolean;
}

export interface CloseResult {
  run_id: string;
  outcome: "closed" | "already_closed" | "refused" | "not_found" | "failed";
  /** For a person to read. */
  message: string;
  prs_closed?: number[];
  prs_not_closed?: number[];
}

export interface BulkCloseAnswer {
  results: CloseResult[];
  closed: number;
  already_closed: number;
  failed: number;
}

/** One public value a repository's code generators read in the sandbox. */
export interface CodegenVar {
  name: string;
  value: string;
}

/** A run stopped before its pull request: a generator needed public values the repo doesn't set. */
/** What a run waiting on a person (`needs_input`) waits for: one named action. */
export interface RunWaitingOn {
  /** What to do, in plain words ("Review pull request #12"). */
  action: string;
  /** Why, or what is still open. May be empty. */
  detail: string;
  /** Where to do it (the pull request, the ticket), when known. */
  url?: string | null;
  /** When the wait started. */
  since?: string | null;
  /**
   * Set when the run waits on the team's monthly token limit rather than on a
   * person: it starts again by itself. Older backends leave it out.
   */
  pause?: RunPause | null;
}

/**
 * A run held by the monthly token limit. `token_limit`: it stopped mid-run at
 * the limit. `token_room`: a new run waits because the room left is less than
 * a run like it takes. `daily_limit`: a daily limit (its feature's, the
 * team's, or the feature turned off) refused a call; `limit` names who it
 * holds, `max` is the limit in cents (0: turned off), and it goes on at the
 * day's turn.
 */
export interface RunPause {
  kind: "token_limit" | "token_room" | "daily_limit" | (string & {});
  /** The limit's label ("new tokens"). */
  limit: string;
  /** Tokens used this month. */
  used: number;
  /** The limit. */
  max: number;
  /** `token_room` only: tokens left this month. */
  room?: number | null;
  /** `token_room` only: about what a run like this takes. */
  need?: number | null;
  /** When it starts again by itself: 00:00 UTC on the 1st of next month. */
  resumes_at: string;
  /** The gateway's own sentence, with the time in UTC. */
  line: string;
  /** Where the limit is set ("/settings/budget"). */
  settings_path: string;
}

/** Why a finished run's pull request is still a draft. */
export interface RunDraftHold {
  /** `held` (a person must act; the run is `needs_input`), `waiting` (settles by itself) or `failed` (GitHub refused to mark it ready). */
  kind: "held" | "waiting" | "failed" | (string & {});
  /** The run page's line, ready to show. */
  summary: string;
  /** Each reason, with what to do about it. */
  reasons: RunDraftHoldReason[];
  pr_number: number;
  /** When it was first held for these reasons. */
  since?: string | null;
  /** A person must act: a reason only a person has (the platform's typed hand-off). Older gateways leave it out. */
  needs_person?: boolean | null;
  /** When CoderHelm looks again and what happens then, one sentence. Older gateways leave it out. */
  until?: string | null;
}

/** Where a finished run's pull request stands on its way to merge: the one reason that is true now. */
export interface RunMergeStanding {
  /**
   * Stable code: `merged`, `closed`, `reviewing`, `fixing_review`, `review_changes_requested`, `checks_running`, `checks_failing`,
   * `checks_wait_outside` (a failing check that only something outside the code turns green: `text` names it, `next` says what to do),
   * `conflict`, `conflict_refused`, `draft`, `auto_merge_off`, `needs_person_approval`, `repo_requires_person_review`, `building_plan`,
   * `plan_needs_access` or `merging`. A newer server can send one that isn't here.
   */
  code: string;
  /** What is true now, one sentence. */
  text: string;
  /** What happens next, one sentence. */
  next: string;
  /** A person has to act for the merge to happen. */
  needs_person: boolean;
  /** Approving reviews from people the repository's rule requires (`needs_person_approval`, `repo_requires_person_review`); absent when not known. */
  approvals?: number | null;
  /** Where the rule is set, when a setting decides it: a dashboard path or a GitHub URL. */
  link?: string | null;
  /** CoderHelm's own work on what this names has ended: nothing may promise more of it. Missing when the server doesn't say. */
  ended?: boolean;
  /** What a check outside the code waits on (`checks_wait_outside`). Missing when the server doesn't send it: `text` and `next` still say it. */
  outside?: RunOutsideCause | null;
}

/** What a failing check waits on that no code change gives it. */
export interface RunOutsideCause {
  /** `outside`: a change somewhere else; `permission`: a GitHub permission CoderHelm's app lacks. */
  class: "outside" | "permission" | (string & {});
  /** What must change, or the permission's name. */
  what: string;
  /** Where the change is made, or what the permission is for. */
  place: string;
  /** CoderHelm starts the check again by itself. */
  starts_again: boolean;
}

/** One preview or end-to-end check's result on the pull request's head. */
export interface RunPreviewCheck {
  name: string;
  outcome: "passed" | "failed" | "running" | "skipped" | (string & {});
  url: string;
}

/** One page of the preview, captured at one width. */
export interface RunPreviewShot {
  /** The page's path (`/join`). */
  page: string;
  width: "desktop" | "phone" | (string & {});
  /** The image's address. */
  src: string;
}

/** Where the preview of a web change stands on the pull request's head. */
export interface RunPreview {
  stage: "not_needed" | "triggered" | "deploying" | "ready" | "checked" | "failed" | "blocked" | (string & {});
  url: string;
  /** Labels CoderHelm added to start the preview. */
  labels_added: string[];
  checks: RunPreviewCheck[];
  shots: RunPreviewShot[];
  /** One line: why there is no preview, what blocks it, or why no page was captured. */
  why: string;
  /** The change needs a new or updated end-to-end spec, and has one. */
  e2e_required: boolean;
  e2e_covered: boolean;
}

/** One assertion of a UI proof scenario on one side. */
export interface RunUiProofAssertion {
  /** What a person sees, as the scenario says it. */
  says: string;
  /** What is done right before it, in words. */
  does?: string[];
  /** True passed, false failed, null couldn't check. */
  passed: boolean | null;
  /** Why it failed or wasn't run. */
  error: string;
  /** The frame at 1280 wide, cut to what the assertion is about, by name (`getUiProofMedia` gives its address), or a simulator's by its address on GitHub; empty when none was kept. */
  desktop: string;
  /** The frame at 390 wide (never a simulator's); empty when none was kept. */
  phone: string;
  /** The whole viewport at 1280 wide, the frame's context. */
  desktop_full: string;
  /** The whole viewport at 390 wide. */
  phone_full: string;
  /** Why a frame of it was hidden by the redaction ("an email address still showed after masking"); empty when none was. */
  dropped: string;
  /** Where its chapter starts and where its result shows in the video, in seconds. */
  film_from?: number;
  film_at?: number;
}

/** One UI proof scenario on one side (head or base). */
export interface RunUiProofLeg {
  ran: boolean;
  /** Left out on purpose: only the pull request is proved, and nothing is missing. */
  skipped?: boolean;
  why: string;
  assertions: RunUiProofAssertion[];
  /** The video (MP4); empty when none was kept. */
  video: string;
  /** Why there is no video of a side that was to be filmed, in one line. Empty when there is one or none was wanted; missing from an older server. */
  no_video?: string;
  /** The video's length in seconds. */
  film_secs?: number;
  /** The GIF of a simulator's deciding moment; empty when there is none. */
  gif: string;
  /** The Playwright trace (zip). */
  trace: string;
  console_errors: string[];
  failed_requests: string[];
  secs: number;
}

/** One criterion's UI proof. */
export interface RunUiProofCriterion {
  criterion: string;
  page: string;
  verdict: "shown" | "already_true" | "head_only" | "fails" | "unverified" | (string & {});
  verdict_text: string;
  steps: string[];
  head: RunUiProofLeg;
  base: RunUiProofLeg;
}

/** A look at the changed page, filmed because a person asked for a video and nothing could be checked. Nothing in it passed or failed. */
export interface RunUiProofLook {
  /** The page it opened. */
  page: string;
  head: RunUiProofLeg;
  base: RunUiProofLeg;
}

/** Where one side of the UI proof ran. */
export interface RunUiProofSide {
  how: "preview" | "staging" | "base_preview" | "local_app" | "ci" | "simulator" | "none" | (string & {});
  label: string;
  why: string;
}

/** Something the UI proof didn't verify, and why. */
export interface RunUiProofGap {
  what: string;
  why: string;
}

/** The UI proof of the pull request's head: each criterion clicked through in a browser on the head and the base, or an Expo app's on a simulator. */
export interface RunUiProof {
  head: string;
  base_ref: string;
  /** The change touches a screen; false: nothing ran and `why` says why. */
  screen: boolean;
  why: string;
  head_side: RunUiProofSide;
  base_side: RunUiProofSide;
  criteria: RunUiProofCriterion[];
  unverified: RunUiProofGap[];
  /** The "CoderHelm UI proof" check's title and conclusion on the pull request. */
  title: string;
  conclusion: "neutral" | "success" | "failure" | (string & {});
  /** The repository requires the proof ("UI proof required"). */
  required: boolean;
  // From here on, a server on an earlier release answers without them.
  /** It is being recorded now. */
  recording?: boolean;
  /** A video was made (or is being made); false: pictures only. */
  video?: boolean;
  /** Who asked for it on this pull request alone; empty when the repository's setting did. */
  asked_by?: string;
  /** UI proof is off for the repository and this was made for that person alone: nothing follows from what it found. */
  alone?: boolean;
  /** A look at the page instead of a check; null unless one was filmed. */
  look?: RunUiProofLook | null;
  /** A person asked for a video that isn't made yet. */
  video_asked?: boolean;
  /** What the pull request's other checks still lack before it is made: "test to pass and deploy to finish". */
  waits_for?: string;
  /** Why nothing was made yet: a limit was reached. */
  limit?: string;
  /** Why the last ask for a video made none; the proof here stands. */
  not_made?: string;
  /** The commit it was made on. */
  made_on?: string;
  build_secs?: number;
  tokens?: number;
  bytes?: number;
  /** The day the videos and pictures are deleted (`2027-01-21`). */
  kept_until?: string;
  media_gone?: boolean;
}

/** One reason a pull request stays a draft. */
export interface RunDraftHoldReason {
  /** What holds it. */
  what: string;
  /** What to do about it. */
  todo: string;
}

export interface CodegenEnvMissing {
  repo: string;
  command: string;
  vars: string[];
}

/** The last fix round on a run's open pull request that didn't finish. */
export interface RoundIncomplete {
  /** `ci_fix`, `review_fix` or `feedback`. */
  kind?: string | null;
  number: number;
  /** Why it stopped, in plain words. */
  reason: string;
  /** "Pull request open; the last fix round didn't finish: …" */
  summary: string;
  /** Checkpoint commits it saved on `wip_branch` before it stopped, oldest first. */
  pushed: { sha: string; message: string }[];
  files: string[];
  /** The branch holding its work so far; the pull request itself is unchanged. */
  wip_branch: string;
  at: string;
  /** Retry resumes the round on the same pull request. */
  can_resume: boolean;
}

/** One pull request a run opened. */
export interface RunPr {
  repo: string;
  pr_number: number;
  branch: string;
  url: string;
  /** "merged" or "closed" once it ended. */
  outcome?: string;
}

export interface RunDetail extends Run {
  /** Why the run takes no answer and no Retry now, in the server's words: a person has it. Missing on an older server. */
  questions_closed?: string | null;
  /** Why an agent loop stopped (agents paused, an approval nobody answered). */
  policy_note?: string | null;
  policy_approval?: string | null;
  /** Connections the run could have used, with a way to connect. */
  sign_in_prompts?: import("@/lib/agent-policy").SignInPrompt[];
  ticket_source?: string;
  branch?: string;
  pr_number?: number;
  pr_urls?: string[];
  pr_numbers?: number[];
  branches?: string[];
  /** Every pull request, each with its own repository (a run across several
   *  repositories pairs `repo` with only one of them). */
  prs?: RunPr[];
  files_modified?: string[];
  mcp_servers?: string[];
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  error?: string;
  updated_at?: string;
  pass_history?: { pass: string; started_at: string }[];
  /** Team standards the run's passes were given in full ("Always apply"). */
  applied_standards?: string[];
  progress_notes?: { message: string; timestamp: string }[];
  /** Set when the pull request is open but the last fix round on it didn't finish. */
  round_incomplete?: RoundIncomplete | null;
  /** The run stopped before its pull request: a generator needed these public values. */
  codegen_env_missing?: CodegenEnvMissing | null;
  /** Where the planner decided the fix belongs: code, outside_code, both or unknown. */
  fix_location?: string | null;
  /** Markdown report when the fix is (partly) a change outside the code. */
  outside_change_report?: string | null;
  /** `tooling` when the run stopped on its own environment (a command failed for want of a dependency or tool), not a question. */
  stop_kind?: string | null;
  /** For a tooling failure: the exact command, the error it printed and what the run tried first. */
  tooling_failure?: RunToolingFailure | null;
  /** For a `covered_by_pr` run: the open pull request that already does the work, and why. */
  covered_by?: RunCoveredBy | null;
  /** For a `no_change` run: why the plan found the code already does it, what it checked, and what it decided about an open pull request it was continuing. */
  no_change?: RunNoChange | null;
  /** The lesson saved for the repository when people said the fix was elsewhere. */
  lesson?: string | null;
  /** Who closed the run on purpose (their name, login or email), when and why. */
  closed_by?: string | null;
  closed_at?: string | null;
  close_reason?: string | null;
  /** The status it had when it was closed. */
  closed_from?: string | null;
  /** A cancelled or closed run: `cancelling` while its work is still stopping, `cancelled` once it has. */
  cancel_state?: "cancelling" | "cancelled" | null;
  /** What the run asked when it stopped to wait on a person (`needs_input`). */
  questions?: RunQuestion[];
  /** While `needs_input`: what it waits for from a person, by name. */
  waiting_on?: RunWaitingOn | null;
  /** Set when the run finished and its pull request is still a draft: why, and what to do about each reason. */
  draft_hold?: RunDraftHold | null;
  /** Where the run's pull request stands on its way to merge, and whether a person has to act; null until the worker has looked at the pull request (missing on older backends). */
  merge_standing?: RunMergeStanding | null;
  /** One plain line: what the run's pull request waits on now, and whether it is ready for review (missing on older backends). */
  waiting_line?: string | null;
  /** Where the preview of a web change stands: its deploy, its end-to-end checks and the pages captured (missing on older backends). */
  preview?: RunPreview | null;
  /** The UI proof of the pull request's head: scenarios per criterion on the head and the base, with frames, video, GIF and trace (missing on older backends). */
  ui_proof?: RunUiProof | null;
  /** While the run waits for GitHub (its hourly limit, or GitHub not answering): when it goes on, in plain words. */
  github_wait?: string | null;
  /** The comment with those questions on the ticket or issue. */
  questions_url?: string | null;
  /** Answers people gave to them in CoderHelm. */
  answers?: RunAnswer[];
  /** The reply with the answers on the ticket or issue. */
  answers_url?: string | null;
  /** The run that picked the answers up. */
  continued_run_id?: string | null;
  /** The checks on the open pull request's head commit; null with no open pull request or when GitHub couldn't be read (missing on older backends). */
  checks?: RunChecks | null;
  /** The reviewer's newest verdict on the run's pull request; null before one (missing on older backends). */
  pr_review?: RunPrReview | null;
}

/** One check (a CI job or status) on a run's pull request. */
export interface RunCheck {
  name: string;
  /** Where it stands. A required check that hasn't reported yet is `queued`. */
  state: "passed" | "failed" | "running" | "waiting" | "queued" | "skipped";
  /** GitHub's own conclusion (success, failure, timed_out, …); null until it completes. */
  conclusion: string | null;
  /** The repository requires it to merge. */
  required: boolean;
  started_at: string | null;
  completed_at: string | null;
  url: string | null;
  /** For a `waiting` check: the environment whose reviewers must approve it in GitHub, when GitHub says. */
  environment?: string | null;
}

/** The checks on a run's pull request, on one commit. */
export interface RunChecks {
  /** The commit they ran on. */
  sha: string;
  /** Failed, running, queued, passed, skipped, then by name. */
  items: RunCheck[];
  counts: { passed: number; failed: number; running: number; queued: number; skipped: number; waiting?: number };
  /** Seconds a check may run before it is past this repository's usual; null until the repository has a usual. */
  slow_after_secs?: number | null;
}

/** The reviewer's review of a run's own pull request. */
export interface RunPrReview {
  verdict: "APPROVE" | "REQUEST_CHANGES";
  /** Opens the review page (`/reviewer/detail?sk=`). */
  review_sk: string;
  session_id: string | null;
  reviewed_sha: string;
  at: string;
}

/** A question a run asked a person. */
export interface RunQuestion {
  id: string;
  question: string;
  /** Why it matters: what it blocks. */
  why?: string | null;
  /** Candidate answers the run found in the code or the data; the choices when `decision` is set. */
  suggestions?: string[];
  /** Set when the question is a choice CoderHelm records on the ticket (e.g. an open pull request: work on it, or open its own). */
  decision?: string | null;
  /** The evidence the question cites: a `path:line` in the code or a lookup the run made. */
  evidence?: string[];
  /** Set when the run was refused AWS reads: what to grant, and where. */
  aws_grant?: RunAwsGrant | null;
}

/** One line of the AWS access checklist. */
export interface AwsAccessScope {
  key: string;
  name: string;
  short: string;
  reads: string;
  never: string;
  /** Chosen here. */
  on: boolean;
  /** What the account's access stack holds now. */
  applied: boolean;
  statements: { actions: string[]; resources: string[] }[];
}

/** A statement added by picking or pasting. */
export interface AwsAccessStatement {
  actions: string[];
  resources: string[];
  note?: string;
  /** In plain words: "Amazon SQS: list queues (sqs:ListQueues)". */
  words: string;
  applied?: boolean;
}

/** What a team chooses for one account. */
export interface AwsAccessChoice {
  scopes: string[];
  buckets: string[];
  custom: { actions: string[]; resources: string[]; note?: string }[];
  /** The role the access goes on; empty for the account's connected role. */
  role?: string;
}

/** One account's AWS access page. */
export interface AwsAccessView {
  account: string;
  region: string;
  connected_role: string;
  role: string;
  scopes: AwsAccessScope[];
  buckets: string[];
  applied_buckets: string[];
  added: AwsAccessStatement[];
  stack: { name: string; exists: boolean; status: string; checked_at: string };
  /** The choice differs from what the stack holds: an update waits for the account's admin. */
  pending: boolean;
  /** What the update adds and removes, in plain words. */
  changes: string[];
  /** The exact policy diff, line by line. */
  diff: { op: "+" | "-" | " "; text: string }[];
  update: { quick_create_url: string | null; command: string; cloudshell_url: string; template_url: string };
  /** Hand-made roles the team's data sources read through here. */
  adopt: { role: string; sources: string[] }[];
  /** Named databases and warehouses, through the data source path. */
  databases: { name: string; kind: "database" | "warehouse" }[];
  /** Reads CoderHelm never takes, with why. */
  never: { action: string; why: string }[];
}

/** AWS's read actions, from the service authorization reference. */
export interface AwsAccessCatalog {
  services: {
    prefix: string;
    name: string;
    count?: number;
    actions: { action: string; name: string; kind: "list" | "read" | "data"; allowed: boolean; why: string | null }[];
  }[];
}

/** AWS access a run's question asks for. */
export interface RunAwsGrant {
  account: string;
  /** What the grant reads, in plain words. */
  reads: string[];
  /** The grant button's words: "Grant API Gateway read". */
  button: string;
  /** The account's AWS access page with the grant ticked. */
  path: string;
}

/** A command the run itself ran that failed for want of a dependency or tool. */
export interface RunToolingFailure {
  command: string;
  error: string;
  tried?: string[];
}

/** The open pull request that already does a run's work. */
/** Why a run changed nothing: the plan found the code already does what was asked. */
export interface RunNoChange {
  /** The plan's reason, in full, with its evidence. */
  reason: string;
  /** What the plan checked, one line each. */
  checks?: string[];
  /** The ticket's open pull request (CoderHelm's own) the run was continuing, and the decision about it. */
  open_pr?: RunNoChangePr | null;
}

/** What a no-change run decided about the open pull request it was continuing. */
export interface RunNoChangePr {
  repo: string;
  number: number;
  url?: string;
  title?: string;
  /** `keep` (still needed: it stays open) or `not_needed`. */
  verdict: string;
  why?: string;
  /** CoderHelm closed it (only when not needed; its branch is kept). */
  closed?: boolean;
  /** The decision in one plain sentence. */
  line?: string;
}

export interface RunCoveredBy {
  repo: string;
  number: number;
  url?: string;
  title?: string;
  author?: string;
  reason?: string;
  /** It is CoderHelm's own pull request: only then does a run continue in it or offer to close the earlier one. */
  own?: boolean;
  /** `continued`, `complete`, `person`, `busy` or `not_carried`; empty on older runs. */
  outcome?: string;
  /** What the run put on its branch, when it continued in it. */
  carried?: RunCoveredCarried | null;
  /** What is still open for this ticket in it. */
  open_items?: string[];
  /** The ticket's earlier pull request CoderHelm opened, now redundant. */
  superseded?: RunSupersededPr | null;
  /** What the run page says, in one paragraph. */
  note?: string;
}

/** What a covered run carried over to CoderHelm's own covering pull request. */
export interface RunCoveredCarried {
  branch: string;
  head?: string;
  commits?: number;
  files?: string[];
  rebuilt?: boolean;
}

/** The ticket's earlier pull request, superseded by the covering one. */
export interface RunSupersededPr {
  repo: string;
  number: number;
  url?: string;
  title?: string;
  closed?: boolean;
  closed_by?: string;
}

/** An answer given in CoderHelm to a run's question. */
export interface RunAnswer {
  question_id: string;
  question: string;
  answer: string;
  /** Who answered, as the ticket shows them. */
  author: string;
  answered_at: string;
}

/** What answering a run's questions did. */
export interface AnswerRunResult {
  status: string;
  /** The run that continues the work. */
  run_id: string;
  /** Whether the answers were posted on the ticket or issue. */
  posted: boolean;
  comment_url?: string | null;
}

/** One thing that happened on a run (`GET /api/runs/:id/activity`). */
/** What sending a run a message did. */
export interface RunSaid {
  /** The run that keeps the message (this one, or the run that continued it). */
  run_id: string;
  /** `live`, `fix_round` or `retry`. */
  route: string;
  followup_run_id?: string;
  /** What happens next, in one sentence. */
  said: string;
}

export interface RunActivityEntry {
  /** Unique within the run and in time order; the page cursor. */
  id: string;
  at: string;
  actor: "coderhelm" | "person" | "github" | "jira";
  /** The person, when one did it. */
  who?: string;
  kind: string;
  text: string;
  /** A full URL, or a dashboard path starting with `/`. */
  link?: string;
  tone: "neutral" | "good" | "problem";
}

export interface RunActivityPage {
  /** Oldest first. */
  entries: RunActivityEntry[];
  /** The cursor for the page before this one; null when there is none. */
  earlier: string | null;
  total: number;
}

export interface PassTrace {
  pass: string;
  duration_ms: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  error?: string;
  timestamp: string;
  cost_usd?: number;
  /** What the step did, for steps that keep it (a team agents' review: its step, each review, whether the draft was revised). */
  detail?: unknown;
}

export interface Openspec {
  proposal?: string;
  design?: string;
  tasks?: string;
  spec?: string;
}

/** How a tool call ended, as the tool itself noted it (format 2 logs). */
export interface AgentLogOutcome {
  status: "ok" | "soft_fail" | "refused" | "error";
  /** A short plain summary: "12 matches in 3 files", "1 edit(s), +4/-1 lines". */
  summary?: string;
}

export interface AgentLogUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read?: number;
  cache_write?: number;
}

/** One Messages API block of an assistant entry, kept verbatim. */
export type AgentLogBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; thinking?: string; signature?: string }
  | { type: "redacted_thinking"; data?: string }
  | { type: "tool_use"; id?: string; name: string; input?: Record<string, unknown> }
  | { type: string; [k: string]: unknown };

export interface AgentLogToolResult {
  type: "tool_result";
  tool_use_id?: string;
  /** As the model saw it: JSON-encoded (`content_encoding: "json"`, parse once) or plain text. */
  content: unknown;
  is_error?: boolean;
  /** Format 2 only. */
  tool?: string;
  started_at?: string;
  duration_ms?: number;
  content_encoding?: "json" | "text";
  outcome?: AgentLogOutcome | null;
  /** The tool name the model called when it ran as another tool (`bash` as `read_file`, `Edit` as `edit_file`); `tool` and `input` are the call as it ran. */
  called_as?: string;
  input?: Record<string, unknown>;
}

/**
 * One log entry. Format 1 logs have only `turn`, `role`, `content`, `usage`
 * and `stop_reason`; format 2 adds `call`, the times, `call_started` and
 * `system_note` entries.
 */
export type AgentLogEntry =
  | { role: "call_started"; call?: number; turn: number; started_at?: string; model?: string; max_turns?: number }
  | { role: "system_note"; call?: number; turn: number; kind: "turn_budget" | "wrap_up" | "tools_off" | string; text: string; started_at?: string }
  | { role: "assistant"; call?: number; turn: number; content: AgentLogBlock[]; usage?: AgentLogUsage; stop_reason?: string; started_at?: string; ended_at?: string }
  | { role: "tool_results"; call?: number; turn: number; content: AgentLogToolResult[]; started_at?: string; ended_at?: string };

/** One stored log: a pass, or one round or agent of it, in run order. */
export interface AgentLogPass {
  pass: string;
  conversation: AgentLogEntry[];
  /** The log's key (format 2 and newer gateways). */
  id?: string;
  /** 1-based: the how-manyth log of this pass in the run. */
  round?: number | null;
  /** The agent that ran it: planner, coder, reviewer. */
  step?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  format?: 1 | 2;
}

/** A finished tool call the worker reported while the run worked. */
export interface AgentLogLiveEvent {
  tool: string;
  input_summary: string;
  duration_ms: number;
  is_error: boolean;
  /** When the call ended. */
  timestamp: string;
  /** Null on events written before the log had them. */
  pass?: string | null;
  tool_use_id?: string | null;
  started_at?: string | null;
  outcome?: AgentLogOutcome | null;
  /** A refused or failed call's message, sent while the step runs (null on calls that went through and on older events). */
  message?: string | null;
}

export interface AgentLog {
  passes: AgentLogPass[];
  live_events: AgentLogLiveEvent[];
  /** More events existed than the gateway read. */
  live_events_truncated?: boolean;
}

export interface SearchResults {
  q: string;
  runs: { run_id: string; title: string; ticket_id: string; repo: string; status: string; created_at: string; pause?: RunPause | null }[];
  reviews: { sk: string; repo: string; pr_number: number; title: string; verdict: string; created_at: string }[];
  releases: { repo: string; tag: string; headline: string; updated_at: string }[];
  plans: { plan_id: string; title: string; repo: string; status: string; created_at: string }[];
}

/** An open pull request, for the "Review a PR" picker. */
export interface OpenPr {
  number: number;
  title: string;
  author: string;
  draft: boolean;
  updated_at: string;
}

export interface Repo {
  name: string;
  enabled: boolean;
  ticket_source: string;
  /** `needs_model_key`: the team has no model key yet, so CoderHelm can't read the code. */
  onboard_status?: "pending" | "ready" | "failed" | "needs_model_key";
  onboard_error?: string;
  /** Human-assigned role used to disambiguate Jira ticket routing. */
  role?: string;
}

/** A repository's staging CMS write connection, as the gateway shows it. */
export interface StagingCms {
  configured: boolean;
  repo: string;
  provider?: string;
  project_id?: string;
  dataset?: string;
  production_dataset?: string;
  /** Whether a token is saved; the token itself is never returned. */
  token_set?: boolean;
}

/** How a repository's preview is protected. */
export type PreviewAccessKind = "none" | "header" | "query" | "basic";

/** A repository's preview access, as the gateway shows it. */
export interface PreviewAccess {
  configured: boolean;
  repo: string;
  kind?: PreviewAccessKind;
  /** The preview's address template, "" when the preview publishes its own. */
  address?: string;
  /** Whether a secret is saved; the secret itself is never returned. */
  secret_set?: boolean;
  /** "UI proof required": the CoderHelm UI proof check turns red when a criterion isn't shown passing on the head. */
  ui_proof_required?: boolean;
  /** The repository's proofs run on a simulator, set up on its own; "required" holds for them too. */
  simulator?: boolean;
  /** What UI proof makes for a pull request that changes what people see. */
  ui_proof?: UiProofLevel;
  sign_in?: PreviewSignIn | null;
  /** Whether a test account is saved for the sign-in; it is never returned. */
  account_set?: boolean;
}

export type UiProofLevel = "off" | "screenshots" | "video";

/** How UI proof signs in to the app: the same steps every time. */
export interface PreviewSignIn {
  page: string;
  user_field: string;
  password_field: string;
  button: string;
  signed_in: string;
}

export interface PreviewAccessInput {
  kind: PreviewAccessKind;
  address: string;
  /** Left out to keep the saved secret (same kind only). */
  secret?: string;
  ui_proof_required?: boolean;
  ui_proof?: UiProofLevel;
  sign_in?: PreviewSignIn | null;
  /** Left out to keep the saved test account. */
  account?: { user: string; password: string };
}

export interface StagingCmsInput {
  provider: "sanity";
  project_id: string;
  dataset: string;
  production_dataset?: string;
  /** Left out to keep the saved token. */
  token?: string;
}

export interface Stats {
  total_runs: number;
  completed: number;
  failed: number;
  in_progress: number;
  total_cost_usd: number;
  total_tokens_in: number;
  total_tokens_out: number;
  /** Calls whose reply broke off, so their output tokens are an estimate. Missing on older servers. */
  estimated_calls?: number;
  /** Calls whose usage was written later, from the fallback queue. Missing on older servers. */
  recovered_calls?: number;
}

/**
 * The last run of the daily usage check. `off`: no Anthropic admin key is set
 * (`secret` names where it goes); `ran`: `teams` teams compared for `day`;
 * `never`: it hasn't run since it was deployed.
 */
export interface UsageCheck {
  state: "off" | "ran" | "never";
  checked_at?: string | null;
  secret?: string | null;
  day?: string | null;
  teams?: number;
  /** Models whose recorded usage differed from the report by more than the drift limit. */
  flagged_models?: number;
  /** Teams whose report couldn't be read. */
  failed_teams?: number;
}

export interface MonthStats {
  period: string;
  total_runs: number;
  completed: number;
  failed: number;
  total_cost_usd: number;
  total_tokens_in: number;
  total_tokens_out: number;
}

/** One person's email choices. Every field defaults to on. */
export interface NotificationPrefs {
  email_token_warning: boolean;
  /** Receipts and plan changes (hosted, once billing is live). Missing means on. */
  email_billing?: boolean;
  email_weekly_summary: boolean;
}

/** The team's templates; an empty one keeps CoderHelm's default. */
export interface GitConventionTemplates {
  branch: string;
  commit: string;
  pr_title: string;
}

export interface GitConventions extends GitConventionTemplates {
  defaults: GitConventionTemplates;
  tokens: string[];
}

export interface WorkflowSettings {
  commit_openspec: boolean;
  default_destination: "github" | "jira";
  allow_plan_log_analyzer: boolean;
}

/** One feature's share of the month (all four parts). */
export interface FeatureUsage {
  feature: string;
  /** The feature's name as people see it. */
  label?: string;
  total_tokens: number;
  tokens_in: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  tokens_out: number;
}

/** One feature's daily limit on the Token limit page. */
export interface DailyLimitFeature {
  feature: string;
  label: string;
  /** The team's own limit in dollars, or null for the default. */
  set_usd: number | null;
  /** What applies when the team sets nothing: a multiple of a usual day, never under a floor. */
  default_usd: number;
  /** The limit in force. */
  usd: number;
  usual_day_usd: number;
  spent_usd: number;
  calls: number;
  /** Turned off by an admin: its automatic work doesn't start. */
  off: boolean;
  /** Its limit holds it for the rest of the UTC day. */
  paused: boolean;
  resumed: boolean;
}

/** The daily limits on automatic work, and today's (UTC) use against each. */
export interface DailyLimits {
  day: string;
  resets_at: string | null;
  default: { factor: number; floor_usd: number; baseline_days: number };
  /** The team's own limit on every feature's automatic work together (null: none). */
  team: { usd: number | null; spent_usd: number; paused: boolean; resumed: boolean };
  features: DailyLimitFeature[];
  /** Work a person asks for in the moment: never paused. */
  exempt: { feature: string; label: string; spent_usd: number }[];
}

export interface DailyLimitsInput {
  team_usd: number | null;
  features: { feature: string; usd: number | null; off: boolean }[];
}

/** The App map's settings: how often pushes rebuild it, and the tokens that used this week. */
export interface AppMapSettings {
  rebuilds: { quiet_minutes: number; every_hours: number };
  defaults: { quiet_minutes: number; every_hours: number };
  /** New input plus output tokens: one rebuild on average (0 when none was counted) and all of them. */
  week: { builds: number; each_tokens: number; total_tokens: number };
  recent: { started: number; ended: number; state: "ready" | "failed" | "held" | string; tokens: number }[];
  /** Why a limit holds the map's work now (empty: none does), and until when at the latest (unix seconds). */
  held: string;
  held_until: number;
  /** Which limit: `month` (the team's monthly new tokens limit) or `day` (a daily limit). */
  held_kind?: "month" | "day" | "";
  pushes_waiting_since: number;
  /** The App map's row of the daily limits, or null when it couldn't be read. */
  daily_limit: DailyLimitFeature | null;
  limits_href: string;
}

/** A feature's daily limit, and where today (UTC) stands against it. */
export interface UsageDailyLimit {
  usd: number;
  /** False when it is the default CoderHelm works out from a usual day. */
  set_by_team: boolean;
  spent_usd: number;
  usual_day_usd: number;
  paused: boolean;
  resumed: boolean;
  /** Today is over three times a usual day, and over a small floor. */
  over_usual: boolean;
  /** Turned off on the Token limit page. */
  off?: boolean;
}

/** One feature's spend in a period. */
export interface UsageSpendFeature {
  feature: string;
  label: string;
  usd: number;
  calls: number;
  /** Null for work a limit never pauses, and for a month that is over. */
  daily_limit: UsageDailyLimit | null;
}

/** Dollars per million tokens. */
export interface TokenPrices {
  input: number;
  output: number;
  cache_read: number;
  cache_write_5m: number;
  cache_write_1h: number;
}

/** One model's tokens, its list prices today, and what its calls were recorded at. */
export interface UsageSpendModel {
  model: string;
  calls: number;
  tokens_in: number;
  tokens_out: number;
  cache_read: number;
  cache_write_5m: number;
  cache_write_1h: number;
  /** Cache writes from before the two lifetimes were counted apart. */
  cache_write_unsplit: number;
  usd: number;
  price: TokenPrices & { long_prompt?: TokenPrices & { over_tokens: number } };
  /** False when the price list doesn't have the model: costed at the highest known price. */
  in_price_list: boolean;
  /** Tokens times today's prices is not `usd`. */
  priced_differently: boolean;
}

/** One pull request, or one ticket with its runs, that spent. */
export interface UsageSpender {
  kind: "pull_request" | "run";
  repo: string | null;
  number: number | null;
  ticket: string | null;
  title: string;
  run_id: string | null;
  session_id: string | null;
  features: string[];
  usd: number;
  calls: number;
  days: number;
}

export interface UsageSpend {
  /** `today`, `week` or a month, `2026-11`. */
  period: string;
  /** When the period began. */
  from: string;
  /** Why the days are UTC days; null when they are the viewer's own. */
  utc_days: "month" | "part_hour" | "hours_not_kept" | "not_given" | null;
  month: { days_so_far: number; days: number; over: boolean } | null;
  /** Every month with tokens, newest first. `detailed` is false for one that has only its token total. */
  months: { month: string; tokens: number; detailed: boolean }[];
  /** False when this period has only its token total: no dollars, features or models. */
  detailed: boolean;
  total: { usd: number; calls: number; tokens: number };
  /** The month before over its first `days`; `usd` is null when those days weren't counted call by call. */
  compare: { month: string; days: number; usd: number | null } | null;
  features: UsageSpendFeature[];
  /** Part of the total from before calls were counted by feature and model. */
  not_split_usd: number;
  models: UsageSpendModel[];
  prices: { source: string; checked: string; provider: string };
  /** CoderHelm's own search embeddings, not in the total. */
  embeddings_usd: number;
  top: UsageSpender[];
  /** The first day runs and pull requests are known for, when later than the period's start. */
  top_since: string | null;
  limits_reset_at: string;
}

export interface UsageInfo {
  month: string;
  /** All four parts: new input + read from cache + written to cache + output. */
  total_tokens: number;
  /** New input (not read from or written to the cache). */
  tokens_in: number;
  tokens_out: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  /** Read from cache ÷ (read from cache + written to cache + new input). */
  cache_hit_rate?: number;
  /** New input + output: what the new tokens limit counts. */
  new_tokens?: number;
  /** Each limit that is set, with what it counts this month. */
  limits?: TokenLimitUse[];
  /** True while the team still has the old single limit. */
  limits_legacy?: boolean;
  /** Old single limit only: what it compares with max_tokens. */
  counted_tokens?: number;
  /** Old single limit only: whether it counts cache tokens too. */
  limit_counts_cache?: boolean;
  features?: FeatureUsage[];
  total_runs: number;
  /** The old single limit (0 once the three limits are saved). */
  max_tokens: number;
}

/**
 * Which tokens a limit counts: new input + output, cache reads, cache writes,
 * or (an old single limit that counts cache too) all four kinds.
 */
export type TokenLimitKind = "new_tokens" | "cache_read" | "cache_write" | "all_tokens";

export interface TokenLimitUse {
  kind: TokenLimitKind;
  /** The monthly limit, in tokens. */
  max: number;
  /** What it counts so far this month. */
  used: number;
  /** The warning level reached: 0, 80, 95 or 100 (percent). Older backends leave it out. */
  warn_level?: number;
  /** When the limit runs out at this month's pace, if that is before the month turns. */
  projected_at?: string | null;
}

/** The three monthly limits; null (or 0) means no limit of that kind. */
export interface TokenLimitsInput {
  max_new_tokens: number | null;
  max_cache_read_tokens: number | null;
  max_cache_write_tokens: number | null;
}

/** GET /api/settings/budget: each limit (0 = none), plus the old single limit. */
export interface BudgetInfo {
  max_new_tokens: number;
  max_cache_read_tokens: number;
  max_cache_write_tokens: number;
  legacy: boolean;
  max_tokens: number;
  limit_counts_cache: boolean;
  /** The limits on a single run: the team's, or their defaults. Missing from an older gateway. */
  max_run_tokens?: number;
  max_run_day_tokens?: number;
  stale_pr_days?: number;
}

/** The limits on a single run, as saved: null = back to the default. */
export interface RunLimitsInput {
  max_run_tokens?: number | null;
  max_run_day_tokens?: number | null;
  stale_pr_days?: number | null;
}

/** A model other than the primary that the saved key couldn't use (the
 * key is saved anyway). `used_by` names the setting that calls it. */
export interface KeyWarning {
  model: string;
  used_by: string;
  message: string;
}

export interface ModelProviderConfig {
  provider: "anthropic";
  api_key_masked: string | null;
  primary_model: string | null;
  heavy_model: string | null;
  /** The planning model the team chose; null: the default below. */
  plan_model?: string | null;
  /** The planning model when the team chose none (today the top Opus). */
  plan_model_default?: string;
  /** How this install calls Claude: "bedrock" needs no team key. */
  deployment_provider?: "anthropic" | "bedrock";
  /** Each role: whether it follows the recommended model or who picked it (older gateways leave it out). */
  roles?: Partial<Record<"plan_model" | "heavy_model" | "primary_model", ModelRoleState>>;
}

/** One role on Settings, AI models as the gateway reads it. */
export interface ModelRoleState {
  /** The model runs call now (the previous recommended one while the key refuses the new one). */
  runs: string;
  recommended: string;
  /** Nobody picked a model: the role moves with the recommended model. */
  follows_default: boolean;
  /** Who picked it and when; `how: "earlier"` for a pick made before picks were recorded. */
  chosen: { by: string; at: string; how: "person" | "setup" | "earlier" } | null;
  /** The recommended model the team's key refused, `runs` being the one before it. */
  refused: string | null;
}

export interface Banner {
  id: string;
  message: string;
  type: "info" | "warning" | "error";
  dismissible: boolean;
  link_text?: string;
  link_url?: string;
}

/** What the install guide's "Your data" step sends. Never credentials. */
export interface MoveRequest {
  region: string;
  stage: string;
  /** The install's https address. */
  address: string;
  window?: string;
  notes?: string;
}

/** Where a GitHub account goes that this team doesn't use: a new team, or one the person is in. */
export type GithubTeamChoice =
  | { kind: "new_team"; account: string; account_type: "User" | "Organization"; repositories: number | null; current_team: string }
  | { kind: "yours"; account: string; team: { team_id: string; org: string } };

export interface TeamInfo {
  team_id: string;
  org: string;
  status: string;
  current: boolean;
}

/** Where a plan stands, from its tasks' work. */
export type PlanState = "drafting" | "running" | "needs_you" | "done" | "stalled";
/** Where a task stands, from its runs and pull requests. */
export type TaskState = "draft" | "queued" | "working" | "needs_you" | "failed" | "in_review" | "merged" | "dropped";

/** How many tasks are in each state. */
export type TaskCounts = Record<TaskState, number>;

/** A pull request as a chip, coloured by its checks and review. */
export interface PrChip {
  number: number;
  url: string;
  repo: string;
  state: "open" | "draft" | "merged" | "closed" | string;
  checks: "passed" | "failed" | "running" | "unknown" | string;
  review: "approved" | "changes_requested" | "waiting" | "none" | string;
  tone: "ready" | "waiting" | "failing" | "merged" | "closed" | string;
  additions?: number;
  deletions?: number;
  run_id: string;
}

/** Something a person has to do for the plan to go on: the exact ask. */
export interface NeedsItem {
  task_id: string;
  kind: "answer" | "review" | "approval" | "checks" | "merge" | "failed" | "closed_pr" | "approve_rest" | string;
  ask: string;
  detail?: string;
  url?: string;
  run_id?: string;
  action: "answer" | "open_pr" | "open_link" | "retry" | "approve" | string;
}

/** A change to the plan after it was approved, or work outside a task's scope. */
export interface PlanDrift {
  kind: "added" | "changed" | "dropped" | "scope" | string;
  detail: string;
  by?: "agent" | "person" | string;
  by_name?: string;
  at?: string;
}

/** One attempt at a task. */
export interface TaskRun {
  run_id: string;
  status: string;
  created_at: string;
  cost_usd: number;
  /** New input plus output tokens of the attempt: what the page shows. */
  tokens?: number;
}

/** A success criterion with what the work shows for it. */
export interface PlanCriterion {
  id: string;
  text: string;
  tasks: string[];
  met: boolean;
  evidence: { task_id: string; run_id: string; state: string; words: string; by?: string; tests?: string[] }[];
}

/** What starting tasks, or retrying one, is expected to take. */
export interface PlanEstimate {
  tasks: number;
  runs_low: number;
  runs_high: number;
  cost_low: number;
  cost_high: number;
  per_run_low: number;
  per_run_high: number;
  /** The same in new input plus output tokens: what the page says. */
  tokens_low?: number;
  tokens_high?: number;
  per_run_tokens_low?: number;
  per_run_tokens_high?: number;
  /** Finished runs the numbers come from; 0 = no history yet. */
  sample: number;
}

export interface Plan {
  plan_id: string;
  title: string;
  description: string;
  repo: string;
  destination?: "github" | "jira" | string;
  /** The older word (draft, executing, done); read `state`. */
  status: "draft" | "executing" | "waiting" | "done" | string;
  state?: PlanState | string | null;
  /** "2 of 5 merged, 1 needs you, 1 in review". */
  summary?: string | null;
  counts?: TaskCounts | null;
  needs_count?: number;
  cost_usd?: number | null;
  /** New input plus output tokens its tasks' runs used, every attempt counted. */
  run_tokens?: number | null;
  attempts?: number | null;
  criteria_met?: number | null;
  criteria_count?: number | null;
  last_activity_at?: string | null;
  success_criteria?: string[] | null;
  task_count: number;
  tokens_in?: number;
  tokens_out?: number;
  mcp_servers?: string[];
  /** The plan chat it was made in, for what that chat used. */
  chat_id?: string;
  created_at: string;
  updated_at: string;
  executed_at?: string;
  executed_by?: string;
  tasks?: Task[];
}

export interface Task {
  task_id: string;
  plan_id: string;
  title: string;
  description: string;
  acceptance_criteria: string;
  status:
    | "draft"
    | "approved"
    | "rejected"
    | "queued"
    | "running"
    | "done"
    | "waiting"
    | "failed"
    | string;
  order: number;
  repo?: string;
  depends_on?: string;
  destination?: "github" | "jira" | string;
  jira_project?: string;
  issue_number?: number;
  issue_url?: string;
  jira_ticket_key?: string;
  jira_ticket_url?: string;
  run_id?: string;
  pr_url?: string;
  approved_at?: string;
  approved_by?: string;
  rejected_at?: string;
  rejected_by?: string;
  created_at: string;
  state?: TaskState | string | null;
  /** What it is doing, waits on, or what blocks it. */
  state_detail?: string | null;
  /** Why it failed. */
  state_reason?: string | null;
  attempts?: number | null;
  cost_usd?: number | null;
  /** New input plus output tokens its runs used. */
  run_tokens?: number | null;
  runs?: TaskRun[] | null;
  prs?: PrChip[] | null;
  needs?: NeedsItem | null;
  drift?: PlanDrift[] | null;
  covers?: string[] | null;
  ticket_filed?: boolean | null;
  last_activity_at?: string | null;
}

/** A plan with its tasks, criteria, what waits on people and the start estimate. */
export type FullPlan = Plan & {
  /** Where the tasks' runs run, by run id; one that isn't decided or known is left out. Older backends send none. */
  run_places?: Record<string, RunPlace>;
  tasks: Task[];
  criteria?: PlanCriterion[];
  needs?: NeedsItem[];
  estimate?: PlanEstimate | null;
  /** The voyage this plan became (the same id), when it became one. */
  voyage_id?: string | null;
  /** Set when the plan looks too big for one run: why, and which signals said so. */
  voyage_suggestion?: import("./voyages").VoyageSuggestion | null;
};

export interface TaskTemplate {
  title: string;
  description: string;
  acceptance_criteria: string;
  repo?: string;
  order: number;
}

export interface Template {
  template_id: string;
  title: string;
  description: string;
  category?: string;
  tags?: string[];
  task_templates?: TaskTemplate[];
  task_count: number;
  usage_count: number;
  created_by: string;
  created_at: string;
}

export interface InfraFinding {
  severity: "error" | "warning" | "info";
  category: "security" | "performance" | "cost" | "reliability";
  title: string;
  detail: string;
  file?: string;
}

export interface InfraAnalysis {
  status: "pending" | "ready" | "no_infra" | "failed";
  has_infra: boolean;
  diagram?: string;
  diagram_title?: string;
  findings?: InfraFinding[];
  suggested_prompt?: string;
  cached_at?: string;
  scanned_repos?: string[];
  error?: string;
}

export interface HealthCheckItem {
  name: string;
  status: "ok" | "warning" | "critical";
  count?: number;
  /** Failed messages: when the team's oldest was first sent, and its age. */
  oldest_sent_at?: string | null;
  oldest_age_secs?: number | null;
  /** Failed messages: the team's messages that can never be retried. */
  unretryable?: number;
  visible?: number;
  in_flight?: number;
  items?: {
    run_id?: string;
    title?: string;
    status?: string;
    error?: string;
    created_at?: string;
  }[];
}

export interface HealthCheck {
  status: "healthy" | "degraded" | "unhealthy";
  checked_at: string;
  checks: HealthCheckItem[];
}

export interface DlqMessage {
  message_id: string;
  /** The message's type tag, as stored (null when it has none). */
  type: string | null;
  sent_at: string | null;
  age_secs: number | null;
  /** The queue it failed on, by name. */
  source_queue: string;
  /** False when sending it again can only fail: the worker can't read it. */
  retryable: boolean;
  /** Why it can't be retried, e.g. "unknown message type `SkillSync`". */
  problem: string | null;
  /** The stored body: parsed JSON, or the raw text when it isn't JSON. */
  body: unknown;
}

export interface DlqList {
  messages: DlqMessage[];
  /** The team's failed messages that can be retried (its Problem). */
  count: number;
  /** The team's messages that can't be retried. */
  unretryable: number;
  complete: boolean;
}

export interface AdminDlqMessage extends DlqMessage {
  team_id: string | null;
  global: boolean;
  /** Counts for no team: unreadable, a global job, or no team at all. */
  shared_only: boolean;
}

export interface AdminDlqList {
  messages: AdminDlqMessage[];
  /** An older gateway leaves the counts and retention fields out. */
  count?: number;
  shared?: number;
  unreadable?: number;
  complete: boolean;
  cleanup_after_days?: number;
  retention_days?: number;
}

export interface JiraCheck {
  ready: boolean;
  secret_configured: boolean;
  configured_repos: { total: number; enabled: number };
  enabled_repos: string[];
  jira_events_seen: boolean;
  last_jira_event_at?: string;
  jira_event_count?: number;
  installation_id: number;
  team_id: string;
  webhook_url?: string;
  forge_secret?: string;
}

export interface JiraEvent {
  event_id: string;
  event_type: string;
  ticket_key: string;
  title: string;
  status: string;
  repo: string;
  created_at: string;
}

export interface JiraConfig {
  default_project: string;
  trigger_label: string;
  list_projects_url: string;
  create_ticket_url: string;
  add_comment_url: string;
  site_url: string;
  projects: JiraProject[];
  /** "Bring Jira epics into Voyages": on unless an admin turned it off. */
  epics_to_voyages?: boolean;
}

/** A Jira site running an older CoderHelm app than the latest release. */
export interface JiraAppUpdate {
  /** The version the site runs; empty when its app is too old to say. */
  version: string;
  /** The latest released version; empty when it couldn't be read. */
  latest: string;
  /** What the site's version lacks ("threaded replies", ...). */
  missing: string[];
  /** Atlassian Administration, where a site admin accepts the update (Apps, Sites, the site, Connected apps). */
  manage_url: string;
  /** The app's installation link (one click to update), when published; missing from older gateways. */
  install_url?: string;
  /** When the site was last heard from. */
  seen_at: string;
  /** The Integrations page's notice. */
  message: string;
  /** The run page's line, for a ticket from that site. */
  run_note: string;
}

export interface JiraProject {
  key: string;
  name: string;
  enabled: boolean;
  repo?: string;
  lead?: string | null;
  style?: string;
}

/** One rule on an alert route: the alerts it takes open a PR in `repo`. */
export interface AlertRule {
  /** Kept across saves so the rule's daily cap carries over. */
  id?: string;
  /** CloudWatch alarm names this rule takes. */
  alarms: string[];
  /** Or: alerts whose text contains any of these. */
  terms: string[];
  repo: string;
  instructions: string;
}

export interface AlertRoute {
  topic_arn: string;
  /** First matching rule opens a PR; alerts no rule takes only post to chat. */
  rules: AlertRule[];
  enabled: boolean;
  /** Chat notifications: the team channels, the route's own channels, or none. */
  notify_mode?: "team" | "custom" | "off";
  /** The route's own webhooks (custom), shown only as a hint. */
  webhooks?: WebhooksView;
  /** Post recoveries (one per open alert message) and other non-alarm state changes. Off by default. */
  post_recoveries?: boolean;
  /** How often a firing alert posts. Absent on routes saved before the setting: every time. */
  repeat?: AlertRepeat;
  /** CloudWatch alarms, by exact name, with their own repeat setting. */
  alarm_repeat?: Record<string, AlertRepeat>;
  updated_at?: string;
}

/**
 * How often a route posts an alert that keeps firing: every time; once until
 * it clears; or once, then a reminder a day while it is still firing.
 */
export type AlertRepeat = "every_time" | "until_clear" | "daily";

/** The team's daily spending limit for alert runs, and the last 24 hours' spend. */
export interface AlertBudget {
  /** Most tokens (input + output) alert runs may use per rolling day. */
  daily_tokens: number;
  used_24h_tokens: number;
  open_runs: number;
  /** Tokens counted for each run still in progress. */
  open_run_reserve_tokens: number;
  max_runs_per_rule_per_day: number;
}

/** A CloudWatch alarm whose ALARM action publishes to a route's topic. */
export interface TopicAlarm {
  name: string;
  state?: string | null;
  description?: string | null;
  metric?: string | null;
}

/**
 * What a chat message is: an alert (a production alarm or incident, a failed
 * deploy, a critical security finding), action (a person has to do
 * something CoderHelm can't) or an update (a fix PR opened or merged, new
 * findings). Each team channel takes the kinds it lists.
 */
export type NotifyKind = "alert" | "action" | "update";

/** A team channel: the alert channel or the updates channel. */
export interface AlertNotifySettings {
  enabled: boolean;
  webhooks: WebhooksView;
  /** The kinds it takes. Saved before kinds existed: alerts only for the alert channel. */
  kinds?: NotifyKind[];
  default_kinds?: NotifyKind[];
}

/** A chat channel CoderHelm posts to. */
export type ChatChannel = "teams" | "slack";

/** A saved webhook, as the API shows it: never the URL, only whether one is set and a hint. */
export interface WebhookView {
  set: boolean;
  hint: string;
}
export type WebhooksView = Record<ChatChannel, WebhookView>;

/** A change to one saved webhook: a new URL, or clear it. Omitted = keep. */
export interface WebhookInput {
  url?: string;
  clear?: boolean;
}
export interface ChannelsInput {
  teams_webhook?: WebhookInput;
  slack_webhook?: WebhookInput;
}

/** Whose saved webhook a test message uses (and which sample it posts). */
export type NotifyDestination =
  | { destination: "alerts" }
  | { destination: "updates" }
  | { destination: "route"; topic_arn: string }
  | { destination: "recommendations" }
  | { destination: "reviewer"; repo: string };

/** One alert CoderHelm received, and what it did with it. */
export interface AlertEvent {
  id: string;
  received_at?: string | null;
  topic_arn?: string | null;
  repo?: string | null;
  kind?: string | null;
  title?: string | null;
  outcome: string;
  ticket_id?: string | null;
  /** For a recovery: the ticket of the alert it resolves (newer events only). */
  recovers_ticket?: string | null;
  /**
   * On routes that post once: the alert that opened this alert's episode
   * (the first ALARM, which posted). Repeats while it kept firing carry it too.
   */
  episode?: string | null;
  /** How many times the alert had fired in its episode when this arrived. */
  episode_fires?: number | null;
  /** Recorded but not posted: the alarm was still firing in its episode. */
  suppressed?: boolean;
}

export interface AlertEventDetail {
  alert: AlertEvent & { body?: string | null };
  runs: {
    run_id: string;
    status?: string | null;
    title?: string | null;
    pr_url?: string | null;
    created_at?: string | null;
    place?: RunPlace | null;
  }[];
}

/** Base URL of the CoderHelm API (shown to users who subscribe endpoints). */
/** The API base for fetch calls ("" means this hostname). */
export const apiBaseUrl = apiBase;

export interface AwsConnection {
  connection_id: string;
  role_arn: string;
  external_id?: string | null;
  region: string;
  status: string;
  /** The last failed analysis or test, if the latest one failed. */
  error_message?: string;
  last_error_at?: string;
  last_analyzed_at?: string;
  log_groups: string[];
  created_at?: string;
  updated_at?: string;
  /** What the role can do (logs, metrics, Airflow); null for an unreadable record. */
  abilities?: AwsAccountAbilities | null;
}

export interface LogGroup {
  name: string;
  stored_bytes?: number;
  retention_days?: number;
}

export interface Recommendation {
  rec_id: string;
  status: "pending" | "approved" | "dismissed";
  severity: "critical" | "warning" | "info";
  title: string;
  summary: string;
  suggested_action: string;
  source_log_group?: string;
  source_account_id?: string;
  error_pattern?: string;
  error_hash?: string;
  error_count?: number;
  plan_id?: string;
  created_at?: string;
  updated_at?: string;
}

export type LogSeverity = "critical" | "warning" | "info";
/** `stopped`: open, but log checks in a row found no matching line while the
 *  service kept logging. Never a live problem; closes on its own unless seen again. */
export type LogFindingStatus = "new" | "acknowledged" | "fixing" | "stopped" | "fixed" | "ignored";

/** Whether an open finding's error is still happening, from the analyzer's log checks. */
export interface LogActivity {
  /** `unknown`: no matching line, but the service itself went quiet, so nobody can tell. */
  state: "happening" | "stopped" | "unknown";
  /** Log checks in a row, up to the latest, with no new matching line. */
  quiet_checks: number;
  /** Those of them at the service's usual volume. */
  normal_checks: number;
  checked_at: string;
  /** Lines the log group wrote in the latest check's window, and its length. */
  scanned?: number | null;
  minutes?: number | null;
  /** A change in the log group's repo as the errors stopped (why it closes sooner). */
  change?: { kind: "merge" | "deploy"; repo: string; at: string; title: string; url: string } | null;
}

/** The "which repo?" question an automatic fix waits on. */
export interface LogRepoAsk {
  guess?: string | null;
  reason: string;
  /** Repos worth choosing between, best first. */
  candidates: { repo: string; reason: string }[];
}

/** One finding on the Logs page (`GET /api/log-findings`). */
export interface LogFinding {
  rec_id: string;
  title: string;
  summary: string;
  suggested_action: string;
  severity: LogSeverity;
  status: LogFindingStatus;
  log_group: string;
  account_id: string;
  error_pattern: string;
  /** Matching lines in its log group in the analysis that last saw it. */
  error_count?: number | null;
  /** Matching lines in its log group over every analysis (null on findings
   *  stored before lines were counted). */
  seen_count?: number | null;
  /** The first matching line's own time; never moves forward. */
  first_seen: string;
  /** The last matching line's own time. */
  last_seen: string;
  suspected_location?: string | null;
  plan_id?: string | null;
  /** The repo its fix went to, or the one mapped to its log group. */
  repo?: string | null;
  repo_mapped: boolean;
  console_url?: string | null;
  fix?: {
    state: "none" | "starting" | "running" | "pr_open" | "merged" | "pr_closed" | "failed";
    ticket_id: string;
    run_id?: string | null;
    run_status?: string | null;
    pr_number?: number | null;
    pr_url?: string | null;
    auto: boolean;
    started_at: string;
  } | null;
  /** What the automatic sweep decided, when it looked at it. */
  auto?: { status: "started" | "skipped" | "waiting"; reason: string } | null;
  /** The log streams in its log group its lines came from, most lines first. */
  log_streams?: { log_stream: string; lines: number }[];
  /** Other log groups the same error was counted in (each its own finding). */
  also_in?: { log_group: string; lines: number }[];
  /** When it came back after it was resolved (null if it never did). */
  reopened_at?: string | null;
  /** How many times it came back after it was resolved. */
  reopen_count?: number;
  /** Open: whether its error is still happening. Older servers and findings
   *  stored before log checks were kept leave it out. */
  activity?: LogActivity | null;
  /** A live finding whose automatic fix needs the repo chosen. */
  repo_ask?: LogRepoAsk | null;
  /** Days without a matching line before it resolves on its own. */
  quiet_days?: number;
  /** Why that long: `returns` (it keeps coming back) or `change` (it stopped
   *  after a change in its repo, so sooner). */
  quiet_basis?: "default" | "returns" | "change";
  /** Open: when it resolves on its own unless seen again. */
  resolves_at?: string | null;
  /**
   * Open: what can be promised about that date. `scheduled`: still ahead.
   * `due`: passed, the next log check (every 6 hours) resolves it. `blocked`:
   * passed, but log checks have failed since `analysis_ok_at`, for `reason`.
   */
  resolve?: {
    state: "scheduled" | "due" | "blocked";
    at: string;
    analysis_ok_at?: string;
    reason?: string;
  } | null;
  /** When the analyzer resolved it, and why. */
  resolved_at?: string | null;
  resolved_reason?: string | null;
  /** The incident it is part of: findings with one cause share one id,
   *  one card and one fix. Older servers leave these out. */
  incident_id?: string | null;
  incident?: LogIncident | null;
  /** A repo CoderHelm saved for its log group itself, and why. */
  repo_learned?: LogLearned | null;
}

/** Where an incident's fix belongs. */
export type LogPlace = "code" | "aws" | "data" | "infra" | "config";

/** Findings with one cause, what CoderHelm found and what it did. */
export interface LogIncident {
  id: string;
  /** The finding its fix starts from. */
  lead: string;
  members: { rec_id: string; title: string }[];
  log_groups: string[];
  first_seen: string;
  last_seen: string;
  /** What CoderHelm did about it, in a sentence. */
  action: string;
  diagnosis: {
    place: LogPlace;
    service: string;
    resource: string;
    headline: string;
    summary: string;
    /** What CoderHelm checked and found, one sentence each. */
    facts: string[];
    /** The change to make, when it is in a repo. */
    fix: { repo: string; path: string; change: string } | null;
    /** Steps that aren't a code change. */
    steps: string[];
    /** When the errors stopped, when they did. */
    recovered_at: string;
    changed_at: string;
    /** Read-only permissions that would let CoderHelm check more. */
    permissions: string[];
  };
}

/** Why and when CoderHelm saved a log group's repo itself. */
export interface LogLearned {
  reason: string;
  at: string;
}

/** Which repo a log group's (or alarm's) code lives in, how sure, and why. */
export interface RepoResolution {
  repo: string | null;
  confidence: "high" | "medium" | "low" | "none";
  /** `saved`: a mapping someone saved; `resolved`: worked out from the evidence. */
  source: "saved" | "resolved";
  /** One sentence shown under the repo. */
  reason: string;
  decided_by: { kind: string; detail: string }[];
  /** Best first when a person should check. */
  candidates: { repo: string; reason: string }[];
  /** AWS permissions that would let CoderHelm see more. */
  permissions: string[];
  resolved_at: string;
  cached: boolean;
  /** The repo saved for the log group, when the evidence was weighed against it. */
  saved?: string | null;
}

export interface LogFindingsList {
  findings: LogFinding[];
  counts: Record<LogFindingStatus, number>;
  log_groups: string[];
  aws_connected: boolean;
  /** AWS accounts whose log checks are failing, so findings there can't resolve. */
  analysis_failing?: { account_id: string; last_ok_at: string | null; reason: string }[];
}

export interface LogSample {
  timestamp: string;
  message: string;
}

/** The team's automatic fix PR setting. Off by default. */
export interface LogAutofix {
  enabled: boolean;
  min_severity: LogSeverity;
  daily_cap: number;
  /** "all": every log group with a repo; "listed": only groups turned on below. */
  scope: "all" | "listed";
  /** UTC hours. */
  quiet_hours: { start_hour: number; end_hour: number } | null;
  /** `learned`: CoderHelm saved the repo itself from decisive evidence; a
   *  person choosing another repo clears it. */
  overrides: { log_group: string; repo: string; auto: boolean | null; min_severity: LogSeverity | null; learned?: LogLearned | null }[];
  /** Set by the server when it is turned on. */
  enabled_at?: string;
}

/** Where log findings and their fix PRs post, in words (never a webhook). */
export interface LogPostsTo {
  /** In effect: "team" (the production alerts channel), "custom" or "off". */
  mode: "team" | "custom" | "off";
  /** False: never saved, so it follows the alerts channel. */
  saved: boolean;
  /** "Microsoft Teams", "Slack"; empty when it posts nowhere. */
  channels: string[];
  /** The team's alerts channel is on with a channel set. */
  team_alerts: boolean;
}

export interface LogAutofixState {
  autofix: LogAutofix;
  runs_today: number;
  /** Older servers leave it out. */
  posts_to?: LogPostsTo;
}

export interface CredentialField {
  key: string;
  label: string;
  placeholder: string;
  secret: boolean;
}

export interface PluginDef {
  id: string;
  name: string;
  description: string;
  category: string;
  tier: number;
  icon: string;
  credential_fields: CredentialField[];
  docs_url: string;
  repo_url: string;
  default_prompt: string;
  recommended_permissions: string;
  /** The vendor's own remote server, signed in to with OAuth; empty when it runs none. */
  remote_url?: string;
  /** The remote server also takes a key (`Authorization: Bearer`): a key saved here connects to it. */
  remote_key?: boolean;
  /** Why no key works for it, in plain words; empty when one does. */
  key_unavailable?: string;
  /** Its package also takes a token from the team's own OAuth app with the vendor (Figma). */
  own_app?: OwnAppDef;
}

/** Where a team creates its own OAuth app for a catalog server, and what to give it. */
export interface OwnAppDef {
  authorize: string;
  token: string;
  refresh: string;
  /** The scopes to tick on the app, exactly. */
  scopes: string[];
  /** What those scopes let CoderHelm do, in plain words. Missing from older gateways. */
  reads?: string;
  /** Where the app is created. */
  console: string;
  /** The vendor's guide to creating one. */
  guide: string;
}

/** A team's own app for a catalog server, as its card shows it (never the secret). */
/** A sign-in that was started: where to send the browser, and what the page waiting on it needs. */
export interface SignInStart {
  authorize_url: string;
  /** The connection being signed in to (`figma`, `app-figma`, `ks-confluence`), for cancelling. Missing from older gateways. */
  server_id?: string;
  /** Seconds the sign-in can still be finished in. Missing from older gateways (ten minutes). */
  expires_in?: number;
}

export interface OwnAppState {
  /** The connection's id, for connect, disconnect and remove. */
  id: string;
  /** Whose app it signs in with: CoderHelm's or the team's own. Missing from older gateways (own). */
  source?: "coderhelm" | "own";
  /** The team's own app's client id; empty for CoderHelm's app. */
  client_id: string;
  has_secret: boolean;
  status: "connected" | "not_connected" | "needs_reconnect" | "failed";
  status_reason: string;
  connected_by: string;
  connected_at: string;
  /** The redirect URL to add to the app. */
  redirect_uri: string;
}

export interface EnabledPlugin {
  plugin_id: string;
  enabled: boolean;
  has_credentials: boolean;
  enabled_at: string | null;
  custom_prompt: string | null;
}

export interface MemoryOrigin {
  /** "run" (learned on a ticket) or "person" (someone added it). */
  source: string;
  run_id?: string;
  ticket_id?: string;
  title?: string;
  added_by?: string;
  edited_by?: string;
}

export interface MemoryItem {
  id: string;
  content: string;
  memory_type: string;
  tags: string[];
  confidence: number;
  created_at: number;
  accessed_at: number;
  access_count: number;
  topic?: string;
  topic_label?: string;
  pinned?: boolean;
  origin?: MemoryOrigin;
  uses?: number;
  last_used?: { at: string; run_id: string; title: string; agent?: string } | null;
  /** A review found the code contradicts it: possibly out of date. */
  flagged?: { at: string; note: string; link?: string } | null;
}

export interface MemoryFilters {
  source?: "run" | "person";
  topic?: string;
  pinned?: boolean;
  sort?: "newest" | "most_used";
}

/** One time a run on a person's machine said it left the plan (`deviate`). */
export interface RunDeviation {
  round: number;
  task: string;
  change: string;
  why: string;
  plan_version: string;
  at: string;
}

/** The plan a run works from, as its local rounds read it. */
export interface LocalRunPlan {
  run_id: string;
  ticket: string;
  repo: string;
  plan_version?: string;
  summary?: string;
  rationale?: string;
  deviations: RunDeviation[];
}

/** A memory a local run (or a person's own session) proposed: nobody
 * recalls it until outcomes back it or an admin keeps it. */
export interface MemoryProposal {
  id: string;
  repo: string;
  kind: "lesson" | "flaky" | "build_needs" | "fix_location" | string;
  kind_label: string;
  text: string;
  files: string[];
  run_id: string;
  round: number;
  ticket: string;
  proposed_by: string;
  via: "run" | "session" | string;
  created_at: string;
  state: "proposed" | "promoted" | "kept" | "dismissed" | string;
  agreeing_runs: string[];
  memory_id: string;
  decided_by: string;
  decided_at: string;
  waiting_for: string;
}

export interface MemoryProposalList {
  proposals: MemoryProposal[];
  waiting: number;
  can_decide: boolean;
}

export interface MemoryPreview {
  pinned: MemoryItem[];
  /** `similarity`: how close it is to the text, 0 to 1 (a server from before it sends only `score`). */
  recalled: { memory: MemoryItem; score: number; similarity?: number }[];
}

export interface AgentProfile {
  id: "reviewer" | "planner" | "coder" | "feedback" | "stop_judge";
  name: string;
  role: string;
  uses_repo_memory: boolean;
  /** Memories it was handed in the last 30 days, and how often it read them. */
  memory_uses?: number;
  memory_reads?: number;
  knows: { label: string; detail: string }[];
  learned: { text: string; source: string; at: string; link?: string | null }[];
  activity_label: string;
  activity_count: number;
  recent: { title: string; at: string; outcome: string; link?: string | null }[];
}

export interface MemoryListResponse {
  memories: MemoryItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface MemoryStats {
  total: number;
  by_type: Record<string, number>;
}

// Data sources
export type DataSourceKind = "api" | "logs" | "database" | "rest" | "search";

/** Where in a team's AWS account a logs or database source reads. */
export interface DataSourceAws {
  account: string;
  region: string;
  role_arn: string;
  log_groups: string[];
  /** Database cluster or Redshift warehouse name, "" for logs. */
  cluster: string;
  database: string;
  /** "redshift" for a data warehouse; PostgreSQL otherwise. */
  engine?: "postgres" | "redshift";
  /** Redshift: every database the team shared. */
  databases?: string[];
}

export interface DataSource {
  id: string;
  kind: DataSourceKind;
  /** Set for logs and database sources, null for an API. */
  aws?: DataSourceAws | null;
  name: string;
  /** The API's address. Empty for logs and databases. */
  url: string;
  status: "ready" | "error";
  status_message?: string;
  enabled: boolean;
  /** True from the first time the source is turned on. The reviewer uses a source only when it is enabled and its status is "ready". */
  setup_complete: boolean;
  /** Last four characters of the key, or "" for a very short key. */
  key_hint: string;
  has_mutations: boolean;
  /** API: kinds of data. Logs: shared log groups. Database: tables. */
  kinds: number | null;
  schema_available: boolean;
  hidden_fields: string[];
  /** Empty means all repositories. */
  repos: string[];
  last_checked_at: string;
  created_at: string;
  created_by: string;
  /** REST: the header the key is sent in. */
  header_name?: string;
  /** REST: fixed, non-secret headers sent on every call. */
  fixed_headers?: { name: string; value: string }[];
  /** REST: path prefixes agents may GET. */
  paths?: string[];
  /** Search: the cluster user. */
  user?: string;
  /** Search: indexes agents may read; empty for every index the user sees. */
  indexes?: string[];
  /** What agents should know when using it. */
  instructions?: string;
  /** Search: "" over the internet, or the private network ("1" to "3") it is read through. */
  network?: string;
}

/** One of the install's private networks, as Lambda has its function. */
export interface PrivateNetworkPlacement {
  network: string;
  vpc_id: string;
  subnet_ids: string[];
  security_group_ids: string[];
  /** Lambda's state: Active, Pending, Failed. */
  state: string;
}

/** The inbound rule a cluster's security group needs for a network. */
export interface PrivateNetworkRule {
  target_group: string;
  source_group: string;
  console_url: string;
  command: string;
}

/** Where a search source's AWS domain lives, and how to read it from inside its VPC. */
export interface PrivateNetworkPlan {
  /** False on CoderHelm's hosted service: it runs outside your AWS account. */
  available: boolean;
  why?: string;
  network?: string;
  networks?: PrivateNetworkPlacement[];
  domain?: {
    domain: string;
    region: string;
    endpoint: string;
    vpc_only: boolean;
    vpc_id: string;
    subnet_ids: string[];
    security_group_ids: string[];
  } | null;
  domain_error?: string | null;
  /** A network already in the domain's VPC (exists), or the free one to add with this stack value. */
  suggestion?: { network: string | null; exists: boolean; option_value: string; parameter: string } | null;
  /** True when the address's own domain is gone and `domain` has a similar name: its likely replacement. */
  replaced?: boolean;
  /** Whether the domain's security groups let the network in on 443 (null: couldn't read them). */
  access?: { network: string; allowed: boolean | null; rules: PrivateNetworkRule[] } | null;
}

/** What a REST API or OpenSearch cluster is set up with. */
export interface DataSourceReaderSettings {
  url?: string;
  header_name?: string;
  fixed_headers?: { name: string; value: string }[];
  paths?: string[];
  user?: string;
  indexes?: string[];
  /** Search: "" for the internet, or a private network ("1" to "3"). */
  network?: string;
}

export type DataSourceStepId =
  | "reach" | "sign_in" | "read" | "read_only" | "role" | "logs"
  // A search source on a private network, hop by hop from inside it.
  | "network" | "address" | "dns" | "tcp" | "tls";

export interface DataSourceCheck {
  id: DataSourceStepId;
  label: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

export interface DataSourceStepError {
  /** A step id (see DataSourceStepId). Show its label, never the id. */
  step: string;
  message: string;
  fix: string;
}

export interface DataSourceProbe {
  ok: boolean;
  kind: "graphql" | null;
  needs_key: boolean;
  error?: DataSourceStepError;
}

export interface DataSourceCheckResult {
  ok: boolean;
  checks: DataSourceCheck[];
  kinds: number | null;
  has_mutations: boolean;
  schema_available: boolean;
}

export interface DataSourceSample {
  label: string;
  query: string;
  /** Logs samples name the groups and time range they search. */
  log_groups?: string[];
  since?: string;
  /** Warehouse samples name the database they read. */
  database?: string | null;
}

/** How CoderHelm reaches a team's AWS account: the line the setup script printed, or a role it already uses. */
export type AwsAccess = { code: string } | { role_arn: string; region: string };

export interface AwsExistingConnection {
  role_arn: string;
  account: string;
  region: string;
  log_groups: string[];
}

export interface AwsSetup {
  script: string;
  existing: AwsExistingConnection[];
  role_prefix: string;
}

export interface AwsLogGroup {
  name: string;
  stored_mb: number;
  retention_days: number | null;
}

export interface AwsConnectResult {
  ok: boolean;
  checks: DataSourceCheck[];
  account?: string;
  region?: string;
  role_arn?: string;
  log_groups?: AwsLogGroup[];
  database?: { cluster: string; database: string } | null;
  /** A Redshift warehouse the pasted line includes, with its shared databases. */
  warehouse?: { cluster: string; databases: string[] } | null;
}

export interface DataSourceTryResult {
  ok: boolean;
  query: string;
  fields: string[];
  result?: string;
  hidden_count: number;
  ms: number;
  /** Why the lookup was refused, including what to do. */
  refused?: string;
  error?: DataSourceStepError;
  /** A short summary, like "12 rows" or "40 lines, 3.2 MB scanned". */
  note?: string;
}

/** A column a source's table and column names suggest holds a person's details. */
export interface HiddenSuggestion {
  /** `schema.table.column`, the form the hidden list takes. */
  entry: string;
  reason: string;
}

export interface HiddenSuggestions {
  suggestions: HiddenSuggestion[];
  dismissed: string[];
  /** When they were last worked out; empty before the first time. */
  checked_at?: string;
}

export interface DataSourceActivityEvent {
  at: string;
  source_id: string;
  source_name: string;
  /** The literal string "reviewer" for a review, otherwise a person's email. */
  actor: string;
  repo?: string;
  pr?: number;
  summary: string;
  /** The full lookup text as recorded. Older servers send only `summary`. */
  query?: string;
  /** Opaque position of this lookup, for paging further back with `before`. */
  cursor?: string;
  /** For a lookup that worked, a short note like "12 rows"; otherwise why it was refused or failed. */
  detail?: string;
  ok: boolean;
  /** `unknown_name`: it named a table, column, type or field the source doesn't have, so it wasn't sent. */
  outcome: "ok" | "refused" | "failed" | "unknown_name";
  ms: number;
  /** The run the lookup was made during, for a link to it. */
  run_id?: string;
  /** The work it was made during, e.g. "owner/name#12" or "owner/name · ABC-1". */
  origin?: string;
}

/** What to show of the lookup log. Empty fields match everything. */
export interface DataSourceActivityFilter {
  source?: string;
  /** An outcome, or "problems" for refused and failed. */
  outcome?: string;
  /** An agent ("reviewer", "planner", "coder"), or "people". */
  who?: string;
  q?: string;
  since?: string;
}

// ── Analytics ──────────────────────────────────────────────────────────────

export type AnalyticsDays = 7 | 30 | 90;
/** A number of days, or "mtd": this month so far against the same time elapsed last month. */
export type AnalyticsPeriod = AnalyticsDays | "mtd";
const analyticsQuery = (period: AnalyticsPeriod, repo?: string) => `${period === "mtd" ? "period=mtd" : `days=${period}`}${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`;

/** Times a person had to step in. */
export interface PersonTouches {
  total: number;
  commits: number;
  change_requests: number;
  answers: number;
  messages: number;
  retries: number;
  /** Pull requests whose commits and reviews aren't on record: above 0, `total` is the least it can be. */
  prs_not_recorded: number;
}

/** Finished work and what it took. */
export interface WorkCost {
  merged_prs: number;
  runs: number;
  /** Runs that failed or whose pull request was closed. */
  unmerged_runs: number;
  tokens: number;
  cache_read_tokens: number;
  /** The part of `tokens` those used. */
  unmerged_tokens: number;
  tokens_per_pr: number | null;
  /** On people's own Claude plans; never part of `tokens`. */
  claude_plan_tokens: number;
  claude_plan_tokens_per_pr: number | null;
  touches: PersonTouches;
  touches_per_pr: number | null;
  /** At least 5 merged pull requests: the averages mean something. */
  enough: boolean;
}

/** `GET /api/analytics/merged-prs`. */
export interface MergedPrCost {
  start: string;
  end: string;
  total: WorkCost;
  previous: WorkCost | null;
  not_compared: "too_few_merged" | "run_records_were_partial" | null;
  not_counted: { open_prs: number; open_runs: number; open_tokens: number; no_change_runs: number; no_change_tokens: number; claude_plan_tokens: number };
  by_repo: { name: string; cost: WorkCost }[];
  by_kind: { name: string; cost: WorkCost }[];
  /** Empty for a period under two weeks. */
  weeks: { start: string; end: string; cost: WorkCost }[];
  heaviest: {
    repo: string;
    pr_number: number;
    pr_url: string;
    title: string;
    run_id: string;
    kind: string;
    runs: number;
    attempts_before: number;
    tokens: number;
    claude_plan_tokens: number;
    touches: PersonTouches;
    why: string[];
  }[];
}

/** How much work there was in one period, each thing counted once. */
export interface AnalyticsCounts {
  /** Distinct tickets the runs worked on. */
  tickets: number;
  /** Every run, reruns included. */
  runs: number;
  /** Distinct PRs CoderHelm's runs opened or pushed to. */
  prs_opened: number;
  prs_merged: number;
  /** Neither merged nor closed yet. */
  prs_open: number;
  /** Distinct PRs with at least one posted review. */
  prs_reviewed: number;
  /** Answers to questions and re-checks that posted nothing are left out. */
  reviews_posted: number;
  approvals: number;
  changes_requested: number;
  /** Posted as a plain comment, without approving or asking for changes. */
  comments: number;
  repos: number;
  people: number;
  /** Runs that recorded who (or what) asked for them. */
  runs_with_requester: number;
  /** Deploys CoderHelm started: deploy workflow runs its app triggered (a
   * deploy label it added, a push to its PR, a merge it made, a tag or
   * release it created), one per run and environment. A person's are not. */
  deploys: number;
  deploys_preview: number;
  deploys_staging: number;
  deploys_prod: number;
  deploys_other: number;
  deploys_succeeded: number;
  deploys_failed: number;
  deploys_preview_failed: number;
  deploys_staging_failed: number;
  deploys_prod_failed: number;
  deploys_other_failed: number;
}

export interface AnalyticsComparison {
  current: AnalyticsCounts;
  previous: AnalyticsCounts;
  /** All of last month, when comparing month to date. */
  previous_full: AnalyticsCounts | null;
  previous_full_period: { start: string; end: string } | null;
  /** False when a period did not record who asked for nearly every run. */
  people_comparable: boolean;
  /** Since when deploys are known: how far back GitHub's run history was read (null: still reading). */
  deploys_since: string | null;
  /** True when every earlier period's deploys are known, so a 0 there is a real 0. */
  deploys_comparable: boolean;
  /** "counting" while earlier deploys are still being read, "before_records" when a period starts before they were read. */
  deploys_previous_state: "known" | "counting" | "before_records";
  /** "running" while earlier deploys are still being read from GitHub. */
  deploys_backfill: "done" | "running";
  /** Repositories whose workflow runs CoderHelm can't read. */
  deploys_no_access: string[];
  /** When some of this period's deploys were read from workflow names and jobs because CoderHelm can't read GitHub's Deployments: a sentence saying so (older servers: absent). */
  deploys_source_note?: string | null;
  /** Repositories the count gave up on after GitHub kept failing, with why (older servers: absent). */
  deploys_not_read?: { repo: string; reason: string }[];
  /** While earlier deploys are read: repositories read so far, of all (null once done, or before the first pass reports). */
  deploys_backfill_progress?: { read: number; total: number; resumes_at?: string | null } | null;
  /** Running totals by day; the previous values are null past the end of a shorter previous period. */
  daily: {
    offset: number;
    day: string;
    previous_day: string | null;
    tickets: number;
    prs_opened: number;
    prs_reviewed: number;
    deploys: number;
    previous_tickets: number | null;
    previous_prs_opened: number | null;
    previous_prs_reviewed: number | null;
    previous_deploys: number | null;
  }[];
}

export interface AnalyticsSummary {
  runs: number;
  prs_opened: number;
  prs_merged: number;
  prs_closed: number;
  prs_open: number;
  /** Merged out of merged and dropped (`common::merge_rate`), 0-1; null under 10. Older servers sent merged out of opened. */
  merge_rate: number | null;
  /** Closed without merging while still worked on; the rest are cleaned up or replaced. Missing on older servers. */
  prs_dropped?: number;
  prs_cleaned_up?: number;
  prs_replaced?: number;
  /** Failed runs, those a person then retried or started over included. */
  failed_runs: number;
  failure_rate: number | null;
  /** Of the failed runs, those a person retried. Older backends leave it out. */
  failed_then_retried?: number;
  /** Runs a person closed on purpose: not failures. Older backends leave it out. */
  closed_runs?: number;
  /**
   * What the team spent on model calls in the period. With `cost_basis`
   * "metered": every call the usage meter counted (runs, including work on
   * runs started earlier, reviews, follow-ups, chat). With "runs" (one
   * repository picked, or an older server): what the run records add up to.
   */
  cost_usd: number;
  /** What the run records add up to (runs only, on the day each started). */
  run_cost_usd?: number;
  cost_basis?: "metered" | "runs";
  /** The metered cost by what the calls were for, largest first. */
  cost_by_feature?: { feature: string; cost_usd: number }[];
  /** From the run records. */
  cost_per_run: number | null;
  /** From the run records. */
  cost_per_merged_pr: number | null;
  /** Tokens in plus out. */
  tokens?: number;
  tokens_per_run?: number | null;
  tokens_per_merged_pr?: number | null;
  tokens_in: number;
  tokens_out: number;
  median_run_minutes: number | null;
  median_hours_to_merge: number | null;
  /** How many merged PRs have both an open and a merge time. */
  time_to_merge_known: number;
  merged_untouched: number;
  merged_with_edits: number;
  /** How many merged PRs have a known count of people's commits. */
  edits_known: number;
  reviews: number;
}

export interface Analytics {
  /** Days in the period (for month to date, the days so far). */
  days: number;
  basis?: "days" | "month_to_date";
  period: { start: string; end: string };
  previous_period: { start: string; end: string };
  summary: AnalyticsSummary;
  previous: AnalyticsSummary;
  /** `cost_usd` and `tokens` are metered when the summary's `cost_basis` is "metered"; `run_*` are the run records'. */
  daily: { day: string; runs: number; prs_opened: number; merged: number; failed: number; cost_usd: number; tokens?: number; run_cost_usd?: number; run_tokens?: number; reviews: number }[];
  sources: { source: string; runs: number; prs: number; merged: number; merge_rate: number | null }[];
  repos: { repo: string; runs: number; prs: number; merged: number; failed: number; cost_usd: number; tokens?: number; merge_rate: number | null; reviews: number }[];
  /** One row per person (however Jira, GitHub or the dashboard named them), CoderHelm's own work, and runs that recorded nobody. */
  people: { person: string; kind?: "person" | "coderhelm" | "not_recorded"; runs: number; merged: number }[];
  /**
   * Failed runs by reason, most first. `stage` is the step most of the group
   * failed in and `retried` how many a person retried (older backends leave
   * both out).
   */
  failures: { reason: string; count: number; last_run_id: string; last_at: string; stage?: string; retried?: number }[];
  /** Reasons past the ones listed, summed. Missing from older backends. */
  failures_more?: { reasons: number; runs: number };
  /** Runs that stopped for a person and still wait, by what for. Missing from older backends. */
  waiting?: { total: number; reasons: { reason: string; count: number; last_run_id: string; last_at: string }[] };
  ci: {
    /** Runs whose own CI went red (runs red only on base-branch checks are counted apart). */
    runs_with_red_ci: number;
    fixed_by_coderhelm: number;
    /** Green after a CoderHelm fix, out of the red runs that are no longer running. */
    fix_rate: number | null;
    fix_attempts: number;
    fix_commits: number;
    /** Runs red only on failures that aren't the change's: checks that also
     * fail on the base branch, or a test the fix round showed is outside it. */
    red_on_base_runs?: number;
    /** How each red run ended. Missing from older backends. */
    outcomes?: AnalyticsCiOutcomes;
    /** Why CoderHelm left a red PR to a person, most common first. */
    gave_up_reasons?: { reason: string; count: number }[];
    /** Runs that ended in a state CoderHelm must never leave (both should be zero). Missing from older backends. */
    ended_wrong?: {
      completed_with_red_ci: number;
      completed_red_runs: string[];
      completed_after_stop: number;
      completed_after_stop_runs: string[];
    };
  };
  /** Runs the run guard ended for making no progress. Missing from older backends. */
  loops_stopped?: { total: number; reasons: { reason: string; count: number }[] };
  reviews: {
    posted: number; approve: number; request_changes: number; comment: number; questions: number; prs_reviewed: number;
    findings: number; findings_fixed: number; findings_settled_by_person: number; acted_on_rate: number | null;
    outcomes_known_reviews: number; thumbs_up: number; thumbs_down: number;
  };
  lookups: {
    total: number; refused: number; failed: number;
    by_source: { source: string; total: number; refused: number; failed: number }[];
    by_actor: { actor: string; total: number }[];
  };
  steps: { step: string; count: number; tokens_in: number; tokens_out: number; avg_seconds: number }[];
  steps_window_days: number;
  merged_recent: { run_id: string; title: string; repo: string; pr_number: number; pr_url: string; hours_to_merge: number | null; human_commits: number | null }[];
  failed_recent: { run_id: string; title: string; repo: string; reason: string; at: string; stage?: string; retried?: boolean }[];
  repo_names: string[];
  /** Absent from servers older than the comparison. */
  comparison?: AnalyticsComparison;
  /** Token use by part, kind of work and model. Absent from older servers. */
  token_use?: AnalyticsTokenUse;
}

/** The four token parts and their sum. */
export interface TokenParts {
  /** All four parts. */
  tokens: number;
  /** New input: not read from or written to the cache. */
  tokens_in: number;
  tokens_out: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

export type TokenWorkKind = "ticket_runs" | "security" | "follow_ups" | "reviews" | "chat" | "logs" | "other";
export type TokenRunOutcome = "merged" | "open" | "closed" | "failed" | "no_pr";
/** Why a number is not compared with the period before: the two were recorded differently. */
export type TokenNotComparable = "counting_started_later" | "run_records_were_partial";

export interface AnalyticsTokenUse {
  /** `metered`: every model call, on the day it was made. `runs`: the records of runs started in the period (one repository picked, or nothing metered). */
  basis: "metered" | "runs";
  /** The first day (UTC) any model call was counted one by one. */
  counted_since: string | null;
  /** The first whole day of that counting. */
  metered_from: string | null;
  /** The first whole day run records hold everything a run used. */
  run_records_from: string;
  total: TokenParts & { calls: number; cache_hit_share: number | null };
  /** Null when the period before was recorded differently. */
  previous: TokenParts | null;
  comparable: boolean;
  not_comparable: TokenNotComparable | null;
  daily: (TokenParts & { day: string })[];
  by_kind: (TokenParts & {
    kind: TokenWorkKind;
    calls: number;
    previous_tokens: number | null;
    /** What is lumped into this kind, heaviest first (empty when read from run records). */
    features: (TokenParts & { feature: string; calls: number })[];
  })[];
  by_model: (TokenParts & {
    model: string;
    calls: number;
    previous_tokens: number | null;
    /** Cache reads out of all input, 0-1. */
    cache_hit_share: number | null;
  })[];
  /** Runs started in the period whose pull request merged, and only those. */
  per_merged_pr: TokenParts & {
    prs: number;
    runs: number;
    tokens_per_pr: number | null;
    comparable: boolean;
    not_comparable: TokenNotComparable | null;
    previous: (TokenParts & { prs: number; runs: number; tokens_per_pr: number | null }) | null;
    by_kind: (TokenParts & { kind: TokenWorkKind; prs: number; runs: number; tokens_per_pr: number | null })[];
  };
  /** Every run started in the period, by how its work ended. */
  runs: TokenParts & { runs: number; by_outcome: (TokenParts & { outcome: TokenRunOutcome; runs: number })[] };
  heaviest_runs: (TokenParts & { run_id: string; title: string; repo: string; pr_number: number; pr_url: string; kind: TokenWorkKind; outcome: TokenRunOutcome })[];
  heaviest_prs: (TokenParts & { repo: string; pr_number: number; pr_url: string; title: string; run_id: string; runs: number; kind: TokenWorkKind; outcome: TokenRunOutcome })[];
}

// ── E2E test intelligence ─────────────────────────────────────────

export type TestState = "healthy" | "flaky" | "broken" | "quarantined" | "fixed";
export type TestSort = "impact" | "flake_rate" | "slowest" | "recent";
export type AttemptStatus = "passed" | "failed" | "timedOut" | "skipped" | "interrupted";
export type RunOutcome = "passed" | "failed" | "flaky" | "skipped";
/** How the runs whose CI went red ended up; each red run is in exactly one. */
export interface AnalyticsCiOutcomes {
  green_after_fix: number;
  /** Green without a CoderHelm fix (a person's push, a later run). */
  green_without_fix: number;
  /** Green after a re-run of the failed jobs, with no code change. */
  flaky: number;
  /** Red only on failures that aren't the change's (base branch, or a test
   * outside the change). */
  red_on_base: number;
  gave_up: number;
  running: number;
}

export type FixStatus ="reproducing" | "fixing" | "burn_in" | "opened" | "merged" | "failed";
export type CauseLabel =
  | "selector_changed"
  | "missing_wait"
  | "test_data_clash"
  | "environment"
  | "network"
  | "timing"
  | "order_dependence"
  | "animation_loader"
  | "unknown";

export interface TestSettings {
  enabled: boolean;
  auto_quarantine: boolean;
  fix_prs: boolean;
  tickets: "github" | "jira" | "off";
  burn_in: boolean;
  /** Empty means every repo. */
  repos: string[];
  /** Days a test stays quarantined before its owner gets a ticket (1–30). */
  ticket_after_days: number;
  /** Where each repository's test reports are kept, for fixes of failing and flaky tests. */
  report_sources?: TestReportSource[];
  /** Fix and removal runs CoderHelm starts by itself, per repository per week (1–10). Absent on older servers. */
  auto_fixes_per_week?: number;
}

/** A repository's automatic fix runs this week against the team's number. */
export interface AutoFixBudget {
  repo: string;
  /** Whether fix pull requests are turned on. */
  on: boolean;
  cap: number;
  used: number;
  /** When the week's count starts again. */
  resumes_at: string;
}

export interface QuarantineLink {
  kind: "pr" | "run";
  label: string;
  /** A pull request's address, or a run's id. */
  target: string;
}

/** How far a quarantined test is from leaving by itself. */
export interface QuarantineProgress {
  passes: number;
  needed: number;
  sources: number;
  sources_needed: number;
  minutes: number;
  minutes_needed: number;
  last_failure_at?: string | null;
  not_before?: string | null;
  ready: boolean;
  line: string;
}

export type QuarantineState = "idle" | "fix_running" | "fix_pr" | "fix_merged" | "fix_failed" | "removal_running" | "removal_pr";
export type QuarantineAction = "fix" | "remove" | "release";

/** Where a quarantined test stands and what happens next. */
export interface QuarantineStanding {
  state: QuarantineState;
  headline: string;
  link?: QuarantineLink | null;
  /** The attempt before this one that did not hold: what happened. */
  attempt?: string | null;
  attempt_link?: QuarantineLink | null;
  /** Why CoderHelm has not fixed it by itself. Empty while work is in flight. */
  why: string;
  hold: string;
  actions: QuarantineAction[];
  progress: QuarantineProgress;
}

export interface TestRemoval {
  status: "running" | "opened" | "merged" | "declined" | "failed";
  by: string;
  at: string;
  pr?: { url: string; state: string; by?: string | null } | null;
  reason?: string | null;
  approved_by?: string[];
}

export interface TestReportSource {
  /** `owner/name`. */
  repo: string;
  /** `s3://bucket/prefix/{run_id}/{attempt}/`, or `ci` for the run's GitHub Actions artifacts. */
  location: string;
  /** The preview or staging address the tests run against when repeated; `{pr}` is the PR number. Empty: none. */
  target_url: string;
}

export type TestRunner = "playwright" | "jest" | "vitest" | "cypress" | "junit";
export type TestSetupStatus = "no_tests" | "needs_setup" | "in_progress" | "waiting" | "nothing_received" | "set_up";
export type TestSetupStepState = "done" | "missing" | "partial" | "unknown" | "unsupported";

export interface TestSetupPr {
  /** queued, reading, opening, open, merged, closed, nothing_to_do or failed */
  status: string;
  kind: "setup" | "repair" | string;
  quarantine: boolean;
  number?: number | null;
  url?: string | null;
  head_sha?: string | null;
  workflow_path: string;
  error?: string | null;
  actor: string;
  created_at: string;
  updated_at: string;
  merged_at?: string | null;
  /** The PR's checks in one word, read live: none, pending, success or failure. */
  ci?: "none" | "pending" | "success" | "failure" | null;
}

export interface TestRepoSetup {
  repo: string;
  default_branch: string;
  status: TestSetupStatus;
  runner: TestRunner | null;
  runners: TestRunner[];
  workflow: { path: string; job_id: string; job_name?: string | null; step_name?: string | null; test_command?: string | null } | null;
  steps: {
    upload: { state: TestSetupStepState; detail: string; paths: string[] };
    reporter: { state: TestSetupStepState; detail: string; file?: string | null };
    quarantine: { state: TestSetupStepState; detail: string };
  };
  results: { last_at: string | null; run_url: string | null; tests: number; empty_runs: number };
  quarantine_fetch: { last_at: string; run_url?: string | null } | null;
  /** Why runs arrive without results, when the step is in place. */
  cause: { text: string; fixable: boolean; last_run_url?: string | null } | null;
  pr: TestSetupPr | null;
  can_auto: { upload: boolean; quarantine: boolean; repair: boolean; why?: string | null };
  snippets: {
    upload: string;
    quarantine: string;
    reporter: { file: string; code: string };
    by_runner?: Partial<Record<TestRunner, { upload: string; reporter: { file: string; code: string } }>>;
  };
  checked_at?: string | null;
  error?: string | null;
}

export interface TestSetupAsk {
  repo: string;
  quarantine?: boolean;
  repair?: boolean;
}

export interface TestSetupPreview {
  repo: string;
  path: string;
  branch: string;
  base: string;
  title: string;
  body: string;
  added: string[];
  notes: string[];
  diff: string;
}

export interface TestSummary {
  repos: string[];
  counts: Record<TestState, number>;
  prs_blocked_7d: number;
  ci_minutes_lost_7d: number;
  prs_rescued_7d: number;
  runs_7d: number;
  pass_rate_7d: number;
  flake_rate_7d: number;
  /** 30 days, oldest first. Rates are 0–1. */
  trend: { day: string; runs: number; pass_rate: number; flake_rate: number }[];
}

export interface TestRun {
  run_key: string;
  repo: string;
  workflow: string;
  run_id: number;
  run_attempt: number;
  branch: string;
  pr?: number | null;
  sha: string;
  event: string;
  framework: string;
  started_at: string;
  duration_ms: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  bad_run: boolean;
  url: string;
  status: "passed" | "failed";
}

export interface TestAttempt {
  retry: number;
  status: AttemptStatus;
  duration_ms: number;
  error?: { message: string; signature: string } | null;
  trace_url?: string | null;
  video_url?: string | null;
  screenshot_url?: string | null;
}

export interface TestRunExecution {
  test_id: string;
  title: string;
  file: string;
  project?: string | null;
  attempts: TestAttempt[];
  outcome: RunOutcome;
}

export interface TestCase {
  id: string;
  repo: string;
  framework: string;
  file: string;
  title: string;
  project?: string | null;
  state: TestState;
  flags: string[];
  owner?: string | null;
  cause?: {
    label: CauseLabel;
    evidence: string;
    /** What outside the test it depends on. */
    depends_on?: string | null;
    /** How the test can be made independent of that, or why not. */
    independent?: string | null;
    /** Set once later runs contradict it: what the history shows now. */
    out_of_date?: string | null;
  } | null;
  runs_30d: number;
  fail_rate_30d: number;
  flake_rate_30d: number;
  flips_14d: number;
  prs_blocked_7d: number;
  minutes_lost_7d: number;
  p50_ms: number;
  p95_ms: number;
  last_seen: string;
  quarantined_since?: string | null;
  never_quarantine: boolean;
  ticket_url?: string | null;
  fix_pr_url?: string | null;
  fix_status?: FixStatus | null;
  /** Where a quarantined test stands. Absent on older servers, null when not quarantined. */
  quarantine?: QuarantineStanding | null;
  /** Why the test is called unstable, when it keeps leaving and re-entering quarantine. */
  unstable?: string | null;
  /** The last time it left quarantine by itself, with the evidence. */
  release?: { at: string; reason: string; passes: number; sources: number; hours: number } | null;
  removal?: TestRemoval | null;
  /** Removed by a merged pull request. */
  removed?: boolean;
}

export interface TestHistoryRun {
  run_key: string;
  sha: string;
  branch: string;
  pr?: number | null;
  at: string;
  outcome: RunOutcome;
  attempts: TestAttempt[];
}

export interface TestStateEvent {
  at: string;
  from: TestState;
  to: TestState;
  reason: string;
  actor: string;
}

export interface FailureGroup {
  signature: string;
  message: string;
  selector?: string | null;
  step?: string | null;
  tests: number;
  failures_7d: number;
  last_seen: string;
  test_ids: string[];
  cause?: CauseLabel | null;
}

export interface CoverageArea {
  area: string;
  paths: string[];
  tests: { id: string; title: string }[];
  runs_30d: number;
  covered: boolean;
}

/** Why a page or journey is worth a test, strongest first. */
export type TestReason = "errors" | "risky" | "busy" | "changes" | "bug_fix";

export interface TestRecommendation {
  id: string;
  repo: string;
  area?: string | null;
  /** The page's or journey's plain name ("Checkout page"). */
  title: string;
  /** One line on why it matters. */
  why: string;
  evidence: {
    kind: "bug_ticket" | "changed_code" | "route" | "traffic" | "pr" | "bug_fix" | "error" | "alert";
    text: string;
    url?: string | null;
  }[];
  status: "open" | "accepted" | "generating" | "pr_opened" | "dismissed";
  pr_url?: string | null;
  kind?: "page" | "journey" | null;
  route?: string | null;
  reason?: TestReason | null;
  reasons?: TestReason[];
  score?: number;
  /** The pull requests that changed it, newest first. */
  prs?: { number: number; title: string; url: string; at?: string; fix?: boolean }[];
  /** Dismissed before, back because new evidence arrived. */
  reopened?: boolean;
  created_at?: string;
}

/** Pages and journeys counted with and without a test. */
export interface CoverageSummary {
  pages: number;
  pages_covered: number;
  journeys: number;
  journeys_covered: number;
  suggestions: number;
  unplaced_files?: number;
}

export interface TestCoverage {
  areas: CoverageArea[];
  recommendations: TestRecommendation[];
  /** Absent from servers before suggestions were about pages. */
  summary?: CoverageSummary | null;
  dismissed?: number;
  /** Suggestions are being built again under new rules. */
  rebuilding?: boolean;
}

export type ConnectorKind = "newrelic" | "confluence" | "opensearch" | "rest" | "metrics" | "airflow";
/** A connection set up with a key in Settings → Integrations. */
export type KeyConnectorKind = "newrelic" | "confluence" | "opensearch" | "rest";
/** A connection's id in routes: its kind, or `rest:<name>` for one of the team's REST APIs. */
export type ConnectorId = KeyConnectorKind | `rest:${string}`;

/** A monitoring, docs or pipeline connection. Keys are never returned. */
export interface Connector {
  kind: ConnectorKind;
  /** `rest:<name>` for a named REST API, else the kind. */
  id?: string;
  /** A REST API's name (how agents pick it). */
  name?: string;
  label: string;
  connected: boolean;
  /** An empty card for adding one more of a kind that's named per connection. */
  needs_name?: boolean;
  /** What agents should know when using it. */
  instructions?: string;
  enabled?: boolean;
  status?: string;
  status_message?: string;
  key_hint?: string;
  region?: string;
  account_ids?: string[];
  site?: string;
  email?: string;
  spaces?: string[];
  write_enabled?: boolean;
  write_pages?: string[];
  /**
   * Confluence: `jira_app` when it goes through the team's CoderHelm Jira app, `sign_in` when agents read
   * with the Atlassian sign-in the team made for Knowledge (no token either way), else empty.
   */
  via?: string;
  environments?: string[];
  indexes?: string[];
  hidden_fields?: string[];
  header_name?: string;
  paths?: string[];
  repos?: string[];
  aws?: { account: string; region: string; role: string } | null;
  updated_at?: string;
  updated_by?: string;
}

export type IntegrationStatus = "connected" | "needs_credentials" | "needs_reconnect" | "not_connected" | "error";
export type IntegrationAction = "connect" | "add_credentials" | "reconnect" | "check_again" | "manage";
export type IntegrationSection = "code" | "cloud" | "monitoring" | "docs" | "chat" | "mcp" | "other";

// ── Remote MCP servers ────────────────────────────────────────────

/** How a remote MCP server signs in. */
export type McpAuth = "none" | "header" | "oauth";
export type McpStatus = "not_connected" | "connected" | "needs_reconnect" | "failed";

/** One tool a remote server lists, and whether agents get it. */
export interface McpTool {
  name: string;
  title: string | null;
  description: string;
  /** From the server's own hints; `unknown` when it gives none. */
  access: "read" | "write" | "unknown";
  allowed: boolean;
  /** Approved by a second admin (always, with one admin). */
  approved: boolean;
  /** False when its name can't be offered to a model (too long or unusual). */
  offerable: boolean;
}

/** A remote MCP server, as the API shows it: never a token, key or client secret. */
export interface McpServer {
  id: string;
  name: string;
  url: string;
  /** The catalog entry it connects (`linear`), or empty for one added by address. */
  catalog_id: string;
  auth: McpAuth;
  /** One connection for the team, or one per person. */
  sharing: "shared" | "personal";
  header_name: string;
  has_key: boolean;
  issuer: string | null;
  registration: string | null;
  /** The sign-in server has no registration: an admin pastes a client id. */
  needs_client: boolean;
  has_client: boolean;
  scopes: string[];
  status: McpStatus;
  status_reason: string;
  status_at: string;
  /** Your own connection (a personal server), or the team's. */
  my_connection: { status: McpStatus; status_reason: string; connected_at: string } | null;
  tools: McpTool[];
  skipped: { name: string; reason: string }[];
  tools_listed_at: string;
  /** Allowed tools waiting for a second admin. */
  awaiting_approval: string[];
  /** Who last widened the allowed tools (they can't approve them). */
  changed_by: string;
  custom_prompt: string;
  added_by: string;
  added_at: string;
}

/** What asking a server how it signs in found. */
export interface McpDetected {
  auth: McpAuth;
  tool_count?: number;
  issuer?: string;
  resource?: string;
  scopes?: string[];
  /** `manual`: the sign-in server can't register CoderHelm on its own. */
  registration?: "automatic" | "manual";
}

export interface McpCall {
  tool: string;
  actor: string;
  ok: boolean;
  ms: number;
  detail: string;
  at: string;
}

export interface McpAddRequest {
  /** With `catalog_id`: a key for a catalog server whose remote server takes one. */
  key?: string;
  url?: string;
  name?: string;
  catalog_id?: string;
  sharing?: "shared" | "personal";
  header_name?: string;
  header_value?: string;
  client_id?: string;
  client_secret?: string;
}

/** One card on Settings → Integrations. */
export interface Integration {
  /** `github`, `atlassian` (Jira, Confluence and Atlassian's own server), `aws` or `aws-<account>`, `newrelic`, `teams`, or an MCP server id. */
  id: string;
  section: IntegrationSection;
  name: string;
  /** What CoderHelm does with it, in a sentence. */
  does: string;
  status: IntegrationStatus;
  /** Why it isn't working, or a note. */
  reason: string;
  action: IntegrationAction;
  /** RFC 3339, or empty when never checked. */
  last_check: string;
  /** A page with more settings, or empty. */
  manage_href: string;
  detail: Record<string, unknown>;
  /**
   * What the product is used for, worked out by the API from every way the team reaches it (a key, the
   * Jira app, a sign-in for agents, a sign-in for Knowledge). Empty for a product with one use and one way.
   */
  uses?: IntegrationUse[];
  /** The way that works, in words ("the team's Atlassian sign-in", "a key"); empty when the card doesn't say. */
  how?: string;
  /** Who connected it and when, when the record says. */
  connected_by?: string;
  connected_at?: string;
}

/**
 * One piece of the one Atlassian card (`detail.parts`): the Jira app, Confluence, and Atlassian's own
 * server for agent tools. `item` is the piece's own card, set up and fixed as it always was.
 */
export interface AtlassianPart {
  id: "jira" | "confluence" | "agent_tools";
  name: string;
  /** What the piece does, in a sentence. */
  what: string;
  item: Integration | null;
}

/** One use of a product. `on` works; `attention` is set up but broken; `ready` a working sign-in can serve it; `needs` takes a different grant. */
export interface IntegrationUse {
  id: "runs" | "knowledge";
  label: string;
  state: "on" | "attention" | "ready" | "needs" | "off";
  /** The way it is served ("an API token"); empty when nothing serves it. */
  how: string;
  /** What it takes, or why it is broken. */
  detail: string;
  /** The one next step: `use_in_runs`, `connect`, `reconnect`, `check_again`, `add_credentials` or `link` (to `href`). */
  action: { kind: string; label: string; href: string } | null;
}

/** The sign-in made so Knowledge can sync a product (`detail.knowledge` on its card). */
export interface KnowledgeSignIn {
  /** The Knowledge source kind: `confluence`, `notion`, `sanity`, `google_drive`. */
  kind: string;
  label: string;
  /** Its connection (`ks-confluence`), for cancelling a sign-in. */
  server_id: string;
  /** One person's sign-in (Sanity) and not the team's. */
  personal: boolean;
  status: IntegrationStatus;
  reason: string;
  connected_by: string;
  connected_at: string;
  /** How many Knowledge sources sync from it. */
  sources: number;
}

export interface IntegrationsResponse {
  can_edit: boolean;
  items: Integration[];
  /** Old metrics or Airflow connections folded into AWS accounts on this load. */
  migrated: number;
}

/** One ability of a connected AWS account. `available` is null until checked. */
export interface AwsAbility {
  available: boolean | null;
  on: boolean;
  switched_off?: boolean;
}

export interface AwsAccountAbilities {
  account: string;
  region: string;
  role: string;
  status: string;
  checked_at: string;
  check_error: string;
  logs: AwsAbility;
  metrics: AwsAbility;
  airflow: AwsAbility & { found: string[]; skipped: string[]; environments: string[] };
  /** Infrastructure vulnerabilities: an admin switched it on, and whether the role has the reads (null: not checked). */
  infrastructure?: { available: boolean | null; on: boolean; missing: string[] };
  /** Abilities the role lacks that the add-on stack gives. */
  missing?: string[];
  update_url?: string | null;
  stack_name?: string;
  /** The self-hosted install's own account: read with the install's own role, which version updates keep current. */
  install_account?: boolean;
  /** The last live check of this release's permissions. */
  permissions?: AwsPermissions | null;
  /** What the account's AWS access page holds. */
  access?: { scopes: string[]; buckets: number; added: number; role: string; applied: boolean; pending: boolean };
}

/** One group of the role's permissions: what CoderHelm reads with them, and which are missing. */
export interface AwsPermissionGroup {
  key: string;
  name: string;
  why: string;
  actions: string[];
  missing: string[];
  /** An optional read (infrastructure vulnerabilities, Inspector, Health): never makes the role "need an update" by itself. */
  optional?: boolean;
  /** Missing actions a permissions boundary blocks (on a self-hosted install: its permission limit). */
  boundary_blocked?: string[];
  /** Another account's role: the one-click stack update that turns this optional read on. */
  turn_on_url?: string | null;
}

/** The install's switches for what it reads in its own account (lambda/updater, OPTION_PARAMS). */
export type InstallOption = "InfrastructureVulnerabilities" | "InspectorFindings" | "HealthEvents";
/** A private network's install stack parameter: "" or vpc-<id>:subnet-<id>[,subnet-<id>...]. */
export type PrivateNetworkParam = "PrivateNetwork1" | "PrivateNetwork2" | "PrivateNetwork3";

/** A live check of a connected account's role against this release's permissions. */
export interface AwsPermissions {
  account: string;
  region: string;
  status: "up_to_date" | "update_needed" | "error";
  /** `simulate` (IAM's policy simulator) or `probe` (one read of each kind). */
  method: string;
  checked_at: string;
  permissions_id: string;
  /** Checked against this release's permissions. */
  current: boolean;
  missing_count: number;
  missing: { action: string; ability: string | null; ability_name: string | null }[];
  missing_abilities: string[];
  abilities: AwsPermissionGroup[];
  update: { url: string; stack_name: string; template_url: string; sign_in_account: string; stacks_url: string } | null;
  /** The self-hosted install's own account: its read-only permissions come with version updates, never from a stack in AWS. */
  install_account?: boolean;
  /** The role checked (its name). */
  role?: string;
  problem: { code: string; message: string; fix: string } | null;
}

/** What the connect panel needs to make the role: the Launch Stack link and the manual details. */
export interface AwsRoleSetup {
  cfn_url: string;
  external_id: string;
  template_url: string;
  /** The account the role trusts: this install's own on a self-hosted install. */
  account_id: string;
  trusted_role_prefix: string;
  self_hosted: boolean;
  abilities: { key: string; name: string; why: string; actions: string[] }[];
  permissions_id: string;
}

export interface AwsAbilityReply {
  account: AwsAccountAbilities;
  status: IntegrationStatus;
  reason: string;
  last_check: string;
}

/** Why a team sits under its organisation in the admin overview. */
export type AdminTeamLink = "main" | "github" | "jira" | "member" | "domain";

/** One team in the platform admin's overview. */
export interface AdminTeam {
  team_id: string;
  name: string;
  status: string;
  plan: string;
  created_at: string;
  members: number;
  invites: number;
  repos: number;
  /** Runs started (agent and plugin runs), in all and this month. */
  runs_total: number;
  runs_month: number;
  /** Pull requests the reviewer posted a review on, each counted once (in all, and once this month). */
  reviews_total: number;
  reviews_month: number;
  cost_month_usd: number;
  tokens_month: number;
  /** Later of members' last sign-in and last use; empty when unknown. */
  last_active_at: string;
  github_org: string;
  has_installation: boolean;
  jira_site: string;
  /** A team of one whose member also belongs to another team. */
  personal: boolean;
  /** Has runs or reviews, or (not personal) repos or a GitHub installation. */
  active: boolean;
  link: AdminTeamLink;
  /** Team switches; only `plugins` so far. */
  flags?: { plugins?: boolean };
}

/** Teams that belong together: the same GitHub installation, Jira site, people or company domain. */
export interface AdminOrg {
  key: string;
  label: string;
  label_from: "github" | "jira" | "name" | "domain" | "none";
  domain: string;
  active: boolean;
  team_count: number;
  personal_count: number;
  members: number;
  repos: number;
  /** Sums of the teams' counts (see AdminTeam). */
  runs_total: number;
  runs_month: number;
  reviews_total: number;
  reviews_month: number;
  cost_month_usd: number;
  tokens_month?: number;
  last_active_at: string;
  created_at: string;
  plan: string;
  /** Main team first. */
  teams: AdminTeam[];
}

export interface AdminTeamsReply {
  month: string;
  orgs: AdminOrg[];
  teams: AdminTeam[];
  counts: { teams: number; orgs: number; active_orgs: number; inactive_orgs: number };
}

export type BetaSignupStatus = "new" | "invited" | "joined";

/** One person on the beta waitlist. */
export interface BetaSignup {
  email: string;
  original_email: string;
  company: string;
  /** Company email domain; empty for public mail. */
  domain: string;
  reason: string;
  created_at: string;
  status: BetaSignupStatus;
  invited_at: string;
}

export interface BetaSignupsReply {
  signups: BetaSignup[];
  counts: { new: number; invited: number; joined: number; total: number };
}

/** Whose move it is: `open` is support's, `waiting` the customer's. */
export type SupportStatus = "open" | "waiting" | "resolved";
export type SupportPriority = "normal" | "high" | "urgent";
export type SupportItemKind = "run" | "review" | "release" | "plan" | "alert" | "data_source";

/** An item to attach: the server reads its name and status from the team's own record. */
export interface SupportItemRef {
  kind: SupportItemKind;
  id: string;
  label?: string;
  repo?: string;
}

export interface SupportGrant {
  id: string;
  granted_by_email: string;
  granted_at: string;
  until: string;
  note: string;
  ticket_id: string;
  revoked_at: string;
  revoked_by_email: string;
  active: boolean;
}

export interface SupportAuditEntry {
  id: string;
  at: string;
  kind: "granted" | "revoked" | "session_start" | "read" | "refused";
  actor_email: string;
  method: string;
  route: string;
  ticket_id: string;
  detail: string;
}

export interface SupportAccess {
  grant: SupportGrant | null;
  windows: number[];
  log: SupportAuditEntry[];
}

export type SupportViewStatus =
  | { active: false }
  | { active: true; team_id: string; team_name: string; until: string; read_only: true };

export interface SupportItem {
  kind: SupportItemKind;
  id: string;
  label: string;
  repo: string;
  /** Its status when attached: a run's status, a review's verdict, an alert's outcome. */
  status: string;
}

export interface SupportTicket {
  id: string;
  team_id: string;
  team_name: string;
  subject: string;
  status: SupportStatus;
  priority: SupportPriority;
  opened_by_id: string;
  opened_by_email: string;
  opened_by_name: string;
  role: string;
  context: { page: string; item: SupportItem | null; items?: SupportItem[]; user_agent: string };
  created_at: string;
  updated_at: string;
  last_actor: "customer" | "support";
  message_count: number;
  /** Everyone else on the ticket; they get its emails. */
  participants?: SupportParticipant[];
  /** The latest message, one line, and who wrote it. */
  last_snippet?: string;
  last_author_name?: string;
  /** On a self-hosted install: whether the ticket reached CoderHelm's support. */
  coderhelm?: SupportDelivery;
  /** Staff only, on the hosted service: the team's plan, whether it counts as paid, and when the first reply is due (spec 18). */
  plan?: SupportPlan;
}

/** A ticket's plan chip and reply target, as staff see them. */
export interface SupportPlan {
  /** "Team", "Team, annual", "Free", "Internal", "Past due", "Paused", "Disputed", "Self-hosted" and the relay labels. */
  label: string;
  paid: boolean;
  /** RFC 3339, UTC. */
  reply_due_by: string;
}

/** A self-hosted install's ticket on its way to CoderHelm's support. */
export interface SupportDelivery {
  state: "sending" | "sent";
  /** Why the install couldn't send it yet, in words. */
  error?: string;
  sent_at?: string;
}

export interface SupportParticipant {
  /** `USER#…`; empty for an address copied by email. */
  user_id: string;
  email: string;
  name: string;
  /** Copied by email only: not on the team, cannot sign in. */
  outside: boolean;
  added_by: string;
  added_at: string;
}

export interface SupportPersonRef {
  user_id?: string;
  email?: string;
}

export interface SupportMessage {
  id: string;
  kind: "message" | "event";
  author: "customer" | "support";
  author_email: string;
  author_name: string;
  body: string;
  created_at: string;
  attachments?: SupportItem[];
}

export interface SupportDetail {
  ticket: SupportTicket;
  messages: SupportMessage[];
  /** Admin answers only: when the team's support access ends, or null. */
  support_access?: { until: string | null };
  /** Avatars of the people on the ticket, by lowercased address. */
  avatars?: Record<string, string>;
}

export interface NewSupportTicket {
  subject: string;
  body: string;
  priority?: SupportPriority;
  page?: string;
  item?: SupportItemRef;
  items?: SupportItemRef[];
  /** People on the ticket from the start, checked like adding them later. */
  people?: SupportPersonRef[];
}

// ── Learning ────────────────────────────────────────────────────────

export type LearningAgent = "reviewer" | "coder" | "planner" | (string & {});
export type LearningAdjustment = "suppress" | "downgrade" | "raise" | "none";

export interface LearningRewardRow {
  reward: number;
  events: number;
  positive: number;
  negative: number;
}

export interface LearningEvidence {
  kind: string;
  at: string;
  pr?: number;
  run_id?: string;
  detail?: string;
}

export interface LearningChange {
  id: string;
  repo: string;
  kind: "calibration" | "variant" | "lesson" | (string & {});
  key: string;
  from: string;
  to: string;
  reason: string;
  evidence: LearningEvidence[];
  at: string;
  reverted: boolean;
  reverted_by: string;
  reverted_at: string;
}

export interface LearningCategory {
  repo: string;
  category: string;
  accepted: number;
  dismissed: number;
  ignored: number;
  accept_rate: number;
  adjustment: LearningAdjustment;
  exempt: boolean;
  reverted: boolean;
  reason: string;
}

/** One time an example was given to an agent: a coding run, or a review of a pull request. */
export interface LearningExemplarUse {
  at: string;
  agent: "reviewer" | "coder" | (string & {});
  run_id?: string;
  pr?: number;
}

export interface LearningExemplar {
  id: string;
  repo: string;
  kind: "finding" | "fix" | (string & {});
  polarity: "good" | "avoid";
  category: string;
  area: string;
  /** One clean line; older gateways send only `text`. */
  title?: string;
  /** Short markdown, markup and boilerplate removed. */
  summary?: string;
  /** Why it is an example ("CI passed on the first try, merged without changes"). */
  reason?: string;
  text: string;
  reward: number;
  /** Outcomes its reward adds up. */
  events?: number;
  uses: number;
  created_at: string;
  pr?: number;
  /** The run that made the change (code changes). */
  run_id?: string;
  last_used_at?: string;
  /** The latest uses, oldest first. */
  used_by?: LearningExemplarUse[];
}

export interface LearningArm {
  key: string;
  label: string;
  pulls: number;
  mean: number;
  ucb: number;
  eligible: boolean;
}

export interface LearningBandit {
  agent: LearningAgent;
  pinned: string;
  default_arm: string;
  exploration_cap: number;
  arms: LearningArm[];
}

export interface StrategyRow {
  key: string;
  label: string;
  proposed: boolean;
  retired: boolean;
  pinned: boolean;
  /** `way` (a way of working) or `model` (another model). Absent from an older gateway. */
  dimension?: "way" | "model";
  /** Budget factor, 0.5 to 2. */
  factor: number;
  settled: number;
  provisional: number;
  tries: number;
  /** Settled results that landed well, of `kept_of` settled. */
  kept?: number;
  kept_of?: number;
  kept_rate?: number | null;
  /** Tokens its results used, and per result. */
  tokens?: number;
  tokens_per_result?: number | null;
  under_sampled: boolean;
  why: string;
  retire_change?: string;
  /** The model a model strategy runs on; null for one that runs on the step's own route. */
  model?: string | null;
  /** How likely it beats the agent's other ways for the tokens it uses; null with too few results. */
  chance_better?: number | null;
  /** That chance in one word. Absent from an older gateway. */
  verdict?: "better" | "worse" | "no_clear_difference" | "too_early" | "stopped" | (string & {});
}

export interface StrategyAgent {
  agent: string;
  frozen: boolean;
  strategies: StrategyRow[];
}

export interface StrategyProposal {
  agent: string;
  status: string;
  reason: string;
  at: string;
  from: string[];
  strategy: { key: string; label: string };
}

/** One experiment of "What it's trying now", in the server's words. */
export interface TryingExperiment {
  key: string;
  label: string;
  kind: "way" | "model";
  model: string | null;
  /** The model by name, such as "Opus 5.6". */
  model_name: string | null;
  proposed: boolean;
  state: "better" | "worse" | "same" | "gathering" | "stopped" | (string & {});
  state_label: string;
  /** Kept and tokens against the standard way, or why it stopped. */
  headline: string;
  /** How sure, in words; empty while gathering. */
  sure: string;
  progress: { have: number; need: number };
  /** When a verdict is likely at the current pace; null once decided. */
  eta: string | null;
  /** Where it differs from the standard way, when only on some work. */
  note: string;
  pinned: boolean;
  retired: boolean;
  second: { pull_requests: number; better: number; worse: number; same: number; line: string } | null;
  numbers: {
    results: number;
    settled: number;
    kept: number;
    kept_rate: number | null;
    tokens_per_result: number | null;
    tries: number;
    chance_better: number | null;
    recent_results: number;
  };
  actions: { pin: boolean; unpin: boolean; stop: boolean; restore: boolean };
}

export interface TryingAgent {
  agent: string;
  name: string;
  /** What runs now, in one line. */
  now: string;
  pinned: boolean;
  standard: {
    key: string;
    pinned: boolean;
    runs_on: string;
    kept_rate: number | null;
    settled: number;
    results: number;
    tokens_per_result: number | null;
    line: string;
    actions: { pin: boolean; unpin: boolean };
  };
  ways: TryingExperiment[];
  models: TryingExperiment[];
  allowed_models: string[];
  gathering: number;
}

export interface TryingView {
  summary: string;
  verdict_needs: number;
  agents: TryingAgent[];
  second_reading?: { enabled: boolean; daily_tokens: number; spent_today_tokens: number; line: string };
  settings_link?: string;
}

export interface StrategyBoard {
  agents: StrategyAgent[];
  /** "What it's trying now", as the page and the MCP learning_trying tool say it. Absent from an older gateway. */
  trying?: TryingView;
  frozen: boolean;
  freeze: { change: string; reason: string };
  can_manage: boolean;
  check: {
    judged: number;
    checked: number;
    disagreed: number;
    /** Judge "no" answers that a settled outcome outranked. */
    outranked?: number;
    contradicted: number;
    rate: number;
    tolerance: number;
    sample_share: number;
    judge?: { enabled: boolean; daily_tokens: number; spent_today_tokens: number; line: string };
  };
  /** Two cheap attempts on risky tickets: the admin's switch and whether the allocator's record supports it. */
  attempts?: {
    off: boolean;
    supported: boolean;
    lighter: { settled: number };
    stronger: { settled: number };
    /** "Two attempts: on or off", then the last pairs' results. */
    line?: string;
    /** The last settled pairs, newest first. */
    last?: { ticket: string; outcome: string; settled_at: string; text: string }[];
  };
  rescore: { done?: boolean; changed?: number; left?: number } | null;
  proposals: StrategyProposal[];
  ranges: { min_factor: number; max_factor: number };
}

export interface Learning {
  days: number;
  repo: string;
  min_samples: number;
  can_manage: boolean;
  weights: Record<string, number>;
  default_weights: Record<string, number>;
  signals: { kind: string; label: string; weight: number; count: number }[];
  totals: { events: number; reward: number };
  trend: { date: string; agent: LearningAgent; repo: string; reward: number; events: number }[];
  agents: ({ agent: LearningAgent } & LearningRewardRow)[];
  repos: ({ repo: string } & LearningRewardRow)[];
  categories: LearningCategory[];
  changes: LearningChange[];
  exemplars: LearningExemplar[];
  bandit: LearningBandit[];
  /** Per week (Monday), agent and repository: outcomes that landed well, badly, or neither. Absent from an older gateway. */
  weekly?: LearningWeek[];
  /** Per agent ("all" first): this period against the one before, with a verdict. */
  outcomes?: LearningOutcome[];
  /** Per agent: the tokens of the work behind this period's outcomes, each run or review once. */
  cost?: LearningCost[];
  /** Outcomes that said something each period needs before a verdict. */
  verdict_min?: number;
  /** Per month (`2026-11`), agent and repository: the same counts as `weekly`, for long ranges and agents with few outcomes a week. */
  monthly?: LearningMonth[];
  /** When the team's first outcome was recorded (RFC 3339); empty before any. */
  recorded_since?: string;
  /** Points up to this time count only what became of CoderHelm's pull requests (merged, or closed without merging); empty when none do. */
  history_until?: string;
}

export interface LearningMonth {
  month: string;
  agent: LearningAgent;
  repo: string;
  good: number;
  bad: number;
  neutral: number;
}

export interface LearningWeek {
  week: string;
  agent: LearningAgent;
  repo: string;
  good: number;
  bad: number;
  neutral: number;
}

export interface LearningTally {
  good: number;
  bad: number;
  neutral: number;
  /** good / (good + bad); null with neither. */
  landed_well: number | null;
}

export type LearningVerdict = "better" | "worse" | "steady" | "too_early";

export interface LearningOutcome {
  /** An agent, or "all". */
  agent: LearningAgent | "all";
  now: LearningTally;
  before: LearningTally;
  verdict: LearningVerdict | (string & {});
  /** The first outcome recorded in either period (RFC 3339); empty with none. */
  first_at: string;
}

export interface LearningCost {
  agent: LearningAgent;
  /** New input plus output tokens of the work behind this period's outcomes. */
  tokens: number;
  /** Runs and reviews with an outcome this period. */
  units: number;
  /** Of those, how many have a recorded token count. */
  units_tokens: number;
  good: number;
}

/**
 * `quiet`: the loop should have learned from this window's work and did not.
 * `retrying`: it got its signal and CoderHelm is still learning from it by itself
 * (GitHub held its requests for a while); nothing for a person to do.
 */
export type LearningLoopState = "ok" | "quiet" | "retrying" | "idle";

/** One learning loop on the health check. */
export interface LearningLoop {
  /** `pr_outcomes`, `review_outcomes`, `calibration`, `reviewer_variants`, `coder_variants`, `examples`, `coder_lessons`, `review_lessons`, `stop_outcomes`. */
  key: string;
  /** The API's own name for it; the page shows its own title by `key` instead. */
  label: string;
  state: LearningLoopState | (string & {});
  /** RFC 3339, or empty when it never learned. */
  last_signal_at: string;
  /** Signals over the window. */
  count: number;
  /** What should have fed it over the window, when that is countable. */
  expected: number | null;
  detail: string;
  /** What a person should check when the loop is quiet and the gateway knows why; absent otherwise. */
  check?: string;
}

/** GET /api/learning/health: per learning loop, its last signal and its count over the window. */
export interface LearningHealth {
  window_days: number;
  generated_at: string;
  /** `red` when any loop is `quiet`. */
  state: "ok" | "red" | (string & {});
  /** Keys of the quiet loops. */
  quiet: string[];
  /** Keys of the loops retrying by themselves (not red). */
  retrying?: string[];
  loops: LearningLoop[];
}

/** One scope's numbers on the scorecard. A rate or an average is `null` when nothing is behind it. */
export interface ScorecardRow {
  opened: number;
  merged: number;
  closed_unmerged: number;
  open: number;
  reverted: number;
  /** Sent by servers before the one merge rate definition; counts only now. */
  merge_rate?: number | null;
  revert_rate: number | null;
  /** Merged after a person pushed a commit on top. */
  human_edited: number;
  human_edited_rate: number | null;
  merged_as_written: number;
  /** Finished with open or deferred items in the description. */
  open_items: number;
  open_items_rate: number | null;
  /** Pull requests whose review rounds are known (approved, or merged). */
  reviewed: number;
  /** Approved or merged with no request for changes. */
  first_pass: number;
  avg_review_rounds: number | null;
  avg_hours_to_merge: number | null;
  /** The median merge took at most this many hours. */
  median_hours_to_merge_at_most: number | null;
  /** Set when the median is past the longest span that is counted. */
  median_past_hours: number | null;
}

/** GET /api/learning/scorecard. */
export interface Scorecard {
  months: number;
  repo: string;
  /** The first month anything was counted (`2026-11`), or null when nothing was. */
  since: string | null;
  team: ScorecardRow;
  repos: (ScorecardRow & { repo: string })[];
  trend: (ScorecardRow & { month: string })[];
}

/** A lesson the coding agent learned from what people did with a pull request. */
export interface OutcomeLesson {
  id: string;
  repo: string;
  text: string;
  /** How to check a change against it; empty for a lesson that only records what happened. */
  check: string;
  applies_to: string;
  /** `edited`, `closed`, `reverted`, or empty. */
  source: string;
  seen: number;
  contradicted: number;
  /** `owner/name#12`. */
  prs: string[];
  evidence: string[];
  created_at: string;
  last_seen_at: string;
  /** `recalled` (given to runs), `in_guide`, `contradicted`, `faded` or `off`. */
  status: string;
  guide_declined: boolean;
  guide_ready: boolean;
}

export interface GuidePr {
  repo: string;
  pr: number;
  url: string;
  /** `open`, `merged` or `declined`. */
  state: string;
  path: string;
  lessons: number;
  at: string;
}

/** GET /api/learning/lessons. */
export interface OutcomeLessons {
  lessons: OutcomeLesson[];
  guide_prs: GuidePr[];
  guide_min_seen: number;
}

export interface ReviewerAsk {
  id: string;
  text: string;
  category: string;
  seen: number;
  prs: string[];
  last_seen_at: string;
  /** Seen often and recently enough to be given to the agents. */
  given: boolean;
}

/** GET and PUT /api/settings/guide-prs. On unless turned off. */
export interface GuideSetting {
  /** For every repository that is not set apart. */
  enabled: boolean;
  /** `owner/name` to on or off, for the repositories set apart from the team. */
  repos: Record<string, boolean>;
  can_manage?: boolean;
}

/** GET /api/learning/reviewers. */
export interface ReviewerAsks {
  min_seen: number;
  can_manage?: boolean;
  reviewers: { login: string; asks: ReviewerAsk[] }[];
}

// ── This install (self-hosted) ──────────────────────────────────────────

export interface AutoUpdateSettings {
  auto: boolean;
  /** stable: releases only. beta: the nightly builds too (an updater from before calls it "preview"). */
  channel: "stable" | "beta";
  /** mon…sun, daily, or any: every hour (the beta channel only), gap_hours after the last install. */
  day: string;
  hour: number;
  timezone: string;
  majors: "ask" | "auto";
  /** How often the "What's new" email may go. Absent from an updater from before it existed. */
  digest?: "weekly" | "biweekly" | "off";
  /** With day "any": the hours at least between two installs. Absent from an updater that has no "any". */
  gap_hours?: number;
}

export interface UpdateEntry {
  id?: string;
  version: string;
  from_version?: string;
  actor: string;
  mode?: "update" | "rollback" | "domain" | "options";
  /** A switch (mode options): each parameter it changed, from and to. */
  options?: Partial<Record<InstallOption, { from: "on" | "off"; to: "on" | "off" }>> | null;
  /** Plain words for a try that didn't succeed, and AWS's own text. */
  summary?: string;
  fix?: string;
  technical?: string;
  /** preparing: the change set is being made; review: it waits for an admin;
   * not_started: refused before anything changed (the reason says why);
   * superseded: prepared, never run, replaced by a newer update (nothing changed). */
  status: "running" | "preparing" | "review" | "succeeded" | "failed" | "rolled_back" | "not_started" | "superseded";
  /** superseded: the update that replaced it. */
  superseded_by?: string;
  /** Who applied it: an admin here, or "someone in the AWS console". */
  applied_by?: string;
  reason?: string;
  /** "model check skipped for …" when an admin skipped a model the release doesn't call. */
  note?: string;
  started_at?: string;
  finished_at?: string;
}

/** How to fix a check: plain words, and any of a command, a link out, or a dashboard page. */
export interface CheckFix {
  text: string;
  command?: string;
  url?: string;
  href?: string;
}

export type CheckStatus = "pass" | "warn" | "fail" | "skip";

/** One server-side setup check (GET /api/system/checks). */
export interface InstallCheck {
  key: string;
  group: string;
  label: string;
  status: CheckStatus;
  detail: string;
  why?: string;
  fix?: CheckFix;
}

export interface SystemChecks {
  checked_at: string;
  summary: { pass: number; warn: number; fail: number; skip: number; ready: boolean };
  checks: InstallCheck[];
}

/** One DNS record to add for your own domain. */
export interface DomainRecord {
  purpose: "certificate" | "address";
  name: string;
  type: string;
  value: string;
}

/** The updater's view of the domain (GET /api/system/domain `domain`). */
export interface DomainView {
  hostname: string | null;
  state: "none" | "validating" | "attaching" | "live" | "failed" | "removing";
  mode: "external" | "config" | null;
  reason?: string;
  current?: string | null;
  target?: string | null;
  certificate?: { status?: string; failure_reason?: string | null } | null;
  records: DomainRecord[];
}

export interface SystemDomain {
  available: boolean;
  reason?: string;
  status?: "pass" | "warn" | "fail" | "skip" | "wait";
  code?: string;
  domain?: DomainView | null;
  check?: InstallCheck;
}

/** Something that would stop (block) or should pause (warn) an update. */
export interface UpdateBlocker {
  key: string;
  severity: "block" | "warn";
  detail: string;
  fix: CheckFix;
}

export interface SystemPreflight {
  checked_at: string;
  ready: boolean;
  current: string | null;
  latest: string | null;
  blockers: UpdateBlocker[];
  checks: InstallCheck[];
}

/** One model's test call, explained (common::model_access on the platform). */
export interface ModelAccess {
  model: string;
  /** What was called: the Bedrock id, or the model's name on the Anthropic API. */
  id: string;
  status: "pass" | "fail" | "skip";
  code: string;
  detail: string;
  fix?: string;
  url?: string;
  href?: string;
  /** Update check: the release calls this model (no skipping it). */
  required?: boolean;
}

/** The updater's check of the next release's models. */
export interface ModelCheck {
  version: string;
  checked_at: string;
  ok: boolean;
  provider?: string | null;
  region?: string | null;
  results: ModelAccess[];
  /** Only a model the release doesn't call failed: Update now may skip it. */
  skippable?: boolean;
  /** The release's signature is being checked before its model list is read. */
  pending?: boolean;
  /** The release check stopped reporting, or couldn't verify the release: it holds the update, and `note` says why. */
  stalled?: boolean;
  /** When the release check started (pending). */
  started_at?: string;
  /** While pending: the step, when it started, and CodeBuild's status of the release check build. */
  progress?: { step: "signature"; started_at: string | null; build: string | null };
  note?: string;
}

export type ModelProviderId = "bedrock" | "anthropic";

export interface ModelsChoice {
  provider: ModelProviderId;
  inference_prefix?: string;
  model_ids?: Record<string, string>;
}

export interface SystemModels {
  provider: ModelProviderId;
  inference_prefix: string;
  model_ids: Record<string, string>;
  /** `deploy`: the install config's first-boot choice; `settings`: changed here. */
  source: "deploy" | "settings";
  updated_at: string | null;
  updated_by: string | null;
  deploy_default: { provider: ModelProviderId; inference_prefix: string };
  region: string;
  /** The models this release calls. */
  models: string[];
  /** The Bedrock id each model is called by under these settings. */
  bedrock_ids: Record<string, string>;
  prefixes: string[];
  results?: ModelAccess[];
}

/**
 * An admin's Update press that waits for the release check (lambda/updater,
 * follow_request): it starts by itself once the check passes. `ended` says
 * why it stopped; `started` names the update it became.
 */
export interface UpdateRequest {
  version: string;
  actor?: string;
  requested_at?: string;
  status: "waiting" | "started" | "ended";
  /** What it waits for: the release check, or the release still publishing. */
  waiting_for?: string;
  reason?: string;
  ended_at?: string;
  id?: string;
  /** The version an earlier press asked for, replaced by this one. */
  replaces?: string;
}

/** What Update answers: the update it started, or the press recorded while the release check runs. */
export type UpdateNowAnswer = Partial<UpdateEntry> & {
  version: string;
  state?: "checking" | "started";
  request?: UpdateRequest | null;
  model_check?: ModelCheck | null;
};

export interface SystemVersion {
  self_hosted: boolean;
  current: { version: string | null; commit: string | null; released_at: string | null; config_fingerprint: string | null };
  latest: null | { version: string; notes: string; published_at?: string; url?: string; prerelease?: boolean; breaking: boolean };
  update_available: boolean;
  /** The release list: when GitHub last answered (unix seconds), and a newer release it doesn't show yet. */
  releases?: ReleaseFreshness;
  settings?: AutoUpdateSettings;
  running?: boolean;
  history?: UpdateEntry[];
  /** The latest release's model check, once it has run. */
  model_check?: ModelCheck | null;
  /** An admin's Update press waiting for the release check, or how it ended (a day). */
  update_request?: UpdateRequest | null;
  /** Which install this is (its resources are coderhelm-<stage>-*), for the uninstall page. */
  install?: { stage: string; region: string } | null;
  /** A native install (one CloudFormation stack): the stack and the update waiting for review. */
  native?: NativeUpdate | null;
  /** A native install: whether its data is deleted with its stack (Settings, System, Uninstall). */
  uninstall?: UninstallMode | null;
}

export interface ReleaseFreshness {
  fetched_at: number | null;
  stale: boolean;
  reason: string | null;
  /** The last try to read the list failed (GitHub didn't answer); the list is from fetched_at. */
  error?: string | null;
  /** A release launch/latest.json names that GitHub's list doesn't show yet: nothing older is offered meanwhile. */
  behind?: { version: string; reason: string } | null;
}

export interface UninstallMode {
  delete_data: boolean;
  changed_by: string | null;
  changed_at: string | null;
}

/** The change set the updater prepared for a release (lambda/updater, change_set_summary). */
export interface NativeChangeSet {
  version?: string | null;
  /** update | rollback | domain | options (a switch of what the install reads: parameters only). */
  mode?: string | null;
  /** A switch: each parameter it changes, from and to. */
  options?: Partial<Record<InstallOption, { from: "on" | "off"; to: "on" | "off" }>> | null;
  /** preparing | review | running | succeeded | failed */
  status?: string | null;
  name?: string;
  execution?: string;
  reason?: string;
  /** The rest arrive once the change set exists; while preparing, only status and version do. */
  counts?: { add: number; modify: number; remove: number };
  replacements?: string[];
  parts?: string[];
  /** Whether it runs through the install's deploy role. */
  role?: boolean;
  link?: string;
  /** The update's history id (what Apply names). */
  id?: string;
  /** Who started it ("auto" for the maintenance window) and when. */
  actor?: string | null;
  started_at?: string | null;
  /** Who applied it (an admin here, or "someone in the AWS console") and when. */
  applied_by?: string | null;
  executed_at?: string | null;
  /** Waiting for an admin (status review): why, in words. */
  hold?: string;
  /** Tables, buckets, keys, user pools or secrets it would replace or remove. */
  data_changes?: string[];
  /** Changes to who may do what. */
  permission_changes?: string[];
  /** Changes to the deploy role or a boundary (an update made with the deploy role never runs them). */
  admin_changes?: string[];
  /** IAM calls the deploy role would be refused, found before it ran ("Part.Id: action on arn (denied by Sid)"). */
  preflight?: string[];
  /** The install's own deploy role and boundaries, kept as they are in this update. */
  held?: string[];
  /** Whether CoderHelm can apply it here (otherwise: in the AWS console). */
  can_apply?: boolean;
  /** The token of exactly the data and permission changes to confirm ("" when none). */
  confirm?: string;
}

export interface NativeUpdate {
  stack: string;
  /** The install has the deploy role, so an admin's Update applies (older updaters: auto_apply). */
  can_apply?: boolean;
  auto_apply: boolean;
  pending: NativeChangeSet | null;
  /** A newer boundary or deploy role policy than the install has: optional, applied by an AWS admin. */
  access?: NativeAccess | null;
  /** A stack whose rollback stopped (UPDATE_ROLLBACK_FAILED), and what the updater did. */
  recovery?: NativeRecovery | null;
  /** What the install reads in its own account, as its stack has it; null for a switch its release doesn't have yet. */
  options?: Record<InstallOption, "on" | "off" | null> | null;
}

/** The install's permissions against its release's access.json (lambda/updater, access_compute). */
/** New permissions, grouped by what uses them (use: the AWS card's switch, null: always used). */
export interface NativeAccessGroup {
  use: string | null;
  name: string | null;
  services: string;
  actions: string[];
  line: string;
}

export interface NativeAccess {
  /** pending (needed for what the install uses) | optional (only for switches that are off) | applied | none (a release before access.json) | unknown */
  state: string;
  version?: string;
  /** What it adds that matters, in plain words. */
  summary?: string[];
  /** New permissions something the install uses needs, and those only switches that are off would. */
  needed?: NativeAccessGroup[];
  later?: NativeAccessGroup[];
  /** Rules it adds or rewrites (always counted). */
  rules?: string[];
  /** What the install has now: the release whose access stack applied it (from "stack"), or when its limit was last written ("policy"). */
  current?: { version?: string | null; at?: string | null; from?: "stack" | "policy" } | null;
  /** update: the access stack exists (update it with template_url); create: one link; blocked: a stack of that name a release didn't make. */
  apply?: "update" | "create" | "blocked" | null;
  resources?: string[];
  /** The AWS console's quick-create link for the access stack (only when there is none yet). */
  link?: string | null;
  template_url?: string;
  stack?: string;
  /** A stack already named `stack`. kind "access": a release's access.json made it (update it); "other": something else did, never touched. version: its Version output. */
  existing?: { status?: string; link?: string; kind?: "access" | "other"; version?: string | null; at?: string | null } | null;
  reason?: string;
  error?: string;
}

export interface NativeRecovery {
  /** continuing | recovered | stuck | failed */
  status: string;
  at?: string;
  reason?: string;
  skipped?: string[];
  failed?: string[];
  target?: string;
  link?: string;
}

// ── Deliveries ──────────────────────────────────────────────────────────

export type DeliveryStatus = "received" | "pending" | "handled" | "ignored" | "failed";
export type DeliveryStatusFilter = "all" | "ok" | "failed" | "pending" | "handled" | "ignored";

export interface DeliveryFilter {
  source?: string;
  status?: DeliveryStatusFilter;
  /** RFC 3339. */
  since?: string;
  /** RFC 3339, exclusive: with `since`, one hour or day of the overview. */
  until?: string;
  q?: string;
  /** Only deliveries to this webhook endpoint. */
  endpoint?: string;
  /** Only failures with this reason code. */
  reason?: string;
  limit?: number;
}

/** One webhook or notice, in or out (a list row). */
export interface DeliveryRow {
  /** May hold ':' ("alert:01J…", "relay:…"): always encode it in a path. */
  id: string;
  direction: "inbound" | "outbound";
  source: string;
  event: string;
  target: string;
  status: DeliveryStatus;
  outcome: string;
  /** A reason code; the detail explains it in words. */
  reason: string;
  external_id: string;
  repo: string;
  pr: number | null;
  created_at: string;
  duration_ms: number;
  attempts: number;
  next_retry_at: string | null;
}

export interface DeliveryAttempt {
  at: string;
  code?: number;
  duration_ms: number;
  error?: string;
}

export interface DeliveryFull extends Omit<DeliveryRow, "attempts"> {
  attempts: DeliveryAttempt[];
  /** Secrets are already "[redacted]". */
  headers: Record<string, string>;
  /** May be empty, or "[N bytes, not JSON: not kept]". */
  payload_preview: string;
  payload_bytes: number;
  redeliver?: "github" | "relay" | "notify_test" | "webhook";
  /** A webhook delivery's endpoint (Settings, Webhooks). */
  endpoint_id?: string;
}

export interface DeliveriesSummary {
  total: number;
  ok: number;
  failed: number;
  pending: number;
  /** 0..1, or null with nothing to measure. */
  success_rate: number | null;
  oldest_pending_at: string | null;
  last_failure_at: string | null;
}

export interface DeliveriesReply {
  deliveries: DeliveryRow[];
  summary: DeliveriesSummary;
  sources: string[];
  retention_days: number;
  sharing: { available: boolean; enabled: boolean; payloads: boolean };
  hybrid: boolean;
}

export interface DeliveryDetailReply {
  delivery: DeliveryFull;
  reason: { code: string; message: string; fix: string } | null;
  can_redeliver: boolean;
}

export type DeliveryPeriod = "24h" | "7d" | "30d";

export interface DeliveryAnalyticsFilter {
  period?: DeliveryPeriod;
  source?: string;
  /** Retrying deliveries count once they finish, so there is no `pending`. */
  status?: Exclude<DeliveryStatusFilter, "pending">;
  endpoint?: string;
}

export interface DeliveryTotals {
  deliveries: number;
  handled: number;
  ignored: number;
  failed: number;
  /** 0..1, or null with nothing finished. */
  success_rate: number | null;
  retried: number;
  retried_ok: number;
  /** Null while a status filter is on. */
  retries: number | null;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
}

export interface DeliveryPoint {
  start: string;
  end: string;
  deliveries: number;
  ok: number;
  failed: number;
  success_rate: number | null;
  /** Median latency (older installs: absent). */
  p50_ms?: number | null;
  p95_ms: number | null;
  previous_deliveries: number;
}

export interface DeliverySourceRow {
  source: string;
  direction: "inbound" | "outbound";
  deliveries: number;
  ok: number;
  failed: number;
  success_rate: number | null;
  p50_ms?: number | null;
  p95_ms: number | null;
  /** Deliveries per hour or day of the period, oldest first (the overview's buckets). */
  series?: number[];
  /** Failures per bucket, as `series`. */
  failed_series?: number[];
  previous_deliveries: number;
  previous_success_rate: number | null;
}

/** One bucket of the latency distribution: slower than `from_ms`, up to `to_ms` (null: the open last bucket). */
export interface DeliveryLatencyBucket {
  from_ms: number;
  to_ms: number | null;
  ok: number;
  failed: number;
}

export interface DeliveryReasonRow {
  code: string;
  message: string;
  fix: string;
  count: number;
  previous_count: number;
  sources: string[];
}

export interface DeliveryEventRow {
  event: string;
  source: string;
  failed: number;
}

export interface DeliveryEndpointRow {
  id: string;
  url: string;
  description: string;
  deleted: boolean;
  enabled: boolean;
  /** "manual" or "failing"; empty while on. */
  disabled_reason: string;
  deliveries: number;
  ok: number;
  failed: number;
  success_rate: number | null;
  p50_ms: number | null;
  p95_ms: number | null;
  streak: number;
  last_failure_at: string | null;
  last_failure_reason: string | null;
  last_failure_message: string | null;
  failing_since: string | null;
  last_success_at: string | null;
}

export interface DeliveryAnalytics {
  period: DeliveryPeriod;
  granularity: "hour" | "day";
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
  summary: DeliveryTotals;
  previous: DeliveryTotals;
  series: DeliveryPoint[];
  /** How long the period's deliveries took, every bucket in order (older installs: absent). */
  latency?: DeliveryLatencyBucket[];
  sources: DeliverySourceRow[];
  reasons: DeliveryReasonRow[];
  events: DeliveryEventRow[];
  endpoints: DeliveryEndpointRow[];
  seen_sources: string[];
  backfill: { complete: boolean };
  /** Hybrid installs: events CoderHelm's relay forwarded, one row per provider. */
  relay?: DeliveryRelayRow[];
  /** Self-hosted installs: email by kind over the period's days. */
  email?: DeliveryEmail | null;
  kept_days: number;
  records_kept_days: number;
}

export interface DeliveryRelayRow {
  provider: "github" | "jira" | (string & {});
  deliveries: number;
  ok: number;
  failed: number;
  success_rate: number | null;
  p95_ms: number | null;
  last_delivered_at: string | null;
  last_failed_at: string | null;
}

export interface DeliveryEmailKind {
  kind: string;
  label: string;
  sends: number;
  deliveries: number;
  bounces: number;
  complaints: number;
  rejections: number;
}

export interface DeliveryEmail {
  sender: "relay" | "ses";
  from: string;
  to: string;
  kinds: DeliveryEmailKind[];
  totals: DeliveryEmailKind;
  last_send_at: string | null;
  last_delivery_at: string | null;
  last_bounce_at: string | null;
  last_complaint_at: string | null;
  cognito_sender: "cognito_default" | "ses" | null;
  cognito_daily_limit: number | null;
  /** How the install was made: one stack from the launch page, or a config file. Null on older installs. */
  install_form?: "native" | "config" | null;
}

// ── Hybrid (self-hosted) ────────────────────────────────────────────────

export type HybridCheckStatus = "pass" | "fail" | "wait" | "todo";
export type HybridIntegrationId = "github" | "atlassian" | "notion" | "google_drive" | (string & {});

export interface HybridGithubLink {
  installation_id: number;
  account: string;
  /** The repositories chosen for this install. Empty: all of `ceiling`. */
  repositories: string[];
  /**
   * The repositories the person who linked it could push to, read when it
   * was linked: no token reaches past them. Absent on a link made before
   * CoderHelm recorded them (no token until it is linked again).
   */
  ceiling?: string[] | null;
}

export interface HybridIntegration {
  id: HybridIntegrationId;
  name: string;
  mode: "hosted" | "direct" | "included" | "unavailable";
  through_coderhelm: string;
  stays_with_you: string;
  reason?: string;
  uses_coderhelm: boolean;
  /** False when CoderHelm's own app for it isn't set up, so it can't be chosen now. Missing from older gateways. */
  offered?: boolean;
  /** Tools under Other apps: the install has its own app for it, which it uses either way. Missing from older gateways. */
  own_app?: boolean;
  /** The pieces one entry covers, by the ids installs chose before (Atlassian: `jira` and `confluence`). */
  parts?: string[];
}

export interface HybridCheck {
  id: string;
  status: HybridCheckStatus;
  code: string;
  title: string;
  fix: string | null;
}

/** CoderHelm's 15-minute check of a name.coderhelm.com address: the latest state, and when it last recovered (history, apart from the state). Absent on an older install. */
export interface HybridNameWatch {
  state: string;
  checked_at: string;
  parked: boolean;
  parked_code: string | null;
  parked_reason: string | null;
  parked_at: string | null;
  recovered_at?: string | null;
  recovered_code?: string | null;
  last_parked_at?: string | null;
}

export interface HybridStatus {
  available: boolean;
  hosted_url: string;
  registered: boolean;
  install_id: string | null;
  cloudfront: string;
  verified: boolean;
  name: { name: string; hostname: string; code: string; check?: HybridNameWatch | null } | null;
  github: { mode: "own" | "hosted"; links: HybridGithubLink[]; app_slug: string | null };
  integrations: HybridIntegration[];
  /** Other apps, for the whole install. Missing from older gateways (then read from `integrations`). */
  apps_mode?: HybridAppsMode;
  sharing: { enabled: boolean; payloads: boolean };
  /** Jira through CoderHelm: a hosted team's site linked to this install (absent on an older install). */
  jira?: { enabled: boolean; link: HybridJiraLink | null; synced: boolean };
  checks: HybridCheck[];
}

export interface HybridJiraLink {
  team_id: string;
  site_url: string;
  linked_at: string;
}

/** What linking this team's Jira site to a self-hosted install would do (hosted dashboard). */
export interface JiraLinkRequest {
  install_address: string | null;
  install_registered_at: string | null;
  site_url: string;
  forge: boolean;
  /** Why it can't be linked, when it can't. */
  blocked: string | null;
  message: string | null;
}

export interface HybridNameCheck {
  name: string;
  hostname?: string;
  available: boolean;
  code: string;
  error: string | null;
}

/** Other apps: every tool on CoderHelm's app (new ones included), or none. */
export type HybridAppsMode = "coderhelm" | "private";

export interface HybridSettingsPatch {
  github_mode?: "own" | "hosted";
  /** Other apps, for the whole install. */
  apps_mode?: HybridAppsMode;
  /** The same choice per tool, for a gateway from before `apps_mode` (it ignores `apps_mode`; a newer one ignores this). */
  apps?: Record<string, "coderhelm" | "own">;
  sharing?: { enabled: boolean; payloads: boolean };
  /** Settings, Integrations, Jira: link a hosted team's Jira site through CoderHelm. */
  jira_link?: boolean;
}


// ── Settings, Emails (self-hosted installs) ──────────────────────────────

export type EmailTransport = "ses" | "coderhelm";

export interface SystemEmails {
  self_hosted: true;
  optional: { id: string; label: string; description: string; on: boolean }[];
  essential: { id: string; label: string; why: string }[];
  transport: EmailTransport;
  ses: { from: string; check: string; note: string };
  relay: {
    available: boolean;
    registered: boolean;
    turned_off: boolean;
    /** What CoderHelm sees when email goes through it. */
    trust: string;
    status:
      | null
      | { error: string; message: string }
      | { paused: { reason: string; at: string } | null; sent_today: number; quota: number; display_name: string; from: string | null };
  };
  updated_by?: string;
  updated_at?: string;
}

/**
 * Settings, Emails, Sender name: the stored values (empty: not set, the
 * config's names apply), and how the From line and a subject read on each
 * route now (`ses`, `relay`) and with nothing stored (`fallback`).
 */
export interface EmailSender {
  sender_name: string;
  organization: string;
  max: { sender_name: number; organization: number };
  /** What every name through CoderHelm's mail service ends with. */
  suffix: string;
  transport: EmailTransport;
  ses: { from_address: string; display_name: string; from: string; subject_prefix: string };
  relay: { from_address: string | null; display_name: string; subject_prefix: string; organization_used: boolean };
  fallback: { ses_display_name: string; ses_subject_prefix: string; relay_display_name: string; relay_subject_prefix: string };
  updated_by?: string;
  updated_at?: string;
}

// ── Self-host admin (platform admins) ─────────────────────────────────────

export interface SelfHostRow {
  install_id: string;
  name: string | null;
  hostname: string | null;
  cloudfront: string;
  version: string;
  registered_at: string;
  last_seen: string;
  status: "active" | "paused" | "revoked";
  verified: boolean;
  name_live: boolean;
  sharing: boolean;
  integrations: string[];
  github_links: number;
  relay_24h: number;
  relay_7d: number;
  relay_failed_7d: number;
  broker_7d: number;
  email_opted_in: boolean;
  email_paused: boolean;
  emails_24h: number;
  emails_7d: number;
  bounced_7d: number;
  complained_7d: number;
  listed_recipients: number;
  parts: string[];
}

export interface SelfHostTrendDay {
  day: string;
  events: number;
  emails: number;
}

export interface SelfHostSummary {
  installs: { total: number; active_7d: number; revoked: number };
  address: { claimed: number; live: number };
  github: { installs: number; linked_installations: number; relayed_24h: number; relayed_7d: number; failure_rate_7d: number };
  integrations: Record<string, number>;
  broker: { installs: number; tokens_7d: number; tokens_per_day: number };
  email: { opted_in: number; sent_24h: number; sent_7d: number; bounce_rate_7d: number; complaint_rate_7d: number; paused: number; recipients: number };
  sharing: number;
  trend: SelfHostTrendDay[];
  rows: SelfHostRow[];
  generated_at: string;
}

export interface SelfHostDetail {
  install: SelfHostRow;
  trend: SelfHostTrendDay[];
  audit: { action: string; at: string; detail: string }[];
}

/** One decision people's act showed was wrong (`common::decision_log::Example`). */
export interface DecisionExample {
  sk: string;
  kind: string;
  step: string;
  category: string;
  detail: string;
  outcome: string;
  created_at: string;
  run_id?: string;
  repo?: string;
  pr_number?: number;
}

/** A rate of wrong stops or blocks (`common::decision_log::Rate`). */
export interface DecisionRate {
  /** Stops (or blocks) the judge let happen. */
  total: number;
  /** Of those, the ones a person's act settled either way. */
  with_outcome: number;
  /** Of those, confirmed wrong. */
  wrong: number;
  /** wrong / with_outcome. */
  rate: number;
  by_category: [string, number][];
  examples: DecisionExample[];
}

/** GET /api/analytics/decisions. */
export interface DecisionsAnalytics {
  days: number;
  summary: {
    unnecessary_stops: DecisionRate;
    nuisance_blocks: DecisionRate;
    decisions: number;
    proceeded: number;
  };
}

// ── App map ─────────────────────────────────────────────────────────────────

/** The build's steps in order (`done`: the map is written). */
export type AppMapStage = "reading" | "parts" | "describing" | "done";

/** Where the team's map build is. */
export interface AppMapStatus {
  /** `building` while there is no map yet. */
  state: "ready" | "building" | "failed" | "empty" | "not_built";
  /** A build is queued or running (with a map there: an update). */
  updating: boolean;
  /** What the build is doing now, in plain words. */
  step: string;
  /** Which of the steps it is on, while one runs. */
  stage?: AppMapStage | "";
  /** How the last build ended: with a map there, `failed` is an update that didn't finish. */
  last_build?: string;
  /** Why it stopped, or why there is nothing to map. */
  note: string;
  /** When the running build was asked for (unix seconds; 0 when none runs). */
  started_at?: number;
  /** Repositories the build reads. */
  repos?: number;
  /** How long a build usually takes for those repositories. */
  estimate?: { low_secs: number; high_secs: number } | null;
  /** When the map there now was built (unix seconds; 0 if not known). */
  built_at?: number;
  /** Repositories that map covers. */
  built_repos?: number;
  /** The server's clock (unix seconds), so elapsed time doesn't depend on this computer's. */
  now?: number;
  /** The Floorplan release that made it. */
  floorplan: string;
  /** `release` while the map is built again because this release finds more than the one that made it. */
  reason?: "release" | "";
  /** Repositories the journeys couldn't read from GitHub on their last pass (`owner/name`); empty once each can be read. */
  unread?: string[];
  /** That, in one plain line ("" when every repository could be read). */
  journeys_note?: string;
  /** Why a limit holds the map's work ("" when none does), and when it goes on by itself at the latest (unix seconds). */
  held?: string;
  held_until?: number;
  /** Which limit: `month` (the team's monthly new tokens limit; it also goes on as soon as the limit is raised) or `day` (a daily limit). */
  held_kind?: "month" | "day" | "";
  /** When pushes started waiting to be rebuilt together (unix seconds; 0 when none waits). */
  pushes_waiting_since?: number;
}

/**
 * A map in Floorplan's own format (`floorplan/graph@1`). The dashboard never
 * reads inside it: it goes as it is to Floorplan's viewer in the App map
 * page's sandboxed frame.
 */
export type FloorplanGraph = { schema: "floorplan/graph@1" } & Record<string, unknown>;

/** How the app map has been used (the App map page's Usage tab). */
export interface AppMapUsage {
  week: Record<string, number>;
  month: Record<string, number>;
  week_total: number;
  month_total: number;
  outcomes_week: Record<string, number>;
  outcomes_month: Record<string, number>;
  breaking_acted_on: number;
  breaking_open: number;
  navigator_suggested: number;
  navigator_accepted: number;
  top_parts: { name: string; n: number }[];
  top_files: { name: string; n: number }[];
  top_journeys: { name: string; n: number }[];
  recent: { at: string; agent: string; kind: string; what: string; text: string; who: string; href: string | null; work: string }[];
  empty: boolean;
  kept_days: number;
}

export interface AppMapResponse {
  status: AppMapStatus;
  /** The map itself: only from servers before the map was read from the bucket. */
  graph: FloorplanGraph | null;
  /** A short-lived signed address of the page's copy of the map (gzipped JSON the browser unzips). */
  graph_url?: string;
  /** The same copy through the API, for a browser that can't reach the bucket. */
  graph_fallback?: string;
  /** When that map was written (unix seconds): the page reads it again only when this changes. */
  graph_at?: number;
  /** CoderHelm's Recent work and Health, laid over the map on the page (lib/app-map-load.ts). */
  overlays?: import("./app-map-load").AppMapOverlays;
}


/** Where a team rule was stated. */
export type TeamRuleSourceKind = "chat" | "mcp" | "review" | "settings";

/** A rule people stated for CoderHelm, kept with the team's instructions (or proposed from a review comment). */
export interface TeamRule {
  id: string;
  text: string;
  /** The repositories it holds in; empty for every repository. */
  repos: string[];
  status: "kept" | "proposed";
  source: {
    kind: TeamRuleSourceKind;
    /** Who stated it: an email, or a GitHub login for a review comment. */
    by: string;
    /** Where, in words: Chat, owner/repo#12, an app's name. */
    place: string;
    /** Back to where it was said: a dashboard path or a URL. */
    link: string;
    run_id?: string;
  };
  created_at: string;
  updated_at?: string;
  updated_by?: string;
}
