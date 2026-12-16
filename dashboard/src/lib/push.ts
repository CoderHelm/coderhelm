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

/**
 * Asks for permission, subscribes this browser and tells the server. Call it
 * only from a click: the browser's own prompt must never appear on its own.
 * The permission is asked first, before any network wait, so the click still
 * counts (Safari refuses a request that isn't part of one).
 */
export async function turnOnPush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? "add_to_home" : "unsupported";
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  if (activation && !activation.isActive) return "off";
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const key = await pushApi.key();
  if (!key.available || !key.public_key) return "unsupported";
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(key.public_key) as BufferSource }));
  await pushApi.subscribe({ endpoint: sub.endpoint, p256dh: bytesToB64url(sub.getKey("p256dh")), auth: bytesToB64url(sub.getKey("auth")), label: deviceLabel() });
  return "on";
}
