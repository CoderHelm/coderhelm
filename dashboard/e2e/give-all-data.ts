import type { Page, Route } from "@playwright/test";
import type { CourseData } from "../src/lib/navigator";
import type { GiveAllPreview, GiveAllStatus, GiveQueue } from "../src/lib/give-all";

// Give the sprint to CoderHelm (navigator-give-all.spec.ts, and the docs and
// coderhelm.com pictures): the list Navigator shows before anything is given,
// and the queue while it runs. Invented data: team Acme, ACME tickets, Dana
// Ortiz gives hers.

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** Dana's own tickets, not started: what she can give. */
export const hers = (d: CourseData) => {
  for (const k of ["ACME-244", "ACME-246", "ACME-250"]) {
    const i = d.items.find((x) => x.key === k)!;
    Object.assign(i, { assignee: { kind: "person", name: "Dana Ortiz" }, run: null, waits_on: [], stage: "ready", status_line: "Ready to build" });
  }
  d.rules = d.rules.filter((r) => !["ACME-246", "ACME-244", "ACME-250"].includes(r.subject_key));
  d.unplanned = [];
};

export const PREVIEW: GiveAllPreview = {
  sprint: { id: "71", name: "Sprint 14" },
  linked: true,
  can_give: true,
  parallel: 1,
  max_parallel: 2,
  tokens_used: 0,
  rows: [
    { key: "ACME-246", title: "Pick a saved address at checkout", place: 1, priority: "High", skip: null, recommended: true, ticked: true, reason: "Clear plan and small scope", where: "Your laptop" },
    { key: "ACME-244", title: "Rate limit the coupon endpoint", place: 2, priority: "Medium", skip: null, recommended: true, ticked: true, reason: "Its plan is written, and 3 similar tickets in acme/api merged cleanly before", where: "CoderHelm cloud" },
    { key: "ACME-250", title: "Remove the old checkout flag", place: 3, priority: "Low", skip: null, recommended: false, ticked: false, reason: "Touches checkout code and its repository has no tests CoderHelm can run", where: "CoderHelm cloud" },
    { key: "ACME-251", title: "Email receipt shows saved address", place: 0, priority: "Medium", skip: "Needs a decision first: its run asks a question", recommended: false, ticked: false, reason: "", where: "CoderHelm cloud" },
    { key: "ACME-249", title: "Show delivery windows at checkout", place: 0, priority: "", skip: "Nobody is assigned. Assign it to yourself in Jira to give it", recommended: false, ticked: false, reason: "", where: "CoderHelm cloud" },
    { key: "ACME-241", title: "Address book API", place: 0, priority: "", skip: "CoderHelm already has it", recommended: false, ticked: false, reason: "", where: "CoderHelm cloud" },
    { key: "ACME-239", title: "Add the delivery column to orders", place: 0, priority: "", skip: "Already done", recommended: false, ticked: false, reason: "", where: "CoderHelm cloud" },
  ],
};

export function queueOf(keys: string[], state: GiveQueue["state"] = "running", pause: GiveQueue["pause"] = null): GiveQueue {
  return {
    sprint: "71",
    sprint_name: "Sprint 14",
    state,
    pause,
    parallel: 1,
    started_by: "Dana Ortiz",
    started_at: 1_790_000_000,
    words: `0 of ${keys.length} done, running ${keys[0]}${keys[1] ? `, next ${keys[1]}` : ""}`,
    done: 0,
    total: keys.length,
    failed: 0,
    running: [keys[0]],
    next: keys[1] ?? null,
    finished: false,
    entries: keys.map((key, n) => ({ key, title: PREVIEW.rows.find((r) => r.key === key)!.title, place: n + 1, state: n === 0 ? "running" : "waiting", why: "" })),
  };
}


/** Answers the give-all routes with this status (and the list), read only: for pictures. */
export async function mockGiveAll(page: Page, status: Partial<GiveAllStatus> = {}) {
  const s: GiveAllStatus = { sprint: { id: "71", name: "Sprint 14" }, queue: null, can_give: true, offer: null, ...status };
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/navigator/give-all"), (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/navigator/give-all/preview") return json(route, PREVIEW);
    if (path === "/api/navigator/give-all" && route.request().method() === "GET") return json(route, s);
    return json(route, { error: "Not mocked" }, 404);
  });
}
