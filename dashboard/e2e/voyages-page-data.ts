import type { Page, Route } from "@playwright/test";
import type {
  Decision,
  Event,
  Item,
  ItemDetail,
  Milestone,
  PlanToApprove,
  ReplanView,
  Voyage,
} from "../src/lib/voyages";

// One voyage, mocked: the invented team fernway building "Saved addresses at
// checkout" in fernway/checkout-web and fernway/stock-reservations-api, owned by Dana Ortiz, with Sam Lee taking
// items by hand and Jira project FWY. The data matches the mockups
// (09 the voyage page, 10 an item's panel, 11 its settings, 14 approve a plan,
// 16 a stuck item's replan). Times are New York's: the specs set that zone.

export const VOYAGE_ID = "v_addr";
const at = (day: number, hm: string) => `2026-12-${String(day).padStart(2, "0")}T${hm}:00-05:00`;

const CLOUD = { kind: "cloud", label: "CoderHelm cloud" };
const MAC = { kind: "machine", label: "Dana's MacBook", presence: "online", user: "u_dana" };
const SAM = { kind: "person", label: "Sam Lee", user: "u_sam" };

function item(n: string, key: string, title: string, over: Partial<Item>): Item {
  const [m] = n.split(".");
  return { id: `t${key.split("-")[1]}`, key, n, milestone_id: `m${m}`, title, repo: "fernway/checkout-web", state: "not_started", ...over };
}

export const ITEMS: Item[] = [
  item("1.1", "FWY-512", "Add the saved_addresses table and model", { repo: "fernway/stock-reservations-api", state: "merged", runner: CLOUD, status_line: "PR merged", pr_number: 838 }),
  item("1.2", "FWY-513", "Addresses API: list, add, edit, remove", { repo: "fernway/stock-reservations-api", state: "merged", runner: MAC, status_line: "PR merged", pr_number: 840 }),
  item("1.3", "FWY-514", "Check new addresses with the geocoder client", { repo: "fernway/stock-reservations-api", state: "merged", runner: CLOUD, status_line: "PR merged", pr_number: 841 }),
  item("2.1", "FWY-515", "Address picker on the shipping step", { state: "merged", runner: MAC, status_line: "PR merged", pr_number: 843 }),
  item("2.2", "FWY-516", "Save a new address from checkout", { state: "merged", runner: CLOUD, status_line: "PR merged", pr_number: 844 }),
  item("2.3", "FWY-517", "Preselect the default address", {
    state: "running", runner: MAC, run_where: "assignee", assignee: "Dana Ortiz", assignee_id: "u_dana", status_line: "Task 2 of 4 · 38 min", run_id: "run_517", size: "small",
    ticket: { key: "FWY-517", tracker: "jira", url: "https://fernway.atlassian.net/browse/FWY-517" },
    done_when: [
      { text: "Signed-in shoppers land on the shipping step with their default chosen", met: true, source: "spec §3.2" },
      { text: "No default: nothing is chosen, the form shows", met: true },
      { text: "Changing the choice quotes again (FWY-518 does the quote)" },
      { text: "Guests see the form as today" },
    ],
    depends_on: [{ item: "t515" }],
  }),
  item("2.4", "FWY-518", "Quote shipping and tax again when the address changes", {
    state: "stuck", runner: CLOUD, status_line: "26 h without progress", run_id: "run_518", failed_checks: 3, size: "medium",
    done_when: [{ text: "Changing the address quotes shipping and tax again", met: false }, { text: "The quote shows before the shopper pays" }],
    depends_on: [{ item: "t515" }],
  }),
  item("3.1", "FWY-519", "Addresses page in account settings", { state: "merged", runner: SAM, status_line: "PR merged", pr_number: 845 }),
  item("3.2", "FWY-520", "Edit and remove an address, with undo", { state: "merged", runner: MAC, status_line: "PR merged", pr_number: 846 }),
  item("3.3", "FWY-521", "Copy addresses from past orders", { repo: "fernway/stock-reservations-api", state: "needs_answer", runner: CLOUD, status_line: "Waiting for Dana", open_questions: ["q_back"] }),
  item("3.4", "FWY-522", "End-to-end: check out with a saved address", { state: "waiting", runner: CLOUD, depends_on: [{ item: "t517" }, { item: "t518" }] }),
  item("3.5", "FWY-523", "Help article for saved addresses", { repo: "docs", state: "not_started", runner: SAM, run_where: "person", assignee: "Sam Lee", assignee_id: "u_sam", depends_on: [{ item: "t522" }],
    done_when: [{ text: "The help center has an article on saving, editing and the default address" }] }),
];

export const MILESTONES: Milestone[] = [
  { id: "m1", n: 1, title: "Store saved addresses", state: "checked", done_at: at(9, "15:10"), end_check: { kind: "requests_staging", detail: "requests suite on staging", status: "passed" } },
  { id: "m2", n: 2, title: "Pick an address at checkout", state: "plan_approved", approved_by: "Dana Ortiz", end_check: { kind: "e2e_preview", detail: "the checkout e2e suite on the preview", status: "not_run" } },
  { id: "m3", n: 3, title: "Manage addresses in the account", state: "plan_approved", approved_by: "Dana Ortiz", end_check: { kind: "e2e_preview", detail: "the account e2e suite, then the help article", status: "not_run" } },
];

