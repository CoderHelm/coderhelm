import type { Handler } from "./index";
import { EMAIL, iso, LONG_URL, REPO, TITLE, TOKEN } from "./long";

// Slack and Teams (`GET /api/chat-apps`): both connected, with an unbroken
// workspace name, team names and channel names, so the page wraps them.

const on = { status: "connected", source: "own", app_id: TOKEN, connected_by: EMAIL, connected_at: iso(4_320), link_url: LONG_URL };

export const chatAppsData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/chat-apps") {
    return {
      slack: { ...on, workspace: TOKEN, you: { linked: true }, shared_app: false, create_app_url: LONG_URL, manifest: {}, install_url: LONG_URL },
      teams: { ...on, workspace: null, you: { linked: false }, tenant_id: TOKEN, teams: [TITLE, TOKEN], messages_url: LONG_URL, redirect_url: LONG_URL },
    };
  }
  if (/^\/api\/chat-apps\/(slack|teams)\/channels$/.test(path)) {
    return {
      channels: [
        { id: "C1", name: TOKEN, private: true, external: true, on: true, repo: REPO },
        { id: "C2", name: "storefront", private: false, external: false, on: false, repo: "" },
      ],
    };
  }
  return undefined;
};
