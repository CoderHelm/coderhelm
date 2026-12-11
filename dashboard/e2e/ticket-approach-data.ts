import type { Page, Route } from "@playwright/test";
import { ago, mockCourse, type Sent } from "./navigator-data";
import { hideDevOverlay, skipLanding } from "./needs-data";
import type { Approach, ApproachView, TicketDetails } from "../src/lib/tickets";

// A ticket's details and its approach as the server answers them, for the
// drawer's specs. Invented data: team Acme, ACME tickets.

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export const APPROACH: Approach = {
  summary: "Show the address the customer saved on the email receipt, read from their saved addresses rather than the order's shipping copy.",
  steps: [
    "Read the saved address in the receipt template from the customer's address book.",
    "Fall back to the shipping address when no address is saved.",
    "Add the saved address to the receipt's preview data.",
  ],
  files: [
    { repo: "acme/web", path: "web/src/email/receipt.tsx", why: "the receipt template" },
    { repo: "acme/web", path: "web/src/email/preview.ts", why: "the preview data" },
  ],
  tests: ["A receipt test with and without a saved address.", "The email preview spec shows the saved address."],
  risks: ["ACME-246 lets people pick the saved address; shipped first, the receipt shows an address nobody can set."],
  questions: ["Should a guest checkout's receipt show the shipping address?"],
};

export function details(over: Partial<TicketDetails> = {}): TicketDetails {
  return {
    key: "ACME-251",
    title: "Email receipt shows saved address",
    url: "https://acme.atlassian.net/browse/ACME-251",
    status: "To Do",
    type: "Story",
    priority: "Medium",
    labels: ["web"],
    points: 3,
    assignee: "Dana Ortiz",
    description: "The receipt email shows the shipping address typed at checkout. It should show the address the customer saved.\n\nAcceptance criteria:\n- The receipt shows the saved address\n- With no saved address it shows the shipping address",
    acceptance: ["The receipt shows the saved address", "With no saved address it shows the shipping address"],
    comments: [
      { author: "Marco Diaz", created: ago(180), text: "The saved address comes from the address book API, not the order." },
      { author: "Dana Ortiz", created: ago(40), text: "Agreed. Guest checkouts have no address book." },
    ],
    linked: [{ key: "ACME-246", relation: "is blocked by", summary: "Pick a saved address at checkout", status: "In Review" }],
    pull_requests: [],
    runs: [],
    repos: ["acme/web"],
    approach: { state: "none", message: "Not made yet." },
    unknowns: [],
    ...over,
  };
}

export type Mock = {
  details?: TicketDetails;
  /** Status of GET /api/tickets/:key (an older server: 404). */
  detailsStatus?: number;
  /** What each POST answers, in order; then the GETs while it is made. */
  post?: (body: { refresh?: boolean }) => { status: number; body: unknown };
  /** What GET /approach answers, in order (the last repeats). */
  polls?: ApproachView[];
};

export async function mockTickets(page: Page, sent: Sent[], m: Mock) {
  let poll = 0;
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/tickets/"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    sent.push({ method: req.method(), path: p, body: req.postData() ?? "" });
    if (p.endsWith("/approach") && req.method() === "POST") {
      const r = m.post ? m.post(JSON.parse(req.postData() || "{}")) : { status: 202, body: { state: "making" } };
      return json(route, r.body, r.status);
    }
    if (p.endsWith("/approach")) {
      const list = m.polls ?? [{ state: "none" }];
      const v = list[Math.min(poll, list.length - 1)];
      poll += 1;
      return json(route, v);
    }
    if (m.detailsStatus && m.detailsStatus !== 200) return route.fulfill({ status: m.detailsStatus, body: "" });
    return json(route, m.details ?? details());
  });
}


/**
 * Navigator opened on ACME-251 (not yet given), with the ticket routes
 * mocked after the page's own catch-all so they answer first.
 */
export async function openTicket(page: Page, m: Mock, width = 1440, height = 1000): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
  await mockCourse(page, "scrum", sent, { mutate: (d) => (d.items.find((i) => i.key === "ACME-251")!.run = null) });
  await mockTickets(page, sent, m);
  await page.clock.setFixedTime(new Date(ago(0)));
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.setViewportSize({ width, height });
  await page.goto("/navigator?item=ACME-251");
  return sent;
}
