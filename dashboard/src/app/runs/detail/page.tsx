"use client";

import { runHref, isGithubUrl, issueUrl, prUrl, ticketUrl } from "@/lib/links";
import { useKept } from "@/lib/kept";
import { useCan } from "@/hooks/use-can";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { isHere } from "@/lib/presence";
import { api, ApiError, type JiraAppUpdate, type RunDetail, type RunMergeStanding, type Openspec, type UsageInfo, type PluginDef, type PassTrace, type AgentLog, errorStatus, planFieldsOf } from "@/lib/api";
import { Skeleton } from "@/components/skeleton";
import { limitName, pauseLabel, pauseLine, reachedLimit } from "@/lib/usage";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Callout } from "@/components/callout";
import { InlineMarkdown, Markdown } from "@/components/markdown";
import { buttonClass, dangerButton, focusRing, fullWidthOnPhone, primaryButton, secondaryButton } from "@/components/ui";
import { Page, PageHeader, SectionHeading } from "@/components/page";
import { RunStatusBadge, runCanClose, runCloseIsLikely, runHeldOn, runIsLive, runStatusLabel } from "@/components/run-status";
import { CloseRunDialog } from "@/components/close-run-dialog";
import { Chip, Time, formatDuration as sharedDuration, formatMs } from "@/components/list";
import { usePaletteActions, type PageAction } from "@/components/command-palette";
import type { CloseRunRequest } from "@/lib/api";
import { TeamAgentAsks } from "./team-asks";
import { RunOutputs } from "./run-outputs";
import { RuleProposals } from "@/components/team-rules";
import { RunPreviewPanel } from "./run-preview";
import { RunUiProofPanel } from "./run-ui-proof";
import { CHECKS_WAIT_OUTSIDE, holdNeedsPerson, missingPermission, waitingLine } from "@/lib/waiting-line";
import { InlineCode } from "@/components/inline-code";
import { RunAnswered, RunQuestions } from "./run-questions";
import { AsksHistory, WaitingOnYou, blockingCount, useRunApprovals } from "./agent-asks";
import { RunWhere } from "./run-where";
import { readAgain } from "@/lib/read-again";
import { repoChosen } from "@/lib/run-where";
import { WorkUsedLine } from "@/components/work-used";
import { useJiraSite } from "@/lib/use-jira-site";
import { HelpLink } from "@/components/support";
import { Tabs } from "@/components/tabs";
import { localRunView, machineInText, writesPlan, type LocalRunState, type RunFacts } from "@/lib/local-run-view";
import { RunTerminal } from "@/components/local/run-terminal";
import { LocalOutcome, LocalOverview, LocalStatus, LocalTimeline, TeamWorkLine, useLocalRun } from "./local-run";
import { RunPlanLine } from "./run-plan";
import { StatTile } from "@/components/stat-tile";
import { EmptyState } from "@/components/empty-state";
import { Problem, TechnicalDetails } from "@/components/problem";
import { CopyButton } from "@/components/copy-button";
import { Code } from "@/components/settings/code";
import { CodeBlock } from "@/components/code-block";
import { ChevronRightIcon, ExternalLinkIcon } from "@/components/icons";
import { RunTriggerLine } from "@/components/run-trigger";
import { activePass, PASSES, runSteps } from "@/lib/run-steps";
import { checkWait, checksSentence, runTimeline, spanSeconds, stillToCome } from "@/lib/run-timeline";
import { ChecksPanel, FilesChanged, noFilesNote, RunTimeline } from "./run-timeline";
import { AgentLogPanel, BuildDigest } from "./agent-log";
import { RunActivity } from "./run-activity";
import { RunLiveTerminal } from "./run-live-terminal";
import { UsageDetails, UsageStats } from "./run-usage";
import { WaitsForList } from "./waits-for";
import { useKeepsTerminals } from "@/lib/run-terminal";
import { usageSides } from "@/lib/run-usage";
import { changesNamed, changeWords, failedEnding, firstSentence, mendText, noChangeFinding, waitsFor, wholeLine, type WaitingChange } from "@/lib/run-ending";
import { VerdictPill } from "@/app/reviewer/labels";
import { reviewHref } from "@/app/reviewer/session/session";
import { planCheckResult, taskPath } from "@/lib/plan-check";

const NO_TRACES: PassTrace[] = [];
/** How long a run's page waits for what stands above its tabs. */
const TOP_WAIT_MS = 700;

/** The shape of a run's page: title, where it is, its steps, the tabs, the first card. */
function RunSkeleton() {
  return (
    <div aria-busy="true" data-testid="run-skeleton">
      <p role="status" className="sr-only">Loading the run…</p>
      <div aria-hidden="true">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="mt-3 h-5 w-24" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        <Skeleton className="mt-8 h-40 w-full rounded-lg" />
        <div className="mt-6 flex gap-6 border-b border-line pb-3">
          {[16, 10, 16, 14, 18].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w * 4}px` }} />)}
        </div>
        <Skeleton className="mt-6 h-32 w-full rounded-lg" />
      </div>
    </div>
  );
}

/** Words people read for each step name the worker records. */
const PASS_LABEL: Record<string, string> = {
  triage: "Triage",
  plan: "Plan",
  implement: "Build",
  test: "Test",
  security: "Security",
  pr: "Pull request",
  // After the pull request: its checks and the run's own look at it. Not the
  // Reviewer, and not "Address PR comments".
  review: "Checks",
  feedback: "Feedback",
  ci_fix: "CI fix",
};

function passLabel(raw: string): string {
  const [base, n] = raw.split(":");
  const word = PASS_LABEL[base] ?? (base.charAt(0).toUpperCase() + base.slice(1)).replace(/_/g, " ");
  return n ? `${word} #${n}` : word;
}

/** The report without its first bold line: the box carries its own heading. */
function reportBody(report: string): string {
  return report.replace(/^\s*\*\*[^*\n]+\*\*\s*\n+/, "");
}

/** The heading over the outside-the-code report, by what the run decided. */
function outsideHeading(status: string, fixLocation?: string | null): string {
  if (status === "needs_outside_change") return "The fix is a change outside the code";
  if (fixLocation === "both") return "Also needed outside the code";
  return "Not sure yet where the fix belongs";
}

/** Still working: keep refreshing. Queued runs are about to start, so they refresh too. */
const isActive = (status: string) => runIsLive(status) || status === "queued";


/** What the server says about a refused run action, and the run to go to instead. */
interface Refused {
  title: string;
  why: string;
  runId?: string;
  /** The run moved on before the press: what the press was for. */
  about?: "files" | "open";
}

/** The server's own reason for a refused action; null when it gave none. */
function refusal(e: unknown, title: string): Refused | null {
  if (!(e instanceof ApiError)) return null;
  // What a machine is asked for answers with `message`.
  const why = e.body?.error ?? ([403, 409, 429].includes(e.status) ? e.body?.message : undefined);
  if (typeof why !== "string" || !why) return null;
  const runId = e.body?.run_id;
  return { title, why, runId: typeof runId === "string" && runId ? runId : undefined };
}

/** Plain words for a failed run action the server gave no reason for. */
function actionError(e: unknown, what: string): string {
  const msg = e instanceof Error ? e.message : "";
  if (msg.includes("403")) return `Only members can ${what}. Ask an admin for member access.`;
  if (msg.includes("429")) return "The monthly token limit is reached, so no new work can start.";
  if (msg.includes("409")) return "This run changed meanwhile. Refresh the page to see where it is now.";
  if (msg.includes("400")) return `This run can't ${what} in its current state. Refresh the page to see where it is now.`;
  return `Couldn't ${what}. Try again in a moment.`;
}

/** A run's four token parts (missing ones count as 0). */
function usageOf(r: RunDetail) {
  return {
    tokens_in: r.tokens_in ?? 0,
    tokens_out: r.tokens_out ?? 0,
    cache_read_tokens: r.cache_read_tokens ?? 0,
    cache_write_tokens: r.cache_write_tokens ?? 0,
  };
}

function formatTokens(n?: number): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function formatDuration(seconds?: number): string {
  return seconds ? sharedDuration(seconds) : "—";
}

export default function RunDetailPage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-6 w-64 mb-2" /><Skeleton className="h-4 w-96 mb-6" /></Page>}>
      <RunDetailOf />
    </Suspense>
  );
}

/** Each run gets a page of its own: an answer about one that comes late never
 *  shows on the next, and nothing one page holds carries over. */
function RunDetailOf() {
  const runId = useSearchParams().get("id") ?? "";
  return <RunDetailInner key={runId} runId={runId} />;
}

