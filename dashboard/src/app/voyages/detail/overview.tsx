"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { EditOp, Event, Item, Lane, Milestone, NeedsYou, QuestionOption, Voyage } from "@/lib/voyages";
import { Section, SectionHeading, cardClass } from "@/components/page";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { Code } from "@/components/settings";
import { CheckIcon } from "@/components/icons";
import { runHref } from "@/lib/links";
import { doneInJira, itemPillLabel, joinParts, progress } from "@/lib/voyage-page";
import { tokenShort } from "@/lib/token-count";
import { ItemStatePill, PlusIcon, RunPlaceChip, StateBar, StateLegend, andList } from "../parts";
import { BurnUp } from "./burnup";
import { RiskList } from "../risks";
import { EpicSyncCard, type SyncEpic } from "./epic-sync";
import {
  PLAN_APPROVAL_WORDS,
  PR_MODE_WORDS,
  clock,
  codeParts,
  firstName,
  itemsById,
  longDay,
  onDay,
  shortDay,
  voyagePageHref,
  waitKeys,
} from "./words";

/** What the page does when a one-click way on is pressed. */
export interface NeedActions {
  /** Answer a question with an option or words. */
  answer: (need: NeedsYou, option: QuestionOption | null, text?: string) => Promise<boolean>;
  /** Any other one-click action on the item. */
  act: (need: NeedsYou, action: QuestionOption) => Promise<boolean>;
  /** Opens the scope proposal's review. */
  reviewScope?: () => void;
  busy: string | null;
}


/** A line that may name a file in backticks. */
export function WithCode({ text }: { text: string }) {
  return (
    <>
      {codeParts(text).map((p, i) => (p.code ? <Code key={i}>{p.text}</Code> : <span key={i}>{p.text}</span>))}
    </>
  );
}

// ── The forecast card ────────────────────────────────────────────────

export function ForecastCard({ v, compact = false }: { v: Voyage; compact?: boolean }) {
  const f = v.forecast;
  if (!f) return null;
  // A voyage brought in from an epic has no forecast until it runs: its
  // items say how far it is (some may be closed in Jira already).
  const p = progress(v.items ?? [], f);
  const counts = p.counts;
  const done = v.state === "done";
  const legendHref = (state: string) => (["running", "stuck", "needs_answer"].includes(state) ? voyagePageHref(v.id, "items", undefined) + `&state=${state}` : undefined);
  const day = compact ? shortDay : longDay;
  const head = done
    ? `Done ${day(v.done_at)}`
    : f.likely
      ? `Likely done ${day(f.likely)}`
      : ["running", "paused", "over_budget"].includes(v.state)
        ? "No forecast yet"
        : "Not started";
  const sub = done
    ? f.likely
      ? `First forecast ${longDay(f.likely)}.`
      : ""
    : compact
      ? f.p80
        ? `8 in 10 by ${shortDay(f.p80)}.`
        : ""
      : [f.p80 ? `8 in 10 by ${longDay(f.p80)}, ${f.basis_text ?? ""}`.trim() : f.basis_text, f.quiet_text].filter(Boolean).join(" ");
  const slip = f.likely_to_slip;
  return (
    <div className={`${cardClass} grid gap-x-10 gap-y-4 sm:p-5 ${compact ? "" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]"}`} data-testid="forecast-card">
      <div className="min-w-0">
        <p className="text-xs text-fg-muted text-numeric">
          {p.headline}{f.working_day ? ` · ${compact ? "day" : "working day"} ${f.working_day}` : ""}
        </p>
        <h2 className="mt-1 text-lg font-semibold text-fg-strong" data-testid="forecast-head">{head}</h2>
        {sub && <p className="mt-1 text-sm text-fg-secondary">{sub}</p>}
        <div className="mt-4">
          <StateBar counts={counts} total={p.total} />
        </div>
        <div className="mt-3">
          <StateLegend counts={counts} hrefFor={legendHref} mergedWord={p.inJira ? "done" : undefined} />
        </div>
      </div>
      {!compact && <BurnUp forecast={f} />}
      {slip && !compact && (
        <div className="border-t border-line pt-3 text-sm lg:col-span-2" data-testid="likely-to-slip">
          <p className="text-xs text-fg-muted">Most likely to slip</p>
          <p className="mt-1">
            <Link href={voyagePageHref(v.id, undefined, slip.item_id)} className={`rounded font-medium text-fg-strong underline-offset-4 hover:underline ${focusRing}`}>
              {slip.item_key} {slip.title}
            </Link>{" "}
            <span className="text-fg-muted">· {slip.why}</span>
          </p>
        </div>
      )}
    </div>
  );
}

