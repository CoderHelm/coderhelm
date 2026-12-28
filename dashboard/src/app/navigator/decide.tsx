"use client";

// What needs a decision, as one ranked list: stuck work, tickets with no plan
// and CoderHelm's suggestions. A row names the ticket, says what stopped and
// why, and has one button that does the next step; the rest is in its ⋯ menu.

import Link from "next/link";
import { go } from "@/lib/go";
import { useState, type ReactNode } from "react";
import { MoreMenu } from "@/components/list/list";
import { InlineCode } from "@/components/inline-code";
import type { MenuAction } from "@/components/menu";
import { buttonClass, focusRing } from "@/components/ui";
import { runHref } from "@/lib/links";
import { KIND_LOOK, shortRefs, since, type CourseItem, type CourseSuggestion } from "@/lib/navigator";
import type { Decision, Next } from "@/lib/navigator-plan";
import { verdictLabel, verdictTone } from "@/lib/readiness";
import { placeWords, type GiveQueue, type QueueEntry } from "@/lib/give-all";
import { EvidenceLines, itemLink, stuckWords, type Local, type Where } from "./parts";

/** Rows before "Show more". */
const CAP = 5;

const BAD = new Set(["checks_red", "merge_queue_failed", "run_stalled"]);

export interface DecisionActions {
  /** The viewer's own tickets are the ones shown. */
  mine: boolean;
  where: Where;
  local: Record<string, Local>;
  byKey: Map<string, CourseItem>;
  onAccept: (s: CourseSuggestion) => void;
  onDismiss: (s: CourseSuggestion) => void;
  onUndo: (id: string) => void;
  onOpen: (el: HTMLElement | null, key: string) => void;
  onPlanAll: () => void;
  onShowUnplanned: () => void;
  /** Opens the list of what CoderHelm recommends giving. */
  onGiveAll?: () => void;
}

export function Decisions({ rows, a }: { rows: Decision[]; a: DecisionActions }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) {
    return (
      <p data-testid="navigator-nothing-to-decide" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-secondary">
        Nothing is stuck, and CoderHelm has nothing to suggest.
      </p>
    );
  }
  const rest = rows.length - CAP;
  const shown = all || rest <= 1 ? rows : rows.slice(0, CAP);
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="divide-y divide-line">
        {shown.map((r) => (
          <Row key={r.id} r={r} a={a} />
        ))}
      </div>
      {rest > 1 && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} data-testid="navigator-decide-more" className={`block w-full border-t border-line px-4 py-2 text-left text-sm text-accent hover:bg-hover max-md:min-h-11 ${focusRing}`}>
          {all ? "Show fewer" : `Show ${rest} more`}
        </button>
      )}
    </div>
  );
}

/** A row's badge words, for a reason that joins another row of the same ticket. */
export function rowLabel(r: Decision): string {
  if (r.type === "stuck") return stuckWords(r.st.kind);
  if (r.type === "suggestion") return KIND_LOOK[r.s.kind]?.label ?? r.s.kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  return "";
}

