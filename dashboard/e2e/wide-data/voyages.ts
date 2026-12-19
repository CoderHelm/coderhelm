import type { Handler } from "./index";
import { FILE, REPO, TITLE, TOKEN } from "./long";
import { CAPACITY, summaries, TEMPLATES } from "../voyages-data";
import { APPROVAL, DECISIONS, ITEM_DETAILS, ITEMS, REPLAN, voyage } from "../voyages-page-data";

// Voyages (`/api/voyages...`) with long titles, long repository and file names
// and an unbroken token in every line a person reads, so the list, the voyage
// page, an item, approving a plan and replanning wrap instead of scrolling
// sideways on a phone.

export const VOYAGE_WIDE_ID = "v_wide";
export const VOYAGE_WIDE_STUCK = ITEMS[6].id;

const longItem = <T extends { title: string; repo: string; status_line?: string; touches?: string[] }>(i: T): T => ({
  ...i,
  title: `${i.title} ${TITLE}`,
  repo: REPO,
  status_line: i.status_line ? `${i.status_line} ${TOKEN}` : i.status_line,
  touches: [...(i.touches ?? []), FILE],
});

function wideVoyage() {
  const v = voyage();
  return {
    ...v,
    id: VOYAGE_WIDE_ID,
    title: `${v.title} ${TITLE}`,
    goal: `${v.goal} ${TOKEN}`,
    repos: [...(v.repos ?? []), REPO],
    items: (v.items ?? []).map(longItem),
    since_yesterday: (v.since_yesterday ?? []).map((e) => ({ ...e, title: `${e.title} ${TOKEN}`, detail: `${e.detail} ${FILE}` })),
    needs_you: (v.needs_you ?? []).map((n) => ({ ...n, title: `${n.title} ${TOKEN}`, text: `${n.text} ${FILE}` })),
    recent_decisions: (v.recent_decisions ?? []).map((d) => ({ ...d, text: `${d.text} ${TOKEN}` })),
  };
}

export const voyagesData: Handler = ({ method, path }) => {
  if (method !== "GET" || !path.startsWith("/api/voyages")) return undefined;
  if (path === "/api/voyages") {
    const voyages = summaries().map((s) => ({ ...s, title: `${s.title} ${TITLE}`, repos: [...s.repos, REPO], needs: [...s.needs, TOKEN] }));
    return { voyages, done_recently: [], capacity: [], counts: { active: voyages.length, planning: 1, done: 6, archived: 0 }, can_reorder: true };
  }
  if (path === "/api/voyages/templates") return { templates: TEMPLATES.map((t) => ({ ...t, text: `${t.text} ${TOKEN}` })) };
  if (path === "/api/voyages/capacity") return { capacity: CAPACITY.map((c) => ({ ...c, label: `${c.label} ${TOKEN}`, text: `${c.text} ${FILE}` })) };
  const rest = path.slice("/api/voyages/".length).split("/");
  if (rest[0] !== VOYAGE_WIDE_ID) return undefined;
  if (rest.length === 1) return wideVoyage();
  if (rest[1] === "decisions") return { decisions: DECISIONS.map((d) => ({ ...d, text: `${d.text} ${TOKEN}` })) };
  if (rest[1] === "sources") return { sources: wideVoyage().sources };
  if (rest[1] === "approval") return { ...APPROVAL, title: `${APPROVAL.title} ${TITLE}`, steps: APPROVAL.steps.map((s) => ({ ...s, files: [...s.files, FILE] })) };
  if (rest[1] === "items" && rest[2]) {
    if (rest[3] === "replan") return { ...REPLAN, item: longItem(REPLAN.item), failure: `${REPLAN.failure} ${TOKEN}` };
    const d = ITEM_DETAILS[rest[2]] ?? Object.values(ITEM_DETAILS)[0];
    return { ...d, item: longItem(d.item), now_text: `${d.now_text} ${TOKEN}`, touches: [...d.touches, { path: FILE, note: TOKEN }] };
  }
  return undefined;
};
