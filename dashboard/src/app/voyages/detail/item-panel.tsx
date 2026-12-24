"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Drawer } from "@/components/drawer";
import { Code } from "@/components/settings";
import { Skeleton } from "@/components/skeleton";
import { Callout } from "@/components/callout";
import { CheckIcon, CloudIcon } from "@/components/icons";
import { buttonClass, focusRing } from "@/components/ui";
import { runHref } from "@/lib/links";
import { itemPillLabel, joinParts } from "@/lib/voyage-page";
import { voyagesApi, type EditOp, type ItemDetail, type QuestionOption, type Voyage } from "@/lib/voyages";
import { AnswerPanel, AssignPanel, AssigneeChip, HowChip, answerOf } from "../assign";
import { VoyageHands } from "../voyage-menu";
import { itemRunOnWords } from "@/lib/voyage-hands";
import { Chip, ItemStatePill, RunPlaceChip, SIZE_LABEL } from "../parts";
import { WithCode } from "./overview";
import { clock, onDay } from "./words";
import { RunPlaceChip as WhereItRuns } from "@/components/run-place";

// One item beside the voyage page: where it is (plan, code, check, review,
// merge), what done means, the spec's own words, what it touches, its order
// and who works it. The address carries `item=`, so it can be shared.

const STAGE_BAR: Record<string, string> = { done: "bg-good-solid", now: "bg-info-solid", failed: "bg-severe-solid", todo: "bg-control-hover" };
const STAGE_TEXT: Record<string, string> = { done: "text-fg-muted", now: "font-medium text-info", failed: "font-medium text-severe", todo: "text-fg-muted" };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
      {children}
    </section>
  );
}

