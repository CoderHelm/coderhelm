"use client";

// Navigator: CoderHelm as the team's project manager (GET /api/navigator, the
// team's Jira board). Is the sprint on track, then what needs a decision
// beside what can start next, then every ticket. The full order of work is
// one click away (?tab=order), a number or a filter narrows the tickets
// (?show=stuck), and a ticket opens beside the page (?item=KEY).
//
// It opens on the viewer's own tickets, or on what they picked last time.
// Someone CoderHelm can't match in Jira sees everyone's until they say who
// they are.
//
// A suggestion answered here changes at once and is undone if the server
// says no. "Not now" is held back for a few seconds so it can be taken back;
// it is sent when they pass, and when the page is left.

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { NavigatorIcon } from "@/components/icons";
import { useListParams } from "@/components/list/params";
import { Modal } from "@/components/modal";
import { Page, PageHeader, SectionHeading } from "@/components/page";
import { Problem } from "@/components/problem";
import { RoleGuard } from "@/components/role-guard";
import { Select, type SelectItem } from "@/components/select";
import { JiraLinkCard } from "@/components/jira-link-card";
import { ChangeJiraSheet, LinkSheet } from "../foryou/accounts";
import { foryouApi } from "@/lib/foryou";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { usePhone } from "@/hooks/use-phone";
import { api, ApiError } from "@/lib/api";
import { courseHref, doneWords, endDay, settle, type BoardChoice, type CourseData, type CourseSuggestion, type Rule } from "@/lib/navigator";
import { forYouChanged, waited } from "@/lib/foryou";
import { PlanSheet } from "../foryou/plan";
import { resumeGive } from "@/components/jira-proof";
import { GiveSheet, type GiveTarget } from "../foryou/give-sheet";
import { decisionsOf, oneRowPerTicket, filtersOf, noPlanOf, startNext, type Decision, type Show } from "@/lib/navigator-plan";
import { Decisions, StartNext, rowLabel } from "./decide";
import { SuggestionCard, Unknowns, ViewSwitch, type Local } from "./parts";
import { AllTickets } from "./tickets";
import { PlanAllSheet, ReadySummary, RulesSheet } from "./readiness";
import { readinessApi, VERDICTS, verdictCount, type SprintReadiness } from "@/lib/readiness";
import { WhereRuns } from "./where-runs";
import { GiveAllPanel, GiveAllStrip } from "./give-all";
import { giveAllApi, placesOf, queueOpen, type GiveAllStatus } from "@/lib/give-all";
import { Verdict } from "./verdict";
import { Waves } from "./waves";
import { RuleForm } from "./rule-form";
import { addedWords, TicketDrawer } from "./ticket";
import { PlannedBanner } from "./planned";
import { cardNotes, sprintPlanApi, type ChangeSet } from "@/lib/sprint-plan";

const POLL_MS = 30_000;
/** While a newer answer is being made behind the one shown, or just after a change. */
const POLL_UPDATING_MS = 2_000;
/** How long "Not now" can be taken back before it is sent. */
const DISMISS_HOLD_MS = 6_000;
/** How long a done suggestion stays in place, so its Undo can be reached. */
const DONE_HOLD_MS = 8_000;

type Status = "loading" | "ok" | "error" | "not_connected" | "app_old" | "old" | "unread";

/** What this person picked last time, on this browser. */
const VIEW_KEY = "coderhelm:navigator-view";
type Who = "mine" | "everyone";
function keptView(): Who | null {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === "mine" || v === "everyone" ? v : null;
  } catch {
    return null;
  }
}
function keepView(v: Who) {
  try {
    window.localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* a browser that keeps nothing opens on Mine */
  }
}

/** How many of the next tickets show beside the decisions. */
const NEXT_ROWS = 5;

/** How old a read is, in words. */
function ageWords(secs: number): string {
  if (secs < 90) return `${Math.max(1, Math.round(secs))} seconds`;
  const m = Math.round(secs / 60);
  return m === 1 ? "1 minute" : `${m} minutes`;
}

export default function CoursePageGuarded() {
  return (
    <RoleGuard need="view">
      <Suspense
        fallback={
          <Page testId="navigator">
            <PageHeader title="Navigator" />
            <CourseSkeleton />
          </Page>
        }
      >
        <CoursePage />
      </Suspense>
    </RoleGuard>
  );
}