export const SINCE: Event[] = [
  { at: at(14, "16:52"), kind: "merged", item_id: "t520", title: "FWY-520 merged", detail: "Edit and remove an address, with undo · PR #846", runner: MAC },
  { at: at(15, "09:12"), kind: "started", item_id: "t517", title: "FWY-517 started", detail: "Preselect the default address · task 2 of 4", runner: MAC },
  { at: at(15, "08:40"), kind: "stuck", item_id: "t518", title: "FWY-518 marked stuck", detail: "3rd failed check on a test it doesn’t touch", runner: CLOUD },
  { at: at(15, "08:05"), kind: "spec_updated", title: "Spec updated by Dana", detail: "1 new requirement: international postcodes. CoderHelm proposes 1 new item; it waits for your OK.", runner: { kind: "person", label: "Dana Ortiz", user: "u_dana" } },
  { at: at(15, "08:41"), kind: "forecast_moved", title: "Forecast moved 1 day later", detail: "Was Monday 21 December. FWY-518 is on the longest chain." },
];

export const DECISIONS: Decision[] = [
  { id: "d9", at: at(12, "11:20"), by: "u_dana", by_name: "Dana Ortiz", kind: "order_rule", text: "FWY-522 starts after FWY-517 and FWY-518 merge.", affects: ["t522"] },
  { id: "d8", at: at(11, "14:02"), by: "u_sam", by_name: "Sam Lee", kind: "answer", text: "Keep the old one-off address form for guests.", affects: ["t517"] },
  { id: "d7", at: at(10, "16:45"), by: "coderhelm", by_name: "CoderHelm", kind: "split", approved_by: "Dana", text: "Split FWY-515 in two: the re-quote became FWY-518. Its plan passed 600 lines.", affects: ["t515", "t518"] },
  { id: "d6", at: at(10, "10:05"), by: "u_dana", by_name: "Dana Ortiz", kind: "answer", text: "A saved address belongs to one shopper, not a household.", affects: ["t512"] },
  { id: "d5", at: at(9, "17:30"), by: "u_dana", by_name: "Dana Ortiz", kind: "approval", text: "Approved the plan for milestone 2: one yes for its 4 items.", affects: ["t515", "t516", "t517", "t518"] },
  { id: "d4", at: at(8, "12:00"), by: "u_dana", by_name: "Dana Ortiz", kind: "setting", text: "At most 3 items at once, cloud and laptops together." },
  { id: "d3", at: at(7, "15:12"), by: "u_dana", by_name: "Dana Ortiz", kind: "tracker", text: "Mirror the voyage to Jira epic FWY-511." },
  { id: "d2", at: at(7, "15:05"), by: "u_dana", by_name: "Dana Ortiz", kind: "scope", text: "Leave out shipping to more than one address per order." },
  { id: "d1", at: at(7, "14:58"), by: "u_dana", by_name: "Dana Ortiz", kind: "answer", text: "Geocode new addresses with the existing geocoder client, not a new service.", affects: ["t514"] },
];

// The burn-up: merged by working day so far, then the likely path and its
// 1 in 10 to 9 in 10 band. 24 to 27 December are quiet days, so they are not on it.
const PAST: [string, number][] = [["07", 0], ["08", 1], ["09", 3], ["10", 3], ["11", 5], ["14", 6], ["15", 7]];
const AHEAD: [string, number, number, number][] = [
  ["16", 8, 7.4, 9], ["17", 9, 7.8, 10.6], ["18", 10, 8.3, 12], ["21", 11, 8.8, 12], ["22", 12, 9.4, 12],
  ["23", 12, 10, 12], ["28", 12, 10.8, 12], ["29", 12, 11.4, 12], ["30", 12, 12, 12],
];
export const CURVE = [
  ...PAST.map(([d, merged], i) => ({ date: `2026-12-${d}`, merged, ...(i === PAST.length - 1 ? { likely: merged, low: merged, high: merged } : {}) })),
  ...AHEAD.map(([d, likely, low, high]) => ({ date: `2026-12-${d}`, likely, low, high })),
];

