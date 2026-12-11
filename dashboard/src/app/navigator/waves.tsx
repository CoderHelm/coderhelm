"use client";

// The full order of work: what runs now, then what each later step waits for.

import { buttonClass } from "@/components/ui";
import type { CourseData, CourseItem } from "@/lib/navigator";
import type { Filter } from "@/lib/navigator-plan";
import type { Where } from "./parts";
import { TicketCard } from "./tickets";

export function Waves({ data, where, filters, onOpen, onAddRule }: { data: CourseData; where: Where; filters: Filter[]; onOpen: (el: HTMLElement) => void; onAddRule: () => void }) {
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  const has = (f: string, k: string) => !!filters.find((x) => x.key === f)?.keys?.has(k);
  return (
    <div data-testid="navigator-waves">
      {data.waves.length === 0 && <p className="text-sm text-fg-muted">No order between tickets yet. Add a rule, or let CoderHelm read the plans to suggest one.</p>}
      <ol className="flex flex-col">
        {data.waves.map((w, n) => {
          const items = w.keys.map((k) => byKey.get(k)).filter((i): i is CourseItem => !!i);
          return (
            <li key={`${n}-${w.label}`} data-testid="navigator-wave" className="flex gap-4">
              <div aria-hidden="true" className="flex w-7 shrink-0 flex-col items-center max-md:hidden">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${n === 0 ? "bg-inverse text-fg-inverse" : "bg-control text-fg"}`}>{n + 1}</span>
                <span className="min-h-6 w-0.5 flex-1 bg-line" />
              </div>
              <div className="min-w-0 flex-1 pb-8">
                <h3 className="text-section-title text-fg [overflow-wrap:anywhere]">
                  <span className="md:sr-only">{`${n + 1}. `}</span>
                  {w.label}
                </h3>
                <p className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">{w.why}</p>
                <div className="mt-3 grid items-start gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(16rem,100%),1fr))]">
                  {items.map((i) => (
                    <TicketCard key={i.key} item={i} mine={data.view === "mine"} where={where} stuck={has("stuck", i.key)} late={has("late", i.key) ? (filters.find((x) => x.key === "late")?.label ?? "") : ""} noplan={has("noplan", i.key)} boxed onOpen={onOpen} />
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className={`flex gap-4 ${data.waves.length ? "" : "mt-3"}`}>
        {data.waves.length > 0 && <span aria-hidden="true" className="w-7 shrink-0 max-md:hidden" />}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={onAddRule} data-testid="navigator-add-rule" className={buttonClass("secondary", "md")}>
          Add an order rule
        </button>
        <span className="text-xs text-fg-muted">A rule that starts one ticket after another also writes a Jira &ldquo;blocks&rdquo; link, when CoderHelm is allowed to.</span>
        </div>
      </div>
    </div>
  );
}
