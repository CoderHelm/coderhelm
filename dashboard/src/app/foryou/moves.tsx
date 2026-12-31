"use client";

// What is your move: the one thing to do first, then the rest grouped by what
// you do about it. A row has one button; everything else it can do is behind
// its ⋯ menu.

import Link from "next/link";
import { go } from "@/lib/go";
import { useState, type ReactNode } from "react";
import { CheckIcon, ChevronRightIcon } from "@/components/icons";
import { MoreMenu } from "@/components/list/list";
import type { MenuAction } from "@/components/menu";
import { SectionHeading } from "@/components/page";
import { buttonClass, focusRing } from "@/components/ui";
import { waited, type ActOp, type DismissReason, type NeedItem, type Suggestion } from "@/lib/foryou";
import { headline, type Move, type MoveGroupId } from "@/lib/foryou-moves";
import { forYouFixKind } from "@/lib/run-on";
import { RunOnButton, type RunOnPick } from "@/components/local/run-on";
import { ago, Avatar, Clamped, Inline, Mark, Notes, Paths } from "./parts";

const isExternal = (href: string | null | undefined) => !!href && href.startsWith("http");
const outside = (href: string | null | undefined) => (isExternal(href) ? { target: "_blank", rel: "noreferrer" } : {});

/** What a row can do beyond its one button. */
export interface MoveActions {
  onSnooze: (item: NeedItem, when: "tomorrow" | "next_week") => void;
  onDone: (item: NeedItem) => void;
  onOpenPlan: (run: string) => void;
  /** Left out on a backend with no act route. */
  onAct?: (item: NeedItem, op: ActOp, pick?: RunOnPick) => void;
  acting: { key: string; op: ActOp } | null;
  onGive?: (item: NeedItem) => void;
  /** A voyage item given to you: the answer panel, here. */
  onAnswer?: (item: NeedItem) => void;
}

interface Choice {
  label: string;
  href?: string;
  op?: ActOp;
}

/** The row's one button and the rest, after a fix someone already started takes the lead. */
export function choicesOf(item: NeedItem, canAct: boolean): { main: Choice | null; more: Choice[] } {
  const main = item.on_it ? { label: "Open their fix", href: item.on_it.href } : item.action;
  const more = [...(item.on_it && item.action ? [item.action] : []), ...(item.more ?? [])].filter((m: Choice) => m.href || (m.op && canAct));
  return { main, more };
}

const open = (href: string) => (isExternal(href) ? window.open(href, "_blank", "noopener") : go(href));

export function menuOf(item: NeedItem, more: Choice[], a: MoveActions, ask: (op: ActOp) => void): MenuAction[] {
  const items: MenuAction[] = more.map((m) => ({
    label: m.label,
    disabled: !!a.acting,
    onSelect: () => (m.op ? ask(m.op) : open(m.href as string)),
  }));
  if (item.href && !more.some((m) => m.href === item.href)) {
    items.push({ label: item.pr ? "Open in GitHub" : item.run_id ? "Open the run" : "Open it", onSelect: () => open(item.href as string) });
  }
  items.push(
    { label: "Snooze until tomorrow 9:00", hint: "H", onSelect: () => a.onSnooze(item, "tomorrow") },
    { label: "Snooze until Monday 9:00", onSelect: () => a.onSnooze(item, "next_week") },
    { label: "Mark done", hint: "D", onSelect: () => a.onDone(item) },
  );
  return items;
}

/** The one button: a link to the exact thing, or the sheet that does it here. */
export function MainButton({ item, main, primary, a }: { item: NeedItem; main: Choice; primary: boolean; a: MoveActions }) {
  const cls = `${buttonClass(primary ? "primary" : "secondary", primary ? "md" : "sm")} whitespace-nowrap`;
  const shared = { "data-testid": "fy-need-action", "data-primary": "", className: cls } as const;
  const give = !item.on_it && item.kind === "sprint_risk" && !!a.onGive && /give/i.test(main.label);
  if (give) return <button type="button" onClick={() => a.onGive?.(item)} {...shared}>{main.label}</button>;
  if (!item.on_it && item.kind === "voyage_accept" && a.onAnswer) return <button type="button" onClick={() => a.onAnswer?.(item)} {...shared}>{main.label}</button>;
  if (!item.on_it && item.kind === "plan" && item.run_id) return <button type="button" onClick={() => a.onOpenPlan(item.run_id as string)} {...shared}>{main.label}</button>;
  const href = main.href ?? "";
  return isExternal(href) ? (
    <a href={href} {...outside(href)} {...shared}>{main.label}</a>
  ) : (
    <Link href={href} {...shared}>{main.label}</Link>
  );
}

