"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { WarningIcon } from "@/components/icons";
import { focusRing } from "@/components/ui";
import { epicMark, epicMeta } from "@/lib/jira-epics";
import type { EpicLine, VoyageSummary } from "@/lib/voyages";
import { Chip, GripIcon, HealthPill, Pill, StateBar, dayText, voyageHref } from "../parts";

const COLS = "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.9fr)]";

/** Moves `id` to `to` in `ids`. */
export function moved(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** A voyage's Jira epic: "Synced with Jira", its key (to Jira), then its status, issues and last read. */
function EpicRow({ e }: { e: EpicLine }) {
  const mark = epicMark(e);
  return (
    <div className="mt-1.5 text-xs text-fg-muted" data-testid="voyage-epic">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Chip tone={mark.tone} testId="voyage-epic-mark">{mark.text}</Chip>
        {e.url ? (
          <a href={e.url} target="_blank" rel="noreferrer" className={`relative z-10 rounded font-medium text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
            {e.key}
            <span className="sr-only"> (opens Jira)</span>
          </a>
        ) : (
          <span className="font-medium text-fg-secondary">{e.key}</span>
        )}
      </p>
      <p className="mt-1 text-numeric [overflow-wrap:anywhere]">{epicMeta(e).join(" · ")}</p>
    </div>
  );
}

function Row({
  v,
  rank,
  reorder,
  onKeyMove,
  dragging,
  over,
  dragProps,
}: {
  v: VoyageSummary;
  rank?: number;
  reorder: boolean;
  onKeyMove: (dir: -1 | 1) => void;
  dragging: boolean;
  over: boolean;
  dragProps: React.LiHTMLAttributes<HTMLLIElement>;
}) {
  const href = voyageHref(v.id, v.state);
  return (
    <li
      {...dragProps}
      data-testid="voyage-row"
      data-id={v.id}
      className={`group relative flex min-w-0 items-start gap-3 px-4 py-4 hover:bg-hover ${dragging ? "opacity-50" : ""} ${over ? "shadow-[inset_0_2px_0_var(--ch-accent-solid)]" : ""}`}
    >
      {reorder && <span className="mt-0.5 w-5 shrink-0 text-right text-xs font-medium text-fg-muted text-numeric md:hidden">{rank}</span>}
      {reorder ? (
        <button
          type="button"
          data-testid="voyage-grip"
          aria-label={`Priority ${rank} of ${v.title}. Arrow up or down to move it.`}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              onKeyMove(e.key === "ArrowUp" ? -1 : 1);
            }
          }}
          className={`relative z-10 -my-1 -ml-2 flex w-7 shrink-0 cursor-grab items-center justify-end gap-0.5 rounded py-1 text-xs font-medium text-fg-muted text-numeric max-md:hidden ${focusRing}`}
        >
          <span aria-hidden="true" className="text-fg-subtle opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
            <GripIcon size={12} />
          </span>
          <span aria-hidden="true">{rank}</span>
        </button>
      ) : rank ? (
        <span className="mt-0.5 w-5 shrink-0 text-right text-xs font-medium text-fg-muted text-numeric">{rank}</span>
      ) : null}
      <div className={`grid min-w-0 flex-1 gap-x-8 gap-y-3 ${COLS}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href} draggable={false} className={`rounded text-sm font-medium text-fg [overflow-wrap:anywhere] hover:underline underline-offset-4 after:absolute after:inset-0 ${focusRing}`}>
              {v.title}
            </Link>
            {v.state === "breakdown" && v.epic?.from_jira ? <Pill tone="muted" testId="voyage-health">Waits for Start</Pill> : <HealthPill state={v.state} health={v.health} />}
          </div>
          {v.epic ? (
            <>
              {(v.owner_name || v.repos.length > 0) && (
                <p className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">{[v.owner_name, v.repos.join(", ")].filter(Boolean).join(" · ")}</p>
              )}
              <EpicRow e={v.epic} />
            </>
          ) : (
            <p className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">
              {[v.owner_name, v.repos.join(", "), v.tracker_text].filter(Boolean).join(" · ")}
            </p>
          )}
          {v.needs.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-warn" data-testid="voyage-needs">
              <span aria-hidden="true" className="mt-0.5 inline-flex h-3 w-3 shrink-0 [&_svg]:h-full [&_svg]:w-full"><WarningIcon /></span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{v.needs.join(" · ")}</span>
            </p>
          )}
          {v.waits_on.map((w) => (
            <p key={w} className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">{w}</p>
          ))}
        </div>
        <div className="min-w-0 self-center">
          <StateBar counts={v.counts} total={v.total} />
          <p className="mt-1.5 text-xs text-fg-muted text-numeric">{v.total ? `${v.merged} of ${v.total} merged` : "No items yet"}</p>
        </div>
        <div className="min-w-0 self-center text-sm">
          <p className="font-medium text-fg">{v.forecast_text}</p>
          {v.forecast_sub ? (
            <p className="text-xs text-fg-muted">{v.forecast_sub}</p>
          ) : v.state === "breakdown" && v.epic?.from_jira ? (
            <p className="text-xs text-fg-muted">Runs when someone starts it</p>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * The voyages in priority order. When the person may reorder, a row drags
 * to a new place (or its number takes the arrow keys), and a higher voyage
 * gets free slots first.
 */
export function VoyageRows({
  voyages,
  ranked,
  canReorder,
  onReorder,
}: {
  voyages: VoyageSummary[];
  ranked: boolean;
  canReorder: boolean;
  onReorder: (order: string[], moved: VoyageSummary, to: number) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const grips = useRef<HTMLUListElement | null>(null);
  const ids = voyages.map((v) => v.id);
  const reorder = ranked && canReorder && voyages.length > 1;

  const move = (id: string, to: number) => {
    const next = moved(ids, id, to);
    if (next.join() === ids.join()) return;
    const v = voyages.find((x) => x.id === id)!;
    onReorder(next, v, next.indexOf(id));
    // Keep the keyboard on the row that moved.
    requestAnimationFrame(() => grips.current?.querySelector<HTMLButtonElement>(`[data-id="${id}"] [data-testid="voyage-grip"]`)?.focus());
  };

  return (
    <div>
      <div className="hidden px-4 pb-2 text-xs text-fg-muted lg:flex lg:gap-3" aria-hidden="true">
        {ranked && <span className="w-5" />}
        <div className={`grid flex-1 gap-x-8 ${COLS}`}>
          <span>Voyage</span>
          <span>Progress</span>
          <span>Forecast</span>
        </div>
      </div>
      <ul ref={grips} className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="voyage-rows">
        {voyages.map((v, i) => (
          <Row
            key={v.id}
            v={v}
            rank={ranked ? i + 1 : undefined}
            reorder={reorder}
            onKeyMove={(dir) => move(v.id, i + dir)}
            dragging={drag === v.id}
            over={over === v.id && drag !== v.id}
            dragProps={
              reorder
                ? {
                    draggable: true,
                    onDragStart: (e) => {
                      setDrag(v.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", v.id);
                    },
                    onDragOver: (e) => {
                      if (!drag) return;
                      e.preventDefault();
                      if (over !== v.id) setOver(v.id);
                    },
                    onDrop: (e) => {
                      e.preventDefault();
                      const from = drag ?? e.dataTransfer.getData("text/plain");
                      setDrag(null);
                      setOver(null);
                      if (from && from !== v.id) move(from, i);
                    },
                    onDragEnd: () => {
                      setDrag(null);
                      setOver(null);
                    },
                  }
                : {}
            }
          />
        ))}
      </ul>
    </div>
  );
}

/** Finished voyages: what they took against what was forecast. */
export function DoneRecently({ voyages }: { voyages: VoyageSummary[] }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="done-recently">
      {voyages.map((v) => {
        const [what, ...how] = (v.done_note ?? "").split(" · ");
        const note = [v.done_at ? `Done ${dayText(v.done_at)}` : "", ...how].filter(Boolean).join(" · ");
        return (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <Link href={voyageHref(v.id, v.state)} className={`rounded text-sm font-medium text-fg [overflow-wrap:anywhere] hover:underline underline-offset-4 ${focusRing}`}>
                {v.title}
              </Link>
              <p className="text-xs text-fg-muted">{[v.owner_name, v.repos.join(", "), what].filter(Boolean).join(" · ")}</p>
            </div>
            {note && <span className="text-xs text-fg-muted">{note}</span>}
          </li>
        );
      })}
    </ul>
  );
}