// ── Needs you ────────────────────────────────────────────────────────

export function NeedsYouSection({ v, actions }: { v: Voyage; actions: NeedActions }) {
  const needs = v.needs_you ?? [];
  const open = (v.items ?? []).filter((i) => !["merged", "dropped"].includes(i.state ?? "")).length;
  if (!needs.length) return null;
  const people = new Set(needs.map((n) => n.item_id)).size;
  return (
    <Section title="Needs you" description={`${people} of the ${open} open item${open === 1 ? "" : "s"} wait${people === 1 ? "s" : ""} on a person.`} id="needs-you">
      <ul className="space-y-3">
        {needs.map((n) => (
          <NeedCard key={`${n.kind}-${n.item_id}-${n.question_id ?? ""}`} v={v} need={n} actions={actions} />
        ))}
      </ul>
    </Section>
  );
}

function NeedCard({ v, need, actions }: { v: Voyage; need: NeedsYou; actions: NeedActions }) {
  const [words, setWords] = useState<string | null>(null);
  const question = need.kind === "question";
  const tone = question || need.kind === "approve_plan" || need.kind === "scope_proposal" ? "warn" : "severe";
  const box = tone === "warn" ? "border-warn-line bg-warn-soft" : "border-severe-line bg-surface";
  const eyebrow = tone === "warn" ? "text-warn" : "text-severe";
  const item = (v.items ?? []).find((i) => i.id === need.item_id);
  const busy = actions.busy;
  const opts = need.actions ?? [];
  const buttons = opts.map((o, i) => {
    const ghost = o.id === "open_run" || o.id === "open";
    if (o.id === "open_run") {
      return (
        item?.run_id ? (
          <Link key={o.id} href={runHref(item.run_id)} className={buttonClass("ghost", "sm")}>
            {o.label}
          </Link>
        ) : null
      );
    }
    if (o.id === "replan") {
      return (
        <Link key={o.id} href={`/voyages/replan?id=${encodeURIComponent(v.id)}&item=${encodeURIComponent(need.item_id)}`} className={buttonClass(i === 0 ? "secondary" : "ghost", "sm")}>
          {o.label}
        </Link>
      );
    }
    if (o.id === "review_proposal" && actions.reviewScope) {
      return (
        <button key={o.id} type="button" className={buttonClass("secondary", "sm")} data-testid="review-proposal" onClick={actions.reviewScope}>
          {o.label}
        </button>
      );
    }
    if (["answer", "reassign", "run_cloud"].includes(o.id)) {
      // Giving items to people: answered on the People tab's panels.
      return (
        <Link key={o.id} href={voyagePageHref(v.id, "people")} className={buttonClass(i === 0 ? "secondary" : "ghost", "sm")} data-testid="need-people">
          {o.label}
        </Link>
      );
    }
    if (o.id === "review_plan") {
      return (
        <Link key={o.id} href={`/voyages/approve?id=${encodeURIComponent(v.id)}`} className={buttonClass("secondary", "sm")}>
          {o.label}
        </Link>
      );
    }
    return (
      <button
        key={o.id}
        type="button"
        disabled={busy !== null}
        data-testid="need-action"
        data-action={o.id}
        onClick={() => (question ? actions.answer(need, o) : actions.act(need, o))}
        className={buttonClass(ghost ? "ghost" : "secondary", "sm")}
      >
        {busy === `${need.item_id}:${o.id}` ? "Working…" : o.label}
      </button>
    );
  });
  return (
    <li className={`rounded-lg border p-4 ${box}`} data-testid="need" data-kind={need.kind} data-item={need.item_key}>
      <p className={`text-xs ${eyebrow}`}>
        {need.item_key} · {need.item_title} · {need.when}
      </p>
      <p className="mt-1 text-sm font-medium text-fg-strong">
        <WithCode text={need.title} />
      </p>
      <p className="mt-1 text-sm text-fg-secondary">
        <WithCode text={need.text} />
      </p>
      {words === null ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {buttons}
          {question && (
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setWords("")} disabled={busy !== null}>
              Answer in words
            </button>
          )}
        </div>
      ) : (
        <form
          className="mt-3 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!words.trim()) return;
            if (await actions.answer(need, null, words.trim())) setWords(null);
          }}
        >
          <label htmlFor={`words-${need.question_id}`} className="sr-only">
            Your answer to: {need.title}
          </label>
          <textarea
            id={`words-${need.question_id}`}
            data-testid="answer-words"
            rows={2}
            value={words}
            onChange={(e) => setWords(e.target.value)}
            className={inputClass}
            placeholder="Say it in a sentence"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={buttonClass("primary", "sm")} disabled={busy !== null || !words.trim()}>
              Send the answer
            </button>
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setWords(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

// ── Lanes ────────────────────────────────────────────────────────────

const LEFT: Partial<Record<string, string>> = {
  stuck: "border-l-severe-solid",
  failed: "border-l-bad-solid",
  running: "border-l-info-solid",
  in_review: "border-l-accent-solid",
  needs_answer: "border-l-warn-solid",
  awaiting_approval: "border-l-warn-solid",
};

function laneLine(item: Item, v: Voyage, byId: Map<string, Item>): { text: string; strong: boolean } {
  if (item.state === "needs_answer") {
    const who = (v.needs_you ?? []).find((n) => n.item_id === item.id)?.waits_on;
    return { text: who ? `Starts when ${firstName(who)} answers` : "Starts when someone answers", strong: true };
  }
  if (item.state === "stuck") {
    const h = item.status_line?.match(/^(\d+ ?h)/)?.[1];
    return { text: h ? `Stuck ${h}` : "Stuck", strong: true };
  }
  if ((item.state === "waiting" || item.state === "not_started") && item.depends_on?.length) {
    return { text: `After ${andList(waitKeys(item, byId))}`, strong: false };
  }
  return { text: item.status_line ?? "", strong: true };
}

function LaneCard({ item, v, byId }: { item: Item; v: Voyage; byId: Map<string, Item> }) {
  const line = laneLine(item, v, byId);
  return (
    <li className={`rounded-md border border-line border-l-2 bg-raised ${LEFT[item.state ?? ""] ?? "border-l-line-strong"}`}>
      <Link href={voyagePageHref(v.id, undefined, item.id)} className={`block rounded-md px-3 py-2.5 hover:bg-hover ${focusRing}`} data-testid="lane-item">
        <span className="block text-xs text-fg-muted text-numeric">
          {item.key} · {item.repo}
        </span>
        <span className="mt-0.5 block text-sm font-medium text-fg">{item.title}</span>
        {line.text && <span className={`mt-1 block text-xs ${line.strong ? "text-fg-secondary" : "text-fg-muted"}`}>{line.text}</span>}
      </Link>
    </li>
  );
}

function OneLane({ lane, v, byId }: { lane: Lane; v: Voyage; byId: Map<string, Item> }) {
  const now = (lane.now ?? []).map((id) => byId.get(id)).filter((i): i is Item => !!i);
  const next = (lane.next ?? []).map((id) => byId.get(id)).filter((i): i is Item => !!i);
  return (
    <section className="min-w-0 rounded-lg border border-line bg-inset p-3" data-testid="lane" aria-label={lane.runner.label}>
      <div className="flex items-center justify-between gap-2">
        <RunPlaceChip runner={lane.runner} pill />
        <span className="text-xs text-fg-muted">{lane.capacity}</span>
      </div>
      <p className="mt-3 text-xs font-medium text-fg-muted">Now</p>
      <ul className="mt-1.5 space-y-2">
        {now.length ? (
          now.map((i) => <LaneCard key={i.id} item={i} v={v} byId={byId} />)
        ) : (
          <li className="rounded-md border border-line bg-surface px-3 py-2.5 text-xs text-fg-muted" data-testid="lane-free">{lane.free_note || "Free."}</li>
        )}
      </ul>
      {lane.cloud_at && <p className="mt-2 text-xs text-warn">Goes to the cloud at {clock(lane.cloud_at)} if the laptop stays asleep.</p>}
      {next.length > 0 && (
        <>
          <p className="mt-3 text-xs font-medium text-fg-muted">Next</p>
          <ul className="mt-1.5 space-y-2">
            {next.map((i) => (
              <LaneCard key={i.id} item={i} v={v} byId={byId} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function Lanes({ v }: { v: Voyage }) {
  const lanes = v.lanes ?? [];
  if (!lanes.length) return null;
  const byId = itemsById(v);
  return (
    <Section
      title="Lanes"
      description={`At most ${v.settings.parallel ?? 3} at once. Items that change the same file never share a time slot.`}
      actions={
        <Link href={voyagePageHref(v.id, "settings")} className={buttonClass("ghost", "sm")}>
          Change limits
        </Link>
      }
      id="lanes"
    >
      <div className={`grid gap-3 ${lanes.length >= 3 ? "md:grid-cols-3" : lanes.length === 2 ? "md:grid-cols-2" : ""}`}>
        {lanes.map((l) => (
          <OneLane key={l.runner.label} lane={l} v={v} byId={byId} />
        ))}
      </div>
    </Section>
  );
}

// ── Since yesterday ──────────────────────────────────────────────────

const EVENT_DOT: Record<string, string> = {
  merged: "bg-done-solid",
  started: "bg-info-solid",
  stuck: "bg-severe-solid",
  failed: "bg-bad-solid",
  spec_updated: "bg-warn-solid",
  answered: "bg-good-solid",
  approved: "bg-good-solid",
  milestone_checked: "bg-good-solid",
  milestone_failed: "bg-bad-solid",
};

export function SinceYesterday({ v }: { v: Voyage }) {
  const events = v.since_yesterday ?? [];
  if (!events.length) return null;
  return (
    <Section title="Since yesterday" id="since-yesterday">
      <div className={`${cardClass} py-1.5`}>
        <ul className="divide-y divide-line">
          {events.map((e, i) => (
            <EventRow key={`${e.at}-${i}`} e={e} />
          ))}
        </ul>
      </div>
    </Section>
  );
}

function EventRow({ e }: { e: Event }) {
  const time = clock(e.at);
  return (
    <li className="flex items-start gap-3 py-2.5" data-testid="since-row">
      <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${EVENT_DOT[e.kind] ?? "bg-line-strong"}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 text-sm text-fg [overflow-wrap:anywhere]">{e.title}</p>
          <span className="shrink-0 text-xs text-fg-muted text-numeric sm:hidden">{time}</span>
        </div>
        {e.detail && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{e.detail}</p>}
        {/* On a phone the chip drops below the words, so they keep the width. */}
        {e.runner && (
          <div className="mt-1.5 sm:hidden" data-testid="since-chip-below">
            <RunPlaceChip runner={e.runner} pill />
          </div>
        )}
      </div>
      <div className="hidden shrink-0 items-center gap-3 sm:flex">
        {e.runner && <RunPlaceChip runner={e.runner} pill />}
        <span className="w-10 text-right text-xs text-fg-muted text-numeric">{time}</span>
      </div>
    </li>
  );
}

// ── Milestones and items ─────────────────────────────────────────────

const MILESTONE_WORDS: Record<string, string> = {
  not_started: "Not started",
  awaiting_approval: "Plan waits for a yes",
  plan_approved: "Plan approved",
  running: "Running",
  checking: "End check running",
  checked: "Checked",
  check_failed: "End check failed",
};

function unmet(item: Item, byId: Map<string, Item>): number {
  return (item.depends_on ?? []).filter((d) => byId.get(d.item)?.state !== "merged").length;
}

function itemSub(item: Item, byId: Map<string, Item>): string {
  if ((item.state === "waiting" || item.state === "not_started") && item.depends_on?.length) return `after ${waitKeys(item, byId).join(", ")}`;
  return item.status_line ?? "";
}

export function ItemRow({ item, v, byId, tab, select }: { item: Item; v: Voyage; byId: Map<string, Item>; tab?: string; select?: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean } }) {
  const n = unmet(item, byId);
  const sub = itemSub(item, byId);
  return (
    <li className={`flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-hover ${select?.checked ? "bg-hover" : ""}`} data-testid="item-row" data-key={item.key} data-state={item.state}>
      {select && (
        <input
          type="checkbox"
          checked={select.checked}
          disabled={select.disabled}
          onChange={(e) => select.onChange(e.target.checked)}
          aria-label={`Select ${item.key} ${item.title}`}
          className={`h-4 w-4 shrink-0 accent-accent-solid disabled:opacity-40 ${focusRing}`}
          data-testid="item-select"
        />
      )}
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm text-fg">
          <span className="mr-2 text-xs text-fg-muted text-numeric">{item.key}</span>
          <Link href={voyagePageHref(v.id, tab, item.id)} className={`rounded font-medium underline-offset-4 hover:underline ${focusRing}`}>
            {item.title}
          </Link>
        </p>
        {joinParts([item.repo, sub]) && <p className="mt-0.5 text-xs text-fg-muted">{joinParts([item.repo, sub])}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {/* Closed in Jira, or worked there by hand: nothing of CoderHelm's runs it. */}
        {!(doneInJira(item) || item.tracker_in_progress) && <RunPlaceChip item={item} runner={item.runner} pill />}
        <span className="min-w-32 text-right max-sm:min-w-0">
          <ItemStatePill state={item.state ?? "not_started"} label={itemPillLabel(item, n)} />
        </span>
      </div>
    </li>
  );
}

function MilestoneCard({ m, items, v, byId }: { m: Milestone; items: Item[]; v: Voyage; byId: Map<string, Item> }) {
  const counts = { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 };
  for (const i of items) {
    const s = i.state ?? "not_started";
    if (s === "merged") counts.merged++;
    else if (s === "running" || s === "in_review") counts.running++;
    else if (s === "stuck" || s === "failed" || s === "reverted") counts.stuck++;
    else if (s === "needs_answer" || s === "awaiting_approval") counts.needs_answer++;
    else if (s === "waiting") counts.waiting++;
    else if (s === "dropped") counts.dropped++;
    else counts.not_started++;
  }
  const live = items.filter((i) => i.state !== "dropped").length;
  const end = m.end_check;
  const sub =
    m.state === "checked" && m.done_at
      ? `Done ${onDay(m.done_at)}${end?.detail ? ` · ${end.detail.replace(/^the /, "")} passed` : ""}`
      : end?.detail
        ? `Ends with ${end.detail}`
        : "";
  return (
    <section className="rounded-lg border border-line bg-surface" data-testid="milestone" aria-labelledby={`ms-${m.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h3 id={`ms-${m.id}`} className="text-section-title text-fg">
            {m.n}. {m.title}
          </h3>
          {sub && <p className="mt-0.5 text-xs text-fg-muted">{sub}</p>}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-fg-muted">{MILESTONE_WORDS[m.state ?? "not_started"]}</span>
          <div className="w-32">
            <StateBar counts={counts} total={live} className="h-1.5" />
            <p className="mt-1 text-right text-xs text-fg-muted text-numeric">
              {counts.merged} of {live}
            </p>
          </div>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <ItemRow key={i.id} item={i} v={v} byId={byId} />
        ))}
      </ul>
    </section>
  );
}

export function Milestones({ v }: { v: Voyage }) {
  const byId = itemsById(v);
  const ms = [...(v.milestones ?? [])].sort((a, b) => a.n - b.n);
  const canEdit = v.can?.includes("edit") && v.state !== "done";
  return (
    <Section
      title="Milestones"
      id="milestones"
      actions={
        <>
          <Link href={voyagePageHref(v.id, "order")} className={buttonClass("ghost", "sm")}>
            Order
          </Link>
          {canEdit && (
            <Link href={voyagePageHref(v.id, "items")} className={buttonClass("secondary", "sm")}>
              <span className="-ml-0.5 mr-1.5 inline-flex" aria-hidden="true">
                <PlusIcon />
              </span>
              Add an item
            </Link>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {ms.map((m) => (
          <MilestoneCard
            key={m.id}
            m={m}
            v={v}
            byId={byId}
            items={(v.items ?? []).filter((i) => i.milestone_id === m.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.n.localeCompare(b.n, undefined, { numeric: true }))}
          />
        ))}
      </div>
    </Section>
  );
}

/** A phone's list instead of the milestones: what's left, most urgent first. */
export function NotMergedYet({ v }: { v: Voyage }) {
  const byId = itemsById(v);
  const rank: Record<string, number> = { running: 0, in_review: 0, stuck: 1, failed: 1, needs_answer: 2, awaiting_approval: 2, waiting: 3, ready: 4, not_started: 5 };
  const left = (v.items ?? []).filter((i) => !["merged", "dropped"].includes(i.state ?? "")).sort((a, b) => (rank[a.state ?? ""] ?? 9) - (rank[b.state ?? ""] ?? 9));
  if (!left.length) return null;
  return (
    <Section title="Not merged yet" id="not-merged">
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {left.map((i) => (
          <ItemRow key={i.id} item={i} v={v} byId={byId} />
        ))}
      </ul>
    </Section>
  );
}

// ── The rail ─────────────────────────────────────────────────────────

function RailCard({ title, link, children, testId }: { title: string; link?: { href: string; label: string }; children: ReactNode; testId?: string }) {
  return (
    <section className={cardClass} data-testid={testId}>
      <div className="flex items-baseline justify-between gap-2">
        <SectionHeading>{title}</SectionHeading>
        {link && (
          <Link href={link.href} className={`rounded text-xs text-fg-muted underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
            {link.label}
          </Link>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function whoLine(lane: Lane, v: Voyage): string {
  const items = v.items ?? [];
  const mine = items.filter((i) => i.runner?.label === lane.runner.label);
  if (lane.runner.kind === "person") {
    const todo = mine.filter((i) => !["merged", "dropped"].includes(i.state ?? "")).length;
    return todo ? `${todo} to do` : "Nothing to do";
  }
  const running = mine.filter((i) => i.state === "running" || i.state === "in_review").length;
  const stuck = mine.filter((i) => i.state === "stuck").length;
  const parts = [running ? `${running} running` : "", stuck ? `${stuck} stuck` : ""].filter(Boolean);
  if (lane.runner.kind === "machine" && lane.runner.presence) parts.push(lane.runner.presence);
  return parts.join(" · ") || "Free";
}

export function Rail({
  v,
  onReviewScope,
  onEdit,
  onSyncEpic,
  syncBusy = null,
}: {
  v: Voyage;
  onReviewScope?: () => void;
  onEdit?: (ops: EditOp[]) => Promise<boolean>;
  onSyncEpic?: SyncEpic;
  syncBusy?: string | null;
}) {
  const s = v.settings;
  const lanes = v.lanes ?? [];
  const items = v.items ?? [];
  const busy = items.filter((i) => i.state === "running" || i.state === "in_review" || i.state === "stuck").filter((i) => i.runner?.kind !== "person").length;
  const ready = items.some((i) => i.state === "ready");
  const free = Math.max(0, (s.parallel ?? 3) - busy);
  const freeLine =
    free === 0
      ? `At most ${s.parallel ?? 3} at once. Every slot is in use.`
      : `At most ${s.parallel ?? 3} at once. ${free} slot${free === 1 ? " is" : "s are"} free; ${ready ? "the next item starts in the next minute." : "the next item waits on an order rule."}`;
  const budget = s.token_budget ? `${tokenShort(v.tokens ?? 0)} of ${tokenShort(s.token_budget)} budget` : `${tokenShort(v.tokens ?? 0)} so far`;
  const tracker = s.tracker;
  const decisions = v.recent_decisions ?? [];
  return (
    <aside className="min-w-0 space-y-4" aria-label="About this voyage" data-testid="rail">
      {lanes.length > 0 && (
        <RailCard title="Who’s on it" testId="rail-who">
          <ul className="space-y-3 text-sm">
            {lanes.map((l) => (
              <li key={l.runner.label} className="flex items-center justify-between gap-2">
                <RunPlaceChip runner={l.runner} pill />
                <span className="text-xs text-fg-muted text-numeric">{whoLine(l, v)}</span>
              </li>
            ))}
          </ul>
          {v.state === "running" && <p className="mt-3 text-xs text-fg-muted">{freeLine}</p>}
        </RailCard>
      )}
      <RailCard title="How it runs" link={{ href: voyagePageHref(v.id, "settings"), label: "Settings" }} testId="rail-how">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-fg-muted">Auto-run</dt>
          <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{s.auto_run ? "On, in order" : "Off: each item starts on Start"}</dd>
          <dt className="text-fg-muted">Plan approval</dt>
          <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{PLAN_APPROVAL_WORDS[s.plan_approval ?? "milestone_first"]}</dd>
          <dt className="text-fg-muted">Pull requests</dt>
          <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{PR_MODE_WORDS[s.pr_mode ?? "per_item"]}</dd>
          <dt className="text-fg-muted">Tokens</dt>
          <dd className="min-w-0 text-fg [overflow-wrap:anywhere]" data-testid="rail-tokens">{budget}</dd>
        </dl>
      </RailCard>
      {v.scope && (
        <RailCard title="Scope" testId="rail-scope">
          <p className="text-sm text-fg">
            <span className="font-medium text-numeric">{v.scope.at_start}</span> items at the start, <span className="font-medium text-numeric">{v.scope.now}</span> now
          </p>
          {!!v.scope.changes?.length && <p className="mt-1 text-xs text-fg-muted">{v.scope.changes.join(" ")}</p>}
          {v.scope.proposal_waiting && (
            <div className="mt-2">
              {onReviewScope ? (
                <button type="button" onClick={onReviewScope} className={buttonClass("secondary", "sm")} data-testid="scope-review-open">
                  Review the proposal
                </button>
              ) : (
                <Link href={voyagePageHref(v.id, "spec")} className={buttonClass("secondary", "sm")}>
                  Review the proposal
                </Link>
              )}
            </div>
          )}
        </RailCard>
      )}
      {!!v.risks?.length && onEdit && (
        <RailCard title="Risks" testId="rail-risks">
          <RiskList v={v} live onEdit={onEdit} />
        </RailCard>
      )}
      {v.sync && v.sync.status !== "off" && tracker?.jira && tracker.jira_epic && v.sync.mode ? (
        <EpicSyncCard v={v} act={onSyncEpic} busy={syncBusy} />
      ) : v.sync && v.sync.status !== "off" && (tracker?.jira || tracker?.github) && (
        <RailCard title={tracker?.jira ? "Jira" : "GitHub"} testId="rail-sync">
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-fg">
            {v.sync.status === "in_sync" ? (
              <span className="inline-flex text-good" aria-hidden="true">
                <CheckIcon />
              </span>
            ) : null}
            <span>
              {v.sync.status === "in_sync" ? "In sync with" : v.sync.status === "conflict" ? "A clash with" : "Can’t reach"} {tracker?.jira ? "Jira epic" : "parent issue"}{" "}
              {v.sync.parent_url ? (
                <a href={v.sync.parent_url} target="_blank" rel="noreferrer" className={`rounded text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong ${focusRing}`}>
                  {v.sync.parent_key}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                v.sync.parent_key
              )}
            </span>
          </p>
          {v.sync.last_change && <p className="mt-1 text-xs text-fg-muted">{v.sync.last_change}</p>}
        </RailCard>
      )}
      {decisions.length > 0 && (
        <RailCard title="Decisions" link={{ href: voyagePageHref(v.id, "decisions"), label: `All ${v.decision_count ?? decisions.length}` }} testId="rail-decisions">
          <ul className="divide-y divide-line">
            {decisions.slice(0, 4).map((d) => (
              <li key={d.id} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm text-fg">{d.text}</p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  {onDay(d.at)} · {d.by_name} · {DECISION_WORDS[d.kind] ?? d.kind}
                  {d.approved_by ? `, approved by ${d.approved_by}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </RailCard>
      )}
    </aside>
  );
}

export const DECISION_WORDS: Record<string, string> = {
  assignment: "Who has it",
  answer: "Answer",
  split: "Split",
  merge: "Merge",
  order_rule: "Order rule",
  scope: "Scope",
  tracker: "Tickets",
  setting: "Setting",
  approval: "Approval",
  replan: "Replan",
  forecast_overruled: "Status overruled",
  drop: "Dropped",
};

