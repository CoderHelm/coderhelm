"use client";

// One ticket, beside the board (/navigator?item=KEY): where it is, its
// details (description, acceptance criteria, comments, links) and how
// CoderHelm would do it (made only on request), giving it to CoderHelm (now,
// or after another ticket) and what it waits for once given, the order rules it is in (with their evidence), what CoderHelm
// suggests for it, and its plan. The address holds the ticket, so it can be
// shared, and Back closes it.

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Drawer } from "@/components/drawer";
import { ChevronRightIcon, ClockIcon, XIcon } from "@/components/icons";
import { InlineCode } from "@/components/inline-code";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { foryouApi, type RunPlan } from "@/lib/foryou";
import { rulePhrase, sourceWords, stageInfo, type CourseData, type CourseItem, type CourseSuggestion, type Rule } from "@/lib/navigator";
import { afterWords, changeStart, holdsOf, suggestedStart, waitingFor, waitingOnOrder, waitWords } from "@/lib/start";
import { assignedToYou, deployWords, prWords, runActive, stageWords } from "@/lib/ticket-words";
import { AssigneeChip, Chip, EvidenceLines } from "./parts";
import { RuleForm } from "./rule-form";
import { StartPicker, type After } from "./start-picker";
import { TicketDetailsSections } from "./ticket-details";
import { ReadySection } from "./readiness";

const STEPS = ["Planned", "Building", "In review", "Merged", "Deployed"] as const;
type StepState = "done" | "current" | "upcoming" | "skipped";

/**
 * Each of the five steps, done only when it happened: a ticket built without
 * a plan never shows "Planned" as done. Null for a ticket closed in Jira
 * without a code change.
 */
export function stepsOf(it: CourseItem, unplanned: string[] | undefined): { state: StepState; label: string }[] | null {
  const at = { to_plan: 0, ready: 1, building: 1, in_review: 2, merged: 3, deployed: 5 }[it.stage as string];
  if (at === undefined) return null;
  // Ready means planned. Past it, a plan exists when CoderHelm wrote one (a run), or the server counts it as planned.
  const planned = it.stage === "ready" || !!it.run || (!!unplanned && it.stage !== "to_plan" && !unplanned.includes(it.key));
  const waiting = holdsOf(it).length > 0;
  return STEPS.map((label, i) => {
    if (i === 0) {
      if (at === 0) return { state: "current", label: "To plan" };
      return planned ? { state: "done", label } : { state: "skipped", label: "No plan" };
    }
    if (i === at && it.stage === "ready") return { state: "current", label: waiting ? "Waiting" : "Ready" };
    if (i < at) return { state: "done", label };
    if (i === at) return { state: "current", label: i === 1 ? stageWords(it) : label };
    return { state: "upcoming", label };
  });
}

