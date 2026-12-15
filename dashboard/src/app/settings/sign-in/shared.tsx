"use client";

// What the Sign-in pages share: the settings they read, how a member is
// named, and landing on the part of a page a link points at.

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/support";
import { api, type SignInSettings, type SsoOption, type SsoProvider, type UnlinkedMember } from "@/lib/api";

export type Person = NonNullable<SignInSettings["people"]>[number];

/** The pages under Settings, Sign-in. */
export const SIGN_IN_PAGES = {
  overview: "/settings/sign-in",
  members: "/settings/sign-in/members",
  okta: "/settings/sign-in/okta",
  microsoft: "/settings/sign-in/microsoft",
} as const;

/** A provider's own page. */
export function providerPage(p: SsoProvider): string {
  return p === "okta" ? SIGN_IN_PAGES.okta : SIGN_IN_PAGES.microsoft;
}

export const SSO_DOCS_URL = "https://docs.coderhelm.com/concepts/sign-in/#require-single-sign-on";
export const SELF_HOST_SIGN_IN_DOCS_URL = "https://docs.coderhelm.com/self-host/sign-in/";
export const SIGN_IN_DOCS_URL = "https://docs.coderhelm.com/concepts/sign-in/#your-own-microsoft-entra-app";

/** GET /api/sign-in, loaded once per page. */
export function useSignInSettings() {
  const [data, setData] = useState<SignInSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.signInSettings().then(setData, () => setFailed(true));
  }, []);
  useEffect(load, [load]);
  return { data, setData, failed, load };
}

/**
 * Whether this install can set up Microsoft Entra at all: it needs the
 * deployment's own Microsoft app. Okta always can. Read once per page.
 */
export function useMicrosoftAvailable(): boolean {
  const [available, setAvailable] = useState(true);
  useEffect(() => {
    api.microsoftTenant().then((m) => setAvailable(m.available), () => {});
  }, []);
  return available;
}

export interface ProviderStatus {
  /** It can be set up on this install. */
  available: boolean;
  /** Set up and turned on, so people can sign in with it now. */
  on: boolean;
  /** A few words for its state. */
  words: string;
  tone: "success" | "attention" | "muted";
}

/**
 * One provider's state, the one place it is decided: the provider rows on
 * the overview and Require single sign-on's checklist both read it, so they
 * can never say different things.
 */
export function providerStatus(o: SsoOption, selfHosted: boolean, microsoftAvailable: boolean): ProviderStatus {
  const available = o.provider !== "microsoft" || microsoftAvailable;
  const on = available && o.set_up && o.enabled;
  if (!available) return { available, on, words: "Not available on this install yet", tone: "muted" };
  if (!o.set_up) return { available, on, words: "Not set up", tone: "muted" };
  if (!o.enabled) return { available, on, words: "Set up, turned off", tone: "muted" };
  if (!selfHosted && !o.domains_verified) return { available, on, words: "On, a domain isn't verified", tone: "attention" };
  return { available, on, words: "On", tone: "success" };
}

type Named = Pick<UnlinkedMember, "name" | "email" | "label" | "github_login">;

/**
 * The words a member is shown by: their name, else their email, else their
 * GitHub login, else what the server says identifies them. Never empty: a
 * record with none of these still reads as someone.
 */
export function memberName(m: Named): string {
  return (
    m.name?.trim() ||
    m.email?.trim() ||
    (m.github_login ? `@${m.github_login}` : "") ||
    m.label?.trim() ||
    "A member without an email"
  );
}

/** The quiet second line under a member's name: their email when the name isn't it. */
export function memberDetail(m: Named): string {
  const first = memberName(m);
  if (m.email && m.email !== first) return m.email;
  if (!m.email && m.github_login && first !== `@${m.github_login}`) return `Signs in with GitHub as @${m.github_login}`;
  if (!m.email && m.github_login) return "Signs in with GitHub";
  return "";
}

/** One member: picture or initials, the name, and the email muted under it. */
export function MemberLine({ m, you = false }: { m: Named & { avatar_url?: string }; you?: boolean }) {
  const name = memberName(m);
  const detail = memberDetail(m);
  return (
    <span className="flex min-w-0 items-center gap-3" data-testid="member-line">
      <Avatar name={name.replace(/^@/, "")} email={m.email} url={m.avatar_url || undefined} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-fg [overflow-wrap:anywhere]" data-testid="member-name">
          {name}
          {you && <span className="font-normal text-fg-muted"> (you)</span>}
        </span>
        {detail && <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{detail}</span>}
      </span>
    </span>
  );
}

/**
 * A link to `#part` of a Sign-in page lands there: once the page has what it
 * needs (`ready`), the part is scrolled into view, wherever the scrolling
 * happens, and its first field or button takes the focus, so the next key
 * press is the next step. A bare hash can't do this: the part isn't drawn yet
 * when the browser looks for it.
 */
export function useLandOnHash(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const land = () => {
      const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "start" });
      const field = el.querySelector<HTMLElement>("input:not([type=hidden]):not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]");
      (field ?? el).focus({ preventScroll: true });
    };
    // After this render has painted the part.
    const t = window.setTimeout(land, 0);
    window.addEventListener("hashchange", land);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", land);
    };
  }, [ready]);
}
