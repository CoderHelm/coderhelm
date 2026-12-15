"use client";

// A voyage's risks, each with its one way on when it has one: open a page,
// add an order rule, or a breakdown edit the server wrote out whole (a spec
// update that removed what an item was for proposes dropping it). The
// breakdown's rail and the voyage page draw the same list. On a voyage that
// already runs, dropping an item asks first and says what it stops covering.

import Link from "next/link";
import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { focusRing } from "@/components/ui";
import type { EditOp, QuestionOption, Risk, Voyage } from "@/lib/voyages";
import { Words } from "./new/shared";

/** What a risk's action does: open a page, or send one breakdown edit. */
export function riskAction(a: QuestionOption): { href: string } | { op: EditOp } | null {
  if (a.id.startsWith("/")) return { href: a.id };
  // A whole edit, as JSON: {"op":"remove","item":"<id>"}.
  if (a.id.trim().startsWith("{")) {
    try {
      const op = JSON.parse(a.id) as EditOp;
      return op && typeof op === "object" && typeof op.op === "string" ? { op } : null;
    } catch {
      return null;
    }
  }
  const m = a.id.match(/^add_rule:([^:]+):(.+)$/);
  if (m) {
    // `add_rule:<item>:<voyage>/<item>`: this item starts after the other voyage's.
    // `add_rule:<first>:<then>`: two items of this voyage, the first one first.
    return m[2].includes("/") ? { op: { op: "add_rule", item: m[1], after: m[2] } } : { op: { op: "add_rule", item: m[2], after: m[1] } };
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(a.id)) return { href: "/settings/integrations/github" };
  return null;
}

/** What dropping an item stops covering: the requirements only it covers. */
export function coverageLost(v: Voyage, itemId: string): string[] {
  return (v.requirements ?? [])
    .filter((r) => (r.covered_by ?? []).includes(itemId) && (r.covered_by ?? []).every((id) => id === itemId))
    .map((r) => `${r.id} (${r.anchor}): ${r.text.replace(/[.\s]+$/, "")}`);
}

function doneWords(op: EditOp): string {
  if (op.op === "add_rule") return "Rule added.";
  if (op.op === "remove") return "Dropped.";
  return "Done.";
}

function RiskRow({ v, r, live, onEdit }: { v: Voyage; r: Risk; live: boolean; onEdit: (ops: EditOp[]) => Promise<boolean> }) {
  const [done, setDone] = useState<string | null>(null);
  const { confirm } = useConfirm();
  const act = r.action ? riskAction(r.action) : null;
  const dot = r.tone === "warn" ? "bg-warn-solid" : "bg-line-emphasis";

  const run = async (op: EditOp) => {
    if (op.op === "remove" && live) {
      const it = (v.items ?? []).find((i) => i.id === op.item);
      const name = it ? `${it.key} ${it.title}` : "this item";
      const lost = coverageLost(v, op.item);
      const ok = await confirm({
        title: `Drop ${it?.key ?? "this item"}?`,
        message: `${name} stops: it won’t start, and its ticket gets a comment. Merged code stays. ${
          lost.length ? `Nothing else covers ${lost.length === 1 ? "this requirement" : "these requirements"}: ${lost.join("; ")}.` : "Every requirement it covers is covered by another item too."
        }`,
        confirmLabel: "Drop it",
        destructive: true,
      });
      if (!ok) return;
    }
    if (await onEdit([op])) setDone(doneWords(op));
  };

  return (
    <li className="flex gap-2" data-testid="risk" data-kind={r.kind}>
      <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <div className="min-w-0">
        <p className="text-fg [overflow-wrap:anywhere]"><Words text={r.title} /></p>
        <p className="text-xs text-fg-muted">
          {r.text}
          {act && r.action && (
            <>
              {" "}
              {"href" in act ? (
                <Link href={act.href} className={`rounded text-accent underline-offset-4 hover:text-accent-strong hover:underline ${focusRing}`}>{r.action.label}</Link>
              ) : done ? (
                <span className="text-good" data-testid="risk-done">{done}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void run(act.op)}
                  className={`rounded text-accent underline-offset-4 hover:text-accent-strong hover:underline ${focusRing}`}
                  data-testid="risk-action"
                >
                  {r.action.label}
                </button>
              )}
            </>
          )}
        </p>
      </div>
    </li>
  );
}

/** The risks as a list. `live`: the voyage already runs, so dropping an item asks first. */
export function RiskList({ v, live = false, onEdit }: { v: Voyage; live?: boolean; onEdit: (ops: EditOp[]) => Promise<boolean> }) {
  const risks = v.risks ?? [];
  if (!risks.length) return null;
  return (
    <ul className="space-y-3 text-sm">
      {risks.map((r, i) => (
        <RiskRow key={`${r.kind}:${i}`} v={v} r={r} live={live} onEdit={onEdit} />
      ))}
    </ul>
  );
}
