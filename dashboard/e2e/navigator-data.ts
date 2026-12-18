import type { Page, Route } from "@playwright/test";
import type { AcceptResult, CourseData, CourseItem, CourseSuggestion, Rule, Stage } from "../src/lib/navigator";
import { quietForYou } from "./foryou-data";
import { hideDevOverlay, mockNeedSources, skipLanding } from "./needs-data";

// An invented Navigator page: the Acme team's scrum board (Sprint 24, ACME-*
// tickets, Dana, Marco and Priya) and a kanban board beside it.
// `mockCourse(page, state, sent, opts)` answers GET /api/navigator, the board
// picker, the rules, the suggestions, a plan and a give; whatever else the
// shell asks answers as the other mocks do. The server here keeps the rules
// and suggestions the way the real one does: adding a rule that would make a
// cycle is refused with a message, accepting a suggestion removes it.

import { curveOf, fromHere, week, workingDays } from "./navigator-week";
// A Wednesday, so the sprint always has three working days left (today, Thu, Fri)
// whatever day the tests run. `openCourse` sets the page's clock to it.
const now = Date.UTC(2026, 11, 9, 15);
const DAY = 86_400_000;
export const ago = (mins: number) => new Date(now - mins * 60_000).toISOString();
const iso = (ms: number) => new Date(ms).toISOString();

const ch = { kind: "coderhelm" as const, name: "CoderHelm" };
const person = (name: string) => ({ kind: "person" as const, name });
const nobody = { kind: "nobody" as const, name: null };

type Seed = Partial<CourseItem> & Pick<CourseItem, "key" | "title" | "stage" | "assignee" | "status_line" | "jira_status">;
/** An unmet "starts after" rule, as the server sends it on the waiting ticket. */
const hold = (rule_id: string, other: string) => ({ rule_id, text: `Waits on ${other} to merge`, met: false, holds_start: true, waits_for: `${other} to merge`, unknown_reason: null });
const item = (s: Seed): CourseItem => ({ url: `https://acme.atlassian.net/browse/${s.key}`, waits_on: [], ...s });

const ITEMS: CourseItem[] = [
  item({ key: "ACME-249", title: "Show delivery windows at checkout", stage: "to_plan", assignee: nobody, jira_status: "To Do", status_line: "No acceptance criteria",
    waits_on: [hold("r4", "ACME-246"), hold("r5", "ACME-247")] }),
  item({ key: "ACME-251", title: "Email receipt shows saved address", stage: "to_plan", assignee: person("Dana Ortiz"), jira_status: "To Do", status_line: "Plan drafted, 2 questions",
    run: { id: "run_251", state: "needs_input", step: null, steps_total: 5 } }),
  item({ key: "ACME-246", title: "Pick a saved address at checkout", stage: "ready", assignee: ch, jira_status: "Ready", status_line: "Waits on ACME-241 to merge",
    run: { id: "run_246", state: "awaiting_change", step: null, steps_total: 0 },
    waits_on: [hold("r1", "ACME-241")] }),
  item({ key: "ACME-244", title: "Rate limit the coupon endpoint", stage: "ready", assignee: ch, jira_status: "Ready", status_line: "Ready to build" }),
  item({ key: "ACME-250", title: "Remove the old checkout flag", stage: "ready", assignee: ch, jira_status: "Ready", status_line: "Waits until the rest of the sprint is out",
    waits_on: [{ rule_id: "r6", text: "Waits until the rest of the sprint is out", met: false, holds_start: true, waits_for: "the rest of the sprint to be out", unknown_reason: null }] }),
  item({ key: "ACME-241", title: "Address book API", stage: "building", assignee: ch, jira_status: "In Progress", status_line: "Writing tests, 6 of 9 steps",
    run: { id: "run_241", state: "running", step: 6, steps_total: 9 } }),
  item({ key: "ACME-238", title: "Orders export to CSV", stage: "building", assignee: person("Marco Diaz"), jira_status: "In Progress", status_line: "Branch pushed 3 h ago" }),
  item({ key: "ACME-245", title: "Retry failed card payments", stage: "in_review", assignee: person("Priya Raman"), jira_status: "In Review", status_line: "PR #412, waiting 2 days for a review",
    pr: { number: 412, repo: "acme/api", state: "open", review: "none", checks: "passing", url: "https://github.com/acme/api/pull/412" } }),
  item({ key: "ACME-247", title: "Read the new orders column", stage: "in_review", assignee: ch, jira_status: "In Review", status_line: "PR #418, approved, checks green",
    pr: { number: 418, repo: "acme/api", state: "open", review: "approved", checks: "passing", url: "https://github.com/acme/api/pull/418" },
    waits_on: [{ rule_id: "r3", text: "Merge held until ACME-239 is deployed", met: false, holds_start: false, waits_for: "ACME-239 to reach production", unknown_reason: null }] }),
  item({ key: "ACME-239", title: "Add the delivery column to orders", stage: "merged", assignee: person("Marco Diaz"), jira_status: "In Review", status_line: "Merged 1 h ago, deploying to staging",
    pr: { number: 409, repo: "acme/api", state: "merged", review: "approved", checks: "passing", url: "https://github.com/acme/api/pull/409" }, deploy: { staging: { state: "not_deployed", reason: null }, production: { state: "not_deployed", reason: null } } }),
  item({ key: "ACME-236", title: "Faster product search", stage: "deployed", assignee: ch, jira_status: "Done", status_line: "In production since Dec 4", deploy: { production: { state: "deployed", reason: null } } }),
  item({ key: "ACME-237", title: "Fix the cart badge count", stage: "deployed", assignee: person("Dana Ortiz"), jira_status: "Done", status_line: "In production since Dec 3", deploy: { production: { state: "deployed", reason: null } } }),
];

