"use client";

// Give the sprint to CoderHelm (lib/give-all.ts): the side panel that lists
// what it will give in Navigator's order, pre-ticked where CoderHelm
// recommends it, each with one line why; and the strip that shows the queue
// while it runs, with Pause and Stop. One button for the whole sprint: each
// ticket keeps its own single Give button in its drawer.

import { useCallback, useEffect, useState } from "react";
import { Drawer } from "@/components/drawer";
import { JiraProofInline, proofNeedOf, type JiraProofNeed } from "@/components/jira-proof";
import { useConfirm } from "@/components/confirm-dialog";
import { WhereChip } from "@/components/local/parts";
import { defaultPlanOn, offersPlanOn, PlanOnChoice, type PlanOn } from "@/components/local/plan-on-choice";
import { useLocalMe } from "@/components/local/where-choice";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, focusRing } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ApiError } from "@/lib/api";
import { giveAllApi, giveLabel, pausedWords, queueOpen, type GiveAllPreview, type GiveQueue } from "@/lib/give-all";
import { Mark } from "../foryou/parts";

export function GiveAllPanel({
  open,
  board,
  sprint,
  onClose,
  onStarted,
}: {
  open: boolean;
  board?: string;
  sprint?: string;
  onClose: () => void;
  onStarted: (q: GiveQueue, message: string) => void;
}) {
  const [preview, setPreview] = useState<GiveAllPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [parallel, setParallel] = useState(1);
  // Where the plans of tickets that go to the person's machine are written.
  const localMe = useLocalMe();
  const [planOn, setPlanOn] = useState<PlanOn>("cloud");
  useEffect(() => setPlanOn(defaultPlanOn(localMe)), [localMe]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    setLoadError(null);
    setError(null);
    setStartNeed(null);
    setParallel(1);
    if (!open) return;
    let live = true;
    giveAllApi.preview(board, sprint).then(
      (p) => {
        if (!live) return;
        setPreview(p);
        setTicked(new Set(p.rows.filter((r) => r.ticked && !r.skip).map((r) => r.key)));
      },
      (e) => live && setLoadError(e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [open, board, sprint]);

  // Not proven: confirmed in place, then the list is read again by itself.
  const [startNeed, setStartNeed] = useState<JiraProofNeed | null>(null);
  const need: JiraProofNeed | null = preview && !preview.linked ? (proofNeedOf(preview.proof) ?? startNeed ?? { error: "Jira hasn't confirmed which account is yours yet. Confirm it once and the sprint is given.", needs: "jira_proof", jira: { state: "not_linked" } }) : startNeed;
  const retryProof = useCallback(async () => {
    try {
      const p = await giveAllApi.preview(board, sprint);
      if (!p.linked) return false;
      setStartNeed(null);
      setError(null);
      setPreview(p);
      setTicked(new Set(p.rows.filter((r) => r.ticked && !r.skip).map((r) => r.key)));
      return true;
    } catch {
      return false;
    }
  }, [board, sprint]);

  const givable = preview?.rows.filter((r) => !r.skip) ?? [];
  const skipped = preview?.rows.filter((r) => r.skip) ?? [];
  const chosen = givable.filter((r) => ticked.has(r.key));
  const first = chosen[0]?.key;
  const offerPlanOn = offersPlanOn(localMe) && chosen.some((r) => r.where === "Your laptop");

  const submit = async () => {
    if (!preview || chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const r = await giveAllApi.start({ board, sprint: preview.sprint.id.startsWith("board-") ? sprint : preview.sprint.id, keys: chosen.map((c) => c.key), parallel, ...(offerPlanOn ? { plan_on: planOn } : {}) });
      onStarted(r.queue, r.message);
    } catch (e) {
      const n = proofNeedOf(e);
      if (n) setStartNeed(n);
      else setError(e instanceof ApiError ? e.message : "Nothing was given. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={
        <span className="flex items-center gap-2">
          <Mark /> Give the sprint to CoderHelm
        </span>
      }
      description="Check the list. Nothing is given until you confirm."
      testId="give-all-panel"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button type="button" onClick={() => void submit()} disabled={busy || chosen.length === 0 || !preview?.linked} data-testid="give-all-confirm" className={buttonClass("primary")}>
            {busy ? "Giving" : giveLabel(chosen.length)}
          </button>
        </div>
      }
    >
      <div className="space-y-6 text-sm">
        {!preview && !loadError && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-48" />
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-14 w-full" />
            ))}
          </div>
        )}
        {loadError && <Problem title="The list couldn't be read">{loadError}</Problem>}
        {need && <JiraProofInline need={need} retry={retryProof} testId="give-all-unlinked" />}
        {preview && (
          <>
            <p className="text-fg-secondary" data-testid="give-all-how">
              {parallel === 1
                ? `CoderHelm takes them in this order, one after the other: each starts when the one before it merges.${first ? ` ${first} starts first.` : ""}`
                : `CoderHelm takes them in this order, two at a time: each starts when the one two places before it merges.`}{" "}
              A ticket that fails is flagged and the next one goes on.
            </p>
            <fieldset>
              <legend className="mb-2 text-section-title text-fg">
                To give <span className="font-normal text-fg-muted">{givable.length ? `${chosen.length} of ${givable.length} ticked` : ""}</span>
              </legend>
              {givable.length === 0 ? (
                <p className="rounded-lg border border-line bg-inset px-3 py-2.5 text-fg-secondary" data-testid="give-all-none">
                  None of this sprint&rsquo;s tickets can be given by you now. Each one below says why.
                </p>
              ) : (
                <ol className="divide-y divide-line rounded-lg border border-line" data-testid="give-all-rows">
                  {givable.map((r) => (
                    <li key={r.key}>
                      <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-hover" data-testid="give-all-row" data-key={r.key} data-recommended={r.recommended}>
                        <input
                          type="checkbox"
                          checked={ticked.has(r.key)}
                          onChange={(e) => {
                            const next = new Set(ticked);
                            if (e.target.checked) next.add(r.key);
                            else next.delete(r.key);
                            setTicked(next);
                          }}
                          className={`mt-1 h-4 w-4 shrink-0 ${focusRing}`}
                          data-testid="give-all-check"
                          aria-describedby={`give-all-why-${r.key}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-numeric text-xs text-fg-muted">{r.place}.</span>
                            <span className="text-data text-fg-muted">{r.key}</span>
                            <span className="min-w-0 font-medium text-fg-strong [overflow-wrap:anywhere]">{r.title}</span>
                          </span>
                          <span id={`give-all-why-${r.key}`} className={`mt-0.5 block text-xs [overflow-wrap:anywhere] ${r.recommended ? "text-good" : "text-fg-muted"}`} data-testid="give-all-reason">
                            {r.recommended ? "Recommended" : "Not recommended"}: {r.reason}
                          </span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                            <WhereChip place={r.where === "Your laptop" ? "local" : "cloud"} label={r.where} testId="give-all-where" />
                            {r.priority && <span>{r.priority} priority</span>}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ol>
              )}
            </fieldset>
            {givable.length > 1 && (
              <fieldset data-testid="give-all-pace">
                <legend className="mb-2 text-section-title text-fg">How many at once</legend>
                <div className="flex flex-wrap gap-2">
                  {[1, 2].filter((n) => n <= (preview.max_parallel || 1)).map((n) => (
                    <label key={n} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${parallel === n ? "border-accent-line bg-accent-soft" : "border-line hover:border-line-emphasis"}`}>
                      <input type="radio" name="give-all-pace" checked={parallel === n} onChange={() => setParallel(n)} className={`h-4 w-4 ${focusRing}`} data-testid={`give-all-pace-${n}`} />
                      <span className="text-fg-strong">{n === 1 ? "One after the other" : "Two at a time"}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {offerPlanOn && localMe && (
              <div data-testid="give-all-plan-on">
                <PlanOnChoice me={localMe} value={planOn} onChange={setPlanOn} />
                <p className="mt-1.5 text-xs text-fg-muted">For the tickets that run on your laptop.</p>
              </div>
            )}
            {skipped.length > 0 && (
              <details className="rounded-lg border border-line" data-testid="give-all-skipped">
                <summary className={`cursor-pointer rounded-lg px-3 py-2.5 text-fg-secondary hover:bg-hover ${focusRing}`}>
                  {skipped.length} {skipped.length === 1 ? "ticket isn’t" : "tickets aren’t"} given, and why
                </summary>
                <ul className="divide-y divide-line border-t border-line">
                  {skipped.map((r) => (
                    <li key={r.key} className="px-3 py-2" data-testid="give-all-skip" data-key={r.key}>
                      <span className="text-data text-fg-muted">{r.key}</span> <span className="text-fg [overflow-wrap:anywhere]">{r.title}</span>
                      <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{r.skip}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <p className="text-xs text-fg-muted" data-testid="give-all-basis">
              Recommended from each ticket&rsquo;s plan and scope, what it touches on the app map, how similar tickets went, and what needs a person. No model was asked ({preview.tokens_used} tokens). You stay the owner of every ticket, and Pause and Stop are on Navigator while it runs.
            </p>
          </>
        )}
        {error && <Problem title="Nothing was given">{error}</Problem>}
      </div>
    </Drawer>
  );
}

/** The queue while it runs: what is done, what runs, what is next, with Pause and Stop. */
export function GiveAllStrip({ queue, board, onChanged, onOpen }: { queue: GiveQueue; board?: string; onChanged: (q: GiveQueue) => void; onOpen: (key: string) => void }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [busy, setBusy] = useState(false);
  const paused = queue.state === "paused";
  const act = async (what: "pause" | "resume" | "stop") => {
    if (what === "stop") {
      const ok = await confirm({
        title: "Stop the queue?",
        message: "Tickets whose turn hasn’t come go back to you. What is running keeps going: give it back from its ticket to stop it.",
        confirmLabel: "Stop the queue",
        cancelLabel: "Keep it",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const r = await giveAllApi.act(what, { sprint: queue.sprint, board });
      onChanged(r.queue);
      toast(r.message);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That couldn’t be done. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const pct = queue.total ? Math.round((queue.done / queue.total) * 100) : 0;
  return (
    <section aria-label="CoderHelm queue" data-testid="give-all-strip" data-state={queue.state} className={`rounded-lg border px-4 py-3 ${paused ? "border-warn-line bg-warn-soft" : "border-line bg-surface"}`}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
        <div className="min-w-0 md:flex-1">
          <p className="flex items-center gap-2 text-sm font-medium text-fg-strong">
            <Mark />
            {paused ? "Queue paused" : "CoderHelm is taking the sprint"}
          </p>
          <p className="mt-1 text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="give-all-words">
            <QueueWords queue={queue} onOpen={onOpen} />
          </p>
          <div className="mt-2 h-1 w-full max-w-md overflow-hidden rounded-full bg-control-hover" role="progressbar" aria-label="Tickets done" aria-valuenow={queue.done} aria-valuemin={0} aria-valuemax={queue.total}>
            <div className="h-full rounded-full bg-done-solid transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-fg-muted [overflow-wrap:anywhere]">
            {paused ? pausedWords(queue) : `Started by ${queue.started_by || "a teammate"}, ${queue.parallel === 1 ? "one after the other" : "two at a time"}.`}
            {queue.failed > 0 && <span className="text-warn-strong" data-testid="give-all-flagged">{` ${queue.failed} flagged: the queue moved on past ${queue.failed === 1 ? "it" : "them"}.`}</span>}
          </p>
        </div>
        {queueOpen(queue) && (
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" disabled={busy} onClick={() => void act(paused ? "resume" : "pause")} className={buttonClass("secondary", "sm")} data-testid={paused ? "give-all-resume" : "give-all-pause"}>
              {paused ? "Resume queue" : "Pause queue"}
            </button>
            <button type="button" disabled={busy} onClick={() => void act("stop")} className={buttonClass("ghost", "sm")} data-testid="give-all-stop">
              Stop queue
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/** "4 of 9 done, running ACME-412, next ACME-415", with the keys opening their tickets. */
function QueueWords({ queue, onOpen }: { queue: GiveQueue; onOpen: (key: string) => void }) {
  const key = (k: string) => (
    <button key={k} type="button" onClick={() => onOpen(k)} className={`rounded text-data underline underline-offset-4 hover:text-fg ${focusRing}`}>
      {k}
    </button>
  );
  const parts: React.ReactNode[] = [`${queue.done} of ${queue.total} done`];
  if (queue.running.length) parts.push(<span key="r">, running {queue.running.flatMap((k, n) => (n ? [" and ", key(k)] : [key(k)]))}</span>);
  if (queue.next) parts.push(<span key="n">, next {key(queue.next)}</span>);
  return <>{parts}</>;
}
