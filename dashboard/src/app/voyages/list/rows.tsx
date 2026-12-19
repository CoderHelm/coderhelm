"use client";

import { useRef, useState, type ReactNode } from "react";
import { Chip, List, ListRow, type MenuAction } from "@/components/list";
import { focusRing } from "@/components/ui";
import { epicMark, epicMeta } from "@/lib/jira-epics";
import { progressText, rowSentence, voyageStatus } from "@/lib/voyage-list";
import type { EpicLine, VoyageSummary } from "@/lib/voyages";
import { GripIcon, StateBar, dayText, voyageHref } from "../parts";

/** Moves `id` to `to` in `ids`. */
export function moved(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** The epic's key, to Jira. */
function EpicKey({ e }: { e: EpicLine }) {
  return e.url ? (
    <a href={e.url} target="_blank" rel="noreferrer" data-testid="voyage-epic" className={`relative rounded font-medium text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
      Jira {e.key}
      <span className="sr-only"> (opens Jira)</span>
    </a>
  ) : (
    <span data-testid="voyage-epic" className="font-medium text-fg-secondary">
      Jira {e.key}
    </span>
  );
}

/** Progress and forecast, under the title: the bar, what is done, and when it is likely to finish. */
function Progress({ v }: { v: VoyageSummary }) {
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1">
      <div className="w-full min-w-0 max-w-72">
        <StateBar counts={v.counts} total={v.total} className="h-1.5" />
        <p className="mt-1 text-xs text-fg-muted text-numeric" data-testid="voyage-progress">
          {progressText(v)}
        </p>
      </div>
      <p className="min-w-48 flex-1 text-xs text-fg-muted" data-testid="voyage-forecast">
        <span className="font-medium text-fg-secondary">{v.forecast_text}</span>
        {v.forecast_sub ? ` · ${v.forecast_sub}` : ""}
      </p>
    </div>
  );
}

function metaOf(v: VoyageSummary): ReactNode[] {
  const epic = v.epic;
  const mark = epic ? epicMark(epic) : null;
  // A voyage brought in from Jira has no owner until someone starts it;
  // whoever presses Start owns it.
  const owner = v.owner_name || (epic?.from_jira && !v.started ? <span key="owner" data-testid="voyage-no-owner">No owner until someone starts it</span> : null);
  return [
    owner,
    v.repos.length ? v.repos.join(", ") : null,
    epic ? <EpicKey key="epic" e={epic} /> : v.tracker_text || null,
    epic ? epicMeta(epic).join(" · ") : null,
    // Only when the sync needs a look: in sync is the normal case.
    mark && mark.tone !== "accent" ? (
      <span key="mark" className={mark.tone === "bad" ? "text-bad" : "text-warn"} data-testid="voyage-epic-mark">
        {mark.text}
      </span>
    ) : null,
  ];
}

/**
 * The voyages, a row each, in the shared list look. On Active the order is
 * priority: when the person may reorder, a row drags to a new place (or its
 * number takes the arrow keys), and a higher voyage gets free slots first.
 */
export function VoyageRows({
  voyages,
  ranked,
  canReorder,
  onReorder,
  rowMenu,
}: {
  voyages: VoyageSummary[];
  ranked: boolean;
  canReorder: boolean;
  onReorder: (order: string[], moved: VoyageSummary, to: number) => void;
  /** The row's "⋯" menu (reassign, Run on). */
  rowMenu?: (v: VoyageSummary) => MenuAction[];
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const box = useRef<HTMLUListElement | null>(null);
  const ids = voyages.map((v) => v.id);
  const reorder = ranked && canReorder && voyages.length > 1;

  const move = (id: string, to: number) => {
    const next = moved(ids, id, to);
    if (next.join() === ids.join()) return;
    const v = voyages.find((x) => x.id === id)!;
    onReorder(next, v, next.indexOf(id));
    // Keep the keyboard on the row that moved.
    requestAnimationFrame(() => box.current?.querySelector<HTMLButtonElement>(`[data-id="${id}"] [data-testid="voyage-grip"]`)?.focus());
  };

  return (
    <List label="Voyages" listRef={box} listProps={{ "data-testid": "voyage-rows" }}>
      {voyages.map((v, i) => {
        const status = voyageStatus(v);
        const rank = i + 1;
        const leading = reorder ? (
          <button
            type="button"
            data-testid="voyage-grip"
            aria-label={`Priority ${rank} of ${v.title}. Arrow up or down to move it.`}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                move(v.id, i + (e.key === "ArrowUp" ? -1 : 1));
              }
            }}
            className={`group/grip -my-0.5 flex w-8 cursor-grab items-center justify-end gap-0.5 rounded text-xs font-medium text-fg-muted text-numeric ${focusRing}`}
          >
            <span aria-hidden="true" className="text-fg-subtle opacity-40 group-hover/grip:opacity-100">
              <GripIcon size={12} />
            </span>
            <span aria-hidden="true">{rank}</span>
          </button>
        ) : ranked ? (
          <span className="inline-block w-8 text-right text-xs font-medium text-fg-muted text-numeric">{rank}</span>
        ) : undefined;
        const menu = rowMenu?.(v);
        return (
          <ListRow
            key={v.id}
            testId="voyage-row"
            data={{ id: v.id, state: v.state }}
            status={{ tone: status.tone, live: status.live }}
            leading={leading}
            title={v.title}
            titleText={v.title}
            href={voyageHref(v.id, v.state, !!v.epic?.from_jira)}
            meta={metaOf(v)}
            summary={v.needs.length ? <span data-testid="voyage-needs">{v.needs.join(" · ")}</span> : v.paused_note || undefined}
            summaryTone={v.needs.length ? "waiting" : undefined}
            chips={
              <span data-testid="voyage-health">
                <Chip tone={status.tone}>{status.label}</Chip>
              </span>
            }
            menu={menu && menu.length ? menu : undefined}
            menuLabel={`Actions for ${v.title}`}
            className={`${drag === v.id ? "opacity-50" : ""} ${over === v.id && drag !== v.id ? "shadow-[inset_0_2px_0_var(--ch-accent-solid)]" : ""}`}
            rowProps={{
              "aria-label": rowSentence(v.title, v),
              ...(reorder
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
                : {}),
            }}
          >
            {v.waits_on.map((w) => (
              <p key={w} className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">
                {w}
              </p>
            ))}
            <Progress v={v} />
          </ListRow>
        );
      })}
    </List>
  );
}

/** Finished voyages: what they took against what was forecast. */
export function DoneRecently({ voyages }: { voyages: VoyageSummary[] }) {
  return (
    <List label="Done recently" listProps={{ "data-testid": "done-recently" }}>
      {voyages.map((v) => {
        const [what, ...how] = (v.done_note ?? "").split(" · ");
        return (
          <ListRow
            key={v.id}
            testId="done-row"
            status={{ tone: "merged" }}
            title={v.title}
            href={voyageHref(v.id, v.state, !!v.epic?.from_jira)}
            meta={[v.owner_name || null, v.repos.join(", ") || null, what || null, ...how]}
            chips={v.done_at ? <span className="text-xs text-fg-muted">Done {dayText(v.done_at)}</span> : undefined}
          />
        );
      })}
    </List>
  );
}
