// Cookie consent for docs.coderhelm.com. The same logic lives in src/lib/consent.ts
// (the site) and dashboard/src/lib/consent.ts (three separate apps, three origins: a
// choice made on one is not read by the others).
//
// Google Analytics is the only thing that needs consent. Before a visitor
// chooses, and after they reject, Google's tag is never loaded: no request
// goes to Google and no _ga cookie is set. After Accept the tag loads under
// Google Consent Mode v2 with every storage type denied by default, then
// analytics_storage (and only that) granted. Ads storage is never granted.
//
// The choice itself is kept in localStorage under CONSENT_KEY. That is
// strictly necessary (it remembers the visitor's own choice), so it needs no
// consent of its own.

export const CONSENT_KEY = "coderhelm.cookie-consent";
/** Fired on window to open the choice again (the "Cookie settings" links). */
export const OPEN_EVENT = "coderhelm:cookie-settings";
/** Fired on window after a choice is saved; detail is the Choice. */
export const CHANGE_EVENT = "coderhelm:cookie-consent";

export type Choice = "granted" | "denied";

/** Consent Mode v2 defaults: every storage type denied, for every visitor. */
export const CONSENT_DEFAULT = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
  functionality_storage: "denied",
  personalization_storage: "denied",
  security_storage: "denied",
} as const;

export function readChoice(): Choice | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { v?: number; analytics?: string };
    return v?.v === 1 && (v.analytics === "granted" || v.analytics === "denied") ? v.analytics : null;
  } catch {
    return null;
  }
}

export function saveChoice(choice: Choice): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: 1, analytics: choice, at: new Date().toISOString() }));
  } catch {
    /* storage blocked: the choice holds for this page only */
  }
  window.dispatchEvent(new CustomEvent<Choice>(CHANGE_EVENT, { detail: choice }));
}

export function openCookieSettings(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Removes Google Analytics cookies (_ga, _ga_<id>, _gid) on this host and its parent domains. */
export function clearAnalyticsCookies(): void {
  const names = document.cookie
    .split(";")
    .map((c) => c.split("=")[0].trim())
    .filter((n) => n === "_ga" || n.startsWith("_ga_") || n === "_gid" || n.startsWith("_gat"));
  const parts = window.location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`; domain=.${parts.slice(i).join(".")}`);
  for (const n of names) for (const d of domains) document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
}

type Gtag = (...args: unknown[]) => void;
type GaWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag } & Record<string, unknown>;

/** gtag, created if needed, with the Consent Mode defaults pushed first. */
export function ensureGtag(): Gtag {
  const w = window as unknown as GaWindow;
  if (!w.gtag) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      // gtag must push the arguments object itself.
      w.dataLayer!.push(arguments);
    };
    w.gtag("consent", "default", { ...CONSENT_DEFAULT });
    w.gtag("js", new Date());
  }
  return w.gtag;
}

/** After Accept: analytics storage granted, Google's tag loaded once. */
export function grantAnalytics(gaId: string): Gtag {
  const w = window as unknown as GaWindow;
  w[`ga-disable-${gaId}`] = false;
  const gtag = ensureGtag();
  gtag("consent", "update", { analytics_storage: "granted" });
  if (!document.querySelector(`script[data-ga="${gaId}"]`)) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
    s.dataset.ga = gaId;
    document.head.appendChild(s);
  }
  return gtag;
}

/** After Reject (or a change of mind): the tag stops sending and its cookies go. */
export function denyAnalytics(gaId: string): void {
  const w = window as unknown as GaWindow;
  w[`ga-disable-${gaId}`] = true;
  w.gtag?.("consent", "update", { analytics_storage: "denied" });
  clearAnalyticsCookies();
}