export function voyage(over: Partial<Voyage> = {}): Voyage {
  return {
    id: VOYAGE_ID,
    title: "Saved addresses at checkout",
    goal: "Signed-in shoppers keep addresses and pick one at checkout.",
    owner: "u_dana",
    owner_name: "Dana Ortiz",
    state: "running",
    health: "on_track",
    created_at: at(4, "10:00"),
    started_at: at(7, "15:15"),
    repos: ["fernway/checkout-web", "fernway/stock-reservations-api"],
    tokens: 2_100_000,
    laptop_tokens: 640_000,
    can: ["edit", "autorun", "abandon"],
    decision_count: 9,
    settings: {
      auto_run: true, run_where: "assignee", parallel: 3, plan_approval: "milestone_first", stop_between_milestones: true,
      token_budget: 4_000_000, count_laptop_tokens: false, pr_mode: "per_item", on_conflict: "split", on_deleted: "remove_and_tell",
      digest_hour: 9, digest_to: [], weekly: true, slack_channel: "#checkout-build", fail_checks: 3, fail_runs: 2,
      tracker: { jira: true, jira_project: "FWY", jira_epic: "FWY-511" },
    },
    forecast: {
      basis: "voyage",
      basis_text: "from this voyage’s own pace: 7 items in 6 working days.",
      quiet_text: "24 to 31 December count as quiet days.",
      likely: "2026-12-22",
      p80: "2026-12-30",
      merged: 7,
      total: 12,
      working_day: 6,
      moved: "1 day later: FWY-518 is on the longest chain",
      counts: { merged: 7, running: 1, stuck: 1, needs_answer: 1, waiting: 1, not_started: 1, dropped: 0 },
      likely_to_slip: { item_id: "t518", item_key: "FWY-518", title: "Quote shipping and tax again", why: "on the longest chain; its checks failed 3 times on a test it doesn’t touch." },
      curve: CURVE,
    },
    needs_you: [
      {
        kind: "question", item_id: "t521", item_key: "FWY-521", item_title: "Copy addresses from past orders", question_id: "q_back", when: "asked 5 h ago", waits_on: "Dana Ortiz",
        title: "How far back should addresses be copied?",
        text: "The spec says “recent orders”, the research PDF says “all”. If nobody answers by Wed 16 Dec 10:00, CoderHelm takes the last 12 months.",
        actions: [{ id: "months_12", label: "The last 12 months" }, { id: "all", label: "All orders" }],
      },
      {
        kind: "stuck", item_id: "t518", item_key: "FWY-518", item_title: "Quote shipping and tax again", when: "stuck 26 h in the cloud",
        title: "Checks fail on `cart_totals.spec.ts`, a test this change doesn’t touch",
        text: "It failed on main twice this week too. CoderHelm reran it 3 times. 2 items wait on this one.",
        actions: [{ id: "fix", label: "Mark the test flaky and go on" }, { id: "person", label: "Give it to Sam" }, { id: "open_run", label: "Open the run" }],
      },
    ],
    lanes: [
      { runner: CLOUD, capacity: "1 of 3 slots", now: ["t518"], next: ["t521", "t522"] },
      { runner: MAC, capacity: "1 of 1 · online", now: ["t517"], next: [] },
      { runner: SAM, capacity: "by hand", now: [], next: ["t523"], free_note: "Free. Nothing is ready for this lane." },
    ],
    since_yesterday: SINCE,
    milestones: MILESTONES,
    items: ITEMS,
    scope: { at_start: 11, now: 12, changes: ["+1 split on 10 Dec.", "1 proposed from the spec update, waiting for your OK."], proposal_waiting: true },
    sync: { status: "in_sync", mode: "two_way", children: 12, last_synced_at: ago(3), parent_key: "FWY-511", parent_url: "https://fernway.atlassian.net/browse/FWY-511", epic_title: "Saved addresses at checkout", last_change: "Last change from Jira 12 min ago: Sam moved FWY-523 to Sprint 49." },
    recent_decisions: [DECISIONS[3], DECISIONS[2], DECISIONS[1], DECISIONS[0]],
    sources: [
      { id: "s1", kind: "markdown", name: "saved-addresses-spec.md", status: "read", added_at: at(4, "10:02"), added_by: "Dana Ortiz", requirements: 9, version: 2 },
      { id: "s2", kind: "pdf", name: "address-research.pdf", status: "read", added_at: at(4, "10:03"), added_by: "Dana Ortiz", pages: 14, requirements: 3 },
      { id: "s3", kind: "figma", name: "Checkout: shipping, saved", status: "read", added_at: at(4, "10:05"), added_by: "Sam Lee", url: "https://www.figma.com/file/example/checkout-design" },
    ],
    requirements: [
      { id: "R1", source_id: "s1", anchor: "§2.1", text: "A signed-in shopper can save more than one address.", covered_by: ["t512", "t513"] },
      { id: "R2", source_id: "s1", anchor: "§3.2", text: "Their default address is already selected at shipping.", covered_by: ["t517"] },
      { id: "R3", source_id: "s1", anchor: "§3.4", text: "Changing the address quotes shipping and tax again.", covered_by: ["t518"] },
      { id: "R4", source_id: "s1", anchor: "§4", text: "Shoppers manage addresses in account settings.", covered_by: ["t519", "t520"] },
      { id: "R5", source_id: "s1", anchor: "§5.1", text: "International postcodes are checked by country.", covered_by: [] },
    ],
    ...over,
  };
}

