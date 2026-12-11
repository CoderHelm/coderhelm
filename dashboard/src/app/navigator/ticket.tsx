"use client";

// One ticket, beside the board (/navigator?item=KEY): where it is, the order
// rules it is in (with their evidence), what CoderHelm suggests for it, its
// plan, and giving it to CoderHelm or taking it back. The address holds the
// ticket, so it can be shared, and Back closes it.

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Drawer } from "@/components/drawer";
import { XIcon } from "@/components/icons";
import { InlineCode } from "@/components/inline-code";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { foryouApi, type RunPlan } from "@/lib/foryou";
import { rulePhrase, sourceWords, stageInfo, waitingOn, type CourseData, type CourseItem, type CourseSuggestion, type Rule } from "@/lib/navigator";
import { AssigneeChip, Chip, EvidenceLines } from "./parts";
import { RuleForm } from "./rule-form";

const STEPS = ["Planned", "Building", "In review", "Merged", "Deployed"] as const;

/** How far along the five steps a ticket is: the steps done, and what the current one is called. */
function progress(it: CourseItem): { done: number; current: string | null } | null {
  const waiting = !!waitingOn(it);
  switch (it.stage) {
    case "to_plan":
      return { done: 0, current: null };
    case "ready":
      return { done: 1, current: waiting ? "Waiting" : "Ready" };
    case "building":
      return { done: 1, current: null };
    case "in_review":
      return { done: 2, current: null };
    case "merged":
      return { done: 3, current: null };
    case "deployed":
      return { done: 5, current: null };
    default:
      return null;
  }
}

function WhereItIs({ item, data }: { item: CourseItem; data: CourseData }) {
  const p = progress(item);
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  const unmet = item.waits_on.filter((w) => !w.met);
  return (
    <section aria-labelledby="ticket-where" className="space-y-3" data-testid="navigator-where">
      <h3 id="ticket-where" className="text-xs font-medium text-fg-muted">
        Where it is
      </h3>
      {p ? (
        <ol className="grid grid-cols-5 gap-1.5" data-testid="navigator-stepper">
          {STEPS.map((label, i) => {
            const state = i < p.done ? "done" : i === p.done ? "current" : "upcoming";
            const waiting = state === "current" && p.current === "Waiting";
            const shown = state === "current" && p.current ? p.current : label;
            return (
              <li key={label} aria-current={state === "current" ? "step" : undefined} data-state={state} className="flex min-w-0 flex-col gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-1 rounded-sm ${
                    state === "done" ? "bg-good-solid" : waiting ? "border-t-4 border-dotted border-warn-solid" : state === "current" ? "bg-warn-solid" : "bg-control-hover"
                  }`}
                />
                <span className={`truncate text-xs ${state === "current" ? "font-medium text-warn-strong" : state === "done" ? "text-fg-secondary" : "text-fg-muted"}`}>
                  {shown}
                  <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (now)" : " (not yet)"}</span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-fg-secondary">Done in Jira without a code change.</p>
      )}
      <p className="text-sm text-fg-secondary" data-testid="navigator-statusline">
        {item.status_line}
      </p>
      {unmet.map((w) => {
        const rule = data.rules.find((r) => r.id === w.rule_id);
        const object = rule?.object_key ? byKey.get(rule.object_key) : undefined;
        return (
          <p key={w.rule_id} className="text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="navigator-waiting">
            <b className="font-medium text-fg-strong">{w.text}.</b>
            {object && (
              <>
                {" "}
                {object.key}: {object.status_line}
              </>
            )}
          </p>
        );
      })}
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
          · {[item.pr.state, item.pr.review, item.pr.checks].filter(Boolean).join(" · ")}
        </p>
      )}
      {item.deploy && Object.keys(item.deploy).length > 0 && (
        <p className="text-sm text-fg-secondary" data-testid="navigator-deploy">
          {Object.entries(item.deploy)
            .map(([env, state]) => `${env}: ${state}`)
            .join(" · ")}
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
            {wait.met ? "Met" : object && rule.subject_key === self ? `Waiting: ${object.key}, ${object.status_line}` : "Not met yet"}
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
  onGive: (key: string) => void;
  onGaveBack: (message: string) => void;
}) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const item = data?.items.find((i) => i.key === itemKey) ?? null;
  const { plan, error: planError } = usePlanSummary(open ? (item?.run?.id ?? null) : null);
  const [removeFailed, setRemoveFailed] = useState<string | null>(null);
  const [backing, setBacking] = useState(false);
  const [backMissing, setBackMissing] = useState(false);

  useEffect(() => {
    setRemoveFailed(null);
    // The drawer stays mounted between tickets: one ticket's missing give-back
    // (a 404 may only mean that ticket is gone) says nothing about the next.
    setBackMissing(false);
  }, [itemKey]);

  const mine = data?.rules.filter((r) => r.subject_key === itemKey) ?? [];
  const onMe = data?.rules.filter((r) => r.object_key === itemKey && r.subject_key !== itemKey) ?? [];
  const suggestions = data?.suggestions.filter((s) => s.keys.includes(itemKey)) ?? [];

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
    const ok = await confirm({
      title: `Give ${item.key} back?`,
      message: `CoderHelm stops working on ${item.key} and it goes back to its owner.`,
      confirmLabel: "Give it back",
    });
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

  const ownedByCoderHelm = item?.assignee.kind === "coderhelm";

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
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stageInfo(item.stage)?.dot ?? "bg-neutral-solid"}`} />
              {stageInfo(item.stage)?.label ?? item.stage}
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
      footer={
        item ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-xs text-fg-muted">Rules save as you change them</span>
            {ownedByCoderHelm ? (
              !backMissing && (
                <button type="button" onClick={() => void giveBack()} disabled={backing} className={buttonClass("secondary", "md")} data-testid="navigator-give-back">
                  Give back to a person
                </button>
              )
            ) : (
              item.stage !== "deployed" &&
              item.stage !== "done" && (
                <button type="button" onClick={() => onGive(item.key)} className={buttonClass("secondary", "md")} data-testid="navigator-give">
                  Give to CoderHelm
                </button>
              )
            )}
          </div>
        ) : undefined
      }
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
          <WhereItIs item={item} data={data} />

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
            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="mb-2.5 text-xs font-medium text-fg-secondary">Add a rule</p>
              <RuleForm
                items={data.items}
                rules={data.rules}
                subject={itemKey}
                onAdded={(rule) => {
                  onRules((rules) => (rules.some((x) => x.id === rule.id) ? rules : [...rules, rule]));
                  toast(rule.jira && !rule.jira.written ? `Rule added. ${rule.jira.note || "Not written to Jira (no permission)"}.` : "Rule added");
                  reload();
                }}
              />
            </div>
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
              <p className="text-sm text-fg-secondary">{item.for_person ? `Better for a person. ${item.for_person}` : "No plan yet. CoderHelm writes one when it takes the ticket."}</p>
            ) : planError ? (
              <p className="text-sm text-fg-secondary">{planError}</p>
            ) : !plan ? (
              <Skeleton className="h-4 w-2/3" />
            ) : !plan.ready ? (
              <p className="text-sm text-fg-secondary">CoderHelm is still writing the plan.</p>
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
