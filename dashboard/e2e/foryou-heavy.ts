import type { ForYou } from "../src/lib/foryou";
import { ago } from "./foryou-data";

// A heavy week for Dana, invented: many plans waiting for an OK (most of them
// months old), many open security findings, a handful of her own pull
// requests, reviews nobody asked her for, one paused run and a sprint of
// tickets that mostly need a plan first. It is shaped like a long-lived
// install's page, so the redesign is checked against volume, not a demo.

const DAY = 24 * 60;

const PLAN_TITLES = [
  "Move the nightly stock export to the new queue",
  "Cache the catalog search results for a minute",
  "Send the refund email from the billing service",
  "Split the order page into smaller parts",
  "Rename the coupon tables to match the API",
  "Retry webhook deliveries with backoff",
  "Show the shipping estimate on the cart page",
  "Store gift card balances in cents",
  "Add a health check to the search worker",
  "Drop the old wishlist endpoint",
];
const PLAN_AGES = [234, 114, 113, 90, 86, 77, 23, 23, 22, 17];

const PACKAGES = ["left-pad-ish", "tiny-json", "url-parse-lite", "yaml-mini", "fast-glob-lite", "date-fmt", "img-size", "md-lite"];

export function heavyWeek(b: ForYou): void {
  b.needs.reviews = [];
  b.needs.asks = PLAN_TITLES.map((title, i) => ({
    key: `plan:p${i}`, group: "asks" as const, kind: "plan", label: i % 3 ? "Plan needs you" : "Approve plan", where: i % 2 ? "acme/web" : "acme/api", title, why: "",
    since: ago(PLAN_AGES[i] * DAY), who: null, by_coderhelm: true, action: { label: "Open plan", href: `/plans/detail?id=p${i}` }, href: `/plans/detail?id=p${i}`,
  }));
  for (let i = 0; i < 46; i++) {
    const pkg = PACKAGES[i % PACKAGES.length];
    b.needs.asks.push({
      key: `security:f${i}`, group: "asks", kind: "security", label: "Security", where: ["acme/web", "acme/api", "acme/billing"][i % 3],
      title: `P1 ${pkg} 1.${i % 7}.0: a crafted input can slow the parser. No fixed version yet`, why: "",
      since: ago((3 + (i % 20)) * DAY), who: null, action: { label: "Fix or dismiss", href: `/security/detail?id=f${i}` }, href: `/security/detail?id=f${i}`,
    });
  }
  b.needs.returned = [
    { key: "pr:acme/web#224", group: "returned", kind: "draft", label: "Draft", where: "acme/web#224", title: "Try a lighter font on the receipts", why: "Still a draft.", since: ago(284 * DAY), who: null, action: { label: "Open", href: "https://github.com/acme/web/pull/224" }, href: "https://github.com/acme/web/pull/224", pr: { repo: "acme/web", number: 224 } },
    { key: "pr:acme/web#552", group: "returned", kind: "needs_merge_main", label: "Behind main", where: "acme/web#552", title: "Show stock on the wishlist", why: "It conflicts with main in web/src/wishlist/List.tsx. Update it from main before it can merge.", since: ago(2 * DAY), who: null, action: { label: "Update from main", href: "https://github.com/acme/web/pull/552" }, href: "https://github.com/acme/web/pull/552", pr: { repo: "acme/web", number: 552 }, files: ["web/src/wishlist/List.tsx"] },
    { key: "pr:acme/api#634", group: "returned", kind: "approval_dismissed", label: "Approval dismissed", where: "acme/api#634", title: "Paginate the orders export", why: "A new push dismissed @mara's approval. Ask for it again.", since: ago(2 * DAY), who: "mara", action: { label: "Open pull request", href: "https://github.com/acme/api/pull/634" }, href: "https://github.com/acme/api/pull/634", pr: { repo: "acme/api", number: 634 } },
    { key: "pr:acme/billing#373", group: "returned", kind: "ready_to_merge", label: "Ready to merge", where: "acme/billing#373", title: "Round tax per line instead of per invoice", why: "Approved and every check passed. Merge it when you are ready.", since: ago(90), who: null, action: { label: "Open pull request", href: "https://github.com/acme/billing/pull/373" }, href: "https://github.com/acme/billing/pull/373", pr: { repo: "acme/billing", number: 373 }, more: [{ label: "Merge", op: "merge" }] },
  ];
  b.needs.suggested_reviews = [25, 17, 1, 1, 1].map((d, i) => ({
    key: `pr:acme/web#${613 + i}`, group: "reviews" as const, kind: "not_requested", label: "Not requested of you", where: `acme/web#${613 + i}`, title: `Bump the build tools, part ${i + 1}`,
    why: "No reviewer yet", since: ago(d * DAY), who: "jun", action: null, href: `https://github.com/acme/web/pull/${613 + i}`, suggested: true, pr: { repo: "acme/web", number: 613 + i },
  }));
  b.suggestions = b.needs.suggested_reviews.map((r) => ({
    key: `review:${r.where}`, kind: "review" as const, target: r.key, text: `Review ${r.where} before Monday`, action: "Add to my reviews", href: r.href ?? undefined,
    reason: "You changed package.json in 2 of your merged pull requests here; no reviewer yet", evidence: [{ text: `${r.where} changes package.json` }],
    effect: "Adds you as a reviewer on GitHub. No comment is posted.", effort: "40 lines, about 4 min", as_of: ago(1), kind_words: "review suggestions", dismiss_reasons: [],
  }));
  b.suggestion_summary = { count: 5, kinds: [{ kind: "review", count: 5, text: "5 reviews before Monday" }], top: [], batch: null };
  b.withdrawn = [];
  b.working = [
    { run_id: "run_p1", ticket: null, repo: "acme/api", title: "Add an index for the orders lookup", started_at: ago(3 * DAY), stage: "waiting", stage_label: "Paused", note: "Paused by a teammate while the database change is reviewed.", waiting_on_you: false, plan_first: false, owner: "you", delegate: "CoderHelm", pr: null, href: "/runs/detail?id=run_p1" },
  ];
  b.waiting = [
    { key: "pr:acme/api#640", where: "acme/api#640", title: "Log slow checkout requests", next: { who: null, what: "CoderHelm is working on it", turn: "coderhelm" }, since: ago(3 * DAY), href: "https://github.com/acme/api/pull/640", pr: { repo: "acme/api", number: 640 }, nudge: { to: null, sent: null } },
  ];
  b.later = [105, 32, 32, 41, 42, 29, 29].map((d, i) => ({ key: `jira:BOOK-0${40 + i}`, later: "not_in_sprint" as const, title: `Older ticket ${i + 1} from the backlog`, where: `BOOK-0${40 + i}`, since: ago(d * DAY), href: `https://acme.atlassian.net/browse/BOOK-0${40 + i}` }));
  b.unowned = { count: 4, items: [3, 3, 3, 24].map((d, i) => ({ key: `run:u${i}`, title: `A run nobody started ${i + 1}`, where: "acme/web", reason: "Its ticket has no assignee", since: ago(d * DAY), href: `/runs/detail?id=u${i}` })) };
  const maybe = (key: string, title: string) => ({ key, title, url: `https://acme.atlassian.net/browse/${key}`, status: "To Do", status_category: "new", stage: "to_plan" as const, points: 3, type: "Story", repos: ["acme/web"], repo_source: "label",
    fit: { band: "maybe" as const, label: "Maybe (plan first)", kind: "stories", why: ["Small: 3 pt"], missing: ["No acceptance criteria yet"], excluded: null }, delegated: null, note: null });
  b.sprint.tickets = [
    maybe("BOOK-131", "Let customers pause a subscription"),
    maybe("BOOK-132", "Show the last order on the account page"),
    maybe("BOOK-133", "Email a receipt when a refund lands"),
    { key: "BOOK-134", title: "Rotate the payment provider signing keys", url: "https://acme.atlassian.net/browse/BOOK-134", status: "To Do", status_category: "new", stage: "to_plan", points: 5, type: "Story", repos: ["acme/billing"], repo_source: "label", fit: { band: "not", label: "Not suggested", kind: "stories", why: [], missing: ["It is security work"], excluded: "security" }, delegated: null, note: null },
    { key: "BOOK-135", title: "Speed up the catalog search", url: "https://acme.atlassian.net/browse/BOOK-135", status: "In progress", status_category: "indeterminate", stage: "building", points: 5, type: "Story", repos: ["acme/api"], repo_source: "label", fit: null, delegated: null, note: null },
    { key: "BOOK-136", title: "Add a dark theme to the receipts", url: "https://acme.atlassian.net/browse/BOOK-136", status: "In progress", status_category: "indeterminate", stage: "building", points: 3, type: "Story", repos: ["acme/web"], repo_source: "label", fit: null, delegated: null, note: null },
    { key: "BOOK-137", title: "Paginate the orders export", url: "https://acme.atlassian.net/browse/BOOK-137", status: "In review", status_category: "indeterminate", stage: "in_review", points: 3, type: "Story", repos: ["acme/api"], repo_source: "label", fit: null, delegated: null, note: null },
  ] as ForYou["sprint"]["tickets"];
  b.stats.review_turnaround = null;
  b.decisions_read = { plans: true, security: true };
  b.header = { needs: 14, working: 1, waiting: 1 };
}
