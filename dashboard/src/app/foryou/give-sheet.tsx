"use client";

// Give to CoderHelm: the preview first, then the start. One ticket (with its
// details and how CoderHelm would do it, made only on request; with the
// plan its newest run wrote, step by step, or what happens: with "Pause
// after the plan" the run plans only and waits for an OK) or several at
// once from the summary line (a checked list). Nothing starts until the
// person confirms.
//
// One ticket asks when CoderHelm should start: now, or after another ticket
// merges (or is in staging or production). What its order already says, or
// what CoderHelm suggests, is picked first, with why in one line. The rule
// and the give are one action (lib/start.ts), also on an older server.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Drawer } from "@/components/drawer";
import { JiraProofInline, proofNeedOf, rememberGive, type JiraProofNeed } from "@/components/jira-proof";
import { CheckIcon, LockIcon } from "@/components/icons";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, focusRing } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { foryouApi, type GivePreview, type Ticket } from "@/lib/foryou";
import { settle, type CourseData } from "@/lib/navigator";
import { afterWords, giveTicket, holdsIn, holdsOf, holdsWords, metWords, sameAs, suggestedStart, takesStart, unseenDeploy, waitingFor, waitWords, type Hold, type Start } from "@/lib/start";
import { StartPicker, type After } from "../navigator/start-picker";
import { TicketDetailsSections } from "../navigator/ticket-details";
import { FitBadge, Mark } from "./parts";
import { StepList } from "./plan";
import { defaultWhere, useLocalMe, WhereChoice, type WhereTo } from "@/components/local/where-choice";
import { defaultPlanOn, offersPlanOn, PlanOnChoice, type PlanOn } from "@/components/local/plan-on-choice";

export type GiveTarget = {
  keys: string[];
  planFirst: boolean;
  /** Start after this ticket, picked where the sheet was opened. */
  after?: After | null;
  /** The Navigator board and sprint the tickets are on (the team's own when not said). */
  board?: string;
  sprint?: string;
};

type Choice = "now" | "after" | "keep";

