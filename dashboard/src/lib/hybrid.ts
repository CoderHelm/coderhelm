// Hybrid: a self-hosted install that uses CoderHelm's GitHub App, its other
// apps and a name.coderhelm.com address, while the code and the work stay in
// the install's own AWS account. The words for every outcome live here, so
// the System page, the integration pages and the tests agree.

import { useCallback, useEffect, useState } from "react";
import { api, errorStatus, type HybridAppsMode, type HybridCheck, type HybridIntegration, type HybridNameWatch, type HybridStatus, type HybridSettingsPatch } from "./api";
import { apiBase, isSelfHosted } from "./runtime-config";

/** Where the trust model is written down. */
export const TRUST_MODEL_URL = "https://docs.coderhelm.com/self-host/hybrid/#trust-model";

/** Where using your own domain is written down, and where it is set up. */
export const OWN_DOMAIN_DOCS_URL = "https://docs.coderhelm.com/self-host/domains/";
export const OWN_DOMAIN_HREF = "/settings/system#domain";

const isNameCheck = (c: HybridCheck) => c.id === "hybrid_name" || c.id.startsWith("hybrid_name_");

/**
 * The address's one line, from the latest checks. A passing check of the
 * address wins: an older install also sends CoderHelm's parked note as a
 * second line, and once the address answers as this install that note is out
 * of date. Otherwise the first line that needs a fix, then the first waiting.
 */
export function addressLine(checks: HybridCheck[]): HybridCheck | null {
  const name = checks.filter(isNameCheck);
  const rank = (c: HybridCheck) => (c.status === "pass" ? 0 : c.status === "fail" ? 1 : c.status === "wait" ? 2 : 3);
  return name.length ? [...name].sort((a, b) => rank(a) - rank(b))[0] : null;
}

/** Every check, with the address as its one current line. */
export function currentChecks(checks: HybridCheck[]): HybridCheck[] {
  const line = addressLine(checks);
  return checks.filter((c) => !isNameCheck(c) || c === line);
}

/** "Recovered 15:52, Nov 11", from CoderHelm's check, when the address came back within the last week and works now. */
export function recoveredNote(watch: HybridNameWatch | null | undefined, line: HybridCheck | null, now = Date.now()): string | null {
  const at = watch?.recovered_at ? Date.parse(watch.recovered_at) : NaN;
  if (!line || line.status !== "pass" || Number.isNaN(at) || now - at > 7 * 86_400_000) return null;
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `Recovered at ${time}, ${day}. CoderHelm had moved the address to its holding page while this install wasn't answering, and moved it back by itself.`;
}

/** The Hybrid section on Settings, then System. */
export const HYBRID_HREF = "/settings/system/#hybrid";

/** What came back from GitHub after "Install on GitHub" (?hybrid_github=…), in one sentence and its fix. */
export const GITHUB_OUTCOMES: Record<string, { ok: boolean; title: string; fix: string }> = {
  linked: { ok: true, title: "GitHub is linked.", fix: "Choose which repositories CoderHelm may use below." },
  not_yours: {
    ok: false,
    title: "That GitHub installation belongs to an account you don't manage.",
    fix: "Install the app from an account or organization where you are an owner, or ask its owner to do it.",
  },
  linked_elsewhere: {
    ok: false,
    title: "That GitHub installation is already linked to another install.",
    fix: "Unlink it on the other install first, then press Install on GitHub again.",
  },
  used_by_hosted_team: {
    ok: false,
    title: "That GitHub installation is used by a team on CoderHelm's hosted service.",
    fix: "Remove it from that team, or install the app on a different account.",
  },
  signin_failed: {
    ok: false,
    title: "GitHub didn't confirm who you are.",
    fix: "Press Install on GitHub again and sign in when GitHub asks.",
  },
  github_unreachable: {
    ok: false,
    title: "CoderHelm couldn't reach GitHub just now.",
    fix: "Wait a minute, then press Install on GitHub again.",
  },
  store_failed: {
    ok: false,
    title: "The link couldn't be saved.",
    fix: "Press Install on GitHub again. If it keeps failing, contact support.",
  },
  no_write_access: {
    ok: false,
    title: "Your GitHub account can't push to any repository in that installation, so nothing was linked.",
    fix: "Ask someone who can push to those repositories to press Install on GitHub, or get write access on GitHub and try again.",
  },
  requested: {
    ok: true,
    title: "Request sent to your GitHub organization's owners.",
    fix: "Once an owner approves the CoderHelm app, press Install on GitHub again to link it.",
  },
  declined: {
    ok: false,
    title: "Nothing was linked: you chose Cancel on CoderHelm's confirmation page.",
    fix: "If you meant to link it, press Install on GitHub again and choose Link.",
  },
  install_off: {
    ok: false,
    title: "CoderHelm doesn't see this install as verified and active, so nothing was linked.",
    fix: "Press Check again below. If it says CoderHelm turned off this install's access, contact support.",
  },
};