export const ITEM_DETAILS: Record<string, ItemDetail> = {
  t517: {
    item: ITEMS[5],
    milestone_title: "Pick an address at checkout",
    stages: [
      { id: "plan", label: "Plan", status: "done" }, { id: "code", label: "Code", status: "now" }, { id: "check", label: "Check", status: "todo" },
      { id: "review", label: "Review", status: "todo" }, { id: "merge", label: "Merge", status: "todo" },
    ],
    now_text: "Coding on Dana's MacBook: task 2 of 4, the hook that picks the default. 38 min, 212K tokens on Dana’s Claude plan.",
    actions: [{ id: "open_run", label: "Open the run" }, { id: "send_to_cloud", label: "Send to the cloud" }],
    quotes: [{ text: "When a signed-in shopper reaches shipping, their default address is already selected. They can change it in one tap.", anchor: "saved-addresses-spec.md §3.2 · quoted as written" }],
    touches: [
      { path: "src/checkout/ShippingStep.tsx", note: "also FWY-518, after this" },
      { path: "src/checkout/useDefaultAddress.ts", note: "new" },
      { path: "src/checkout/ShippingStep.test.tsx" },
    ],
    order: [
      { text: "Starts after FWY-515 merges", met: true, note: "Met Thu 10 Dec" },
      { text: "FWY-522 starts after this merges", met: false, note: "From the breakdown" },
    ],
    who: "Dana's MacBook",
    who_why: "because Dana is the assignee",
    size_text: "Small · forecast 1 day",
    ticket_status: "In progress",
    plan_text: "Approved with milestone 2, by Dana",
    branch: "coderhelm/fwy-517-default-address",
    history: [
      { at: at(15, "09:12"), kind: "started", title: "Started on Dana's MacBook", detail: "task 2 of 4" },
      { at: at(14, "17:40"), kind: "approved", title: "Plan approved with milestone 2", detail: "by Dana" },
    ],
  },
  t518: {
    item: ITEMS[6],
    milestone_title: "Pick an address at checkout",
    stages: [
      { id: "plan", label: "Plan", status: "done" }, { id: "code", label: "Code", status: "done" }, { id: "check", label: "Check", status: "failed" },
      { id: "review", label: "Review", status: "todo" }, { id: "merge", label: "Merge", status: "todo" },
    ],
    now_text: "Stuck in the cloud for 26 h: checks failed 3 times on cart_totals.spec.ts, a test this change doesn’t touch.",
    actions: [{ id: "replan", label: "See the ways on" }, { id: "open_run", label: "Open the run" }],
    quotes: [{ text: "Changing the address quotes shipping and tax again before the shopper pays.", anchor: "saved-addresses-spec.md §3.4 · quoted as written" }],
    touches: [{ path: "src/checkout/ShippingStep.tsx", note: "also FWY-517, before this" }, { path: "src/checkout/useQuote.ts" }],
    order: [
      { text: "Starts after FWY-515 merges", met: true, note: "Met Thu 10 Dec" },
      { text: "FWY-522 starts after this merges", met: false, note: "From the breakdown" },
    ],
    who: "CoderHelm cloud",
    who_why: "because nobody is assigned",
    size_text: "Medium · forecast 2 days",
    ticket_status: "In progress",
    plan_text: "Approved with milestone 2, by Dana",
    branch: "coderhelm/fwy-518-requote",
    history: [{ at: at(15, "08:40"), kind: "stuck", title: "Marked stuck", detail: "3rd failed check" }],
  },
  t523: {
    item: ITEMS[11],
    milestone_title: "Manage addresses in the account",
    stages: [
      { id: "plan", label: "Plan", status: "todo" }, { id: "code", label: "Write", status: "todo" }, { id: "check", label: "Check", status: "todo" },
      { id: "review", label: "Review", status: "todo" }, { id: "merge", label: "Merge", status: "todo" },
    ],
    now_text: "Sam writes this one by hand. CoderHelm wrote the brief; the voyage tracks Sam’s pull request like any item. It starts after FWY-522 merges.",
    actions: [],
    quotes: [{ text: "A short help article explains saving, editing and the default address.", anchor: "saved-addresses-spec.md §6 · quoted as written" }],
    touches: [{ path: "docs/help/saved-addresses.md", note: "new" }],
    order: [{ text: "Starts after FWY-522 merges", met: false, note: "From the breakdown" }],
    who: "Sam Lee",
    who_why: "by hand, because Sam took it",
    size_text: "Small · forecast 1 day",
    ticket_status: "To do",
    plan_text: "A person’s item: no plan to approve",
    history: [],
  },
};

export const APPROVAL: PlanToApprove = {
  item_id: "t519",
  item_key: "FWY-519",
  title: "Addresses page in account settings",
  position: "first item of milestone 3",
  covers_text: "Your yes covers the 4 later items in milestone 3 too, as long as their plans keep this shape.",
  steps: [
    { title: "Add the account route and an empty Addresses page", files: ["src/account/routes.ts", "AddressesPage.tsx"] },
    { title: "List addresses from the API, with loading and empty states", files: ["AddressesPage.tsx", "src/api/addresses.ts"] },
    { title: "Add and set default", files: ["AddressForm.tsx"] },
    { title: "Tests and a screenshot of each state", files: ["AddressesPage.test.tsx"] },
  ],
  files: 7,
  tokens: 260_000,
  runs_on: "Runs in the cloud",
};

