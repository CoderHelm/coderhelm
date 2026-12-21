import type { Item, Milestone, Voyage } from "../src/lib/voyages";
import { voyage } from "./voyages-page-data";

// The Order tab with three sizes of voyage, all for the invented shop
// Fernway: 3 items and no order rules, 7 items with one chain, and 15 items
// where a few chains sit next to items that can run any time. The 15 also
// carries a suggested rule: 2.2 and 2.5 change the same file.

const CLOUD = { kind: "cloud", label: "CoderHelm cloud" };
const MAC = { kind: "machine", label: "Dana's MacBook", presence: "online", user: "u_dana" };
const SAM = { kind: "person", label: "Sam Lee", user: "u_sam" };

type Over = Partial<Item> & { after?: string[] };

function it(n: string, title: string, over: Over = {}): Item {
  const [m] = n.split(".");
  const { after, ...rest } = over;
  const id = `o${n.replace(".", "")}`;
  return {
    id,
    key: `FWY-${600 + Number(n.replace(".", ""))}`,
    n,
    milestone_id: `m${m}`,
    title,
    repo: "fernway/checkout-web",
    state: "not_started",
    runner: CLOUD,
    upload_url: "",
    ...(after?.length ? { depends_on: after.map((a) => ({ item: `o${a.replace(".", "")}` })) } : {}),
    ...rest,
  } as Item;
}

const ms = (titles: string[]): Milestone[] =>
  titles.map((title, i) => ({ id: `m${i + 1}`, n: i + 1, title, state: "plan_approved" }) as Milestone);

/** 3 items, no rules: everything can start now. */
export function noRules(): Voyage {
  return voyage({
    title: "Gift card balance in the account",
    milestones: ms(["Show the balance"]),
    items: [
      it("1.1", "Read the gift card balance from the payments API", { repo: "fernway/stock-reservations-api" }),
      it("1.2", "Balance row on the account page", { runner: MAC }),
      it("1.3", "Help article: checking a gift card balance", { repo: "docs", runner: SAM, run_where: "person", assignee: "Sam Lee" }),
    ],
    waves: [],
    risks: [],
  });
}

/** 7 items: a chain of four, and three that wait for nothing. */
export function oneChain(): Voyage {
  return voyage({
    title: "Order tracking page",
    milestones: ms(["Tracking data", "The page"]),
    items: [
      it("1.1", "Store carrier tracking numbers on shipments", { repo: "fernway/stock-reservations-api", state: "merged" }),
      it("1.2", "Poll the carrier for tracking events", { repo: "fernway/stock-reservations-api", state: "running", runner: MAC, after: ["1.1"] }),
      it("2.1", "Tracking page with the event timeline", { after: ["1.2"] }),
      it("2.2", "Email a tracking link when an order ships", { after: ["2.1"] }),
      it("1.3", "Carrier logos in the design system", { runner: SAM, run_where: "person", assignee: "Sam Lee" }),
      it("2.3", "Empty state for orders with no tracking yet"),
      it("2.4", "Track the page in analytics", { size: "small" }),
    ],
    waves: [],
    risks: [],
  });
}

/** 15 items: chains that fan out and back in, next to items that can run any time, and one suggested rule. */
export function mixed(): Voyage {
  return voyage({
    title: "Self-serve returns",
    milestones: ms(["Return rules", "Start a return", "Refunds"]),
    items: [
      it("1.1", "Return windows per product type", { repo: "fernway/stock-reservations-api", state: "merged" }),
      it("1.2", "Returns API: create, list, cancel", { repo: "fernway/stock-reservations-api", state: "merged", runner: MAC, after: ["1.1"] }),
      it("1.3", "Return reasons list, editable by support", { repo: "fernway/stock-reservations-api", state: "running" }),
      it("1.4", "Restocking fee setting", { repo: "fernway/stock-reservations-api" }),
      it("2.1", "Start a return from the order page", { after: ["1.2"], state: "running", runner: MAC }),
      it("2.2", "Pick items and a reason", { after: ["2.1", "1.3"], touches: ["src/returns/ReturnForm.tsx"] }),
      it("2.3", "Print a return label", { after: ["1.2"] }),
      it("2.4", "Drop-off points map", { runner: SAM, run_where: "person", assignee: "Sam Lee" }),
      it("2.5", "Photos for damaged items", { touches: ["src/returns/ReturnForm.tsx", "src/returns/photos.ts"] }),
      it("2.6", "Return status emails", { after: ["2.2", "2.3"] }),
      it("3.1", "Refund to the original payment", { repo: "fernway/stock-reservations-api", after: ["1.2"] }),
      it("3.2", "Refund to store credit", { repo: "fernway/stock-reservations-api", after: ["3.1"] }),
      it("3.3", "Refund status on the order page", { after: ["3.1", "2.1"] }),
      it("3.4", "Support view of open returns"),
      it("3.5", "Help article: how returns work", { repo: "docs", runner: SAM, run_where: "person", assignee: "Sam Lee" }),
    ],
    waves: [],
    risks: [],
  });
}

export const ORDER_FIXTURES = { none: noRules, chain: oneChain, mixed } as const;
