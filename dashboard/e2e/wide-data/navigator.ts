import type { Handler } from "./index";
import { FILE, REPO, TITLE, TOKEN } from "./long";
import { BOARDS, scrum } from "../navigator-data";

// Navigator (`GET /api/navigator`, `GET /api/navigator/boards`) with long titles, an
// unbroken token in every reason and long repository and file names, so the
// board, the order of work, the suggestions and the stuck list wrap instead of
// scrolling sideways.

const ev = { text: `${TOKEN} is read in ${FILE}`, repo: REPO, path: FILE, line: 120 };

export const courseData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/navigator/boards") {
    return { boards: BOARDS.map((b) => ({ ...b, name: `${b.name} ${TITLE}` })) };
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
