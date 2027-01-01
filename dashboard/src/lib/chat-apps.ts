// CoderHelm in Slack and Microsoft Teams, both ways: what is connected, the
// channels CoderHelm listens in, and each person's own link. The gateway
// keeps the rules (services/gateway/src/routes/chat_apps/).

import { request } from "./api";
import { apiBase } from "./runtime-config";

export type ChatPlatform = "slack" | "teams";

export const CHAT_NAME: Record<ChatPlatform, string> = { slack: "Slack", teams: "Microsoft Teams" };

/** `setup`: the app's keys are saved, but it isn't in a workspace yet. */
export type ChatStatus = "setup" | "connected" | "removed";

export interface ChatConnection {
  status: ChatStatus | null;
  /** Whose app it is: this CoderHelm's one app for every team, or the team's own. */
  source: "install" | "own" | null;
  app_id: string | null;
  workspace: string | null;
  connected_by: string | null;
  connected_at: string | null;
  link_url: string;
  you: { linked: boolean };
}

export interface SlackConnection extends ChatConnection {
  /** This CoderHelm has one app for every team, so there is none to create. */
  shared_app: boolean;
  create_app_url: string;
  manifest: unknown;
  install_url: string;
}

export interface TeamsConnection extends ChatConnection {
  tenant_id: string | null;
  /** The Teams teams CoderHelm was added to, by name. */
  teams: string[];
  messages_url: string;
  redirect_url: string;
}

export interface ChatApps {
  slack: SlackConnection;
  teams: TeamsConnection;
}

export interface ChatAppChannel {
  id: string;
  name: string;
  private: boolean;
  /** People from another company are in it. */
  external: boolean;
  on: boolean;
  /** The repository work goes to when nobody names one. */
  repo: string;
}

export interface ChatAppKeys {
  app_id: string;
  client_id?: string;
  client_secret: string;
  signing_secret?: string;
  tenant_id?: string;
}

const at = (p: ChatPlatform, rest = "") => `/api/chat-apps/${p}${rest}`;

export const chatAppsApi = {
  get: () => request<ChatApps>("/api/chat-apps"),
  saveKeys: (p: ChatPlatform, keys: ChatAppKeys) => request<{ status: ChatStatus }>(at(p, "/app"), { method: "PUT", body: JSON.stringify(keys) }),
  channels: (p: ChatPlatform) => request<{ channels: ChatAppChannel[] }>(at(p, "/channels")),
  setChannel: (p: ChatPlatform, id: string, on: boolean, repo: string) =>
    request<unknown>(at(p, `/channels/${encodeURIComponent(id)}`), { method: "PUT", body: JSON.stringify({ on, repo }) }),
  disconnect: (p: ChatPlatform) => request<{ removed: boolean }>(at(p), { method: "DELETE" }),
  unlinkMe: (p: ChatPlatform) => request<{ unlinked: boolean }>(at(p, "/me"), { method: "DELETE" }),
  /** Starts at our own API, which sends the browser on to Slack or Microsoft. */
  linkUrl: (p: ChatPlatform) => `${apiBase()}/auth/chat/${p}/link`,
  packageUrl: () => `${apiBase()}${at("teams", "/package")}`,
};

export function chatPlatform(word: string | null): ChatPlatform {
  return word === "teams" ? "teams" : "slack";
}

/** What a trip to Slack or Microsoft came to (`?chat=<code>`). */
export function chatOutcome(code: string | null, p: ChatPlatform): { ok: boolean; title: string; body: string } | null {
  const name = CHAT_NAME[p];
  const place = p === "slack" ? "Slack workspace" : "Microsoft organization";
  const bad = (title: string, body: string) => ({ ok: false, title, body });
  switch (code) {
    case null:
      return null;
    case "connected":
      return { ok: true, title: `${name} is connected`, body: "Add CoderHelm to a channel, then mention it there with a task." };
    case "linked":
      return { ok: true, title: `Your ${name} account is linked`, body: `Go back to ${name} and mention CoderHelm with your task. It works as you, with your permissions.` };
    case "cancelled":
      return bad("Nothing was changed", `You cancelled in ${name}.`);
    case "expired":
      return bad("That took too long", "The sign-in ended before you came back. Start again.");
    case "admins_only":
      return bad("Only an admin can connect this", "Ask someone who manages your team's integrations.");
    case "not_set_up":
      return bad(`${name} isn't connected`, "An admin connects it first, in Settings, Slack and Teams.");
    case "workspace_taken":
      return bad(`Another CoderHelm team uses this ${place}`, "A workspace belongs to one CoderHelm team. Disconnect it there first.");
    case "other_workspace":
      return bad(`That's another ${place}`, `Sign in with the ${name} account you use with this team.`);
    case "whole_organization":
      return bad("Choose one workspace", "CoderHelm was added to a whole Slack organization. Add it to a single workspace instead.");
    case "other_app":
      return bad("Slack answered for another app", "The keys saved here belong to a different app. Save the keys of the app you are adding.");
    case "account_taken":
      return bad("That account is already linked", `Another member of this team linked this ${name} account. They can unlink it in Settings, Slack and Teams.`);
    case "team_only":
      return bad("Your sign-in can't do this", "Sign in to this team with your own account, then try again.");
    default:
      return bad(`${name} couldn't be reached`, "Nothing was changed. Try again in a minute.");
  }
}