/** Whether somebody is typing in a field of the page. */
function typing(): boolean {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

interface TaskItem {
  text: string;
  section: string;
  checked: boolean;
  filePaths: string[];
}

/** Parse openspec tasks markdown into structured checklist items. */
function parseTaskItems(tasks?: string): TaskItem[] {
  if (!tasks) return [];
  const items: TaskItem[] = [];
  let currentSection = "";
  for (const line of tasks.split("\n")) {
    const sectionMatch = line.match(/^#+\s+(.+)/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }
    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)/);
    if (taskMatch) {
      const checked = taskMatch[1] !== " ";
      const text = taskMatch[2].trim();
      // Extract file paths mentioned with backticks
      const paths = Array.from(text.matchAll(/`([^`]+\.[a-z]{1,4}[x]?)`/gi)).map((m) => m[1]);
      items.push({ text, section: currentSection, checked, filePaths: paths });
    }
  }
  return items;
}

/**
 * Whether a task is done: the plan check's word for its file when the run has
 * one (the run's own measure of the branch), else the checklist's own box.
 * Never a guess from file names or the run's status.
 */
function taskDone(task: TaskItem, planCheck: Map<string, boolean> | null): boolean {
  const path = taskPath(task.text);
  return path !== null && planCheck?.has(path) ? planCheck.get(path) === true : task.checked;
}

/** The time now, once a second while `on`: a live elapsed time. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

function RunDetailInner({ runId }: { runId: string }) {
  const jiraSite = useJiraSite();  const searchParams = useSearchParams();
  const router = useRouter();
  // Aborted once the person went to another run or page.
  const visit = useRef<AbortController | null>(null);
  useEffect(() => {
    const now = new AbortController();
    visit.current = now;
    return () => now.abort();
  }, []);
  const left = () => !!visit.current?.signal.aborted;
  const [run, setRun] = useKept<RunDetail | null>(`run:${runId}`, null);
  const [openspec, setOpenspec] = useKept<Openspec | null>(`run-plan:${runId}`, null);
  const openspecLoaded = useRef(false);
  const [loading, setLoading] = useState(!run);
  // "missing" when the gateway says there is no such run, "failed" for anything else.
  const [loadError, setLoadError] = useState<"missing" | "failed" | null>(null);
  const [busy, setBusy] = useState<"retry" | "review" | "reset" | "cancel" | "close" | "reopen" | "close-superseded" | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  // Why the last Retry or Start over was refused: it stays until the next try.
  const [refused, setRefused] = useState<Refused | null>(null);
  // The round whose files were answered for already, though the run may still list them.
  const [filesAnswered, setFilesAnswered] = useState<number | null>(null);
  // Not for good: files that still wait after a while are asked about again.
  useEffect(() => {
    if (filesAnswered === null) return;
    const t = setTimeout(() => setFilesAnswered(null), 30_000);
    return () => clearTimeout(t);
  }, [filesAnswered]);
  const refusedRef = useRef<HTMLDivElement>(null);
  // Whether a look since that refusal said that the run is with a person.
  const seenTaken = useRef(false);
  useEffect(() => {
    seenTaken.current = false;
    if (!refused) return;
    // Focused once for each refusal: a screen reader may not say a box that
    // comes with its text. Never taken from somebody who types.
    if (!typing()) refusedRef.current?.focus({ preventScroll: true });
    refusedRef.current?.scrollIntoView({ block: "nearest" });
  }, [refused]);
  // How reading the plan's documents went. Only "none" (the run has no plan)
  // sends a `?tab=plan` link to the Overview: a read that failed keeps the tab
  // and says so.
  const [planRead, setPlanRead] = useState<"waiting" | "read" | "none" | "failed">(openspec ? "read" : "waiting");
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const { can } = useCan();
  const [catalog, setCatalog] = useState<PluginDef[]>([]);
  const [traces, setTraces] = useKept<PassTrace[]>(`run-traces:${runId}`, NO_TRACES);
  const tracesLoaded = useRef(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [agentLog, setAgentLog] = useKept<AgentLog | null>(`run-log:${runId}`, null);
  const [agentLogFailed, setAgentLogFailed] = useState(false);
  const agentLogLoaded = useRef(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  useEffect(() => { api.getUsage().then(setUsage).catch(() => {}); }, []);
  // Only the catalog is needed: it turns the run's server ids into names.
  useEffect(() => { api.getPluginCatalog().then((c) => setCatalog(c.plugins)).catch(() => {}); }, []);
  // A ticket from a Jira site whose CoderHelm app is older than the latest
  // release: one quiet line saying the run may have missed comments, and why.
  const fromJira = run?.ticket_source === "jira" || run?.trigger?.kind === "jira";
  // Asked for a Jira ticket's run only. The answer is the same for all of them,
  // so the next one has the line there when it is drawn.
  const [jira, setJira] = useKept<{ behind: JiraAppUpdate | null } | null>("jira-app", null);
  const jiraApp = jira?.behind ?? null;
  const [jiraAnswered, setJiraAnswered] = useState(!!jira);
  useEffect(() => {
    if (!fromJira) return;
    let live = true;
    api
      .getJiraAppStatus()
      .then((r) => live && setJira({ behind: r.behind ?? null }))
      .catch(() => {})
      .finally(() => live && setJiraAnswered(true));
    return () => {
      live = false;
    };
  }, [fromJira, setJira]);
  // Any one monthly limit reached stops new work.
  const limitHit = usage ? reachedLimit(usage) : undefined;
  const tokensExceeded = limitHit !== undefined;
  // Retry, review, start over and cancel are member-only on the gateway; a viewer
  // would only ever see them fail. Unknown role (still loading) hides them too.
  const canAct = can("runs");

  const loadPlan = useCallback(() => {
    openspecLoaded.current = true;
    readAgain(() => api.getRunOpenspec(runId))
      .then((d) => {
        setOpenspec(d);
        setPlanRead("read");
      })
      .catch((e: unknown) => {
        openspecLoaded.current = false;
        setPlanRead(errorStatus(e) === 404 ? "none" : "failed");
      });
  }, [runId]);

  const watchedAt = useRef(0);
  const fetchRun = useCallback(() => {
    if (!runId) return Promise.resolve();
    // Every 15 seconds while someone uses the tab, the read says they are
    // looking at the run; a tab left open still refreshes, without saying it.
    const watching = isHere() && Date.now() - watchedAt.current >= 15_000;
    if (watching) watchedAt.current = Date.now();
    return api.getRun(runId, watching)
      .then((r) => {
        setRun(r);
        setLoadError(null);
        if (r.status !== "running" || PASSES.indexOf(r.current_pass ?? "") >= 1) {
          if (!openspecLoaded.current) loadPlan();
        }
        if (r.status !== "running" && r.status !== "queued") {
          if (!tracesLoaded.current) {
            tracesLoaded.current = true;
            readAgain(() => api.getRunTraces(runId)).then((t) => setTraces(t.traces)).catch(() => { tracesLoaded.current = false; });
          }
        }
      })
      .catch((e: unknown) => {
        // A failed refresh keeps the run already on screen.
        // Not this team's, or gone: not even its kept copy stays.
        if (errorStatus(e) === 404) setRun(null);
        setLoadError(errorStatus(e) === 404 ? "missing" : "failed");
      })
      .finally(() => setLoading(false));
  }, [runId, loadPlan]);

  useEffect(() => { fetchRun(); }, [fetchRun]);

  // Keep refreshing while the run is still working.
  useEffect(() => {
    // A cancel reads "Cancelling" until its work has stopped: keep reading.
    if (!run || (!isActive(run.status) && run.cancel_state !== "cancelling")) return;
    const interval = setInterval(fetchRun, run.status === "awaiting_ci" ? 15000 : 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.status, run?.cancel_state, fetchRun]);

  const loadAgentLog = useCallback(() => {
    setAgentLogFailed(false);
    api.getAgentLog(runId).then(setAgentLog).catch(() => { agentLogLoaded.current = false; setAgentLogFailed(true); });
  }, [runId]);

  // A link into the log from before it had its own tab (Details, or no tab,
  // with a step, a search or a filter) lands on the Agent log tab.
  const tabParam = searchParams.get("tab");
  const keepsTerminals = useKeepsTerminals(runId);
  const oldLogLink = (!tabParam || tabParam === "details") && LOG_PARAMS.some((k) => searchParams.has(k));
  useEffect(() => {
    if (!oldLogLink) return;
    const next = new URLSearchParams(searchParams.toString());
    next.set("tab", "log");
    router.replace(`/runs/detail?${next.toString()}`, { scroll: false });
  }, [oldLogLink, searchParams, router]);

  // The log loads the first time its tab opens, and on the Overview for the
  // build's digest; the other tabs never fetch it.
  const onLogTab = tabParam === "log" || oldLogLink;
  const onOverview = !oldLogLink && (!tabParam || tabParam === "overview" || (tabParam === "terminal" && keepsTerminals === false) || !(RUN_TABS as readonly string[]).includes(tabParam));
  const hasBuild = !!run?.pass_history?.some((h) => h.pass.startsWith("implement"));
  const wantsLog = onLogTab || (onOverview && hasBuild);
  useEffect(() => {
    if (!run || agentLogLoaded.current || !wantsLog) return;
    agentLogLoaded.current = true;
    loadAgentLog();
  }, [run, wantsLog, loadAgentLog]);

  // Refresh the agent log every 10s while it is shown and the run is working.
  useEffect(() => {
    if (!wantsLog || !run || !isActive(run.status)) return;
    const interval = setInterval(() => {
      api.getAgentLog(runId).then(setAgentLog).catch(() => {});
    }, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsLog, run?.status, runId]);

  // A video of this pull request alone: only while it is open and changes a page.
  const canAskVideo = !!run?.pr_number && canAct && runCanClose(run.status) && !!run.preview && run.preview.stage !== "not_needed";
  // ⌘K "Close this run" while the run can be closed and the person may.
  const closable = !!run && canAct && runCanClose(run.status);
  const paletteActions = useMemo<PageAction[] | null>(
    () =>
      closable
        ? [{ id: "close-run", label: "Close this run", sub: "Stop it and free its ticket", keywords: ["close", "stop", "done", "duplicate", "not needed"], run: () => setCloseOpen(true) }]
        : null,
    [closable],
  );
  usePaletteActions(paletteActions);

  // Approvals and sign-ins the run's agents asked for: open ones on the overview, the rest in Activity.
  const asks = useRunApprovals(runId, !!run && (isActive(run.status) || run.status === "needs_input"));
  // The elapsed time ticks while the run works or waits.
  const now = useNow(!!run && (isActive(run.status) || run.status === "needs_input"));

  const taskItems = useMemo(() => parseTaskItems(openspec?.tasks), [openspec?.tasks]);
  const planCheck = useMemo(() => planCheckResult(run?.progress_notes), [run?.progress_notes]);

  // Compute the highest pass index ever reached (not just current_pass, which regresses during CI fix cycles)
  const maxPassIdx = useMemo(() => {
    if (!run) return -1;
    let max = PASSES.indexOf(run.current_pass ?? "");
    run.pass_history?.forEach((entry) => {
      const idx = PASSES.indexOf(entry.pass);
      if (idx > max) max = idx;
    });
    return max;
  }, [run?.current_pass, run?.pass_history]);

  // Local runs (the team's local_runs flag): where this run runs, and the
  // run page's words for it. Null when local runs don't touch the run.
  const localFacts = useMemo<RunFacts | null>(
    () =>
      run
        ? {
            title: run.title || "Untitled run",
            ticket: run.ticket_id || run.run_id,
            repo: run.repo || "",
            status: run.status,
            created_at: run.created_at || new Date().toISOString(),
            pr: run.pr_number && run.pr_url ? { number: run.pr_number, url: run.pr_url } : null,
            tasks: taskItems.map((t) => t.text),
            closed_by: run.closed_by ?? null,
            closed_at: run.closed_at ?? null,
            current_pass: run.current_pass ?? null,
            plan_where: planFieldsOf(run).plan_where ?? null,
            cloud_tokens: Object.values(usageOf(run)).reduce((n, v) => n + v, 0),
          }
        : null,
    [run, taskItems],
  );
  const { detail: localRun, placement, me: localMe, reload: reloadLocal, team: teamWork, answered: localAnswered } = useLocalRun(runId, localFacts, !!run && (isActive(run.status) || run.status === "needs_input"));
  // What stands above the tabs comes from three reads. They go out together and
  // the page is drawn once they are back, so the tabs don't move under a
  // click; a slow one is waited for only shortly. A run seen before is drawn at once.
  const [topReady, setTopReady] = useState(!!run);
  const hasRun = !!run;
  const topAnswered = hasRun && localAnswered && (!fromJira || jiraAnswered);
  useEffect(() => {
    if (topReady || !hasRun) return;
    if (topAnswered) {
      setTopReady(true);
      return;
    }
    const t = setTimeout(() => setTopReady(true), TOP_WAIT_MS);
    return () => clearTimeout(t);
  }, [topReady, hasRun, topAnswered]);
  // The date the cloud can start again was written when the round ended. The
  // team may have raised its limit since: then the cloud is there now.
  const roomNow = !!usage && !limitHit;
  const localNow = useMemo(() => (localRun?.cloud_from && roomNow ? { ...localRun, cloud_from: undefined } : localRun), [localRun, roomNow]);
  // A run that ended is told by how it ended, whatever its machine last reported.
  // Closed without a pull request, the run's own words fit; the machine side's speak of one.
  const localDetail = localNow && run && (endedPastMachine(run.status, localNow.state) || ((localNow.state === "closed_unmerged" || localNow.state === "finished") && !localNow.pr)) ? null
    : localNow?.state === "held_files" && filesAnswered === (localNow.round ?? 0) ? { ...localNow, files_answered: true } : localNow;
  const localView = useMemo(() => (localDetail ? localRunView(localDetail) : null), [localDetail]);
  // Given back since, by its machine or in a terminal: what was refused then
  // may be over, and the run itself goes on.
  const wasTaken = useRef(false);
  const wasHeld = useRef(false);
  useEffect(() => {
    const taken = localRun?.state === "taken_over";
    if (taken) seenTaken.current = true;
    else if (seenTaken.current) setRefused(null);
    if (wasTaken.current && !taken) fetchRun();
    wasTaken.current = taken;
    const held = localRun?.state === "held_files";
    if (localRun && !held) setFilesAnswered(null);
    // The files were what stood in the way of Claude.
    if (wasHeld.current && !held) setRefused((r) => (r?.about === "open" ? null : r));
    wasHeld.current = held;
  }, [localRun, fetchRun]);

  if (!runId) {
    return (
      <Page className="space-y-4">
        <Callout variant="neutral" title="No run picked">
          <p>This link has no run in it. Open a run from the runs list.</p>
        </Callout>
      </Page>
    );
  }

  if ((loading && !run) || (run && !topReady)) {
    // The same <Page> as the loaded states, so the column is not remounted.
    return (
      <Page>
        <RunSkeleton />
      </Page>
    );
  }

  if (!run) {
    return (
      <Page className="space-y-4">
        {loadError === "missing" ? (
          <Callout variant="neutral" title="Run not found">
            <p>No run with this id exists for your team. It may belong to another team you are in.</p>
          </Callout>
        ) : (
          <Callout variant="error" title="Couldn't load this run">
            <p>The server didn&apos;t answer. Check your connection and try again.</p>
            <button
              type="button"
              className={`${secondaryButton} mt-2`}
              onClick={() => { setLoading(true); fetchRun(); }}
            >
              Try again
            </button>
          </Callout>
        )}
      </Page>
    );
  }

  const specTabs = openspec
    ? (Object.keys(openspec) as (keyof Openspec)[]).filter((k) => openspec[k] && k !== "tasks")
    : [];
  // The document named in the link (`&doc=spec`), else the proposal, else the
  // first that exists; never an empty one.
  const docParam = searchParams.get("doc") as keyof Openspec | null;
  const activeSpecTab = docParam && specTabs.includes(docParam) ? docParam : specTabs.includes("proposal") ? "proposal" : specTabs[0];
  const hasPlan = specTabs.length > 0;
  // The plan's documents are still on their way: they load once the run is past triage.
  const planPending = !hasPlan && planRead === "waiting" && (run.status !== "running" || PASSES.indexOf(run.current_pass ?? "") >= 1);
  const planFailed = !hasPlan && planRead === "failed";

  const implementStarted = maxPassIdx >= 2 || ["completed", "merged", "failed", "archived", "cancelled", "closed"].includes(run.status);
  const showTaskSidebar = taskItems.length > 0 && implementStarted;
  const filesModified = run.files_modified ?? [];

  // What each action is allowed for, matching the gateway's own checks.
  const canRetry = !run.questions_closed && ["failed", "needs_input", "needs_outside_change", "covered_by_pr", "no_change", "cancelled", "closed"].includes(run.status) && run.current_pass !== "feedback";
  // A closed run is reopened first; the gateway refuses a re-review of it.
  // Offered only when there is something to address: the reviewer asked for
  // changes. (The run doesn't report other people's review comments yet.)
  const canReview =
    !!run.pr_url && !["running", "queued", "merged", "closed"].includes(run.status) && run.pr_review?.verdict === "REQUEST_CHANGES";
  // Starting over closes the pull request: never offered once it is merged.
  const canReset = ["completed", "failed", "needs_input", "needs_outside_change", "covered_by_pr", "no_change", "cancelled", "closed", "success"].includes(run.status);
  // Close is a button while the run works or waits on an answer; otherwise it sits in More.
  const closeAsButton = closable && runCloseIsLikely(run.status);
  const closeInMenu = closable && !closeAsButton;
  // The PR the dialog offers to close as well: open, so not merged or closed already.
  // Each with its own repository: two repositories can each have a #12.
  const runPrs = run.prs ?? [];
  const openPrs = run.status === "merged" ? [] : runPrs.length > 0 ? runPrs.filter((p) => !p.outcome).map((p) => p.pr_number) : run.pr_number ? [...new Set([run.pr_number, ...(run.pr_numbers ?? [])])] : [];
  const limitTitle = limitHit ? `The monthly ${limitName(limitHit.kind)} limit is reached` : undefined;

  // The pull request is open but its last fix round didn't finish: Retry
  // resumes that round on the same run (the gateway's retry path).
  const unfinished = run.round_incomplete ?? null;
  const canResume = !!unfinished?.can_resume && !run.questions_closed;
  const failed = async (e: unknown, title: string, other: string, about?: Refused["about"]) => {
    const said = refusal(e, title);
    // The run may have moved on since the page read it, on its machine too.
    const read = left() ? null : Promise.all([fetchRun(), reloadLocal()]);
    if (said && about && errorStatus(e) === 409) {
      said.about = about;
      // What to say depends on where the run is now; a slow read isn't waited for.
      await Promise.race([read, new Promise((done) => setTimeout(done, 3000))]);
    }
    if (left()) {
      // Another page is open by now: said there in one line, with the run's name.
      const why = said ? said.why.replace(/`/g, "") : other;
      toast(`${run.title || "Untitled run"}: ${title}. ${why}`, "error");
      return;
    }
    // Without a reason, what an earlier press was told isn't this one's.
    setRefused(said);
    if (!said) toast(other, "error");
  };
  const resumeRound = async () => {
    setBusy("retry");
    setRefused(null);
    try {
      await api.retryRun(runId);
      setRun((r) => (r ? { ...r, status: "awaiting_ci", round_incomplete: null } : r));
      toast("Resuming the fix round on the same pull request");
    } catch (e) {
      void failed(e, "The fix round wasn't resumed", actionError(e, "resume this fix round"));
    } finally {
      setBusy(null);
    }
  };
  const retry = async () => {
    setBusy("retry");
    setRefused(null);
    try {
      await api.retryRun(runId);
      toast("Run started again. It shows at the top of the runs list.");
      if (!left()) router.push("/");
    } catch (e) {
      void failed(e, "This run wasn't started again", actionError(e, "start this run again"));
      setBusy(null);
    }
  };
  const review = async () => {
    setBusy("review");
    try {
      await api.reReviewRun(runId);
      setRun((r) => r ? { ...r, status: "running", current_pass: "feedback", error: undefined } : r);
      toast("Reading the pull request comments again");
    } catch (e) {
      toast(actionError(e, "review this pull request again"), "error");
    } finally {
      setBusy(null);
    }
  };
  const reset = async () => {
    const ok = await confirm({
      title: "Start this run over?",
      message: "This closes the pull request, deletes the working branch and starts a new run from scratch. CoderHelm's work on it that isn't merged is lost. A branch with a person's work on it is kept, and nothing starts.",
      confirmLabel: "Start over",
      destructive: true,
      until: visit.current?.signal,
    });
    if (ok !== "primary") return;
    setBusy("reset");
    setRefused(null);
    try {
      await api.resetRun(runId);
      toast("Branch removed. A new run is starting.");
      if (!left()) router.push("/");
    } catch (e) {
      void failed(e, "This run wasn't started over", actionError(e, "start this run over"));
      setBusy(null);
    }
  };
  const closeRun = async (req: CloseRunRequest) => {
    setBusy("close");
    try {
      const r = await api.closeRun(runId, req);
      if (!r.ok) {
        toast(r.message || actionError(new Error(r.error), "close this run"), "error");
        return;
      }
      setCloseOpen(false);
      toast(r.prs_not_closed?.length ? r.message : r.outcome === "already_closed" ? "It was closed already" : "Run closed");
      fetchRun();
    } catch (e) {
      toast(actionError(e, "close this run"), "error");
    } finally {
      setBusy(null);
    }
  };
  const reopen = async () => {
    setBusy("reopen");
    try {
      const r = await api.reopenRun(runId);
      if (!r.ok) {
        toast(r.message || actionError(new Error(r.error), "reopen this run"), "error");
      } else {
        toast("Reopened. Nothing restarted; use Retry to run it again.");
      }
      fetchRun();
    } catch (e) {
      toast(actionError(e, "reopen this run"), "error");
    } finally {
      setBusy(null);
    }
  };
  // Close the ticket's earlier pull request a covered run superseded: only on
  // a person's click (the gateway closes only CoderHelm's own pull request).
  const closeSuperseded = async (n: number) => {
    const ok = await confirm({
      title: `Close #${n}?`,
      message: `#${n} is superseded: this ticket's change is in the pull request the run continued in. Closing it is visible to everyone on the repository; its branch is kept.`,
      confirmLabel: `Close #${n}`,
      until: visit.current?.signal,
    });
    if (ok !== "primary") return;
    setBusy("close-superseded");
    try {
      const r = await api.closeSupersededPr(runId);
      if (!r.ok) {
        toast(r.message || actionError(new Error(r.error), `close #${n}`), "error");
      } else {
        toast(r.message || `Closed #${n}.`);
      }
      fetchRun();
    } catch (e) {
      toast(actionError(e, `close #${n}`), "error");
    } finally {
      setBusy(null);
    }
  };
  const cancel = async () => {
    setBusy("cancel");
    try {
      await api.cancelRun(runId);
      setRun((r) => r ? { ...r, status: "cancelled" } : r);
      toast("Run cancelled");
    } catch (e) {
      toast(actionError(e, "cancel this run"), "error");
    } finally {
      setBusy(null);
    }
  };

  // ── What happened, in one sentence, and the one thing to do next ──
  const prLinks: { url: string; label: string }[] =
    runPrs.length > 1
      ? runPrs.map((p) => ({ url: p.url, label: `Open ${p.repo}#${p.pr_number}` }))
      : run.pr_urls && run.pr_urls.length > 1
      ? run.pr_urls.map((url, i) => ({ url, label: `Open pull request #${run.pr_numbers?.[i] ?? i + 1}` }))
      : run.pr_url
        ? [{ url: run.pr_url, label: run.pr_number ? `Open pull request #${run.pr_number}` : "Open pull request" }]
        : [];
  const done = ["completed", "merged", "success"].includes(run.status);
  const live = runIsLive(run.status) || run.status === "queued" || run.status === "pending";
  // Finished with its pull request still a draft (the gateway clears it once
  // the pull request is ready or closed): held reads "Finished, PR held".
  // An unfinished fix round on the same pull request says so first (Resume).
  const hold = run.draft_hold && ["needs_input", "completed", "success"].includes(run.status) && !(done && run.round_incomplete) ? run.draft_hold : null;
  // Waiting out GitHub's limit while still working; it goes on by itself.
  const githubWait = run.github_wait && live ? run.github_wait.trim().replace(/[.;]\s*$/, "") : "";
  // Asks and stop notes are current while the run works or waits on an answer.
  const asksAreCurrent = live || run.status === "needs_input";
  // What holds the run up for a person: the status card says so, never "Nothing needed".
  const blocking = blockingCount(asks, asksAreCurrent, run.policy_note);
  const hasPr = !!run.pr_number || !!run.pr_url || runPrs.length > 0 || (run.pr_urls?.length ?? 0) > 0;
  // One answer for the steps and the sentence: they can't disagree.
  const currentStep = PASS_LABEL[activePass(runSteps({ currentPass: run.current_pass, status: run.status, passHistory: run.pass_history, hasPr }), run.current_pass)] ?? null;
  const activeIsTriage = (run.current_pass ?? "").startsWith("triage");
  // The timeline, the run's time, and what is still to come.
  const prNumber = run.pr_number ?? runPrs[0]?.pr_number ?? null;
  const prWords = prNumber ? `Pull request #${prNumber}` : "The pull request";
  // Held by the monthly token limit: it starts again by itself, so it never reads as needing a person.
  const pause = run.status === "needs_input" && run.waiting_on?.pause ? run.waiting_on.pause : null;
  // What a run set to wait for another change waits for, and what a plan that found nothing to do found.
  const waiting = waitsFor(run as RunDetail & { waiting_change?: WaitingChange | null });
  const finding = noChangeFinding(run);
  const steps = runTimeline({
    status: run.status,
    current_pass: run.current_pass,
    pass_history: run.pass_history,
    progress_notes: run.progress_notes,
    updated_at: run.updated_at,
    created_at: run.created_at,
    pr_number: prNumber,
    hasPr,
    hold: hold?.kind ?? null,
    questions: run.status === "needs_input" ? run.questions?.length ?? 0 : 0,
    // A paused run's line carries the time in the viewer's zone, not the gateway's UTC.
    waitingOn: pause ? pauseLine(pause) : run.status === "needs_input" && run.waiting_on?.action ? wholeLine(run.waiting_on.action, run.waiting_on.detail) : null,
    paused: !!pause,
    takenOver: !!run.questions_closed,
    closedBy: run.closed_by,
    error: run.error,
    finished: !!finding,
    waitsFor: waiting.length ? changeList(waiting.map((c) => changeWords(c, run.repo))) : null,
  });
  const upcoming = stillToCome({ status: run.status, current_pass: run.current_pass, pass_history: run.pass_history, hasPr });
  const ticking = isActive(run.status) || run.status === "needs_input";
  // The record's time can be its last stretch alone: never less than its steps took.
  const stepSecs = steps.reduce((sum, s) => sum + (s.pass !== "end" && s.ended_at ? spanSeconds(s.started_at, s.ended_at) ?? 0 : 0), 0);
  const runSecs = ticking ? spanSeconds(run.created_at, null, now) : Math.max(run.duration_s ?? 0, stepSecs) || run.duration_s || null;
  const elapsed = runSecs ? (ticking ? `${sharedDuration(runSecs)} so far` : `Took ${sharedDuration(runSecs)}`) : "";
  const checks = run.checks && (run.checks.items?.length || run.checks.counts) ? run.checks : null;
  const reviewLine = run.pr_review?.review_sk ? (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="run-pr-review">
      <span className="text-fg-muted">CoderHelm&apos;s reviewer:</span>
      <VerdictPill verdict={run.pr_review.verdict} />
      {run.pr_review.reviewed_sha && <span className="font-mono text-xs text-fg-muted">on {run.pr_review.reviewed_sha.slice(0, 7)}</span>}
      <Link href={reviewHref(run.pr_review.review_sk)} className="text-info underline-offset-2 hover:underline">
        See the review
      </Link>
    </p>
  ) : null;
  const asked: RunTab = onLogTab ? "log" : (RUN_TABS as readonly string[]).includes(tabParam ?? "") ? (tabParam as RunTab) : "overview";
  // A run without a plan has no Plan tab: a link to it lands on the Overview.
  // While the run is still planning, its plan is what there is to read: it opens there.
  // A plan written on the person's Mac shows live on the Overview, with its steps; there is no plan to read until it's back.
  const planOnMac = planFieldsOf(run).plan_where?.on === "mac" && ["running", "waiting"].includes(planFieldsOf(run).plan_where?.state ?? "");
  const planning = run.status === "running" && (run.current_pass ?? "").startsWith("plan") && !planOnMac;
  const tab: RunTab = (asked === "plan" && !hasPlan && !planPending && !planFailed) || (asked === "terminal" && keepsTerminals === false) ? "overview" : !tabParam && !oldLogLink && planning && hasPlan ? "plan" : asked;
  // The Terminal is the cloud's: work on a person's machine is followed there.
  const shownTabs = RUN_TABS.filter((t) => (t !== "plan" || hasPlan || planFailed || tab === "plan") && (t !== "terminal" || (keepsTerminals && (!localDetail || tab === "terminal"))));
  // Every tab names itself, Overview included: a run still planning opens on
  // its plan when no tab is named, so an unnamed Overview link would land on
  // the Plan tab again.
  const tabHref = (t: RunTab) => runHref(runId, { tab: t });
  const sourceWord = run.ticket_source === "jira" ? "Jira ticket" : run.ticket_source === "alert" ? "Alert" : "Issue";
  // "your-team/web#1234" in "your-team/web" says the repo twice: show "Issue #1234".
  const ticketShort = run.ticket_id && run.repo && run.ticket_id.startsWith(`${run.repo}#`) ? `#${run.ticket_id.slice(run.repo.length + 1)}` : run.ticket_id;
  const usageBySide = usageSides({
    cloud: usageOf(run),
    usage: localRun?.usage,
    tokensLocal: localRun?.tokens_local,
    person: localRun ? { first: localRun.assignee.first, mine: localRun.viewer_is_assignee } : null,
  });
  const openPrButtons = (variant: "primary" | "secondary") =>
    prLinks.map((l) => (
      <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={`${buttonClass(variant)} gap-1.5`}>
        {l.label}
        <ExternalLinkIcon />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    ));
  const retryAs = (variant: "primary" | "secondary") =>
    canAct &&
    canRetry && (
      <button type="button" onClick={retry} disabled={busy !== null || tokensExceeded} title={limitTitle} className={variant === "primary" ? primaryButton : secondaryButton}>
        {busy === "retry" ? "Starting…" : "Retry"}
      </button>
    );
  const retryButton = retryAs("primary");
  const reviewButton = canAct && canReview && (
    <button
      type="button"
      onClick={review}
      disabled={busy !== null || tokensExceeded}
      title={limitTitle ?? "Read the pull request comments again and push fixes"}
      className={secondaryButton}
    >
      {busy === "review" ? "Starting…" : "Address PR comments"}
    </button>
  );
  // A finished run's card says what is true now: never a fix round that isn't running.
  const standing = run.merge_standing ? (done ? finishedStanding(run.merge_standing) : run.merge_standing) : null;
  // One plain line at the top: what the pull request waits on now, and whether it is ready for review.
  // The gateway writes it; an older gateway's run gets the same sentence from its standing and draft hold.
  const topLine =
    hasPr && (done || run.status === "needs_input")
      ? waitingLine({ waiting_line: run.waiting_line, merge_standing: standing, draft_hold: hold, preview: run.preview, checks: run.checks, pr_number: prNumber })
      : "";
  // A finished run whose pull request still waits on checks says so in words, with how long each has run.
  const pendingChecks = hasPr && done ? checkWait(run.checks, prNumber, now) : null;
  const helpLink = (
    <HelpLink item={{ kind: "run", id: runId, label: run.title || undefined, repo: run.repo || undefined }}>Get help with this run</HelpLink>
  );

  let outcome: React.ReactNode;
  if (done && unfinished) {
    outcome = (
      <OutcomeCard
        tone="attention"
        title="Pull request open; the last fix round didn't finish"
        testId="run-outcome"
        actions={
          <>
            {canAct && canResume && (
              <button type="button" onClick={resumeRound} disabled={busy !== null || tokensExceeded} title={limitTitle} className={primaryButton} data-testid="resume-round">
                {busy === "retry" ? "Resuming…" : "Resume"}
              </button>
            )}
            {openPrButtons("secondary")}
          </>
        }
      >
        <div className="space-y-1" data-testid="round-incomplete">
          <p className="[overflow-wrap:anywhere]">{unfinished.reason ? `${unfinished.reason.charAt(0).toUpperCase()}${unfinished.reason.slice(1)}.` : "It stopped before it finished."}</p>
          <p className="text-fg-muted">
            {unfinished.pushed.length && unfinished.wip_branch
              ? `The pull request is unchanged. Its work so far (${unfinished.pushed.length} checkpoint commit${unfinished.pushed.length === 1 ? "" : "s"}) is saved on branch ${unfinished.wip_branch}.`
              : "The pull request is unchanged; the round saved no work before it stopped."}{" "}
            {canAct && canResume ? "Resume continues the round from there with a fresh time budget and pushes it to the pull request as one commit when it's done." : "Ask someone with member access to resume it."}
          </p>
        </div>
      </OutcomeCard>
    );
  } else if (run.status === "failed" && run.codegen_env_missing?.vars.length) {
    // A generator needed public values the repository doesn't set: say which,
    // and where to set them; Retry once they're in.
    const missing = run.codegen_env_missing;
    outcome = (
      <OutcomeCard
        tone="attention"
        title="Generated files couldn't be regenerated"
        testId="run-outcome"
        actions={
          <>
            {canAct && (
              <a
                href={`/settings/repos/codegen?repo=${encodeURIComponent(missing.repo)}&need=${encodeURIComponent(missing.vars.join(","))}`}
                className={primaryButton}
                data-testid="codegen-env-link"
              >
                Set the values
              </a>
            )}
            {retryButton}
          </>
        }
      >
        <div className="space-y-2" data-testid="codegen-env-missing">
          <p className="[overflow-wrap:anywhere]">
            The pull request didn&apos;t open: <Code>{missing.command}</Code> needs public values {missing.repo} doesn&apos;t set for CoderHelm&apos;s sandbox:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {missing.vars.map((v) => (
              <li key={v}>
                <Code>{v}</Code>
              </li>
            ))}
          </ul>
          <p className="text-fg-muted">
            Set them in Settings, Repositories, {missing.repo}, Codegen environment (public values only, never secrets), then retry.
          </p>
        </div>
      </OutcomeCard>
    );
  } else if (run.status === "failed" && run.stop_kind === "tooling" && run.tooling_failure) {
    // The run's own environment failed (a missing dependency or tool): never
    // a question for the ticket. Say exactly which command and what it printed.
    const tf = run.tooling_failure;
    outcome = (
      <OutcomeCard
        tone="attention"
        title="Tooling failure: CoderHelm's own environment failed"
        testId="run-outcome"
        actions={
          <>
            {retryButton}
            {helpLink}
          </>
        }
      >
        <div className="min-w-0 space-y-2" data-testid="tooling-failure">
          {tf.error.includes("blocked by the sandbox network allowlist") ? (
            <p data-testid="tooling-network-blocked">
              This is not a problem with the change. A command CoderHelm ran couldn&apos;t reach a host the sandbox&apos;s network allowlist doesn&apos;t list. Add the host to the{" "}
              <Link href="/settings/agents?tab=advanced" className="underline underline-offset-2">
                sandbox network list
              </Link>
              , then retry.
            </p>
          ) : (
            <p>This is not a question for the ticket. A command CoderHelm ran failed for want of a dependency or a tool, and installing and trying again didn&apos;t fix it.</p>
          )}
          <CodeBlock code={tf.command} lang="bash" title="Command" wrap testId="tooling-command" />
          <CodeBlock code={tf.error} title="Error" wrap testId="tooling-error" />
          {!!tf.tried?.length && (
            <>
              <p className="text-sm font-medium text-fg">Tried first</p>
              <ul className="list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere]">
                {tf.tried.map((t) => (
                  <li key={t}>
                    <InlineMarkdown>{t}</InlineMarkdown>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </OutcomeCard>
    );
  } else if (run.status === "no_change" || finding) {
    // The plan found the code already does it: the reason, in full, is the
    // outcome, with what it checked and the decision on an open pull request.
    // A person who cancelled it as it finished still reads what it found.
    const nc = run.no_change;
    const pr = nc?.open_pr;
    // The pull request that already did it, when the reason names it.
    const did = changesNamed(finding ?? "", run.repo, run.ticket_id).filter((c) => c.pr && c.pr !== pr?.number && prUrl(c.repo, c.pr));
    const issue = run.ticket_source === "github" ? /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(run.ticket_id ?? "") : null;
    const ticketLink = issue ? issueUrl(issue[1], issue[2]) : ticketUrl(run.ticket_id, jiraSite);
    outcome = (
      <OutcomeCard
        tone="neutral"
        title={did.length === 1 ? `No change needed: pull request #${did[0].pr} already did it` : "No change needed"}
        testId="run-outcome"
        next="Close the ticket if this covers it. If something is still missing, say what on the ticket, then retry."
        actions={
          <>
            {did.map((c, i) => (
              <a key={`${c.repo}#${c.pr}`} href={prUrl(c.repo, c.pr) ?? undefined} target="_blank" rel="noopener noreferrer" className={`${i === 0 ? primaryButton : secondaryButton} gap-1.5`} data-testid="no-change-did">
                Open pull request #{c.pr}
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ))}
            {pr?.url && (
              <a href={pr.url} target="_blank" rel="noopener noreferrer" className={secondaryButton} data-testid="no-change-pr-link">
                Open #{pr.number}
              </a>
            )}
            {ticketLink && (
              <a href={ticketLink} target="_blank" rel="noopener noreferrer" className={`${secondaryButton} gap-1.5`} data-testid="no-change-ticket">
                {issue ? "Open the issue on GitHub" : "Open the ticket in Jira"}
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            {retryAs("secondary")}
          </>
        }
      >
        <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]" data-testid="no-change">
          <div data-testid="no-change-reason" className="text-fg">
            <Markdown>{finding || "The plan found the code already does what was asked."}</Markdown>
          </div>
          {run.status === "cancelled" && <p className="text-fg-muted" data-testid="no-change-cancelled">This run was cancelled just as its plan finished. This is what the plan found.</p>}
          {!!nc?.checks?.length && (
            <>
              <p className="text-sm font-medium text-fg">What it checked</p>
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="no-change-checks">
                {nc.checks.map((c) => (
                  <li key={c}>
                    <InlineMarkdown>{c}</InlineMarkdown>
                  </li>
                ))}
              </ul>
            </>
          )}
          {pr && (
            <p data-testid="no-change-pr" data-verdict={pr.verdict} className="text-fg-secondary">
              <InlineMarkdown>{pr.line || `Pull request #${pr.number}: ${pr.verdict === "keep" ? "stays open" : "no longer needed"}.`}</InlineMarkdown>
            </p>
          )}
        </div>
      </OutcomeCard>
    );
  } else if (run.status === "covered_by_pr") {
    const cb = run.covered_by;
    const kind = cb?.outcome ?? "";
    const carried = cb?.carried;
    const sup = cb?.superseded;
    // The work is in the covering pull request: Retry isn't what's next.
    const done = kind === "continued" || kind === "complete";
    const title = !cb
      ? "Already being fixed in an open pull request"
      : kind === "continued"
        ? `Continued in #${cb.number}`
        : kind === "complete"
          ? `#${cb.number} already has everything this ticket asks for`
          : kind === "person"
            ? `Covered by ${cb.author || "a person"}'s pull request #${cb.number}`
            : `Already being fixed in #${cb.number}`;
    {
      outcome = (
        <OutcomeCard
          tone="neutral"
          title={title}
          testId="run-outcome"
          actions={
            <>
              {cb?.url && (
                <a href={cb.url} target="_blank" rel="noopener noreferrer" className={done ? primaryButton : secondaryButton} data-testid="covered-by-link">
                  Open #{cb.number}
                </a>
              )}
              {canAct && sup && !sup.closed && done && (
                <button type="button" onClick={() => closeSuperseded(sup.number)} disabled={busy !== null} className={secondaryButton} data-testid="close-superseded">
                  Close #{sup.number}
                </button>
              )}
              {!done && retryButton}
            </>
          }
        >
          <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]" data-testid="covered-by">
            {cb && (
              <p>
                <span className="font-medium text-fg">{cb.title || `${cb.repo}#${cb.number}`}</span>
                {cb.author ? <> by {cb.author}</> : null}
              </p>
            )}
            {cb?.reason && <p className="text-fg-secondary">{cb.reason}</p>}
            {carried && (carried.commits ?? 0) > 0 && (
              <p data-testid="covered-carried">
                Carried over: {carried.commits} commit{carried.commits === 1 ? "" : "s"} onto <Code>{carried.branch}</Code>
                {carried.rebuilt ? " (rebuilt on it)" : ""}
                {carried.files?.length ? <>, changing {carried.files.slice(0, 6).map((f, i) => <span key={f}>{i > 0 ? ", " : ""}<Code>{f}</Code></span>)}{carried.files.length > 6 ? ` and ${carried.files.length - 6} more` : ""}</> : null}
                .
              </p>
            )}
            {!!cb?.open_items?.length && (
              <div data-testid="covered-open-items">
                <p className="text-sm font-medium text-fg">Still open for this ticket in #{cb.number}</p>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {cb.open_items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            )}
            {sup && (
              <p data-testid="covered-superseded">
                {sup.url ? <a href={sup.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">#{sup.number}</a> : <>#{sup.number}</>}
                {sup.closed
                  ? <> is closed{sup.closed_by ? <> by {sup.closed_by}</> : null}: superseded by #{cb?.number}.</>
                  : <> is superseded by #{cb?.number}, which carries this ticket&apos;s change. It stays open until someone closes it: CoderHelm doesn&apos;t close a pull request by itself.</>}
              </p>
            )}
            <p className="text-fg-muted">
              {cb?.note
                ? cb.note
                : "CoderHelm built no second fix and linked this pull request on the ticket. If the ticket needs a separate change, say so on the ticket, then retry."}
            </p>
          </div>
        </OutcomeCard>
      );
    }
  } else if (run.status === "failed") {
    const why = run.error ? sanitizeError(run.error) : "";
    const ending = failedEnding({
      error: why,
      current_pass: run.current_pass,
      repo: run.repo,
      ticket_id: run.ticket_id,
      pr_number: prNumber,
      hasPr,
      checks: run.checks,
      canRetry: canAct && canRetry,
      step: currentStep,
    });
    const first = ending.waits.find((c) => c.pr && prUrl(c.repo, c.pr));
    outcome = (
      <OutcomeCard
        tone={ending.kind === "waits" || ending.kind === "limit" ? "waiting" : "danger"}
        title={ending.title}
        testId="run-outcome"
        next={ending.next}
        details={why ? mendText(why) : undefined}
        actions={
          <>
            {first && (
              <a href={prUrl(first.repo, first.pr) ?? undefined} target="_blank" rel="noopener noreferrer" className={`${primaryButton} gap-1.5`} data-testid="ending-open-change">
                Open pull request #{first.pr}
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            {first ? retryAs("secondary") : retryButton}
            {openPrButtons("secondary")}
            {helpLink}
          </>
        }
      >
        {ending.why && (
          <p className="[overflow-wrap:anywhere]" data-testid="run-failure-reason">
            {ending.why}
          </p>
        )}
        <WaitsForList changes={ending.waits} />
        {reviewLine && <div className="pt-1">{reviewLine}</div>}
      </OutcomeCard>
    );
  } else if (run.status === "closed") {
    outcome = (
      <OutcomeCard tone="neutral" title="This run was closed" testId="run-outcome">
        <div className="space-y-1" data-testid="closed-note">
        <p className="[overflow-wrap:anywhere]">
          Closed{run.closed_by ? <> by <span className="font-medium text-fg">{run.closed_by}</span></> : null}
          {run.close_reason ? <> · {run.close_reason}</> : null}
          {run.closed_at ? <> · <Time iso={run.closed_at} /></> : null}
        </p>
        <p className="text-fg-muted">Nothing restarts it by itself. A reopened or edited ticket starts a new run.</p>
        {canAct && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={reopen} disabled={busy !== null} className={secondaryButton}>
              {busy === "reopen" ? "Reopening…" : "Reopen"}
            </button>
          </div>
        )}
        </div>
      </OutcomeCard>
    );
  } else {
    // Where the named thing is done, when that isn't the run's own pull request.
    const waitUrl = run.waiting_on?.url ?? "";
    const elsewhere = waitUrl && !prLinks.some((l) => waitUrl.startsWith(l.url)) ? waitUrl : null;
    // `body` is one sentence; `content` is a block of its own (a form, a list).
    // `who`: whether a person must act now ("you") or nothing is needed ("none").
    const look: { tone: OutcomeTone; title: string; body: React.ReactNode; content?: React.ReactNode; actions?: React.ReactNode; next?: React.ReactNode; who?: "you" | "none" | "self" } =
      hold
        ? {
            // Finished, and the pull request stays a draft: why, and what to do about each reason.
            // Never "Finished": the work isn't handed over while the pull request is held.
            tone: hold.kind === "failed" ? "attention" : "waiting",
            title:
              hold.kind === "failed"
                ? `${prWords} couldn't be marked ready`
                : hold.kind === "waiting"
                  ? `${prWords} stays a draft for now`
                  : hold.reasons.length > 1
                    ? `${prWords} is a draft: ${hold.reasons.length} things to deal with`
                    : `${prWords} is a draft: 1 thing to deal with`,
            // One state: a person only for a reason the platform types as a person's.
            who: holdNeedsPerson(hold) ? "you" : "none",
            next:
              hold.kind === "waiting"
                ? "CoderHelm checks again by itself and marks it ready for review once this clears."
                : hold.kind === "failed"
                  ? "CoderHelm asks GitHub again within the hour; nothing is needed from you."
                  : holdNeedsPerson(hold)
                    ? "Once each item is dealt with, CoderHelm checks again and marks it ready for review."
                    : "CoderHelm settles each item itself, checks again and marks it ready for review.",
            // The summary repeats the first reason word for word; it shows only when there are no reasons.
            body: hold.reasons.length === 0 ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="draft-hold-summary">{hold.summary}</span> : null,
            content: (hold.reasons.length > 0 || (run.status === "needs_input" && !!run.questions?.length)) && (
              <>
              {hold.reasons.length > 0 && (
              <ul className="mt-2 space-y-2" data-testid="draft-hold-reasons" aria-label="Why the pull request is held">
                {hold.reasons.map((r, i) => (
                  <li key={i} className="min-w-0 rounded-md border border-line bg-inset px-3 py-2 [overflow-wrap:anywhere]">
                    <p className="font-medium text-fg">
                      <InlineMarkdown>{r.what}</InlineMarkdown>
                    </p>
                    {/* A wait has nothing for a person to do: never an empty "What to do:". */}
                    {r.todo?.trim() ? (
                      <p className="mt-0.5 text-fg-secondary" data-testid="draft-hold-todo">
                        <span className="text-fg-muted">What to do: </span>
                        <InlineMarkdown>{r.todo}</InlineMarkdown>
                      </p>
                    ) : null}
                  </li>
                ))}
                {hold.since && (
                  <li className="list-none text-xs text-fg-muted">
                    Held since <Time iso={hold.since} />
                  </li>
                )}
              </ul>
              )}
              {/* A held run can also have asked something: the hold never hides the questions. */}
              {run.status === "needs_input" && !!run.questions?.length && (
                <div className="mt-3">
                  <RunQuestions run={run} canAnswer={canAct} limitTitle={limitTitle} onAnswered={fetchRun} />
                </div>
              )}
              </>
            ),
            actions: (
              <>
                {openPrButtons("primary")}
                {retryAs("secondary")}
              </>
            ),
          }
        : githubWait
          ? {
              // GitHub's limit or an outage: the run goes on by itself at the time given.
              tone: "waiting",
              title: "Waiting for GitHub",
              who: "none",
              body: (
                <span className="[overflow-wrap:anywhere]" data-testid="github-wait">
                  {githubWait}. Nothing is needed from you.
                </span>
              ),
              actions: openPrButtons("secondary"),
            }
          : run.status === "merged"
        ? { tone: "success", title: "Done. The change was merged.", body: "The pull request is merged, so the change is in.", who: "none", actions: openPrButtons("secondary") }
        : done
          ? standing && prLinks.length
            ? {
                // The gateway says where the pull request stands and why: a person is named only for the team's own rule.
                tone: READY_FOR_PERSON.has(standing.code) || ["merged", "merging"].includes(standing.code) ? "success" : standing.needs_person ? "attention" : standing.code === "closed" ? "neutral" : "waiting",
                title: standingTitle(standing, prWords),
                body: (
                  <span className="[overflow-wrap:anywhere]" data-testid="merge-standing" data-code={standing.code}>
                    <InlineMarkdown>{standing.text}</InlineMarkdown>
                  </span>
                ),
                who: standing.needs_person ? "you" : "none",
                next: standing.next ? <InlineMarkdown>{standing.next}</InlineMarkdown> : undefined,
                actions: (
                  <>
                    {openPrButtons("primary")}
                    {standingLink(standing)}
                    {reviewButton}
                  </>
                ),
              }
            : {
              // An older gateway doesn't say where the pull request stands.
              tone: "success",
              title: prLinks.length ? `${prWords} is ready for review` : "Done.",
              body: prLinks.length ? "CoderHelm finished the work on it, checked it, and named anything it deferred and why." : "CoderHelm finished this work.",
              who: prLinks.length ? "you" : "none",
              next: prLinks.length ? "Merging it is your team's call: review it and merge." : undefined,
              actions: (
                <>
                  {openPrButtons("primary")}
                  {reviewButton}
                </>
              ),
            }
          : run.status === "awaiting_ci"
            ? {
                tone: "waiting",
                title: hasPr ? `${prWords} is open; waiting for its checks` : "Waiting for the checks",
                body: checks ? <span data-testid="checks-line">{checksSentence(checks)}.</span> : "CoderHelm is watching the checks on GitHub.",
                who: "none",
                next: "If a check fails, CoderHelm fixes it and pushes again. When they pass, it hands the pull request over for review.",
                actions: openPrButtons("secondary"),
              }
            : run.status === "needs_input" && run.questions_closed
              ? { tone: "neutral", title: "Someone is working on this run", body: <span data-testid="questions-closed">{run.questions_closed}</span>, actions: prLinks.length ? openPrButtons("secondary") : undefined }
            : run.status === "needs_input" && run.questions?.length
              ? {
                  tone: "waiting",
                  title: "CoderHelm needs your answer",
                  who: "you",
                  body: null,
                  content: (
                    <RunQuestions
                      run={run}
                      canAnswer={canAct}
                      limitTitle={limitTitle}
                      retry={
                        canAct && canRetry ? (
                          <button type="button" onClick={retry} disabled={busy !== null || tokensExceeded} title={limitTitle} className={`${secondaryButton} ${fullWidthOnPhone}`}>
                            {busy === "retry" ? "Starting…" : "Retry"}
                          </button>
                        ) : undefined
                      }
                      onAnswered={fetchRun}
                    />
                  ),
                  actions: undefined,
                }
              : pause
              ? {
                  // The token limit holds it: no person, no Retry. It starts again by itself.
                  tone: "info",
                  title: pauseLabel(pause.kind) ?? "Paused",
                  who: "self",
                  body: <span className="[overflow-wrap:anywhere]" data-testid="run-pause-line">{pauseLine(pause)}</span>,
                  actions:
                    pause.kind === "plan_limit" ? (
                      <Link href={can("billing.manage") ? "/settings/billing/upgrade" : "/settings/billing#usage"} className={can("billing.manage") ? buttonClass("primary") : secondaryButton} data-testid="run-pause-upgrade">
                        {can("billing.manage") ? "Upgrade to Team" : "See usage"}
                      </Link>
                    ) : pause.kind === "no_model_key" ? (
                      can("model_provider") ? (
                        <Link href="/settings/models" className={buttonClass("primary")} data-testid="run-pause-model">
                          Connect your model provider
                        </Link>
                      ) : undefined
                    ) : (
                      <Link href={pause.settings_path?.startsWith("/") && !pause.settings_path.startsWith("//") ? pause.settings_path : "/settings/budget"} className={secondaryButton} data-testid="run-pause-settings">
                        Token limit settings
                      </Link>
                    ),
                }
              : run.status === "needs_input" && run.waiting_on?.action
              ? {
                  // A named wait: what to do, why, and where.
                  tone: "waiting",
                  title: wholeLine(run.waiting_on.action, run.waiting_on.detail),
                  who: "you",
                  body: run.waiting_on.detail ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{sanitizeError(run.waiting_on.detail)}</span> : null,
                  actions: (
                    <>
                      {/* One main button: where the named thing is done; the pull request beside it when it isn't there. */}
                      {elsewhere && (
                        <a href={elsewhere} target="_blank" rel="noopener noreferrer" className={`${buttonClass("primary")} gap-1.5`} data-testid="waiting-on-open">
                          {isGithubUrl(elsewhere) ? "Open on GitHub" : "Open"}
                          <ExternalLinkIcon />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      )}
                      {openPrButtons(elsewhere ? "secondary" : "primary")}
                      {retryAs(elsewhere || prLinks.length ? "secondary" : "primary")}
                    </>
                  ),
                }
              : run.status === "needs_input"
              ? {
                  tone: "waiting",
                  title: "CoderHelm needs more detail",
                  who: "you",
                  body: run.error ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{sanitizeError(run.error)}</span> : null,
                  next: "Add the missing detail to the ticket, then retry.",
                  actions: retryButton,
                }
              : run.status === "retried" && run.answers?.length
              ? {
                  tone: "neutral",
                  title: "Answered. CoderHelm is continuing in a new run.",
                  body: null,
                  content: <RunAnswered run={run} />,
                  actions: undefined,
                }
              : run.status === "awaiting_change"
                ? {
                    // Held until another ticket's pull request merges: which, and where that work is.
                    tone: "waiting",
                    title: `Waiting for ${waiting.length ? changeList(waiting.map((c) => changeWords(c, run.repo))) : "another change"} to merge`,
                    who: "none",
                    body: "This ticket builds on work that isn't merged yet.",
                    content: <WaitsForList changes={waiting} />,
                    next: "This run goes on by itself once it merges.",
                    actions: undefined,
                  }
              : run.status === "awaiting_setup"
                ? { tone: "waiting", title: "Waiting for AWS access", body: "The team's AWS role can't read what this run needs yet. Settings shows the one update to apply; once it's applied, this run starts again by itself and finishes.", actions: undefined }
              : run.status === "needs_outside_change"
                ? { tone: "attention", title: "The fix is a change outside the code", body: "The code works as designed. What to change, and where, is below.", actions: undefined }
                : run.status === "cancelled"
                  ? { tone: "neutral", title: "This run was cancelled", body: `Nothing more happens unless you retry it.${run.branch ? ` Its work so far is on branch ${run.branch}.` : ""}`, actions: retryButton }
                  : live && blocking > 0
                    ? {
                        tone: "waiting",
                        title: "CoderHelm is waiting on you",
                        body: run.policy_note
                          ? `It stopped${currentStep ? ` during the ${currentStep.toLowerCase()} step` : ""}: ${firstSentence(run.policy_note)}`
                          : `${blocking === 1 ? "An approval below needs your answer" : `${blocking} approvals below need your answer`} before it goes on${currentStep ? ` with the ${currentStep.toLowerCase()} step` : ""}.`,
                        who: "you",
                        actions:
                          canAct && run.status === "running" ? (
                            <button type="button" onClick={cancel} disabled={busy !== null} className={dangerButton}>
                              {busy === "cancel" ? "Cancelling…" : "Cancel run"}
                            </button>
                          ) : undefined,
                      }
                  : live
                    ? {
                        tone: "live",
                        title: run.status === "running" ? "CoderHelm is working on this" : "About to start",
                        body: run.status === "running" && currentStep ? `${activeIsTriage ? "Now reading the ticket" : `Now on the ${currentStep.toLowerCase()} step`}. This page updates by itself.` : "This page updates by itself.",
                        who: "none",
                        actions:
                          canAct && run.status === "running" ? (
                            <button type="button" onClick={cancel} disabled={busy !== null} className={dangerButton}>
                              {busy === "cancel" ? "Cancelling…" : "Cancel run"}
                            </button>
                          ) : undefined,
                      }
                    : { tone: "neutral", title: runStatusLabel(run.status), body: null, actions: undefined };
    outcome = (
      <OutcomeCard tone={look.tone} title={look.title} testId="run-outcome" actions={look.actions} next={look.next} who={look.who}>
        {look.body && <p>{look.body}</p>}
        {look.content}
        {reviewLine && <div className="pt-1">{reviewLine}</div>}
      </OutcomeCard>
    );
  }

  const more = canAct
    ? [
        closeInMenu ? { label: "Close run…", onSelect: () => setCloseOpen(true) } : null,
        canReset ? { label: "Start over from scratch…", onSelect: reset } : null,
      ].filter((x): x is { label: string; onSelect: () => void } => !!x)
    : [];

  // The plan check measures the tasks that name a file; with no such result a
  // finished run's checklist can be stale, so it says where the work is
  // instead of showing boxes nobody ticked.
  const isDone = (t: TaskItem) => taskDone(t, planCheck);
  const doneCount = taskItems.filter(isDone).length;
  const planCovers = !!planCheck && taskItems.some((t) => {
    const p = taskPath(t.text);
    return p !== null && planCheck.has(p);
  });
  const doneIn = !planCovers && done && hasPr && doneCount < taskItems.length ? (prNumber ? `Done in pull request #${prNumber}` : "Done in the pull request") : null;
  const tasksCard = showTaskSidebar ? (
    <TasksCard items={taskItems} done={isDone} doneCount={doneCount} doneIn={doneIn} />
  ) : null;

  return (
    <Page>
      {loadError === "failed" && (
        <p role="status" className="mb-3 text-sm text-warn">Couldn&apos;t refresh this run. What you see may be out of date.</p>
      )}

      <PageHeader
        detail
        title={run.title || "Untitled run"}
        status={
          localView ? (
            <LocalStatus view={localView} />
          ) : <RunStatusBadge
            status={run.status}
            cancelState={run.cancel_state}
            draftHold={hold?.kind}
            waitingOn={!run.questions?.length && !!run.waiting_on?.action}
            pause={pause?.kind}
            takenOver={!!run.questions_closed}
            heldOn={run.status === "needs_input" || hold ? runHeldOn([...(hold?.reasons ?? []).map((r) => r.what), run.status === "needs_input" ? run.waiting_on?.detail : null]) : null}
            unfinishedRound={!!run.round_incomplete && ["completed", "success"].includes(run.status)}
          />
        }
        lead={
          <span className="[overflow-wrap:anywhere]">
            {repoChosen(run.repo) ? run.repo : (placement?.repos?.length ?? 0) > 1 ? "Choosing repositories…" : "Choosing a repository…"}
            {run.trigger ? (
              <>
                {" · "}
                <RunTriggerLine trigger={run.trigger} title={run.title} className="align-baseline" />
              </>
            ) : ticketShort ? (
              ` · ${sourceWord} ${ticketShort}`
            ) : (
              ""
            )}
            {run.created_at ? <> · started <Time iso={run.created_at} /></> : null}
          </span>
        }
        actions={
          <>
            <Link
              href={`/chat?run=${encodeURIComponent(run.run_id)}&title=${encodeURIComponent((run.title || "").slice(0, 120))}`}
              className={secondaryButton}
              data-testid="ask-chat-about-run"
            >
              Ask Chat
            </Link>
            {canAct && closeAsButton ? (
              <button type="button" onClick={() => setCloseOpen(true)} disabled={busy !== null} className={secondaryButton}>
                Close run
              </button>
            ) : null}
          </>
        }
        more={more.length ? more : undefined}
      />

      {refused && !(refused.about === "files" && localDetail?.state === "held_files" && !localDetail.files_answered) && (
        <div ref={refusedRef} tabIndex={-1} className="mt-4 scroll-mt-20 rounded-lg">
          <Callout
            variant={refused.about === "files" ? "neutral" : "warning"}
            title={refused.about !== "files" ? refused.title : RUN_OVER.includes(run.status) ? "This run is over" : "Already decided"}
            testId="run-refused"
            actions={
              refused.runId && refused.runId !== run.run_id ? (
                <Link href={runHref(refused.runId)} className={secondaryButton}>
                  Open that run
                </Link>
              ) : undefined
            }
          >
            <p className="[overflow-wrap:anywhere]">
              <InlineMarkdown>{refused.about === "open" && localDetail?.state === "held_files" && localDetail.viewer_is_assignee ? "Decide below which files to keep. Then you can open Claude." : refused.why}</InlineMarkdown>
            </p>
          </Callout>
        </div>
      )}

      {fromJira && jiraApp?.run_note && (
        <p className="mt-2 text-sm text-fg-muted" data-testid="run-jira-app-note">
          {jiraApp.run_note}
          {(jiraApp.install_url || jiraApp.manage_url) && (
            <>
              {" "}
              <a href={jiraApp.install_url || jiraApp.manage_url} target="_blank" rel="noopener noreferrer" className="text-info underline-offset-2 hover:underline">
                {jiraApp.install_url ? "Update the app" : "Open Atlassian Administration"}
              </a>
            </>
          )}
        </p>
      )}

      {/* Where it codes. A run on a machine has its own panel saying so (the
          header's machine chip, its headline and "Why here"), and so has a run
          in the cloud that can move to the viewer's Mac: not twice. */}
      {placement && !(localDetail && (placement.executor === "local" || localView?.outcome.actions.some((a) => a.id === "local"))) && (
        <RunWhere runId={run.run_id} repo={repoChosen(run.repo) ? run.repo : undefined} placement={placement} done={!asksAreCurrent} several={(localMe?.machines ?? []).filter((m) => m.state !== "removed" && m.state !== "left").length > 1} onChanged={() => void reloadLocal()} />
      )}

      {topLine && (
        <p className="mt-4 text-sm font-medium text-fg [overflow-wrap:anywhere]" data-testid="run-waiting-line">
          <WithPrLink line={topLine} number={prNumber} url={run.pr_url} />
        </p>
      )}

      {pendingChecks && (
        <div className="mt-2 space-y-1 text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="run-checks-wait">
          <p data-testid="run-checks-wait-line">
            {pendingChecks.line}{" "}
            {run.pr_url && (
              <a href={`${run.pr_url.replace(/\/$/, "")}/checks`} target="_blank" rel="noopener noreferrer" className="text-info underline-offset-2 hover:underline">
                See the checks on GitHub<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </p>
          {pendingChecks.slow && <p data-testid="run-checks-wait-slow">{pendingChecks.slow}</p>}
        </div>
      )}
      {hold?.until && done && (
        <p className="mt-2 text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="run-hold-until">{hold.until}</p>
      )}

      {teamWork && <TeamWorkLine team={teamWork} />}
      <RunPlanLine
        runId={runId}
        status={run.status}
        plan={planFieldsOf(run).plan_where}
        models={planFieldsOf(run).models}
        own={localRun?.viewer_is_assignee ? machineInText(localRun) : undefined}
        told={localDetail?.state === "planning_here" ? (writesPlan(localDetail) ? "where" : "all") : undefined}
        past={!["running", "pending", "queued"].includes(run.status) || (!!run.current_pass && !/^(?:triage|plan)/.test(run.current_pass))}
        canMove={canAct && !!localMe?.machines.length && (localDetail ? localDetail.viewer_is_assignee : true)}
        onChanged={() => { void fetchRun(); void reloadLocal(); }}
      />

      <div className="mt-6">
        {localDetail ? (
          <LocalOutcome
            detail={localDetail}
            me={localMe}
            onChanged={() => {
              // What was refused before may be over: given back, for one.
              setRefused(null);
              void fetchRun();
              void reloadLocal();
            }}
            onAnswered={() => setFilesAnswered(localDetail.round ?? 0)}
            onFailed={(e, title, about) => {
              if (about === "files" && errorStatus(e) === 409) setFilesAnswered(localDetail.round ?? 0);
              return failed(e, title, "Couldn't do that just now. Try again in a moment.", about);
            }}
            onClose={() => setCloseOpen(true)}
            hasPr={runPrs.length > 0 || !!run.pr_number}
            question={run.status === "needs_input" && !!run.questions?.length ? <RunQuestions told run={run} canAnswer={canAct} limitTitle={limitTitle} onAnswered={() => { void fetchRun(); void reloadLocal(); }} /> : undefined}
          />
        ) : outcome}
      </div>

      <Tabs
        label="Run views"
        selectAbove={3}
        value={tab}
        items={shownTabs.map((t) => ({ value: t, label: RUN_TAB_LABEL[t], href: tabHref(t) }))}
      />

      <CloseRunDialog open={closeOpen} onOpenChange={setCloseOpen} count={1} prNumbers={openPrs} tickets={[{ source: run.ticket_source, id: run.ticket_id }]} takenOver={localDetail?.state === "taken_over" ? (!localDetail.viewer_is_assignee ? "someone" : localDetail.claude_here?.no_copy ? "you_no_copy" : "you") : run.questions_closed ? "someone" : null} busy={busy === "close"} onConfirm={closeRun} />

      {tab === "overview" && localDetail && (
        <LocalOverview
          detail={localDetail}
          onChanged={() => void reloadLocal()}
          usage={<UsageStats sides={usageBySide} href={tabHref("details")} />}
          top={<WaitingOnYou data={asks} live={asksAreCurrent} note={run.policy_note} prompts={run.sign_in_prompts} canConnectForTeam={can("integrations")} />}
          bottom={
            <>
              <RunPreviewPanel preview={run.preview} />
              <RunUiProofPanel proof={run.ui_proof} runId={run.run_id} canAsk={canAskVideo} onAsked={() => void fetchRun()} />
              <RuleProposals runId={runId} title="Rules from the review of this run" />
              <RunOutputs runId={runId} status={run.status} focus={searchParams.get("output")} />
            </>
          }
          files={(filesModified.length > 0 || hasPr) ? <FilesChanged files={filesModified} live={live} hasPr={hasPr} prNumber={prNumber} diffUrl={prLinks.length === 1 && run.pr_url ? `${run.pr_url.replace(/\/$/, "")}/files` : undefined} /> : undefined}
        />
      )}
      {tab === "overview" && localDetail && <RunTerminal detail={localDetail} canAct={canAct} />}

      {tab === "overview" && !localDetail && (
        <div className="mt-6 space-y-6" data-testid="run-tab-overview">
          {/* What waits on a person comes first, before the steps and the numbers. */}
          <WaitingOnYou data={asks} live={asksAreCurrent} note={run.policy_note} prompts={run.sign_in_prompts} canConnectForTeam={can("integrations")} />
          {/* One grid with or without the tasks card, so the cards and the row of numbers under them keep the page's gap-6. */}
          <div className={`grid gap-6 ${tasksCard ? "lg:grid-cols-[minmax(0,1fr)_18rem]" : ""}`}>
            <div className="min-w-0 lg:col-start-1">
              <RunTimeline
                steps={steps}
                now={now}
                elapsed={elapsed}
                heading={
                  run.status === "running" || run.status === "queued" || run.status === "pending"
                    ? "Working on it"
                    : run.status === "awaiting_ci"
                      ? "Waiting for the checks"
                      : pause
                        ? pause.kind === "token_room" ? "Waiting for token room" : pause.kind === "daily_limit" ? "Paused by a daily limit" : pause.kind === "plan_limit" ? "Waiting for the Free plan's limit" : pause.kind === "no_model_key" ? "Waiting for a model key" : "Paused by the token limit"
                        : run.status === "needs_input"
                        ? "Waiting on a person"
                        : "What CoderHelm did"
                }
                live={run.status === "running" || run.status === "queued"}
                upcoming={upcoming}
                build={
                  agentLog ? (
                    <BuildDigest
                      log={agentLog}
                      traces={traces}
                      live={run.status === "running"}
                      href={(step) => `${tabHref("log")}${step ? `&step=${encodeURIComponent(step)}` : ""}`}
                    />
                  ) : undefined
                }
                end={
                  hasPr && checks ? (
                    <ChecksPanel checks={checks} now={now} live={isActive(run.status)} />
                  ) : run.status === "awaiting_ci" ? (
                    <p className="text-xs text-fg-muted" data-testid="checks-unknown">
                      Open the pull request to see each check and how far it has got.
                    </p>
                  ) : null
                }
              />
            </div>
            {/* On a phone the tasks sit right under the steps; beside them from lg up. */}
            {tasksCard && <div className="min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1">{tasksCard}</div>}
            <div className="min-w-0 space-y-6 lg:col-start-1">
              {(filesModified.length > 0 || hasPr) && (
                <FilesChanged files={filesModified} live={live} hasPr={hasPr} prNumber={prNumber} diffUrl={prLinks.length === 1 && run.pr_url ? `${run.pr_url.replace(/\/$/, "")}/files` : undefined} />
              )}

              {run.outside_change_report && (
                <section aria-labelledby="outside-change-heading" className="min-w-0 rounded-lg border border-severe-line bg-severe-soft p-4 [overflow-wrap:anywhere]">
                  <h2 id="outside-change-heading" className="mb-2 text-sm font-semibold text-severe-strong">
                    {outsideHeading(run.status, run.fix_location)}
                  </h2>
                  <div className="min-w-0 overflow-x-auto">
                    <Markdown>{reportBody(run.outside_change_report)}</Markdown>
                  </div>
                </section>
              )}

              {run.lesson && (
                <Callout variant="info" title="CoderHelm learned" live={false}>
                  <p className="line-clamp-3 [overflow-wrap:anywhere]" title={run.lesson}>
                    {run.lesson}
                  </p>
                </Callout>
              )}

              {/* Lined up with the text inside the cards above (their px-4). */}
              <dl className="flex flex-wrap gap-x-6 gap-y-2 px-4 text-sm" aria-label="About this run" data-testid="run-stats">
                <div className="flex items-baseline gap-2" data-testid="stat-time">
                  <dt className="text-fg-muted">Time</dt>
                  <dd className="tabular-nums text-fg">{runSecs ? sharedDuration(runSecs) : "—"}</dd>
                </div>
                <UsageStats sides={usageBySide} href={tabHref("details")} />
                {run.branch && (
                  <div className="flex min-w-0 items-baseline gap-2">
                    <dt className="text-fg-muted">Branch</dt>
                    <dd className="min-w-0 font-mono text-xs text-fg-secondary [overflow-wrap:anywhere]">{run.branch}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
          <RunPreviewPanel preview={run.preview} />
          <RunUiProofPanel proof={run.ui_proof} runId={run.run_id} canAsk={canAskVideo} onAsked={() => void fetchRun()} />
          <RuleProposals runId={runId} title="Rules from the review of this run" />
          <RunOutputs runId={runId} status={run.status} focus={searchParams.get("output")} />
        </div>
      )}

      {tab === "plan" && (
        <section aria-labelledby="plan-heading" className="mt-6 min-w-0 space-y-3" data-testid="run-tab-plan">
          <h2 id="plan-heading" className="sr-only">Plan</h2>
          {planFailed ? (
            <Callout
              variant="error"
              title="The plan didn’t load"
              testId="plan-failed"
              actions={
                <button type="button" onClick={() => { setPlanRead("waiting"); loadPlan(); }} className={buttonClass("secondary", "sm")}>
                  Try again
                </button>
              }
            >
              <p>Its documents couldn’t be read just now. Nothing about the run changed.</p>
            </Callout>
          ) : !hasPlan ? (
            <p className="text-sm text-fg-muted" role="status">Loading the plan…</p>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-lg border border-line">
              <div role="group" aria-label="Plan documents" className="flex flex-wrap gap-1 border-b border-line bg-raised p-1">
                {specTabs.map((t) => (
                  <Link
                    key={t}
                    href={`${tabHref("plan")}&doc=${t}`}
                    replace
                    scroll={false}
                    role="button"
                    aria-pressed={activeSpecTab === t}
                    className={`inline-flex min-h-8 items-center rounded-md px-3 text-sm capitalize transition-colors ${focusRing} ${
                      activeSpecTab === t ? "bg-control text-fg" : "text-fg-muted hover:text-fg"
                    }`}
                  >
                    {t}
                  </Link>
                ))}
              </div>
              <div className="min-w-0 p-4 [overflow-wrap:anywhere]">
                <Markdown>{String(openspec?.[activeSpecTab] ?? "")}</Markdown>
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "changes" && (
        <div className="mt-6 space-y-8" data-testid="run-tab-changes">
          {(prLinks.length > 0 || reviewButton) && (
            <section aria-labelledby="pr-heading" className="space-y-3">
              <SectionHeading id="pr-heading">Pull request</SectionHeading>
              <div className="flex flex-wrap gap-2">
                {openPrButtons("secondary")}
                {reviewButton}
              </div>
            </section>
          )}

          <section aria-labelledby="files-heading" className="space-y-3">
            <SectionHeading id="files-heading" count={filesModified.length || undefined}>
              Files changed
            </SectionHeading>
            {filesModified.length > 0 ? (
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {filesModified.map((file) => (
                  <li key={file} className="px-4 py-2 text-sm text-fg-secondary [overflow-wrap:anywhere]">
                    <Code>{file}</Code>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={live ? "No files changed yet" : hasPr ? "Files not recorded" : "No files changed"}
                action={
                  !live && prLinks.length === 1 && run.pr_url ? (
                    <a href={`${run.pr_url.replace(/\/$/, "")}/files`} target="_blank" rel="noopener noreferrer" className={`${secondaryButton} gap-1.5`}>
                      See the files on GitHub
                      <ExternalLinkIcon />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ) : undefined
                }
              >
                <span data-testid="run-files-empty">{noFilesNote({ live, prNumber, hasPr })}</span>
              </EmptyState>
            )}
          </section>

          {hasPlan && (
            <p className="text-sm text-fg-muted" data-testid="changes-plan-link">
              <Link href={tabHref("plan")} className="text-fg underline underline-offset-4 hover:text-fg-strong">
                See the plan
              </Link>
            </p>
          )}

          {run.mcp_servers && run.mcp_servers.length > 0 && (
            <section aria-labelledby="tools-heading" className="space-y-3">
              <SectionHeading id="tools-heading">Connected tools used</SectionHeading>
              <div className="flex flex-wrap gap-2">
                {run.mcp_servers.map((id) => (
                  <Chip key={id}>{catalog.find((c) => c.id === id)?.name ?? id}</Chip>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "activity" && (
        <div className="mt-6 space-y-8" data-testid="run-tab-activity">
          {/* Only a run that really finished got past it: a run whose last
              round didn't finish, or whose PR is held, says so above. */}
          {done && run.error && !run.round_incomplete && !hold && (
            <Callout variant="neutral" title="A problem earlier in this run" live={false}>
              <p>CoderHelm got past it and finished. The details are kept here for reference.</p>
              <TechnicalDetails text={sanitizeError(run.error)} />
            </Callout>
          )}
          {/* The run's story first, so the tab is never blank for a real run. */}
          <RunActivity runId={runId} run={run} live={isActive(run.status) || run.status === "needs_input"} />
          <AsksHistory data={asks} live={asksAreCurrent} note={run.policy_note} prompts={run.sign_in_prompts} />
          <TeamAgentAsks runId={runId} status={run.status} traces={traces} />
          {/* Read again on every change to the run and, while it works, on a timer:
              its reads and asks are recorded while the status stays "running". */}
          <WorkUsedLine
            query={run.created_at ? { run_id: run.run_id || runId, since: run.created_at } : null}
            refreshKey={`${run.status}|${run.updated_at ?? ""}`}
            live={isActive(run.status)}
            showFailure
            standardNames={run.applied_standards}
            title="What the run used"
          />
        </div>
      )}

      {tab === "terminal" && keepsTerminals && <RunLiveTerminal runId={runId} live={isActive(run.status)} endedAt={run.updated_at} />}

      {tab === "log" && (
        <section aria-labelledby="agent-log-heading" className="mt-6 min-w-0" data-testid="run-tab-log">
          <h2 id="agent-log-heading" className="sr-only">Agent log</h2>
          {localDetail && (
            <div className="mb-6">
              <LocalTimeline
                d={localDetail}
                onlyLocal
                testId="log-machine-steps"
                title={`On ${machineInText(localDetail)}`}
                note="The steps the machine reported, as they happen. Its full Claude session stays on the machine, for security."
              />
            </div>
          )}
          <div className="min-w-0 overflow-hidden rounded-lg border border-line">
            {agentLogFailed && !agentLog ? (
              <div className="p-4">
                <Problem title="Couldn't load the agent log." compact onRetry={() => { agentLogLoaded.current = true; loadAgentLog(); }}>
                  Check your connection and try again.
                </Problem>
              </div>
            ) : !agentLog ? (
              <div className="p-4 text-sm text-fg-muted" role="status">Loading the agent log…</div>
            ) : (
              <AgentLogPanel log={agentLog} traces={traces} runId={runId} live={isActive(run.status)} failed={run.status === "failed"} diffUrl={prLinks.length === 1 && run.pr_url ? `${run.pr_url.replace(/\/$/, "")}/files` : undefined} />
            )}
          </div>
        </section>
      )}

      {tab === "details" && (
        <div className="mt-6 space-y-8" data-testid="run-tab-details">
          <UsageDetails sides={usageBySide} />

          {traces.length > 0 && (
            <section aria-labelledby="steps-heading" className="space-y-3">
              <SectionHeading id="steps-heading">Time per step</SectionHeading>
              <PassPipeline traces={traces} open={pipelineOpen} onToggle={() => setPipelineOpen((o) => !o)} />
            </section>
          )}

          <section aria-labelledby="meta-heading" className="space-y-3">
            <SectionHeading id="meta-heading">Run</SectionHeading>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-lg border border-line bg-surface p-4 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-fg-muted">Run ID</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-2">
                <Code>{run.run_id || runId}</Code>
                <CopyButton text={run.run_id || runId} label="Copy run ID" variant="link" />
              </dd>
              {run.branch && (
                <>
                  <dt className="text-fg-muted">Branch</dt>
                  <dd className="min-w-0">
                    <Code>{run.branch}</Code>
                  </dd>
                </>
              )}
              {run.ticket_id && (
                <>
                  {/* CoderHelm's own tickets (a flaky test, a log finding) have an internal id, not a ticket people know. */}
                  <dt className="text-fg-muted">{!run.trigger || ["jira", "github", "plan"].includes(run.trigger.kind) ? "Ticket" : "Internal ID"}</dt>
                  <dd className="min-w-0 [overflow-wrap:anywhere] text-fg">
                    {ticketUrl(run.ticket_id, jiraSite) ? (
                      <a href={ticketUrl(run.ticket_id, jiraSite) ?? undefined} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" data-testid="run-ticket-link">
                        {run.ticket_id}
                        <span className="sr-only"> (opens in Jira in a new tab)</span>
                      </a>
                    ) : (
                      run.ticket_id
                    )}
                  </dd>
                </>
              )}
              <dt className="text-fg-muted">Started</dt>
              <dd className="text-fg">
                <Time iso={run.created_at} mode="date" /> (<Time iso={run.created_at} />)
              </dd>
              {run.updated_at && (
                <>
                  <dt className="text-fg-muted">Last update</dt>
                  <dd className="text-fg">
                    <Time iso={run.updated_at} />
                  </dd>
                </>
              )}
            </dl>
            <div>{helpLink}</div>
          </section>
        </div>
      )}
    </Page>
  );
}

const RUN_TABS = ["overview", "plan", "changes", "activity", "terminal", "log", "details"] as const;
type RunTab = (typeof RUN_TABS)[number];
const RUN_TAB_LABEL: Record<RunTab, string> = { overview: "Overview", plan: "Plan", changes: "Changes", activity: "Activity", terminal: "Terminal", log: "Agent log", details: "Details" };
/** The agent log's own URL state (agent-log.tsx): a link carrying any of these points into the log. */
const LOG_PARAMS = ["step", "log_q", "log_filter", "log_file", "log_view", "log_time"];

/**
 * The standing a finished run's card shows. A fix round on the review's findings always moves the run
 * back to working, so a finished run that still carries "a fix round is taking them" was written before
 * the run settled: it is shown as what is true now, its review asking for changes with no round running,
 * and no other round is promised. Every other standing is the gateway's own words.
 */
function finishedStanding(standing: RunMergeStanding): RunMergeStanding {
  if (standing.code !== "fixing_review") return standing;
  const sha = /`([0-9a-f]{7,40})`/.exec(standing.text)?.[1];
  return {
    ...standing,
    code: "review_changes_requested",
    text: `CoderHelm's review asks for changes${sha ? ` on \`${sha.slice(0, 7)}\`` : ""} and no fix round is running on them.`,
    next: "Its reviewer, or a person on the pull request, decides on them. A new push is reviewed again.",
    needs_person: false,
  };
}

/** The line with its pull request's number ("#101") as a link to it. */
function WithPrLink({ line, number, url }: { line: string; number?: number | null; url?: string | null }) {
  const token = number ? `#${number}` : "";
  const at = token ? line.indexOf(token) : -1;
  if (at < 0 || !isGithubUrl(url)) return <InlineCode text={line} />;
  return (
    <>
      <InlineCode text={line.slice(0, at)} />
      <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" data-testid="run-waiting-line-pr">
        {token}
      </a>
      <InlineCode text={line.slice(at + token.length)} />
    </>
  );
}

/** The standings where the work is ready and only a person's approval or merge is left. */
const READY_FOR_PERSON = new Set(["auto_merge_off", "needs_person_approval", "repo_requires_person_review"]);

/** The outcome's title for where a finished run's pull request stands: what is true now, never "still working" for a finished run. */
function standingTitle(standing: RunMergeStanding, prWords: string): string {
  if (standing.code === "plan_needs_access") return `${prWords} is open; the rest of the plan needs access`;
  if (READY_FOR_PERSON.has(standing.code)) return standing.code === "auto_merge_off" ? `${prWords} is ready to merge` : `${prWords} is ready for review`;
  switch (standing.code) {
    case CHECKS_WAIT_OUTSIDE:
      return missingPermission(standing) ? `${prWords} is open; a check needs a GitHub permission` : `${prWords} is open; a check waits on something outside the code`;
    case "conflict_refused":
      return `${prWords} is open; its conflict with the base branch needs a person`;
    case "building_plan":
      return `${prWords} is open; CoderHelm is building the rest of the plan`;
    case "merged":
      return `${prWords} is merged`;
    case "closed":
      return `${prWords} was closed without merging`;
    case "merging":
      return `${prWords} is approved; CoderHelm merges it`;
    case "review_changes_requested":
      return `${prWords} is open; CoderHelm's review asks for changes`;
    case "reviewing":
      return `${prWords} is open; CoderHelm is reviewing its newest commit`;
    case "checks_running":
      return `${prWords} is open; its checks are running`;
    case "checks_failing":
      return `${prWords} is open; checks fail on it`;
    case "conflict":
      return `${prWords} is open; it conflicts with its base branch`;
    case "draft":
      return `${prWords} is still a draft`;
    default:
      return standing.needs_person ? `${prWords} is open; it needs a person` : `${prWords} is open`;
  }
}

/** The setting a standing comes from: a page in the dashboard, or one on GitHub. Nothing for any other address. */
function standingLink(standing: RunMergeStanding) {
  const link = standing.link ?? "";
  if (link.startsWith("/") && !link.startsWith("//")) {
    return (
      <Link href={link} className={secondaryButton} data-testid="merge-standing-link">
        {link.startsWith("/reviewer/config") ? "Open the reviewer settings" : "Open the setting"}
      </Link>
    );
  }
  if (isGithubUrl(link)) {
    return (
      <a href={link} target="_blank" rel="noopener noreferrer" className={`${secondaryButton} gap-1.5`} data-testid="merge-standing-link">
        {standing.code === "repo_requires_person_review" ? "Open the branch rules on GitHub" : "Open the setting on GitHub"}
        <ExternalLinkIcon />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return null;
}

type OutcomeTone = "success" | "waiting" | "attention" | "danger" | "live" | "neutral" | "info";

const OUTCOME_LOOK: Record<OutcomeTone, { box: string; dot: string }> = {
  success: { box: "border-good-line bg-good-soft", dot: "bg-good-solid" },
  waiting: { box: "border-warn-line bg-warn-soft", dot: "bg-warn-solid" },
  attention: { box: "border-severe-line bg-severe-soft", dot: "bg-severe-solid" },
  danger: { box: "border-bad-line bg-bad-soft", dot: "bg-bad-solid" },
  live: { box: "border-info-line bg-info-soft", dot: "bg-info-solid animate-pulse motion-reduce:animate-none" },
  neutral: { box: "border-line bg-surface", dot: "bg-fg-muted" },
  info: { box: "border-accent-line bg-accent-soft", dot: "bg-accent-solid" },
};

/**
 * Where the run is, at the top of the page: what is true now in one line,
 * whether it needs a person, the next thing that happens, and the one action.
 */
function OutcomeCard({
  tone,
  title,
  children,
  actions,
  testId,
  next,
  who,
  details,
}: {
  tone: OutcomeTone;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  testId?: string;
  /** What happens next, in one sentence. */
  next?: React.ReactNode;
  /** A person must act now ("you"), nothing is needed ("none"), or it starts again by itself ("self"). */
  who?: "you" | "none" | "self";
  /** The long text (what a check printed, the planner's words), folded behind "Details". */
  details?: string;
}) {
  const look = OUTCOME_LOOK[tone];
  return (
    <section aria-label="Outcome" data-testid={testId} data-tone={tone} className={`min-w-0 rounded-lg border px-4 py-4 sm:px-5 ${look.box}`}>
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${look.dot}`} />
        <div className="min-w-0 flex-1 space-y-1 text-sm text-fg-secondary">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="min-w-0 text-base font-semibold text-fg-strong [overflow-wrap:anywhere]">{title}</h2>
            {who === "you" && (
              <span className="whitespace-nowrap rounded-full border border-warn-line bg-warn-soft px-2 text-xs font-medium leading-5 text-warn-strong" data-testid="run-who">
                Needs a person
              </span>
            )}
            {who === "self" && (
              <span className="whitespace-nowrap rounded-full border border-accent-line bg-accent-soft px-2 text-xs font-medium leading-5 text-accent-strong" data-testid="run-who">
                Resumes by itself
              </span>
            )}
            {who === "none" && (
              <span className="whitespace-nowrap text-xs text-fg-muted" data-testid="run-who">
                Nothing needed from you
              </span>
            )}
          </div>
          {children}
          {next && (
            <p className="text-fg-secondary" data-testid="run-next">
              <span className="font-medium text-fg">Next: </span>
              {next}
            </p>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2 pt-2">{actions}</div>}
          {details && <TechnicalDetails text={details} summary="Details" />}
        </div>
      </div>
    </section>
  );
}

/**
 * The plan's tasks, ticked from the plan check (or the checklist). `doneIn`
 * ("Done in pull request #12") replaces the boxes when a finished run has no
 * per-task result: its work is in the pull request, and empty boxes would say
 * nothing was done.
 */
function TasksCard({ items, done, doneCount, doneIn }: { items: TaskItem[]; done: (t: TaskItem) => boolean; doneCount: number; doneIn: string | null }) {
  let lastSection = "";
  return (
    <details open className="group overflow-hidden rounded-lg border border-line bg-surface lg:sticky lg:top-16" data-testid="run-tasks">
      <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 border-b border-line px-4 py-3 [&::-webkit-details-marker]:hidden ${focusRing}`}>
        <h2 className="text-sm font-semibold text-fg">Tasks</h2>
        <span className="text-right text-sm tabular-nums text-fg-muted" data-testid="run-tasks-count">
          {doneIn ?? (doneCount > 0 ? `${doneCount} of ${items.length} done` : items.length === 1 ? "1 task" : `${items.length} tasks`)}
        </span>
      </summary>
      {!doneIn && doneCount > 0 && (
        <div className="h-1 bg-control" aria-hidden="true">
          <div className="h-full bg-good-solid transition-all duration-500" style={{ width: `${(doneCount / items.length) * 100}%` }} />
        </div>
      )}
      <div className="max-h-96 space-y-1 overflow-y-auto p-3 lg:max-h-[calc(100vh-14rem)]">
        {items.map((task, i) => {
          const isDone = done(task);
          const header = task.section !== lastSection ? task.section : null;
          lastSection = task.section;
          return (
            <div key={i}>
              {header && <p className="mb-1.5 mt-3 text-xs font-medium text-fg-muted first:mt-0">{header}</p>}
              <div className="flex items-start gap-2 py-1" data-testid="run-task" data-done={doneIn ? undefined : String(isDone)}>
                {doneIn ? (
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-neutral-solid" />
                ) : (
                <div
                  aria-hidden="true"
                  className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors ${
                    isDone ? "border-good-line bg-good-soft text-good" : "border-line-strong text-transparent"
                  }`}
                >
                  {isDone && (
                    <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
                )}
                <span className={`line-clamp-3 min-w-0 text-sm leading-relaxed [overflow-wrap:anywhere] ${isDone && !doneIn ? "text-fg-muted" : "text-fg"}`} title={task.text}>
                  {!doneIn && <span className="sr-only">{isDone ? "Done: " : "To do: "}</span>}
                  <InlineMarkdown>{task.text}</InlineMarkdown>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
}

const PASS_COLORS: Record<string, string> = {
  triage: "from-violet-500/80 to-violet-600/40",
  plan: "from-blue-500/80 to-blue-600/40",
  implement: "from-emerald-500/80 to-emerald-600/40",
  test: "from-amber-500/80 to-amber-600/40",
  review: "from-cyan-500/80 to-cyan-600/40",
  security: "from-rose-500/80 to-rose-600/40",
  pr: "from-fuchsia-500/80 to-fuchsia-600/40",
};
const PASS_DOTS: Record<string, string> = {
  triage: "bg-done-solid",
  plan: "bg-accent-solid",
  implement: "bg-good-solid",
  test: "bg-warn-solid",
  review: "bg-info-solid",
  security: "bg-bad-solid",
  pr: "bg-done-solid",
};

/** Time and tokens per step: a stacked bar and chips, with a row per step behind one toggle. */
function PassPipeline({ traces, open, onToggle }: { traces: PassTrace[]; open: boolean; onToggle: () => void }) {
  const maxDuration = Math.max(...traces.map((t) => t.duration_ms), 1);
  const totalDuration = traces.reduce((s, t) => s + t.duration_ms, 0) || 1;
  const traceTokens = (t: PassTrace) => (t.input_tokens || 0) + (t.cache_read_tokens || 0) + (t.cache_write_tokens || 0) + (t.output_tokens || 0);
  const totalTokens = traces.reduce((s, t) => s + traceTokens(t), 0);
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Time per step${open ? "" : ", show details"}`}
        onClick={onToggle}
        className={`w-full cursor-pointer rounded-t-lg text-left ${focusRing}`}
      >
        <div className="flex h-1.5">
          {traces.map((trace) => (
            <div
              key={trace.pass}
              className={`h-full bg-gradient-to-r ${PASS_COLORS[trace.pass.split(":")[0]] || "from-zinc-500/80 to-zinc-600/40"}`}
              style={{ width: `${Math.max((trace.duration_ms / totalDuration) * 100, 1)}%` }}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
          {traces.map((trace) => (
            <span key={trace.pass} className="flex items-center gap-1.5 text-xs text-fg-secondary">
              <span className={`h-1.5 w-1.5 rounded-full ${PASS_DOTS[trace.pass.split(":")[0]] || "bg-fg-muted"}`} />
              {passLabel(trace.pass)}
              <span className="tabular-nums text-fg-muted">{formatMs(trace.duration_ms)}</span>
            </span>
          ))}
          <span aria-hidden="true" className={`ml-auto inline-flex text-fg-muted transition-transform motion-reduce:transition-none ${open ? "-rotate-90" : "rotate-90"}`}>
            <ChevronRightIcon />
          </span>
        </div>
      </button>
      {open && (
        <div className="divide-y divide-line border-t border-line">
          {traces.map((trace) => {
            const baseName = trace.pass.split(":")[0];
            const passTokens = traceTokens(trace);
            const tokenPct = totalTokens > 0 ? (passTokens / totalTokens) * 100 : 0;
            const cached = trace.cache_read_tokens || 0;
            return (
              <div key={trace.pass} className="px-4 py-3">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full ${PASS_DOTS[baseName] || "bg-fg-muted"}`} />
                    <span className="text-sm font-medium text-fg">{passLabel(trace.pass)}</span>
                    {trace.error && <Chip tone="danger">Error</Chip>}
                  </div>
                  <span className="text-sm tabular-nums text-fg-muted">{formatMs(trace.duration_ms)}</span>
                </div>
                <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-raised">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${PASS_COLORS[baseName] || "from-zinc-500/80 to-zinc-600/40"}`}
                    style={{ width: `${Math.max((trace.duration_ms / maxDuration) * 100, 2)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                  {passTokens > 0 ? (
                    <>
                      <span className="text-fg-secondary">{formatTokens(passTokens)} tokens</span>
                      <span>{formatTokens(trace.input_tokens)} new input</span>
                      {cached > 0 && <span>{formatTokens(cached)} read from cache</span>}
                      {(trace.cache_write_tokens || 0) > 0 && <span>{formatTokens(trace.cache_write_tokens || 0)} written to cache</span>}
                      <span>{formatTokens(trace.output_tokens)} output</span>
                      <span className="ml-auto tabular-nums">{tokenPct.toFixed(0)}% of tokens</span>
                    </>
                  ) : (
                    <span className="italic">No model calls</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "SHOP-204", "SHOP-204 and SHOP-205", "A, B and C". */
function changeList(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
}

/** Where nobody's word on a run's files counts any more. */
const RUN_OVER = ["cancelled", "closed", "merged", "retried", "archived"];

/** The run is over (or waits on something else) while its machine's last word still says it works. */
function endedPastMachine(status: string, state: LocalRunState): boolean {
  // Nobody's word on the files counts any more: the server refuses it.
  if (state === "held_files" && RUN_OVER.includes(status)) return true;
  return ["failed", "cancelled", "no_change", "covered_by_pr", "awaiting_change", "needs_outside_change"].includes(status) && !MACHINE_SAYS_WHY.includes(state);
}

/** What the machine's side says that explains the end better than the run's own words. */
const MACHINE_SAYS_WHY: LocalRunState[] = ["blocked_command", "recheck_failed", "refused", "held_files", "device_removed", "plan_limit", "missing_toolchain", "claude_signed_out", "closed_unmerged", "reverted", "ci_differs", "taken_over"];

function sanitizeError(msg: string): string {
  // Strip model IDs and internal service names
  return msg
    .replace(/\(model=[^)]+\)/gi, "")
    .replace(/us\.anthropic\.[\w.-]+/gi, "")
    .replace(/anthropic\.claude[\w.-]*/gi, "")
    .replace(/(?:Bedrock converse error|API call error)/gi, "An error occurred during processing")
    .replace(/service error/gi, "service temporarily unavailable")
    .replace(/\s{2,}/g, " ")
    .trim();
}
