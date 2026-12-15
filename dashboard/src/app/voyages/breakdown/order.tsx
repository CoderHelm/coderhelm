"use client";

// The Order tab (screen 06): the graph with its gates, then how the voyage
// runs in waves at the parallel limit.

import { cardClass, Section } from "@/components/page";
import type { EditOp, Item, Voyage } from "@/lib/voyages";
import { OrderGraph } from "../order-graph";
import { Chip, GateIcon, andList, runPlace } from "../parts";

/** The gates, as chips: plan approval, how each milestone ends, deploys before the next. */
export function gateChips(v: Voyage): string[] {
  const out: string[] = [];
  const items = v.items ?? [];
  const n = (id: string) => items.find((i) => i.id === id)?.n ?? id;
  const first = [...items].sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true }))[0];
  if (v.settings.plan_approval === "every") out.push("Plan approval before every item");
  if (v.settings.plan_approval === "milestone_first" && first) out.push(`Gate after ${first.n}: plan approval`);
  for (const m of [...(v.milestones ?? [])].sort((a, b) => a.n - b.n)) {
    const c = m.end_check;
    if (!c || c.kind === "none") continue;
    out.push(`Milestone ${m.n} ends: ${c.detail || (c.kind === "person" ? "a person checks it" : c.kind === "e2e_preview" ? "e2e on the preview" : "requests suite on staging")}`);
  }
  for (const it of items) {
    for (const d of it.depends_on ?? []) {
      if (d.condition === "on_staging") out.push(`${n(d.item)} deploys to staging before ${it.n} starts`);
      if (d.condition === "in_production") out.push(`${n(d.item)} reaches production before ${it.n} starts`);
    }
  }
  return out;
}

function placeWord(it: Item): string {
  const p = runPlace(it);
  return p.kind === "cloud" ? "cloud" : p.kind === "machine" ? "MacBook" : p.kind === "person" ? `${p.label.split(" ")[0]} by hand` : "ask";
}

export function OrderTab({ voyage: v, busy, onEdit }: { voyage: Voyage; busy: boolean; onEdit: (ops: EditOp[]) => Promise<boolean> }) {
  const items = v.items ?? [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const gates = gateChips(v);
  const waves = v.waves ?? [];
  const parallel = v.settings.parallel ?? v.shape?.parallel;
  return (
    <>
      <div className={`${cardClass} sm:p-5`}>
        <OrderGraph
          items={items}
          milestones={v.milestones}
          busy={busy}
          onAddRule={(item, after) => void onEdit([{ op: "add_rule", item, after }])}
          onRemoveRule={(item, after) => void onEdit([{ op: "remove_rule", item, after }])}
          footer={gates.length ? gates.map((g) => <Chip key={g} icon={<GateIcon />}>{g}</Chip>) : undefined}
        />
      </div>
      {waves.length > 0 && (
        <Section title={parallel ? `How it runs, at most ${parallel} at once` : "How it runs"} description="Items that change the same file run one after the other, even when nothing else orders them.">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="waves">
            {waves.map((w) => {
              const its = w.items.map((id) => byId.get(id)).filter((x): x is Item => !!x);
              const nums = its.map((i) => i.n);
              const places = its.map(placeWord);
              const same = new Set(places).size === 1;
              return (
                <li key={w.label} className="rounded-md border border-line bg-inset p-3">
                  <p className="text-xs text-fg-muted">{w.label}</p>
                  <p className="mt-1 text-sm text-fg">{nums.length > 1 ? `${andList(nums)} at once` : nums[0]}</p>
                  <p className="mt-1 text-xs text-fg-muted">{same ? places[0].charAt(0).toUpperCase() + places[0].slice(1) : places.join(", ").replace(/^./, (c) => c.toUpperCase())}</p>
                </li>
              );
            })}
          </ol>
        </Section>
      )}
    </>
  );
}
