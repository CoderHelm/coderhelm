import type { Page, Route } from "@playwright/test";
import { ago, type Sent } from "./navigator-data";
import { details } from "./ticket-approach-data";
import type { PlanHead, ReadyTicket, SprintReadiness, TicketReadiness } from "../src/lib/readiness";

// Whether each ticket is ready for work and the plan attached to it, as the
// server answers them, for navigator-readiness.spec.ts and the Navigator
// pictures. Invented data: team Acme, ACME tickets.

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export const RULES = { require_criteria: true, require_estimate: false, require_owner: false, max_points: 8, max_parts: 4, jira_note: false };

const t = (key: string, verdict: ReadyTicket["verdict"], reason: string, code = "no_criteria", fix = "plan"): ReadyTicket => ({
  key,
  verdict,
  label: verdict ?? "",
  reasons: verdict === "ready" ? [] : [{ code, verdict: verdict!, text: reason, fix }],
  fine: verdict === "ready" ? ["Acceptance criteria (2)."] : [],
  waits_on: [],
  plan: null,
  comments_read: true,
});

/** The question in ACME-251's comments that nobody answered (`QUESTION`, in `TICKET_DETAILS`). */
export const QUESTION = "Should a guest checkout's receipt show the shipping address?";

/** ACME-251 as its details read: the criteria the panel lists, and the question. */
export const TICKET_DETAILS = details({
  comments: [
    { author: "Marco Diaz", created: ago(180), text: "The saved address comes from the address book API, not the order." },
    { author: "Dana Ortiz", created: ago(40), text: QUESTION },
  ],
});

/** ACME-251's verdict: the one its card and its panel both show. */
const T251: ReadyTicket = {
  ...t("ACME-251", "needs_decision", `Dana asked on Dec 9: "${QUESTION}" Nobody answered.`, "open_question", "decide"),
  fine: ["Acceptance criteria (2).", "Repository acme/web."],
};

export const SPRINT: SprintReadiness = {
  state: "ok",
  summary: "2 ready · 1 needs a plan · 1 needs a decision · 1 too big",
  counts: { ready: 2, needs_plan: 1, needs_decision: 1, too_big: 1 },
  tickets: [
    t("ACME-249", "too_big", "Reaches 5 parts of the app: Checkout journey, Orders API, Cart, Receipt email and 1 more.", "many_parts", "split"),
    T251,
    t("ACME-246", "needs_plan", "No acceptance criteria in the ticket."),
    t("ACME-244", "ready", ""),
    t("ACME-250", "ready", ""),
  ],
  rules: RULES,
  note: "",
};

export const NONE: PlanHead = { state: "none", current: 0, versions: [] };

/** ACME-251's own readiness: the sprint's verdict for it, with its plan. */
export function ticket(over: Partial<TicketReadiness> = {}): TicketReadiness {
  return {
    ...T251,
    plan_head: NONE,
    rules: RULES,
    can_attach: true,
    claude_command: "/coderhelm:plan ACME-251",
    ...over,
  };
}

export const V1 = { n: 1, source: "upload", source_words: "an upload", format: "markdown", title: "", by: "Dana Ortiz", at: ago(0), bytes: 60, files: [], link: "", readable: true, steps: 2, paths: 1, questions: 0 };

export type ReadyOpts = {
  sprintStatus?: number;
  ticket?: TicketReadiness;
  /** What each POST /plan answers, in order. */
  attach?: { status: number; body: unknown }[];
  planText?: string;
  sprint?: SprintReadiness;
  /** One ticket's readiness by key, over `ticket`. */
  tickets?: Record<string, TicketReadiness>;
};

/** The readiness routes, registered after Navigator's own so they answer first. */
export async function mockReadiness(page: Page, sent: Sent[], o: ReadyOpts = {}) {
  let attached = 0;
  let current: TicketReadiness = o.ticket ?? ticket();
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/navigator/readiness", (route) => (o.sprintStatus ? route.fulfill({ status: o.sprintStatus, body: "" }) : json(route, o.sprint ?? SPRINT)));
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/tickets/"), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    sent.push({ method: req.method(), path: p, body: req.postData() ?? "" });
    if (p.endsWith("/readiness")) return json(route, o.tickets?.[p.split("/")[3]] ?? current);
    if (p.endsWith("/plan") && req.method() === "POST") {
      const r = o.attach?.[Math.min(attached, (o.attach?.length ?? 1) - 1)] ?? { status: 201, body: { state: "attached", current: 1, version: V1, versions: [V1] } };
      attached += 1;
      if (r.status === 201) current = { ...current, plan_head: r.body as PlanHead, plan: { kind: "attached", version: 1, stale: false, steps: 2, files: 1, questions: 0, by: "Dana Ortiz", at: ago(0), source: "upload" } };
      return json(route, r.body, r.status);
    }
    if (p.endsWith("/plan")) return json(route, { ...current.plan_head, shown: 1, text: o.planText ?? "1. Add the row", note: "Plan text was written by people and tools outside CoderHelm." });
    if (p.endsWith("/approach") && req.method() === "POST") return json(route, { state: "making" }, 202);
    if (p.endsWith("/approach")) return json(route, { state: "none" });
    return json(route, TICKET_DETAILS);
  });
}