/** Why a name can't be used, when the server sent no words of its own. */
export const NAME_CODES: Record<string, string> = {
  ok: "Available.",
  taken: "Someone already uses this name.",
  reserved: "This name is kept back by CoderHelm. Try another.",
  too_short: "Use at least 3 characters.",
  too_long: "Use 40 characters or fewer.",
  bad_characters: "Use only lowercase letters, numbers and hyphens.",
  hyphen_at_edge: "A name can't start or end with a hyphen.",
  double_hyphen: "A name can't have two hyphens in a row.",
  empty: "Type a name.",
};

/** A name as people type it: trimmed and lowercase. */
export function cleanName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.coderhelm\.com$/, "");
}

// ── Hosted dashboard hand-offs ─────────────────────────────────────────
//
// A self-hosted install borrows CoderHelm's apps, whose callbacks land on the
// hosted dashboard. The person there usually has no hosted account, so these
// run before sign-in (components/client-shell.tsx) and pass the callback on
// to the hosted API, which sends the browser back to the install.

/** Pages GitHub's app "Setup URL" can land on. */
const GITHUB_SETUP_PATHS = ["/settings/github", "/settings/integrations/github"];
const OAUTH_CALLBACK_PATH = "/settings/integrations/mcp-callback";

const trimPath = (p: string) => p.replace(/\/+$/, "") || "/";

/**
 * The hosted API's address for an install's GitHub setup, when this page is
 * GitHub coming back from installing the app for a hybrid install (its state
 * starts "hyb_"); null otherwise.
 */
export function hybridGithubSetupTarget(loc: { pathname: string; search: string }): string | null {
  if (isSelfHosted()) return null;
  if (!GITHUB_SETUP_PATHS.includes(trimPath(loc.pathname))) return null;
  const q = new URLSearchParams(loc.search);
  const state = q.get("state") ?? "";
  if (!state.startsWith("hyb_")) return null;
  const out = new URLSearchParams();
  // Only when GitHub sent one: a request for an owner's approval has none,
  // and an empty value isn't a number the hosted API can read.
  const iid = q.get("installation_id") ?? "";
  if (iid) out.set("installation_id", iid);
  out.set("state", state);
  out.set("setup_action", q.get("setup_action") ?? "");
  return `${apiBase()}/hybrid/github/setup?${out.toString()}`;
}

/** Whether this page is an OAuth callback that may belong to a hybrid install. */
export function maybeHybridOAuthCallback(loc: { pathname: string; search: string }): boolean {
  if (isSelfHosted()) return false;
  if (trimPath(loc.pathname) !== OAUTH_CALLBACK_PATH) return false;
  return !!new URLSearchParams(loc.search).get("state");
}

let oauthHandoff: Promise<boolean> | null = null;

/**
 * Asks the hosted API whether this OAuth callback belongs to a hybrid
 * install. If it does, the browser goes on to the install and the promise
 * never settles (the page is leaving); otherwise it resolves false and the
 * normal flow carries on. Asked once per page load: the shell and the
 * callback page share the answer.
 */
export function hybridOAuthHandoff(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!maybeHybridOAuthCallback(window.location)) return Promise.resolve(false);
  if (oauthHandoff) return oauthHandoff;
  const q = new URLSearchParams(window.location.search);
  oauthHandoff = fetch(`${apiBase()}/hybrid/oauth/callback`, {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: q.get("code"), state: q.get("state"), error: q.get("error"), error_description: q.get("error_description"), iss: q.get("iss") }),
  })
    .then(async (res) => {
      if (res.status !== 200) return false;
      const body = (await res.json().catch(() => ({}))) as { redirect?: unknown };
      // Only a web address: never a javascript: or data: URL.
      if (typeof body.redirect !== "string" || !/^https?:\/\//i.test(body.redirect)) return false;
      window.location.replace(body.redirect);
      return new Promise<boolean>(() => {});
    })
    .catch(() => false);
  return oauthHandoff;
}