export function ItemPanel({
  v,
  itemId,
  onClose,
  onAct,
  onEdit,
  onVoyage,
}: {
  v: Voyage;
  itemId: string | null;
  onClose: () => void;
  /** A one-click action (send to the cloud, start). */
  onAct: (itemId: string, action: QuestionOption) => Promise<boolean>;
  /** A breakdown edit (giving the item to someone). */
  onEdit?: (ops: EditOp[]) => Promise<boolean>;
  /** The voyage after the assignee's answer. */
  onVoyage?: (v: Voyage) => void;
}) {
  const [giving, setGiving] = useState(false);
  const [runOn, setRunOn] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const item = (v.items ?? []).find((i) => i.id === itemId);
  // The item as the voyage has it now: an action, an answer or a sync that
  // changes it reads its panel again (its stages and actions with it).
  const stamp = item ? [item.state, item.status_line, item.assignee_id, item.accept, item.run_id, item.pr_number].join("|") : "";

  useEffect(() => {
    if (!itemId) return;
    let live = true;
    setDetail((d) => (d && d.item.id === itemId ? d : null));
    setError(null);
    voyagesApi
      .getVoyageItem(v.id, itemId)
      .then((d) => live && setDetail(d))
      .catch((e: Error) => live && setError(e.message || "This item didn’t load."));
    return () => {
      live = false;
    };
  }, [v.id, itemId, stamp]);

  const it = detail?.item ?? item;
  const msN = v.milestones?.find((m) => m.id === it?.milestone_id)?.n;
  const msWords = msN ? `Milestone ${msN}` : detail?.milestone_title ?? "";

  const action = (a: QuestionOption) => {
    if (a.id === "open_run") {
      return (
        it?.run_id ? (
          <Link key={a.id} href={runHref(it.run_id)} className={buttonClass("secondary", "sm")}>
            {a.label}
          </Link>
        ) : null
      );
    }
    if (a.id === "replan") {
      return (
        <Link key={a.id} href={`/voyages/replan?id=${encodeURIComponent(v.id)}&item=${encodeURIComponent(itemId ?? "")}`} className={buttonClass("secondary", "sm")}>
          {a.label}
        </Link>
      );
    }
    return (
      <button
        key={a.id}
        type="button"
        data-testid="panel-action"
        data-action={a.id}
        disabled={busy !== null}
        onClick={async () => {
          setBusy(a.id);
          await onAct(itemId ?? "", a);
          setBusy(null);
        }}
        className={buttonClass("ghost", "sm")}
      >
        {a.id === "send_to_cloud" && (
          <span className="-ml-0.5 mr-1.5 inline-flex" aria-hidden="true">
            <CloudIcon />
          </span>
        )}
        {busy === a.id ? "Working…" : a.label}
      </button>
    );
  };

  return (
    <Drawer
      open={!!itemId}
      onOpenChange={(o) => !o && onClose()}
      testId="item-panel"
      title={it?.title ?? "Item"}
      description={
        it ? (
          <span className="block">
            <span className="block text-xs text-fg-muted">
              {joinParts([it.key, msWords])}
            </span>
            <span className="mt-2 flex flex-wrap gap-2">
              <ItemStatePill state={it.state ?? "not_started"} label={itemPillLabel(it)} />
              {it.repo && <Chip>{it.repo}</Chip>}
              {it.size && <Chip>{SIZE_LABEL[it.size]}</Chip>}
            </span>
          </span>
        ) : undefined
      }
    >
      {error ? (
        <Callout variant="error" title="This item didn’t load">
          {error}
        </Callout>
      ) : !detail ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading the item">
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-4 w-full max-w-md" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="space-y-6" data-testid="item-panel-body">
          {(item ?? it) && <WhoHasIt v={v} it={(item ?? it)!} onGive={onEdit && v.can?.includes("edit") ? () => setGiving(true) : undefined} onRunOn={v.can?.includes("edit") ? () => setRunOn(true) : undefined} onAnswer={() => setAnswering(true)} />}
          <Block title="Where it is">
            <ol className="grid grid-cols-5 gap-1.5" aria-label="Stages">
              {detail.stages.map((s) => (
                <li key={s.id} className="flex min-w-0 flex-col gap-1.5" aria-current={s.status === "now" ? "step" : undefined}>
                  <span aria-hidden="true" className={`h-1 rounded-sm ${STAGE_BAR[s.status] ?? STAGE_BAR.todo}`} />
                  <span className={`truncate text-xs ${STAGE_TEXT[s.status] ?? STAGE_TEXT.todo}`}>
                    {s.label}
                    <span className="sr-only">{s.status === "done" ? ", done" : s.status === "now" ? ", now" : s.status === "failed" ? ", failed" : ""}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-sm text-fg-secondary" data-testid="item-now">
              <WithCode text={detail.now_text} />
            </p>
            {detail.actions.length > 0 && <div className="flex flex-wrap gap-2">{detail.actions.map(action)}</div>}
          </Block>

          <DoneWhen detail={detail} />

          {detail.quotes.length > 0 && (
            <Block title="From the spec">
              {detail.quotes.map((q) => (
                <blockquote key={q.anchor} className="rounded-md border border-line bg-inset px-3 py-2 text-sm text-fg-secondary">
                  “{q.text}”
                  <footer className="mt-1 text-xs text-fg-muted">{q.anchor}</footer>
                </blockquote>
              ))}
            </Block>
          )}

          {detail.touches.length > 0 && (
            <Block title="Changes">
              <ul className="space-y-1.5">
                {detail.touches.map((t) => (
                  <li key={t.path} className="flex items-center justify-between gap-2">
                    <Code>{t.path}</Code>
                    {t.note && <span className="shrink-0 text-right text-xs text-fg-muted">{t.note}</span>}
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {detail.order.length > 0 && (
            <Block title="Order">
              <ul className="space-y-2">
                {detail.order.map((o) => (
                  <li key={o.text} className={`rounded-lg border px-3 py-2 ${o.met ? "border-good-line bg-good-soft" : "border-line"}`} data-testid="order-line" data-met={o.met}>
                    <p className="text-sm text-fg">{o.text}</p>
                    <p className={`text-xs ${o.met ? "text-good" : "text-fg-muted"}`}>{o.note}</p>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          <Block title="Details">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
              <dt className="text-fg-muted">Who</dt>
              <dd className="min-w-0 text-fg [overflow-wrap:anywhere]" data-testid="item-who">
                {it?.run_id && v.run_places?.[it.run_id] ? <WhereItRuns place={v.run_places[it.run_id]} /> : it?.runner ? <RunPlaceChip runner={it.runner} pill /> : <span>{detail.who}</span>} {detail.who_why}
              </dd>
              <dt className="text-fg-muted">Size</dt>
              <dd className="min-w-0 text-fg">{detail.size_text}</dd>
              {it?.ticket || v.settings.tracker?.jira || v.settings.tracker?.github ? (
                <>
                  <dt className="text-fg-muted">{it?.ticket?.tracker === "github" ? "GitHub" : v.settings.tracker?.jira ? "Jira" : "GitHub"}</dt>
                  <dd className="min-w-0 text-fg">
                    {it?.ticket?.url ? (
                      <a href={it.ticket.url} target="_blank" rel="noreferrer" className={`rounded text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong ${focusRing}`}>
                        {it.ticket.key}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      it?.key
                    )}
                    {detail.ticket_status ? ` · ${detail.ticket_status}` : ""}
                  </dd>
                </>
              ) : null}
              <dt className="text-fg-muted">Plan</dt>
              <dd className="min-w-0 text-fg">{detail.plan_text}</dd>
              {detail.branch && (
                <>
                  <dt className="text-fg-muted">Branch</dt>
                  <dd className="min-w-0">
                    <Code>{detail.branch}</Code>
                  </dd>
                </>
              )}
            </dl>
          </Block>

          {detail.history.length > 0 && (
            <Block title="History">
              <ul className="space-y-1.5">
                {detail.history.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 text-fg">
                      {h.title}
                      {h.detail ? <span className="text-fg-muted"> · {h.detail}</span> : null}
                    </span>
                    <span className="shrink-0 text-xs text-fg-muted text-numeric">
                      {onDay(h.at)} {clock(h.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </div>
      )}
      {(item ?? it) && onEdit && <AssignPanel open={giving} onOpenChange={setGiving} items={[(item ?? it)!]} onEdit={onEdit} voyageId={v.id} />}
      {(item ?? it) && <VoyageHands voyageId={v.id} voyage={v} what={runOn ? "run_on" : null} items={[(item ?? it)!]} onClose={() => setRunOn(false)} onVoyage={onVoyage} />}
      {(item ?? it) && <AnswerPanel open={answering} onOpenChange={setAnswering} voyage={v} items={[(item ?? it)!]} onDone={(nv) => onVoyage?.(nv)} />}
    </Drawer>
  );
}

/**
 * Who answers for the item and how it gets done. Its assignee answers a
 * request here (Accept, or Decline with a reason); an editor gives it to
 * someone else.
 */
function WhoHasIt({ v, it, onGive, onRunOn, onAnswer }: { v: Voyage; it: NonNullable<Voyage["items"]>[number]; onGive?: () => void; onRunOn?: () => void; onAnswer: () => void }) {
  const mine = !!v.viewer && it.assignee_id === v.viewer;
  const a = answerOf(it);
  const w = it.run_where ?? v.settings?.run_where ?? "assignee";
  const by = it.assigned_by ? it.assigned_by : "Someone";
  const firstName = (it.assignee || "").split(/\s+/)[0] || "They";
  let line = "";
  if (!it.assignee) line = `Nobody has it yet: ${v.owner_name || "the voyage’s owner"} answers for it.`;
  else if (a === "pending")
    line = mine
      ? w === "cloud"
        ? `${by} gave it to you. It runs in the cloud; you own it and review it.`
        : w === "person"
          ? `${by} gave it to you, by hand. CoderHelm wrote the brief; you do the work.`
          : `${by} gave it to you. It runs on your machine, with your Claude plan, only after you accept; your machine settings still decide.`
      : `${by} gave it to ${firstName}. ${w === "cloud" ? "It can run in the cloud meanwhile." : `Nothing of ${firstName}’s runs until ${firstName} accepts.`}`;
  else if (a === "declined") line = `${firstName} declined it${it.decline_reason ? `: “${it.decline_reason}”` : "."} It needs someone else.`;
  else line = mine ? "It’s yours." : `${firstName} has it.`;
  return (
    <Block title="Who has it">
      <div className="flex flex-wrap items-center gap-2" data-testid="who-has-it">
        <AssigneeChip item={it} />
        <HowChip item={it} />
      </div>
      <p className="text-sm text-fg-secondary" data-testid="who-line">{line}</p>
      <p className="text-sm text-fg-secondary" data-testid="item-run-on">Run on: {itemRunOnWords(it, v.settings)}</p>
      <div className="flex flex-wrap gap-2">
        {mine && a === "pending" && (
          <button type="button" onClick={onAnswer} className={buttonClass("primary", "sm")} data-testid="answer-open">
            {w === "machine" || w === "assignee" ? "Accept and run on my machine…" : "Accept or decline…"}
          </button>
        )}
        {mine && a !== "pending" && a !== "declined" && it.assigned_by_id && it.assigned_by_id !== it.assignee_id && (
          <button type="button" onClick={onAnswer} className={buttonClass("ghost", "sm")} data-testid="give-back">
            Give it back…
          </button>
        )}
        {onGive && (
          <button type="button" onClick={onGive} className={buttonClass("secondary", "sm")} data-testid="give-open">
            {it.assignee ? "Give to someone else" : "Give to someone"}
          </button>
        )}
        {onRunOn && !["merged", "dropped", "reverted"].includes(it.state ?? "") && (
          <button type="button" onClick={onRunOn} className={buttonClass("ghost", "sm")} data-testid="item-run-on-open">
            Change where it runs…
          </button>
        )}
      </div>
    </Block>
  );
}

function DoneWhen({ detail }: { detail: ItemDetail }) {
  const checks = detail.item.done_when ?? [];
  if (!checks.length) return null;
  return (
    <Block title="Done when">
      <ul className="space-y-1.5">
        {checks.map((c) => (
          <li key={c.text} className="flex items-start gap-2 text-sm" data-testid="done-when" data-met={!!c.met}>
            <span aria-hidden="true" className={`mt-0.5 inline-flex shrink-0 [&_svg]:h-4 [&_svg]:w-4 ${c.met ? "text-good" : "text-fg-muted"}`}>
              {c.met ? <CheckIcon /> : <Ring />}
            </span>
            <span className={c.met ? "text-fg" : "text-fg-secondary"}>
              {c.text}
              <span className="sr-only">{c.met ? " (met)" : " (not yet)"}</span>
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

const Ring = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
  </svg>
);
