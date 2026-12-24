"use client";

// Every ticket of the view: filters on top, then four columns that fit the
// page, or on a phone a list by stage with the work in progress open. Titles
// are always whole.

import { Segments } from "@/components/local/parts";
import Link from "next/link";
import { memo, useState, type ReactNode } from "react";
import { buttonClass, focusRing } from "@/components/ui";
import { ChevronRightIcon } from "@/components/icons";
import { InlineCode } from "@/components/inline-code";
import { inShort, itemPlace, waitingOn, type CourseItem } from "@/lib/navigator";
import { assignedToYou } from "@/lib/ticket-words";
import { waitingFor, waitingOnOrder } from "@/lib/start";
import { forPersonWords, groupsOf, type Group, type Filter, type Show } from "@/lib/navigator-plan";
import { itemLink, type Where } from "./parts";
import { ReadinessChip } from "./readiness";
import type { ReadyTicket } from "@/lib/readiness";
import { placeWords, type GiveQueue, type QueueEntry } from "@/lib/give-all";
import { RunPlaceChip } from "@/components/run-place";

/** Cards a column starts with, and more once a filter has narrowed the list. */
const FIRST = 6;
const FIRST_FILTERED = 12;

export function AllTickets({ items, mine, doneRead, filters, show, phone, where, onShow, onOpen, planned, places, queue, ready, readyBar }: { items: CourseItem[]; mine: boolean; doneRead: boolean; filters: Filter[]; show: string; phone: boolean; where: Where; onShow: (s: Show | "") => void; onOpen: (el: HTMLElement) => void; planned?: Planned; places?: Map<string, QueueEntry>; queue?: GiveQueue | null; ready?: Map<string, ReadyTicket>; readyBar?: ReactNode }) {
  const on = filters.find((f) => f.key === show && f.keys);
  const list = on ? items.filter((i) => on.keys!.has(i.key)) : items;
  const lateLabel = filters.find((f) => f.key === "late")?.label ?? "Likely late";
  const flags = { lateLabel, stuck: filters.find((f) => f.key === "stuck")?.keys, late: filters.find((f) => f.key === "late")?.keys, noplan: filters.find((f) => f.key === "noplan")?.keys };
  // A filter with nothing in it isn't offered; the one in use always is.
  const chips = filters.filter((f) => !f.hidden && (f.key === on?.key || (f.keys?.size ?? 0) > 0));
  const groups = groupsOf(list, doneRead);
  const first = on ? FIRST_FILTERED : FIRST;
  const props = { mine, where, flags, onOpen, first, planned, places, queue, ready };
  return (
    <>
      {readyBar}
      {chips.length > 0 && (
        <div role="group" aria-label="Show tickets" data-testid="navigator-filters" className="mb-3 flex flex-wrap gap-2">
          <Chip on={!on || !!on.hidden} label="All" n={items.length} onClick={() => onShow("")} testKey="all" />
          {chips.map((f) => (
            <Chip key={f.key} on={f.key === on?.key} label={f.label} n={f.keys?.size ?? 0} onClick={() => onShow(f.key === on?.key ? "" : f.key)} testKey={f.key} />
          ))}
        </div>
      )}
      {list.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-secondary">No ticket is {on?.label.toLowerCase()} any more.</p>
      ) : phone ? (
        <StageList key={on?.key ?? "all"} groups={groups.filter((g) => g.items.length > 0)} openAll={!!on} {...props} />
      ) : (
        <div className={`grid items-start gap-3 ${groups.length > 4 ? "md:grid-cols-2 xl:grid-cols-5" : "md:grid-cols-2 xl:grid-cols-4"}`} data-testid="navigator-board">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`stage-${g.key}`} data-testid="navigator-column" data-stage={g.key} className="min-w-0 rounded-lg border border-line bg-inset">
              <h3 id={`stage-${g.key}`} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs font-medium text-fg-secondary">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${g.dot}`} />
                {g.label}
                <span className="ml-auto font-normal text-numeric text-fg-muted">{g.unread ? "?" : g.items.length}</span>
              </h3>
              <div className="space-y-2 p-2">
                {g.items.length === 0 ? <p className="px-1 py-2 text-xs text-fg-muted">{g.unread ? "Done tickets aren\u2019t counted yet." : "Nothing here."}</p> : <Cards key={on?.key ?? "all"} items={g.items} boxed {...props} />}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function Chip({ on, label, n, onClick, testKey }: { on: boolean; label: string; n: number; onClick: () => void; testKey: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid="navigator-filter"
      data-filter={testKey}
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm max-md:min-h-11 ${on ? "border-transparent bg-inverse font-medium text-fg-inverse" : "border-line-strong text-fg-secondary hover:bg-control hover:text-fg"} ${focusRing}`}
    >
      {label}
      <span className={`text-xs text-numeric ${on ? "" : "text-fg-muted"}`}>{n}</span>
    </button>
  );
}

interface Flags {
  lateLabel: string;
  stuck?: Set<string> | null;
  late?: Set<string> | null;
  noplan?: Set<string> | null;
}
interface CardsProps {
  items: CourseItem[];
  /** The viewer's own tickets: their name on each says nothing. */
  mine: boolean;
  where: Where;
  flags: Flags;
  onOpen: (el: HTMLElement) => void;
  first: number;
  boxed?: boolean;
  /** What the newest plan from Claude changed, by ticket. */
  planned?: Planned;
  /** Each ticket's place in the sprint's CoderHelm queue. */
  places?: Map<string, QueueEntry>;
  queue?: GiveQueue | null;
  /** Whether each not-started ticket is ready for work. */
  ready?: Map<string, ReadyTicket>;
}

/** By ticket: "Joins Sprint 24 when sent to Jira" and "Changed in Claude by Dana Ortiz". */
export type Planned = Map<string, { joins: string; changed: string }>;

/** The first few tickets of a stage, and a button for the rest. */
function Cards({ items, mine, where, flags, onOpen, first, boxed = false, planned, places, queue, ready }: CardsProps) {
  const [all, setAll] = useState(false);
  const rest = items.length - first;
  // One over is shown: "Show 1 more" would take its place.
  const list = all || rest <= 1 ? items : items.slice(0, first);
  return (
    <>
      {list.map((i) => (
        <TicketCard key={i.key} item={i} mine={mine} where={where} stuck={!!flags.stuck?.has(i.key)} late={flags.late?.has(i.key) ? flags.lateLabel : ""} noplan={!!flags.noplan?.has(i.key)} onOpen={onOpen} boxed={boxed} plan={planned?.get(i.key)} queued={queue ? placesWords(places?.get(i.key), queue) : undefined} ready={ready?.get(i.key)} />
      ))}
      {!all && rest > 1 && (
        <button type="button" onClick={() => setAll(true)} data-testid="navigator-show-more" className={boxed ? `${buttonClass("ghost", "sm")} w-full` : `block min-h-11 w-full px-4 text-left text-sm text-accent ${focusRing}`}>
          Show {rest} more
        </button>
      )}
    </>
  );
}

const FLAG = "rounded-sm border px-1.5 text-xs";

export const TicketCard = memo(function TicketCard({ item, mine = false, where, stuck, late, noplan: noPlanFlag, boxed, onOpen, plan, queued, ready }: { item: CourseItem; mine?: boolean; where: Where; stuck: boolean; late: string; noplan: boolean; boxed: boolean; onOpen: (el: HTMLElement) => void; plan?: { joins: string; changed: string }; queued?: { words: string; failed: boolean }; ready?: ReadyTicket }) {
  const wait = waitingOn(item);
  const held = waitingOnOrder(item);
  const started = item.stage !== "to_plan" && item.stage !== "ready";
  const who = item.assignee;
  // Said until someone starts it, as For you does.
  const person = !started && !!item.for_person;
  // Readiness says what "No plan yet" said, and why.
  const verdict = !started && ready?.verdict ? ready : null;
  const noplan = noPlanFlag && !verdict;
  // In "Your tickets" every card is the viewer's: one nothing started says how to start it.
  const assigned = assignedToYou(item, mine);
  return (
    <Link
      href={itemLink(where, item.key)}
      scroll={false}
      onClick={(e) => onOpen(e.currentTarget)}
      data-testid="navigator-card"
      data-key={item.key}
      data-stage={item.stage}
      className={`group block min-w-0 ${boxed ? "rounded-md border border-line bg-surface p-3 hover:border-line-emphasis" : "px-4 py-3 hover:bg-hover"} ${focusRing}`}
    >
      <span className="block text-sm font-medium text-fg-strong text-pretty [overflow-wrap:anywhere]"><InlineCode text={item.title} /></span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
        <span className="text-data whitespace-nowrap">{item.key}</span>
        {ready?.plan?.kind === "attached" && <span data-testid="navigator-plan-version">Plan v{ready.plan.version}</span>}
        {!(mine && who.kind === "person") && <span className={who.kind === "coderhelm" ? "text-accent" : "[overflow-wrap:anywhere]"}>{who.kind === "coderhelm" ? "CoderHelm" : who.kind === "nobody" ? "Nobody yet" : who.name || "A person"}</span>}
      </span>
      {item.runs_on && <RunsOn r={item.runs_on} place={itemPlace(item)} />}
      {(stuck || late || noplan || person || verdict) && (
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {verdict && <ReadinessChip r={verdict} withReason={false} />}
          {stuck && <span className={`${FLAG} border-warn-line bg-warn-soft text-warn-strong`}>Stuck</span>}
          {late && <span className={`${FLAG} border-line-strong bg-control text-fg-secondary`}>{late}</span>}
          {noplan && (
            <span className={`${FLAG} border-line-strong text-fg-muted`} data-testid="navigator-noplan">
              No plan yet
            </span>
          )}
          {person && (
            <span className={`${FLAG} border-line-strong text-fg-muted`} data-testid="navigator-for-person">
              {forPersonWords(mine)}
            </span>
          )}
        </span>
      )}
      {verdict && verdict.reasons[0] && (
        <span data-testid="navigator-ready-why" className="mt-1 block text-xs text-fg-muted [overflow-wrap:anywhere]">
          {verdict.reasons[0].text.replace(/\.$/, "")}
        </span>
      )}
      {held.length ? (
        <span data-testid="navigator-wait" className="mt-1.5 block text-xs text-warn-strong [overflow-wrap:anywhere]">
          Waiting for {waitingFor(held)}, then CoderHelm starts
        </span>
      ) : wait ? (
        <span data-testid="navigator-wait" className="mt-1.5 block text-xs text-warn-strong [overflow-wrap:anywhere]">
          {wait.text}
        </span>
      ) : assigned ? (
        <span data-testid="navigator-assigned" className="mt-1.5 block text-xs text-fg-secondary [overflow-wrap:anywhere]">
          {assigned}
        </span>
      ) : (
        started &&
        item.status_line && <span className="mt-1.5 block text-xs text-fg-secondary [overflow-wrap:anywhere]">{inShort(item.status_line)}</span>
      )}
      {queued && (
        <span data-testid="navigator-queue-place" className={`mt-1.5 block text-xs [overflow-wrap:anywhere] ${queued.failed ? "text-warn-strong" : "text-accent"}`}>
          {queued.words}
        </span>
      )}
      {plan?.joins && (
        <span data-testid="navigator-joins" className="mt-1.5 block text-xs text-fg-secondary">
          {plan.joins}
        </span>
      )}
      {plan?.changed && (
        <span data-testid="navigator-changed-in" className="mt-1 hidden text-xs text-fg-muted group-hover:block group-focus-visible:block">
          {plan.changed}
        </span>
      )}
      {item.touches && item.touches.length > 0 && (
        <span data-testid="navigator-touches" className="mt-1 block text-xs text-fg-muted [overflow-wrap:anywhere]">
          Touches: {item.touches.join(", ")}
        </span>
      )}
    </Link>
  );
});

/** A phone: one fold per stage, the work in progress open. */
function StageList({ groups, openAll, ...rest }: { groups: Group[]; openAll: boolean } & Omit<CardsProps, "items">) {
  const start = groups.find((g) => g.key === "in_progress")?.key ?? groups[0]?.key;
  const [open, setOpen] = useState<Set<string>>(() => new Set(openAll ? groups.map((g) => g.key) : start ? [start] : []));
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="navigator-stagelist">
      {groups.map((g) => (
        <section key={g.key} data-stage={g.key} aria-labelledby={`stage-${g.key}`}>
          <h3 id={`stage-${g.key}`}>
            <button type="button" aria-expanded={open.has(g.key)} onClick={() => toggle(g.key)} data-testid="navigator-stage-toggle" className={`flex min-h-12 w-full items-center gap-2 px-4 text-left text-sm font-medium text-fg ${focusRing}`}>
              <span aria-hidden="true" className={`text-fg-muted transition-transform motion-reduce:transition-none ${open.has(g.key) ? "rotate-90" : ""}`}>
                <ChevronRightIcon />
              </span>
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${g.dot}`} />
              {g.label}
              <span className="font-normal text-numeric text-fg-muted">{g.unread ? "?" : g.items.length}</span>
            </button>
          </h3>
          {open.has(g.key) && (
            <div className="divide-y divide-line border-t border-line">
              <Cards items={g.items} {...rest} />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/** Where its run runs: a laptop badge with the machine's name, or the cloud, with progress. */
function RunsOn({ r, place }: { r: NonNullable<CourseItem["runs_on"]>; place: CourseItem["place"] }) {
  return (
    <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted" data-testid="navigator-runs-on" data-place={r.executor}>
      <RunPlaceChip place={place} />
      {r.offline && !place?.waits && <span className="text-warn-strong">Offline</span>}
      {r.task && r.of ? (
        <>
          <Segments done={r.task - 1} of={r.of} />
          <span className="tabular-nums">{r.task} of {r.of}</span>
        </>
      ) : null}
    </span>
  );
}

/** A ticket's place in the queue, as its card says it. */
function placesWords(e: QueueEntry | undefined, q: GiveQueue): { words: string; failed: boolean } | undefined {
  if (!e) return undefined;
  const words = placeWords(e, q);
  return words ? { words, failed: e.state === "failed" } : undefined;
}
