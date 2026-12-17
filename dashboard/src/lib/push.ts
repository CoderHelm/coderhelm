// Notifications on this phone (or any browser): Web Push through the
// service worker in public/sw.js. The browser subscribes with the team's
// key from the server; the server keeps the subscription for this person
// and device, and removes it when the browser drops it. A push carries a
// title, a body and the signed-in page it opens, nothing else.

import { request } from "@/lib/api";

export type PushState =
  /** This browser can't receive Web Push. */
  | "unsupported"
  /** An iPhone or iPad in Safari: add CoderHelm to the Home Screen first. */
  | "add_to_home"
  /** The person turned notifications off for CoderHelm in the browser. */
  | "blocked"
  /**
   * The browser closed its question without an answer: the person closed
   * it, or Chrome's quieter prompt (a chip in the address bar it shows for
   * a site whose questions were dismissed before) went away by itself.
   */
  | "dismissed"
  /** Can be turned on with one tap. */
  | "off"
  | "on";

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && (navigator.maxTouchPoints ?? 0) > 1);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

function supported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function pushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return "add_to_home";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

export type Browser = "Chrome" | "Edge" | "Firefox" | "Safari";

/** The browser this page runs in. */
export function browserName(): Browser {
  if (typeof navigator === "undefined") return "Chrome";
  const ua = navigator.userAgent;
  return /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : "Safari";
}

function host(): string {
  return typeof location === "undefined" ? "this site" : location.host;
}

/**
 * Where to allow CoderHelm's notifications again after the browser blocked
 * them, in this browser's own words. Reload after.
 */
export function unblockSteps(b: Browser = browserName()): string {
  const h = host();
  switch (b) {
    case "Safari":
      return `In Safari, open Safari > Settings > Websites > Notifications, set ${h} to Allow, then reload this page.`;
    case "Firefox":
      return `Click the permissions icon at the left of the address bar and clear Blocked next to Send notifications (or open Firefox > Settings > Privacy & Security > Permissions > Notifications > Settings and remove ${h}), then reload this page.`;
    case "Edge":
      return `Click the lock icon at the left of the address bar, set Notifications to Allow (or open edge://settings/content/notifications and remove ${h} from Block), then reload this page.`;
    default:
      return `Click the icon at the left of the address bar, choose Site settings and set Notifications to Allow (or open chrome://settings/content/notifications and remove ${h} from Not allowed), then reload this page.`;
  }
}

/** What to do when the browser closed its question without an answer. */
export function dismissedSteps(b: Browser = browserName()): string {
  switch (b) {
    case "Safari":
      return "Safari closed its question without an answer. Click Turn on again and choose Allow.";
    case "Firefox":
      return "Firefox closed its question. Click the notification icon at the left of the address bar and choose Allow, or click Turn on again.";
    default:
      return `${b} hid its question: it does this for a site whose earlier questions were dismissed. Click the bell with a line through it at the right of the address bar and choose Allow, then click Turn on again.`;
  }
}

/** Notifications in this browser also need the Mac to allow the browser itself. */
export function macAllowLine(b: Browser = browserName()): string {
  const app = b === "Chrome" ? "Google Chrome" : b === "Edge" ? "Microsoft Edge" : b;
  return `If none appear, allow ${app} in System Settings > Notifications on your Mac.`;
}

/** Why turning notifications on stopped, in one plain line. */
export class PushError extends Error {}

/** What the settings page names this device ("iPhone, Safari"). */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "This browser";
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (ua.includes("Macintosh") && (navigator.maxTouchPoints ?? 0) > 1) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Linux";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) && !/Edg\//.test(ua) ? "Chrome" : "Safari";
  return `${device}, ${browser}`;
}

function b64urlToBytes(s: string): Uint8Array {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function bytesToB64url(b: ArrayBuffer | null): string {
  if (!b) return "";
  let s = "";
  new Uint8Array(b).forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const pushApi = {
  key: () => request<{ available: boolean; public_key?: string }>("/api/local-runs/push/key"),
  subscribe: (s: { endpoint: string; p256dh: string; auth: string; label: string }) =>
    request<{ id: string }>("/api/local-runs/push/subscriptions", { method: "POST", body: JSON.stringify(s) }),
  forget: (id: string) => request<unknown>(`/api/local-runs/push/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

/** Waits for `p` at most `ms`, then fails with `why`. */
function within<T>(p: Promise<T>, ms: number, why: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new PushError(why)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Asks for permission, subscribes this browser and tells the server. Call it
 * only from a click: the browser's own prompt must never appear on its own.
 * The permission is asked first, before any network wait, so the click still
 * counts (Safari and Firefox refuse a request that isn't part of one).
 * "dismissed" when the browser closed its question without an answer
 * (Chrome's quieter prompt does that by itself); a step that fails throws a
 * [`PushError`] saying which.
 */
export async function turnOnPush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? "add_to_home" : "unsupported";
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "dismissed";
  let key: { available: boolean; public_key?: string };
  try {
    key = await pushApi.key();
  } catch {
    throw new PushError("CoderHelm didn't answer. Check your connection and click Turn on again.");
  }
  if (!key.available || !key.public_key) return "unsupported";
  let reg: ServiceWorkerRegistration;
  try {
    reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await within(navigator.serviceWorker.ready, 15_000, "This browser didn't start CoderHelm's notification worker. Reload the page and click Turn on again.");
  } catch (e) {
    if (e instanceof PushError) throw e;
    throw new PushError("This browser refused CoderHelm's notification worker. Reload the page and click Turn on again; in a private window, use a normal one.");
  }
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(key.public_key) as BufferSource }));
  } catch {
    throw new PushError(`${browserName()} couldn't reach its push service. Check your connection, then click Turn on again.`);
  }
  try {
    await pushApi.subscribe({ endpoint: sub.endpoint, p256dh: bytesToB64url(sub.getKey("p256dh")), auth: bytesToB64url(sub.getKey("auth")), label: deviceLabel() });
  } catch {
    throw new PushError("This browser is subscribed, but CoderHelm didn't save it. Click Turn on again.");
  }
  return "on";
}
