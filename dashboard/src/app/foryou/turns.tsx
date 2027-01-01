"use client";

// The list under "Do this next", by whose turn it is: yours now, waiting on
// others, with CoderHelm. Every row is one line with one button; what
// else it can do is behind its menu, and its reason is one click away.

import Link from "next/link";
import { go } from "@/lib/go";
import { useState, type ReactNode } from "react";
import { MoreMenu } from "@/components/list/list";
import type { MenuAction } from "@/components/menu";
import { SectionHeading } from "@/components/page";
import { buttonClass, focusRing } from "@/components/ui";
import { api } from "@/lib/api";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { forYouChanged, waited, type ActOp, type WaitingItem, type WaitingSummary, type Work } from "@/lib/foryou";
import { headline } from "@/lib/foryou-moves";
import type { AtWork, Bundle, YourRow } from "@/lib/foryou-turns";
import { courseHref } from "@/lib/navigator";
import { changeStart } from "@/lib/start";
import { Badge, choicesOf, Confirm, FixOn, fixChoice, hasBadge, MainButton, menuOf, readingTime, Wait, type MoveActions } from "./moves";
import { ago, Inline } from "./parts";
import { RunPlaceChip } from "@/components/run-place";

const isExternal = (href: string | null | undefined) => !!href && href.startsWith("http");
const outside = (href: string | null | undefined) => (isExternal(href) ? { target: "_blank", rel: "noreferrer" } : {});

/** A group's heading, its rows in one card, and Show all past `cap`. */
export function TurnSection({ id, title, count, lead, rows, tail, cap }: { id: string; title: string; count?: number; lead?: ReactNode; rows: ReactNode[]; /** Always shown, after the rows. */ tail?: ReactNode[]; cap: number }) {
  const [all, setAll] = useState(false);
  const rest = rows.length - cap;
  // One row over the limit is shown: "Show 1 more" would take its place.
  const shown = all || rest <= 1 ? rows : rows.slice(0, cap);
  return (
    <section aria-labelledby={`h-${id}`} data-testid={`fy-section-${id}`} className="min-w-0">
      <SectionHeading id={`h-${id}`} count={count || undefined}>
        {title}
      </SectionHeading>
      {lead && <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">{lead}</p>}
      <div className="mt-3 overflow-hidden rounded-lg border border-line bg-surface">
        <ul className="divide-y divide-line">
          {shown}
          {tail}
        </ul>
        {rest > 1 && (
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} data-testid="fy-show-more" className={`block w-full border-t border-line px-4 py-2 text-left text-sm text-accent hover:bg-hover ${focusRing}`}>
            {all ? "Show fewer" : `Show ${rest} more`}
          </button>
        )}
      </div>
    </section>
  );
}

/** The row's layout: on a wide screen one line, on a phone the title over its meta and button. */
const LINE = "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:flex-nowrap";
const TITLE = "relative min-w-0 flex-1 basis-full truncate text-sm font-medium text-fg-strong sm:basis-auto";
const META = "flex min-w-0 shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-fg-muted";
/** The row's button and menu: at the right end, on the next line when the tag needs the room. */
const ACTIONS = "ml-auto flex shrink-0 items-center gap-2";
/** On a wide screen the rows' times and places line up, whatever the button says. */
const COLUMN = "lg:min-w-68 lg:justify-end";

