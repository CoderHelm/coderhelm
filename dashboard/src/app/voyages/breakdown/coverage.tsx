"use client";

// Spec coverage: every requirement read from the sources against the items
// that cover it. One that nothing covers is red, with a way to add an item
// for it. Requirement text is quoted from the files and shown as plain text.

import { useState } from "react";
import { Callout } from "@/components/callout";
import { SectionHeading } from "@/components/page";
import { buttonClass } from "@/components/ui";
import type { EditOp, Requirement, Voyage } from "@/lib/voyages";
import { Chip } from "../parts";

export function Coverage({ voyage: v, busy, onEdit }: { voyage: Voyage; busy: boolean; onEdit: (ops: EditOp[]) => Promise<boolean> }) {
  const reqs = v.requirements ?? [];
  const items = new Map((v.items ?? []).map((i) => [i.id, i]));
  const sources = v.sources ?? [];
  const uncovered = reqs.filter((r) => !(r.covered_by ?? []).some((id) => items.has(id)));
  const [added, setAdded] = useState<Set<string>>(new Set());
  const last = [...(v.milestones ?? [])].sort((a, b) => b.n - a.n)[0];

  if (!reqs.length) {
    return <p className="rounded-lg border border-line bg-surface px-4 py-6 text-center text-sm text-fg-muted">No requirements were read from the sources. An idea gives goals, not requirements.</p>;
  }

  const groups = sources
    .map((s) => ({ s, reqs: reqs.filter((r) => r.source_id === s.id) }))
    .filter((g) => g.reqs.length);
  const orphan = reqs.filter((r) => !sources.some((s) => s.id === r.source_id));

  const row = (r: Requirement) => {
    const by = (r.covered_by ?? []).map((id) => items.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
    const bad = by.length === 0;
    return (
      <li key={r.id} className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 ${bad ? "bg-bad-soft" : ""}`} data-testid="requirement" data-covered={bad ? "no" : "yes"}>
        <div className="flex min-w-0 flex-1 basis-72 gap-3">
          <span className="mt-0.5 w-6 shrink-0 text-xs text-fg-muted text-numeric">{r.id}</span>
          <div className="min-w-0">
            <p className="text-sm text-fg [overflow-wrap:anywhere]">{r.text}</p>
            <p className="text-xs text-fg-muted">{r.anchor}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {bad ? (
            <>
              <Chip tone="bad">Not covered</Chip>
              {added.has(r.id) ? (
                <span className="text-xs text-good">Item added</span>
              ) : (
                last && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (await onEdit([{ op: "add_item", milestone: last.id, title: r.text.replace(/\.$/, "") }])) setAdded((a) => new Set(a).add(r.id));
                    }}
                    className={buttonClass("secondary", "sm")}
                    data-testid="cover-it"
                  >
                    Add an item for it
                  </button>
                )
              )}
            </>
          ) : (
            by.map((i) => <Chip key={i.id} title={i.title}>{i.n}</Chip>)
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6" data-testid="coverage">
      {uncovered.length > 0 ? (
        <Callout variant="error" live={false} title={`${reqs.length - uncovered.length} of ${reqs.length} requirements are covered. ${uncovered.length} ${uncovered.length === 1 ? "isn’t" : "aren’t"}.`}>
          <p className="text-fg-secondary">Add an item for {uncovered.length === 1 ? "it" : "each"}, ask CoderHelm to cover {uncovered.length === 1 ? "it" : "them"}, or leave {uncovered.length === 1 ? "it" : "them"} out on purpose.</p>
        </Callout>
      ) : (
        <Callout variant="success" live={false} title={`All ${reqs.length} requirements are covered.`} />
      )}
      {groups.map(({ s, reqs: rs }) => (
        <section key={s.id} aria-label={s.name}>
          <SectionHeading count={rs.length}>{s.name}</SectionHeading>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{rs.map(row)}</ul>
        </section>
      ))}
      {orphan.length > 0 && (
        <section aria-label="Other requirements">
          <SectionHeading count={orphan.length}>Other</SectionHeading>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{orphan.map(row)}</ul>
        </section>
      )}
    </div>
  );
}
