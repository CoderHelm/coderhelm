import type { Locator, Page, Route } from "@playwright/test";
import type { ForYou, StuckSlice } from "../src/lib/foryou";
import { hideDevOverlay, mockNeedSources, skipLanding } from "./needs-data";

// An invented For you page: the bookstore's team (acme/web, acme/api,
// acme/billing), Dana Ortiz on it (@dana-ortiz on GitHub), teammates @mara,
// @theo and @jun, sprint tickets BOOK-097 to BOOK-121. `mockForYou(page,
// state)` answers GET /api/foryou and its actions; everything else the
// shell asks answers as the Inbox mock does.

const now = Date.now();
export const ago = (mins: number) => new Date(now - mins * 60_000).toISOString();
const ahead = (days: number) => new Date(now + days * 86_400_000).toISOString();

const dismissReasons = (kind: string) => [
  { code: "already_handled", label: "Already handled", effect: "Hidden. It comes back only if the ticket or pull request changes." },
  { code: "not_now", label: "Not now", effect: "Snoozed until tomorrow at 9:00." },
  { code: "not_me", label: "Not me", effect: "Never suggested to you again for this one." },
  { code: "dont_suggest_kind", label: `Don't suggest ${kind}`, effect: `No more suggestions for ${kind}. Turn them back on in Customize.` },
];

const fitGood = (why: string[], kind: string) => ({ band: "good", label: "Good fit", kind, why, missing: [], excluded: null });

