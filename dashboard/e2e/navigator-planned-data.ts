import type { Page, Route } from "@playwright/test";
import type { Sent } from "./navigator-data";
import type { ChangeSet, PlannedChange } from "../src/lib/sprint-plan";

// A sprint plan saved from Claude, as Navigator's banner reads it (GET
// /api/navigator/change-sets/latest), and the server's answers to Send,
// Undo all and Dismiss. Invented data: team Acme, ACME tickets, Dana Ortiz,
// Priya Nair, Sam Lee. Shared by navigator-planned.spec.ts and the docs shots.

export const NOW = Date.UTC(2026, 11, 9, 15);
const AT = new Date(NOW - 18 * 60_000).toISOString();

const change = (c: Partial<PlannedChange> & Pick<PlannedChange, "kind" | "key" | "words" | "saves_in" | "state">): PlannedChange => ({ before: null, after: null, note: "", ...c });

export function planned(): ChangeSet {
  return {
    change_set_id: "01jf7planacme",
    state: "applied",
    by: "Dana Ortiz",
    source: "claude",
    planned_in: "Claude",
    at: AT,
    count: 7,
    summary: "Assigned 2 tickets in Jira, ordered 1 ticket, and gave ACME-250 and ACME-244 to CoderHelm.",
    pending: "Moving ACME-420 and ACME-377 into Sprint 24 waits for a person to send it to Jira.",
    sprint_moves_waiting: true,
    changes: [
      change({ kind: "assign", key: "ACME-420", words: "Assign ACME-420 to Priya Nair", saves_in: "Jira", state: "done", before: { assignee: null }, after: { assignee: "acct-priya" } }),
      change({ kind: "assign", key: "ACME-377", words: "Assign ACME-377 to Sam Lee", saves_in: "Jira", state: "done", before: { assignee: null }, after: { assignee: "acct-sam" } }),
      change({ kind: "sprint", key: "ACME-420", words: "Move ACME-420 into Sprint 24", saves_in: "Planned: a person sends it to Jira from Navigator", state: "planned", before: { sprint: null }, after: { sprint: "24" } }),
      change({ kind: "sprint", key: "ACME-377", words: "Move ACME-377 into Sprint 24", saves_in: "Planned: a person sends it to Jira from Navigator", state: "planned", before: { sprint: null }, after: { sprint: "24" } }),
      change({ kind: "order", key: "ACME-251", words: "Start ACME-251 after ACME-249 merges", saves_in: "CoderHelm", state: "done" }),
      change({ kind: "give", key: "ACME-250", words: "Give ACME-250 to CoderHelm on Dana's machine", saves_in: "CoderHelm", state: "done", note: "CoderHelm drafts a plan for ACME-250 and waits for your yes." }),
      change({ kind: "give", key: "ACME-244", words: "Give ACME-244 to CoderHelm on Dana's machine", saves_in: "CoderHelm", state: "done" }),
    ],
    not_undone: [],
    send_failed: [],
    undone_at: null,
    undone_by: "",
    sent_at: null,
    sent_by: "",
    message: "",
  };
}

export interface PlanOpts {
  latest?: ChangeSet | null | "old";
  sendFails?: boolean;
}

/** Answers the change-set routes; registered after the board's own mocks, so these answer first. */
export async function mockPlanned(page: Page, sent: Sent[], o: PlanOpts = {}) {
  let set = o.latest === undefined ? planned() : o.latest;
  // Registered after the board's own mocks, so these answer first.
  await page.route(
    (url) => url.hostname === "localhost" && url.pathname.startsWith("/api/navigator/change-sets/"),
    async (route: Route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      if (req.method() !== "GET") sent.push({ method: req.method(), path: p, body: req.postData() ?? "" });
      const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      if (p.endsWith("/latest")) {
        if (set === "old") return reply({ error: "Not found" }, 404);
        return reply({ change_set: set });
      }
      if (!set || set === "old") return reply({ error: "That change set isn't there." }, 404);
      if (p.endsWith("/send")) {
        const fail = o.sendFails;
        set = {
          ...set,
          sent_at: new Date(NOW - 2 * 60_000).toISOString(),
          sent_by: "Dana Ortiz",
          sprint_moves_waiting: !!fail,
          pending: fail ? "Moving ACME-377 into Sprint 24 waits for a person to send it to Jira." : "",
          summary: fail ? set.summary : `${set.summary.replace(/\.$/, "")}, and moved ACME-420 and ACME-377 in Jira's sprints.`,
          changes: set.changes.map((c) =>
            c.kind !== "sprint"
              ? c
              : fail && c.key === "ACME-377"
                ? { ...c, state: "send_failed", note: "Jira didn't take the sprint change (Jira answered 400: Field cannot be set). Move it on the board in Jira: https://acme.atlassian.net/browse/ACME-377" }
                : { ...c, state: "sent", note: "Sent to Jira." },
          ),
          send_failed: fail ? [{ key: "ACME-377", words: "Move ACME-377 into Sprint 24", why: "Jira didn't take the sprint change (Jira answered 400: Field cannot be set). Move it on the board in Jira: https://acme.atlassian.net/browse/ACME-377" }] : [],
        };
        return reply(set);
      }
      if (p.endsWith("/undo")) {
        set = {
          ...set,
          state: "undone",
          undone_at: new Date(NOW - 60_000).toISOString(),
          undone_by: "Dana Ortiz",
          sprint_moves_waiting: false,
          pending: "",
          changes: set.changes.map((c) => (c.key === "ACME-250" ? { ...c, state: "kept", note: "CoderHelm has already started ACME-250. Give it back from the ticket in Navigator to stop it." } : { ...c, state: "undone" })),
          not_undone: [{ key: "ACME-250", words: "Give ACME-250 to CoderHelm on Dana's machine", why: "CoderHelm has already started ACME-250. Give it back from the ticket in Navigator to stop it." }],
        };
        return reply(set);
      }
      if (p.endsWith("/dismiss")) {
        set = null;
        return reply({ dismissed: "01jf7planacme" });
      }
      return reply({ error: "Not mocked" }, 404);
    },
  );
}
