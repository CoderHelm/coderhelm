import type { SignInPrompt } from "./agent-policy";

// What a sign-in card says, for the person viewing it. A connection the team
// hasn't set up reads differently to an admin, who can connect it (the card
// gives them Connect), and to anyone else, who asks an admin (no button).
// The server's own words may already say "ask an admin": they are never shown
// to the admin who would be asked.

const ASK_ADMIN = /\s*(Ask an admin to connect it[^.]*\.?|Only an admin can connect it[^.]*\.?)\s*/gi;

export function signInMessage(prompt: SignInPrompt, canConnectForTeam: boolean): string {
  if (!prompt.ask_admin) return prompt.message;
  const name = prompt.server_name || prompt.server_id;
  // Older runs kept "…. Ask an admin to connect it; this run goes on without it.": keep the rest.
  const said = prompt.message.replace(/\.\s*Ask an admin to connect it; /i, "; ").replace(ASK_ADMIN, " ").replace(/\s+/g, " ").trim();
  const base = said || `${name} isn't connected for the team.`;
  if (canConnectForTeam) return base;
  return `${base.replace(/\.?$/, ".")} Ask an admin to connect it.`;
}