export function busy(): ForYou {
  const b = {
    viewer: { name: "Dana Ortiz", github: "dana-ortiz" },
    header: { needs: 6, working: 2, waiting: 3 },
    needs: {
      reviews: [
        {
          key: "pr:acme/web#482", group: "reviews", kind: "needs_review", label: "Review requested", where: "acme/web#482",
          title: "Show gift card balance on the order page", why: "@theo asked for your review. The repo needs 1 approval.",
          since: ago(28 * 60), who: "theo", action: { label: "Review", href: "/foryou/pr?repo=acme%2Fweb&number=482" }, href: "https://github.com/acme/web/pull/482",
          pr: { repo: "acme/web", number: 482 },
        },
        {
          key: "pr:acme/billing#215", group: "reviews", kind: "re_review", label: "Review requested", where: "acme/billing#215",
          title: "Round tax per line instead of per invoice", why: "@mara approved. @jun still asked you to look at invoice.ts.",
          since: ago(180), who: "jun", action: { label: "Review", href: "/foryou/pr?repo=acme%2Fbilling&number=215" }, href: "https://github.com/acme/billing/pull/215",
          pr: { repo: "acme/billing", number: 215 },
        },
      ],
      suggested_reviews: [
        {
          key: "pr:acme/billing#218", group: "reviews", kind: "not_requested", label: "Not requested of you", where: "acme/billing#218",
          title: "Split tax calculation by region", why: "Opened by @jun · no reviewer yet", since: ago(24 * 60), who: "jun",
          action: null, href: "https://github.com/acme/billing/pull/218", suggested: true, pr: { repo: "acme/billing", number: 218 },
        },
      ],
      returned: [
        {
          key: "pr:acme/api#479", group: "returned", kind: "checks_failing", label: "Checks failing", where: "acme/api#479",
          title: "Return 409 when a cart is already checked out", why: "2 of 14 checks failed after your last push: api-integration and lint.",
          since: ago(40), who: null, action: { label: "Open checks", href: "https://github.com/acme/api/pull/479/checks" }, href: "https://github.com/acme/api/pull/479",
          pr: { repo: "acme/api", number: 479 },
        },
        {
          key: "pr:acme/web#470", group: "returned", kind: "changes_requested", label: "Changes requested", where: "acme/web#470",
          title: "Move the coupon field above the order total", why: "@mara requested changes: 2 comments on CouponField.tsx.",
          since: ago(300), who: "mara", action: { label: "See comments", href: "https://github.com/acme/web/pull/470" }, href: "https://github.com/acme/web/pull/470",
          pr: { repo: "acme/web", number: 470 },
        },
      ],
      asks: [
        {
          key: "run:run_101a", group: "asks", kind: "question", label: "Question", where: "BOOK-101 · acme/api", title: "Store stock counts as whole numbers",
          why: "CoderHelm asks: should counts stored as 2.5 round down to 2 or up to 3?", since: ago(25), who: null, by_coderhelm: true,
          action: { label: "Answer", href: "/foryou/answer?run=run_101a" }, href: "/runs/detail?id=run_101a", run_id: "run_101a", ticket: "BOOK-101",
        },
        {
          key: "approval:backfill", group: "asks", kind: "approval", label: "Approval", where: "BOOK-101 · acme/api", title: "Backfill stock counts on staging",
          why: "CoderHelm asks to run the backfill script on staging (12,400 rows).", since: ago(25), who: null, by_coderhelm: true,
          action: { label: "Review and approve", href: "/data-sources/tools" }, href: "/data-sources/tools",
        },
      ],
    },
    sprint: {
      state: "ok",
      detail: "",
      meta: { name: "Sprint 24", project: "BOOK", end_date: ahead(6), days_left: 6, points: 21 },
      tickets: [
        { key: "BOOK-109", title: "Split invoice PDFs by billing period", url: "https://acme.atlassian.net/browse/BOOK-109", status: "In progress", status_category: "indeterminate", points: 5, type: "Story", repos: ["acme/billing"], repo_source: "label", fit: null, delegated: null, note: "You started this 2 days ago" },
        { key: "BOOK-104", title: "Paginate the orders export", url: "https://acme.atlassian.net/browse/BOOK-104", status: "In review", status_category: "indeterminate", points: 3, type: "Story", repos: ["acme/api"], repo_source: "label", fit: null, delegated: null, note: "acme/api#477 waits on @mara" },
        { key: "BOOK-097", title: "Add a gift-wrap note to the order confirmation", url: "https://acme.atlassian.net/browse/BOOK-097", status: "To Do", status_category: "new", points: 3, type: "Story", repos: ["acme/web"], repo_source: "label", fit: null, delegated: { run_id: "run_097a", status: "running", stage: "ci", label: "CI round 2", waiting_on_you: false, plan_first: false }, note: null },
        { key: "BOOK-101", title: "Store stock counts as whole numbers", url: "https://acme.atlassian.net/browse/BOOK-101", status: "To Do", status_category: "new", points: 2, type: "Story", repos: ["acme/api"], repo_source: "label", fit: null, delegated: { run_id: "run_101a", status: "needs_input", stage: "waiting", label: "Waiting on you", waiting_on_you: true, plan_first: false }, note: null },
        {
          key: "BOOK-112", title: "Add an empty state to the saved carts list", url: "https://acme.atlassian.net/browse/BOOK-112", status: "To Do", status_category: "new", points: 2, type: "Story", repos: ["acme/web"], repo_source: "label",
          fit: fitGood(["Acceptance criteria are written", "Names the files: web/src/carts/SavedCartsList.tsx", "Small: 2 pt", "Repository known: acme/web (from its label)", "Tests exist in acme/web"], "UI changes"), delegated: null, note: null,
        },
        {
          key: "BOOK-118", title: "Fix the broken help link in the refund email", url: "https://acme.atlassian.net/browse/BOOK-118", status: "To Do", status_category: "new", points: 1, type: "Story", repos: ["acme/web"], repo_source: "label",
          fit: fitGood(["Acceptance criteria are written", "Names the files: web/emails/refund.mjml", "Small: 1 pt", "Repository known: acme/web (from its label)", "Tests exist in acme/web"], "copy fixes"), delegated: null, note: null,
        },
        {
          key: "BOOK-115", title: "Retry failed webhook deliveries with backoff", url: "https://acme.atlassian.net/browse/BOOK-115", status: "To Do", status_category: "new", points: 3, type: "Story", repos: ["acme/api", "acme/billing"], repo_source: "ticket",
          fit: { band: "maybe", label: "Maybe (plan first)", kind: "background jobs", why: ["Names the files: api/webhooks/sender.ts", "Small: 3 pt"], missing: ["No acceptance criteria. Add two lines and it can become a good fit", "Touches 2 repositories: acme/api and acme/billing. A plan first settles what goes where"], excluded: null },
          delegated: null, note: null,
        },
        {
          key: "BOOK-121", title: "Rotate the payment provider signing keys", url: "https://acme.atlassian.net/browse/BOOK-121", status: "To Do", status_category: "new", points: 5, type: "Story", repos: ["acme/billing"], repo_source: "label",
          fit: { band: "not", label: "Not suggested", kind: "stories", why: [], missing: ["It is security work, which CoderHelm is never suggested for: it is a judgment call"], excluded: "security" },
          delegated: null, note: null,
        },
      ],
    },
    working: [
      { run_id: "run_097a", ticket: "BOOK-097", repo: "acme/web", title: "Add a gift-wrap note to the order confirmation", started_at: ago(38), stage: "ci", stage_label: "CI round 2", note: "Round 1 failed one snapshot test. CoderHelm is updating it.", waiting_on_you: false, plan_first: false, owner: "you", delegate: "CoderHelm", pr: { url: "https://github.com/acme/web/pull/491", number: "491" }, href: "/runs/detail?id=run_097a" },
      { run_id: "run_101a", ticket: "BOOK-101", repo: "acme/api", title: "Store stock counts as whole numbers", started_at: ago(70), stage: "waiting", stage_label: "Waiting on you", note: "", waiting_on_you: true, plan_first: false, owner: "you", delegate: "CoderHelm", pr: null, href: "/runs/detail?id=run_101a" },
    ],
    waiting: [
      { key: "pr:acme/api#477", where: "acme/api#477", title: "Paginate the orders export", next: { who: "mara", what: "review requested", turn: "person" }, since: ago(30 * 60), href: "https://github.com/acme/api/pull/477", nudge_href: "https://github.com/acme/api/pull/477", pr: { repo: "acme/api", number: 477 }, nudge: { to: "mara", sent: null } },
      { key: "pr:acme/billing#212", where: "acme/billing#212", title: "Show proration when a plan changes", next: { who: "theo", what: "replying to your comment", turn: "person" }, since: ago(180), href: "https://github.com/acme/billing/pull/212", pr: { repo: "acme/billing", number: 212 }, nudge: { to: "theo", sent: { to: "theo", by: "dana-ortiz", at: Math.floor((now - 40 * 60_000) / 1000), mine: true, comment_url: "https://github.com/acme/billing/pull/212#issuecomment-1", until: Math.floor((now + 23 * 3_600_000) / 1000) } } },
      { key: "pr:acme/web#486", where: "acme/web#486", title: "Show the estimated delivery date at checkout", next: { who: "jun", what: "review of CoderHelm's PR for your BOOK-093", turn: "person" }, since: ago(50), by_coderhelm: true, href: "https://github.com/acme/web/pull/486", pr: { repo: "acme/web", number: 486 }, nudge: { to: "jun", sent: null } },
    ],
    later: [
      { key: "pr:acme/web#455", later: "snoozed", title: "Tidy the footer links", where: "acme/web#455", snoozed_until: ahead(1), href: "https://github.com/acme/web/pull/455" },
      { key: "jira:BOOK-088", later: "not_in_sprint", title: "Show stock on the wishlist", where: "BOOK-088", href: "https://acme.atlassian.net/browse/BOOK-088" },
      { key: "jira:BOOK-115", later: "fyi", title: "Retry failed webhook deliveries with backoff", where: "BOOK-115", why: "Reply to Jun, who mentioned you", href: "https://acme.atlassian.net/browse/BOOK-115" },
    ],
    stats: {
      waiting_on_you: { count: 6, oldest: { where: "acme/web#482", since: ago(28 * 60) } },
      waiting_on_others: { count: 3, longest: { where: "acme/api#477", since: ago(30 * 60) } },
      review_turnaround: { median_secs: 15_000, reviews: 9, days: 28 },
    },
    suggestions: [
      {
        key: "review:acme/billing#218", kind: "review", target: "pr:acme/billing#218", text: "Review acme/billing#218 before Monday", action: "Add to my reviews", href: "https://github.com/acme/billing/pull/218",
        reason: "You changed invoice/tax.ts in 3 of your 5 merged pull requests here; no reviewer yet",
        evidence: [{ text: "acme/billing#218 changes invoice/tax.ts", href: "https://github.com/acme/billing/pull/218" }, { text: "You changed invoice/tax.ts in 3 of your 5 merged pull requests in the last 90 days" }, { text: "Opened by @jun; nobody has been asked to review it" }],
        effect: "Adds you as a reviewer on GitHub. No comment is posted.", effort: "84 lines, about 8 min", deadline: "Before Monday (sprint end)", as_of: ago(1), kind_words: "review suggestions", dismiss_reasons: dismissReasons("review suggestions"),
      },
      {
        key: "give:BOOK-112", kind: "give", target: "ticket:BOOK-112", text: "Give BOOK-112 to CoderHelm", action: "Give to CoderHelm",
        reason: "Acceptance criteria and the files are named; 2 points",
        evidence: [{ text: "Acceptance criteria are written" }, { text: "Names the files: web/src/carts/SavedCartsList.tsx" }, { text: "Repository known: acme/web (from its label)" }, { text: "acme/web runs the check unit-tests on its pull requests" }, { text: "In your open sprint (Sprint 24), assigned to you, not started" }],
        effect: "Opens a preview first. Nothing starts until you confirm. CoderHelm opens one draft pull request, and the ticket stays yours.", effort: "~35 min for CoderHelm, then one PR for you to review", deadline: "Sprint ends Monday", as_of: ago(1), kind_words: "UI changes", dismiss_reasons: dismissReasons("UI changes"),
      },
      {
        key: "give:BOOK-118", kind: "give", target: "ticket:BOOK-118", text: "Give BOOK-118 to CoderHelm", action: "Give to CoderHelm",
        reason: "Acceptance criteria and the files are named; 1 point",
        evidence: [{ text: "Acceptance criteria are written" }, { text: "Names the files: web/emails/refund.mjml" }, { text: "Repository known: acme/web (from its label)" }, { text: "In your open sprint (Sprint 24), assigned to you, not started" }],
        effect: "Opens a preview first. Nothing starts until you confirm. CoderHelm opens one draft pull request, and the ticket stays yours.", effort: "~20 min for CoderHelm, then one PR for you to review", deadline: "Sprint ends Monday", as_of: ago(1), kind_words: "copy fixes", dismiss_reasons: dismissReasons("copy fixes"),
      },
    ],
    suggestion_summary: {
      count: 3,
      kinds: [{ kind: "give", count: 2, text: "2 tickets CoderHelm can take" }, { kind: "review", count: 1, text: "1 review before Monday" }],
      top: [],
      batch: { kind: "give", keys: ["BOOK-112", "BOOK-118"], text: "Give both to CoderHelm" },
    },
    withdrawn: [{ key: "review:acme/web#478", kind: "review", target: "pr:acme/web#478", text: "Review acme/web#478", withdrawn_reason: "Someone else picked it up: @mara took the review of acme/web#478" }],
    accounts: { github: { state: "linked", login: "dana-ortiz" }, jira: { state: "linked", name: "Dana Ortiz", method: "code", identity: "linked", suggestion: null } },
    prefs: { layout: { order: ["needs", "sprint", "working", "waiting", "later"], rail: ["stats", "accounts"], hidden: [], landing: "" }, muted_kinds: [] },
    synced_at: ago(1),
    sources: [],
  };
  return b as unknown as ForYou;
}

