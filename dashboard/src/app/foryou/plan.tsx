"use client";

// A run's real plan, as its planner wrote it (GET /api/foryou/plan): the
// steps per repository with what is done, the files it names and its test
// steps. Two places use it: the plan a "Draft a plan first" run waits on
// (PlanSheet, with Approve and Change), and the step checklist under a run
// CoderHelm is doing for you (PlanSteps).

import { useEffect, useState } from "react";
import { Drawer } from "@/components/drawer";
import { CheckIcon } from "@/components/icons";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { foryouApi, type RunPlan } from "@/lib/foryou";
import { Inline, Mark } from "./parts";

function usePlan(run: string | null) {
  const [plan, setPlan] = useState<RunPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setPlan(null);
    setError(null);
    if (!run) return;
    let live = true;
    foryouApi.plan(run).then(
      (p) => live && setPlan(p),
      (e) => live && setError(e instanceof ApiError && e.status === 404 ? "This run's plan can't be read here yet." : e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [run]);
  return { plan, error };
}

/** The steps, per repository, each ticked when done. */
export function StepList({ plan, compact = false }: { plan: RunPlan["plan"]; compact?: boolean }) {
  return (
    <div className="space-y-3" data-testid="fy-plan-steps">
      {plan.repos.map((r) => (
        <div key={r.repo || "plan"}>
          {r.repo && <p className="text-xs font-semibold text-fg-secondary">{r.repo}</p>}
          <ol className="mt-1 space-y-1">
            {r.steps.map((s, i) => (
              <li key={`${i}-${s.text}`} className="flex gap-2 text-sm" data-testid="fy-plan-step" data-done={s.done ? "" : undefined}>
                <span aria-hidden="true" className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${s.done ? "border-good-line bg-good-soft text-good" : "border-line-emphasis"}`}>
                  {s.done && <CheckIcon />}
                </span>
                <span className={`min-w-0 [overflow-wrap:anywhere] ${s.done ? "text-fg-muted" : "text-fg"}`}>
                  <span className="sr-only">{s.done ? "Done: " : "To do: "}</span>
                  <Inline text={s.text} />
                  {s.test && !compact && <span className="ml-1.5 rounded border border-line-strong px-1 text-xs text-fg-muted">test</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

/** Under a run at work: "Steps 3 of 7", opened to the checklist. */
export function PlanSteps({ run }: { run: string }) {
  const [open, setOpen] = useState(false);
  const { plan, error } = usePlan(open ? run : null);
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`${linkButton} text-xs`} data-testid="fy-steps-toggle">
        {open ? "Hide the plan's steps" : "Show the plan's steps"}
      </button>
      {open && (
        <div className="mt-2 rounded-lg border border-line bg-surface p-3" data-testid="fy-steps">
          {!plan && !error && <Skeleton className="h-4 w-2/3" />}
          {error && <p className="text-sm text-fg-muted">{error}</p>}
          {plan && !plan.ready && <p className="text-sm text-fg-muted">CoderHelm is still writing the plan. Its steps show here once it is saved.</p>}
          {plan?.ready && (
            <>
              <p className="mb-2 text-xs text-fg-muted" data-testid="fy-steps-count">
                {plan.plan.done} of {plan.plan.total} steps done
              </p>
              <StepList plan={plan.plan} compact />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The plan a run waits on: read it, then approve it or say what to change. */
export function PlanSheet({ run, onClose, onAnswered, startChanging = false }: { run: string | null; onClose: () => void; onAnswered: (approved: boolean) => void; /** Opens with "Change the plan" already open (Navigator's Plan more). */ startChanging?: boolean }) {
  const { plan, error } = usePlan(run);
  const [changing, setChanging] = useState(false);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  useEffect(() => {
    setChanging(startChanging);
    setWords("");
    setSendError(null);
  }, [run, startChanging]);

  const send = async (approve: boolean) => {
    if (!run || !plan?.awaiting_ok) return;
    setBusy(true);
    setSendError(null);
    try {
      const answer = approve ? plan.awaiting_ok.approve : `${plan.awaiting_ok.change}: ${words.trim()}`;
      await api.answerRun(run, [{ question_id: plan.awaiting_ok.question_id, answer }]);
      onAnswered(approve);
    } catch (e) {
      setSendError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const waits = !!plan?.awaiting_ok;
  return (
    <Drawer
      open={!!run}
      onOpenChange={(o) => !o && onClose()}
      title={
        <span className="flex items-center gap-2">
          <Mark /> {waits ? "The plan, for your OK" : "The plan"}
        </span>
      }
      description={plan?.ticket ? `${plan.ticket} · written by CoderHelm's planner, before any code` : "Written by CoderHelm's planner, before any code"}
      testId="fy-plan-sheet"
      footer={
        waits ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <button type="button" onClick={() => setChanging((c) => !c)} className={buttonClass("ghost")} aria-expanded={changing} data-testid="fy-plan-change">
              Change the plan
            </button>
            {changing ? (
              <button type="button" onClick={() => void send(false)} disabled={busy || !words.trim()} className={buttonClass("secondary")} data-testid="fy-plan-send-change">
                {busy ? "Sending…" : "Send the change"}
              </button>
            ) : (
              <button type="button" onClick={() => void send(true)} disabled={busy} className={`${buttonClass("secondary")} gap-1.5 border-accent-line text-accent`} data-testid="fy-plan-approve">
                <Mark className="h-4 w-4" />
                {busy ? "Starting…" : "Approve and start coding"}
              </button>
            )}
          </div>
        ) : (
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={buttonClass("ghost")}>
              Close
            </button>
          </div>
        )
      }
    >
      <div className="space-y-5 text-sm">
        {!plan && !error && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}
        {error && <Problem title="The plan couldn't be read">{error}</Problem>}
        {plan && !plan.ready && <p className="text-fg-secondary">CoderHelm is still writing the plan. It shows here once it is saved.</p>}
        {plan?.ready && (
          <>
            <div>
              <h3 className="text-section-title text-fg">
                Steps <span className="font-normal normal-case text-fg-muted">({plan.plan.total})</span>
              </h3>
              <div className="mt-2">
                <StepList plan={plan.plan} />
              </div>
            </div>
            <div>
              <h3 className="text-section-title text-fg">Repositories</h3>
              <p className="mt-1 flex flex-wrap gap-2" data-testid="fy-plan-repos">
                {plan.plan.repos.filter((r) => r.repo).map((r) => (
                  <span key={r.repo} className="rounded-full border border-line-strong px-2 py-0.5 text-fg">
                    {r.repo}
                  </span>
                ))}
              </p>
            </div>
            {plan.plan.files.length > 0 && (
              <div>
                <h3 className="text-section-title text-fg">Files it names</h3>
                <ul className="mt-1 space-y-0.5 font-mono text-xs text-fg-secondary" data-testid="fy-plan-files">
                  {plan.plan.files.map((f) => (
                    <li key={f} className="[overflow-wrap:anywhere]">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h3 className="text-section-title text-fg">Tests</h3>
              {plan.plan.tests.length ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-fg-secondary" data-testid="fy-plan-tests">
                  {plan.plan.tests.map((t) => (
                    <li key={t} className="[overflow-wrap:anywhere]">
                      <Inline text={t} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-fg-muted">No step writes or runs tests.</p>
              )}
            </div>
            {changing && (
              <label className="block">
                <span className="text-fg">What should change?</span>
                <textarea
                  value={words}
                  onChange={(e) => setWords(e.target.value)}
                  rows={4}
                  className={`mt-1 w-full rounded-lg border border-line-strong bg-inset px-3 py-2 text-fg-strong ${focusRing}`}
                  data-testid="fy-plan-change-words"
                />
                <span className="mt-1 block text-xs text-fg-muted">CoderHelm plans again with this and asks for your OK again.</span>
              </label>
            )}
          </>
        )}
        {sendError && <Problem title="It wasn't sent">{sendError}</Problem>}
      </div>
    </Drawer>
  );
}