/** Revert and Merge ask once more before anything happens. */
export function Confirm({ op, onYes, onNo }: { op: ActOp; onYes: () => void; onNo: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-fg-secondary" data-testid="fy-confirm" role="group" aria-label={op === "revert" ? "Open a revert?" : "Merge now?"}>
      <span className="min-w-0 basis-full">{op === "revert" ? "Open a revert pull request? It is never merged for you." : "Merge this pull request now?"}</span>
      <button type="button" onClick={onYes} data-testid="fy-confirm-yes" className={buttonClass("secondary", "sm")}>
        {op === "revert" ? "Open revert" : "Merge"}
      </button>
      <button type="button" onClick={onNo} data-testid="fy-confirm-no" className={buttonClass("ghost", "sm")}>
        Cancel
      </button>
    </div>
  );
}

const BAD = new Set(["checks_failing", "main_red", "deploy_failed", "security_sla", "checks_red", "run_failed", "voyage_stuck"]);
const GOOD = new Set(["ready_to_merge", "approved_not_merged"]);
/** The group's own title already says it. */
const SAID = new Set(["needs_review"]);

/** Whether a row has a tag of its own (the group already says the rest). */
export const hasBadge = (item: NeedItem) => !(item.suggested || SAID.has(item.kind) || !item.label || item.label === "Review requested");

/** Tags whose words don't say what the person does: a plan whose tasks wait on them asks them something. */
const TAG_WORDS: Record<string, string> = { "Plan needs you": "Answer a question" };

export function Badge({ item }: { item: NeedItem }) {
  if (!hasBadge(item)) return null;
  const tone = BAD.has(item.kind) ? "border-bad-line bg-bad-soft text-bad" : GOOD.has(item.kind) ? "border-good-line bg-good-soft text-good" : "border-line-strong bg-control text-fg-secondary";
  return <span className={`rounded-sm border px-1.5 ${tone}`}>{TAG_WORDS[item.label] ?? item.label}</span>;
}

/** The server's estimate stops at 60 minutes, which is 600 lines: past that only "over an hour" is true. */
export const readingTime = (s: { lines: number; minutes: number }) => (s.minutes < 60 ? `about ${s.minutes} min` : s.lines > 600 ? "over an hour" : "about an hour");

/** The same for an older server, which says "2000 lines, about 60 min" itself. */
const effortWords = (t: string) => t.replace(/^(\d+) lines, about 60 min$/, (_, n) => `${n} lines, ${readingTime({ lines: Number(n), minutes: 60 })}`);

