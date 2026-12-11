import { sprintDays } from "../src/lib/navigator-plan";
import { STAGES, type CourseData, type CourseItem, type CourseSuggestion, type Stage } from "../src/lib/navigator";

// A real-sized sprint for one team: 48 invented tickets with long titles,
// eight people, some stuck, some with no plan, some likely late. Dana Ortiz,
// who looks at the page, holds 8. `now` is the fixture clock.

const DAY = 86_400_000;
const PEOPLE = ["Dana Ortiz", "Marco Diaz", "Priya Raman", "Tomas Lindqvist", "Ayesha Rahman-Whitfield", "Jun Park", "Keiko Tanaka-Montgomery", "Samir Haddad"];
const TITLES = [
  "Show delivery windows at checkout, with the saved address and the carrier's cut-off for same-day orders",
  "Retry the nightly export when the queue is full and report which tenant it skipped",
  "Cache the shipping rates per postcode and clear them when a carrier changes its table",
  "Rename the orders table columns without breaking the reporting views that read them",
  "Stop the receipt email from repeating the billing address on every line of a long order",
  "Move the address autocomplete behind the new gateway and keep the old route for one release",
  "Add a health check to the export worker",
  "Fix the date picker on small screens",
  "Split invoice PDFs by billing period",
  "Show gift card balance on the order page",
  "Round tax per line instead of per invoice",
  "Paginate the orders export",
  "Store stock counts as whole numbers",
  "Add an empty state to the saved carts list",
  "Rotate the payment provider signing keys",
  "Show proration when a plan changes",
  "Let support staff resend a receipt from the order page, and record who sent it and when",
  "Log which carrier answered each rate request",
];
const MIX: [Stage, number][] = [["to_plan", 15], ["ready", 9], ["building", 10], ["in_review", 8], ["merged", 4], ["deployed", 2]];
const JIRA: Record<string, string> = { to_plan: "To Do", ready: "To Do", building: "In Progress", in_review: "In Review", merged: "Done", deployed: "Done" };

function tickets(): CourseItem[] {
  const stages = MIX.flatMap(([s, n]) => Array.from({ length: n }, () => s));
  return stages.map((stage, n) => {
    const key = `ACME-${400 + n}`;
    const pr = 900 + n;
    const ch = n % 9 === 4;
    const nobody = !ch && stage === "to_plan" && n % 4 === 2;
    const dana = [1, 9, 17, 27, 35, 41, 44, 47].includes(n);
    return {
      key,
      title: `${TITLES[(n * 7) % TITLES.length]}${["", ", for annual plans", ", in the warehouse app"][Math.floor(n / 18)]}`,
      url: `https://acme.atlassian.net/browse/${key}`,
      jira_status: JIRA[stage],
      stage,
      assignee: dana ? { kind: "person" as const, name: PEOPLE[0] } : ch ? { kind: "coderhelm" as const, name: null } : nobody ? { kind: "nobody" as const, name: null } : { kind: "person" as const, name: PEOPLE[1 + (n % 7)] },
      run: ch && stage === "building" ? { id: `run_${n}`, state: "running", step: 3, steps_total: 7 } : null,
      pr: ["in_review", "merged", "deployed"].includes(stage) ? { number: pr, repo: "acme/web", state: stage === "in_review" ? "open" : "merged", review: "none", checks: "passing", url: `https://github.com/acme/web/pull/${pr}` } : null,
      deploy: stage === "deployed" ? { production: { state: "deployed" as const, reason: null } } : null,
      waits_on: n === 16 ? [{ rule_id: "r1", text: "Waits on ACME-426 to merge", met: false, holds_start: true, waits_for: "ACME-426 to merge", unknown_reason: null }] : n === 18 ? [{ rule_id: "r2", text: "Waits on ACME-416 to merge", met: false, holds_start: true, waits_for: "ACME-416 to merge", unknown_reason: null }] : [],
      status_line: stage === "building" ? (ch ? "Writing tests, 3 of 7 steps" : "Branch pushed yesterday") : stage === "in_review" ? `PR #${pr}, waiting for a review` : stage === "merged" ? "Merged, not deployed yet" : stage === "deployed" ? "In production" : stage === "ready" ? "Ready to build" : "Not started",
      touches: n % 13 === 5 ? ["Checkout journey", "Orders API"] : null,
    };
  });
}

