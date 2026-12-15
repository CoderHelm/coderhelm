"use client";

import { useEffect, useState } from "react";
import { api, type RunDeviation } from "@/lib/api";

/**
 * Where a run on a person's machine said it left the plan, and why
 * (`deviate`). CoderHelm's reviewer reads the same notes. Nothing shows
 * while the run kept to its plan.
 */
export function SideDeviations({ runId }: { runId: string }) {
  const [items, setItems] = useState<RunDeviation[]>([]);
  useEffect(() => {
    let live = true;
    api
      .getLocalRunPlan(runId)
      .then((p) => {
        if (live) setItems(p.deviations ?? []);
      })
      // The plan can't be read: the card stays away, the run page goes on.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [runId]);
  if (items.length === 0) return null;
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="deviations-h" data-testid="local-side-deviations">
      <h2 id="deviations-h" className="text-sm font-semibold text-fg">Where it left the plan</h2>
      <p className="mt-1 text-xs text-fg-muted">In the run&rsquo;s own words. The reviewer reads these too.</p>
      <ul className="mt-3 divide-y divide-line">
        {items.map((d, i) => (
          <li key={i} className="py-2 first:pt-0 last:pb-0 text-sm">
            <p className="text-fg [overflow-wrap:anywhere]">{d.change || "Changed the plan"}</p>
            <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">
              {d.task && d.task !== "new" ? `Task ${d.task}, round ${d.round}: ` : `New work, round ${d.round}: `}
              {d.why}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