function CourseSkeleton() {
  return (
    <div className="mt-6 space-y-10" aria-busy="true" data-testid="navigator-loading">
      <div className="grid gap-8 rounded-lg border border-line bg-surface p-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Skeleton className="h-5 w-20" />
          <Skeleton className="mt-3 h-6 w-4/5" />
          <Skeleton className="mt-2 h-4 w-3/5" />
          <Skeleton className="mt-6 h-2 w-full" />
          <Skeleton className="mt-3 h-3 w-2/3" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-12 w-20" />
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {[0, 1].map((n) => (
          <div key={n} className="space-y-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-56 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function CoursePage() {
  const router = useRouter();
  const { toast } = useToast();
  const phone = usePhone();
  const [params, setParams] = useListParams({ board: "", sprint: "", view: "", tab: "", show: "", item: "" });
  const { board, sprint, show, item } = params;
  // Older links used view=order for the second tab.
  const tab = params.tab || (params.view === "order" ? "order" : "");
  // An address that names a view wins, then what they picked last time, then Mine.
  const [who, setWho] = useState<Who>(() => (params.view === "everyone" || params.view === "mine" ? params.view : (keptView() ?? "mine")));
  // Picked by the person, here or before: never changed for them.
  const picked = useRef(params.view === "everyone" || params.view === "mine" || keptView() !== null);
  const [switching, setSwitching] = useState(false);

  const [data, setData] = useKept<CourseData | null>(`navigator:${board}|${sprint}`, null);
  const [status, setStatus] = useState<Status>(data ? "ok" : "loading");
  const [problem, setProblem] = useState("");
  const [boards, setBoards] = useState<BoardChoice[] | null>(null);
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [planFor, setPlanFor] = useState<{ run: string; change: boolean } | null>(null);
  const [give, setGive] = useState<GiveTarget | null>(null);
  // Back from confirming Jira with Atlassian: the same Give sheet opens again.
  useEffect(() => {
    const again = resumeGive<GiveTarget>();
    if (again) setGive(again);
  }, []);
  // Give the sprint to CoderHelm: the sprint's queue, and the panel.
  const [giveAll, setGiveAll] = useState<GiveAllStatus | null>(null);
  const [giveAllOpen, setGiveAllOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  // Linking the viewer's own Jira account, right on this page.
  const [linkedAs, setLinkedAs] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [changeOpen, setChangeOpen] = useState(false);
  const [linkCode, setLinkCode] = useState<{ code: string; expires_at?: string; atlassian?: boolean } | null>(null);
  const seq = useRef(0);
  const haveData = useRef(!!data);
  // Whether an answer came on this visit: what was kept from an earlier one is not one.
  const answeredHere = useRef(false);
  const toldOld = useRef(false);
  const firstRead = useRef(true);
  const viewAnswered = useRef(false);
  // The view the data on screen was read for, so a switch that fails goes back.
  const shownView = useRef<Who>(data?.view === "everyone" || data?.view === "mine" ? data.view : who);
  // The next read asks Jira again (after linking an account).
  const askFresh = useRef(false);
  const timers = useRef(new Map<string, number>());
  const pendingDismiss = useRef(new Set<string>());
  const opener = useRef<HTMLElement | null>(null);
  const pushed = useRef(false);
  // The newest sprint plan saved from Claude, with its banner (null: none).
  const [planSet, setPlanSet] = useState<ChangeSet | null>(null);
  const readPlan = useCallback(() => {
    sprintPlanApi.latest().then(
      (s) => setPlanSet(s),
      () => {
        /* the banner waits for the next read; the page itself is unaffected */
      },
    );
  }, []);
  useEffect(() => readPlan(), [readPlan]);
  const planned = useMemo(() => cardNotes(planSet), [planSet]);
  const banner = planSet ? (
    <PlannedBanner
      set={planSet}
      onChanged={(s) => {
        setPlanSet(s);
        forYouChanged();
        void load(true);
      }}
      onGone={() => setPlanSet(null)}
    />
  ) : null;

  // ── Reading ───────────────────────────────────────────────────────────
  const load = useCallback(
    async (quiet = false, refresh = false) => {
      const mine = ++seq.current;
      if (!quiet) setStatus("loading");
      try {
        const d = settle(await api.course(board || undefined, sprint || undefined, who, refresh));
        if (mine !== seq.current) return;
        // Not matched in Jira, and they never picked a view: Mine would be
        // empty or thin, so show everyone's, with the card that asks who they are.
        if (who === "mine" && d.mine_basis === "none" && !picked.current) {
          if (d.view !== "everyone") {
            setWho("everyone");
            return;
          }
          // The server already answered with everyone's: no second read.
          viewAnswered.current = true;
          setWho("everyone");
        }
        haveData.current = true;
        answeredHere.current = true;
        shownView.current = d.view === "everyone" ? "everyone" : d.view === "mine" ? "mine" : who;
        setData(d);
        setStatus("ok");
        setSwitching(false);
      } catch (e) {
        setSwitching(false);
        if (mine !== seq.current) return;
        // A read in the background that fails leaves what is on screen.
        // Jira itself said no: that is this page's state, whatever was kept.
        const refused = e instanceof ApiError && ["jira_not_connected", "jira_app_old", "jira_failed"].includes(e.code ?? "");
        if (quiet && haveData.current && (answeredHere.current || !refused)) {
          // A failed switch puts the toggle back on the view the screen shows.
          if (who !== shownView.current) {
            // What they picked stays remembered: the next visit opens on it.
            setWho(shownView.current);
            if (refresh) toast("Couldn't read Jira again. Showing the last read.", "error");
            else toast("Couldn't switch the view. Showing the one you had.");
          } else if (refresh || (!answeredHere.current && !toldOld.current)) {
            // Once: the looks that follow by themselves don't repeat it.
            toldOld.current = true;
            toast("Couldn't read Jira again. Showing the last read.", "error");
          }
          return;
        }
        haveData.current = false;
        setData(null);
        if (e instanceof ApiError && e.code === "jira_not_connected") setStatus("not_connected");
        else if (e instanceof ApiError && e.code === "jira_app_old") setStatus("app_old");
        else if (e instanceof ApiError && !e.code && [404, 405, 501].includes(e.status)) setStatus("old");
        else if (e instanceof ApiError && e.code === "jira_failed") {
          setProblem(e.message);
          setStatus("unread");
        }
        else {
          setProblem(e instanceof ApiError ? e.message : String(e));
          setStatus("error");
        }
      }
    },
    [board, sprint, who, toast, setData],
  );

  // The sprint's queue: read with the page, again every 30 seconds while it
  // runs. An older server has none: no button, no strip.
  const sprintId = data?.sprint?.id ?? "";
  const loadGiveAll = useCallback(async () => {
    try {
      setGiveAll(await giveAllApi.status(board || undefined, sprint || undefined));
    } catch {
      setGiveAll(null);
    }
  }, [board, sprint]);
  useEffect(() => {
    if (status === "ok") void loadGiveAll();
  }, [status, sprintId, loadGiveAll]);
  const queueRuns = queueOpen(giveAll?.queue);
  const queueSeen = useRef("");
  useEffect(() => {
    if (!queueRuns) return;
    const t = window.setInterval(() => void loadGiveAll(), 30_000);
    return () => window.clearInterval(t);
  }, [queueRuns, loadGiveAll]);
  useEffect(() => {
    // The queue moved on: the tickets' cards follow.
    const now = giveAll?.queue ? `${giveAll.queue.words}|${giveAll.queue.state}` : "";
    if (queueSeen.current && now !== queueSeen.current) void load(true);
    queueSeen.current = now;
  }, [giveAll, load]);
  const places = useMemo(() => placesOf(giveAll?.queue), [giveAll]);

  // A new board or sprint is a new page. Switching Mine and Everyone keeps
  // what is on screen, dimmed, until the answer for the other view lands.
  const lastWhere = useRef(`${board}|${sprint}`);
  useEffect(() => {
    const here = `${board}|${sprint}`;
    if (viewAnswered.current) {
      viewAnswered.current = false;
      return;
    }
    if (lastWhere.current !== here || !haveData.current) {
      lastWhere.current = here;
      // This board's last read, when there is one, stays up while it is read again.
      haveData.current = !!data;
      answeredHere.current = false;
      toldOld.current = false;
      if (data) {
        setStatus("ok");
        shownView.current = data.view === "everyone" || data.view === "mine" ? data.view : who;
        // Kept from the other view: dimmed until this one's answer lands.
        if (shownView.current !== who) setSwitching(true);
      }
      void load(!!data);
    } else if (firstRead.current) {
      if (shownView.current !== who) setSwitching(true);
      void load(true);
    } else {
      setSwitching(true);
      void load(true, askFresh.current);
      askFresh.current = false;
    }
    firstRead.current = false;
    // `data` is this board's, as it stands when the board changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, board, sprint]);

  useEffect(() => {
    let live = true;
    api.courseBoards().then(
      (r) => live && setBoards(r.boards),
      () => {
        /* no picker: the page still shows the team's board */
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const updating = data?.updating === true;
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load(true);
        readPlan();
      }
    }, updating ? POLL_UPDATING_MS : POLL_MS);
    return () => window.clearInterval(t);
  }, [load, updating, readPlan]);

  // ── Suggestions: act at once, undo on a no ───────────────────────────
  const setL = useCallback((id: string, v: Local | null) => {
    setLocal((m) => {
      const n = { ...m };
      if (v) n[id] = v;
      else delete n[id];
      return n;
    });
  }, []);
  const clearTimer = (id: string) => {
    const t = timers.current.get(id);
    if (t !== undefined) window.clearTimeout(t);
    timers.current.delete(id);
  };
  const later = (id: string, ms: number, fn: () => void) => {
    clearTimer(id);
    timers.current.set(id, window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms));
  };

  const pick = (v: Who) => {
    picked.current = true;
    keepView(v);
    setWho(v);
  };

  const rowsRef = useRef<Decision[]>([]);
  const indexOf = (id: string) => Math.max(0, rowsRef.current.findIndex((r) => r.s?.id === id));

  const undoRule = useCallback(
    async (id: string, ruleId: string) => {
      try {
        await api.courseRemoveRule(ruleId);
        clearTimer(id);
        setL(id, null);
        void load(true);
      } catch (e) {
        toast(e instanceof ApiError ? e.message : "That couldn't be undone.", "error");
      }
    },
    [load, setL, toast],
  );

  const accept = (s: CourseSuggestion) => {
    const index = indexOf(s.id);
    const first = doneWords(s.action.kind);
    setL(s.id, { state: "accepted", s, index, message: first });
    api.courseAccept(s.id).then(
      (r) => {
        const rule = r?.rule ?? null;
        setL(s.id, { state: "accepted", s, index, message: r?.message || first, undo: rule ? () => void undoRule(s.id, rule.id) : undefined });
        toast(r?.message || first);
        forYouChanged();
        void load(true);
        // Plans take a while to write: that row keeps saying so instead of offering it again.
        if (s.kind !== "plan_more") later(s.id, DONE_HOLD_MS, () => setL(s.id, null));
      },
      (e) => setL(s.id, { state: "error", message: e instanceof ApiError ? e.message : "That didn't go through. Try again." }),
    );
  };

  const commitDismiss = useCallback(
    (id: string) => {
      pendingDismiss.current.delete(id);
      api.courseDismiss(id).then(
        () => {
          setL(id, null);
          void load(true);
        },
        (e) => {
          setL(id, { state: "error", message: e instanceof ApiError ? e.message : "That couldn't be saved. Try again." });
          toast("Not now didn't save, so the suggestion is back.", "error");
        },
      );
    },
    [load, setL, toast],
  );

  const dismiss = (s: CourseSuggestion) => {
    setL(s.id, { state: "dismissed", s, index: indexOf(s.id) });
    pendingDismiss.current.add(s.id);
    later(s.id, DISMISS_HOLD_MS, () => commitDismiss(s.id));
  };
  const undoDismiss = (id: string) => {
    clearTimer(id);
    pendingDismiss.current.delete(id);
    setL(id, null);
  };

  // Leaving the page, or the tab going away, sends what is still held back.
  useEffect(() => {
    const flush = () => {
      for (const id of Array.from(pendingDismiss.current)) {
        clearTimer(id);
        pendingDismiss.current.delete(id);
        api.courseDismiss(id).catch(() => {});
      }
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    const held = timers.current;
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
      for (const t of held.values()) window.clearTimeout(t);
      held.clear();
    };
  }, []);

  // ── Readiness: read beside the board, never holding it up ─────────────
  const [ready, setReady] = useState<SprintReadiness | null>(null);
  const [planAll, setPlanAll] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const readReady = useCallback(() => {
    readinessApi.sprint(board || undefined, sprint || undefined).then(
      (r) => setReady(r?.state === "ok" && Array.isArray(r.tickets) && r.counts ? r : null),
      () => {
        /* an older server, or a failed read: no chips, the board as it was */
      },
    );
  }, [board, sprint]);
  const syncedAt = data?.synced_at;
  useEffect(() => {
    if (syncedAt !== undefined) readReady();
  }, [readReady, syncedAt]);
  const readyMap = useMemo(() => new Map((ready?.tickets ?? []).map((t) => [t.key, t])), [ready]);

  // ── What shows ───────────────────────────────────────────────────────
  const filters = useMemo(() => {
    if (!data) return [];
    const base = filtersOf(data);
    if (!ready) return base;
    // Readiness says what "No plan yet" said, ticket by ticket.
    const here = new Set(data.items.map((i) => i.key));
    return [
      ...base.filter((f) => f.key !== "noplan"),
      ...VERDICTS.map((v) => ({ key: v, label: verdictCount(v, ready.counts[v] ?? 0), keys: new Set(ready.tickets.filter((t) => t.verdict === v && here.has(t.key)).map((t) => t.key)), hidden: true })),
    ];
  }, [data, ready]);
  const next = useMemo(() => (data ? startNext(data).slice(0, NEXT_ROWS) : []), [data]);
  const byKey = useMemo(() => new Map((data?.items ?? []).map((i) => [i.key, i])), [data]);
  const rows = useMemo(() => {
    // One row per ticket, and the readiness verdict over "CoderHelm can do it".
    const list = data ? oneRowPerTicket(decisionsOf(data), readyMap, rowLabel) : [];
    // Navigator's suggestion to give what CoderHelm recommends: after what is stuck.
    const offer = giveAll?.offer;
    if (offer && offer.recommended > 0 && !queueOpen(giveAll?.queue)) {
      const at = list.findIndex((r) => r.type !== "stuck");
      list.splice(at < 0 ? list.length : at, 0, { id: "give_all", type: "give_all", count: offer.recommended });
    }
    // A row just answered stays in its place, saying what happened, until it is done with.
    for (const [id, l] of Object.entries(local)) {
      if ((l.state === "accepted" || l.state === "dismissed") && !list.some((r) => r.s?.id === id)) list.splice(Math.min(l.index, list.length), 0, { id, type: "suggestion", s: l.s });
    }
    return list;
  }, [data, local, giveAll, readyMap]);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const toDecide = rows.filter((r) => {
    const l = r.s ? local[r.s.id] : undefined;
    return !l || l.state === "error";
  }).length;

  const where = { board, sprint, tab, show };
  const onOpenItem = useCallback((el: HTMLElement) => {
    opener.current = el;
    pushed.current = true;
  }, []);
  useEffect(() => {
    if (!item) pushed.current = false;
  }, [item]);
  const closeItem = () => {
    if (pushed.current && window.history.length > 1) {
      pushed.current = false;
      router.back();
    } else setParams({ item: "" }, { replace: true });
  };

  const patchRules = (change: (rules: Rule[]) => Rule[]) => setData((d) => (d ? { ...d, rules: change(d.rules) } : d));

  const renderSuggestion = (s: CourseSuggestion) => (
    <SuggestionCard
      s={s}
      local={local[s.id]}
      onAccept={() => accept(s)}
      onDismiss={() => dismiss(s)}
      onUndo={() => undoDismiss(s.id)}
      hideKeys
    />
  );

  // ── The header ───────────────────────────────────────────────────────
  const scrumSprint = data?.board.kind === "scrum" ? data.sprint : null;
  const ends = scrumSprint ? endDay(scrumSprint) : "";
  const over = scrumSprint?.end ? Date.parse(scrumSprint.end) < Date.now() : false;
  const title = data ? (
    <>
      {scrumSprint ? scrumSprint.name : data.board.name}
      {ends && (
        <span className="font-normal text-fg-muted">
          {" "}
          {over ? "ended" : "ends"} <span className="whitespace-nowrap">{ends}</span>
        </span>
      )}
    </>
  ) : (
    "Navigator"
  );
  const age = data?.age_seconds ?? 0;
  const eyebrow = data ? (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {scrumSprint && (
        <>
          <span>{data.board.name}</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      <span data-testid="navigator-synced">
        {age > 20 ? `Jira read ${ageWords(age)} ago` : data.synced_at ? `Jira read ${waited(data.synced_at) === "just now" ? "just now" : `${waited(data.synced_at)} ago`}` : "When Jira was read isn\u2019t known"}
      </span>
      {updating || switching ? (
        <span role="status" data-testid="navigator-updating">
          Updating
        </span>
      ) : (
        <button type="button" onClick={() => void load(true, true)} data-testid="navigator-refresh" className={`rounded text-fg-secondary underline underline-offset-4 hover:text-fg max-md:py-3 ${focusRing}`}>
          Refresh
        </button>
      )}
    </span>
  ) : status === "loading" ? (
    "Reading your board"
  ) : undefined;

  // One menu for every sprint and board: the team's own sprint first, so there
  // is always a way back, then the other active ones, the next ones, and the
  // other boards. The team's sprint is the address with no sprint in it.
  const teamSprint = data?.sprints?.find((x) => x.team);
  const boardId = data?.board.id ?? board;
  const pickerItems: SelectItem[] = useMemo(() => {
    const groups: { group: string; options: { value: string; label: string; description?: string }[] }[] = [];
    const active = data?.board.kind === "scrum" ? (data.sprints ?? []) : [];
    if (data && active.length) {
      const team = active.filter((x) => x.team);
      const rest = active.filter((x) => !x.team);
      const n = (x: number) => `${x} ${x === 1 ? "ticket" : "tickets"}`;
      groups.push({
        group: "Active sprints",
        options: [...team, ...rest].map((x) => ({ value: `${data.board.id}|${x.team ? "" : x.id}`, label: x.name, description: x.team ? `Your team\u2019s sprint, ${n(x.tickets)}` : n(x.tickets) })),
      });
    } else if (data) {
      groups.push({ group: data.board.kind === "kanban" ? "This board" : "Active sprint", options: [{ value: `${data.board.id}|`, label: data.board.kind === "kanban" ? data.board.name : (data.sprint?.name ?? "The active sprint") }] });
    }
    const here = boards?.find((b) => b.id === boardId);
    const future = (here?.sprints ?? []).filter((s) => s.state !== "active" && !active.some((a) => a.id === s.id));
    if (future.length) groups.push({ group: "Not started yet", options: future.map((s) => ({ value: `${here!.id}|${s.id}`, label: s.name })) });
    const others = (boards ?? []).filter((b) => b.id !== boardId);
    if (others.length) groups.push({ group: "Other boards", options: others.map((b) => ({ value: `${b.id}|`, label: b.name, description: b.kind === "kanban" ? "Kanban" : "Its active sprint" })) });
    return groups;
  }, [boards, data, boardId]);
  const pickerCount = pickerItems.reduce((n, g) => n + ("options" in g ? g.options.length : 1), 0);
  const chosenId = data?.sprints?.find((x) => x.chosen)?.id ?? sprint;
  const current = `${boardId}|${!chosenId || chosenId === teamSprint?.id ? "" : chosenId}`;
  const known = pickerItems.some((g) => "options" in g && g.options.some((o) => o.value === current));
  const picker =
    pickerCount > 1 ? (
      <Select
        aria-label="Sprint or board"
        value={known ? current : `${boardId}|`}
        onChange={(v) => {
          const [b, sp] = v.split("|");
          // The team's own sprint on its own board is the plain address.
          router.push(courseHref({ board: sp || b !== boardId || board ? b : "", sprint: sp }));
        }}
        options={pickerItems}
        className="w-full sm:w-64"
        placeholder="Pick a sprint"
      />
    ) : undefined;
  const unlinked = data?.mine_basis === "none";
  const suggestion = data?.mine_suggested && !gone.includes(data.mine_suggested.account_id) ? { ...data.mine_suggested, why: data.mine_suggested.reason } : null;
  const connectCode = async () => {
    try {
      const r = await foryouApi.linkCode();
      setLinkCode({ code: r.code, expires_at: r.expires_at, atlassian: r.atlassian === true });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "A code couldn't be made.", "error");
    }
  };
  const linked = (name: string, words?: string) => {
    setChangeOpen(false);
    setLinkedAs(name);
    // The page says so at once, from the answer to the pick; the fresh read
    // that follows only fills Mine. A read that fails says so, never silence.
    setData((d) => (d ? { ...d, mine_basis: "linked", mine_suggested: null, mine_candidates: [], mine_linked_as: { account_id: "", name } } : d));
    // "Linked as" only when the server's identity says the pick is enough to act.
    toast(words ?? `Linked as ${name}`);
    picked.current = true;
    keepView("mine");
    if (who === "mine") void load(true, true);
    else {
      askFresh.current = true;
      setWho("mine");
    }
  };
  const linkCard = (
    <JiraLinkCard
      suggestion={suggestion}
      lead="Say who you are in Jira to see your own tickets here"
      onLinked={linked}
      onDismissed={() => {
        if (data?.mine_suggested) setGone((g) => [...g, data.mine_suggested!.account_id]);
        void load(true);
      }}
      onUseCode={() => void connectCode()}
    />
  );
  const header = (
    <PageHeader
      title={title}
      eyebrow={eyebrow}
      actions={
        data ? (
          <div className="flex w-full flex-wrap items-center gap-2" data-testid="navigator-toolbar">
            {picker}
            <div className="max-sm:w-full">
              <ViewSwitch value={who} counts={unlinked ? { everyone: data.counts?.everyone } : data.counts} busy={switching} onChange={pick} />
            </div>
          </div>
        ) : undefined
      }
    />
  );
  // Always a way back from another sprint or board.
  const away = !!data && ((!!teamSprint && !teamSprint.chosen) || (!!board && !!boards && boards.length > 1 && boards[0].id !== board));
  const back = away ? (
    <button type="button" onClick={() => router.push(courseHref(teamSprint && !teamSprint.chosen ? { board } : {}))} className={`mt-3 rounded text-sm text-accent underline underline-offset-4 max-md:py-2 ${focusRing}`} data-testid="navigator-back-to-team">
      Back to {teamSprint && !teamSprint.chosen ? teamSprint.name : (boards?.[0]?.name ?? "your board")}
    </button>
  ) : !data && status !== "loading" && (board || sprint) ? (
    <Link href={courseHref({})} className={`mt-3 inline-block rounded text-sm text-accent underline underline-offset-4 max-md:py-2 ${focusRing}`} data-testid="navigator-back-to-team">
      Back to your team&rsquo;s sprint
    </Link>
  ) : null;
  const jiraName = linkedAs || data?.mine_linked_as?.name;
  const account =
    data?.mine_basis === "linked" && jiraName ? (
      <p className="mt-10 text-xs text-fg-muted" data-testid="navigator-linked-as">
        Jira: {jiraName}{" "}
        <button type="button" onClick={() => setChangeOpen(true)} className={`ml-2 rounded text-fg-secondary underline underline-offset-4 hover:text-fg max-md:py-3 ${focusRing}`} data-testid="navigator-linked-change">
          Change
        </button>
      </p>
    ) : null;

  if (status === "loading") {
    return (
      <Page testId="navigator">
        {header}
        <CourseSkeleton />
      </Page>
    );
  }
  if (status === "error") {
    return (
      <Page testId="navigator">
        {header}
        {back}
        <Problem title="Navigator couldn't be read" details={problem} onRetry={() => void load()} testId="navigator-error">
          Nothing was changed. Check your connection and try again.
        </Problem>
      </Page>
    );
  }
  if (status === "unread") {
    return (
      <Page testId="navigator">
        {header}
        {back}
        <Problem tone="warning" title="Jira's sprint couldn't be read" onRetry={() => void load()} testId="navigator-unread">
          {problem}
        </Problem>
      </Page>
    );
  }
  if (status === "old") {
    return (
      <Page testId="navigator">
        {header}
        {back}
        <EmptyState icon={<NavigatorIcon />} title="Navigator isn't on this install yet" testId="navigator-old">
          This CoderHelm doesn&rsquo;t serve Navigator yet. It arrives with the next update.
        </EmptyState>
      </Page>
    );
  }
  if (status === "not_connected") {
    return (
      <Page testId="navigator">
        {header}
        <EmptyState
          icon={<NavigatorIcon />}
          title="Connect Jira to see your sprint"
          testId="navigator-not-connected"
          action={
            <Link href="/settings/integrations/jira" className={buttonClass("primary", "md")}>
              Connect Jira
            </Link>
          }
        >
          Navigator reads your team&rsquo;s sprint or kanban board from Jira, then keeps the order of work and tells you what is stuck. Nothing is shown until Jira is connected.
        </EmptyState>
      </Page>
    );
  }
  if (status === "app_old" || !data) {
    return (
      <Page testId="navigator">
        {header}
        <Problem
          tone="warning"
          title="Update the CoderHelm Jira app"
          testId="navigator-app-old"
          action={
            <Link href="/settings/integrations/jira" className={buttonClass("secondary", "sm")}>
              Open the Jira settings
            </Link>
          }
        >
          Your Jira site runs an older CoderHelm app that can&rsquo;t read the sprint for Navigator. An Atlassian site admin updates it; the Jira settings say how.
        </Problem>
      </Page>
    );
  }

  // The no-plan row says this one.
  const plainUnknowns = data.unknowns.filter((u) => !/ no plan yet, so (its|their) order is (unknown|a guess)\.$/.test(u));
  const noSprint = data.board.kind === "scrum" && !data.sprint;
  const itemOpen = !!item;

  const drawer = (
    <TicketDrawer
      open={itemOpen}
      itemKey={item}
      data={data}
      onClose={closeItem}
      returnFocusTo={opener}
      renderSuggestion={renderSuggestion}
      onRules={patchRules}
      reload={() => void load(true)}
      onOpenPlan={(run, change) => setPlanFor({ run, change })}
      onGive={(key, after) => setGive({ keys: [key], planFirst: false, after, board: board || undefined, sprint: sprint || undefined })}
      onChanged={(message) => {
        toast(message);
        forYouChanged();
        void load(true);
      }}
      onGaveBack={(message) => {
        toast(message);
        forYouChanged();
        void load(true);
      }}
    />
  );
  const sheets = (
    <>
      {drawer}
      <ChangeJiraSheet open={changeOpen} onClose={() => setChangeOpen(false)} onPicked={linked} onUseCode={() => { setChangeOpen(false); void connectCode(); }} />
      <LinkSheet code={linkCode} onClose={() => setLinkCode(null)} onLinked={linked} />
      <PlanSheet
        run={planFor?.run ?? null}
        startChanging={planFor?.change ?? false}
        onClose={() => setPlanFor(null)}
        onAnswered={(approved) => {
          setPlanFor(null);
          toast(approved ? "Approved. CoderHelm codes from this plan now." : "Sent. CoderHelm plans again and asks for your OK again.");
          forYouChanged();
          void load(true);
        }}
      />
      <PlanAllSheet
        open={planAll}
        tickets={ready?.tickets ?? []}
        titles={new Map(data.items.map((i) => [i.key, i.title]))}
        onClose={() => setPlanAll(false)}
        onDone={(message) => {
          setPlanAll(false);
          toast(message);
          readReady();
        }}
      />
      <RulesSheet
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        onSaved={() => {
          setRulesOpen(false);
          toast("The ready rules are saved.");
          readReady();
        }}
      />
      <GiveSheet
        target={give}
        tickets={[]}
        onClose={() => setGive(null)}
        onGiven={(_keys, _planFirst, message) => {
          setGive(null);
          toast(message);
          forYouChanged();
          void load(true);
        }}
      />
      <GiveAllPanel
        open={giveAllOpen}
        board={board || undefined}
        sprint={sprint || undefined}
        onClose={() => setGiveAllOpen(false)}
        onStarted={(q, message) => {
          setGiveAllOpen(false);
          setGiveAll((g) => (g ? { ...g, queue: q, offer: null } : { sprint: { id: q.sprint, name: q.sprint_name }, queue: q, can_give: true, offer: null }));
          toast(message);
          forYouChanged();
          void load(true);
        }}
      />
      <Modal open={ruleOpen} onOpenChange={setRuleOpen} title="Add an order rule" description="Say which ticket waits for which. CoderHelm holds to it." testId="navigator-rule-modal">
        <RuleForm
          items={data.items}
          rules={data.rules}
          testId="navigator-rule-form-modal"
          onAdded={(rule) => {
            patchRules((rules) => (rules.some((x) => x.id === rule.id) ? rules : [...rules, rule]));
            setRuleOpen(false);
            toast(addedWords(rule, data.items));
            void load(true);
          }}
        />
      </Modal>
    </>
  );

  const askWho = unlinked ? (
    <div className="mt-6 max-w-2xl" data-testid="navigator-who">
      {linkCard}
    </div>
  ) : null;

  if (noSprint || data.items.length === 0) {
    // With nothing on the whole board, it is the board that is empty, not the viewer's part of it.
    const mineEmpty = !noSprint && data.view === "mine" && data.counts?.everyone !== 0;
    return (
      <Page testId="navigator">
        {header}
        {back}
        {askWho}
        {banner}
        {noSprint ? (
          <EmptyState icon={<NavigatorIcon />} title="No active sprint" testId="navigator-no-sprint">
            Navigator shows a sprint once one is started in Jira. Pick another board or sprint above, or start the next sprint in Jira.
          </EmptyState>
        ) : mineEmpty ? (
          <EmptyState
            icon={<NavigatorIcon />}
            title={unlinked ? "CoderHelm doesn\u2019t know which tickets are yours" : "None of these tickets are yours"}
            testId={unlinked ? "navigator-mine-unlinked" : "navigator-mine-empty"}
            action={
              <button type="button" onClick={() => pick("everyone")} className={buttonClass("secondary", "md")} data-testid="navigator-see-everyone">
                {data.counts?.everyone ? `See all ${data.counts.everyone} tickets` : "See everyone\u2019s"}
              </button>
            }
          >
            {unlinked ? "Your tickets are found by your Jira account. Say who you are in Jira once and they show here." : `Nothing in ${scrumSprint?.name ?? data.board.name} is assigned to you${jiraName ? ` (${jiraName} in Jira)` : ""}.`}
          </EmptyState>
        ) : (
          <EmptyState icon={<NavigatorIcon />} title="No tickets on this board" testId="navigator-no-items">
            Nothing is open here right now. Tickets show once they are in the sprint, or on the board&rsquo;s active columns.
          </EmptyState>
        )}
        {plainUnknowns.length > 0 && <div className="mt-4"><Unknowns lines={plainUnknowns} /></div>}
        {account}
        {sheets}
      </Page>
    );
  }

  const openHere = (el: HTMLElement | null, key: string) => {
    if (el) onOpenItem(el);
    if (key) {
      pushed.current = true;
      setParams({ item: key });
    }
  };
  /** A number in the verdict, or the no-plan row, shows its tickets. */
  const showOnly = (s: Show) => {
    setParams({ show: show === s ? "" : s }, { replace: true });
    if (show !== s) document.getElementById("navigator-all")?.scrollIntoView({ block: "start" });
  };

  if (tab === "order") {
    return (
      <Page testId="navigator">
        {header}
        {back}
        <section aria-labelledby="h-order" className="mt-6" data-testid="navigator-main" id="navigator-main">
          <Link href={courseHref({ board, sprint, show })} className={`rounded text-sm text-accent underline underline-offset-4 max-md:inline-block max-md:py-2 ${focusRing}`} data-testid="navigator-order-back">
            Back to {scrumSprint ? "the sprint" : "the board"}
          </Link>
          <SectionHeading id="h-order" className="mt-4">
            Full order
          </SectionHeading>
          <div className="mt-4">
            <Waves data={data} where={where} filters={filters} onOpen={onOpenItem} onAddRule={() => setRuleOpen(true)} />
          </div>
        </section>
        {sheets}
      </Page>
    );
  }

  return (
    <Page testId="navigator">
      {header}
      {back}
      {askWho}
      {banner}
      <div className={`mt-6 ${switching ? "opacity-60 transition-opacity motion-reduce:transition-none" : ""}`} aria-busy={switching}>
        <Verdict data={data} filters={filters} show={show} onShow={showOnly} onOpen={openHere} />

        {plainUnknowns.length > 0 && (
          <div className="mt-3">
            <Unknowns lines={plainUnknowns} />
          </div>
        )}
        {giveAll?.queue && queueRuns && (
          <div className="mt-6">
            <GiveAllStrip
              queue={giveAll.queue}
              board={board || undefined}
              onChanged={(q) => {
                setGiveAll((g) => (g ? { ...g, queue: q } : g));
                forYouChanged();
                void load(true);
              }}
              onOpen={(key) => setParams({ item: key })}
            />
          </div>
        )}
        <div className="mt-10 grid items-start gap-x-6 gap-y-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section aria-labelledby="h-decide" className="min-w-0" data-testid="navigator-decide">
            <SectionHeading id="h-decide" count={toDecide || undefined}>
              Needs a decision
            </SectionHeading>
            <div className="mt-3">
              <Decisions
                rows={rows}
                a={{
                  mine: data.view === "mine",
                  where,
                  local,
                  byKey,
                  onAccept: accept,
                  onDismiss: dismiss,
                  onUndo: undoDismiss,
                  onOpen: openHere,
                  onPlanAll: () => setGive({ keys: [...(noPlanOf(data) ?? [])], planFirst: true, board: board || undefined, sprint: sprint || undefined }),
                  onShowUnplanned: () => showOnly("noplan"),
                  onGiveAll: () => setGiveAllOpen(true),
                }}
              />
            </div>
          </section>
          <section aria-labelledby="h-next" className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <SectionHeading id="h-next">Start next</SectionHeading>
              <span className="flex items-center gap-3">
                <Link href={courseHref({ board, sprint, tab: "order" })} className={`rounded text-sm text-accent underline underline-offset-4 ${focusRing}`} data-testid="navigator-full-order">
                  Full order
                </Link>
                {giveAll?.can_give && !queueRuns && (
                  <button type="button" onClick={() => setGiveAllOpen(true)} className={buttonClass("secondary", "sm")} data-testid="navigator-give-all">
                    Give all to CoderHelm
                  </button>
                )}
              </span>
            </div>
            <div className="mt-3">
              <StartNext rows={next} mine={data.view === "mine"} where={where} onOpen={onOpenItem} places={places} queue={giveAll?.queue ?? null} />
            </div>
          </section>
        </div>
        <WhereRuns items={data.items} />
        <section aria-labelledby="h-all" id="navigator-all" className="mt-10 min-w-0 scroll-mt-6" data-testid="navigator-main">
          <SectionHeading id="h-all" count={data.items.length}>
            {data.view === "mine" ? "Your tickets" : "All tickets"}
          </SectionHeading>
          <div className="mt-3">
            <AllTickets items={data.items} mine={data.view === "mine"} doneRead={data.forecast.done_read !== false} filters={filters} show={show} phone={phone} where={where} onShow={(s) => setParams({ show: s }, { replace: true })} onOpen={onOpenItem} planned={planned} places={places} queue={giveAll?.queue ?? null} ready={readyMap} readyBar={ready ? <ReadySummary ready={ready} show={show} onShow={(v) => setParams({ show: v }, { replace: true })} onPlanAll={() => setPlanAll(true)} onRules={() => setRulesOpen(true)} /> : null} />
          </div>
        </section>
      </div>
      {account}
      {sheets}
    </Page>
  );
}