// ── The status, for any page that shows a hybrid choice ────────────────


export interface HybridState {
  /** Null while loading, on a hosted deployment, or when the install has no hybrid (404). */
  status: HybridStatus | null;
  loading: boolean;
  /** The words of a failure other than "not here" (404). */
  error: string;
  reload: (deep?: boolean) => Promise<void>;
  /** Use an answer that carries the whole status (every hybrid write returns one). */
  set: (s: HybridStatus) => void;
  /** PUT /api/system/hybrid/settings, keeping the answer. Throws on failure. */
  save: (patch: HybridSettingsPatch) => Promise<HybridStatus>;
}

/** GET /api/system/hybrid on a self-hosted install; nothing anywhere else. */
export function useHybrid(opts: { deep?: boolean } = {}): HybridState {
  const self = typeof window !== "undefined" && isSelfHosted();
  const [status, setStatus] = useState<HybridStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const deepFirst = !!opts.deep;

  const reload = useCallback(
    async (deep?: boolean) => {
      if (!self) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        setStatus(await api.getHybrid(deep));
        setError("");
      } catch (e) {
        if (errorStatus(e) === 404) setStatus(null);
        else setError(e instanceof Error ? e.message : "The request failed.");
      } finally {
        setLoading(false);
      }
    },
    [self],
  );

  useEffect(() => {
    void reload(deepFirst);
  }, [reload, deepFirst]);

  const save = useCallback(async (patch: HybridSettingsPatch) => {
    const next = await api.setHybridSettings(patch);
    setStatus(next);
    return next;
  }, []);

  return { status, loading, error, reload, set: setStatus, save };
}

/** The catalog entry for an id: its own, or the one that covers it (`jira` and `confluence` are Atlassian's). */
export function integrationOf(list: HybridIntegration[] | undefined, id: string): HybridIntegration | undefined {
  return (list ?? []).find((i) => i.id === id || (i.parts ?? []).includes(id));
}

/** Can this integration use CoderHelm's app now? Hosted, and CoderHelm's app for it is set up. */
export function canUseCoderhelm(i: HybridIntegration | undefined): boolean {
  return i?.mode === "hosted" && i.offered !== false;
}

/** The tools the Other apps choice covers, from the catalog: every hosted one but GitHub, which has its own choice. */
export function appTools(s: Pick<HybridStatus, "integrations">): HybridIntegration[] {
  return (s.integrations ?? []).filter((i) => i.mode === "hosted" && i.id !== "github");
}

/** The install's Other apps choice. A gateway from before it says only which tools use CoderHelm's app. */
export function appsModeOf(s: Pick<HybridStatus, "integrations" | "apps_mode">): HybridAppsMode {
  if (s.apps_mode) return s.apps_mode;
  const tools = appTools(s);
  return tools.length === 0 || tools.some((i) => i.uses_coderhelm) ? "coderhelm" : "private";
}

/**
 * The settings change for the Other apps choice. It also carries the same
 * choice per tool, which only a gateway from before `apps_mode` reads.
 */
export function appsModePatch(s: Pick<HybridStatus, "integrations">, mode: HybridAppsMode): HybridSettingsPatch {
  return { apps_mode: mode, apps: Object.fromEntries(appTools(s).map((i) => [i.id, mode === "coderhelm" ? "coderhelm" : "own"])) };
}

/** The two Other apps options, with their one line each. */
export const APPS_MODES: { value: HybridAppsMode; label: string; line: string }[] = [
  { value: "coderhelm", label: "Use CoderHelm's apps (easiest)", line: "Sign in with one click through CoderHelm's app for each tool below, and for any CoderHelm adds later." },
  { value: "private", label: "Fully private", line: "No sign-in or tool traffic goes through CoderHelm. Each tool uses your team's own app, set up on its card in Settings, Integrations." },
];
