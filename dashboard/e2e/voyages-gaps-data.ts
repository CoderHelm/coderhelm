import type { Page, Route } from "@playwright/test";
import type { EditOp, Item, Voyage } from "../src/lib/voyages";
import { ITEMS, VOYAGE_ID, mockVoyage, voyage, type VoyageDb } from "./voyages-page-data";

// A running voyage with a scope proposal and a spec_removed risk (invented:
// team fernway, Dana Ortiz, Sam Lee). A spec update proposes two new items and
// no longer asks for the help article, so intake proposes dropping it.
// Layered on the voyage page's own mock (voyages-page-data.ts): these routes
// answer the scope choices and breakdown edits; the rest falls through.

const PROPOSED: Item[] = [
  {
    id: "t524", key: "HELM-24", n: "2.5", milestone_id: "m2", title: "Check international postcodes by country", repo: "fernway/stock-reservations-api",
    state: "draft", origin: "spec_update", depends_on: [{ item: "t514" }], covers: ["R5"], size: "small",
  },
  {
    id: "t525", key: "HELM-25", n: "3.6", milestone_id: "m3", title: "Show the country beside each saved address", repo: "fernway/checkout-web",
    state: "draft", origin: "spec_update", depends_on: [{ item: "t519" }], brief: "Each saved address in account settings shows its country, so shoppers abroad can tell them apart.", size: "small",
  },
];

export const DROP_ARTICLE: EditOp = { op: "remove", item: "t523" };

export function proposalVoyage(over: Partial<Voyage> = {}): Voyage {
  const base = voyage();
  return {
    ...base,
    items: [...ITEMS, ...PROPOSED],
    scope: { at_start: 11, now: 12, changes: ["+1 split on 10 Dec.", "2 proposed from the spec update, waiting for your OK."], proposal_waiting: true },
    needs_you: [
      {
        kind: "scope_proposal", item_id: "t524", item_key: "HELM-24", item_title: "Check international postcodes by country", when: "proposed 40 min ago",
        title: "2 new items proposed",
        text: "From the spec update: Check international postcodes by country. It waits for your OK; nothing changes until then.",
        actions: [{ id: "review_proposal", label: "Review the proposal" }],
      },
      ...(base.needs_you ?? []),
    ],
    requirements: [
      ...(base.requirements ?? []).map((r) => (r.id === "R5" ? { ...r, covered_by: ["t524"] } : r)),
      { id: "R6", source_id: "s1", anchor: "§6", text: "The help center explains saved addresses.", covered_by: ["t523"] },
    ],
    risks: [
      {
        kind: "spec_removed", tone: "warn", title: "The spec no longer asks for the help article",
        text: "The update removed §6. FWY-523 was only for that.", action: { id: JSON.stringify(DROP_ARTICLE), label: "Drop FWY-523" },
      },
      {
        kind: "shared_files", tone: "info", title: "FWY-517 and FWY-518 change the same file",
        text: "Both change `ShippingStep.tsx`. They never run at the same time; a rule makes the order clear.", action: { id: "add_rule:t517:t518", label: "FWY-517 first, then FWY-518" },
      },
    ],
    ...over,
  };
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function mockGaps(page: Page, over: Partial<Voyage> = {}): Promise<VoyageDb> {
  const db = await mockVoyage(page);
  db.voyage = proposalVoyage(over);
  await page.route((url) => url.hostname === "localhost" && url.pathname.startsWith(`/api/voyages/${VOYAGE_ID}/`), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const act = p.match(/\/items\/([^/]+)\/act$/);
    const body = (() => {
      try {
        return req.postDataJSON();
      } catch {
        return null;
      }
    })();
    const v = db.voyage;
    if (act && req.method() === "POST") {
      const choice = (body as { choice: string }).choice;
      if (choice !== "accept_scope" && choice !== "reject_scope") return route.fallback();
      db.calls.push({ method: "POST", path: p, body });
      const items = (v.items ?? []).map((i) => (i.id === act[1] ? { ...i, state: choice === "accept_scope" ? ("waiting" as const) : ("dropped" as const) } : i));
      const waiting = items.some((i) => i.state === "draft");
      db.voyage = {
        ...v,
        items,
        scope: { ...v.scope!, now: items.filter((i) => i.state !== "dropped").length, proposal_waiting: waiting },
        needs_you: waiting ? v.needs_you : (v.needs_you ?? []).filter((n) => n.kind !== "scope_proposal"),
      };
      return json(route, db.voyage);
    }
    if (p.endsWith("/breakdown") && req.method() === "POST") {
      db.calls.push({ method: "POST", path: p, body });
      const ops = (body as { ops: EditOp[] }).ops;
      let items = v.items ?? [];
      for (const op of ops) if (op.op === "remove") items = items.map((i) => (i.id === op.item ? { ...i, state: "dropped" as const } : i));
      db.voyage = { ...v, items, risks: (v.risks ?? []).filter((r) => !(ops.some((o) => o.op === "remove") && r.kind === "spec_removed")) };
      return json(route, { voyage: db.voyage, notes: [], refused: [] });
    }
    return route.fallback();
  });
  return db;
}