export function GiveSheet({
  target,
  tickets,
  onClose,
  onGiven,
}: {
  target: GiveTarget | null;
  tickets: Ticket[];
  onClose: () => void;
  /** `message` is the whole sentence to show: it already says what happens with a plan first. */
  onGiven: (keys: string[], planFirst: boolean, message: string) => void;
}) {
  const one = target && target.keys.length === 1 ? target.keys[0] : null;
  const [preview, setPreview] = useState<GivePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The give needs the person's Jira account confirmed: shown in place.
  const [proofNeed, setProofNeed] = useState<JiraProofNeed | null>(null);
  const [course, setCourse] = useState<CourseData | null>(null);
  const [courseRead, setCourseRead] = useState(false);
  const [planFirst, setPlanFirst] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [choice, setChoice] = useState<Choice | null>(null);
  const [after, setAfter] = useState<After>({ ticket: "", condition: "merged" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decided = useRef(false);
  // Local runs: where a given ticket runs (only while the team's flag is on).
  const localMe = useLocalMe();
  const [where, setWhere] = useState<WhereTo>("cloud");
  useEffect(() => setWhere(defaultWhere(localMe)), [localMe, target]);
  const offerWhere = !!localMe && localMe.team.policy_on;
  // Where its plan is written, when the run goes to the person's machine.
  const [planOn, setPlanOn] = useState<PlanOn>("cloud");
  useEffect(() => setPlanOn(defaultPlanOn(localMe)), [localMe, target]);
  const offerPlanOn = offerWhere && where === "local" && offersPlanOn(localMe);

  useEffect(() => {
    setPreview(null);
    setLoadError(null);
    setProofNeed(null);
    setError(null);
    setCourse(null);
    setCourseRead(false);
    setChoice(null);
    decided.current = false;
    setPlanFirst(target?.planFirst ?? false);
    setChecked(new Set(target?.keys ?? []));
    if (!target) return;
    let live = true;
    // Every ticket of the sprint, not only the viewer's: the one to wait for is often someone else's.
    api.course(target.board || undefined, target.sprint || undefined, "everyone").then(
      (d) => live && setCourse(settle(d)),
      () => {},
    ).finally(() => live && setCourseRead(true));
    if (one) {
      foryouApi.givePreview(one).then(
        (p) => {
          if (!live) return;
          setPreview(p);
          if (!target.planFirst) setPlanFirst(p.plan_first_default && p.fit.band !== "good");
        },
        (e) => {
          if (!live) return;
          const need = proofNeedOf(e);
          if (need) setProofNeed(need);
          else setLoadError(e instanceof ApiError ? e.message : String(e));
        },
      );
    }
    return () => {
      live = false;
    };
  }, [one, target]);

  // Asks again once Jira may have confirmed the person: the preview shows when it has.
  const retryProof = useCallback(async () => {
    const key = one ?? target?.keys[0];
    if (!key || !target) return true;
    try {
      const p = await foryouApi.givePreview(key);
      setProofNeed(null);
      setError(null);
      if (one) {
        setPreview(p);
        if (!target.planFirst) setPlanFirst(p.plan_first_default && p.fit.band !== "good");
      }
      return true;
    } catch (e) {
      const need = proofNeedOf(e);
      if (need) {
        setProofNeed(need);
        return false;
      }
      setProofNeed(null);
      setLoadError(e instanceof ApiError ? e.message : String(e));
      return true;
    }
  }, [one, target]);

  const item = one ? course?.items.find((i) => i.key === one) : undefined;
  const holds: Hold[] = (preview && takesStart(preview) ? holdsIn(preview) : null) ?? (item ? holdsOf(item) : []);
  const suggestion = one && course ? suggestedStart(course.suggestions, course.rules, one) : null;
  const ready = !!one && !!preview && courseRead;

  // What is picked first: what was asked for, what the order already says, then what CoderHelm suggests.
  useEffect(() => {
    if (!ready || decided.current) return;
    decided.current = true;
    if (target?.after) {
      setAfter(target.after);
      setChoice("after");
    } else if (holds.length === 1 && holds[0].ticket) {
      setAfter({ ticket: holds[0].ticket, condition: holds[0].condition });
      setChoice("after");
    } else if (holds.length > 0) {
      setChoice("keep");
    } else if (suggestion) {
      setAfter({ ticket: suggestion.ticket, condition: suggestion.condition });
      setChoice("after");
    } else {
      setChoice("now");
    }
  }, [ready, target, holds, suggestion]);

  const start: Start = choice === "after" ? { kind: "after", ...after } : choice === "keep" ? { kind: "keep" } : { kind: "now" };
  const other = course?.items.find((i) => i.key === after.ticket);
  const met = choice === "after" && after.ticket ? metWords(other, after.condition) : null;
  const unseen = choice === "after" && after.ticket ? unseenDeploy(other, after.condition) : null;
  const fromOrder = choice === "after" && sameAs(start, holds);
  const fromSuggestion = choice === "after" && !fromOrder && !!suggestion && suggestion.ticket === after.ticket && suggestion.condition === after.condition;
  const canAfter = !!course && course.items.some((i) => i.key !== one);

  const submit = async () => {
    const keys = one ? [one] : [...checked];
    if (!keys.length || (one && (!choice || (choice === "after" && !after.ticket)))) return;
    setBusy(true);
    setError(null);
    try {
      let message = "";
      let waiting = 0;
      for (const k of keys) {
        const it = course?.items.find((i) => i.key === k);
        const r = await giveTicket(k, planFirst, one ? start : { kind: "keep" }, {
          atOnce: one ? takesStart(preview) : false,
          holds: k === one ? holds : it ? holdsOf(it) : [],
          rules: course?.rules ?? [],
          where: offerWhere ? where : undefined,
          planOn: offerPlanOn ? planOn : undefined,
        });
        if (r.state === "waiting") waiting += 1;
        message = r.message;
      }
      if (keys.length > 1) {
        message = `CoderHelm picked up ${keys.length} tickets. You stay the owner of each.${waiting ? ` ${waiting === 1 ? "One waits" : `${waiting} wait`} for the order first, then ${waiting === 1 ? "starts" : "start"} by itself.` : ""}`;
      }
      if (planFirst && !/your OK/.test(message)) message = `${message} It writes the plan first and waits for your OK.`;
      onGiven(keys, planFirst, message);
    } catch (e) {
      const need = proofNeedOf(e);
      if (need) setProofNeed(need);
      else setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmLabel = (() => {
    if (busy) return "Giving…";
    if (!one) return "Give the checked tickets";
    if (choice === "after" && after.ticket && !met) return `Give it, ${planFirst ? "plan" : "start"} after ${afterWords(after.ticket, after.condition)}`;
    if (choice === "keep" && holds.length) return `Give it, ${planFirst ? "plan" : "start"} after ${holdsWords(holds)}`;
    if (choice === "after" && met) return "Give it, start now";
    return planFirst ? "Draft the plan" : "Give to CoderHelm";
  })();

  // What happens, in plain words, said where the person decides.
  const says: ReactNode = (() => {
    if (!one || !choice) return null;
    const plan = planFirst ? "plans it by itself (against the code as it is then) and asks for your OK before it codes" : "starts by itself";
    if (choice === "now") {
      const drop = holds.length ? ` Its order said to wait for ${waitingFor(holds)}: that is removed.` : "";
      return `CoderHelm ${planFirst ? "writes the plan now and asks for your OK before it codes" : "starts as soon as you confirm"}.${drop}`;
    }
    if (choice === "keep") return `CoderHelm waits for ${waitingFor(holds)}, then ${plan}. Nothing needs doing then.${holds.some((h) => h.unknown) ? ` It can’t tell yet: ${holds.find((h) => h.unknown)?.unknown}.` : ""}`;
    if (!after.ticket) return "Pick the ticket CoderHelm waits for.";
    if (met) return `${met}, so CoderHelm ${planFirst ? "writes the plan now" : "starts now"}.`;
    const replaced = holds.length && !fromOrder ? ` This replaces waiting for ${waitingFor(holds)}.` : "";
    return `CoderHelm waits for ${waitWords(after.ticket, after.condition)}, then ${plan}. Nothing needs doing then: you can start it sooner or change this from the ticket.${replaced}`;
  })();

  const title = one ? "Give to CoderHelm" : `Give ${target?.keys.length ?? 0} tickets to CoderHelm`;
  const ticket = one ? tickets.find((t) => t.key === one) : null;
  return (
    <Drawer
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={
        <span className="flex items-center gap-2">
          <Mark /> {title}
        </span>
      }
      description={one ? `${one} · ${ticket?.title ?? item?.title ?? preview?.title ?? ""}` : "Check the list. Nothing starts until you confirm."}
      testId="fy-give-sheet"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || (!one && checked.size === 0) || (!!one && (!choice || (choice === "after" && !after.ticket)))}
            data-testid="fy-give-confirm"
            className={`${buttonClass("primary")} gap-1.5`}
          >
            {confirmLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-6 text-sm">
        {one && !preview && !loadError && !proofNeed && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}
        {loadError && <Problem title="The preview couldn't be read">{loadError}</Problem>}
        {proofNeed && !preview && <JiraProofInline need={proofNeed} retry={retryProof} onLeave={() => target && rememberGive(target)} testId="give-proof" />}
        {one && preview && (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <FitBadge ticket={preview.key} fit={preview.fit} />
              {preview.points != null && <span className="rounded border border-line-strong px-1.5 text-xs text-fg-secondary">{preview.points} pt</span>}
              <span className="text-fg-muted">Nothing starts until you confirm</span>
            </p>
            <TicketDetailsSections ticketKey={one} open={!!target} givable />
            <fieldset className="space-y-2" data-testid="fy-start">
              <legend className="mb-2 text-section-title text-fg">When should CoderHelm start?</legend>
              {!ready || !choice ? (
                <div className="space-y-2" aria-busy="true">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : (
                <>
                  <StartOption name={`start-${one}`} value="now" choice={choice} onPick={setChoice} title="Now" testId="fy-start-now">
                    {holds.length ? `Without waiting for ${waitingFor(holds)}.` : "As soon as you confirm."}
                  </StartOption>
                  <StartOption name={`start-${one}`} value="after" choice={choice} onPick={setChoice} title="After another ticket" testId="fy-start-after" disabled={!canAfter}>
                    {canAfter ? "When it merges, or is in staging or production. CoderHelm waits and starts by itself." : "The sprint’s tickets couldn’t be read, so there is nothing to pick here now."}
                  </StartOption>
                  {choice === "after" && course && (
                    <div className="ml-8 space-y-2 max-sm:ml-0">
                      <StartPicker subject={one} items={course.items} rules={course.rules} value={after} onChange={setAfter} testId="fy-start-picker" />
                      {(fromOrder || fromSuggestion) && (
                        <p className="text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="fy-start-why">
                          {fromOrder ? "Its order already says so." : `CoderHelm suggests it: ${suggestion?.s.why}`}
                        </p>
                      )}
                    </div>
                  )}
                  {holds.length > 1 || (holds.length === 1 && !holds[0].ticket) ? (
                    <StartOption name={`start-${one}`} value="keep" choice={choice} onPick={setChoice} title="As its order says" testId="fy-start-keep">
                      {`After ${holdsWords(holds)}.`}
                    </StartOption>
                  ) : null}
                  <p role="status" className="rounded-lg border border-line bg-inset px-3 py-2.5 text-fg-secondary [overflow-wrap:anywhere]" data-testid="fy-start-says">
                    {says}
                    {unseen && !met && <span className="mt-1 block text-warn">CoderHelm can’t see that repository’s deploys ({unseen}), so it waits until they can be read.</span>}
                  </p>
                </>
              )}
            </fieldset>
            {offerWhere && localMe && <WhereChoice me={localMe} value={where} onChange={setWhere} repo={preview.repos[0]} />}
            {offerPlanOn && localMe && <PlanOnChoice me={localMe} value={planOn} onChange={setPlanOn} />}
            <div>
              <h3 className="text-section-title text-fg">Plan preview</h3>
              <p className="mt-1 text-fg-secondary" data-testid="fy-plan-text">
                {preview.plan.text}
              </p>
              {preview.plan.available && preview.plan.view && (
                <div className="mt-2 rounded-lg border border-line bg-surface p-3" data-testid="fy-give-plan">
                  <StepList plan={preview.plan.view} />
                  {preview.plan.view.tests.length > 0 && <p className="mt-2 text-xs text-fg-muted">Tests: {preview.plan.view.tests.join("; ")}</p>}
                </div>
              )}
              {preview.criteria.length > 0 && (
                <>
                  <p className="mt-2 text-fg-muted">What the ticket asks for:</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-fg">
                    {preview.criteria.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
            <div>
              <h3 className="text-section-title text-fg">Repositories it will touch</h3>
              {preview.repos.length ? (
                <p className="mt-1 flex flex-wrap gap-2">
                  {preview.repos.map((r) => (
                    <span key={r} className="rounded-full border border-line-strong px-2 py-0.5 text-fg">
                      {r}
                    </span>
                  ))}
                </p>
              ) : (
                <p className="mt-1 text-fg-secondary">Not known yet: CoderHelm picks it from the ticket and the code first.</p>
              )}
              {preview.files.length > 0 && <p className="mt-1 text-fg-muted [overflow-wrap:anywhere]">{preview.files.join(", ")}</p>}
            </div>
            {preview.fit.why.length > 0 && (
              <div>
                <h3 className="text-section-title text-fg">What it has</h3>
                <ul className="mt-1 space-y-1">
                  {preview.fit.why.map((w) => (
                    <li key={w} className="flex gap-2 text-fg">
                      <span aria-hidden="true" className="mt-0.5 text-good">
                        <CheckIcon />
                      </span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {!one && target && (
          <fieldset>
            <legend className="sr-only">Tickets to give</legend>
            <div className="divide-y divide-line rounded-lg border border-line">
              {target.keys.map((k) => {
                const t = tickets.find((x) => x.key === k);
                const it = course?.items.find((i) => i.key === k);
                const hs = it ? holdsOf(it) : [];
                return (
                  <label key={k} className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked.has(k)}
                      onChange={(e) => {
                        const next = new Set(checked);
                        if (e.target.checked) next.add(k);
                        else next.delete(k);
                        setChecked(next);
                      }}
                      className={`mt-1 h-4 w-4 ${focusRing}`}
                      data-testid="fy-batch-check"
                    />
                    <span className="min-w-0">
                      <span className="text-fg-muted">{k}</span> <span className="text-fg-strong">{t?.title ?? it?.title}</span>
                      <br />
                      <span className="text-xs text-fg-muted">{[t?.points != null ? `${t.points} pt` : "", ...(t?.repos ?? [])].filter(Boolean).join(" · ")}</span>
                      {hs.length > 0 && (
                        <span className="block text-xs text-warn [overflow-wrap:anywhere]" data-testid="fy-batch-waits">
                          Waits for {waitingFor(hs)} first, as its order says, then starts by itself.
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {target && (
          <div className="flex gap-3 rounded-lg border border-accent-line bg-accent-soft p-3">
            <span aria-hidden="true" className="mt-0.5 text-fg-secondary">
              <LockIcon />
            </span>
            <p className="text-fg-secondary">
              <b className="text-fg-strong">You stay the owner. CoderHelm is the delegate.</b> The ticket stays assigned to you in Jira. CoderHelm opens one pull request on its own branch, and someone other than you approves it. You can stop it at any time.
            </p>
          </div>
        )}
        {target && (
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={planFirst} onChange={(e) => setPlanFirst(e.target.checked)} className={`mt-0.5 h-4 w-4 ${focusRing}`} data-testid="fy-plan-first-check" />
            <span className="text-fg">Pause after the plan and wait for my OK before coding</span>
          </label>
        )}
        {error && <Problem title="It didn't start">{error}</Problem>}
      </div>
    </Drawer>
  );
}

function StartOption({ name, value, choice, onPick, title, children, testId, disabled = false }: { name: string; value: Choice; choice: Choice; onPick: (c: Choice) => void; title: string; children: ReactNode; testId: string; disabled?: boolean }) {
  const on = choice === value;
  return (
    <label className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${on ? "border-accent-line bg-accent-soft" : "border-line"} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-line-emphasis"}`}>
      <input type="radio" name={name} value={value} checked={on} disabled={disabled} onChange={() => onPick(value)} className={`mt-1 h-4 w-4 ${focusRing}`} data-testid={testId} />
      <span className="min-w-0">
        <span className="block font-medium text-fg-strong">{title}</span>
        <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{children}</span>
      </span>
    </label>
  );
}