const RULES: Rule[] = [
  { id: "r1", subject_key: "ACME-246", kind: "start_after", object_key: "ACME-241", condition: "merged", source: "person", created_by: "Priya Raman", created_at: ago(2000),
    evidence: [{ text: "The plan for ACME-246 calls GET /addresses, which ACME-241 adds", repo: "acme/api", path: "api/addresses/list.ts" }] },
  { id: "r2", subject_key: "ACME-244", kind: "parallel_with", object_key: "ACME-241", source: "coderhelm_suggested", created_by: "Dana Ortiz", created_at: ago(1500),
    evidence: [{ text: "No shared files, imports or tables with ACME-241", repo: "acme/api", path: "api/coupons/limit.ts" }] },
  { id: "r3", subject_key: "ACME-247", kind: "deploy_after", object_key: "ACME-239", condition: "in_production", source: "coderhelm_suggested", created_by: "Marco Diaz", created_at: ago(900),
    evidence: [
      { text: "ACME-247 queries orders.delivery_window in api/orders/list.ts, a column ACME-239 adds in migration 0042", repo: "acme/api", path: "api/orders/list.ts", line: 58 },
      { text: "Migration 0042 adds orders.delivery_window", repo: "acme/api", path: "db/migrations/0042_delivery_window.sql" },
    ] },
  { id: "r4", subject_key: "ACME-249", kind: "start_after", object_key: "ACME-246", condition: "merged", source: "jira_link", created_by: null, created_at: ago(3000), evidence: [{ text: "ACME-246 blocks ACME-249 in Jira" }] },
  { id: "r5", subject_key: "ACME-249", kind: "start_after", object_key: "ACME-247", condition: "merged", source: "person", created_by: "Priya Raman", created_at: ago(2900), evidence: [] },
  { id: "r6", subject_key: "ACME-250", kind: "after_sprint_out", source: "person", created_by: "Priya Raman", created_at: ago(2800), evidence: [] },
];

const SUGGESTIONS: CourseSuggestion[] = [
  { id: "sg-give-251", kind: "give_to_coderhelm", text: "Give ACME-251 to CoderHelm", why: "Small and clear once its two questions are answered; the same files changed cleanly in 3 earlier runs.",
    evidence: [{ text: "Changes the receipt template only", repo: "acme/web", path: "web/src/email/receipt.tsx" }], action: { kind: "give", label: "Give it" }, keys: ["ACME-251"] },
  { id: "sg-plan-249", kind: "plan_more", text: "Plan ACME-249 before it is due to start", why: "It has no acceptance criteria and two tickets ahead of it. CoderHelm can draft the plan and list the questions only a person can answer.",
    evidence: [], action: { kind: "plan", label: "Draft the plan" }, keys: ["ACME-249"] },
  { id: "sg-review-245", kind: "unblock", text: "Ask Dana to review PR #412", why: "It has waited 2 days. Dana reviewed the payment code last and has no reviews waiting.",
    evidence: [{ text: "Dana reviewed the last 3 changes to this file", repo: "acme/api", path: "api/payments/retry.ts" }], action: { kind: "ask_review", label: "Ask Dana" }, keys: ["ACME-245"] },
  { id: "sg-order-251", kind: "order", text: "Start ACME-251 after ACME-246 merges", why: "Read in the code: the receipt shows the saved address that ACME-246 lets people pick. Shipped first, it would show an address nobody can set.",
    evidence: [
      { text: "ACME-251 reads the saved address in the receipt", repo: "acme/web", path: "web/src/email/receipt.tsx", line: 31 },
      { text: "ACME-246 adds the address picker that sets it", repo: "acme/web", path: "web/checkout/AddressPicker.tsx" },
    ], action: { kind: "add_rule", label: "Add the rule", payload: { subject_key: "ACME-251", kind: "start_after", object_key: "ACME-246", condition: "merged" } }, keys: ["ACME-251", "ACME-246"] },
  { id: "sg-par-244", kind: "parallel", text: "Start ACME-244 now, alongside ACME-241", why: "Read in both plans: ACME-244 changes api/coupons only, ACME-241 adds api/addresses. No shared files, imports or tables.",
    evidence: [{ text: "ACME-244 touches only the coupon endpoint", repo: "acme/api", path: "api/coupons/limit.ts" }], action: { kind: "start", label: "Start it" }, keys: ["ACME-244", "ACME-241"] },
];

const STUCK = [
  { key: "ACME-245", kind: "review_waiting", since: ago(2 * 24 * 60), reason: "PR #412 has waited 2 days for a review and nobody has been asked.", action: { kind: "ask_review", label: "Ask Dana" }, suggestion_id: "sg-review-245" },
  { key: "ACME-249", kind: "chain_at_risk", since: ago(20 * 60), reason: "It has no plan and starts after two tickets that are not merged. At this pace it will not be done by Dec 12.", action: null },
];

const WAVES = [
  { label: "Now, in parallel", why: "No shared files, so these run at once", keys: ["ACME-241", "ACME-244", "ACME-238"] },
  { label: "After ACME-241 merges", why: "Its plan calls GET /addresses, which ACME-241 adds", keys: ["ACME-246"] },
  { label: "Deploy in this order", why: "Migration 0042 adds orders.delivery_window; ACME-247 reads it", keys: ["ACME-239", "ACME-247"] },
  { label: "After both of those merge", why: "Needs the address picker and the delivery column", keys: ["ACME-249"] },
  { label: "After all sprint work is deployed", why: "The flag checkout_v2 is still read in 4 files this sprint changes", keys: ["ACME-250"] },
];

const byStage = (items: CourseItem[]) => {
  const out: Partial<Record<Stage, number>> = {};
  for (const i of items) out[i.stage] = (out[i.stage] ?? 0) + 1;
  return out;
};