/** The forecast the server makes of what each past sprint (newest first) went on to finish, with its words. */
export function fromHere(done: number, open: number, more: number[], yours = false) {
  const capped = more.map((n) => Math.min(n, open));
  const [least, most] = [Math.min(...more), Math.max(...more)];
  const span = least === most ? `${most} more each time` : `${least} to ${most} more`;
  // As course_pace: "at least" is what all but the fewest reached, from three sprints on.
  const k = more.length >= 3 ? 1 : 0;
  const sorted = [...capped].sort((a, b) => a - b);
  return {
    likely_done: done + Math.round(capped.reduce((a, b) => a + b, 0) / capped.length),
    range: { low: done + Math.min(...capped), high: done + Math.max(...capped) },
    pace: {
      state: "ok" as const,
      source: (yours ? "own_jira" : "team") as "own_jira" | "team",
      sprints: more.length,
      finished: 123,
      yours,
      past: more.map((n, i) => ({ name: `Sprint ${23 - i}`, more: n })),
      at_least: open ? { done: done + sorted[k], sprints: more.length - k, of: more.length } : null,
      all_in: open ? capped.filter((n) => n >= open).length : null,
      open,
      halves: null as { second: number; all: number; mostly_second: boolean } | null,
    },
    basis: open === 0 ? "Every ticket is done." : `${done} done and ${open} still open. At this point in ${yours ? "your" : "its"} last ${more.length} sprints ${yours ? "you" : "the team"} went on to finish ${span}. Tickets that joined a sprint later aren't counted.`,
  };
}

/** The working days of a sprint as the server counts them: the start (UTC midnight, in seconds) of each weekday. */
export function workingDays(startIso: string, endIso: string): number[] {
  const a = new Date(startIso);
  const b = new Date(endIso);
  const out: number[] = [];
  const last = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  for (let d = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()); d <= last; d += DAY) {
    const counts = d < last || b.getUTCHours() >= 12;
    const wd = new Date(d).getUTCDay();
    if (counts && wd !== 0 && wd !== 6) out.push(d / 1000);
  }
  return out;
}

/**
 * The server's day by day curve, from what each past sprint (newest first) finished on each working day from today on
 * (`daily[s][j]`: day today + j), and the tickets done by the end of each day so far. Its `more` is what `fromHere` takes.
 */
export function curveOf(days: number[], today: number, doneBy: number[], open: number, daily: number[][]) {
  const done = doneBy[today];
  const n = daily.length;
  const likely: number[] = [];
  const low: number[] = [];
  const high: number[] = [];
  for (let j = 0; j < days.length - today; j++) {
    const each = daily.map((d) => Math.min(open, d.slice(0, j + 1).reduce((a, b) => a + b, 0))).sort((a, b) => a - b);
    const mean = Math.round(each.reduce((a, b) => a + b, 0) / n);
    likely.push(done + mean);
    low.push(done + each[0]);
    high.push(done + each[n - 1]);
  }
  return { curve: { days, today, done: doneBy.slice(0, today + 1), likely, low, high }, more: daily.map((d) => d.reduce((a, b) => a + b, 0)) };
}