export const REPLAN: ReplanView = {
  item: ITEMS[6],
  run_id: "run_518",
  waiting: ["FWY-522", "FWY-523"],
  forecast_if_fixed_today: "Tue 22 Dec",
  forecast_change: "No change",
  cost_per_day: "+1 day",
  on_longest_chain: true,
  why_stopped: "CoderHelm stopped trying after the third failed check, as the voyage’s settings say.",
  failure: "Checks fail on `cart_totals.spec.ts` line 88: “expected 2 quotes, got 3”. This item doesn’t change cart totals. The same test failed on main on 10 and 12 December.",
  choices: [
    { id: "fix", label: "Mark cart_totals.spec.ts flaky and go on", suggested: true, text: "It failed on main twice this week without this change. CoderHelm opens a follow-up to fix the test." },
    { id: "split", label: "Split it in two", suggested: false, text: "The re-quote hook first (4 files), then the gift card rule. The first half can merge today." },
    { id: "approach", label: "Try again with a different approach", suggested: false, text: "Quote on blur instead of on every change. A new plan, needs your yes." },
    { id: "person", label: "Give it to a person", suggested: false, text: "Sam gets the plan, the branch and what failed. The order waits for Sam’s pull request." },
    { id: "drop", label: "Drop it from the voyage", suggested: false, text: "FWY-522 loses its rule on it. The spec’s §4 is then not covered." },
  ],
};

/** The voyage in each state the specs and shots open. */
export const STATES: Record<string, () => Voyage> = {
  on_track: () => voyage(),
  at_risk: () =>
    voyage({
      health: "at_risk",
      forecast: { ...voyage().forecast!, likely: "2026-12-29", p80: "2027-01-06", moved: "5 days later: FWY-518 is stuck on the longest chain" },
    }),
  paused: () => voyage({ state: "paused", health_note: "Paused by Dana Ortiz: waiting on the design review." }),
  over_budget: () => voyage({ state: "over_budget", tokens: 4_020_000 }),
  done: () =>
    voyage({
      state: "done",
      health: "none",
      done_at: at(22, "16:30"),
      needs_you: [],
      lanes: [],
      items: ITEMS.map((i) => ({ ...i, state: "merged", status_line: "PR merged" })),
      milestones: MILESTONES.map((m) => ({ ...m, state: "checked", done_at: m.done_at ?? at(22, "16:30"), end_check: { ...m.end_check!, status: "passed" } })),
      forecast: { ...voyage().forecast!, merged: 12, counts: { merged: 12, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 }, likely_to_slip: null },
    }),
  no_autorun: () => voyage({ can: ["edit"], settings: { ...voyage().settings, auto_run: false } }),
  // Synced with the Jira epic FWY-511 (invented): two-way, a clash Jira
  // won and one waiting for a person, one-way on an older app, failing on
  // a rate limit, and a Jira voyage not synced with an epic yet.
  epic_synced: () => synced(),
  epic_clash: () =>
    synced({
      status: "conflict",
      conflicts: [
        { id: "c-t519-summary", item_id: "t519", key: "FWY-519", field: "summary", jira: "Addresses page in account settings", coderhelm: "Manage saved addresses", kept: "jira", by: "Sam Lee", at: ago(2) },
        { id: "c-t517-description", item_id: "t517", key: "FWY-517", field: "description", jira: "Preselect the default address, and the billing one too.", coderhelm: "Preselect the shopper’s default address on the shipping step.", kept: "", by: "Sam Lee", at: ago(4) },
      ],
    }),
  epic_one_way: () =>
    synced({
      mode: "one_way",
      reason: "The CoderHelm app on your Jira site is an older version: CoderHelm keeps writing to Jira, but can’t read the epic back until the app updates. The update needs no new permissions, so Jira installs it on its own; a Jira admin can also update it under Apps, Manage apps.",
    }),
  epic_failing: () =>
    synced({ status: "failing", last_synced_at: ago(18), reason: "Jira asked CoderHelm to slow down. Nothing was changed; the next read is after 19:20 UTC." }),
  epic_none: () =>
    voyage({ settings: { ...voyage().settings, tracker: { jira: true, jira_project: "FWY" } }, sync: { status: "off" } }),
  // Priya runs the voyage; she gave 2.3 to Dana (waiting for her yes), Sam
  // declined 3.5, and 3.3 has nobody.
  assigning: () => assigned("u_priya"),
  // The same voyage as Dana sees it.
  assigned_to_me: () => assigned("u_dana"),
};

/** An ISO time `min` minutes before now (the card says "3 min ago"). */
function ago(min: number): string {
  return new Date(Date.now() - min * 60_000).toISOString();
}

/** The voyage synced with FWY-511, with `over` on its sync state. */
function synced(over: Partial<NonNullable<Voyage["sync"]>> = {}): Voyage {
  return voyage({
    sync: {
      status: "in_sync",
      mode: "two_way",
      parent_key: "FWY-511",
      parent_url: "https://fernway.atlassian.net/browse/FWY-511",
      epic_title: "Saved addresses at checkout",
      epic_status: "In Progress",
      children: 12,
      last_synced_at: ago(3),
      last_change: "Last change from Jira: Sam Lee moved FWY-523 to In Progress.",
      ...over,
    },
  });
}

/** What `GET /api/voyages/people` answers here (a spec may swap in its own team). */
export interface PeopleAnswer {
  middle: number;
  people: { id: string; name: string; email?: string; login?: string; github_linked: boolean; machine?: string; machine_online: boolean; open?: number; accepts_without_asking: boolean; can_be_given: boolean; note?: string; you: boolean }[];
}