/** One thing that is yours: its tag, its title, where it is, how long it has waited, its button and its menu. */
export function YourLine({ row, focused, a }: { row: YourRow; focused: boolean; a: MoveActions }) {
  const { item } = row.move;
  const [confirm, setConfirm] = useState<ActOp | null>(null);
  const { main, more } = choicesOf(item, !!a.onAct);
  const { title, detail } = headline(item);
  const ask = (op: ActOp) => (op === "fix" ? a.onAct?.(item, op) : setConfirm(op));
  const extra = row.move.more.length;
  const fix = a.onAct ? fixChoice(item, more) : null;
  return (
    <li
      data-fy-row=""
      data-key={item.key}
      data-run={item.run_id ?? undefined}
      data-testid="fy-need"
      data-group={row.group}
      data-kind={item.kind}
      data-on-it={item.on_it ? "" : undefined}
      tabIndex={-1}
      className={`outline-none ${focused ? "bg-hover ring-1 ring-inset ring-line-emphasis" : ""}`}
    >
      <div className={LINE}>
        <div className={TITLE} title={detail ? `${title}: ${detail}` : title}>
          {item.href ? (
            <a href={item.href} {...outside(item.href)} className={`rounded hover:underline ${focusRing}`}>
              <Inline text={title} />
            </a>
          ) : (
            <Inline text={title} />
          )}
          {detail && (
            <>
              <span className="sr-only">: </span>
              <span className="sr-only" data-testid="fy-why">
                <Inline text={detail} />
              </span>
            </>
          )}
        </div>
        <div className={META}>
          <span className="shrink-0 text-xs">
            <Badge item={item} />
          </span>
          {/* On a phone the tag says enough; the place is in the title's link. */}
          <span className={`max-w-40 truncate ${hasBadge(item) ? "max-sm:hidden" : ""}`} title={item.where}>
            {item.where}
          </span>
          {item.size && (
            <span className="whitespace-nowrap max-sm:hidden" data-testid="fy-size">
              {item.size.lines} {item.size.lines === 1 ? "line" : "lines"}, {readingTime(item.size)}
            </span>
          )}
          {extra > 0 && <span className="whitespace-nowrap">and {extra} like it</span>}
          {item.admin && (
            <span className="shrink-0 rounded-sm border border-line-strong px-1.5" data-testid="fy-admin">
              Team admin
            </span>
          )}
          {item.on_it && <span className="whitespace-nowrap" data-testid="fy-on-it">{item.on_it.who} is on it</span>}
        </div>
        <div className={`${ACTIONS} ${COLUMN}`}>
          <Wait since={item.since} column />
          {main && <MainButton item={item} main={main} primary={false} a={a} />}
          {fix && <FixOn item={item} label={fix.label} a={a} primary={false} />}
          <MoreMenu compact buttonLabel={`More for ${item.where}`} items={menuOf(item, more.filter((m) => m !== fix), a, ask)} />
        </div>
      </div>
      {confirm && (
        <div className="px-4 pb-3">
          <Confirm op={confirm} onNo={() => setConfirm(null)} onYes={() => { const op = confirm; setConfirm(null); a.onAct?.(item, op); }} />
        </div>
      )}
    </li>
  );
}

/** Many findings of one kind: one row that opens the page made for them. */
export function BundleLine({ b }: { b: Bundle }) {
  return (
    <li data-testid="fy-bundle" data-bundle={b.id} data-count={b.count} className={LINE}>
      <div className={TITLE}>{b.title}</div>
      <div className={META}>
        <span>oldest {waited(b.since) || "today"}</span>
      </div>
      <div className={ACTIONS}>
        <Link href={b.action.href} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-testid="fy-bundle-open">
          {b.action.label}
        </Link>
      </div>
    </li>
  );
}

const whoHas = (w: WaitingItem) => (w.next?.who ? `@${w.next.who}` : w.next?.turn === "coderhelm" ? "CoderHelm" : w.next?.turn === "machines" ? "checks" : "someone");

/** One of your pull requests where someone else has the turn: who, how long, and Nudge. */
export function WaitLine({ w, onNudge, onUnnudge }: { w: WaitingItem; onNudge?: (w: WaitingItem) => void; onUnnudge?: (w: WaitingItem) => void }) {
  const sent = w.nudge?.sent ?? null;
  const to = w.nudge ? w.nudge.to : w.next.who;
  const what = `${whoHas(w)}, ${w.next.what}`;
  return (
    <li data-testid="fy-waiting" data-key={w.key} className={LINE}>
      <div className={TITLE} title={`${w.title}: ${what}`}>
        <a href={w.href} target="_blank" rel="noreferrer" className={`rounded hover:underline ${focusRing}`}>
          <Inline text={w.title} />
        </a>
      </div>
      <div className={META}>
        <span className="max-w-56 shrink-0 truncate" title={what}>
          on <span className="text-fg">{whoHas(w)}</span>
        </span>
        <span className="max-w-40 truncate max-sm:hidden">{w.where}</span>
        {(w.notes ?? []).map((n) => (
          <span key={n.text} className="max-w-48 truncate max-sm:hidden" title={n.text} data-testid="fy-note">
            {n.text}
          </span>
        ))}
      </div>
      <div className={`${ACTIONS} ${COLUMN}`}>
        <Wait since={w.since} column />
        {sent ? (
          <span className="flex min-w-0 items-center gap-1 text-xs text-fg-muted" data-testid="fy-nudged" title={`${sent.mine ? "You" : `@${sent.by}`} nudged @${sent.to}. One nudge a day at most.`}>
            <a href={sent.comment_url} target="_blank" rel="noreferrer" className="truncate underline underline-offset-4">
              {sent.mine ? "Nudged" : `@${sent.by} nudged`} <span className="sr-only">@{sent.to}</span> {ago(new Date(sent.at * 1000).toISOString())}
            </a>
            {sent.mine && onUnnudge && (
              <button type="button" onClick={() => onUnnudge(w)} className={buttonClass("ghost", "sm")} data-testid="fy-unnudge">
                Undo
              </button>
            )}
          </span>
        ) : (
          to &&
          w.pr &&
          onNudge && (
            <button type="button" onClick={() => onNudge(w)} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} aria-label={`Nudge @${to} on ${w.where}`} title={`Comments on the pull request, asking @${to} politely, from you. One a day; you can undo it.`} data-testid="fy-nudge">
              Nudge
            </button>
          )
        )}
      </div>
    </li>
  );
}

