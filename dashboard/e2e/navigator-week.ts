import { STAGES, type CourseData, type CourseItem, type CourseSuggestion, type Stage } from "../src/lib/navigator";

// A real-sized sprint for one team: 54 invented tickets with long titles,
// eight people, some stuck, some with no plan, some likely late. Dana Ortiz,
// who looks at the page, holds 7. `now` is the fixture clock.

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
const MIX: [Stage, number][] = [["to_plan", 15], ["ready", 9], ["building", 10], ["in_review", 8], ["merged", 5], ["deployed", 7]];
const JIRA: Record<string, string> = { to_plan: "To Do", ready: "To Do", building: "In Progress", in_review: "In Review", merged: "Done", deployed: "Done" };

function tickets(): CourseItem[] {
  const stages = MIX.flatMap(([s, n]) => Array.from({ length: n }, () => s));
  return stages.map((stage, n) => {
    const key = `ACME-${400 + n}`;
    const pr = 900 + n;
    const ch = n % 9 === 4;
    const nobody = !ch && stage === "to_plan" && n % 4 === 2;
    const dana = [1, 9, 17, 27, 35, 41, 47].includes(n);
    return {
      key,
      title: `${TITLES[(n * 7) % TITLES.length]}${["", ", for annual plans", ", in the warehouse app"][Math.floor(n / 18)]}`,
      url: `https://acme.atlassian.net/browse/${key}`,
      jira_status: JIRA[stage],
      stage,
      assignee: dana ? { kind: "person" as const, name: PEOPLE[0] } : ch ? { kind: "coderhelm" as const, name: null } : nobody ? { kind: "nobody" as const, name: null } : { kind: "person" as const, name: PEOPLE[1 + (n % 7)] },
      run: ch && stage === "building" ? { id: `run_${n}`, state: "running", step: 3, steps_total: 7 } : null,
      pr: ["in_review", "merged", "deployed"].includes(stage) ? { number: pr, repo: "acme/web", state: stage === "in_review" ? "open" : "merged", review: "no review yet", checks: "checks green", url: `https://github.com/acme/web/pull/${pr}` } : null,
      deploy: stage === "deployed" ? { production: "deployed" } : null,
      waits_on: n === 16 ? [{ rule_id: "r1", text: "Starts after ACME-426 merges", met: false }] : n === 18 ? [{ rule_id: "r2", text: "Starts after ACME-416 merges", met: false }] : [],
      status_line: stage === "building" ? (ch ? "Writing tests, 3 of 7 steps" : "Branch pushed yesterday") : stage === "in_review" ? `PR #${pr}, waiting for a review` : stage === "merged" ? "Merged, not deployed yet" : stage === "deployed" ? "In production" : stage === "ready" ? "Ready to build" : "Not started",
      touches: n % 13 === 5 ? ["Checkout journey", "Orders API"] : null,
    };
  });
}

