import type { ForYou, NeedItem, Ticket, WaitingItem } from "../src/lib/foryou";

// A full week for an invented bookstore team: a dozen reviews with long
// titles, plans, a finding, runs at work and a sprint, all at once. Every
// name, number and title is made up.

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const H = 60;
const D = 24 * 60;

const REVIEWS: [title: string, where: string, who: string, lines: number, mins: number][] = [
  ["Show gift card balance on the order page", "acme/web#482", "theo", 84, D + 4 * H],
  ["Retry webhook deliveries with backoff, and write down which tenant was skipped and why so support can answer without asking an engineer", "acme/api#612", "jun", 312, D + H],
  ["Round tax per line instead of per invoice", "acme/billing#215", "mara", 46, 22 * H],
  ["Split the invoice PDF by billing period for annual plans", "acme/billing#221", "priya", 520, 20 * H],
  ["Rename the orders table columns without breaking the reporting views that read them", "acme/api#615", "samir", 190, 9 * H],
  ["Cache shipping rates per postcode and clear them when a carrier changes its table", "acme/api#618", "marco", 140, 7 * H],
  ["Add a health check to the export worker", "acme/api#621", "keiko", 38, 5 * H],
  ["Fix the date picker on small screens", "acme/web#624", "tomas", 22, 4 * H],
  ["Paginate the orders export", "acme/api#627", "ayesha", 260, 3 * H + 20],
  ["Store stock counts as whole numbers in the warehouse feed", "acme/api#630", "jun", 74, 3 * H],
  ["Show the estimated delivery date at checkout", "acme/web#633", "theo", 118, H],
];

/** `sizes`: the newer server's review sizes, and the team's own review time. */
export function fullWeek(b: ForYou, opts: { sizes?: boolean } = {}): void {
  const action = (label: string, href: string) => ({ label, href });
  b.needs.reviews = REVIEWS.map(([title, where, who, lines, mins]) => {
    const [repo, n] = where.split("#");
    return {
      key: `pr:${where}`, group: "reviews", kind: "needs_review", label: "Review requested", where, title, why: `@${who} asked for your review.`,
      since: ago(mins), who, action: action("Review", `/foryou/pr?repo=${encodeURIComponent(repo)}&number=${n}`), href: `https://github.com/${repo}/pull/${n}`, pr: { repo, number: Number(n) },
      ...(opts.sizes ? { size: { lines, minutes: Math.max(5, Math.round(lines / 50) * 5) } } : {}),
    } as NeedItem;
  });
  const plan = (id: string, title: string, where: string, mins: number): NeedItem => ({
    key: `plan:${id}`, group: "asks", kind: "plan", label: "Plan", where, title, why: "A plan waits for your OK.", since: ago(mins), who: null, by_coderhelm: true,
    action: action("Read plan", `/plans/detail?id=${id}`), href: `/plans/detail?id=${id}`,
  });
  b.needs.asks.push(
    plan("p1", "Move book search to its own service", "acme/api", 6 * H),
    plan("p2", "Split the billing service", "acme/api", 2 * H),
    plan("p3", "Save the weekly stock report", "acme/web, copy 1", 90),
    plan("p4", "Save the weekly stock report", "acme/web, copy 2", 80),
    plan("p5", "Save the weekly stock report", "acme/web, copy 3", 70),
    {
      key: "security:f1", group: "asks", kind: "security", label: "High", where: "acme/web", title: "Prototype pollution in bookshelf-parser 2.1.0", why: "Your code reaches the affected function. No fixed version yet.",
      since: ago(2 * D), who: null, action: action("Decide", "/security/detail?id=f1"), href: "/security/detail?id=f1",
    },
    plan("p-old", "Move the nightly export to the new queue", "acme/api", 45 * D),
  );
  const waitTitles = ["Move the address autocomplete behind the new gateway", "Add a health check to the stock worker", "Clear cached shipping rates every night", "Fix the receipt email's repeated billing address", "Rename the orders table columns", "Retry the nightly export when the queue is full", "Show delivery windows at checkout", "Fix the refund email's help link", "Store gift card balances in cents"];
  b.waiting.push(
    ...waitTitles.map((title, i): WaitingItem => {
      const repo = `acme/${["web", "api", "billing"][i % 3]}`;
      const who = ["priya", "samir", "marco"][i % 3];
      return { key: `pr:${repo}#${500 + i * 3}`, where: `${repo}#${500 + i * 3}`, title, next: { who, what: "review requested", turn: "person" }, since: ago((2 + i) * H), href: `https://github.com/${repo}/pull/${500 + i * 3}`, pr: { repo, number: 500 + i * 3 }, nudge: { to: who, sent: null } };
    }),
  );
  b.working.push({
    run_id: "run_125a", ticket: "BOOK-125", repo: "acme/web", title: "Show a stock warning when a cart holds the last copy", started_at: ago(12), stage: "coding", stage_label: "Coding", note: "Step 2 of 5: the cart warning.",
    waiting_on_you: false, plan_first: false, owner: "you", delegate: "CoderHelm", pr: null, href: "/runs/detail?id=run_125a",
  });
  const t: Ticket = {
    key: "BOOK-125", title: "Show a stock warning when a cart holds the last copy", url: "https://acme.atlassian.net/browse/BOOK-125", status: "To Do", status_category: "new", points: 3, type: "Story", repos: ["acme/web"], repo_source: "label", fit: null,
    delegated: { run_id: "run_125a", status: "running", stage: "coding", label: "Coding", waiting_on_you: false, plan_first: false }, note: null,
  };
  b.sprint.tickets.push(t);
  b.header = { needs: 0, working: b.working.length, waiting: b.waiting.length };
  if (opts.sizes) b.stats.team_review = { median_secs: 22_000, reviews: 64, days: 28 };
}