/** A red main that holds some of your pull requests, at the top of Waiting on others. */
export function SummaryLine({ s }: { s: WaitingSummary }) {
  return (
    <li data-testid="fy-waiting-summary" data-key={s.key} className={LINE}>
      <div className={`${TITLE} text-bad`} title={s.text}>
        {s.text}
      </div>
      <div className={ACTIONS}>
        <Link href={s.href} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} aria-label={`See your PRs in ${s.repo}`}>
          See them
        </Link>
      </div>
    </li>
  );
}

/** "CI round 2" in plain words. */
function stageWords(w: Work): string {
  if (w.waiting_for) return `Waiting for ${w.waiting_for.what}`;
  if (w.stage === "waiting") return "Paused";
  const label = w.stage_label || { planning: "Planning", coding: "Coding", ci: "Checks", waiting: "Paused", pr_ready: "Pull request ready" }[w.stage];
  return label.replace(/^CI round (\d+)$/i, "Checks, round $1").replace(/^CI$/, "Checks");
}

/** What CoderHelm has: a run with its step, or one of your pull requests it is working on. Status only; the run page has the rest. */
export function WorkLine({ at }: { at: AtWork }) {
  if (at.kind === "pr") {
    const w = at.item;
    return (
      <li data-testid="fy-work" data-key={w.key} className={LINE}>
        <div className={TITLE} title={w.title}>
          <a href={w.href} target="_blank" rel="noreferrer" className={`rounded hover:underline ${focusRing}`}>
            <Inline text={w.title} />
          </a>
        </div>
        <div className={META}>
          <span>{w.next.what || "CoderHelm has it"}</span>
          <span className="max-w-40 truncate">{w.where}</span>
        </div>
        <div className={`${ACTIONS} ${COLUMN}`}>
          <Wait since={w.since} column />
        </div>
      </li>
    );
  }
  const w = at.work;
  const paused = w.stage === "waiting" || !!w.waiting_for;
  const words = stageWords(w);
  return (
    <li data-testid="fy-work" data-run={w.run_id} className={LINE}>
      <div className={TITLE} title={w.note ? `${w.title}: ${w.note}` : w.title}>
        <Link href={w.href} className={`rounded hover:underline ${focusRing}`}>
          <Inline text={w.title} />
        </Link>
      </div>
      <div className={META}>
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${paused ? "text-warn" : "text-fg-secondary"}`} data-testid="fy-work-now" title={w.note || undefined}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${paused ? "bg-warn-solid" : "bg-accent"}`} />
          {words}
        </span>
        <span className="max-w-40 truncate">{[w.ticket, w.repo].filter(Boolean).join(" · ")}</span>
        <RunPlaceChip place={w.place} />
      </div>
      <div className={ACTIONS}>
        {w.pr && (
          <a href={w.pr.url} target="_blank" rel="noreferrer" className={`rounded text-xs text-fg-muted underline underline-offset-4 hover:text-fg ${focusRing}`}>
            #{w.pr.number}
          </a>
        )}
        {w.waiting_for?.by_order && w.ticket ? <HeldMenu ticket={w.ticket} /> : null}
      </div>
    </li>
  );
}

/** A ticket waiting on another one: start it now, change what it waits for (in Navigator), or cancel. */
function HeldMenu({ ticket }: { ticket: string }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const act = async (fn: () => Promise<string>) => {
    try {
      toast(await fn());
      forYouChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn't be done. Try again.", "error");
    }
  };
  const items: MenuAction[] = [
    { label: "Start now", onSelect: () => void act(() => changeStart(ticket, { kind: "now" })) },
    { label: "Change what it waits for", onSelect: () => go(courseHref({ item: ticket })) },
    {
      label: "Cancel",
      onSelect: () =>
        void (async () => {
          const ok = await confirm({ title: `Cancel ${ticket}?`, message: `CoderHelm won't start ${ticket}, and it goes back to you. Its order rules stay.`, confirmLabel: "Cancel it", cancelLabel: "Keep waiting" });
          if (ok) await act(async () => (await api.courseGiveBack(ticket))?.message || `Cancelled: CoderHelm won't start ${ticket}.`);
        })(),
    },
  ];
  return <MoreMenu compact buttonLabel={`More for ${ticket}`} items={items} />;
}
