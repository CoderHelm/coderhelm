"use client";

// The voyage's People tab: who answers for what, who still owes a yes, who
// declined and why, and the items nobody has. A project manager reads it to
// know in a few seconds who to nudge and what to give to someone else.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Section } from "@/components/page";
import { buttonClass, focusRing } from "@/components/ui";
import type { EditOp, Item, Voyage } from "@/lib/voyages";
import { AnswerPanel, AssignPanel, answerOf } from "../assign";
import { voyagePageHref } from "./words";

const OPEN = (i: Item) => i.state !== "merged" && i.state !== "dropped";

interface Row {
  key: string;
  name: string;
  items: Item[];
}

function initials(name: string): string {
  return name === "Nobody" ? "?" : name.split(/\s+/).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase();
}

function counts(items: Item[]): string {
  const c = { merged: 0, running: 0, review: 0, waiting: 0, declined: 0, open: 0, hand: 0 };
  for (const i of items) {
    const a = answerOf(i);
    if (i.state === "merged") c.merged++;
    else if (a === "declined") c.declined++;
    else if (a === "pending") c.waiting++;
    else if (i.state === "running") c.running++;
    else if (i.state === "in_review") c.review++;
    else if (i.run_where === "person") c.hand++;
    else c.open++;
  }
  const out: string[] = [];
  if (c.waiting) out.push(`${c.waiting} waiting for a yes`);
  if (c.declined) out.push(`${c.declined} declined`);
  if (c.running) out.push(`${c.running} running`);
  if (c.review) out.push(`${c.review} in review`);
  if (c.hand) out.push(`${c.hand} by hand`);
  if (c.open) out.push(`${c.open} to come`);
  if (c.merged) out.push(`${c.merged} merged`);
  return out.join(" · ") || "Nothing open";
}

export function PeopleTab({ v, onEdit, onVoyage }: { v: Voyage; onEdit: (ops: EditOp[]) => Promise<boolean>; onVoyage: (v: Voyage) => void }) {
  const [giving, setGiving] = useState<Item[] | null>(null);
  const [answering, setAnswering] = useState<Item[] | null>(null);
  const items = useMemo(() => (v.items ?? []).filter((i) => i.state !== "dropped"), [v.items]);
  const canEdit = !!v.can?.includes("edit");

  const rows = useMemo(() => {
    const by = new Map<string, Row>();
    for (const i of items) {
      const key = i.assignee_id || i.assignee || "";
      const name = i.assignee || "Nobody";
      const r = by.get(key) ?? { key, name, items: [] };
      r.items.push(i);
      by.set(key, r);
    }
    return [...by.values()].sort((a, b) => (a.key === "" ? 1 : b.key === "" ? -1 : a.name.localeCompare(b.name)));
  }, [items]);

  const declined = items.filter((i) => OPEN(i) && answerOf(i) === "declined");
  const waiting = (v.needs_you ?? []).filter((n) => n.kind === "accept_waiting");
  const mine = items.filter((i) => OPEN(i) && i.assignee_id && i.assignee_id === v.viewer && answerOf(i) === "pending");
  const byId = new Map(items.map((i) => [i.id, i]));

  if (!items.length) {
    return <EmptyState title="No items yet">People appear here once the breakdown has items and someone has them.</EmptyState>;
  }

  return (
    <div data-testid="people-tab">
      {(declined.length > 0 || waiting.length > 0 || mine.length > 0) && (
        <Section title="Needs an answer" className="mt-6">
          <div className="space-y-2">
            {mine.length > 0 && (
              <Callout
                variant="info"
                title={`${mine.length === 1 ? "An item waits" : `${mine.length} items wait`} for your yes`}
                testId="people-mine"
                actions={<button type="button" onClick={() => setAnswering(mine)} className={buttonClass("primary", "sm")} data-testid="people-answer">Answer</button>}
              >
                Until you accept, they run in the cloud; then they can run on your machine, as your machine settings decide.
              </Callout>
            )}
            {waiting.map((n) => {
              const it = byId.get(n.item_id);
              return (
                <Callout
                  key={`w-${n.item_id}`}
                  variant="warning"
                  title={n.title}
                  testId="people-waiting"
                  actions={
                    it && canEdit ? (
                      <>
                        <button type="button" onClick={() => void onEdit([{ op: "assign", items: [it.id], to: it.assignee_id ?? null, how: "cloud" }])} className={buttonClass("secondary", "sm")}>
                          Run {it.n} in the cloud
                        </button>
                        <button type="button" onClick={() => setGiving([it])} className={buttonClass("ghost", "sm")}>
                          Give it to someone else
                        </button>
                      </>
                    ) : undefined
                  }
                >
                  {n.text}
                </Callout>
              );
            })}
            {declined.map((it) => (
              <Callout
                key={`d-${it.id}`}
                variant="error"
                title={`${it.assignee} declined ${it.n}`}
                testId="people-declined"
                actions={canEdit ? <button type="button" onClick={() => setGiving([it])} className={buttonClass("secondary", "sm")}>Give it to someone else</button> : undefined}
              >
                {it.decline_reason ? `“${it.decline_reason}”` : "No reason given."} {it.title}.
              </Callout>
            ))}
          </div>
        </Section>
      )}
      <Section title="People" description="Each person answers for their items, the ones that run in the cloud too: they review them. Nothing someone else gave runs on a laptop until its owner says yes." className="mt-8">
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="people-rows">
          {rows.map((r) => {
            const open = r.items.filter(OPEN);
            const waitingHere = open.filter((i) => answerOf(i) === "pending");
            const next = open.find((i) => answerOf(i) !== "declined");
            return (
              <li key={r.key || "nobody"} className="grid gap-3 px-4 py-3 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:items-center" data-testid="people-row" data-person={r.key || "nobody"}>
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-xs font-medium text-fg-secondary">{initials(r.name)}</span>
                  <span className="truncate text-sm font-medium text-fg">{r.name}</span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-fg">{counts(r.items)}</p>
                  {next && (
                    <p className="text-xs text-fg-muted">
                      Next:{" "}
                      <Link href={voyagePageHref(v.id, "people", next.id)} className={`rounded text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
                        {next.n} {next.title}
                      </Link>
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 md:justify-end">
                  {canEdit && r.key === "" && open.length > 0 && (
                    <button type="button" onClick={() => setGiving(open)} className={buttonClass("secondary", "sm")} data-testid="people-assign-nobody">
                      Give them to someone
                    </button>
                  )}
                  {canEdit && r.key !== "" && waitingHere.length > 0 && r.key !== v.viewer && (
                    <button type="button" onClick={() => setGiving(waitingHere)} className={buttonClass("ghost", "sm")}>
                      Give to someone else
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
      <AssignPanel open={!!giving} onOpenChange={(o) => !o && setGiving(null)} items={giving ?? []} onEdit={onEdit} voyageId={v.id} />
      <AnswerPanel open={!!answering} onOpenChange={(o) => !o && setAnswering(null)} voyage={v} items={answering ?? []} onDone={onVoyage} />
    </div>
  );
}