/** Where it is, and what the server knows about it, in small type under the title. */
function Meta({ item, detail, long }: { item: NeedItem; detail: string; long?: boolean }) {
  const changed = item.changed;
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
        <Badge item={item} />
        {item.admin && (
          <span className="rounded-sm border border-line-strong px-1.5" data-testid="fy-admin">
            Team admin
          </span>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">{item.where}</span>
        {item.size && (
          <span data-testid="fy-size">
            {item.size.lines} {item.size.lines === 1 ? "line" : "lines"}, {readingTime(item.size)}
          </span>
        )}
        {/* In a row it continues the same line and wraps as far as it needs; up top it has its own. */}
        {detail && !long && (
          <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]" data-testid="fy-why">
            <Clamped text={detail} />
          </span>
        )}
      </div>
      {detail && long && (
        <p className="mt-1 text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="fy-why">
          <Clamped text={detail} />
        </p>
      )}
      {item.on_it && (
        <p className="mt-1 flex min-w-0 items-start gap-1.5 text-xs text-fg-secondary" data-testid="fy-on-it">
          {item.on_it.who === "CoderHelm" ? <Mark className="h-4 w-4" /> : <Avatar login={item.on_it.who} named />}
          <span className="min-w-0 leading-5 [overflow-wrap:anywhere]">
            Someone&rsquo;s on it: <span className="font-medium text-fg">{item.on_it.who}</span>,{" "}
            <a href={item.on_it.href} {...outside(item.on_it.href)} className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`}>
              {item.on_it.what}
            </a>
            {item.on_it.since && <span className="whitespace-nowrap">, {ago(item.on_it.since)}</span>}
          </span>
        </p>
      )}
      {changed && (
        <p className="mt-1 text-xs leading-5 text-fg-muted" data-testid="fy-changed">
          Changed since you looked: {changed.commits} {changed.commits === 1 ? "commit" : "commits"}
          {changed.files?.length > 0 && (
            <>
              {" in "}
              <Paths files={changed.files} />
            </>
          )}
          {changed.since_review_at && <span className="whitespace-nowrap">, you reviewed {ago(changed.since_review_at)}</span>}
        </p>
      )}
      {item.files && item.files.length > 0 && (
        <p className="mt-1 text-xs leading-5 text-fg-muted" data-testid="fy-files">
          {item.files.length === 1 ? "File" : "Files"}: <Paths files={item.files} max={4} />
        </p>
      )}
      <Notes notes={item.notes} />
    </>
  );
}

function Title({ item, title, className }: { item: NeedItem; title: string; className: string }) {
  return (
    <div className={`${className} text-fg-strong [overflow-wrap:anywhere]`}>
      {item.href ? (
        <a href={item.href} {...outside(item.href)} className={`rounded hover:underline ${focusRing}`}>
          <Inline text={title} />
        </a>
      ) : (
        <Inline text={title} />
      )}
    </div>
  );
}

/** The copies one row stands for, each with its own link. */
function Alike({ more }: { more: NeedItem[] }) {
  if (!more.length) return null;
  return (
    <details className="mt-2 text-xs text-fg-muted" data-testid="fy-alike">
      <summary className={`cursor-pointer rounded ${focusRing}`}>{more.length} more like it</summary>
      <ul className="mt-1 space-y-1 pl-4">
        {more.map((m) => (
          <li key={m.key} className="flex flex-wrap gap-x-2">
            <span className="text-fg-secondary">{m.where}</span>
            {m.since && <span>waiting {waited(m.since)}</span>}
            {m.action && (
              <a href={m.action.href} className="underline underline-offset-4">
                {m.action.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A For you fix (a red main, failing checks) with where it runs, on its own button. */
export function FixOn({ item, label, a, primary }: { item: NeedItem; label: string; a: MoveActions; primary: boolean }) {
  const kind = forYouFixKind(item.kind);
  if (!kind) return null;
  return (
    <RunOnButton
      kind={kind}
      repo={item.pr?.repo ?? (item.where.includes("/") ? item.where : undefined)}
      verb={label}
      onRun={(p) => a.onAct?.(item, "fix", p)}
      disabled={!!a.acting}
      busy={a.acting?.key === item.key && a.acting.op === "fix"}
      busyLabel={`${label}…`}
      variant="secondary"
      size={primary ? "md" : "sm"}
      testId="fy-act"
      hint={false}
    />
  );
}

/** The fix choice that gets its own "Run on" button, when the item's fix starts work. */
export function fixChoice(item: NeedItem, more: Choice[]): Choice | null {
  return forYouFixKind(item.kind) ? (more.find((m) => m.op === "fix") ?? null) : null;
}

const focusedLook = "bg-hover ring-1 ring-inset ring-line-emphasis";

/** The first thing to do: the page's only filled button, and why it is first. */
export function UpNext({ move, reason, focused, a }: { move: Move; reason: string; focused: boolean; a: MoveActions }) {
  const { item } = move;
  const [confirm, setConfirm] = useState<ActOp | null>(null);
  const { main, more } = choicesOf(item, !!a.onAct);
  const { title, detail } = headline(item);
  // The second thing it can do is worth a button here; the rest stay in the menu.
  const second = more.find((m) => m.op && m.op !== "merge" && m.op !== "revert") ?? null;
  const ask = (op: ActOp) => (op === "fix" ? a.onAct?.(item, op) : setConfirm(op));
  return (
    <section aria-labelledby="h-next" data-testid="fy-section-next" className="min-w-0">
      <div
        data-fy-row=""
        data-key={item.key}
        data-run={item.run_id ?? undefined}
        data-testid="fy-need"
        data-next=""
        data-kind={item.kind}
        tabIndex={-1}
        className={`min-w-0 rounded-lg border border-accent-line bg-accent-soft p-4 outline-none sm:p-5 ${focused ? "ring-1 ring-inset ring-line-emphasis" : ""}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <SectionHeading id="h-next">Do this next</SectionHeading>
          {item.since && (
            <span className="text-xs text-fg-muted">
              Waiting <b className="font-medium text-fg">{waited(item.since)}</b>
            </span>
          )}
        </div>
        <Title item={item} title={title} className="mt-2 text-lg font-semibold" />
        <Meta item={item} detail={detail} long />
        <Alike more={move.more} />
        {confirm && <Confirm op={confirm} onNo={() => setConfirm(null)} onYes={() => { const op = confirm; setConfirm(null); a.onAct?.(item, op); }} />}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {main && <MainButton item={item} main={main} primary a={a} />}
          {second && second === fixChoice(item, more) && a.onAct && <FixOn item={item} label={second.label} a={a} primary />}
          {second && second !== fixChoice(item, more) && (
            <button type="button" onClick={() => ask(second.op as ActOp)} disabled={!!a.acting} aria-busy={a.acting?.key === item.key || undefined} data-testid="fy-act" data-op={second.op} className={`${buttonClass("secondary", "md")} whitespace-nowrap`}>
              {a.acting?.key === item.key ? `${second.label}…` : second.label}
            </button>
          )}
          {!second && (
            <button type="button" onClick={() => a.onSnooze(item, "tomorrow")} className={`${buttonClass("ghost", "md")} whitespace-nowrap`} data-testid="fy-next-later">
              Not now
            </button>
          )}
          <MoreMenu compact buttonLabel={`More for ${item.where}`} items={menuOf(item, more.filter((m) => m !== second), a, ask)} />
          <span className="text-xs text-fg-muted sm:ml-auto" data-testid="fy-next-why">
            {reason}
          </span>
        </div>
      </div>
    </section>
  );
}

/** One thing that is your move: what it is, how long it has waited, its button, and a menu. */
export function MoveRow({ move, group, focused, a }: { move: Move; group: MoveGroupId; focused: boolean; a: MoveActions }) {
  const { item } = move;
  const [confirm, setConfirm] = useState<ActOp | null>(null);
  const { main, more } = choicesOf(item, !!a.onAct);
  const { title, detail } = headline(item);
  const ask = (op: ActOp) => (op === "fix" ? a.onAct?.(item, op) : setConfirm(op));
  const fix = a.onAct ? fixChoice(item, more) : null;
  return (
    <div
      data-fy-row=""
      data-key={item.key}
      data-run={item.run_id ?? undefined}
      data-testid="fy-need"
      data-group={group}
      data-kind={item.kind}
      data-on-it={item.on_it ? "" : undefined}
      tabIndex={-1}
      className={`grid min-w-0 gap-x-4 gap-y-3 px-4 py-3 outline-none ${SIDE_BY_SIDE} ${focused ? focusedLook : ""}`}
    >
      <div className="min-w-0">
        <Title item={item} title={title} className="text-sm font-medium" />
        <Meta item={item} detail={detail} />
        <Alike more={move.more} />
        {confirm && <Confirm op={confirm} onNo={() => setConfirm(null)} onYes={() => { const op = confirm; setConfirm(null); a.onAct?.(item, op); }} />}
      </div>
      <div className="flex items-center gap-2 md:max-lg:self-start xl:self-start">
        <Wait since={item.since} />
        {main && <MainButton item={item} main={main} primary={false} a={a} />}
        {fix && <FixOn item={item} label={fix.label} a={a} primary={false} />}
        <MoreMenu compact buttonLabel={`More for ${item.where}`} items={menuOf(item, more.filter((m) => m !== fix), a, ask)} />
      </div>
    </div>
  );
}

/**
 * A row's button sits beside its text where the list is wide enough. From lg
 * to xl the sprint takes a column of its own, so there it goes under the text,
 * as on a phone.
 */
const SIDE_BY_SIDE = "md:max-lg:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto]";

export function Wait({ since, column = false }: { since: string | null | undefined; /** At the start of a column of its own on a wide screen. */ column?: boolean }) {
  const w = waited(since);
  return (
    <span className={`whitespace-nowrap text-xs text-fg-muted text-numeric mr-auto ${column ? "" : "md:max-lg:mr-0 md:max-lg:min-w-16 md:max-lg:text-right xl:mr-0 xl:min-w-16 xl:text-right"}`}>
      {w && <span className="sr-only">Waiting </span>}
      {w}
    </span>
  );
}

/** What the person said about a suggestion, in the row's place, with Undo. */
export type SuggestionSaid = { state: "reasons" } | { state: "said"; msg: string; undo?: () => void };

export interface SuggestionActions {
  onAccept: (s: Suggestion) => void;
  onDismiss: (s: Suggestion) => void;
  onReason: (s: Suggestion, r: DismissReason) => void;
  onSnooze: (s: Suggestion, when: "later_today" | "tomorrow" | "after_sprint") => void;
  onUndo: (s: Suggestion) => void;
}

/** After Not useful: why, if they like, and Undo. After a choice: what it did. */
export function SuggestionAnswer({ s, said, a }: { s: Suggestion; said: SuggestionSaid; a: SuggestionActions }) {
  if (said.state === "said") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" role="status" data-testid="fy-sug-said" data-key={s.key}>
        <span aria-hidden="true" className="text-good">
          <CheckIcon />
        </span>
        <span className="min-w-0 flex-1 text-fg-secondary">{said.msg}</span>
        {said.undo && (
          <button type="button" onClick={said.undo} className={buttonClass("ghost", "sm")} data-testid="fy-sug-undo">
            Undo
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Suggestion hidden" data-testid="fy-sug-reasons" data-key={s.key}>
      <span className="basis-full text-fg-secondary">Hidden. Tell CoderHelm why, if you like:</span>
      {(s.dismiss_reasons ?? []).map((r) => (
        <button key={r.code} type="button" onClick={() => a.onReason(s, r)} data-testid="fy-reason" data-reason={r.code} className={buttonClass("secondary", "sm")}>
          {r.code === "dont_suggest_kind" ? "Don’t suggest this kind" : r.label}
        </button>
      ))}
      <button type="button" onClick={() => a.onUndo(s)} className={buttonClass("ghost", "sm")} data-testid="fy-sug-undo">
        Undo
      </button>
    </div>
  );
}

/** Everything CoderHelm went on, and what happens when the person accepts. */
export function SuggestionWhy({ s }: { s: Suggestion }) {
  return (
    <div className="rounded-lg border border-line bg-inset p-3 text-xs text-fg-secondary" data-testid="fy-sug-why-panel">
      <ul className="space-y-1">
        {(s.evidence ?? []).map((e) => (
          <li key={e.text} className="flex gap-2">
            <span aria-hidden="true" className="mt-0.5 text-good">
              <CheckIcon />
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {e.href ? (
                <a href={e.href} target="_blank" rel="noreferrer" className={`rounded underline underline-offset-4 ${focusRing}`}>
                  {e.text}
                </a>
              ) : (
                e.text
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 border-t border-line pt-2">
        <span className="text-fg-muted">If you accept: </span>
        {s.effect}
      </p>
    </div>
  );
}

/** A review nobody asked you for, tagged, among the reviews. */
export function SuggestedRow({ item, s, said, focused, a }: { item: NeedItem | null; s: Suggestion | null; said: SuggestionSaid | null; focused: boolean; a: SuggestionActions }) {
  const [why, setWhy] = useState(false);
  const key = item?.key ?? s?.key ?? "";
  const href = item?.href ?? s?.href ?? null;
  const title = item?.title ?? s?.text ?? "";
  if (s && said) {
    return (
      <div className="px-4 py-3" data-key={key}>
        <SuggestionAnswer s={s} said={said} a={a} />
      </div>
    );
  }
  return (
    <div data-fy-row="" data-key={key} data-testid="fy-suggested" data-kind="review" tabIndex={-1} className={`grid min-w-0 gap-x-4 gap-y-3 px-4 py-3 outline-none ${SIDE_BY_SIDE} ${focused ? focusedLook : ""}`}>
      <div className="min-w-0">
        <div className="text-sm font-medium text-fg-strong [overflow-wrap:anywhere]">
          {href ? (
            <a href={href} {...outside(href)} className={`rounded hover:underline ${focusRing}`}>
              <Inline text={title} />
            </a>
          ) : (
            <Inline text={title} />
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
          <span className="rounded-sm border border-accent-line bg-accent-soft px-1.5 text-accent">Suggested</span>
          {item && <span className="min-w-0 [overflow-wrap:anywhere]">{item.where}</span>}
          {s?.effort && <span>{effortWords(s.effort)}</span>}
        </div>
        <p className="mt-1 text-xs text-fg-secondary [overflow-wrap:anywhere]" data-testid="fy-sug-reason">
          {s?.reason ?? item?.why}
        </p>
        {s?.back_because && <p className="mt-1 text-xs text-accent">{s.back_because}</p>}
        {why && s && (
          <div className="mt-2">
            <SuggestionWhy s={s} />
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 md:max-lg:self-start xl:self-start">
        <Wait since={item?.since} />
        {s ? (
          <>
            <button type="button" onClick={() => a.onAccept(s)} data-testid="fy-sug-accept" data-primary="" className={`${buttonClass("secondary", "sm")} whitespace-nowrap`}>
              Add me as reviewer
            </button>
            <MoreMenu
              compact
              buttonLabel={`More for ${item?.where ?? s.text}`}
              items={[
                { label: why ? "Hide why" : "Why this is suggested", onSelect: () => setWhy((v) => !v) },
                { label: "Not today", note: "Back tomorrow at 9:00 if it still applies", onSelect: () => a.onSnooze(s, "tomorrow") },
                { label: "Not useful", onSelect: () => a.onDismiss(s) },
              ]}
            />
          </>
        ) : (
          href && (
            <a href={href} {...outside(href)} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-primary="">
              Open
            </a>
          )
        )}
      </div>
    </div>
  );
}

/** A named group of rows: `cap` of them, then how many more. */
export function MoveGroupCard({ id, title, count, rows, cap }: { id: string; title: string; count?: number; rows: ReactNode[]; cap: number }) {
  const [all, setAll] = useState(false);
  const rest = rows.length - cap;
  // One row over the limit is shown: "Show 1 more" would take its place.
  const shown = all || rest <= 1 ? rows : rows.slice(0, cap);
  return (
    <div data-testid="fy-group" data-group={id} className="min-w-0">
      <div className="border-b border-line bg-inset px-4 py-2">
        <SectionHeading level={3} count={count}>
          {title}
        </SectionHeading>
      </div>
      <div className="divide-y divide-line">{shown}</div>
      {rest > 1 && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} data-testid="fy-show-more" className={`block w-full border-t border-line px-4 py-2 text-left text-sm text-accent hover:bg-hover ${focusRing}`}>
          {all ? "Show fewer" : `Show ${rest} more`}
        </button>
      )}
    </div>
  );
}

/** A folded line: what is inside in one sentence, opened with a click. */
export function Fold({ id, title, aside, open: isOpen, onToggle, children }: { id: string; title: string; aside?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} data-testid={`fy-section-${id}`} className="min-w-0 rounded-lg border border-line bg-surface">
      <button type="button" onClick={onToggle} aria-expanded={isOpen} aria-controls={`fy-${id}`} data-testid={`fy-${id}-toggle`} className={`flex w-full items-start gap-2 rounded-lg px-4 py-3 text-left ${focusRing}`}>
        <span aria-hidden="true" className={`mt-0.5 shrink-0 text-fg-muted transition-transform motion-reduce:transition-none ${isOpen ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <span className="text-sm font-medium text-fg">{title}</span>
          {aside && <span className="text-xs text-fg-muted">{aside}</span>}
        </span>
      </button>
      {isOpen && (
        <div id={`fy-${id}`} className="divide-y divide-line border-t border-line">
          {children}
        </div>
      )}
    </section>
  );
}
