import type { Handler } from "./index";
import { FILE, LONG_URL, REPO, TICKET, TITLE, TOKEN } from "./long";
import { BOARDS, scrum } from "../navigator-data";
import { planned } from "../navigator-planned-data";
import { SPRINT } from "../navigator-readiness-data";

// Navigator (`GET /api/navigator`, `GET /api/navigator/boards`, the sprint plan banner) with long titles, an
// unbroken token in every reason and long repository and file names, so the
// board, the order of work, the suggestions and the stuck list wrap instead of
// scrolling sideways.

const ev = { text: `${TOKEN} is read in ${FILE}`, repo: REPO, path: FILE, line: 120 };

export const courseData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/navigator/boards") {
    return { boards: BOARDS.map((b) => ({ ...b, name: `${b.name} ${TITLE}` })) };
  }
  // The newest sprint plan saved from Claude, with long words in every line.
  if (path === "/api/navigator/change-sets/latest") {
    const set = planned();
    return {
      change_set: {
        ...set,
        by: `${set.by} ${TOKEN}`,
        summary: `${set.summary} ${TITLE}`,
        pending: `${set.pending} ${TOKEN}`,
        send_failed: [{ key: TICKET, words: TITLE, why: `${TOKEN} ${LONG_URL}` }],
        changes: set.changes.map((c) => ({ ...c, words: `${c.words} ${TOKEN}`, note: `${c.note} ${LONG_URL}` })),
      },
    };
  }
  // Whether each ticket is ready, with an unbroken token in every reason.
  if (path === "/api/navigator/readiness") {
    return {
      ...SPRINT,
      note: `${SPRINT.note} ${TOKEN}`,
      tickets: SPRINT.tickets.map((t) => ({ ...t, reasons: t.reasons.map((r) => ({ ...r, text: `${r.text} ${TOKEN} ${LONG_URL}` })) })),
    };
  }
  if (path !== "/api/navigator") return undefined;
  const d = scrum();
  d.board.name = `${d.board.name} ${TITLE}`;
  d.items = d.items.map((i) => ({
    ...i,
    title: TITLE,
    status_line: `${i.status_line} ${TOKEN}`,
    waits_on: i.waits_on.map((w) => ({ ...w, text: `${w.text} ${TOKEN}` })),
    pr: i.pr ? { ...i.pr, repo: REPO } : i.pr,
  }));
  d.rules = d.rules.map((r) => ({ ...r, evidence: [...r.evidence, ev] }));
  d.suggestions = d.suggestions.map((s) => ({ ...s, text: `${s.text} ${TITLE}`, why: `${s.why} ${TOKEN}`, evidence: [...s.evidence, ev] }));
  d.stuck = d.stuck.map((s) => ({ ...s, reason: `${s.reason} ${TOKEN}` }));
  d.waves = d.waves.map((w) => ({ ...w, why: `${w.why} ${TOKEN}` }));
  d.forecast.at_risk = d.forecast.at_risk.map((a) => ({ ...a, reason: `${a.reason} ${TOKEN}` }));
  d.unknowns = [...d.unknowns, `${TOKEN} could not be read for ${REPO}`];
  return d;
};
