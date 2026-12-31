// One browser has one session, so switching teams switches every open tab.
// A tab still showing the last team is told, and leaves it: a button pressed
// there would act on the new one.

import { browserMovedOn, openTeamStorage, type Whose } from "./team-storage";

const LEAVE = "coderhelm:team-left";

/** The team this page moved the session to and stays open for (`stayOn`). */
let movedTo: string | null = null;

let channel: BroadcastChannel | null | undefined;

function open(): BroadcastChannel | null {
  if (channel === undefined) channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("coderhelm-team");
  return channel;
}

/** Tells the browser's other tabs which team, and whose session, it is on now. This tab hears nothing. */
export function sayTeamChanged(team_id: string, user_id?: string): void {
  open()?.postMessage({ team_id, user_id });
}

/** This page moved the session to `team_id` and stays open: it is that team's page from here on (linking an install to a team). */
export function stayOn(user_id: string, team_id: string): void {
  movedTo = team_id;
  openTeamStorage({ user_id, team_id });
}

/** The session is on another team: the shell covers this page and opens that team's first one. */
export function openTeam(name: string): void {
  window.dispatchEvent(new CustomEvent(LEAVE, { detail: name }));
}

/**
 * Calls `leave` with what to say once this page's team isn't the session's
 * any more: `openTeam` was called, another tab said so, or this one slept
 * through it (Back out of the browser's memory, a tab the browser had
 * frozen). Answers how to stop listening.
 */
export function onTeamChanged(user: Whose, leave: (name: string) => void): () => void {
  const here = () => ({ user_id: user.user_id, team_id: movedTo ?? user.team_id });
  const asked = (e: Event) => leave((e as CustomEvent<string>).detail);
  const told = (e: MessageEvent) => {
    const now = (e.data ?? {}) as Partial<Whose>;
    if (now.team_id !== here().team_id || (now.user_id && now.user_id !== user.user_id)) leave("your other team");
  };
  const awake = () => {
    if (document.visibilityState === "visible" && browserMovedOn(here())) leave("your other team");
  };
  const c = open();
  c?.addEventListener("message", told);
  window.addEventListener(LEAVE, asked);
  window.addEventListener("pageshow", awake);
  document.addEventListener("visibilitychange", awake);
  return () => {
    c?.removeEventListener("message", told);
    window.removeEventListener(LEAVE, asked);
    window.removeEventListener("pageshow", awake);
    document.removeEventListener("visibilitychange", awake);
  };
}
