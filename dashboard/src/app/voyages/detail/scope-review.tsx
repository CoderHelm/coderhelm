"use client";

// Review a scope proposal: a spec update (or growth past the voyage's cap)
// proposed new items on a running voyage. Nothing changes until a person
// says yes. Each proposed item says, in plain words, where it would go, what
// it waits on and what it covers; a person adds it or leaves it out, one by
// one or all at once.

import { useState } from "react";
import { Modal, modalActions } from "@/components/modal";
import { buttonClass } from "@/components/ui";
import type { Item, Voyage } from "@/lib/voyages";
import { Chip, andList } from "../parts";

export type ScopeChoice = "accept_scope" | "reject_scope";

/** The items a person still has to say yes or no to. */
export function proposedItems(v: Voyage): Item[] {
  return (v.items ?? []).filter((i) => i.state === "draft" && i.origin !== "breakdown");
}

/** Where a proposed item would go, what it waits on and what it covers, in plain words. */
export function proposalWords(v: Voyage, it: Item): { where: string; covers: string[]; does: string; from: string } {
  const m = (v.milestones ?? []).find((x) => x.id === it.milestone_id);
  const byId = new Map((v.items ?? []).map((i) => [i.id, i]));
  const after = (it.depends_on ?? []).map((d) => byId.get(d.item)?.key ?? d.item.split("/").pop() ?? d.item);
  const where = `${m ? `Joins milestone ${m.n}, ${m.title}` : "Joins the voyage"}${after.length ? `, after ${andList(after)}` : ""}.`;
  const reqs = (v.requirements ?? []).filter((r) => (r.covered_by ?? []).includes(it.id) || (it.covers ?? []).includes(r.id));
  const covers = reqs.map((r) => `${r.id} (${r.anchor}): ${r.text}`);
  const from = it.origin === "spec_update" ? "From the spec update" : "Past the voyage’s size cap";
  return { where, covers, does: covers.length ? "" : it.brief ?? "", from };
}

export function ScopeReview({
  v,
  open,
  onOpenChange,
  onDecide,
}: {
  v: Voyage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Says yes or no to these items, one call each; true when all went through. */
  onDecide: (ids: string[], choice: ScopeChoice) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  // What was decided on this visit, so the list keeps the rows and says what happened.
  const [decided, setDecided] = useState<Record<string, ScopeChoice>>({});
  const [shown, setShown] = useState<string[]>([]);
  const waiting = proposedItems(v);
  const ids = [...new Set([...shown, ...waiting.map((i) => i.id)])];
  const rows = ids.map((id) => (v.items ?? []).find((i) => i.id === id)).filter((x): x is Item => !!x);
  const open_ = rows.filter((i) => !decided[i.id] && i.state === "draft");

  const decide = async (list: string[], choice: ScopeChoice, key: string) => {
    setShown(ids);
    setBusy(key);
    const ok = await onDecide(list, choice);
    if (ok) setDecided((d) => ({ ...d, ...Object.fromEntries(list.map((id) => [id, choice])) }));
    setBusy(null);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setDecided({});
          setShown([]);
        }
        onOpenChange(o);
      }}
      title={rows.length === 1 ? "1 proposed item" : `${rows.length} proposed items`}
      description="Nothing changes until you say yes. An item you add starts when its order rules are met; one you leave out is kept in the decisions log."
      wide="md"
      testId="scope-review"
      footer={
        <div className={modalActions}>
          <button type="button" className={buttonClass("secondary", "md")} onClick={() => onOpenChange(false)}>
            {open_.length ? "Decide later" : "Done"}
          </button>
          {open_.length > 1 && (
            <button type="button" disabled={busy !== null} className={buttonClass("primary", "md")} data-testid="accept-all" onClick={() => void decide(open_.map((i) => i.id), "accept_scope", "all")}>
              {busy === "all" ? "Adding…" : `Add all ${open_.length}`}
            </button>
          )}
        </div>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Nothing is waiting for a yes.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line" data-testid="proposals">
          {rows.map((it) => {
            const w = proposalWords(v, it);
            const choice = decided[it.id] ?? (it.state === "dropped" ? "reject_scope" : it.state !== "draft" ? "accept_scope" : undefined);
            return (
              <li key={it.id} className="px-4 py-3" data-testid="proposal" data-item={it.id}>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 text-sm font-medium text-fg [overflow-wrap:anywhere]">{it.title}</p>
                  {choice && <Chip tone={choice === "accept_scope" ? "good" : "neutral"} testId="proposal-state">{choice === "accept_scope" ? "Added" : "Left out"}</Chip>}
                </div>
                <p className="mt-0.5 text-xs text-fg-muted">
                  {w.from} · {it.repo}
                </p>
                <p className="mt-2 text-sm text-fg-secondary">{w.where}</p>
                {w.covers.length > 0 && (
                  <div className="mt-1 text-sm text-fg-secondary">
                    <span className="text-fg-muted">Covers </span>
                    {w.covers.length === 1 ? (
                      w.covers[0]
                    ) : (
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
                        {w.covers.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {w.does && <p className="mt-1 text-sm text-fg-secondary">{w.does}</p>}
                {!choice && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy !== null} className={buttonClass("secondary", "sm")} data-testid="accept-one" onClick={() => void decide([it.id], "accept_scope", `a:${it.id}`)}>
                      {busy === `a:${it.id}` ? "Adding…" : "Add it"}
                    </button>
                    <button type="button" disabled={busy !== null} className={buttonClass("ghost", "sm")} data-testid="reject-one" onClick={() => void decide([it.id], "reject_scope", `r:${it.id}`)}>
                      {busy === `r:${it.id}` ? "Leaving it out…" : "Leave it out"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
