import type { Handler } from "./index";
import { REPO, TITLE, TOKEN } from "./long";
import { busy } from "../foryou-data";

// For you (`GET /api/foryou`) with long titles, an unbroken token in the
// reasons and long repository names, so the page wraps instead of scrolling.

export const foryouData: Handler = ({ method, path }) => {
  if (method !== "GET" || path !== "/api/foryou") return undefined;
  const b = busy();
  b.needs.reviews = b.needs.reviews.map((n) => ({ ...n, title: TITLE, why: `${n.why} ${TOKEN}`, where: `${REPO}#12345` }));
  b.sprint.tickets = b.sprint.tickets.map((t) => ({ ...t, title: TITLE, repos: [REPO] }));
  b.suggestions = b.suggestions.map((s) => ({ ...s, reason: `${s.reason} ${TOKEN}`, evidence: [...s.evidence, { text: TOKEN }] }));
  b.waiting = b.waiting.map((w) => ({ ...w, title: TITLE, where: `${REPO}#12345` }));
  return b;
};
