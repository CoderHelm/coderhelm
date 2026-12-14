import type { Handler } from "./index";
import { REPO, TITLE, TOKEN } from "./long";

// The rules people stated (`GET /api/team-rules`), with long words, an
// unbroken token and long repository names, kept and proposed, so the
// Instructions list, For you, the run page and Learning wrap instead of
// scrolling.

export const teamRulesData: Handler = ({ method, path }) => {
  if (method !== "GET" || path !== "/api/team-rules") return undefined;
  const at = new Date(Date.now() - 2 * 86_400_000).toISOString();
  return {
    rules: [
      { id: "r1", text: `${TITLE} ${TOKEN}`, repos: [REPO], status: "kept", source: { kind: "chat", by: "a-very-long-address-for-one-person@example.com", place: "Chat", link: "/chat?thread=th_1" }, created_at: at },
      { id: "r2", text: "Keep pull request descriptions short.", repos: [], status: "kept", source: { kind: "mcp", by: "sam@example.com", place: "A connected app with a long name", link: "" }, created_at: at },
      { id: "r3", text: `Going forward, ${TOKEN}`, repos: [REPO], status: "proposed", source: { kind: "review", by: "lee-park", place: `${REPO}#12345`, link: "https://github.com/acme/web/pull/12345#discussion_r1", run_id: "run_1" }, created_at: at },
    ],
  };
};