const OPEN_STAGES: Stage[] = ["to_plan", "ready", "building", "in_review"];

/**
 * A forecast the way the server now answers it: `likely` of the tickets finish,
 * and the rest are the ones at risk (stuck tickets first, then the not-started
 * tickets lowest in the order), so the two always add up.
 */
export function forecastOf(items: CourseItem[], likely: number | null, stuckKeys: string[] = []): CourseData["forecast"] {
  const total = items.length;
  const done = items.filter((i) => !OPEN_STAGES.includes(i.stage)).length;
  // Three working days left of nine, today included: the fixture's sprint.
  const left = 3;
  const base = { total, done, done_read: true, by_stage: byStage(items), days_left: 4, workdays_left: left, workdays_total: 9 };
  if (likely == null) {
    return { ...base, likely_done: null, at_risk: [], pace: { state: "thin" }, basis: "Only one sprint has finished so far, and a forecast needs at least two." };
  }
  const notStarted = items.filter((i) => i.stage === "to_plan" || i.stage === "ready").map((i) => i.key).reverse();
  const names = [...stuckKeys.filter((k) => items.some((i) => i.key === k && i.stage !== "in_review")), ...notStarted].filter((k, n, all) => all.indexOf(k) === n).slice(0, total - likely);
  // Past sprints that went on to finish this many more on average.
  const more = likely - done;
  const { pace, basis } = fromHere(done, total - done, more > 0 ? [more, more + 1, more - 1] : [0, 0, 0]);
  return {
    ...base,
    likely_done: likely,
    at_risk: names.map((key) => ({
      key,
      reason: stuckKeys.includes(key) ? "Stuck, and more is open than usually finishes from here." : "Not started, and low in the order.",
    })),
    pace,
    basis,
  };
}

/** The day by day curve of a sprint with `done` finished by today: past sprints that went on to finish `more` from here, most of it late. */
function curveFor(sprint: { start: string; end: string }, done: number, open: number, more: number[]) {
  const wd = workingDays(sprint.start, sprint.end);
  const today = wd.filter((d) => d * 1000 + DAY <= now).length;
  const left = wd.length - today;
  const daily = more.map((m) => {
    const a = Array<number>(left).fill(0);
    for (let u = 0; u < m; u++) a[left - 1 - (u % Math.min(left, 3))] += 1;
    return a;
  });
  const doneBy = Array.from({ length: today + 1 }, (_, d) => (d === today ? done : Math.round((done * (d + 1)) / (today + 2))));
  return curveOf(wd, today, doneBy, open, daily).curve;
}

export function scrum(): CourseData {
  const items = JSON.parse(JSON.stringify(ITEMS)) as CourseItem[];
  const sprint = { id: "s24", name: "Sprint 24", start: iso(now - 8 * DAY), end: iso(now + 3.5 * DAY) };
  const forecast = forecastOf(items, 8);
  // The same past sprints as the forecast's, day by day.
  forecast.curve = curveFor(sprint, forecast.done ?? 0, forecast.total - (forecast.done ?? 0), (forecast.pace?.past ?? []).map((p) => p.more));
  return {
    board: { id: "b1", name: "Acme Scrum board", kind: "scrum" },
    sprint,
    synced_at: ago(2),
    forecast,
    items,
    rules: JSON.parse(JSON.stringify(RULES)),
    waves: JSON.parse(JSON.stringify(WAVES)),
    suggestions: JSON.parse(JSON.stringify(SUGGESTIONS)),
    stuck: JSON.parse(JSON.stringify(STUCK)),
    unknowns: ["Deploy state is unknown for acme/web: connect deployments to hold deploys in order there."],
  };
}

export function kanban(): CourseData {
  const items: CourseItem[] = [
    item({ key: "ACME-312", title: "Move the nightly export to the new queue", stage: "building", assignee: person("Marco Diaz"), jira_status: "In Progress", status_line: "Branch pushed 9 days ago" }),
    item({ key: "ACME-318", title: "Add a health check to the worker", stage: "building", assignee: ch, jira_status: "In Progress", status_line: "Writing tests, 3 of 4 steps", run: { id: "run_318", state: "running", step: 3, steps_total: 4 } }),
    item({ key: "ACME-321", title: "Cache the shipping rates", stage: "in_review", assignee: person("Priya Raman"), jira_status: "In Review", status_line: "PR #430, approved",
      pr: { number: 430, repo: "acme/api", state: "open", review: "approved", checks: "passing", url: "https://github.com/acme/api/pull/430" } }),
    item({ key: "ACME-325", title: "Log slow queries", stage: "ready", assignee: nobody, jira_status: "Ready", status_line: "Ready to take" }),
    item({ key: "ACME-326", title: "Rename the orders table columns", stage: "to_plan", assignee: nobody, jira_status: "To Do", status_line: "No plan yet" }),
  ];
  return {
    board: { id: "b2", name: "Acme Platform flow", kind: "kanban" },
    sprint: null,
    synced_at: ago(5),
    forecast: {
      likely_done: null,
      total: items.length,
      by_stage: byStage(items),
      at_risk: [{ key: "ACME-312", reason: "has been in progress for 9 days" }],
      throughput: { done: 6, days: 14 },
      wip_age: { median_days: 3, oldest: { key: "ACME-312", days: 9 } },
    },
    items,
    rules: [],
    waves: [{ label: "Now, in parallel", why: "No shared files, so these run at once", keys: ["ACME-312", "ACME-318"] }],
    suggestions: [],
    stuck: [{ key: "ACME-312", kind: "no_activity", since: ago(3 * 24 * 60), reason: "Marked in progress for 9 days with no new commits in the last 3.", action: null }],
    unknowns: [],
  };
}