function WhereItIs({ item, data }: { item: CourseItem; data: CourseData }) {
  // The waiting card above already says what it waits for.
  const said = waitingOnOrder(item).length > 0 && /^Waits (on|until)/.test(item.status_line);
  const steps = stepsOf(item, data.unplanned);
  const deploy = deployWords(item);
  return (
    <section aria-labelledby="ticket-where" className="space-y-3" data-testid="navigator-where">
      <h3 id="ticket-where" className="text-xs font-medium text-fg-muted">
        Where it is
      </h3>
      {steps ? (
        <ol className="grid grid-cols-5 gap-1.5" data-testid="navigator-stepper">
          {steps.map(({ state, label }, i) => {
            const waiting = state === "current" && label === "Waiting";
            return (
              <li key={STEPS[i]} aria-current={state === "current" ? "step" : undefined} data-state={state} className="flex min-w-0 flex-col gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-1 rounded-sm ${
                    state === "done" ? "bg-good-solid" : waiting ? "border-t-4 border-dotted border-warn-solid" : state === "current" ? "bg-warn-solid" : state === "skipped" ? "border-t-4 border-dotted border-line-strong" : "bg-control-hover"
                  }`}
                />
                <span className={`truncate text-xs ${state === "current" ? "font-medium text-warn-strong" : state === "done" ? "text-fg-secondary" : "text-fg-muted"}`}>
                  {label}
                  <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (now)" : state === "skipped" ? " (skipped)" : " (not yet)"}</span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-fg-secondary">Done in Jira without a code change.</p>
      )}
      {!said && (
        <p className="text-sm text-fg-secondary" data-testid="navigator-statusline">
          {item.status_line}
        </p>
      )}
      {item.pr && (
        <p className="text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="navigator-pr">
          {item.pr.url ? (
            <a href={item.pr.url} target="_blank" rel="noreferrer" className={`rounded underline underline-offset-4 hover:text-fg ${focusRing}`}>
              {item.pr.repo}#{item.pr.number}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <>
              {item.pr.repo}#{item.pr.number}
            </>
          )}{" "}
          · {prWords(item.pr)}
        </p>
      )}
      {deploy && (
        <p className="text-sm text-fg-secondary" data-testid="navigator-deploy">
          {deploy}
        </p>
      )}
    </section>
  );
}

function RuleRow({ rule, self, data, onRemove }: { rule: Rule; self: string; data: CourseData; onRemove: (r: Rule) => void }) {
  const phrase = rulePhrase(rule, self);
  const subject = data.items.find((i) => i.key === rule.subject_key);
  const wait = subject?.waits_on.find((w) => w.rule_id === rule.id);
  const object = rule.object_key ? data.items.find((i) => i.key === rule.object_key) : undefined;
  return (
    <li data-testid="navigator-rule" data-rule={rule.id} data-source={rule.source} className="flex items-start gap-3 rounded-lg border border-line bg-inset px-3 py-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-sm text-fg [overflow-wrap:anywhere]">{phrase}</p>
        {wait && (
          <p className={`text-xs [overflow-wrap:anywhere] ${wait.met ? "text-good" : "text-warn"}`}>
            {wait.met ? "Met" : wait.unknown_reason ? `Can’t tell yet: ${wait.unknown_reason}` : object && rule.subject_key === self ? `Waiting: ${object.key}, ${object.status_line}` : "Not met yet"}
          </p>
        )}
        <EvidenceLines lines={rule.evidence} />
        <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">
          {sourceWords(rule)}
          {rule.jira && !rule.jira.written ? ` · ${rule.jira.note || "Not written to Jira (no permission)"}` : ""}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Remove: ${phrase}`}
        onClick={() => onRemove(rule)}
        data-testid="navigator-rule-remove"
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-control hover:text-fg max-md:h-11 max-md:w-11 ${focusRing}`}
      >
        <XIcon />
      </button>
    </li>
  );
}

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="text-xs font-medium text-fg-muted">
      {children}
    </h3>
  );
}

/** A plan in a line: the steps and repositories, read from the run's own plan. */
function usePlanSummary(run: string | null) {
  const [plan, setPlan] = useState<RunPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setPlan(null);
    setError(null);
    if (!run) return;
    let live = true;
    foryouApi.plan(run).then(
      (p) => live && setPlan(p),
      (e) => live && setError(e instanceof ApiError && e.status === 404 ? "This plan can't be read here yet." : e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [run]);
  return { plan, error };
}

/** What a rule just added does, said once: whether it reaches a run CoderHelm has already started. */
export function addedWords(rule: Rule, items: CourseItem[]): string {
  if (rule.message) return rule.message.replace(/^Added: /, "Rule added: ");
  const jira = rule.jira && !rule.jira.written ? ` ${rule.jira.note || "Not written to Jira (no permission)"}.` : "";
  const subject = items.find((i) => i.key === rule.subject_key);
  const late = rule.kind === "start_after" && subject && runActive(subject) && subject.run?.state !== "awaiting_change";
  return `Rule added.${late ? ` CoderHelm has already started ${rule.subject_key}, so this won’t pause it.` : ""}${jira}`;
}

/**
 * A ticket CoderHelm has and hasn't started, because its order holds it: what
 * it waits for, and starting it now, changing what it waits for, or cancelling.
 */
function Waiting({ item, data, onChanged, onCancel, busy }: { item: CourseItem; data: CourseData; onChanged: (message: string) => void; onCancel: () => void; busy: boolean }) {
  const { toast } = useToast();
  const holds = waitingOnOrder(item);
  const [changing, setChanging] = useState(false);
  const [after, setAfter] = useState<After>({ ticket: holds[0]?.ticket ?? "", condition: holds[0]?.condition ?? "merged" });
  const [saving, setSaving] = useState(false);
  const run = async (fn: () => Promise<string>) => {
    setSaving(true);
    try {
      onChanged(await fn());
      setChanging(false);
    } catch (e) {
      toast(e instanceof ApiError || e instanceof Error ? e.message : "That couldn't be done. Try again.", "error");
    } finally {
      setSaving(false);
    }
  };
  const unknown = holds.find((h) => h.unknown)?.unknown;
  return (
    <section aria-labelledby="ticket-waiting" className="rounded-lg border border-warn-line bg-warn-soft p-4" data-testid="navigator-start-wait">
      <div className="flex gap-3">
        <span aria-hidden="true" className="mt-0.5 shrink-0 text-warn">
          <ClockIcon />
        </span>
        <div className="min-w-0 space-y-1">
          <h3 id="ticket-waiting" className="text-sm font-medium text-fg-strong [overflow-wrap:anywhere]">
            Waiting for {waitingFor(holds)}, then CoderHelm starts
          </h3>
          <p className="text-xs text-fg-secondary [overflow-wrap:anywhere]">
            It starts by itself. Nothing needs doing then.{unknown ? ` CoderHelm can’t tell yet: ${unknown}.` : ""}
          </p>
        </div>
      </div>
      {changing ? (
        <div className="mt-4 space-y-3">
          <StartPicker subject={item.key} items={data.items} rules={data.rules.filter((r) => !holds.some((h) => h.rule_id === r.id))} value={after} onChange={setAfter} testId="navigator-change-picker" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={saving || !after.ticket} onClick={() => void run(() => changeStart(item.key, { kind: "after", ...after }))} className={buttonClass("primary", "sm")} data-testid="navigator-change-save">
              {after.ticket ? `Wait for ${waitWords(after.ticket, after.condition)}` : "Pick a ticket"}
            </button>
            <button type="button" onClick={() => setChanging(false)} className={buttonClass("ghost", "sm")}>
              Keep it as it is
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2 max-md:grid max-md:grid-cols-3">
          <button type="button" disabled={saving} onClick={() => void run(() => changeStart(item.key, { kind: "now" }))} className={buttonClass("primary", "sm")} data-testid="navigator-start-now">
            Start now
          </button>
          <button type="button" disabled={saving} onClick={() => setChanging(true)} className={buttonClass("secondary", "sm")} data-testid="navigator-start-change">
            Change
          </button>
          <button type="button" disabled={saving || busy} onClick={onCancel} className={buttonClass("ghost", "sm")} data-testid="navigator-start-cancel">
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

export function TicketDrawer({
  open,
  itemKey,
  data,
  onClose,
  returnFocusTo,
  renderSuggestion,
  onRules,
  reload,
  onOpenPlan,
  onGive,
  onChanged,
  onGaveBack,
}: {
  open: boolean;
  itemKey: string;
  data: CourseData | null;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
  renderSuggestion: (s: CourseSuggestion) => ReactNode;
  /** Changes the page's rules at once (adding and removing), before the next read. */
  onRules: (change: (rules: Rule[]) => Rule[]) => void;
  reload: () => void;
  onOpenPlan: (run: string, change: boolean) => void;
  /** Opens the give sheet; `after` is the start it opens with. */
  onGive: (key: string, after: After | null) => void;
  /** A waiting ticket's start was changed: the server's words. */
  onChanged: (message: string) => void;
  onGaveBack: (message: string) => void;
}) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const item = data?.items.find((i) => i.key === itemKey) ?? null;
  const { plan, error: planError } = usePlanSummary(open ? (item?.run?.id ?? null) : null);
  const [removeFailed, setRemoveFailed] = useState<string | null>(null);
  const [backing, setBacking] = useState(false);
  const [backMissing, setBackMissing] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setRemoveFailed(null);
    setAdding(false);
    // The drawer stays mounted between tickets: one ticket's missing give-back
    // (a 404 may only mean that ticket is gone) says nothing about the next.
    setBackMissing(false);
  }, [itemKey]);

  const mine = data?.rules.filter((r) => r.subject_key === itemKey) ?? [];
  const onMe = data?.rules.filter((r) => r.object_key === itemKey && r.subject_key !== itemKey) ?? [];

  const ownedByCoderHelm = item?.assignee.kind === "coderhelm";
  const givable = !!item && !ownedByCoderHelm && !["merged", "deployed", "done"].includes(item.stage);
  // The viewer's own ticket that nothing started: assigning it in Jira started nothing.
  const yours = !!item && item.assignee.kind === "person" && (data?.view === "mine" || (!!data?.mine_linked_as?.name && item.assignee.name === data.mine_linked_as.name));
  const assigned = item ? assignedToYou(item, yours) : null;
  const waiting = item ? waitingOnOrder(item) : [];
  // What the give opens with: what the order already says, else what CoderHelm suggests.
  const holds = item ? holdsOf(item) : [];
  const suggested = givable && data && !holds.length ? suggestedStart(data.suggestions, data.rules, itemKey) : null;
  const startAfter: After | null = !givable ? null : holds.length === 1 && holds[0].ticket ? { ticket: holds[0].ticket, condition: holds[0].condition } : suggested ? { ticket: suggested.ticket, condition: suggested.condition } : null;
  // The suggestion the give button carries isn't shown again below it.
  const suggestions = data?.suggestions.filter((s) => s.keys.includes(itemKey) && s.id !== suggested?.s.id) ?? [];

  const remove = async (r: Rule) => {
    setRemoveFailed(null);
    onRules((rules) => rules.filter((x) => x.id !== r.id));
    try {
      await api.courseRemoveRule(r.id);
      toast("Rule removed", "success", {
        action: {
          label: "Undo",
          onClick: () => {
            api
              .courseAddRule({ subject_key: r.subject_key, kind: r.kind, ...(r.object_key ? { object_key: r.object_key } : {}), ...(r.condition ? { condition: r.condition } : {}) })
              .then(() => reload())
              .catch((e) => toast(e instanceof ApiError ? e.message : "That couldn't be undone.", "error"));
          },
        },
      });
      reload();
    } catch (e) {
      onRules((rules) => (rules.some((x) => x.id === r.id) ? rules : [...rules, r]));
      setRemoveFailed(e instanceof ApiError ? e.message : "The rule couldn't be removed. Try again.");
    }
  };

  const giveBack = async () => {
    if (!item || backing) return;
    const notStarted = waiting.length > 0;
    const ok = await confirm(
      notStarted
        ? { title: `Cancel ${item.key}?`, message: `CoderHelm won't start ${item.key}, and it goes back to its owner. Its order rules stay.`, confirmLabel: "Cancel it", cancelLabel: "Keep waiting" }
        : { title: `Give ${item.key} back?`, message: `CoderHelm stops working on ${item.key} and it goes back to its owner.`, confirmLabel: "Give it back" },
    );
    if (!ok) return;
    setBacking(true);
    try {
      const r = await api.courseGiveBack(item.key);
      onGaveBack(r?.message || `${item.key} is back with its owner.`);
    } catch (e) {
      if (e instanceof ApiError && [404, 405, 501].includes(e.status)) {
        setBackMissing(true);
        toast("Giving a ticket back isn't available on this install yet.", "error");
      } else {
        toast(e instanceof ApiError ? e.message : "That couldn't be done. Try again.", "error");
      }
    } finally {
      setBacking(false);
    }
  };

  const title = item ? (
    <>
      <span className="mr-2 text-data font-normal text-fg-muted">{item.key}</span>
      <InlineCode text={item.title} />
    </>
  ) : (
    itemKey
  );

  const footer = !item ? undefined : givable ? (
    <div className="flex flex-col gap-2.5">
      <p className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="navigator-give-why">
        {assigned ? `${assigned}. ` : ""}
        {holds.length ? `Its order says to wait for ${waitingFor(holds)}.` : suggested ? `CoderHelm suggests waiting for ${suggested.ticket}: ${suggested.s.why}` : "You see what it will do before anything starts."}
      </p>
      <button type="button" onClick={() => onGive(item.key, startAfter)} className={`${buttonClass("primary", "md")} shrink-0 sm:self-end`} data-testid="navigator-give">
        {startAfter ? `Give to CoderHelm, start after ${afterWords(startAfter.ticket, startAfter.condition)}` : "Give to CoderHelm"}
      </button>
    </div>
  ) : ownedByCoderHelm && !waiting.length && !backMissing ? (
    <div className="flex justify-end">
      <button type="button" onClick={() => void giveBack()} disabled={backing} className={buttonClass("secondary", "md")} data-testid="navigator-give-back">
        Give back to a person
      </button>
    </div>
  ) : undefined;

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={
        item ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <AssigneeChip a={item.assignee} />
            <Chip tone="neutral">{item.jira_status} in Jira</Chip>
            <span className="inline-flex items-center gap-1.5" data-testid="navigator-stage">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stageInfo(item.stage)?.dot ?? "bg-neutral-solid"}`} />
              {stageWords(item)}
            </span>
          </span>
        ) : undefined
      }
      actions={
        item?.url ? (
          <a href={item.url} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")} data-testid="navigator-open-jira">
            Open in Jira<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : undefined
      }
      testId="navigator-ticket"
      returnFocusTo={returnFocusTo}
      footer={footer}
    >
      {!data && (
        <div className="space-y-3" aria-busy="true" data-testid="navigator-ticket-loading">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {data && !item && (
        <Problem tone="warning" title={`${itemKey} isn't on this board`} testId="navigator-ticket-missing">
          It may have left the sprint, or belong to another board. Pick the board above, or close this and choose a ticket.
        </Problem>
      )}
      {data && item && (
        <div className="flex flex-col gap-6">
          {waiting.length > 0 && !backMissing && <Waiting item={item} data={data} onChanged={onChanged} onCancel={() => void giveBack()} busy={backing} />}

          <WhereItIs item={item} data={data} />

          <ReadySection ticketKey={item.key} open={open} onChanged={reload} />

          <TicketDetailsSections ticketKey={item.key} open={open} givable={givable} />

          <section aria-labelledby="ticket-rules" className="space-y-3" data-testid="navigator-rules">
            <div className="flex items-baseline justify-between gap-3">
              <Heading id="ticket-rules">Order rules</Heading>
              <span className="text-xs text-fg-muted">Kept in sync with Jira links</span>
            </div>
            {mine.length + onMe.length === 0 && <p className="text-sm text-fg-muted">No order rules for this ticket.</p>}
            {mine.length > 0 && (
              <ul className="space-y-2">
                {mine.map((r) => (
                  <RuleRow key={r.id} rule={r} self={itemKey} data={data} onRemove={(x) => void remove(x)} />
                ))}
              </ul>
            )}
            {onMe.length > 0 && (
              <>
                <p className="text-xs text-fg-muted">Other tickets that wait on this one</p>
                <ul className="space-y-2">
                  {onMe.map((r) => (
                    <RuleRow key={r.id} rule={r} self={itemKey} data={data} onRemove={(x) => void remove(x)} />
                  ))}
                </ul>
              </>
            )}
            {removeFailed && (
              <p role="alert" className="rounded-md border border-bad-line bg-bad-soft px-3 py-2 text-sm text-fg" data-testid="navigator-remove-error">
                {removeFailed}
              </p>
            )}
            <button
              type="button"
              aria-expanded={adding}
              onClick={() => setAdding((v) => !v)}
              data-testid="navigator-rule-toggle"
              className={`inline-flex min-h-8 items-center gap-1.5 rounded text-sm text-fg-secondary hover:text-fg max-md:min-h-11 ${focusRing}`}
            >
              <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${adding ? "rotate-90" : ""}`}>
                <ChevronRightIcon />
              </span>
              Add an order rule
            </button>
            {adding && (
              <div className="rounded-lg border border-line bg-surface p-4">
                <RuleForm
                  items={data.items}
                  rules={data.rules}
                  subject={itemKey}
                  onAdded={(rule) => {
                    onRules((rules) => (rules.some((x) => x.id === rule.id) ? rules : [...rules, rule]));
                    toast(addedWords(rule, data.items));
                    setAdding(false);
                    reload();
                  }}
                />
              </div>
            )}
          </section>

          {suggestions.length > 0 && (
            <section aria-labelledby="ticket-suggests" className="space-y-2.5" data-testid="navigator-ticket-suggestions">
              <Heading id="ticket-suggests">CoderHelm suggests</Heading>
              {suggestions.map((s) => (
                <div key={s.id}>{renderSuggestion(s)}</div>
              ))}
            </section>
          )}

          <section aria-labelledby="ticket-plan" className="space-y-2.5" data-testid="navigator-plan">
            <Heading id="ticket-plan">Plan</Heading>
            {!item.run ? (
              <p className="text-sm text-fg-secondary">
                {item.for_person
                  ? `Better for a person. ${item.for_person}`
                  : waiting.length
                    ? "No plan yet. CoderHelm writes it when it starts, against the code as it is then."
                    : "No plan yet. CoderHelm writes one when it takes the ticket."}
              </p>
            ) : planError ? (
              <p className="text-sm text-fg-secondary">{planError}</p>
            ) : !plan ? (
              <Skeleton className="h-4 w-2/3" />
            ) : !plan.ready ? (
              <p className="text-sm text-fg-secondary">{item.run.state === "awaiting_change" ? "No plan yet. CoderHelm writes it when it starts, against the code as it is then." : "CoderHelm is still writing the plan."}</p>
            ) : (
              <p className="text-sm text-fg-secondary" data-testid="navigator-plan-summary">
                {plan.plan.total} {plan.plan.total === 1 ? "step" : "steps"} in {plan.plan.repos.filter((r) => r.repo).length || 1} {plan.plan.repos.filter((r) => r.repo).length > 1 ? "repos" : "repo"}
                {plan.plan.repos.some((r) => r.repo) ? `: ${plan.plan.repos.filter((r) => r.repo).map((r) => r.repo).join(", ")}` : ""}. {plan.plan.done} done
                {plan.plan.tests.length ? `, ${plan.plan.tests.length} ${plan.plan.tests.length === 1 ? "test step" : "test steps"}` : ""}.
              </p>
            )}
            {item.run && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onOpenPlan(item.run!.id, false)} className={buttonClass("secondary", "md")} data-testid="navigator-open-plan">
                  Open the plan
                </button>
                {plan?.awaiting_ok && (
                  <button type="button" onClick={() => onOpenPlan(item.run!.id, true)} className={buttonClass("ghost", "md")} data-testid="navigator-plan-more">
                    Plan more
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}