/** The people the assign picker lists. */
export const PEOPLE: PeopleAnswer = {
  middle: 1,
  people: [
    { id: "u_ana", name: "Ana Ruiz", github_linked: true, machine: "Ana's Mac mini", machine_online: false, open: 0, accepts_without_asking: false, can_be_given: true, you: false },
    { id: "u_dana", name: "Dana Ortiz", github_linked: true, machine: "Dana's MacBook", machine_online: true, open: 3, accepts_without_asking: false, can_be_given: true, you: false },
    { id: "u_leo", name: "Leo Park", github_linked: false, machine_online: false, open: 0, accepts_without_asking: false, can_be_given: true, note: "Hasn't linked GitHub: in the cloud or by hand only", you: false },
    { id: "u_priya", name: "Priya Shah", github_linked: true, machine_online: false, open: 0, accepts_without_asking: false, can_be_given: true, note: "No machine set up", you: true },
    { id: "u_sam", name: "Sam Lee", github_linked: true, machine_online: false, open: 1, accepts_without_asking: false, can_be_given: true, note: "No machine set up", you: false },
  ],
};

function assigned(viewer: string): Voyage {
  const give = { assigned_by: "Priya Shah", assigned_by_id: "u_priya", assigned_at: at(14, "09:12") };
  const items = ITEMS.map((i): Item => {
    if (i.key === "FWY-517") return { ...i, state: "waiting", runner: null, run_id: undefined, status_line: "Waits for Dana's yes", assignee: "Dana Ortiz", assignee_id: "u_dana", run_where: "machine", run_where_by: "u_priya", accept: "pending", ...give };
    if (i.key === "FWY-518") return { ...i, assignee: "Dana Ortiz", assignee_id: "u_dana", run_where: "cloud", accept: "pending", ...give };
    if (i.key === "FWY-523") return { ...i, assignee: "Sam Lee", assignee_id: "u_sam", run_where: "person", accept: "declined", decline_reason: "Not my area: Ana wrote the help center pages last month.", answered_at: at(14, "11:40"), ...give };
    if (i.key === "FWY-521" || i.key === "FWY-522") return { ...i, assignee: undefined, assignee_id: undefined };
    return i;
  });
  return voyage({
    owner: "u_priya",
    owner_name: "Priya Shah",
    viewer,
    can: ["edit", "abandon"],
    items,
    needs_you: [
      ...(voyage().needs_you ?? []),
      { kind: "accept_waiting", item_id: "t517", item_key: "FWY-517", item_title: "Preselect the default address", title: "Dana Ortiz hasn't answered yet", text: "FWY-517 waits for their yes. Nothing of theirs runs until then.", when: "given 1 day ago", actions: [{ id: "run_cloud", label: "Run it in the cloud" }, { id: "reassign", label: "Give it to someone else" }], waits_on: "Priya Shah" },
      { kind: "declined", item_id: "t523", item_key: "FWY-523", item_title: "Help article for saved addresses", title: "Sam Lee declined Help article for saved addresses", text: "\u201cNot my area: Ana wrote the help center pages last month.\u201d", when: "5 h ago", actions: [{ id: "reassign", label: "Give it to someone else" }, { id: "run_cloud", label: "Run it in the cloud" }], waits_on: "Priya Shah" },
    ],
  });
}

export interface VoyageDb {
  voyage: Voyage;
  calls: { method: string; path: string; body: unknown }[];
  /** Answer every write with this status and message (a refusal). */
  refuse?: { status: number; message: string };
  /** The team the people pickers list; PEOPLE when not set. */
  people?: PeopleAnswer;
}

