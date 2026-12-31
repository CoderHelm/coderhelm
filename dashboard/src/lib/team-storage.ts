// What pages keep in this browser (an unsent message, a plan chat, what was
// opened last) is about the team it was written in. Each team has its own:
// when the session is on another team, or another person signs in, what is
// there is put away and that team's own comes back. A page needs to know
// nothing of it, and a key somebody adds later is kept apart by itself.

const OF = "coderhelm.storage-of";
const AWAY = "coderhelm.put-away:";

/** Kept as they are on every team: about the person's screen or a sign-in under way, never about a team. */
const SAME_EVERYWHERE = new Set([
  "coderhelm.cookie-consent",
  "coderhelm:asset-reload-at",
  "coderhelm:chat-rail",
  "coderhelm:navigator-view",
  "coderhelm:sidebar-usage-open",
  "coderhelm:sidebar-groups-closed",
  "ch-landing",
  "ch-landed",
  "ch-github-link-pending",
  "ch-github-link-tried",
  "ch_consent_return",
]);

export type Whose = { user_id: string; team_id: string };
const nameOf = (u: Whose) => `${u.user_id}|${u.team_id}`;

/** Changes whose things `s` holds. Answers whether they were somebody else's. */
function turnTo(s: Storage, name: string): boolean {
  const last = s.getItem(OF);
  if (last === name) return false;
  if (last !== null) {
    const theirs: Record<string, string> = {};
    for (const key of Object.keys(s)) {
      if (key === OF || key.startsWith(AWAY) || SAME_EVERYWHERE.has(key)) continue;
      theirs[key] = s.getItem(key) ?? "";
      s.removeItem(key);
    }
    try {
      if (Object.keys(theirs).length) s.setItem(AWAY + last, JSON.stringify(theirs));
    } catch {
      /* no room to keep it: it is gone, never shown to the next team */
    }
    const mine = s.getItem(AWAY + name);
    s.removeItem(AWAY + name);
    try {
      for (const [key, value] of Object.entries(JSON.parse(mine ?? "{}") as Record<string, string>)) s.setItem(key, value);
    } catch {
      /* unreadable: start fresh */
    }
  }
  s.setItem(OF, name);
  return last !== null;
}

/**
 * Before anything of `user`'s team is drawn: the browser's kept things are
 * that team's. True when the browser was on another team until now.
 */
export function openTeamStorage(user: Whose): boolean {
  let moved = false;
  for (const which of ["sessionStorage", "localStorage"] as const) {
    try {
      moved = turnTo(window[which], nameOf(user));
    } catch {
      moved = false; // storage blocked: nothing is kept either
    }
  }
  return moved;
}

/** Whether the browser is on another team than the page `user` was loaded for. */
export function browserMovedOn(user: Whose): boolean {
  try {
    const now = window.localStorage.getItem(OF);
    return now !== null && now !== nameOf(user);
  } catch {
    return false;
  }
}