// ── A real-sized sprint ────────────────────────────────────────────────
// 110 invented tickets for one team, as the page now gets them: eight people,
// long titles, stages with nothing in them, 24 tickets with no plan, and a
// viewer (Dana Ortiz) who holds 7 of them. The server narrows to the view.

export const PEOPLE = ["Dana Ortiz", "Marco Diaz", "Priya Raman", "Tomas Lindqvist", "Ayesha Rahman-Whitfield", "Jun Park", "Keiko Tanaka-Montgomery", "Samir Haddad"];
const LONG = [
  "Show delivery windows at checkout, with the saved address and the carrier's cut-off for same-day orders",
  "Retry the nightly export when the queue is full and report which tenant it skipped",
  "Cache the shipping rates per postcode and clear them when a carrier changes its table",
  "Rename the orders table columns without breaking the reporting views that read them",
  "Stop the receipt email from repeating the billing address on every line of a long order",
  "Add a health check to the worker",
  "Fix the date picker on small screens",
  "Move the address autocomplete behind the new gateway and keep the old route for one release",
];
const STAGE_MIX: Stage[] = ["to_plan", "to_plan", "ready", "building", "building", "in_review", "in_review", "in_review", "merged"];

/** All 110 tickets of the active sprint (no ticket is "deployed" or "done": those columns are empty). */
function bigItems(): CourseItem[] {
  return Array.from({ length: 110 }, (_, n) => {
    const key = `ACME-${400 + n}`;
    const stage = STAGE_MIX[n % STAGE_MIX.length];
    const who = n < 7 ? "Dana Ortiz" : PEOPLE[1 + ((n * 3 + 1) % (PEOPLE.length - 1))];
    const agent = n >= 7 && n % 11 === 5;
    return item({
      key,
      title: `${LONG[n % LONG.length]}${n % 4 === 0 ? " (follow up from the review of the last sprint)" : ""}`,
      stage,
      assignee: agent ? ch : n >= 7 && n % 17 === 3 ? nobody : person(who),
      jira_status: stage === "to_plan" ? "To Do" : stage === "ready" ? "Ready" : stage === "building" ? "In Progress" : stage === "in_review" ? "In Review" : "Done",
      status_line: stage === "to_plan" ? "Not started" : stage === "building" ? "Branch pushed yesterday" : stage === "in_review" ? "PR #" + (500 + n) + ", waiting for a review" : stage === "merged" ? "Merged, not deployed" : "Ready to build",
      pr: stage === "in_review" || stage === "merged" ? { number: 500 + n, repo: "acme/web", state: stage === "merged" ? "merged" : "open", review: "none", checks: "passing", url: `https://github.com/acme/web/pull/${500 + n}` } : null,
    });
  });
}

/** The tickets the viewer's page answers with for `view`. */
export function big(view: "mine" | "everyone" = "mine"): CourseData {
  const all = bigItems();
  const mine = all.filter((i) => i.assignee.name === "Dana Ortiz");
  const items = view === "mine" ? mine : all;
  // Every fifth ticket has no plan, and the first three: 24 of the 110 (and 3 of Dana's 7).
  const unplannedAll = all.filter((_, n) => n % 5 === 2 || n <= 2).slice(0, 24).map((i) => i.key);
  const unplanned = unplannedAll.filter((k) => items.some((i) => i.key === k));
  const stuckAll = [
    { key: "ACME-402", kind: "review_waiting", since: ago(60 * 52), reason: "acme/web#902 has waited 2 days for a review since it was opened or marked ready. Dana Ortiz has been asked and has not reviewed." },
    { key: "ACME-409", kind: "checks_red", since: ago(60 * 9), reason: "e2e-checkout on acme/web#909 has been red for 9 hours with no push since." },
    { key: "ACME-430", kind: "needs_input", since: ago(60 * 30), reason: "The run has waited 1 day for an answer on the plan: which carrier table to read." },
    { key: "ACME-455", kind: "review_waiting", since: ago(60 * 80), reason: "acme/web#955 has waited 3 days for a review since it was opened or marked ready. No one has been asked to review it." },
  ];
  const stuck = stuckAll.filter((x) => items.some((i) => i.key === x.key));
  const keys = new Set(items.map((i) => i.key));
  const suggestions: CourseSuggestion[] = [
    { id: "sg_plan", kind: "plan_more", text: `${unplanned.length} tickets have no plan yet`, why: "CoderHelm reads a plan to learn what each ticket changes, so it can order them.", evidence: [], action: { kind: "plan", label: "Plan them", payload: { keys: unplanned } }, keys: unplanned },
  ];
  return {
    board: { id: "b1", name: "Acme Scrum board", kind: "scrum" },
    sprint: { id: "s24", name: "Sprint 24", start: iso(now - 8 * DAY), end: iso(now + 3.5 * DAY) },
    synced_at: ago(2),
    forecast: (() => {
      const f = forecastOf(items, Math.round(items.length * 0.6), stuck.map((x) => x.key));
      // Mine reads the viewer's own past sprints.
      if (view === "mine" && f.pace) Object.assign(f.pace, { yours: true, source: "own_jira" });
      const s24 = { start: iso(now - 8 * DAY), end: iso(now + 3.5 * DAY) };
      f.curve = curveFor(s24, f.done ?? 0, f.total - (f.done ?? 0), (f.pace?.past ?? []).map((p) => p.more));
      return f;
    })(),
    items,
    rules: [],
    waves: [{ label: "Now, in parallel", why: "No shared files, so these run at once", keys: items.slice(0, 6).map((i) => i.key) }],
    suggestions,
    stuck: stuck.filter((x) => keys.has(x.key)),
    unknowns: unplanned.length ? [`${unplanned.length} of ${items.length} ${unplanned.length === 1 ? "has" : "have"} no plan yet, so ${unplanned.length === 1 ? "its" : "their"} order is a guess.`] : [],
    view,
    counts: { mine: mine.length, everyone: all.length },
    sprints: [
      { id: "s24", name: "Sprint 24", tickets: 110, chosen: true, team: true },
      { id: "s31", name: "Platform sprint 9", tickets: 14, chosen: false, team: false },
      { id: "s89", name: "Mobile sprint 12", tickets: 36, chosen: false, team: false },
    ],
    age_seconds: 0,
    unplanned,
    unplanned_count: unplanned.length,
  };
}

