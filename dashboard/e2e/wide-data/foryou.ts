import type { Handler } from "./index";
import { REPO, TITLE, TOKEN } from "./long";
import { busy } from "../foryou-data";

// For you (`GET /api/foryou`) with long titles, an unbroken token in the
// reasons and long repository names, so the page wraps instead of scrolling.

export const foryouData: Handler = ({ method, path }) => {
  // Navigator's stuck work comes after the page, with a long reason too.
  if (method === "GET" && path === "/api/foryou/stuck") {
    return {
      state: "ok",
      detail: "",
      items: [{ key: "course:BOOK-131:no_activity", group: "fix", kind: "no_activity", label: "Nothing started", where: `${REPO}#12345`, title: TITLE, why: `Nothing has started. ${TOKEN}`, since: new Date(Date.now() - 9 * 86_400_000).toISOString(), who: null, action: { label: "Open", href: "https://acme.atlassian.net/browse/BOOK-131" }, href: "https://acme.atlassian.net/browse/BOOK-131", ticket: "BOOK-131" }],
      later: [],
      as_of: new Date().toISOString(),
      stale: false,
    };
  }
  if (method !== "GET" || path !== "/api/foryou") return undefined;
  const b = busy();
  b.needs.reviews = b.needs.reviews.map((n) => ({ ...n, title: TITLE, why: `${n.why} ${TOKEN}`, where: `${REPO}#12345` }));
  b.sprint.tickets = b.sprint.tickets.map((t) => ({ ...t, title: TITLE, repos: [REPO] }));
  b.suggestions = b.suggestions.map((s) => ({ ...s, reason: `${s.reason} ${TOKEN}`, evidence: [...s.evidence, { text: TOKEN }] }));
  b.waiting = b.waiting.map((w) => ({ ...w, title: TITLE, where: `${REPO}#12345` }));
  return b;
};
