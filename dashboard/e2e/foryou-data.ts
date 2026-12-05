import type { Page, Route } from "@playwright/test";
import type { ForYou } from "../src/lib/foryou";
import { hideDevOverlay, mockInbox, skipLanding } from "./inbox-data";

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
          since: ago(28 * 60), who: "theo", action: { label: "Review", href: "/inbox/pr?repo=acme%2Fweb&number=482" }, href: "https://github.com/acme/web/pull/482",
          pr: { repo: "acme/web", number: 482 },
        },
        {
          key: "pr:acme/billing#215", group: "reviews", kind: "re_review", label: "Review requested", where: "acme/billing#215",
          title: "Round tax per line instead of per invoice", why: "@mara approved. @jun still asked you to look at invoice.ts.",
          since: ago(180), who: "jun", action: { label: "Review", href: "/inbox/pr?repo=acme%2Fbilling&number=215" }, href: "https://github.com/acme/billing/pull/215",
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
          action: { label: "Answer", href: "/inbox/answer?run=run_101a" }, href: "/runs/detail?id=run_101a", run_id: "run_101a", ticket: "BOOK-101",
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
          fit: { band: "not", label: "Not suggested", kind: "stories", why: [], missing: ["It is security work, which CoderHelm is never suggested for: it needs a person's judgment"], excluded: "security" },
          delegated: null, note: null,
        },
      ],
    },
    working: [
      { run_id: "run_097a", ticket: "BOOK-097", repo: "acme/web", title: "Add a gift-wrap note to the order confirmation", started_at: ago(38), stage: "ci", stage_label: "CI round 2", note: "Round 1 failed one snapshot test. CoderHelm is updating it.", waiting_on_you: false, plan_first: false, owner: "you", delegate: "CoderHelm", pr: { url: "https://github.com/acme/web/pull/491", number: "491" }, href: "/runs/detail?id=run_097a" },
      { run_id: "run_101a", ticket: "BOOK-101", repo: "acme/api", title: "Store stock counts as whole numbers", started_at: ago(70), stage: "waiting", stage_label: "Waiting on you", note: "", waiting_on_you: true, plan_first: false, owner: "you", delegate: "CoderHelm", pr: null, href: "/runs/detail?id=run_101a" },
    ],
    waiting: [
      { key: "pr:acme/api#477", where: "acme/api#477", title: "Paginate the orders export", next: { who: "mara", what: "review requested", turn: "person" }, since: ago(30 * 60), href: "https://github.com/acme/api/pull/477", nudge_href: "https://github.com/acme/api/pull/477" },
      { key: "pr:acme/billing#212", where: "acme/billing#212", title: "Show proration when a plan changes", next: { who: "theo", what: "replying to your comment", turn: "person" }, since: ago(180), href: "https://github.com/acme/billing/pull/212" },
      { key: "pr:acme/web#486", where: "acme/web#486", title: "Show the estimated delivery date at checkout", next: { who: "jun", what: "review of CoderHelm's PR for your BOOK-093", turn: "person" }, since: ago(50), by_coderhelm: true, href: "https://github.com/acme/web/pull/486" },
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
    accounts: { github: { state: "linked", login: "dana-ortiz" }, jira: { state: "linked", name: "Dana Ortiz", suggestion: null } },
    prefs: { layout: { order: ["needs", "sprint", "working", "waiting", "later"], rail: ["stats", "accounts"], hidden: [], landing: "" }, muted_kinds: [] },
    synced_at: ago(1),
    sources: [],
  };
  return b as unknown as ForYou;
}

export type ForYouState = "busy" | "quiet" | "partial" | "nc" | "loading" | "error" | "old" | "empty_sprint" | "app_old";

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
    b.sprint = { state: "not_linked", detail: "your Jira account isn't linked to CoderHelm yet", meta: null, tickets: [] };
    b.accounts.jira = { state: "not_linked", name: null, suggestion: { account_id: "557058:dana0001", name: "Dana Ortiz", why: "Seen in Jira with your sign-in email. Not linked: saying yes gives you a code to link it from Jira." } }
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
export async function mockForYou(page: Page, state: ForYouState = "busy", sent: Sent[] = [], opts: { giveStarting?: boolean; decisions?: boolean } = {}) {
  // Plans and security findings waiting on Dana come from their own
  // endpoints; empty unless a test asks for them.
  await mockInbox(page, state === "old" ? {} : opts.decisions ? {} : { plans: "empty", security: "empty" });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/me", (route) =>
    json(route, { user_id: "u_dana", team_id: "t_acme", github_login: state === "nc" ? null : "dana-ortiz", email: "dana@example.com", name: "Dana Ortiz", avatar_url: "", role: "member", mfa_enabled: false, platform_admin: false, flags: {} }),
  );
  let body = stateBody(state);
  let given = false;
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/foryou"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const m = req.method();
    if (m !== "GET") sent.push({ method: m, path: p, body: req.postData() ?? "" });
    if (p === "/api/foryou") {
      if (state === "loading") await new Promise((r) => setTimeout(r, 60_000));
      if (state === "error") return json(route, { error: "The pull request records couldn't be read." }, 500);
      if (state === "old") return json(route, { error: "Not found" }, 404);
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
          plan: { available: false, text: 'CoderHelm writes its plan first, from the ticket and the code, before any change. With "Pause after the plan" it waits for your OK on the run page before it codes.' },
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
      return json(route, { code: "K7QF-2MXA-9RTB-HC4D", expires_at: ahead(0.01), steps: ["Open any issue in Jira.", "Open the issue's ••• menu and choose Link my CoderHelm account.", "Paste this code and choose Link my account."] });
    }
    if (p === "/api/foryou/link/jira/not-me") return json(route, { ok: true });
    return json(route, { error: "Not mocked" }, 404);
  });
}

export async function openForYou(page: Page, state: ForYouState = "busy", viewport = { width: 1440, height: 900 }, sent: Sent[] = [], opts: { giveStarting?: boolean; decisions?: boolean } = {}) {
  await mockForYou(page, state, sent, opts);
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.setViewportSize(viewport);
  await page.goto("/foryou");
}