/** Answers every API call the voyage pages make. `db` is live: a spec changes it to change the next answer. */
export async function mockVoyage(page: Page, state = "on_track", role = "admin"): Promise<VoyageDb> {
  const db: VoyageDb = { voyage: STATES[state](), calls: [] };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    db.calls.push({ method, path: p, body });
    if (p === "/api/me") {
      // The voyage's viewer is who is signed in (Priya when she runs it).
      if (db.voyage.viewer === "u_priya") return json(route, { user_id: "u_priya", team_id: "t_fernway", github_login: "priya-shah", name: "Priya Shah", email: "priya@fernway.dev", avatar_url: "", role });
      return json(route, { user_id: "u_dana", team_id: "t_fernway", github_login: "dana-ortiz", name: "Dana Ortiz", email: "dana@fernway.dev", avatar_url: "", role });
    }
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_fernway", org: "fernway", status: "active", current: true }] });
    if (p === "/api/notifications") return json(route, { email_token_warning: true, email_weekly_summary: true, email_run_complete: false, email_run_failed: true });
    const base = `/api/voyages/${VOYAGE_ID}`;
    if (p === "/api/voyages/people") return json(route, db.people ?? PEOPLE);
    if (!p.startsWith("/api/voyages/")) return json(route, { error: "not found" }, 404);
    if (method !== "GET" && db.refuse) return json(route, { error: db.refuse.message }, db.refuse.status);
    const v = db.voyage;
    if (p === base && method === "GET") return json(route, v);
    if (p === `${base}/decisions`) {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      const hit = (d: Decision) => words.every((w) => `${d.text} ${d.by_name} ${d.kind}`.toLowerCase().includes(w));
      return json(route, { decisions: DECISIONS.filter(hit) });
    }
    if (p === `${base}/approval`) return json(route, APPROVAL);
    if (p === `${base}/breakdown`) {
      // Giving items to someone: a request for anyone but the giver.
      const ops = (body as { ops: { op: string; items: string[]; to?: string | null; how?: Item["run_where"] }[] }).ops;
      let items = v.items ?? [];
      for (const op of ops.filter((o) => o.op === "assign")) {
        const who = (db.people ?? PEOPLE).people.find((x) => x.id === op.to);
        items = items.map((i) =>
          op.items.includes(i.id)
            ? { ...i, assignee: who ? who.name || who.email || who.login : undefined, assignee_id: who?.id, run_where: op.how ?? i.run_where, assigned_by: "Priya Shah", assigned_by_id: v.viewer, accept: who && who.id !== v.viewer ? "pending" : "none", decline_reason: undefined }
            : i,
        );
      }
      // Order: "starts after" rules (a loop is refused, as the server does) and moves.
      const refused: string[] = [];
      const notes: string[] = [];
      const reaches = (from: string, to: string): boolean => {
        const seen = new Set<string>();
        const stack = [from];
        while (stack.length) {
          const x = stack.pop()!;
          if (x === to) return true;
          if (seen.has(x)) continue;
          seen.add(x);
          for (const d of items.find((i) => i.id === x)?.depends_on ?? []) stack.push(d.item);
        }
        return false;
      };
      for (const op of ops as unknown as { op: string; item?: string; after?: string; items?: string[]; milestone?: string; position?: number }[]) {
        if (op.op === "add_rule" && op.item && op.after) {
          if (reaches(op.after, op.item)) {
            refused.push("That closes a loop.");
            continue;
          }
          items = items.map((i) => (i.id === op.item ? { ...i, depends_on: [...(i.depends_on ?? []).filter((d) => d.item !== op.after), { item: op.after! }] } : i));
          const it = items.find((i) => i.id === op.item);
          if (it?.ticket?.tracker === "jira") notes.push(`${it.key} waits on ${items.find((i) => i.id === op.after)?.key} in Jira too.`);
        }
        if (op.op === "remove_rule" && op.item && op.after) items = items.map((i) => (i.id === op.item ? { ...i, depends_on: (i.depends_on ?? []).filter((d) => d.item !== op.after) } : i));
        if (op.op === "move" && op.items?.length && op.milestone) {
          const id = op.items[0];
          const moving = items.find((i) => i.id === id)!;
          const rest = items.filter((i) => i.milestone_id === op.milestone && i.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          rest.splice(Math.max(0, (op.position ?? 1) - 1), 0, { ...moving, milestone_id: op.milestone });
          const order = new Map(rest.map((i, k) => [i.id, k + 1]));
          items = items.map((i) => (order.has(i.id) ? { ...i, milestone_id: op.milestone!, order: order.get(i.id) } : i));
        }
      }
      db.voyage = { ...v, items };
      return json(route, { voyage: db.voyage, refused, notes });
    }
    if (p === `${base}/assignment`) {
      const b = body as { answers: { item: string; yes: boolean; reason?: string }[] };
      const items = (v.items ?? []).map((i) => {
        const a = b.answers.find((x) => x.item === i.id);
        return a ? { ...i, accept: (a.yes ? "accepted" : "declined") as Item["accept"], decline_reason: a.yes ? undefined : a.reason } : i;
      });
      db.voyage = { ...v, items, needs_you: (v.needs_you ?? []).filter((n) => n.kind !== "accept_waiting") };
      return json(route, { voyage: db.voyage, refused: [] });
    }
    if (p === `${base}/approve`) {
      db.voyage = { ...v, needs_you: (v.needs_you ?? []).filter((n) => n.kind !== "approve_plan") };
      return json(route, db.voyage);
    }
    if (p === `${base}/start`) return json(route, (db.voyage = { ...v, state: "running", started_at: new Date().toISOString(), owner: v.owner || "u_dana", owner_name: v.owner_name || "Dana Ortiz" }));
    if (p === `${base}/start-next`) return json(route, v);
    if (p === `${base}/pause`) return json(route, (db.voyage = { ...v, state: "paused" }));
    if (p === `${base}/resume`) return json(route, (db.voyage = { ...v, state: "running" }));
    if (p === `${base}/settings` && method === "PUT") return json(route, (db.voyage = { ...v, settings: body as Voyage["settings"] }));
    if (p === `${base}/archive`) return json(route, (db.voyage = { ...v, state: "archived" }));
    if (p === `${base}/abandon`) {
      db.voyage = { ...v, state: "abandoned" };
      return json(route, { voyage: db.voyage, summary: ["Stopped FWY-517 at its next checkpoint.", "Closed 1 open pull request and deleted its branch.", "Left a comment on 5 Jira tickets.", "Removed 9 order rules."] });
    }
    if (p === `${base}/epic-sync`) {
      const b = body as { action: string; epic?: string; conflict?: string; keep?: string };
      const sync = v.sync ?? { status: "off" };
      if (b.action === "link") {
        if (b.epic === "FWY-600") return json(route, { error: "FWY-600 is synced with the voyage \u201cAddress book\u201d. An epic syncs with one voyage: unlink it there first." }, 409);
        db.voyage = { ...v, settings: { ...v.settings, tracker: { ...v.settings.tracker, jira: true, jira_epic: b.epic } }, sync: { ...synced().sync!, parent_key: b.epic, parent_url: `https://fernway.atlassian.net/browse/${b.epic}`, last_synced_at: new Date().toISOString() } };
      } else if (b.action === "unlink") {
        db.voyage = { ...v, settings: { ...v.settings, tracker: { ...v.settings.tracker, jira_epic: undefined } }, sync: { status: "off" } };
      } else if (b.action === "sync_now") {
        db.voyage = { ...v, sync: { ...sync, status: (sync.conflicts ?? []).some((c) => !c.kept) ? "conflict" : "in_sync", reason: sync.mode === "one_way" ? sync.reason : undefined, last_synced_at: new Date().toISOString() } };
      } else if (b.action === "keep") {
        const left = (sync.conflicts ?? []).filter((c) => c.id !== b.conflict);
        db.voyage = { ...v, sync: { ...sync, conflicts: left, status: left.some((c) => !c.kept) ? "conflict" : "in_sync" } };
      }
      return json(route, db.voyage);
    }
    if (p === `${base}/owner` && method === "PUT") {
      const who = (db.people ?? PEOPLE).people.find((x) => x.id === (body as { to: string }).to);
      if (!who) return json(route, { error: "That person isn't on this team." }, 400);
      return json(route, (db.voyage = { ...v, owner: who.id, owner_name: who.name }));
    }
    if (p === `${base}/run-on` && method === "PUT") {
      // "Run on": the voyage's default, or some items' own choice.
      const b = body as { where: string; items?: string[] };
      const label = b.where === "cloud" ? "CoderHelm cloud" : b.where === "machine:sam-studio" ? "Sam's Mac Studio" : b.where.startsWith("machine:") ? "MacBook Pro" : "";
      const route_ = b.where === "default" ? "" : b.where === "cloud" ? "cloud" : `${b.where}:Priya Shah`;
      if (b.items?.length) {
        db.voyage = { ...v, items: (v.items ?? []).map((i) => (b.items!.includes(i.id) ? { ...i, run_on: route_, run_on_label: label } : i)) };
      } else {
        db.voyage = { ...v, settings: { ...v.settings, run_on: route_, run_on_label: label } };
      }
      return json(route, db.voyage);
    }
    if (p === `${base}/handover` && method === "POST") {
      // What a change does to runs going now, as the gateway says it.
      const b = body as { items: string[]; to?: string | null; how?: string | null; where?: string | null };
      const who = (db.people ?? PEOPLE).people.find((x) => x.id === b.to);
      const cloud = b.where === "cloud" || b.how === "cloud";
      const next = b.where ? (b.where === "cloud" ? "CoderHelm cloud" : b.where === "default" ? "the voyage's choice" : "Sam's Mac Studio") : who ? `${who.name}, ${b.how === "cloud" ? "CoderHelm in the cloud" : b.how === "person" ? `${who.name.split(" ")[0]} by hand` : `CoderHelm on ${who.name.split(" ")[0]}'s machine`}` : "nobody yet";
      const lines = (v.items ?? [])
        .filter((i) => b.items.includes(i.id))
        .map((i) => {
          const mid = (i.state === "running" || i.state === "in_review") && !!i.run_id;
          const on = i.runner?.label ?? "CoderHelm cloud";
          const move = mid && cloud && i.runner?.kind === "machine";
          return {
            item_id: i.id,
            label: i.n,
            mid_run: mid,
            running_on: mid ? on : "",
            text: mid ? `${i.n} is running on ${on} now. That run finishes there; the next round goes to ${next}.` : `${i.n} isn't running: its next run goes to ${next}.`,
            can_move_now: move,
            move_text: move ? `The run on ${on} stops at its next step and carries on in CoderHelm cloud from the same branch.` : "",
          };
        });
      return json(route, { lines, mid_run: lines.filter((l) => l.mid_run).length, can_move_now: lines.filter((l) => l.can_move_now).length });
    }
    if (p === `${base}/tracker`) return json(route, (db.voyage = { ...v, settings: { ...v.settings, tracker: (body as { tracker: Voyage["settings"]["tracker"] }).tracker } }));
    if (p === `${base}/answer`) {
      const qid = (body as { question_id: string }).question_id;
      return json(route, (db.voyage = { ...v, needs_you: (v.needs_you ?? []).filter((n) => n.question_id !== qid) }));
    }
    const one = p.match(/^\/api\/voyages\/[^/]+\/items\/([^/]+)(\/(act|replan))?$/);
    if (one) {
      const id = one[1];
      if (!one[2]) return ITEM_DETAILS[id] ? json(route, ITEM_DETAILS[id]) : json(route, { error: "not found" }, 404);
      if (one[3] === "replan" && method === "GET") return json(route, REPLAN);
      db.voyage = { ...v, needs_you: (v.needs_you ?? []).filter((n) => n.item_id !== id) };
      return json(route, db.voyage);
    }
    return json(route, { error: "not found" }, 404);
  });
  return db;
}