export type ForYouState = "busy" | "quiet" | "partial" | "nc" | "loading" | "error" | "old" | "empty_sprint" | "app_old" | "sparse" | "big";

export function stateBody(state: ForYouState): ForYou {
  const b = busy();
  if (state === "quiet") {
    b.header.needs = 0;
    b.needs = { reviews: [], suggested_reviews: [], returned: [], asks: [] };
    b.working = b.working.slice(0, 1);
    b.sprint.tickets = b.sprint.tickets.map((t) => (t.key === "BOOK-101" ? { ...t, delegated: null, status: "In review", status_category: "indeterminate", note: "acme/api#480 merged" } : t));
    b.stats.waiting_on_you = { count: 0, oldest: null };
    b.suggestions = b.suggestions.filter((s) => s.kind === "give");
    b.suggestion_summary = { count: 2, kinds: [b.suggestion_summary.kinds[0]], top: [], batch: b.suggestion_summary.batch };
    b.withdrawn = [];
  }
  if (state === "partial") {
    b.header.needs = 4;
    b.needs.asks = [];
    // Nothing is asked, so nothing is paused on an answer.
    b.working = b.working.filter((w) => !w.waiting_on_you);
    b.sprint = { state: "not_linked", detail: "your Jira account isn't linked to CoderHelm yet", meta: null, tickets: [] };
    b.accounts.jira = { state: "not_linked", name: null, suggestion: { account_id: "557058:dana0001", name: "Dana Ortiz", seen_on: ["BOOK-112", "BOOK-115"], why: "Seen in Jira with your sign-in email. Yes links it to you." } }
    b.suggestions = b.suggestions.filter((s) => s.kind === "review");
    b.suggestion_summary = { count: 1, kinds: [b.suggestion_summary.kinds[1]], top: [], batch: null };
    b.stats.waiting_on_you = { count: 4, oldest: b.stats.waiting_on_you.oldest };
  }
  if (state === "nc") {
    b.header = { needs: 0, working: 0, waiting: 0 };
    b.needs = { reviews: [], suggested_reviews: [], returned: [], asks: [] };
    b.sprint = { state: "not_linked", detail: "", meta: null, tickets: [] };
    b.working = [];
    b.waiting = [];
    b.later = [];
    b.suggestions = [];
    b.suggestion_summary = { count: 0, kinds: [], top: [], batch: null };
    b.withdrawn = [];
    b.accounts = { github: { state: "not_linked", login: null }, jira: { state: "not_linked", name: null, suggestion: null } }
    b.viewer.github = null
    b.stats = { waiting_on_you: { count: 0, oldest: null }, waiting_on_others: { count: 0, longest: null }, review_turnaround: null }
  }
  // One repo, a couple of pull requests, Jira not linked, no history.
  if (state === "sparse") {
    b.needs = { reviews: b.needs.reviews.filter((r) => r.where.startsWith("acme/web")).slice(0, 1), suggested_reviews: [], returned: [], asks: [] };
    b.header = { needs: b.needs.reviews.length, working: 0, waiting: 1 };
    b.sprint = { state: "not_linked", detail: "your Jira account isn't linked to CoderHelm yet", meta: null, tickets: [] };
    b.working = [];
    b.waiting = b.waiting.filter((w) => w.where.startsWith("acme/web")).slice(0, 1);
    b.later = [];
    b.suggestions = [];
    b.suggestion_summary = { count: 0, kinds: [], top: [], batch: null };
    b.withdrawn = [];
    b.accounts.jira = { state: "not_linked", name: null, suggestion: null };
    b.stats = { waiting_on_you: { count: b.needs.reviews.length, oldest: b.needs.reviews[0] ? { where: b.needs.reviews[0].where, since: b.needs.reviews[0].since ?? ago(60) } : null }, waiting_on_others: { count: b.waiting.length, longest: b.waiting[0] ? { where: b.waiting[0].where, since: b.waiting[0].since ?? ago(60) } : null }, review_turnaround: null };
  }
  // A busy week: many of each.
  if (state === "big") {
    const more = <T extends { key: string; where: string; title: string; pr?: { repo: string; number: number } | null }>(list: T[], n: number) =>
      Array.from({ length: n }, (_, i) => list.map((x) => ({ ...x, key: `${x.key}-${i}`, where: i ? x.where.replace(/#(\d+)/, (_m, d) => `#${Number(d) + i * 7}`) : x.where, ...(x.pr ? { pr: { ...x.pr, number: x.pr.number + i * 7 } } : {}) }))).flat();
    b.needs.reviews = more(b.needs.reviews, 4);
    b.needs.returned = more(b.needs.returned, 3);
    b.waiting = more(b.waiting, 4).map((w) => (w.nudge ? { ...w, nudge: { to: w.nudge.to, sent: null } } : w));
    b.header = { needs: b.needs.reviews.length + b.needs.returned.length + b.needs.asks.length, working: b.working.length, waiting: b.waiting.length };
    b.stats.waiting_on_you.count = b.header.needs;
    b.stats.waiting_on_others.count = b.waiting.length;
  }
  if (state === "empty_sprint") b.sprint.tickets = [];
  if (state === "app_old") b.sprint = { state: "app_old", detail: "Your Jira site runs an older CoderHelm app that can't read a sprint. An admin updates it in Atlassian Administration.", meta: null, tickets: [] };
  return b;
}

export interface Sent {
  method: string;
  path: string;
  body: string;
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** The whole API for For you in `state`, recording what the page sends. */
/** A "Draft a plan first" run's plan, as the planner wrote it, waiting for Dana's OK. */
export const PLAN_112 = {
  run_id: "run_112p",
  ticket: "BOOK-112",
  status: "needs_input",
  ready: true,
  awaiting_ok: { question_id: "q1", approve: "Approve the plan and start coding", change: "Change the plan first (say how)" },
  plan: {
    repos: [
      {
        repo: "acme/web",
        steps: [
          { text: "Show an empty state in `web/src/carts/SavedCartsList.tsx` when there are no carts", done: false, test: false, files: ["web/src/carts/SavedCartsList.tsx"] },
          { text: "Link Browse books to the catalog page", done: false, test: false, files: [] },
          { text: "Add tests for zero carts and one cart in `web/src/carts/__tests__/SavedCartsList.test.tsx`", done: false, test: true, files: ["web/src/carts/__tests__/SavedCartsList.test.tsx"] },
        ],
      },
    ],
    files: ["web/src/carts/SavedCartsList.tsx", "web/src/carts/__tests__/SavedCartsList.test.tsx"],
    tests: ["Add tests for zero carts and one cart in `web/src/carts/__tests__/SavedCartsList.test.tsx`"],
    done: 0,
    total: 3,
  },
};

/** A run at work: two of its four steps done. */
export const PLAN_097 = {
  run_id: "run_097a",
  ticket: "BOOK-097",
  status: "running",
  ready: true,
  awaiting_ok: null,
  plan: {
    repos: [
      {
        repo: "acme/web",
        steps: [
          { text: "Add the gift-wrap note field to the order", done: true, test: false, files: [] },
          { text: "Show the note in the confirmation email", done: true, test: false, files: [] },
          { text: "Update the confirmation snapshot test", done: false, test: true, files: [] },
          { text: "Note the field in the order API docs", done: false, test: false, files: [] },
        ],
      },
    ],
    files: [],
    tests: ["Update the confirmation snapshot test"],
    done: 2,
    total: 4,
  },
};

export async function mockForYou(page: Page, state: ForYouState = "busy", sent: Sent[] = [], opts: { giveStarting?: boolean; decisions?: boolean; planAsk?: boolean; planWritten?: boolean; linkFlips?: boolean; atlassian?: boolean; staleAndAlike?: boolean; mutate?: (b: ForYou) => void; stuck?: StuckSlice | "fail" | "old"; stuckDelay?: number } = {}) {
  // Plans and security findings waiting on Dana come from their own
  // endpoints; empty unless a test asks for them.
  await mockNeedSources(page, state === "old" ? {} : opts.decisions ? {} : { plans: "empty", security: "empty" });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/me", (route) =>
    json(route, { user_id: "u_dana", team_id: "t_acme", github_login: state === "nc" ? null : "dana-ortiz", email: "dana@example.com", name: "Dana Ortiz", avatar_url: "", role: "member", mfa_enabled: false, platform_admin: false, flags: {} }),
  );
  let body = stateBody(state);
  let pickedNow = false;
  if (opts.staleAndAlike) {
    // Three copies of one template's plan, one finding idle for 245 days,
    // and a row whose text holds code.
    const plan = (n: number, mins: number) => ({
      key: `plan:tpl-${n}`, group: "asks" as const, kind: "plan", label: "Plan", where: "acme/web", title: "Save the weekly stock report", why: "A plan waits for your OK.",
      since: ago(mins), who: null, by_coderhelm: true, action: { label: "Open", href: `/plans/detail?id=tpl-${n}` }, href: `/plans/detail?id=tpl-${n}`,
    });
    body.needs.asks.push(plan(1, 90), plan(2, 80), plan(3, 70));
    body.needs.asks.push({
      key: "plan:old-1", group: "asks", kind: "plan", label: "Plan", where: "acme/api", title: "Move the nightly export to the new queue", why: "A plan waits for your OK.",
      since: ago(245 * 24 * 60), who: null, by_coderhelm: true, action: { label: "Open", href: "/plans/detail?id=old-1" }, href: "/plans/detail?id=old-1",
    });
    body.needs.asks.push({
      key: "run:run_code", group: "asks", kind: "question", label: "Question", where: "BOOK-130 · acme/web", title: "Fix CI after `cd381bd`", why: "CoderHelm asks: reply `@coderhelm fix ci` or pick a fix.",
      since: ago(15), who: null, by_coderhelm: true, action: { label: "Answer", href: "/foryou/answer?run=run_code" }, href: "/runs/detail?id=run_code", run_id: "run_code",
    });
  }
  if (opts.planAsk) {
    body.needs.asks.unshift({
      key: "run:run_112p", group: "asks", kind: "plan", label: "Plan", where: "BOOK-112 · acme/web", title: "Add an empty state to the saved carts list",
      why: "CoderHelm wrote the plan and waits for your OK before coding.", since: ago(4), who: null, by_coderhelm: true,
      action: { label: "Review plan", href: "/foryou/answer?run=run_112p" }, href: "/runs/detail?id=run_112p", run_id: "run_112p", ticket: "BOOK-112",
    });
    body.header.needs += 1;
  }
  opts.mutate?.(body);
  await page.route((url) => url.hostname === "localhost" && /^\/api\/runs\/[^/]+\/answer$/.test(url.pathname), (route) => {
    const req = route.request();
    sent.push({ method: req.method(), path: new URL(req.url()).pathname, body: req.postData() ?? "" });
    return json(route, { status: "queued", run_id: "run_112q", continued_run_id: "run_112q" }, 202);
  });
  let given = false;
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/foryou"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    if (m !== "GET") sent.push({ method: m, path: p, body: req.postData() ?? "" });
    if (p === "/api/foryou/stuck") {
      if (opts.stuckDelay) await new Promise((r) => setTimeout(r, opts.stuckDelay));
      if (opts.stuck === "old") return json(route, { error: "Not found" }, 404);
      if (opts.stuck === "fail") return json(route, { error: "Navigator couldn't be read." }, 500);
      return json(route, opts.stuck ?? { state: "ok", detail: "", items: [], later: [], as_of: ago(0), stale: false });
    }
    if (p === "/api/foryou") {
      if (pickedNow) {
        // A pick links this person: their sprint fills.
        body = JSON.parse(JSON.stringify(body));
        const busy = stateBody("busy");
        body.sprint = busy.sprint;
        body.accounts.jira = { state: "linked", name: "Dana Ortiz", account_id: "557058:dana0001", method: "manual", identity: "linked", suggestion: null };
      }
      if (state === "loading") await new Promise((r) => setTimeout(r, 60_000));
      if (state === "error") return json(route, { error: "The pull request records couldn't be read." }, 500);
      if (state === "old") return json(route, { error: "Not found" }, 404);
      // A poll that shows the current version gets nothing back.
      const since = new URL(req.url()).searchParams.get("since");
      if (since && body.version && since === body.version) return route.fulfill({ status: 304 });
      if (given) {
        body = JSON.parse(JSON.stringify(body));
        const t = body.sprint.tickets.find((x) => x.key === "BOOK-112");
        if (t) {
          t.delegated = { run_id: opts.giveStarting ? null : "run_112a", status: opts.giveStarting ? "starting" : "running", stage: opts.giveStarting ? "starting" : "planning", label: opts.giveStarting ? "Starting" : "Planning", waiting_on_you: false, plan_first: false }
          t.fit = null;
        }
        body.suggestions = body.suggestions.filter((s) => s.key !== "give:BOOK-112");
        if (!opts.giveStarting && !body.working.some((w) => w.run_id === "run_112a")) {
          body.working.unshift({ run_id: "run_112a", ticket: "BOOK-112", repo: "acme/web", title: "Add an empty state to the saved carts list", started_at: ago(0), stage: "planning" as const, stage_label: "Planning", note: "CoderHelm is planning the change.", waiting_on_you: false, plan_first: false, owner: "you", delegate: "CoderHelm", pr: null, href: "/runs/detail?id=run_112a" });
          body.header.working = body.working.length;
        }
      }
      return json(route, body);
    }
    if (p === "/api/foryou/plan") {
      const run = new URL(req.url()).searchParams.get("run");
      return json(route, run === "run_112p" ? PLAN_112 : run === "run_097a" ? PLAN_097 : { run_id: run, ticket: null, status: "running", ready: false, awaiting_ok: null, plan: { repos: [], files: [], tests: [], done: 0, total: 0 } });
    }
    if (p === "/api/foryou/nudge") {
      const b = JSON.parse(req.postData() || "{}");
      const w = body.waiting.find((x) => x.pr?.repo === b.repo && x.pr?.number === b.number);
      if (m === "POST" && w?.nudge) {
        w.nudge.sent = { to: w.nudge.to ?? "", by: "dana-ortiz", at: Math.floor(Date.now() / 1000), mine: true, comment_url: `https://github.com/${b.repo}/pull/${b.number}#issuecomment-2`, until: Math.floor(Date.now() / 1000) + 86_400 };
        return json(route, { nudged: true, to: w.nudge.to, comment_url: w.nudge.sent.comment_url, until: w.nudge.sent.until, effect: `Reminded @${w.nudge.to} on GitHub. Undo takes the comment back.` });
      }
      if (m === "DELETE" && w?.nudge) {
        w.nudge.sent = null;
        return json(route, { undone: true, effect: "The reminder is taken back." });
      }
      return json(route, { error: "There's no nudge to undo." }, 404);
    }
    if (p === "/api/foryou/prefs") {
      const b = JSON.parse(req.postData() || "{}");
      if (b.layout) body.prefs.layout = b.layout;
      if (b.unmute) body.prefs.muted_kinds = body.prefs.muted_kinds.filter((k: string) => !b.unmute.includes(k));
      return json(route, { layout: body.prefs.layout, muted_kinds: body.prefs.muted_kinds });
    }
    if (p === "/api/foryou/items") {
      const b = JSON.parse(req.postData() || "{}");
      return json(route, b.action === "undo" ? { undone: true } : b.action === "snooze" ? { snoozed_until: ahead(1) } : { done: true });
    }
    if (p === "/api/foryou/suggestions") {
      const b = JSON.parse(req.postData() || "{}");
      if (b.action === "reason") {
        const s = body.suggestions.find((x) => x.key === b.key);
        const r = s?.dismiss_reasons.find((x) => x.code === b.reason);
        if (b.reason === "dont_suggest_kind" && s) body.prefs.muted_kinds = [...body.prefs.muted_kinds, s.kind_words];
        return json(route, { effect: r?.effect ?? "Hidden." });
      }
      if (b.action === "accept") return json(route, { added: true, effect: "You are reviewing it." });
      if (b.action === "snooze") return json(route, { snoozed_until: ahead(1), effect: "Snoozed. It comes back only if it still applies." });
      if (b.action === "undo") return json(route, { undone: true });
      return json(route, { effect: "Hidden." });
    }
    if (p === "/api/foryou/give") {
      if (m === "GET") {
        return json(route, {
          key: "BOOK-112", title: "Add an empty state to the saved carts list", points: 2,
          fit: body.sprint.tickets.find((t) => t.key === "BOOK-112")?.fit ?? fitGood([], "UI changes"),
          repos: ["acme/web"], repo_source: "label", files: ["web/src/carts/SavedCartsList.tsx", "web/src/carts/__tests__/"],
          criteria: ["The saved carts list says it is empty when there are none", "Browse books links to the catalog page", "Zero carts and one cart are both tested"],
          plan: opts.planWritten
            ? { available: true, run_id: "run_112p", text: "The plan CoderHelm's planner wrote for this ticket, before any code.", view: PLAN_112.plan }
            : { available: false, text: 'CoderHelm writes its plan from the ticket and the code before any change. With "Pause after the plan" it plans only, then shows you every step, file and test for your OK before it codes.' },
          plan_first_default: false, owner: "you", delegate: "CoderHelm",
          effect: "The ticket stays assigned to you in Jira. CoderHelm opens one pull request on its own branch, and someone other than you approves it. You can stop it at any time.",
        });
      }
      given = true;
      const b = JSON.parse(req.postData() || "{}");
      return json(route, { state: "starting", ticket: b.key, plan_first: !!b.plan_first, owner: "you", delegate: "CoderHelm", message: `CoderHelm picked up ${b.key}. You stay the owner.` }, 202);
    }
    if (p === "/api/foryou/link/jira") {
      if (m === "DELETE") return json(route, { unlinked: true });
      // Jira sends the code a moment later: the page then reads the link.
      if (opts.linkFlips) {
        body = JSON.parse(JSON.stringify(body));
        body.accounts.jira = { state: "linked", name: "Dana Ortiz", method: "code", identity: "linked", suggestion: null };
      }
      return json(route, { code: "K7QF-2MXA-9RTB-HC4D", expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), steps: ["Open any issue in Jira.", "Open the issue's ••• menu and choose Link my CoderHelm account.", "Paste this code and choose Link my account."], atlassian: !!opts.atlassian });
    }
    if (p === "/api/foryou/link/jira/not-me") return json(route, { ok: true });
    if (p === "/api/foryou/link/jira/search") {
      const words = (new URL(req.url()).searchParams.get("q") ?? "").toLowerCase();
      const all = [
        { account_id: "557058:dana0001", name: "Dana Ortiz", email_hint: "d***@acme.example", current: false, reason: "Your email dortiz looks like Dana Ortiz", confident: true },
        { account_id: "557058:lee0002", name: "Lee Park", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
        { account_id: "557058:sam0003", name: "Sam Roe", email_hint: "", current: false, reason: "Not linked to anyone yet", confident: false },
      ];
      return json(route, { users: words.length < 2 ? all : all.filter((u) => u.name.toLowerCase().includes(words)) });
    }
    if (p === "/api/foryou/link/jira/pick") {
      pickedNow = true;
      return json(route, { linked: true, account_id: "557058:dana0001", name: "Dana Ortiz", method: "manual", identity: "linked", confirm: null });
    }
    return json(route, { error: "Not mocked" }, 404);
  });
}

export async function openForYou(page: Page, state: ForYouState = "busy", viewport = { width: 1440, height: 900 }, sent: Sent[] = [], opts: { giveStarting?: boolean; decisions?: boolean; planAsk?: boolean; planWritten?: boolean; linkFlips?: boolean; atlassian?: boolean; staleAndAlike?: boolean; mutate?: (b: ForYou) => void; stuck?: StuckSlice | "fail" | "old"; stuckDelay?: number; open?: string[] } = {}) {
  await mockForYou(page, state, sent, opts);
  // Folds the person left open on this device. The checks of what is inside
  // a fold start with them all open; `open: []` is the page as a first visit shows it.
  const open = opts.open ?? ["sprint", "suggested", "later", "stats"];
  await page.addInitScript((ids) => window.localStorage.setItem("coderhelm.foryou.open", JSON.stringify(ids)), open);
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.setViewportSize(viewport);
  await page.goto("/foryou");
}

/** Opens the sheet with both connected accounts. */
export async function openAccounts(page: Page): Promise<void> {
  await page.getByTestId("fy-accounts-open").click();
  await page.getByTestId("fy-accounts").waitFor();
}

/** Opens a ••• menu (a row's, an offer's or the page's) and picks what it holds. */
export async function pickFromMenu(page: Page, inside: Page | Locator, item: string | RegExp, button: string | RegExp = /^More /): Promise<void> {
  await inside.getByRole("button", { name: button }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** For you with nothing waiting, for pages whose own mocks only need the menu's count read answered. */
export function quietForYou(): ForYou {
  return stateBody("quiet");
}

type Need = ForYou["needs"]["reviews"][number];
const need = (n: Partial<Need> & Pick<Need, "key" | "group" | "kind" | "label" | "where" | "title" | "why">): Need => ({ since: ago(60), who: null, action: null, href: null, ...n }) as Need;

/** One item per new signal, the invented bookstore team's. Dana is the viewer. */
export const SIGNALS = {
  mainRed: need({
    key: "main_red:acme/api", group: "fix", kind: "main_red", label: "Main is red", where: "acme/api",
    title: "main is red in acme/api since 14:10: test (api) failing after #412 (yours)", why: "Your merge of #412 started it. You and the code owners of api/orders see this.",
    since: ago(95), action: { label: "Open failing check", href: "https://github.com/acme/api/commit/b2c3d4e/checks" },
    more: [{ label: "Ask CoderHelm to fix", op: "fix" }, { label: "Revert", op: "revert" }],
  }),
  deployFailed: need({
    key: "deploy_failed:acme/web:d41", group: "fix", kind: "deploy_failed", label: "Deploy failed", where: "acme/web",
    title: "The production deploy after your merge of #488 failed at the migrate step", why: "Your merge of #488 was in this deploy.", since: ago(50),
    action: { label: "Open the deploy", href: "https://github.com/acme/web/actions/runs/41" },
  }),
  changeWorse: need({
    key: "worse:acme/web#488", group: "fix", kind: "change_worse", label: "Worse after deploy", where: "acme/web",
    title: "Something got worse after #488 was deployed", why: "1 new error in /ecs/web that the same hours of earlier days didn't have.", since: ago(45),
    action: { label: "Open pull request", href: "https://github.com/acme/web/pull/488" },
    more: [{ label: "Fix with CoderHelm", op: "fix" }, { label: "Revert", op: "revert" }], pr: { repo: "acme/web", number: 488 },
  }),
  securitySla: need({
    key: "security_sla:acme/billing:7", group: "fix", kind: "security_sla", label: "Security alert past its deadline", where: "acme/billing",
    title: "Critical alert in jsonwebtoken, open 9 days (deadline was 7)", why: "You own acme/billing.", since: ago(60 * 24 * 2),
    action: { label: "Open the alert", href: "https://github.com/acme/billing/security/dependabot/7" },
  }),
  sprintRisk: need({
    key: "sprint_risk:BOOK-121", group: "fix", kind: "sprint_risk", label: "Sprint at risk", where: "BOOK-121",
    title: "Add the gift message to the receipt: the sprint ends in 1 day and no pull request exists", why: "Assigned to you, not started.", since: ago(60 * 20),
    action: { label: "Open ticket", href: "https://acme.atlassian.net/browse/BOOK-121" },
  }),
  checksFailing: need({
    key: "pr:acme/api#479", group: "returned", kind: "checks_failing", label: "Checks failing", where: "acme/api#479",
    title: "Return 409 when a cart is already checked out", why: "api-integration failed after your last push.", since: ago(40),
    action: { label: "Open checks", href: "https://github.com/acme/api/pull/479/checks" }, pr: { repo: "acme/api", number: 479 },
  }),
  needsMergeMain: need({
    key: "pr:acme/web#470", group: "returned", kind: "needs_merge_main", label: "Conflicts with main", where: "acme/web#470",
    title: "Move the coupon field above the order total", why: "Main changed under your pull request.", since: ago(200),
    files: ["web/src/cart.tsx", "web/src/coupon.tsx"], action: { label: "Resolve", href: "https://github.com/acme/web/pull/470" }, pr: { repo: "acme/web", number: 470 },
  }),
  readyToMerge: need({
    key: "pr:acme/web#491", group: "returned", kind: "ready_to_merge", label: "Ready to merge", where: "acme/web#491",
    title: "Show gift card balance on the order page", why: "Approved and green. This repo needs a person to merge.", since: ago(30),
    action: { label: "Open", href: "https://github.com/acme/web/pull/491" }, more: [{ label: "Merge", op: "merge" }], pr: { repo: "acme/web", number: 491 },
  }),
  approvalDismissed: need({
    key: "pr:acme/billing#215", group: "returned", kind: "approval_dismissed", label: "Approval dismissed", where: "acme/billing#215",
    title: "Round tax per line instead of per invoice", why: "Your push dismissed @mara's approval. @mara needs to approve again.", since: ago(70),
    action: { label: "Open", href: "https://github.com/acme/billing/pull/215" }, pr: { repo: "acme/billing", number: 215 },
  }),
  reReview: need({
    key: "pr:acme/web#482", group: "reviews", kind: "re_review", label: "Review again", where: "acme/web#482",
    title: "Show gift card balance on the order page", why: "@theo pushed after your review.", since: ago(120), who: "theo",
    changed: { commits: 3, files: ["web/src/cart.tsx", "web/src/balance.tsx"], since_review_at: ago(60 * 26) },
    action: { label: "Review", href: "/foryou/pr?repo=acme%2Fweb&number=482" }, pr: { repo: "acme/web", number: 482 },
  }),
  updateHeld: need({
    key: "update_held:1.9.0", group: "asks", kind: "update_held", label: "Update held", where: "Your install",
    title: "CoderHelm 1.9.0 waits for your approval", why: "Admins approve install updates.", since: ago(300), admin: true,
    action: { label: "Review the update", href: "/settings/updates" },
  }),
  mergeBlocked: need({
    key: "merge_blocked:acme/api#481", group: "asks", kind: "merge_blocked", label: "Merge blocked", where: "acme/api#481",
    title: "Backfill order totals", why: "Blocked: a required check has not run on the last push.", since: ago(150), admin: true,
    action: { label: "Open", href: "https://github.com/acme/api/pull/481" }, pr: { repo: "acme/api", number: 481 },
  }),
};

export const ON_IT = { who: "CoderHelm", what: "a fix PR is open: acme/api#415", href: "https://github.com/acme/api/pull/415", since: ago(20) };

/** Puts `items` into the page's groups and sets the counts, replacing what the busy page had. */
export function withSignals(b: ForYou, items: Need[], extra: { waiting_summary?: ForYou["waiting_summary"]; waiting?: ForYou["waiting"]; keep?: boolean } = {}): void {
  const g = { fix: [] as Need[], reviews: [] as Need[], returned: [] as Need[], asks: [] as Need[] };
  for (const i of items) g[i.group as keyof typeof g].push(i);
  b.needs = { fix: g.fix, reviews: g.reviews, suggested_reviews: [], returned: g.returned, asks: g.asks };
  b.withdrawn = [];
  // A run paused on a question that is not among `items` would add a row of its own.
  b.working = b.working.filter((w) => !w.waiting_on_you || items.some((i) => i.run_id === w.run_id));
  b.waiting = extra.waiting ?? [];
  b.waiting_summary = extra.waiting_summary;
  const n = items.length;
  b.header = { needs: n, working: b.working.length, waiting: b.waiting.length };
  b.stats.waiting_on_you = { count: n, oldest: items[0] ? { where: items[0].where, since: items[0].since ?? ago(60) } : null };
}