/** `forecast`: at risk (the default), on track, or too little history to say. */
export function week(view: "mine" | "everyone", now: number, opts: { forecast?: "risk" | "ok" | "early" | "undone"; fields?: boolean } = {}): CourseData {
  const mode = opts.forecast ?? "risk";
  // On track: the same sprint near its end, with only the last tickets open.
  const ended = (i: CourseItem, n: number): CourseItem => (mode === "ok" && n < 34 && n !== 31 ? { ...i, stage: "deployed", jira_status: "Done", run: null, waits_on: [], status_line: "In production" } : i);
  const all = tickets().map(ended);
  // "undone": the sprint's finished tickets weren't read from Jira yet.
  if (mode === "undone") all.splice(0, all.length, ...all.filter((i) => i.stage !== "merged" && i.stage !== "deployed"));
  const items = view === "mine" ? all.filter((i) => i.assignee.name === PEOPLE[0]) : all;
  const has = new Set(items.map((i) => i.key));
  const iso = (ms: number) => new Date(ms).toISOString();
  const ago = (hours: number) => iso(now - hours * 3_600_000);
  const by: Partial<Record<Stage, number>> = {};
  for (const s of STAGES) {
    const n = items.filter((i) => i.stage === s.key).length;
    if (n) by[s.key] = n;
  }
  const unplanned = all.filter((i, n) => i.stage === "to_plan" && n !== 4 && n !== 13 && n !== 11).map((i) => i.key).filter((k) => has.has(k));
  // The server's own sum (course_pace): done + the average of what each past
  // sprint went on to finish from this point, no more than what is open now.
  const finished = (i: CourseItem) => i.stage === "merged" || i.stage === "deployed";
  const sprint = { id: "s24", name: "Sprint 24", start: iso(now - 8 * DAY), end: iso(now + 3.5 * DAY) };
  const days = sprintDays({ sprint, forecast: { total: 0, by_stage: {}, at_risk: [] } }, now)!;
  const open = items.filter((i) => !finished(i));
  const done = items.length - open.length;
  // Each past sprint's finishes from here, most of them in its last days, and this one's done tickets spread over its days so far.
  const wd = workingDays(sprint.start, sprint.end);
  const today = wd.filter((d) => d * 1000 + DAY <= now).length;
  const left = wd.length - today;
  const daily = (view === "mine" ? [2, 2, 3, 1, 2, 2] : [13, 12, 10, 14, 12, 11]).map((m) => {
    const a = Array<number>(left).fill(0);
    for (let u = 0; u < m; u++) a[left - 1 - (u % Math.min(left, 3))] += 1;
    return a;
  });
  const doneBy = Array.from({ length: today + 1 }, (_, d) => (d === today ? done : Math.round((done * (d + 1)) / (today + 2))));
  const c = curveOf(wd, today, doneBy, open.length, daily);
  const f = fromHere(done, open.length, c.more, view === "mine");
  const none = mode === "early" || mode === "undone";
  const rank: Partial<Record<Stage, number>> = { to_plan: 0, ready: 0, building: 1, in_review: 2 };
  const at_risk = none ? [] : [...open].reverse().sort((a, b) => rank[a.stage]! - rank[b.stage]!).slice(0, items.length - f.likely_done);
  const suggestions: CourseSuggestion[] = [
    { id: "sg-review", kind: "unblock", text: "Ask Priya to review PR #935", why: "Priya changed these files most lately and has no reviews waiting.", evidence: [{ text: "Priya reviewed the last 3 changes to this file", repo: "acme/web", path: "web/src/address/autocomplete.ts" }], action: { kind: "ask_review", label: "Ask Priya to review" }, keys: ["ACME-436"] },
    { id: "sg-fix", kind: "stuck", text: "Let CoderHelm fix the failing check", why: "The same check was fixed the same way twice this month.", evidence: [], action: { kind: "fix", label: "Ask CoderHelm to fix it" }, keys: ["ACME-438"] },
    { id: "sg-give", kind: "give_to_coderhelm", text: "Give ACME-417 to CoderHelm", why: "Small and clear: its plan is written and the same files changed cleanly in 3 earlier runs.", evidence: [{ text: "Changes the saved carts list only", repo: "acme/web", path: "web/src/carts/list.tsx" }], action: { kind: "give", label: "Give to CoderHelm" }, keys: ["ACME-417"] },
    { id: "sg-order", kind: "order", text: "Start ACME-420 after ACME-416 merges", why: "ACME-420 reads the column that ACME-416 renames.", evidence: [{ text: "ACME-416 renames orders.window", repo: "acme/api", path: "db/migrations/0061_orders.sql" }], action: { kind: "add_rule", label: "Add the rule" }, keys: ["ACME-420", "ACME-416"] },
  ];
  return {
    board: { id: "b1", name: "Acme web board", kind: "scrum" },
    sprint,
    synced_at: ago(0.04),
    forecast: {
      total: items.length,
      done: mode === "undone" ? null : done,
      done_read: mode !== "undone",
      workdays_left: days.left,
      workdays_total: days.total,
      by_stage: by,
      likely_done: none ? null : f.likely_done,
      at_risk: at_risk.map((i) => ({ key: i.key, reason: rank[i.stage] ? "In progress, but more is open than usually finishes from here." : "Not started, and low in the order." })),
      days_left: 4,
      pace: none ? { state: "thin" } : f.pace,
      curve: mode === "undone" ? null : none ? { ...c.curve, likely: null, low: null, high: null } : c.curve,
      basis: mode === "undone" ? "Done tickets aren't counted yet, so there is no forecast." : mode === "early" ? "Not enough history to forecast yet: it needs at least two finished sprints about as long as this one." : f.basis,
      ...(opts.fields === false ? {} : { range: none ? null : f.range, added: view === "everyone" ? { tickets: 6, points: 11, keys: ["ACME-403", "ACME-408", "ACME-415", "ACME-424", "ACME-431", "ACME-440"] } : null }),
    },
    items,
    rules: [],
    waves: [
      { label: "Now, in parallel", why: "No shared files, so these run at once", keys: ["ACME-424", "ACME-426", "ACME-417", "ACME-404", "ACME-415", "ACME-423"] },
      { label: "After ACME-426 merges", why: "Its plan reads the rates table that ACME-426 fills", keys: ["ACME-416"] },
      { label: "After ACME-416 merges", why: "The reporting view reads the renamed column", keys: ["ACME-418", "ACME-420"] },
    ].map((w) => ({ ...w, keys: w.keys.filter((k) => has.has(k)) })).filter((w) => w.keys.length && mode !== "ok"),
    suggestions: suggestions.filter((s) => s.keys.every((k) => open.some((i) => i.key === k))),
    stuck: [
      { key: "ACME-436", kind: "review_waiting", since: ago(74), reason: "acme/web#936 has waited 3 days for a review since it was opened. No one has been asked to review it.", suggestion_id: "sg-review" },
      { key: "ACME-438", kind: "checks_red", since: ago(9), reason: "e2e-checkout on acme/web#938 has been red for 9 hours with no push since." },
      { key: "ACME-431", kind: "needs_input", since: ago(30), reason: "The run has waited 1 day for an answer on the plan: which carrier table to read." },
      { key: "ACME-435", kind: "review_waiting", since: ago(50), reason: "acme/web#935 has waited 2 days for a review since it was opened. Priya Raman has been asked and has not reviewed." },
    ].filter((s) => has.has(s.key)),
    unknowns: ["Deploy state is unknown for acme/api: connect deployments to hold deploys in order there."],
    view,
    counts: mode === "undone" ? { mine: 6, everyone: 42 } : { mine: 8, everyone: 48 },
    sprints: [
      { id: "s24", name: "Sprint 24", tickets: 48, chosen: true, team: true },
      { id: "s31", name: "Platform sprint 9", tickets: 14, chosen: false, team: false },
      { id: "s89", name: "Mobile sprint 12, with the warehouse scanner pilot", tickets: 31, chosen: false, team: false },
    ],
    age_seconds: 0,
    unplanned,
    unplanned_count: unplanned.length,
    mine_basis: "linked",
    mine_linked_as: { account_id: "a1", name: "Dana Ortiz" },
  };
}