export const BOARDS = [
  { id: "b1", name: "Acme Scrum board", kind: "scrum" as const, sprints: [{ id: "s24", name: "Sprint 24", state: "active" }, { id: "s25", name: "Sprint 25", state: "future" }] },
  { id: "b2", name: "Acme Platform flow", kind: "kanban" as const },
];

/** A plan the way the planner wrote it. `ok` is when it waits for a person's OK. */
const plan = (run: string, ticket: string, steps: number, done: number, awaiting: boolean) => ({
  run_id: run,
  ticket,
  status: awaiting ? "needs_input" : "running",
  ready: true,
  awaiting_ok: awaiting ? { question_id: "q1", approve: "Approve the plan and start coding", change: "Change the plan first (say how)" } : null,
  plan: {
    repos: [
      { repo: "acme/web", steps: Array.from({ length: Math.ceil(steps / 2) }, (_, n) => ({ text: n === 0 ? "Add the address picker to `web/checkout/AddressPicker.tsx`" : `Web step ${n + 1}`, done: n < done, test: n === 2, files: [] as string[] })) },
      { repo: "acme/api", steps: Array.from({ length: Math.floor(steps / 2) }, (_, n) => ({ text: n === 0 ? "Read saved addresses in `api/addresses/list.ts`" : `Api step ${n + 1}`, done: n + Math.ceil(steps / 2) < done, test: n === 1, files: [] as string[] })) },
    ],
    files: ["web/checkout/AddressPicker.tsx", "api/addresses/list.ts"],
    tests: ["Test the picker with zero and two saved addresses"],
    done,
    total: steps,
  },
});

export interface Sent {
  method: string;
  path: string;
  body: string;
}

export type CourseState = "scrum" | "kanban" | "big" | "week" | "unread" | "loading" | "error" | "old" | "not_connected" | "app_old" | "no_sprint" | "empty";

