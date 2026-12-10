"use client";

// Is the sprint on track: one sentence, what it rests on, how far the tickets
// and the days are, and the numbers worth opening. Each number shows its
// tickets below; one the server can't tell reads "?", never 0.

import type { ReactNode } from "react";
import { cardClass } from "@/components/page";
import { focusRing } from "@/components/ui";
import { barParts, type CourseData } from "@/lib/navigator";
import { sprintDays, verdictOf, type Filter, type Show } from "@/lib/navigator-plan";

const BADGE = {
  risk: "border-warn-line bg-warn-soft text-warn-strong",
  ok: "border-good-line bg-good-soft text-good",
  early: "border-line-strong bg-control text-fg-secondary",
  ended: "border-line-strong bg-control text-fg-secondary",
  flow: "",
} as const;

/** A thin bar with its own name, so the tickets and the days never read as one thing. */
function Line({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-fg-muted">{name}</span>
        <span className="text-fg-secondary text-numeric">{value}</span>
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export function Verdict({ data, filters, show, onShow }: { data: CourseData; filters: Filter[]; show: string; onShow: (s: Show) => void }) {
  const v = verdictOf(data);
  const f = data.forecast;
  const parts = barParts(f.by_stage).filter((p) => p.n > 0);
  const total = parts.reduce((n, p) => n + p.n, 0);
  const days = data.board.kind === "scrum" ? sprintDays(data.sprint) : null;
  const range = f.likely_done != null && f.range && f.range.low < f.range.high && v.state !== "ended" ? f.range : null;
  // The late count says it isn't known; one this server never sends is left out.
  const facts = filters.filter((x) => x.key !== "added" && (x.keys || x.key === "late"));
  return (
    <section aria-label={data.board.kind === "kanban" ? "Flow" : "Is the sprint on track"} data-testid="navigator-forecast" data-state={v.state} className={`${cardClass} grid gap-x-8 gap-y-5 sm:p-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]`}>
      <div className="min-w-0">
        {v.badge && (
          <span data-testid="navigator-badge" className={`inline-block rounded-sm border px-1.5 text-xs font-medium ${BADGE[v.state]}`}>
            {v.badge}
          </span>
        )}
        <h2 className={`text-lg font-semibold text-fg-strong text-pretty ${v.badge ? "mt-2" : ""}`} data-testid="navigator-headline">
          {v.say}
        </h2>
        {range && (
          <p className="mt-1 text-sm text-fg-secondary" data-testid="navigator-range">
            Most likely between {range.low} and {range.high}.
          </p>
        )}
        {v.why && (
          <p className="mt-1 text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="navigator-basis">
            {v.why}
          </p>
        )}
        {total > 0 && (
          <div className="mt-5 space-y-4">
            <Line name="Tickets" value={f.done != null ? `${f.done} of ${f.total} done` : `${f.total}`}>
              <div role="img" aria-label={parts.map((p) => `${p.n} ${p.label}`).join(", ")} data-testid="navigator-stagebar" className="flex h-2 gap-0.5 overflow-hidden rounded-sm">
                {parts.map((p) => (
                  <span key={p.key} className={`basis-0 ${p.swatch}`} style={{ flexGrow: p.n }} />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" data-testid="navigator-legend">
                {parts.map((p) => (
                  <li key={p.key} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${p.swatch}`} />
                    {p.n} {p.label}
                  </li>
                ))}
              </ul>
            </Line>
            {days && (
              <Line name="Working days" value={days.ended ? `${days.total}, all gone` : `day ${days.day} of ${days.total}${days.left ? `, ${days.left} left` : ", the last one"}`}>
                <div aria-hidden="true" data-testid="navigator-days" className="flex h-1 gap-0.5">
                  {Array.from({ length: Math.min(days.total, 60) }, (_, i) => (
                    <span key={i} className={`basis-0 grow rounded-sm ${i < days.day ? "bg-fg-muted" : "bg-control-hover"}`} />
                  ))}
                </div>
              </Line>
            )}
          </div>
        )}
      </div>
      <div className="min-w-0 border-line max-lg:border-t max-lg:pt-4 lg:border-l lg:pl-8" data-testid="navigator-facts">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-4 sm:max-lg:grid-cols-4">
          {facts.map((x) => (
            <li key={x.key}>
              <Fact x={x} on={show === x.key} onShow={onShow} />
            </li>
          ))}
        </ul>
        {f.added && (
          <p className="mt-4 border-t border-line pt-3 text-sm text-fg-secondary" data-testid="navigator-added">
            {f.added.tickets === 0 ? (
              "Nothing was added since the sprint started."
            ) : (
              <>
                {f.added.keys?.length ? (
                  <button type="button" onClick={() => onShow("added")} className={`rounded font-medium text-fg underline underline-offset-4 ${focusRing}`}>
                    {f.added.tickets} {f.added.tickets === 1 ? "ticket" : "tickets"}
                  </button>
                ) : (
                  `${f.added.tickets} ${f.added.tickets === 1 ? "ticket" : "tickets"}`
                )}
                {f.added.points ? ` (${f.added.points} ${f.added.points === 1 ? "point" : "points"})` : ""} added since the sprint started.
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

function Fact({ x, on, onShow }: { x: Filter; on: boolean; onShow: (s: Show) => void }) {
  const n = x.keys?.size;
  const body = (
    <>
      <span className={`block text-lg font-semibold text-numeric ${n ? "text-fg-strong" : "text-fg-muted"}`}>{n ?? "?"}</span>
      <span className={`block text-xs ${n ? "text-fg-secondary underline underline-offset-4" : "text-fg-muted"}`}>{x.label}</span>
    </>
  );
  const shared = { "data-testid": "navigator-fact", "data-fact": x.key } as const;
  return n ? (
    <button type="button" aria-pressed={on} onClick={() => onShow(x.key)} className={`w-full rounded-md text-left hover:text-fg ${focusRing}`} {...shared}>
      {body}
    </button>
  ) : (
    <div {...shared}>
      {body}
      {n == null && <span className="block text-xs text-fg-muted">Not known without a forecast</span>}
    </div>
  );
}
