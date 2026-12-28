"use client";

// The run page for a run that runs (or could have run) on its assignee's
// own machine. The words come from lib/local-run-view.ts; this draws them:
// the outcome with at most two actions, who does each part where, the live
// checklist with its one pulsing dot, what happened (each line saying where),
// and the side panels: Where it runs, What this run can reach, Why run it
// locally. A CI fix round adds its reproduction and the machine's evidence
// (components/local/evidence.tsx).

import { usedLines, worksIn, yourFiles } from "@/lib/projects";
import { useKept } from "@/lib/kept";
import { runHref } from "@/lib/links";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Callout } from "@/components/callout";
import {
  BanIcon, BookIcon, CheckIcon, CloudIcon, DatabaseIcon, GraphIcon, KeyIcon, LaptopIcon, LockIcon, LogsIcon,
  MapIcon, MergeIcon, PauseIcon, PlanIcon, ShieldIcon, ThumbsDownIcon, ThumbsUpIcon, UndoIcon, WarningIcon, XIcon, AlertCircleIcon, ClockIcon,
} from "@/components/icons";
import { CopyLine, Ico, MachinePill, Pill, WhereChip } from "@/components/local/parts";
import { ServicesPanel } from "@/components/local/services-panel";
import { LocalReviewPanel, SideFromSetup } from "@/components/local/own-setup-run";
import { CannotPanel, DiffersTable, EvidencePanels, ReproProgress } from "@/components/local/evidence";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { buttonClass, focusRing } from "@/components/ui";
import { localApi, type FollowAction, type FollowView, type Me, type Placement, type RunLocal, type Where } from "@/lib/local-runs";
import { detailFrom, machineInText, machineLabel, teamLineOf, localRunView, offWords, setPronouns, quietOutcome, stripOf, type Action, type LocalRunDetail, type LocalRunView, type OutcomeTone, type RunFacts, type Stage, type Strip } from "@/lib/local-run-view";
import { SideDeviations } from "@/components/local/deviations";
import { RunAsks } from "@/components/local/run-asks";

const POLL_MS = 5000;
/** Links to the pull request, not buttons. */
const NEEDS_PR = new Set<Action["id"]>(["open_pr", "see_review", "read_revert", "see_commit"]);

/**
 * The local side of a run (null when local runs don't touch it) and where it
 * codes (null on a server that doesn't say). One request answers both.
 */