/** `forecast`: at risk (the default), on track, or too little history to say. */
export function week(view: "mine" | "everyone", now: number, opts: { forecast?: "risk" | "ok" | "early"; fields?: boolean } = {}): CourseData {
  const all = tickets();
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
  const late = all.filter((i, n) => (i.stage === "to_plan" || i.stage === "ready") && n % 3 === 1).map((i) => i.key).filter((k) => has.has(k));
  const mode = opts.forecast ?? "risk";
  const at_risk = mode === "risk" ? late : [];
  const suggestions: CourseSuggestion[] = [
    { id: "sg-review", kind: "unblock", text: "Ask Priya to review PR #935", why: "Priya changed these files most lately and has no reviews waiting.", evidence: [{ text: "Priya reviewed the last 3 changes to this file", repo: "acme/web", path: "web/src/address/autocomplete.ts" }], action: { kind: "ask_review", label: "Ask Priya to review" }, keys: ["ACME-436"] },
    { id: "sg-fix", kind: "stuck", text: "Let CoderHelm fix the failing check", why: "The same check was fixed the same way twice this month.", evidence: [], action: { kind: "fix", label: "Ask CoderHelm to fix it" }, keys: ["ACME-438"] },
    { id: "sg-give", kind: "give_to_coderhelm", text: "Give ACME-417 to CoderHelm", why: "Small and clear: its plan is written and the same files changed cleanly in 3 earlier runs.", evidence: [{ text: "Changes the saved carts list only", repo: "acme/web", path: "web/src/carts/list.tsx" }], action: { kind: "give", label: "Give it" }, keys: ["ACME-417"] },
    { id: "sg-order", kind: "order", text: "Start ACME-420 after ACME-416 merges", why: "ACME-420 reads the column that ACME-416 renames.", evidence: [{ text: "ACME-416 renames orders.window", repo: "acme/api", path: "db/migrations/0061_orders.sql" }], action: { kind: "add_rule", label: "Add the rule" }, keys: ["ACME-420", "ACME-416"] },
  ];
  return {
    board: { id: "b1", name: "Acme web board", kind: "scrum" },
    sprint: { id: "s24", name: "Sprint 24", start: iso(now - 8 * DAY), end: iso(now + 3.5 * DAY) },
    synced_at: ago(0.04),
    forecast: {
      total: items.length,
      done: items.filter((i) => i.stage === "merged" || i.stage === "deployed").length,
      by_stage: by,
      likely_done: mode === "early" ? null : items.length - at_risk.length,
      at_risk: at_risk.map((key) => ({ key, reason: "Not started, and low in the order." })),
      days_left: 4,
      pace: mode === "early" ? { state: "thin" } : { state: "ok", per_day: 4.1, sprints: 3, finished: 123 },
      basis: mode === "early" ? "Not enough history to forecast yet: it needs at least two finished sprints." : "From the last 3 sprints: about 4.1 tickets closed a working day.",
      ...(opts.fields === false ? {} : { range: mode === "risk" && view === "everyone" ? { low: 42, high: 49 } : null, added: view === "everyone" ? { tickets: 6, points: 11, keys: ["ACME-403", "ACME-408", "ACME-415", "ACME-424", "ACME-431", "ACME-440"] } : null }),
    },
    items,
    rules: [],
    waves: [
      { label: "Now, in parallel", why: "No shared files, so these run at once", keys: ["ACME-424", "ACME-426", "ACME-417", "ACME-404", "ACME-415", "ACME-423"] },
      { label: "After ACME-426 merges", why: "Its plan reads the rates table that ACME-426 fills", keys: ["ACME-416"] },
      { label: "After ACME-416 merges", why: "The reporting view reads the renamed column", keys: ["ACME-418", "ACME-420"] },
    ].map((w) => ({ ...w, keys: w.keys.filter((k) => has.has(k)) })).filter((w) => w.keys.length),
    suggestions: suggestions.filter((s) => s.keys.every((k) => has.has(k))),
    stuck: [
      { key: "ACME-436", kind: "review_waiting", since: ago(74), reason: "acme/web#936 has waited 3 days for a review since it was opened. No one has been asked to review it.", suggestion_id: "sg-review" },
      { key: "ACME-438", kind: "checks_red", since: ago(9), reason: "e2e-checkout on acme/web#938 has been red for 9 hours with no push since." },
      { key: "ACME-431", kind: "needs_input", since: ago(30), reason: "The run has waited 1 day for an answer on the plan: which carrier table to read." },
      { key: "ACME-435", kind: "review_waiting", since: ago(50), reason: "acme/web#935 has waited 2 days for a review since it was opened. Priya Raman has been asked and has not reviewed." },
    ].filter((s) => has.has(s.key)),
    unknowns: ["Deploy state is unknown for acme/api: connect deployments to hold deploys in order there."],
    view,
    counts: { mine: 7, everyone: 54 },
    sprints: [
      { id: "s24", name: "Sprint 24", tickets: 54, chosen: true, team: true },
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