function Row({ r, a }: { r: Decision; a: DecisionActions }) {
  const s = r.type === "suggestion" ? r.s : r.s;
  const local = s ? a.local[s.id] : undefined;
  const closed = local && local.state !== "error" ? local : null;

  let title: ReactNode;
  let badge: { label: string; tone: string };
  let meta: ReactNode = null;
  let detail: string;
  let main: ReactNode = null;
  const menu: MenuAction[] = [];
  const openTicket = (key: string, label = `Open ${key}`): MenuAction => ({ label, onSelect: () => a.onOpen(null, key) });
  const cls = `${buttonClass("secondary", "sm")} whitespace-nowrap`;
  const plain = "border-line-strong bg-control text-fg-secondary";

  if (r.type === "stuck") {
    const { st, item } = r;
    title = (
      <Link href={itemLink(a.where, st.key)} scroll={false} onClick={(e) => a.onOpen(e.currentTarget, "")} className={`rounded hover:underline ${focusRing}`}>
        <InlineCode text={item?.title || st.key} />
      </Link>
    );
    badge = { label: stuckWords(st.kind), tone: BAD.has(st.kind) ? "border-bad-line bg-bad-soft text-bad" : "border-warn-line bg-warn-soft text-warn-strong" };
    // The reason often says how long itself, in working days: one number, not two.
    const age = /\b\d[\d.]* (?:working )?(?:days?|h|min)\b/.test(st.reason) ? "" : since(st.since);
    meta = (
      <>
        <span className="text-data">{st.key}</span>
        {age && <span>for {age}</span>}
      </>
    );
    detail = shortRefs(st.reason);
    const pr = item?.pr?.url ? { href: item.pr.url, label: "Open the pull request" } : null;
    const run = item?.run ? runHref(item.run.id) : null;
    if (s) {
      main = (
        <button type="button" onClick={() => a.onAccept(s)} data-testid="navigator-stuck-action" className={cls}>
          {s.action.label}
        </button>
      );
    } else if (run && (st.kind === "needs_input" || st.kind === "run_stalled")) {
      main = (
        <Link href={run} data-testid="navigator-stuck-open" className={cls}>
          Open the run
        </Link>
      );
    } else if (pr) {
      main = (
        <a href={pr.href} target="_blank" rel="noreferrer" data-testid="navigator-stuck-open" className={cls}>
          {pr.label}
        </a>
      );
    } else {
      main = (
        <Link href={itemLink(a.where, st.key)} scroll={false} onClick={(e) => a.onOpen(e.currentTarget, "")} data-testid="navigator-stuck-open" className={cls}>
          Open the ticket
        </Link>
      );
    }
    menu.push(openTicket(st.key, "Open the ticket"));
    if (pr) menu.push({ label: pr.label, onSelect: () => window.open(pr.href, "_blank", "noopener") });
    if (run) menu.push({ label: "Open the run", onSelect: () => go(run) });
  } else if (r.type === "give_all") {
    title = `Give ${r.count} recommended ${r.count === 1 ? "ticket" : "tickets"} to CoderHelm`;
    badge = { label: "CoderHelm can do it", tone: plain };
    detail = `${r.count === 1 ? "It has" : "They have"} a clear plan and a small scope, and nobody holds ${r.count === 1 ? "it" : "them"}. You see the list in Navigator’s order and untick any before anything is given; CoderHelm runs them one after the other.`;
    main = (
      <button type="button" onClick={() => a.onGiveAll?.()} data-testid="navigator-give-all-offer" className={cls}>
        Review the list
      </button>
    );
  } else if (r.type === "plan") {
    title = r.count === r.total ? (r.total === 1 ? "This ticket has no plan yet" : `None of the ${r.total} tickets has a plan yet`) : `${r.count} of ${r.total} tickets ${r.count === 1 ? "has" : "have"} no plan yet`;
    badge = { label: "Planning", tone: plain };
    detail = `${r.count === 1 ? "Its" : "Their"} place in the order is a guess until then. CoderHelm writes the plan and asks for your OK before it codes.${r.forPeople ? ` ${r.forPeople} more ${r.forPeople === 1 ? "is" : "are"} better for ${a.mine ? "you" : "a person"}, so ${r.forPeople === 1 ? "it is" : "they are"} left out.` : ""}`;
    main = (
      <button type="button" onClick={() => (s ? a.onAccept(s) : a.onPlanAll())} data-testid="navigator-unplanned-plan" className={cls}>
        {r.count === 1 ? "Plan it" : "Plan them"}
      </button>
    );
    menu.push({ label: r.count === 1 ? "Show the ticket" : `Show the ${r.count} tickets`, onSelect: a.onShowUnplanned });
  } else {
    const look = KIND_LOOK[r.s.kind];
    const only = r.s.keys.length === 1 ? a.byKey.get(r.s.keys[0]) : undefined;
    // About one ticket: it is named like every other row, and the button says what to do.
    title = only ? (
      <Link href={itemLink(a.where, only.key)} scroll={false} onClick={(e) => a.onOpen(e.currentTarget, "")} className={`rounded hover:underline ${focusRing}`}>
        <InlineCode text={only.title || only.key} />
      </Link>
    ) : (
      r.s.text
    );
    // Readiness says it isn't ready: never "CoderHelm can do it", and its button opens the ticket.
    const held = r.ready?.verdict && r.ready.verdict !== "ready" ? r.ready.verdict : null;
    badge = held
      ? { label: verdictLabel(held), tone: verdictTone(held) }
      : { label: only && r.s.kind === "give_to_coderhelm" ? "CoderHelm can do it" : (look?.label ?? r.s.kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())), tone: plain };
    // The words name tickets by key: say which they are, when there are few.
    const named = r.s.keys.map((k) => a.byKey.get(k)).filter((i): i is CourseItem => !!i);
    if (only) meta = <span className="text-data">{only.key}</span>;
    else if (named.length > 0 && named.length <= 2) {
      meta = named.map((i) => (
        <Link key={i.key} href={itemLink(a.where, i.key)} scroll={false} onClick={(e) => a.onOpen(e.currentTarget, "")} className={`min-w-0 rounded hover:underline max-md:py-1 [overflow-wrap:anywhere] ${focusRing}`}>
          <span className="text-data">{i.key}</span> <InlineCode text={i.title} />
        </Link>
      ));
    }
    detail = held && r.ready?.reasons[0] ? r.ready.reasons[0].text : r.s.why;
    main =
      held && only ? (
        <Link href={itemLink(a.where, only.key)} scroll={false} onClick={(e) => a.onOpen(e.currentTarget, "")} data-testid="navigator-ready-open" className={cls}>
          Open the ticket
        </Link>
      ) : (
        <button type="button" onClick={() => a.onAccept(r.s)} data-testid="navigator-accept" className={cls}>
          {r.s.action.label}
        </button>
      );
    for (const k of r.s.keys.slice(0, 3)) menu.push(openTicket(k));
    menu.push({ label: "Not now", note: "Hidden until something changes", onSelect: () => a.onDismiss(r.s) });
  }

  // Other reasons about the same ticket, on this one row; their actions in the menu.
  const also = r.type === "suggestion" || r.type === "stuck" ? (r.also ?? []) : [];
  for (const x of also) if (x.s) menu.push({ label: x.s.action.label, onSelect: () => a.onAccept(x.s!) });
  const evidence = r.type === "suggestion" || r.type === "stuck" ? (s?.evidence ?? []) : [];
  const ids =
    r.type === "stuck"
      ? { "data-testid": "navigator-stuck", "data-key": r.st.key, "data-kind": r.st.kind }
      : r.type === "plan"
        ? { "data-testid": "navigator-unplanned" }
        : r.type === "give_all"
          ? { "data-testid": "navigator-suggestion", "data-kind": "give_all" }
        : { "data-testid": "navigator-suggestion", "data-kind": r.s.kind, "data-id": r.s.id };
  return (
    <article {...ids} className="grid min-w-0 gap-x-4 gap-y-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-fg-strong text-pretty [overflow-wrap:anywhere]">{title}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
          <span className={`rounded-sm border px-1.5 ${badge.tone}`}>{badge.label}</span>
          {meta}
        </div>
        <p className="mt-1 text-xs leading-5 text-fg-secondary text-pretty [overflow-wrap:anywhere]" data-testid="navigator-why">
          {detail}
        </p>
        {also.map((x, i) => (
          <p key={i} className="mt-1.5 text-xs leading-5 text-fg-secondary text-pretty [overflow-wrap:anywhere]" data-testid="navigator-also">
            {x.label && <span className={`mr-2 rounded-sm border px-1.5 ${plain}`}>{x.label}</span>}
            {shortRefs(x.text)}
          </p>
        ))}
        {evidence.length > 0 && (
          <details className="mt-1 text-xs text-fg-muted">
            <summary className={`inline-block cursor-pointer rounded underline underline-offset-4 hover:text-fg max-md:py-2 ${focusRing}`}>Why</summary>
            <div className="mt-1">
              <EvidenceLines lines={evidence} />
            </div>
          </details>
        )}
        {local?.state === "error" && (
          <p role="alert" className="mt-1 text-xs text-bad" data-testid="navigator-suggestion-error">
            {local.message}
          </p>
        )}
      </div>
      {closed ? (
        <div role="status" className="flex items-center gap-2 text-xs md:self-start" data-testid="navigator-suggestion-done" data-state={closed.state}>
          <span className={`min-w-0 max-md:flex-1 md:max-w-56 ${closed.state === "accepted" ? "text-good" : "text-fg-muted"}`}>{closed.state === "accepted" ? closed.message : "Hidden until something changes"}</span>
          {(closed.state === "dismissed" || closed.undo) && (
            <button type="button" onClick={() => (closed.state === "dismissed" ? a.onUndo(closed.s.id) : closed.undo?.())} data-testid="navigator-undo" className={`${buttonClass("ghost", "sm")} text-accent`}>
              Undo
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 max-md:justify-end md:self-start">
          {main}
          {r.type !== "give_all" && <MoreMenu compact buttonLabel={`More for ${r.type === "stuck" ? r.st.key : r.type === "plan" ? "the tickets with no plan" : r.s.text}`} items={menu} />}
        </div>
      )}
    </article>
  );
}

/** The next few tickets to start, each with why it is there. */
export function StartNext({ rows, mine, where, onOpen, places, queue }: { rows: Next[]; mine: boolean; where: Where; onOpen: (el: HTMLElement) => void; places?: Map<string, QueueEntry>; queue?: GiveQueue | null }) {
  if (rows.length === 0) {
    return (
      <p data-testid="navigator-next-empty" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-secondary">
        Every ticket here has started.
      </p>
    );
  }
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="navigator-next">
      {rows.map(({ item: i, why }) => {
        const q = queue ? places?.get(i.key) : undefined;
        return (
        <li key={i.key}>
          <Link href={itemLink(where, i.key)} scroll={false} onClick={(e) => onOpen(e.currentTarget)} data-testid="navigator-next-row" data-key={i.key} className={`block px-4 py-3 hover:bg-hover ${focusRing} focus-visible:outline-offset-[-2px]`}>
            <span className="block text-sm font-medium text-fg-strong text-pretty [overflow-wrap:anywhere]"><InlineCode text={i.title} /></span>
            <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-fg-muted">
              <span className="text-data">{i.key}</span>
              <span className="text-fg-secondary [overflow-wrap:anywhere]">{why}</span>
              {!(mine && i.assignee.kind === "person") && <span>{i.assignee.kind === "coderhelm" ? "CoderHelm has it" : i.assignee.kind === "nobody" ? "Nobody has it yet" : i.assignee.name || "Someone has it"}</span>}
              {q && queue && placeWords(q, queue) && (
                <span className={q.state === "failed" ? "text-warn-strong" : "text-accent"} data-testid="navigator-queue-place">
                  {placeWords(q, queue)}
                </span>
              )}
            </span>
          </Link>
        </li>
        );
      })}
    </ol>
  );
}