export interface CourseOpts {
  /** Suggestion ids whose accept fails with a server message. */
  failAccept?: string[];
  /** With the `week` state: which forecast, and whether the newest fields are sent. */
  week?: Parameters<typeof week>[2];
  /** Fail removing a rule. */
  failRemove?: boolean;
  /** Fail the dismiss (when it is finally sent). */
  failDismiss?: boolean;
  /** The server refuses every new rule with this message. */
  refuseRule?: string;
  /** The server has no give-back route. */
  noGiveBack?: boolean;
  /** An older server: the give takes no start, and there is no route to change it. */
  oldServer?: boolean;
  /** An older server that has no order rules route either. */
  noRules?: boolean;
  /** The give fails with this message (after any rule was added). */
  failGive?: string;
  /** Answer the picker's boards with nothing. */
  noBoards?: boolean;
  /** Every GET /api/navigator query string, in order (the page's view and refresh asks). */
  requests?: string[];
  /** How old the Jira read is, in seconds. */
  age?: number;
  /** A read that asks for refresh=1 fails (a 502). */
  failRefresh?: boolean;
  /** The server fails the read for this view (a 502 with a message). */
  failView?: "mine" | "everyone";
  /** The viewer's Jira account is not linked: Mine is empty until a pick links it. */
  unlinked?: boolean;
/** With `unlinked`: a kept answer made before the link is served until a read asks for a fresh one. */
keptUntilRefresh?: boolean;
  /** With `unlinked`: the account Navigator suggests. */
  suggestion?: { account_id: string; name: string } | null;
  /** More routes of a spec's own, set after these (so they answer first) and before the page opens. */
  before?: (page: Page) => Promise<void>;
  /** Changes each real-sized answer before it is sent. */
  tweak?: (d: CourseData) => void;
  mutate?: (d: CourseData) => void;
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const TO: Record<string, string> = { merged: "merge", on_staging: "reach staging", in_production: "reach production" };

/** Would `subject` waiting for `object` close a circle? Follows what `object` waits for. */
function cycle(rules: Rule[], subject: string, object: string): string[] | null {
  const waits = (k: string) => rules.filter((r) => r.subject_key === k && (r.kind === "start_after" || r.kind === "deploy_after") && r.object_key).map((r) => r.object_key as string);
  const walk = (k: string, path: string[]): string[] | null => {
    if (k === subject) return path;
    for (const n of waits(k)) {
      const p = walk(n, [...path, n]);
      if (p) return p;
    }
    return null;
  };
  return walk(object, [object]);
}

export async function mockCourse(page: Page, state: CourseState = "scrum", sent: Sent[] = [], opts: CourseOpts = {}) {
  await mockNeedSources(page, { plans: "empty", security: "empty" });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou", (route) => json(route, quietForYou()));
  let data = state === "kanban" ? kanban() : scrum();
  if (state === "no_sprint") data = { ...scrum(), sprint: null, items: [], rules: [], waves: [], suggestions: [], stuck: [], unknowns: [], forecast: { total: 0, by_stage: {}, at_risk: [], likely_done: null } };
  if (state === "empty") data = { ...kanban(), items: [], rules: [], waves: [], suggestions: [], stuck: [], forecast: { total: 0, by_stage: {}, at_risk: [], throughput: { done: 0, days: 14 }, wip_age: null, likely_done: null } };
  opts.mutate?.(data);
  let nextRule = 100;
  let linkedNow = false;
  // A kept answer made before the link: served until a fresh read is asked for.
  let keptDropped = false;
  const dismissedIds: string[] = [];

  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/plan", (route) => {
    const run = new URL(route.request().url()).searchParams.get("run");
    if (run === "run_251") return json(route, plan("run_251", "ACME-251", 5, 0, true));
    if (run === "run_241") return json(route, plan("run_241", "ACME-241", 9, 6, false));
    // Held by its order: nothing is planned until it starts.
    if (run === "run_246") return json(route, { ...plan("run_246", "ACME-246", 0, 0, false), status: "awaiting_change", ready: false });
    return json(route, { error: "Not found" }, 404);
  });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/link/jira", (route) =>
    json(route, { code: "K7QF-2MXA-9RTB-HC4D", expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), steps: ["Open any issue in Jira."], atlassian: false }),
  );
  // The viewer's own Jira link (the same API as For you's Change and Not me).
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/foryou/link/jira/"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    sent.push({ method: req.method(), path: p, body: req.postData() ?? "" });
    if (p.endsWith("/search")) {
      const words = (new URL(req.url()).searchParams.get("q") ?? "").toLowerCase();
      const all = [
        { account_id: "acct-dana", name: "Dana Ortiz", email_hint: "d***@acme.example", current: false, reason: "Your email dortiz looks like Dana Ortiz", confident: true },
        { account_id: "acct-dana2", name: "Dana Ortiz-Reyes", email_hint: "d***@acme.example", current: false, reason: "Your GitHub login dana-o looks like Dana Ortiz-Reyes", confident: false },
        { account_id: "acct-lee", name: "Lee Park", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
        { account_id: "acct-sam", name: "Sam Roe", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
        { account_id: "acct-kim", name: "Kim Ito", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
        { account_id: "acct-pat", name: "Pat Jones", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
      ];
      const users = words.length < 2 ? all.slice(0, 5) : all.filter((u) => u.name.toLowerCase().includes(words));
      return json(route, { users });
    }
    if (p.endsWith("/pick")) {
      linkedNow = true;
      const id = JSON.parse(req.postData() || "{}").account_id as string;
      const names: Record<string, string> = { "acct-dana": "Dana Ortiz", "acct-dana2": "Dana Ortiz-Reyes", "acct-lee": "Lee Park", "acct-sam": "Sam Roe", "acct-kim": "Kim Ito", "acct-pat": "Pat Jones" };
      return json(route, { linked: true, account_id: id, name: names[id] ?? "Dana Ortiz", method: "manual", identity: "linked", confirm: null });
    }
    if (p.endsWith("/not-me")) {
      dismissedIds.push(JSON.parse(req.postData() || "{}").account_id);
      return json(route, { ok: true });
    }
    return json(route, { error: "Not mocked" }, 404);
  });
  // What holds a ticket's start, the way the server reads it from the rules.
  const holdsOf = (key: string) =>
    data.items.find((i) => i.key === key)?.waits_on.filter((w) => !w.met && w.holds_start !== false).map((w) => ({ rule_id: w.rule_id, ticket: /^(\S+) to /.exec(w.waits_for ?? "")?.[1] ?? null, waits_for: w.waits_for ?? "", unknown: w.unknown_reason ?? null })) ?? [];
  const dropRules = (ids: string[]) => {
    data.rules = data.rules.filter((r) => !ids.includes(r.id));
    for (const i of data.items) i.waits_on = i.waits_on.filter((w) => !ids.includes(w.rule_id));
  };
  const met = (other: string, condition: string) => {
    const o = data.items.find((i) => i.key === other);
    if (!o) return false;
    if (condition === "merged") return ["merged", "deployed", "done"].includes(o.stage);
    return o.stage === "deployed" || o.stage === "done";
  };
  /** The order changed as the server changes it: `after` in place of what holds the ticket, or nothing. */
  const changeOrder = (key: string, after: { ticket: string; condition?: string } | null): { error?: string; waits: ReturnType<typeof holdsOf>; met: string | null } => {
    const held = holdsOf(key).map((h) => h.rule_id);
    if (after) {
      const path = cycle(data.rules.filter((r) => !held.includes(r.id)), key, after.ticket);
      if (path) return { error: `That would be a cycle: ${[key, ...path].join(" waits for ")}. Remove one of those rules first.`, waits: [], met: null };
    }
    dropRules(held);
    if (after && met(after.ticket, after.condition ?? "merged")) return { waits: [], met: `${after.ticket} has merged already` };
    if (after) {
      const rule: Rule = { id: `r${nextRule++}`, subject_key: key, kind: "start_after", object_key: after.ticket, condition: (after.condition ?? "merged") as Rule["condition"], source: "person", created_by: "Octo Cat", created_at: new Date().toISOString(), evidence: [] };
      data.rules.push(rule);
      const to = `${after.ticket} to ${TO[after.condition ?? "merged"]}`;
      data.items.find((i) => i.key === key)?.waits_on.push({ rule_id: rule.id, text: `Waits on ${to}`, met: false, holds_start: true, waits_for: to, unknown_reason: null });
    }
    return { waits: holdsOf(key), met: null };
  };
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/give", async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      const key = new URL(req.url()).searchParams.get("key") ?? "";
      return json(route, {
        key, title: data.items.find((i) => i.key === key)?.title ?? key, points: 2,
        fit: { band: "good", label: "Good fit", kind: "UI changes", why: ["Small and clear"], missing: [], excluded: null },
        repos: ["acme/web"], repo_source: "label", files: ["web/src/email/receipt.tsx"], criteria: ["The receipt shows the saved address"],
        plan: { available: false, text: "CoderHelm writes its plan from the ticket and the code before any change." }, plan_first_default: false, owner: "you", delegate: "CoderHelm",
        effect: "The ticket stays assigned to you in Jira.",
        ...(opts.oldServer ? {} : { start: { after: true, waits: holdsOf(key) } }),
      });
    }
    sent.push({ method: "POST", path: "/api/foryou/give", body: req.postData() ?? "" });
    const b = JSON.parse(req.postData() || "{}");
    const key = b.key as string;
    let waits = holdsOf(key);
    let metWords: string | null = null;
    if (!opts.oldServer && (b.start_after || b.start_now)) {
      const c = changeOrder(key, b.start_after ?? null);
      if (c.error) return json(route, { error: c.error, code: "rule_cycle" }, 409);
      waits = c.waits;
      metWords = c.met;
    }
    if (opts.failGive) return json(route, { error: opts.failGive }, 409);
    const it = data.items.find((i) => i.key === key);
    if (it) it.assignee = ch;
    const words = waits.map((w) => w.waits_for).join(" and ");
    const then = b.plan_first ? "then plans it by itself and asks for your OK before it codes" : "then starts by itself";
    const message = waits.length ? `CoderHelm has ${key}. It waits for ${words}, ${then}.` : metWords ? `${metWords}, so CoderHelm starts ${key} now. You stay the owner.` : `CoderHelm picked up ${key}. You stay the owner.`;
    return json(route, { state: waits.length ? "waiting" : "starting", ticket: key, message, plan_first: !!b.plan_first, waits, met: metWords }, 202);
  });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/give/start", async (route) => {
    const req = route.request();
    sent.push({ method: "POST", path: "/api/foryou/give/start", body: req.postData() ?? "" });
    if (opts.oldServer) return json(route, { error: "Not found" }, 404);
    const b = JSON.parse(req.postData() || "{}");
    const c = changeOrder(b.key, b.start_after ?? null);
    if (c.error) return json(route, { error: c.error, code: "rule_cycle" }, 409);
    const words = c.waits.map((w) => w.waits_for).join(" and ");
    const message = c.waits.length ? `${b.key} now waits for ${words}. CoderHelm starts it by itself then.` : `CoderHelm starts ${b.key} now.`;
    if (!c.waits.length) {
      const it = data.items.find((i) => i.key === b.key);
      if (it) Object.assign(it, { stage: "building", run: { id: `run_${b.key}`, state: "running", step: 1, steps_total: 5 }, status_line: "CoderHelm is building it" });
    }
    return json(route, { state: c.waits.length ? "waiting" : "starting", ticket: b.key, waits: c.waits, met: c.met, message });
  });

  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/navigator"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    if (m !== "GET") sent.push({ method: m, path: p, body: req.postData() ?? "" });

    if (p === "/api/navigator" && m === "GET") {
      if (state === "loading") await new Promise((r) => setTimeout(r, 60_000));
      if (state === "unread") return json(route, { error: "Jira didn't say which sprint each ticket is in, so Navigator can't tell your sprint from the rest. In Jira, check that the CoderHelm app can read the Sprint field (Apps, CoderHelm), then reload.", code: "jira_failed" }, 502);
      if (state === "error") return json(route, { error: "The board couldn't be read from Jira." }, 502);
      if (state === "old") return json(route, { error: "Not found" }, 404);
      if (state === "not_connected") return json(route, { error: "Jira isn't connected.", code: "jira_not_connected" }, 409);
      if (state === "app_old") return json(route, { error: "The CoderHelm Jira app is too old.", code: "jira_app_old" }, 409);
      const q = new URL(req.url()).searchParams;
      opts.requests?.push(q.toString());
      if (q.get("board") === "b2") return json(route, { ...kanban() });
      if (state === "big" || state === "week") {
        const v = q.get("view") === "everyone" ? "everyone" : "mine";
        if (opts.failRefresh && q.get("refresh") === "1") return json(route, { error: "Jira didn't answer." }, 502);
        if (opts.failView === v) return json(route, { error: "The board couldn't be read from Jira." }, 502);
        const d = { ...(state === "week" ? week(v, now, opts.week) : big(v)), age_seconds: opts.age ?? 0 };
        const asked = q.get("sprint");
        if (asked && asked !== "active" && asked !== "s24") {
          // Another sprint reads only its own tickets, yet the list of sprints is the same.
          const other = d.sprints?.find((x) => x.id === asked);
          d.sprint = { id: asked, name: other?.name ?? asked, start: iso(now - 3 * DAY), end: iso(now + 9 * DAY) };
          d.sprints = d.sprints?.map((x) => ({ ...x, chosen: x.id === asked }));
          d.items = d.items.slice(0, 5);
          d.counts = { mine: 0, everyone: d.items.length };
          if (state === "week") {
            d.items = v === "mine" ? [] : week("everyone", now).items.slice(20, 34);
            d.counts = { mine: 0, everyone: 14 };
            Object.assign(d, { forecast: forecastOf(d.items, d.items.length), stuck: [], suggestions: [], waves: [], unplanned: [], unplanned_count: 0 });
          }
        }
        if (opts.unlinked) {
          if (linkedNow && q.get("refresh") === "1") keptDropped = true;
          const shownLinked = linkedNow && (!opts.keptUntilRefresh || keptDropped);
          d.mine_basis = shownLinked ? "linked" : "none";
          d.mine_suggested = shownLinked || opts.suggestion === undefined ? null : dismissedIds.includes(opts.suggestion?.account_id ?? "") ? null : opts.suggestion;
          if (!shownLinked && v === "mine") {
            d.items = [];
            d.stuck = [];
            d.waves = [];
            d.suggestions = [];
            d.unplanned = [];
            d.unplanned_count = 0;
            d.unknowns = [];
            d.forecast = { ...d.forecast, total: 0, done: 0, likely_done: 0, by_stage: {}, at_risk: [] };
          }
          d.counts = { mine: shownLinked ? 7 : 0, everyone: d.counts?.everyone ?? 110 };
          if (!shownLinked) d.mine_linked_as = null;
        }
        opts.tweak?.(d);
        return json(route, d);
      }
      const d = opts.age ? { ...data, age_seconds: opts.age } : { ...data };
      opts.tweak?.(d);
      return json(route, d);
    }
    if (p === "/api/navigator/boards") return json(route, { boards: opts.noBoards ? [] : BOARDS });
    if (p === "/api/navigator/rules" && m === "POST") {
      const b = JSON.parse(req.postData() || "{}");
      if (opts.noRules) return json(route, { error: "Not found" }, 404);
      if (opts.refuseRule) return json(route, { error: opts.refuseRule, code: "rule_cycle" }, 409);
      if (b.object_key === b.subject_key) return json(route, { error: `${b.subject_key} can't wait for itself.`, code: "rule_invalid" }, 422);
      if (b.object_key && (b.kind === "start_after" || b.kind === "deploy_after")) {
        const path = cycle(data.rules, b.subject_key, b.object_key);
        if (path) return json(route, { error: `That would be a cycle: ${[b.subject_key, ...path].join(" waits for ")}. Remove one of those rules first.`, code: "rule_cycle" }, 409);
      }
      const rule: Rule = { id: `r${nextRule++}`, subject_key: b.subject_key, kind: b.kind, object_key: b.object_key ?? null, condition: b.condition ?? null, source: "person", created_by: "Octo Cat", created_at: new Date().toISOString(), evidence: [], jira: b.kind === "start_after" ? { written: false, note: "Not written to Jira (no permission)" } : null };
      data.rules.push(rule);
      const subj = data.items.find((i) => i.key === b.subject_key);
      if (subj && (b.kind === "start_after" || b.kind === "deploy_after")) {
        const to = `${b.object_key} to ${TO[b.condition] ?? "merge"}`;
        subj.waits_on.push(b.kind === "start_after" ? { rule_id: rule.id, text: `Waits on ${to}`, met: false, holds_start: true, waits_for: to, unknown_reason: null } : { rule_id: rule.id, text: `Merge held until ${b.object_key} is deployed`, met: false, holds_start: false, waits_for: to, unknown_reason: null });
      }
      return json(route, rule, 201);
    }
    const del = p.match(/^\/api\/navigator\/rules\/([^/]+)$/);
    if (del && m === "DELETE") {
      if (opts.failRemove) return json(route, { error: "The rule couldn't be removed from Jira." }, 502);
      data.rules = data.rules.filter((r) => r.id !== del[1]);
      for (const i of data.items) i.waits_on = i.waits_on.filter((w) => w.rule_id !== del[1]);
      return route.fulfill({ status: 204 });
    }
    const sg = p.match(/^\/api\/navigator\/suggestions\/([^/]+)\/(accept|dismiss)$/);
    if (sg && m === "POST") {
      const s = data.suggestions.find((x) => x.id === sg[1]);
      if (sg[2] === "dismiss") {
        if (opts.failDismiss) return json(route, { error: "Nope" }, 500);
        data.suggestions = data.suggestions.filter((x) => x.id !== sg[1]);
        return route.fulfill({ status: 204 });
      }
      if (opts.failAccept?.includes(sg[1])) return json(route, { error: "ACME-245 already has a reviewer, so there is nobody to ask." }, 409);
      if (!s) return json(route, { error: "That suggestion has changed." }, 404);
      data.suggestions = data.suggestions.filter((x) => x.id !== sg[1]);
      data.stuck = data.stuck.filter((x) => x.suggestion_id !== sg[1]);
      let result: AcceptResult = { message: `${s.action.label}: done.` };
      if (s.action.kind === "add_rule" && s.action.payload) {
        const pl = s.action.payload as { subject_key: string; kind: Rule["kind"]; object_key: string; condition: Rule["condition"] };
        const rule: Rule = { id: `r${nextRule++}`, ...pl, source: "coderhelm_suggested", created_by: "Octo Cat", created_at: new Date().toISOString(), evidence: s.evidence };
        data.rules.push(rule);
        data.items.find((i) => i.key === pl.subject_key)?.waits_on.push(hold(rule.id, pl.object_key));
        result = { message: "Rule added. ACME-251 starts after ACME-246 merges.", rule };
      } else if (s.action.kind === "ask_review") result = { message: "Asked Dana in Slack." };
      else if (s.action.kind === "give") result = { message: "ACME-251 is with CoderHelm. You stay the owner." };
      return json(route, result);
    }
    const back = p.match(/^\/api\/navigator\/items\/([^/]+)\/give-back$/);
    if (back && m === "POST") {
      if (opts.noGiveBack) return json(route, { error: "Not found" }, 404);
      const it = data.items.find((i) => i.key === back[1]);
      const waiting = it?.run?.state === "awaiting_change";
      if (it) Object.assign(it, { assignee: person("Priya Raman"), run: null });
      return json(route, { message: waiting ? `Cancelled: CoderHelm won't start ${back[1]}.` : `${back[1]} is back with Priya Raman.` });
    }
    return json(route, { error: `Not mocked: ${m} ${p}` }, 404);
  });
}

export async function openCourse(page: Page, state: CourseState = "scrum", viewport = { width: 1440, height: 900 }, sent: Sent[] = [], opts: CourseOpts = {}, path = "/navigator") {
  await mockCourse(page, state, sent, opts);
  await opts.before?.(page);
  // The data is "2 minutes ago" as of `now`; the page's clock stands there
  // too, so a slow shard that runs the spec long after the worker started
  // reads the same times as a fast one.
  await page.clock.setFixedTime(new Date(now));
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.setViewportSize(viewport);
  await page.goto(path);
}