export function useLocalRun(runId: string, facts: RunFacts | null, active: boolean) {
  const [local, setLocal] = useKept<RunLocal | null>(`run-local-answer:${runId}`, null);
  const [team, setTeam] = useKept<{ line: string; why: string | null } | null>(`run-team:${runId}`, null);
  const [placement, setPlacement] = useKept<Placement | null>(`run-place:${runId}`, null);
  // Kept beside the answer: without the machine's own state, the page would open on another one for a moment.
  const [me, setMe] = useKept<Me | null>(`run-local-me:${runId}`, null);
  const meRead = useRef("");
  // Whether the first look came back, whatever it said: the page waits for it
  // (shortly) so its top is drawn once.
  const [answered, setAnswered] = useState(false);
  // The first look goes out beside the run's own read, not after it.
  const early = useRef<{ id: string; answer: ReturnType<typeof localApi.answer>; me: Promise<Me | null> } | null>(null);
  useEffect(() => {
    if (!runId) return;
    const answer = localApi.answer(runId);
    // Read below; a failure there keeps what is on screen.
    answer.catch(() => {});
    early.current = { id: runId, answer, me: localApi.me().catch(() => null) };
  }, [runId]);
  const key = facts ? `${facts.status}|${facts.tasks.length}|${facts.pr?.number ?? ""}|${facts.current_pass ?? ""}|${facts.plan_where?.on ?? ""}|${facts.plan_where?.state ?? ""}` : "";

  // Two looks can cross: one that went out earlier never replaces a later one.
  const looks = useRef({ sent: 0, shown: 0 });
  const load = useCallback(async () => {
    if (!facts || !runId) return;
    const look = ++looks.current.sent;
    const first = early.current?.id === runId ? early.current : null;
    early.current = null;
    try {
      const [a, m] = await Promise.all([first?.answer ?? localApi.answer(runId), meRead.current === runId ? null : (first?.me ?? localApi.me().catch(() => null))]);
      if (m) {
        meRead.current = runId;
        setMe(m);
      }
      if (look < looks.current.shown) return;
      looks.current.shown = look;
      setLocal(a?.local ?? null);
      setPlacement(a?.placement ?? null);
      setTeam(a?.local ? teamLineOf(a.local) : null);
    } catch {
      // Keep what is on screen; the next look may work.
    } finally {
      setAnswered(true);
    }
    // `facts` is read through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, key]);

  // Always with the run as last read: its pull request can arrive after this answer.
  const detail = useMemo(() => (local && facts ? detailFrom(local, facts, me) : null), [local, facts, me]);

  useEffect(() => {
    void load();
  }, [load]);
  // Not on `detail` itself: it is new with every read of the run, and would start the wait over each time.
  const follows = !!detail;
  useEffect(() => {
    // A run still planning is read again too: where it codes can change
    // before the hand-off (a machine wakes, a repo is picked).
    if ((!follows && placement?.stage !== "after_plan" && placement?.stage !== "reading") || !active) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [follows, placement?.stage, active, load]);

  return { detail, placement, me, reload: load, team, answered };
}

/** "Team work: Security fix for ..., routed by Alex Kim", and why it runs in the cloud when it does. */
export function TeamWorkLine({ team }: { team: { line: string; why: string | null } }) {
  return (
    <div className="mt-3 flex min-w-0 items-start gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm" data-testid="run-team-work">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-fg-muted"><Ico><LaptopIcon /></Ico></span>
      <div className="min-w-0">
        <p className="font-medium text-fg [overflow-wrap:anywhere]">{team.line}</p>
        {team.why && <p className="mt-0.5 text-fg-muted" data-testid="run-team-work-why">{team.why}</p>}
      </div>
    </div>
  );
}

const OUTCOME_BOX: Record<OutcomeTone, string> = {
  live: "border-info-line bg-info-soft",
  queued: "border-info-line bg-info-soft",
  waiting: "border-warn-line bg-warn-soft",
  danger: "border-bad-line bg-bad-soft",
  success: "border-good-line bg-good-soft",
  merged: "border-done-line bg-done-soft",
  neutral: "border-line bg-surface",
  attention: "border-severe-line bg-severe-soft",
};

const OUTCOME_MARK: Partial<Record<OutcomeTone, { icon: ReactNode; cls: string }>> = {
  waiting: { icon: <WarningIcon />, cls: "text-warn" },
  danger: { icon: <AlertCircleIcon />, cls: "text-bad" },
  success: { icon: <CheckIcon />, cls: "text-good" },
  merged: { icon: <MergeIcon />, cls: "text-done" },
  attention: { icon: <UndoIcon />, cls: "text-severe" },
};

const DOT: Record<OutcomeTone, string> = {
  live: "bg-info-solid", queued: "bg-info-solid/60", waiting: "bg-warn-solid", danger: "bg-bad-solid", success: "bg-good-solid", merged: "bg-done-solid", neutral: "bg-fg-muted", attention: "bg-severe-solid",
};

/** The header's badge and where the run is now. */
export function LocalStatus({ view }: { view: LocalRunView }) {
  return (
    <>
      <Pill tone={view.pill.tone} label={view.pill.label} icon={view.pill.icon} testId="local-pill" />
      {/* The strip under the title says where it runs; a chip here would say it twice. */}
      {view.here && !view.stages.length && <WhereChip place={view.here.place} label={view.here.label} testId="local-here" />}
    </>
  );
}

interface Ctx {
  d: LocalRunDetail;
  v: LocalRunView;
  me: Me | null;
  onChanged: () => void;
  /** An action the server refused, or that didn't get through: the page says why and reads the run again. */
  onFailed: (e: unknown, title: string, about?: "files" | "open") => Promise<void>;
  onClose: () => void;
  /** The files outside the plan the person marked to drop, of the ones that wait. */
  drop: string[];
  setDrop: (paths: string[]) => void;
  /** The answer about the files was taken. */
  onAnswered: () => void;
  /** The run's own question form (the same one cloud runs answer). */
  question?: ReactNode;
  /** The run has a pull request: while that is open, a new run for the ticket works on its branch. */
  hasPr?: boolean;
}

/** What wasn't done, by the button, over the server's reason. */
const NOT_DONE: Partial<Record<Action["id"], string>> = {
  keep_all: "Your choice wasn't taken",
  open_claude: "Claude wasn't opened",
  take_over: "The run wasn't taken over",
  give_back: "The run wasn't given back",
  start: "The run wasn't started",
  pause: "The machine wasn't paused",
};

/** The files outside the plan that wait for the person, once each. */
const heldPaths = (d: LocalRunDetail): string[] => [...new Set((d.held ?? []).map((h) => h.path).filter(Boolean))];

/** What the one button does once some are marked: "Keep 2, drop 1", "Drop them". */
const heldLabel = (all: number, drop: number): string => (drop === all ? "Drop them" : `Keep ${all - drop}, drop ${drop}`);

/** What the run that starts with an answer has of this one's work. */
const newRunHas = (on: string, hasPr: boolean): string =>
  hasPr ? `If the pull request is still open, the new run goes on from it. What this one hadn’t pushed from ${on} isn’t in it.` : `The new run doesn’t have what this one wrote on ${on}.`;

/** The outcome: one headline, one sentence of why, at most two actions, and what belongs under them. */
export function LocalOutcome({ detail: d, me, onChanged, onFailed, onAnswered: taken, onClose, question, hasPr }: { detail: LocalRunDetail; me: Me | null } & Pick<Ctx, "onChanged" | "onFailed" | "onAnswered" | "onClose" | "question" | "hasPr">) {
  // Marks are for the files of one round: a later one may hold the same path again.
  const about = `${d.run_id}#${d.round ?? 0}`;
  const [marked, setMarked] = useState<{ about: string; paths: string[] }>({ about, paths: [] });
  const setDrop = (paths: string[]) => setMarked({ about, paths });
  const waiting = heldPaths(d);
  // One file by itself is answered with one press, and never marked.
  const drop = waiting.length > 1 && marked.about === about ? waiting.filter((p) => marked.paths.includes(p)) : [];
  // The question goes away with the button that answered it: on to what the page says then.
  const answered = useRef(false);
  useEffect(() => {
    if (!answered.current || (d.state === "held_files" && !d.files_answered)) return;
    answered.current = false;
    if (!document.activeElement || document.activeElement === document.body) document.getElementById("run-headline")?.focus({ preventScroll: true });
  }, [d]);
  const onAnswered = () => {
    answered.current = true;
    setDrop([]);
    taken();
  };
  const v = useMemo(() => {
    setPronouns({});
    return localRunView(d);
  }, [d]);
  const mark = OUTCOME_MARK[v.outcome.tone];
  const ctx: Ctx = { d, v, me, onChanged, onFailed, onClose, drop, setDrop, onAnswered, question, hasPr };
  // Nothing for a person to do: the strip is the run's one status, right under the title.
  if (quietOutcome(v, d)) {
    const under = v.outcome.extras.filter((x) => x.kind === "note" && x.under);
    // One plain sentence about the buttons stands beside them.
    const beside = v.outcome.actions.length > 0 && v.outcome.extras.length - under.length === 1 ? v.outcome.extras.find((x) => x.kind === "note" && !x.under) : undefined;
    const above = v.outcome.extras.filter((x) => !under.includes(x) && x !== beside);
    return (
      <div className="min-w-0 space-y-3" data-testid="local-outcome" data-state={d.state} data-quiet="true">
        <Stages strip={stripOf(v, d)} acts={acts(v)} headline />
        {above.length > 0 && (
          <div className="text-sm text-fg-secondary">
            {above.map((x, i) => (
              <Extra key={i} x={x} ctx={ctx} />
            ))}
          </div>
        )}
        {v.outcome.actions.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center max-sm:[&>*]:w-full" data-testid="local-actions">
            {v.outcome.actions.map((a) => (
              <ActionButton key={a.id} a={a} ctx={ctx} />
            ))}
            {beside && <div className="min-w-0 max-w-prose sm:ml-1 xl:flex-1"><Extra x={beside} ctx={ctx} /></div>}
          </div>
        )}
        {under.map((x, i) => (
          <Extra key={i} x={x} ctx={ctx} />
        ))}
      </div>
    );
  }
  // The steps stay under the title in every state; the box with what to do comes right after them.
  return (
    <div className="min-w-0 space-y-5">
      <Stages strip={stripOf(v, d)} acts={acts(v)} />
      <section aria-label="Outcome" data-testid="local-outcome" data-state={d.state} className={`min-w-0 rounded-lg border px-4 py-4 sm:px-5 ${OUTCOME_BOX[v.outcome.tone]}`}>
        <div className="flex min-w-0 items-start gap-3">
          {mark ? (
            <span aria-hidden="true" className={`mt-0.5 shrink-0 ${mark.cls}`}>{mark.icon}</span>
          ) : (
            <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[v.outcome.tone]}`} />
          )}
          <div className="min-w-0 flex-1 text-sm text-fg-secondary">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <p id="run-headline" tabIndex={-1} className="min-w-0 text-base font-semibold text-fg-strong" data-testid="local-headline">{v.outcome.headline}</p>
              {v.outcome.verified ? (
                d.trust === "machine_only" ? <Pill tone="waiting" label={`Checked on ${d.viewer_is_assignee ? "your" : `${d.assignee.first}'s`} machine only`} /> : <Pill tone="success" label="Verified on CoderHelm" icon="check" />
              ) : v.outcome.who ? (
                <span className="whitespace-nowrap text-xs text-fg-muted">{v.outcome.who}</span>
              ) : null}
            </div>
            <p className="mt-1 max-w-prose [overflow-wrap:anywhere]" data-testid="local-why">{v.outcome.why}</p>
            {v.outcome.extras.map((x, i) => (
              <Extra key={i} x={x} ctx={ctx} />
            ))}
            {v.outcome.actions.length > 0 && (
              <div className="flex flex-col gap-2 pt-3 sm:flex-row sm:flex-wrap sm:items-center max-sm:[&>*]:w-full" data-testid="local-actions">
                {v.outcome.actions.map((a) => (
                  <ActionButton key={a.id} a={a} ctx={ctx} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function ActionButton({ a, ctx }: { a: Action; ctx: Ctx }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [busy, setBusy] = useState(false);
  const { d } = ctx;
  // Asked while the run is planning. The question closes when that is over, or this button is gone.
  const asksFirst = a.id === "open_claude" && d.state !== "taken_over" && !!d.claude_here?.planning;
  const planning = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!asksFirst) return;
    const over = new AbortController();
    planning.current = over;
    return () => over.abort();
  }, [asksFirst]);
  const cls = `${buttonClass(a.primary ? "primary" : "secondary", "md")} gap-2`;
  const icon = a.icon === "pause" ? <PauseIcon /> : a.icon === "cloud" ? <CloudIcon /> : a.icon === "laptop" ? <LaptopIcon /> : null;
  const inner = (
    <>
      {icon && <Ico>{icon}</Ico>}
      {a.id === "keep_all" && ctx.drop.length ? heldLabel(heldPaths(d).length, ctx.drop.length) : a.label}
    </>
  );
  const prUrl = d.pr?.url;
  const href: string | null =
    a.id === "open_pr" ? prUrl ?? null
      : a.id === "see_review" ? (prUrl ? `${prUrl.replace(/\/$/, "")}/files` : null)
      : a.id === "read_revert" ? prUrl ?? null
      : a.id === "see_commit" ? (prUrl ? `${prUrl.replace(/\/$/, "")}/commits` : null)
      : a.id === "read_plan" ? runHref(d.run_id, { tab: "plan" })
      : a.id === "pick_machine" ? `/machine/settings${d.machine?.id ? `?id=${encodeURIComponent(d.machine.id)}` : ""}#which`
      : a.id === "settings" || a.id === "two_at_once" ? `/machine/settings${d.machine?.id ? `?id=${encodeURIComponent(d.machine.id)}` : ""}`
      : a.id === "team_rule" ? "/settings/local-runs"
      : a.id === "new_run" || a.id === "tell_why" || a.id === "accept" ? "/foryou"
      : null;
  if (href) {
    const external = href.startsWith("http");
    return external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls} data-action={a.id}>{inner}</a>
    ) : (
      <Link href={href} className={cls} data-action={a.id}>{inner}</Link>
    );
  }
  // It would do nothing: its address comes with the run's next read.
  if (NEEDS_PR.has(a.id)) return null;
  const follow: FollowAction | null = a.id === "follow_cloud" ? "cloud_now" : a.id === "follow_wait" || a.id === "follow_after" ? "wait_for_machine" : null;
  const where: Where | null = a.id === "cloud" || a.id === "fix_cloud" ? "cloud" : a.id === "local" || a.id === "fix_local" ? "local" : a.id === "wait" ? "wait_for_machine" : null;
  const onClick = async () => {
    setBusy(true);
    try {
      if (follow) {
        await localApi.followUp(d.run_id, follow);
        const after = d.follow?.pending?.after_ticket;
        toast(follow === "cloud_now" ? "Sent to CoderHelm's cloud" : a.id === "follow_after" && after ? `It runs after ${after}` : `Waiting for ${machineInText(d)}`, "success");
      } else if (where) {
        await localApi.where(d.run_id, where);
        toast(where === "cloud" ? "Sent to CoderHelm's cloud" : where === "local" ? `Moving to ${machineInText(d)}` : `Waiting for ${machineInText(d)}`, "success");
      } else if (a.id === "pause" && d.machine?.id) {
        await localApi.pause(d.machine.id, true);
        toast(`Paused ${machineInText(d)}. New tickets run in CoderHelm's cloud.`, "success");
      } else if (a.id === "start") {
        await localApi.start(d.run_id);
        toast(`Starting ${d.ticket} on ${machineInText(d)}`, "success");
      } else if (a.id === "begin_again") {
        const yes = await confirm({
          title: `Begin ${d.ticket} again?`,
          message: `It starts on ${machineInText(d)} without the work it sent before. CoderHelm keeps that work until ${machineInText(d)} sends something newer.`,
          confirmLabel: "Begin again",
        });
        if (yes !== "primary") return;
        await localApi.start(d.run_id, true);
        toast(`Beginning ${d.ticket} again on ${machineInText(d)}`, "success");
      } else if (a.id === "keep_all") {
        await localApi.held(d.run_id, heldPaths(d).filter((p) => !ctx.drop.includes(p)), ctx.drop);
        toast(!ctx.drop.length ? "Kept. CoderHelm checks the whole change now." : ctx.drop.length === heldPaths(d).length ? "Dropped. CoderHelm goes on with the rest of the change." : "Sent. CoderHelm goes on with what you kept.", "success");
        ctx.onAnswered();
      } else if (a.id === "close") {
        ctx.onClose();
      } else if (a.id === "open_claude") {
        // Asked before anything is taken over: the plan comes after their work.
        if (asksFirst) {
          const cant = d.claude_here?.no_push?.message;
          const yes = await confirm({
            title: `Take ${d.ticket} over while it's still planning?`,
            message: cant
              ? `${cant} You can work on it with Claude all the same. What you change stays in your copy. If you change nothing, you can give it back and the planning goes on.`
              : "CoderHelm hasn't finished the plan. You can start on it with Claude. When you give it back, CoderHelm plans what is left on top of your work. If you change nothing, the planning goes on.",
            confirmLabel: "Take it over",
            cancelLabel: "Leave it planning",
            until: planning.current?.signal,
          });
          if (yes !== "primary") return;
        }
        const r = await localApi.openClaude(d.run_id);
        toast(`Asked ${r.machine} to open Claude.`, "success");
      } else if (a.id === "look_again") {
        // Reading the run again, below, is all it does.
      } else if (a.id === "take_over") {
        const yes = await confirm({
          title: `Continue ${d.ticket} yourself?`,
          message: `The automatic work stops the next time Claude checks in. The run's copy opens on ${machineInText(d)}, with the command that opens the same Claude session. CoderHelm writes nothing for it until you give it back.`,
          confirmLabel: "Continue in Claude yourself",
        });
        if (yes !== "primary") return;
        const r = await localApi.takeover(d.run_id);
        toast(r.copy_on ? `Yours now. The copy opens on ${machineInText(d)}.` : `Yours now. Its branch is ${r.branch}.`, "success");
      } else if (a.id === "give_back") {
        const yes = await confirm({
          title: `Give ${d.ticket} back?`,
          message: d.claude_here?.no_copy ? `CoderHelm goes on ${d.claude_here.planning || d.claude_here.no_push?.code === "no_branch" ? "from where it was" : "from what is on the run's branch"}. There is no copy of the run on ${machineInText(d)}. Anything you didn't push isn't included.` : d.claude_here?.step === "not_opened" && d.claude_here.failed ? `${machineInText(d)} looks for your work first. If there is none, CoderHelm goes on from what is on the run's branch.`.replace(/^./, (c) => c.toUpperCase()) : d.claude_here?.give_back === "branch" ? `${machineInText(d)} puts your work on the run's branch, and CoderHelm goes on from there. If that can't be done now, the run and your work stay with you.`.replace(/^./, (c) => c.toUpperCase()) : d.claude_here?.give_back === "not" ? "CoderHelm goes on from where it was. If you changed something in the copy, the run stays yours." : "If no code changed in this round, CoderHelm goes on from the run's branch and the copy is removed. If something did, your work stays on your machine and you get the commands to push it.",
          confirmLabel: "Give it back",
        });
        if (yes !== "primary") return;
        const r = await localApi.giveBack(d.run_id);
        toast(d.claude_here?.give_back === "branch" && r.waiting_for ? (d.claude_here.step === "open" ? "Leave Claude in its window to give it back." : `Asked ${machineInText(d)} to give it back.`) : r.waiting_for ? `${r.waiting_for} answers when it's next online.` : "Given back. CoderHelm carries on.", "success");
      } else if (a.id === "hand_over") {
        await localApi.where(d.run_id, "cloud");
        toast("Handed over. The rest runs where the new assignee's settings say.", "success");
      }
      ctx.onChanged();
    } catch (e) {
      await ctx.onFailed(e, NOT_DONE[a.id] ?? "The run wasn't moved", a.id === "keep_all" ? "files" : a.id === "open_claude" ? "open" : undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" disabled={busy} onClick={() => void onClick()} className={cls} data-action={a.id}>
      {inner}
    </button>
  );
}

function Extra({ x, ctx }: { x: LocalRunView["outcome"]["extras"][number]; ctx: Ctx }) {
  const { d, me } = ctx;
  const { toast } = useToast();
  switch (x.kind) {
    case "countdown": {
      const pct = Math.min(100, Math.round((x.waited / Math.max(1, x.of)) * 100));
      return (
        <div className="mt-3 max-w-md" data-testid="local-countdown">
          <div className="h-1 overflow-hidden rounded-full bg-control">
            <div className="h-full rounded-full bg-warn-solid transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-fg-muted">{x.waited} of {x.of} minutes</p>
        </div>
      );
    }
    case "queue": {
      const q = me?.queue ?? [];
      if (!q.length) return null;
      return (
        <div className="mt-3 max-w-md overflow-hidden rounded-md border border-line bg-inset" data-testid="local-queue">
          <p className="border-b border-line px-3 py-1.5 text-xs font-medium text-fg-muted">Queue on {machineInText(d)}</p>
          <ol className="divide-y divide-line text-sm">
            {q.map((item, i) => {
              const self = item.run_id === d.run_id;
              return (
                <li key={item.run_id} className={`flex items-center gap-3 px-3 py-2 ${self ? "bg-hover" : ""}`}>
                  <span className="w-4 text-xs tabular-nums text-fg-muted">{i + 1}</span>
                  <span className={`min-w-0 flex-1 truncate ${self ? "font-medium text-fg" : "text-fg-secondary"}`}>{item.ticket_key} {self ? "This run" : item.title}</span>
                  {i === 0 && item.of ? <Pill tone="live" label={`Task ${item.task} of ${item.of}`} /> : <span className="text-xs text-fg-muted">{self ? (d.ahead ? `About ${d.ahead.minutes_left} min` : "Next") : "Then"}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      );
    }
    case "question":
      return ctx.question ? (
        <div className="mt-3 max-w-2xl text-sm text-fg-secondary" data-testid="local-question">
          {ctx.question}
          <p className="mt-2 text-xs text-fg-muted">{newRunHas(machineInText(d), !!ctx.hasPr)}</p>
        </div>
      ) : null;
    case "blocked":
      return (
        <div className="mt-3 max-w-xl overflow-hidden rounded-lg border border-line bg-surface" data-testid="local-blocked">
          <p className="border-b border-line px-3 py-2 text-xs font-medium text-fg-muted">Blocked actions</p>
          {d.blocked?.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.blocked.map((b, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
                  <TimeAt iso={b.at} />
                  <span className="text-fg">{b.kind}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-fg-muted">Nothing was blocked.</p>
          )}
          <p className="border-t border-line px-3 py-2 text-xs text-fg-muted">Blocked actions stay blocked; nothing asks you to approve them from here. To allow one next time, turn it on in your machine&rsquo;s settings, if your team allows it.</p>
        </div>
      );
    case "fix_line":
      return (
        <div className="mt-3 max-w-xl">
          <p className="mb-1.5 text-xs text-fg-muted">{x.label}</p>
          <CopyLine command={x.command} />
        </div>
      );
    case "own_changes":
      return (
        <div className="mt-3 max-w-xl">
          <Callout variant="neutral" title="Your own changes are safe" live={false}>
            <p className="text-fg-secondary">
              You have {x.uncommitted} uncommitted file{x.uncommitted === 1 ? "" : "s"} in <span className="font-mono text-xs">{x.path}</span>. The run uses its own copy, so they stay exactly as they are.
            </p>
          </Callout>
        </div>
      );
    case "compare":
      if (!d.checks?.length) return null;
      return (
        <div className="mt-3 max-w-xl overflow-hidden rounded-lg border border-line bg-surface" data-testid="local-compare">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-muted">
                <th className="px-3 py-2 font-medium">Check</th>
                <th className="px-3 py-2 font-medium"><span className="inline-flex items-center gap-1.5"><Ico><LaptopIcon /></Ico>{machineLabel(d)}</span></th>
                <th className="px-3 py-2 font-medium"><span className="inline-flex items-center gap-1.5"><Ico><CloudIcon /></Ico>CoderHelm&rsquo;s check</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(d.checks ?? []).map((c) => (
                <tr key={c.name} className={c.cloud === "failed" ? "bg-bad-soft" : ""}>
                  <td className="px-3 py-2 text-fg-secondary">{c.name}</td>
                  <td className="px-3 py-2"><CheckCell v={c.local} /></td>
                  <td className="px-3 py-2"><CheckCell v={c.cloud} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.checks_note && <p className="border-t border-line px-3 py-2 text-xs text-fg-muted">{d.checks_note}</p>}
        </div>
      );
    case "note":
      return <p className="mt-2 text-xs text-fg-muted">{x.text}</p>;
    case "nudge":
      return (
        <div className="mt-3 max-w-xl" data-testid="local-nudge">
          <Callout variant="info" title="Run your tickets on your own Claude" live={false} actions={<Link href="/machine" className={buttonClass("secondary", "sm")}>Set up in 2 minutes</Link>}>
            <p className="text-fg-secondary">This one ran in CoderHelm&rsquo;s cloud. Set up your machine and your next tickets run in Claude Code on your laptop.</p>
          </Callout>
        </div>
      );
    case "rate":
      return <Rate runId={d.run_id} />;
    case "differs":
      return <DiffersTable d={d} />;
    case "held":
      return <HeldFiles ctx={ctx} />;
    case "refused":
      return (
        <ul className="mt-3 max-w-xl space-y-1 text-xs text-fg-muted" data-testid="local-refused">
          {(d.refused ?? []).map((r, i) => (
            <li key={i} className="flex items-start gap-2">
              <Ico size="h-3 w-3" className="mt-0.5 text-bad"><BanIcon /></Ico>
              {r.path ? <span><span className="font-mono text-fg-secondary">{r.path}{r.line ? ` line ${r.line}` : ""}</span>: {r.message}</span> : r.message}
            </li>
          ))}
        </ul>
      );
  }
}

/** The files outside the plan. The server takes one answer for all of them: with several, each is marked first and the button under them sends it. */
function HeldFiles({ ctx }: { ctx: Ctx }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [says, setSays] = useState("");
  const { d, drop, setDrop } = ctx;
  const paths = heldPaths(d);
  const press = async (path: string) => {
    if (paths.length > 1) {
      const next = drop.includes(path) ? drop.filter((p) => p !== path) : [...drop, path];
      setDrop(next);
      // The button that sends the answer is further down: what it does now is said.
      setSays(next.length ? heldLabel(paths.length, next.length) : "Keep them");
      return;
    }
    setBusy(true);
    try {
      await localApi.held(d.run_id, [], [path]);
      toast(`Dropped ${path}`, "success");
      ctx.onAnswered();
      ctx.onChanged();
    } catch (e) {
      await ctx.onFailed(e, NOT_DONE.keep_all!, "files");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
    <ul className="mt-3 max-w-xl divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="local-held">
      {paths.map((path) => {
        const out = drop.includes(path);
        return (
          <li key={path} className="flex items-center gap-3 px-3 py-2">
            <span className={`min-w-0 flex-1 font-mono text-xs [overflow-wrap:anywhere] ${out ? "text-fg-muted line-through" : "text-fg"}`}>{path}</span>
            <button type="button" disabled={busy} aria-label={`${out ? "Keep it" : "Drop it"}: ${path}`} className={`${buttonClass("ghost", "sm")} shrink-0`} onClick={() => void press(path)}>
              {out ? "Keep it" : "Drop it"}
            </button>
          </li>
        );
      })}
    </ul>
    <span className="sr-only" aria-live="polite" data-testid="local-held-says">{says}</span>
    </>
  );
}

function CheckCell({ v }: { v: "passed" | "failed" | "not_run" }) {
  if (v === "passed") return <Pill tone="success" label="Passed" icon="check" />;
  if (v === "failed") return <Pill tone="danger" label="Failed" icon="x" />;
  return <span className="text-xs text-fg-muted">Not run</span>;
}

/** "How did this run do?" Learning reads it beside how the pull request turns out. */
function Rate({ runId }: { runId: string }) {
  const [good, setGood] = useState<boolean | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  const send = (g: boolean, reasons: string[]) => {
    setState("idle");
    localApi.rate(runId, g, reasons).then(() => setState("sent"), () => setState("failed"));
  };
  const pickGood = () => {
    setGood(true);
    send(true, ["Good"]);
  };
  const pickReason = (r: string) => {
    setReason(r);
    send(false, [r]);
  };
  return (
    <div className="mt-3 text-xs text-fg-muted" data-testid="local-rate">
      {state === "sent" ? (
        <p role="status">Thanks. CoderHelm learns from this together with how the PR turns out.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span>How did this run do?</span>
            <button type="button" aria-label="Good" aria-pressed={good === true} onClick={pickGood} className={`${buttonClass("secondary", "sm")} w-8 px-0`}><Ico><ThumbsUpIcon /></Ico></button>
            <button type="button" aria-label="Not good" aria-pressed={good === false} onClick={() => setGood(false)} className={`${buttonClass("secondary", "sm")} w-8 px-0`}><Ico><ThumbsDownIcon /></Ico></button>
          </div>
          {good === false && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {["Wrong approach", "Missed part of the ticket", "Too many changes", "Broke something"].map((r) => (
                <button key={r} type="button" aria-pressed={reason === r} onClick={() => pickReason(r)} className={`rounded-full border px-2.5 py-1 text-xs hover:bg-hover max-md:min-h-11 ${reason === r ? "border-line-emphasis text-fg" : "border-line-strong text-fg-secondary"} ${focusRing}`}>
                  {r}
                </button>
              ))}
            </div>
          )}
          {state === "failed" && <p role="status" className="mt-2">Couldn&rsquo;t save your rating, try again.</p>}
        </>
      )}
    </div>
  );
}

function TimeAt({ iso }: { iso: string }) {
  const d = new Date(iso);
  const hm = Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <time dateTime={iso} title={Number.isNaN(d.getTime()) ? "" : d.toLocaleString()} className="w-12 shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-fg-muted">
      {hm}
    </time>
  );
}

/** How each part is drawn: a different shape for each state, never colour alone. */
const STEP_MARK: Record<Stage["state"], ReactNode> = {
  done: <span className="flex h-4 w-4 items-center justify-center rounded-full bg-fg-secondary text-surface"><Ico size="h-2.5 w-2.5"><CheckIcon /></Ico></span>,
  now: <span className="flex h-4 w-4 items-center justify-center rounded-full border-2 border-info-solid"><span className="h-1.5 w-1.5 rounded-full bg-info-solid" /></span>,
  next: <span className="block h-4 w-4 rounded-full border-2 border-line-strong" />,
  wait: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-warn text-warn"><Ico size="h-2.5 w-2.5"><PauseIcon /></Ico></span>,
  fail: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-bad text-bad"><Ico size="h-2.5 w-2.5"><XIcon /></Ico></span>,
  stop: <span className="flex h-4 w-4 items-center justify-center rounded-full border border-line-strong text-fg-muted"><Ico size="h-2.5 w-2.5"><BanIcon /></Ico></span>,
};
/** Paused, with nothing wrong. */
const PAUSED = <span className="flex h-4 w-4 items-center justify-center rounded-full border border-fg-muted text-fg-muted"><Ico size="h-2.5 w-2.5"><PauseIcon /></Ico></span>;
const acts = (v: LocalRunView) => v.outcome.tone !== "neutral" && v.outcome.tone !== "live";
const STEP_WORD: Record<Stage["state"], string> = { done: "done", now: "now", next: "to come", wait: "waiting", fail: "stopped here", stop: "stopped here" };

/** What happens now, where, and what comes after: one line, then the four parts in a row, a place mark only where the place changes. */
function Stages({ strip, acts, headline }: { strip: Strip; /** Somebody must do something: a pause stands out. */ acts: boolean; /** The run's one status: its line is the headline. */ headline?: boolean }) {
  const last = strip.steps.length - 1;
  return (
    <section aria-label="Where the run is" className="min-w-0" data-testid="local-stages">
      <p className="text-sm [overflow-wrap:anywhere]" data-testid="local-strip-line">
        <span id={headline ? "run-headline" : undefined} tabIndex={headline ? -1 : undefined} className="font-medium text-fg" data-testid={headline ? "local-headline" : undefined}>{strip.line}</span>
        {strip.why && <span className="text-fg-muted" data-testid={headline ? "local-why" : "local-why-here"}> {strip.why}</span>}
      </p>
      <ol className="mt-3 flex min-w-0 items-start">
        {strip.steps.map((s, i) => (
          <li
            key={s.name}
            data-stage={s.name === "Pull request" ? "pull request" : s.name.toLowerCase()}
            data-state={s.state}
            aria-current={s.current ? "step" : undefined}
            className={`flex min-w-0 flex-col gap-1 ${i < last ? "flex-1" : "flex-none"}`}
          >
            <div className="flex items-center" aria-hidden="true">
              <span className="shrink-0">{s.state === "wait" && !acts ? PAUSED : STEP_MARK[s.state]}</span>
              {i < last && <span className={`mx-2 h-px flex-1 ${s.state === "done" ? "bg-fg-muted" : "bg-line"}`} />}
            </div>
            <span className={`pr-2 text-xs ${s.current ? "font-medium text-fg" : s.state === "done" ? "text-fg-secondary" : "text-fg-muted"}`}>
              {s.name}
              <span className="sr-only">, {STEP_WORD[s.state]}</span>
            </span>
            {s.marks.map((m, j) => (
              <span key={m.place} className="inline-flex min-w-0 items-start gap-1 pr-2 text-xs text-fg-muted" data-testid="local-stage-place" data-place={m.place}>
                <Ico size="mt-0.5 h-3 w-3 shrink-0">{m.place === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
                <span className="min-w-0 [overflow-wrap:anywhere]">{j > 0 ? `then ${m.label}` : m.label}</span>
              </span>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The plan's tasks, ticked off as the machine reports. One live dot, on the current task. */
function Progress({ d, v }: { d: LocalRunDetail; v: LocalRunView }) {
  const p = v.progress!;
  const items = p.fixes && d.fix_round
    ? d.fix_round.items.map((it, i) => ({ title: it.title, state: it.done ? "done" : i === d.fix_round!.items.findIndex((x) => !x.done) ? "cur" : "next", activity: it.activity, where: undefined as "local" | "cloud" | undefined, severity: it.severity }))
    : d.tasks.map((t, i) => {
        const n = i + 1;
        return { title: t, state: n <= d.tasks_done ? "done" : n === d.current_task ? "cur" : "next", activity: n === d.current_task ? d.activity : undefined, where: d.task_where?.[n] ?? (d.task_where ? "local" : undefined), severity: undefined };
      });
  const machine = machineLabel(d);
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface" aria-label={p.title} data-testid="local-progress">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-t-lg border-b border-line bg-raised px-4 py-3">
        <h2 className="min-w-0 text-sm font-semibold text-fg">{p.title}</h2>
        {p.mode === "live" && <span className="sr-only">(live)</span>}
        <span className="ml-auto min-w-0 text-right text-xs tabular-nums text-fg-muted max-sm:ml-0 max-sm:text-left">{p.right}</span>
      </div>
      {/* A run with no tasks yet has no list: no empty band. */}
      <div className={items.length || (!p.fixes && p.heading) ? "px-4 py-3" : "hidden"}>
        {!p.fixes && p.heading && <p className="mb-2 text-xs font-medium text-fg-muted">{p.heading}</p>}
        <ol className="min-w-0" aria-label={p.fixes ? "The findings" : "The plan's tasks"}>
          {items.map((it) => {
            const cur = it.state === "cur";
            const sr = it.state === "done" ? "Done: " : cur ? (p.mode === "live" ? "Now: " : p.mode === "fail" ? "Stopped: " : "Paused: ") : "Not started: ";
            return (
              <li key={it.title} className={`flex min-w-0 gap-3 py-1.5 ${cur ? "items-start" : "items-center"}`}>
                {it.state === "done" ? (
                  <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good animate-local-tick"><Ico size="h-3 w-3"><CheckIcon /></Ico></span>
                ) : cur && p.mode === "live" ? (
                  <span aria-hidden="true" className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-info-line bg-info-soft">
                    <span className="h-2 w-2 rounded-full bg-info-solid animate-pulse [animation-duration:2s] motion-reduce:animate-none" />
                  </span>
                ) : cur && p.mode === "fail" ? (
                  <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-bad-soft text-bad"><Ico size="h-3 w-3"><XIcon /></Ico></span>
                ) : cur ? (
                  <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-warn-line bg-warn-soft text-warn"><Ico size="h-2.5 w-2.5"><PauseIcon /></Ico></span>
                ) : (
                  <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border border-line-emphasis" />
                )}
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${cur ? "font-medium text-fg-strong" : it.state === "done" ? "text-fg-secondary" : "text-fg-muted"}`}>
                    <span className="sr-only">{sr}</span>
                    {it.title}
                  </p>
                  {cur && it.activity && <p className="mt-0.5 text-xs text-fg-muted">{it.activity}</p>}
                </div>
                {it.severity && <span className={`shrink-0 rounded-sm border px-1.5 text-xs ${it.severity === "high" ? "border-severe-line bg-severe-soft text-severe" : "border-warn-line bg-warn-soft text-warn"}`}>{it.severity === "high" ? "High" : it.severity === "medium" ? "Medium" : "Low"}</span>}
                {it.where && it.state !== "next" && (
                  <span className="ml-auto hidden shrink-0 sm:inline-flex">
                    <WhereChip place={it.where} label={it.where === "local" ? machine : "CoderHelm cloud"} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-2.5">
        {p.foot.kind === "stalled" ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-warn" data-testid="local-stall"><Ico><ClockIcon /></Ico>{p.foot.text}</span>
        ) : (
          <span className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" aria-live="polite" data-testid="local-updated">{p.foot.text}</span>
        )}
        {p.onMachine && <span className="text-xs text-fg-muted" data-testid="local-session-note">The full session isn&rsquo;t kept, for security. Progress is above.</span>}
      </div>
    </section>
  );
}

const TL_DOT: Record<string, string> = { done: "bg-line-emphasis", now: "bg-info-solid", warn: "bg-warn-solid", bad: "bg-bad-solid", good: "bg-good-solid" };

/** What happened, oldest first, each line saying where it happened. */
function Timeline({ d }: { d: LocalRunDetail }) {
  return <LocalTimeline d={d} />;
}

/**
 * The machine's steps as it reported them, oldest first, with where each
 * happened: "What happened" on the Overview, and the machine's part of the
 * Agent log (its full session stays on the machine). Live: the detail polls.
 */
export function LocalTimeline({ d, title = "What happened", note, onlyLocal = false, testId = "local-timeline" }: { d: LocalRunDetail; title?: string; note?: string; onlyLocal?: boolean; testId?: string }) {
  const events = onlyLocal ? d.events.filter((e) => e.where === "local") : d.events;
  if (!events.length) return null;
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface px-4 pb-1 pt-3" aria-label={title} data-testid={testId}>
      <h2 className="text-sm font-semibold text-fg">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-fg-muted">{note}</p>}
      <ol className="mt-3 min-w-0">
        {events.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative flex min-w-0 gap-3 pb-3 animate-local-line">
            {i < events.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-1 top-4 w-px bg-line" />}
            <span aria-hidden="true" className={`relative mt-1.5 h-2 w-2 shrink-0 rounded-full ${TL_DOT[e.tone]}`} />
            <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 flex-1 basis-60 text-sm text-fg-secondary">{e.text}</p>
              <div className="flex min-w-0 max-w-full items-center gap-2">
                {e.where && <WhereChip place={e.where} label={e.where === "local" ? machineLabel(d) : "CoderHelm"} />}
                <TimeAt iso={e.at} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SideWhere({ d, v }: { d: LocalRunDetail; v: LocalRunView }) {
  if (v.side.held_in_cloud) {
    // Someone else gave it: the cloud runs it until the assignee says yes.
    const who = d.assignee.first;
    const you = d.viewer_is_assignee;
    const held: [string, ReactNode][] = [
      ["Machine", "CoderHelm's cloud"],
      ["Tokens", "The team's budget"],
      ["Pull request", "Opened by CoderHelm's app"],
      [you ? "Your machine" : `${who}'s machine`, <>{you ? "Only after you accept" : `Only after ${who} accepts`}<span className="block text-xs text-fg-muted">{you ? "Your" : `${who}'s`} machine settings still decide where and when.</span></>],
    ];
    return (
      <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="where-h" data-testid="local-side-where" data-held="cloud">
        <h2 id="where-h" className="text-sm font-semibold text-fg">Where it runs</h2>
        <dl className="mt-3 divide-y divide-line">
          {held.map(([k, val]) => (
            <div key={k} className="py-2 first:pt-0 last:pb-0">
              <dt className="text-xs text-fg-muted">{k}</dt>
              <dd className="mt-0.5 text-sm text-fg">{val}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  const rows: [string, ReactNode][] = [
    ["Machine", <span key="m" className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 [overflow-wrap:anywhere]">{d.machine ? machineLabel(d) : "None"} <MachinePill state={v.side.machine} />{d.viewer_is_assignee && d.machine?.several && <span className="block w-full text-xs text-fg-muted" data-testid="local-machine-name">{d.machine.name}</span>}</span>],
  ];
  if (d.claude?.version) rows.push(["Claude", <>Claude Code {d.claude.version}{d.claude.account && <span className="block text-xs text-fg-muted">{d.claude.account}{d.claude.plan ? `, ${d.claude.plan}` : ""}</span>}</>]);
  const proj = d.project ?? d.setup_used?.project ?? null;
  const w = worksIn(proj, d.repo);
  const f = yourFiles(proj);
  // Their own Claude works in the copy now, and nothing moves by itself.
  const taken = d.state === "taken_over";
  // The machine said that it has no copy.
  if (!(taken && (d.claude_here?.no_copy || d.claude_here?.failed))) rows.push(["Works in", <span key="w" data-testid="local-works-in"><span className="[overflow-wrap:anywhere]">{w.main}</span><span className="block text-xs text-fg-muted">{taken ? "It stays on this machine until the run is given back" : w.sub}</span></span>]);
  if (!taken) rows.push([d.viewer_is_assignee ? "Your files" : `${d.assignee.first}'s files`, <span key="f" data-testid="local-your-files"><span className="inline-flex items-center gap-1.5"><Ico className="text-good"><CheckIcon /></Ico>{f.main}</span><span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{d.viewer_is_assignee ? f.sub : f.sub.replace(/\byours\b/, "theirs").replace(/\byour\b/g, "their")}</span></span>]);
  const more = usedLines(proj);
  if (more.length) rows.push(["Set up", <ul key="s" className="space-y-0.5" data-testid="local-project-lines">{more.map((l) => <li key={l} className="[overflow-wrap:anywhere]">{l}</li>)}</ul>]);
  if (!taken) rows.push(["If it goes offline", (d.if_offline ?? "wait_then_cloud") === "wait" ? "Wait for the machine" : d.if_offline === "cloud_now" ? "The cloud right away" : `Wait ${d.fallback_minutes || 10} min, then the cloud`]);
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="where-h" data-testid="local-side-where">
      <h2 id="where-h" className="text-sm font-semibold text-fg">Where it runs</h2>
      <dl className="mt-3 divide-y divide-line">
        {rows.map(([k, val]) => (
          <div key={k} className="py-2 first:pt-0 last:pb-0">
            <dt className="text-xs text-fg-muted">{k}</dt>
            <dd className="mt-0.5 text-sm text-fg">{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Where this run's follow-ups go: CI fixes, review fixes and @coderhelm asks follow the machine the run started on. */
function SideFollow({ d, f, machineState, onChanged }: { d: LocalRunDetail; f: FollowView; machineState: LocalRunView["side"]["machine"]; onChanged: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const who = d.assignee.first;
  const cloudStart = f.origin_executor === "cloud";
  const mine = d.viewer_is_assignee;
  const machine = mine ? machineLabel(d) : f.machine || machineLabel(d);
  const kind = machineLabel({ ...d, viewer_is_assignee: true }).slice("Your ".length);
  const goes =
    f.run_choice === "cloud" || f.goes_to === "cloud"
      ? { to: "CoderHelm's cloud", sub: cloudStart ? "This run started there, so its follow-ups stay there." : f.run_choice === "cloud" ? `${mine ? "You" : who} sent this run's follow-ups there.` : `${mine ? "Your" : `${who}'s`} choice for follow-ups on ${mine ? "your" : "their"} runs.` }
      : f.goes_to === "any_machine" || f.goes_to === "assignee_rule"
        ? { to: mine ? "Any ready machine of yours" : `${who}'s ready machine`, sub: f.goes_to === "any_machine" ? "Whichever is on." : "Your team's rule: the assignee's machine." }
        : { to: machine, sub: "This run started there. CI failures, review findings and @coderhelm asks follow it." };
  const p = f.pending;
  const act = async (action: FollowAction, done: string) => {
    setBusy(true);
    try {
      await localApi.followUp(d.run_id, action);
      toast(done, "success");
      onChanged();
    } catch {
      toast("Couldn't do that just now. Try again in a moment.", "error");
    } finally {
      setBusy(false);
    }
  };
  const rows: [string, ReactNode][] = [];
  rows.push(["Machine", cloudStart ? "CoderHelm's cloud" : <span key="m" className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 [overflow-wrap:anywhere]">{machine} <MachinePill state={machineState} /></span>]);
  rows.push(["Follow-ups go to", <>{goes.to}<span className="block text-xs text-fg-muted">{goes.sub}</span></>]);
  if (p?.state === "queued_behind") rows.push(["Waiting", <>{p.what}<span className="block text-xs text-fg-muted">Goes to the cloud if it waits more than {f.busy_wait_minutes} min</span></>]);
  if (!cloudStart) rows.push(["If it is off", cap(offWords(f).replace("wait for it, ", "wait for it "))]);
  rows.push(["Stay on CoderHelm", <>Merge conflicts, reruns of flaky checks, reverts<span className="block text-xs text-fg-muted">They need no code work on a laptop.</span></>]);
  rows.push(["Local rounds today", <>{f.pr_rounds_today} of {f.max_pr_rounds} on this pull request<span className="block text-xs text-fg-muted">{f.person_rounds_today} of {f.max_person_rounds} for {mine ? "you" : who}</span></>]);
  const button = !f.can_act || (!mine && (cloudStart || f.run_choice === "cloud")) ? null
    : cloudStart ? (f.run_choice === "local_once" ? null : { action: "next_on_my_machine" as const, label: `Run the next round on my ${kind}`, done: `The next round goes to your ${kind}`, icon: <LaptopIcon /> })
    : f.run_choice === "cloud" ? { action: "follow_ups_to_machine" as const, label: `Follow-ups go to my ${kind} again`, done: `Follow-ups go to your ${kind} again`, icon: <LaptopIcon /> }
    : { action: "follow_ups_to_cloud" as const, label: "Send follow-ups to the cloud", done: "This run's follow-ups go to CoderHelm's cloud", icon: <CloudIcon /> };
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="follow-h" data-testid="local-side-follow">
      <h2 id="follow-h" className="text-sm font-semibold text-fg">Where follow-ups run</h2>
      <dl className="mt-3 divide-y divide-line">
        {rows.map(([k, val]) => (
          <div key={k} className="py-2 first:pt-0 last:pb-0">
            <dt className="text-xs text-fg-muted">{k}</dt>
            <dd className="mt-0.5 text-sm text-fg">{val}</dd>
          </div>
        ))}
      </dl>
      {button && (
        <div className="mt-3 border-t border-line pt-3">
          <button type="button" disabled={busy} onClick={() => void act(button.action, button.done)} className={`${buttonClass("secondary", "sm")} gap-2`} data-action={button.action}>
            <Ico>{button.icon}</Ico>
            {button.label}
          </button>
        </div>
      )}
    </section>
  );
}


function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function SideReach({ who }: { who: string }) {
  const can: [ReactNode, string][] = [[<MapIcon key="a" />, "App map"], [<GraphIcon key="b" />, "Code search and graph"], [<BookIcon key="c" />, "Knowledge"], [<ShieldIcon key="d" />, "Team rules"], [<PlanIcon key="e" />, "The plan"]];
  const cant: [ReactNode, string][] = [[<KeyIcon key="a" />, "Credentials and keys"], [<DatabaseIcon key="b" />, "Live database connections"], [<LogsIcon key="c" />, "Log connections"]];
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="reach-h" data-testid="local-side-reach">
      <h2 id="reach-h" className="text-sm font-semibold text-fg">What this run can reach</h2>
      <p className="mt-1 text-xs text-fg-muted">Through CoderHelm, with {who} own permissions.</p>
      <ul className="mt-3 space-y-1.5 text-sm text-fg-secondary">
        {can.map(([i, x]) => (
          <li key={x} className="flex items-center gap-2"><Ico className="text-fg-muted">{i}</Ico>{x}</li>
        ))}
      </ul>
      <div className="mt-4 border-t border-line pt-3">
        <p className="flex items-center gap-1.5 text-xs font-medium text-fg-secondary"><Ico size="h-3 w-3"><LockIcon /></Ico>Stays on CoderHelm, never sent to the laptop</p>
        <ul className="mt-2 space-y-1.5 text-sm text-fg-muted">
          {cant.map(([i, x]) => (
            <li key={x} className="flex items-center gap-2"><Ico>{i}</Ico>{x}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function SideGains({ d }: { d: LocalRunDetail }) {
  const g = ["Your own toolchain and warm caches", "A failed CI check, run the way the job runs it", "Local services from the repo's compose file, if you allow them", "Your company network, for hosts your team allows"];
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="gain-h">
      <h2 id="gain-h" className="text-sm font-semibold text-fg">Why run it locally</h2>
      <ul className="mt-3 space-y-1.5 text-sm text-fg-secondary">
        {g.map((x) => (
          <li key={x} className="flex items-start gap-2"><Ico className="mt-1 text-good"><CheckIcon /></Ico>{x}</li>
        ))}
      </ul>
      <p className="mt-3 border-t border-line pt-3 text-xs text-fg-muted">
        If {machineInText(d)} is asleep or off, you choose what happens: CoderHelm&rsquo;s cloud after {d.fallback_minutes ?? 10} minutes (the default), the cloud right away, or wait for it.
      </p>
    </section>
  );
}

/** The Overview tab of a local run. `usage` is the run's tokens, per side; `top` is what waits on a person; `files` the page's own files card. */
export function LocalOverview({ detail: d, top, files, bottom, usage, onChanged }: { detail: LocalRunDetail; usage?: ReactNode; top?: ReactNode; files?: ReactNode; bottom?: ReactNode; onChanged?: () => void }) {
  const v = useMemo(() => localRunView(d), [d]);
  return (
    <div className="mt-6 space-y-6" data-testid="run-tab-overview">
      {top}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {d.machine && <RunAsks runId={d.run_id} first={d.viewer_is_assignee ? "you" : d.assignee.first} />}
          {d.local_review && <LocalReviewPanel review={d.local_review} machine={machineInText(d)} whose={d.viewer_is_assignee ? "your" : `${d.assignee.first}'s`} />}
          {v.progress && (
            <div className="min-w-0 max-sm:order-first">
              {v.progress.repro ? <ReproProgress d={d} v={v} /> : <Progress d={d} v={v} />}
            </div>
          )}
          {d.services && <ServicesPanel used={d.services} machine={machineInText(d)} />}
          {d.state === "ci_from_log" && d.repro && <CannotPanel d={d} r={d.repro} />}
          {d.state !== "ci_differs" && d.state !== "ci_reproducing" && <EvidencePanels d={d} />}
          <Timeline d={d} />
          {files}
          <dl className="flex flex-wrap gap-x-6 gap-y-2 px-4 text-sm" data-testid="local-stats">
            {v.stats.filter(([k]) => !(k === "Time" && stripOf(v, d).steps.some((x) => x.current && x.state === "now"))).map(([k, val]) => (
              <div key={k} className="flex items-baseline gap-2">
                <dt className="whitespace-nowrap text-fg-muted">{k}</dt>
                <dd className="tabular-nums text-fg">{val}</dd>
              </div>
            ))}
            {usage}
          </dl>
        </div>
        <div className="min-w-0 space-y-6">
          {d.follow && (d.pr || d.follow.pending) ? <SideFollow d={d} f={d.follow} machineState={v.side.machine} onChanged={onChanged ?? (() => {})} /> : v.side.where && <SideWhere d={d} v={v} />}
          {v.side.reach && <SideReach who={d.viewer_is_assignee ? "your" : `${d.assignee.first}'s`} />}
          <SideDeviations runId={d.run_id} />
          {d.setup_used && <SideFromSetup used={d.setup_used} who={d.viewer_is_assignee ? "you" : d.assignee.first} />}
          {v.side.gains && d.viewer_is_assignee && <SideGains d={d} />}
          {d.state === "finished" && <Callout variant="neutral" title={d.viewer_is_assignee ? "Written on your machine" : "Written on a person's machine"} live={false}><p className="text-fg-secondary">The pull request says so in its first line, and its review follows the team&rsquo;s own rules for {d.viewer_is_assignee ? "your" : `${d.assignee.first}'s`} changes.</p></Callout>}
        </div>
      </div>
      {bottom}
    </div>
  );
}

