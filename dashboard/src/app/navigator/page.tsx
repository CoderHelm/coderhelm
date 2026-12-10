"use client";

// Navigator: CoderHelm as the team's project manager (GET /api/navigator, the
// team's Jira board). The forecast and what is stuck on top; then the board
// by stage, or the order of work as waves; and CoderHelm's suggestions beside
// them. A ticket opens beside the board at /navigator?item=KEY. On a phone it is
// one column: what to decide first, then what comes next, then the board.
//
// A suggestion answered here changes at once and is undone if the server
// says no. "Not now" is held back for a few seconds so it can be taken back;
// it is sent when they pass, and when the page is left.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { NavigatorIcon } from "@/components/icons";
import { useListParams } from "@/components/list/params";
import { Modal } from "@/components/modal";
import { Page, PageHeader, Section, SectionHeading } from "@/components/page";
import { Problem } from "@/components/problem";
import { RoleGuard } from "@/components/role-guard";
import { Select, type SelectItem } from "@/components/select";
import { JiraLinkCard } from "@/components/jira-link-card";
import { ChangeJiraSheet, LinkSheet } from "../foryou/accounts";
import { foryouApi } from "@/lib/foryou";
import { Skeleton } from "@/components/skeleton";
import { Tabs } from "@/components/tabs";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { usePhone } from "@/hooks/use-phone";
import { api, ApiError } from "@/lib/api";
import { courseHref, doneWords, sprintDates, daysLeft, type BoardChoice, type CourseData, type CourseSuggestion, type Rule } from "@/lib/navigator";
import { forYouChanged, waited } from "@/lib/foryou";
import { PlanSheet } from "../foryou/plan";
import { GiveSheet, type GiveTarget } from "../foryou/give-sheet";
import { Board, Forecast, NextInOrder, StageList, StuckCard, SuggestionCard, SuggestionRow, UnplannedLine, Unknowns, ViewSwitch, Waves, type Local } from "./parts";
import { RuleForm } from "./rule-form";
import { TicketDrawer } from "./ticket";

const POLL_MS = 30_000;
/** How long "Not now" can be taken back before it is sent. */
const DISMISS_HOLD_MS = 6_000;
/** How long a done suggestion stays in place, so its Undo can be reached. */
const DONE_HOLD_MS = 8_000;

type Status = "loading" | "ok" | "error" | "not_connected" | "app_old" | "old" | "unread";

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
    <div className="space-y-6" aria-busy="true" data-testid="navigator-loading">
      <div className="rounded-lg border border-line bg-surface p-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-2 w-full" />
        <Skeleton className="mt-3 h-3 w-2/3" />
      </div>
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2, 3].map((c) => (
          <div key={c} className="w-56 shrink-0 space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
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
  const [params, setParams] = useListParams({ board: "", sprint: "", view: "", tab: "", item: "" });
  const { board, sprint, item } = params;
  // Older links used view=order for the second tab.
  const tab = params.tab || (params.view === "order" ? "order" : "");
  // A page load opens on Mine. Only an address that says view=everyone opens
  // on Everyone; picking it here lasts for this visit and is never stored.
  const [who, setWho] = useState<"mine" | "everyone">(params.view === "everyone" ? "everyone" : "mine");
  const [switching, setSwitching] = useState(false);

  const [data, setData] = useState<CourseData | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [problem, setProblem] = useState("");
  const [boards, setBoards] = useState<BoardChoice[] | null>(null);
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [planFor, setPlanFor] = useState<{ run: string; change: boolean } | null>(null);
  const [give, setGive] = useState<GiveTarget | null>(null);
  const [ruleOpen, setRuleOpen] = useState(false);
  // Linking the viewer's own Jira account, right on this page.
  const [linkedAs, setLinkedAs] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [changeOpen, setChangeOpen] = useState(false);
  const [linkCode, setLinkCode] = useState<{ code: string; expires_at?: string; atlassian?: boolean } | null>(null);
  const seq = useRef(0);
  const haveData = useRef(false);
  // The view the data on screen was read for, so a switch that fails goes back.
  const shownView = useRef<"mine" | "everyone">(params.view === "everyone" ? "everyone" : "mine");
  const timers = useRef(new Map<string, number>());
  const pendingDismiss = useRef(new Set<string>());
  const opener = useRef<HTMLElement | null>(null);
  const pushed = useRef(false);

  // ── Reading ───────────────────────────────────────────────────────────
  const load = useCallback(
    async (quiet = false, refresh = false) => {
      const mine = ++seq.current;
      if (!quiet) setStatus("loading");
      try {
        const d = await api.course(board || undefined, sprint || undefined, who, refresh);
        if (mine !== seq.current) return;
        haveData.current = true;
        shownView.current = d.view === "everyone" ? "everyone" : d.view === "mine" ? "mine" : who;
        setData(d);
        setStatus("ok");
        setSwitching(false);
      } catch (e) {
        setSwitching(false);
        if (mine !== seq.current) return;
        // A read in the background that fails leaves what is on screen.
        if (quiet && haveData.current) {
          // A failed switch puts the toggle back on the view the screen shows.
          if (who !== shownView.current) {
            setWho(shownView.current);
            toast("Couldn't switch the view. Showing the one you had.");
          } else if (refresh) {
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
    [board, sprint, who, toast],
  );

  // A new board or sprint is a new page. Switching Mine and Everyone keeps
  // what is on screen, dimmed, until the answer for the other view lands.
  const lastWhere = useRef(`${board}|${sprint}`);
  useEffect(() => {
    const here = `${board}|${sprint}`;
    if (lastWhere.current !== here || !haveData.current) {
      lastWhere.current = here;
      haveData.current = false;
      setData(null);
      void load();
    } else {
      setSwitching(true);
      void load(true);
    }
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

  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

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

  const indexOf = (id: string) => Math.max(0, (data?.suggestions ?? []).findIndex((s) => s.id === id));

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
        later(s.id, DONE_HOLD_MS, () => setL(s.id, null));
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

  // ── What shows ───────────────────────────────────────────────────────
  const stuckKeys = useMemo(() => new Set((data?.stuck ?? []).map((s) => s.key)), [data]);
  // A stuck row's action is the suggestion the server linked to it, or the stuck-kind suggestion for its ticket.
  const stuckSug = useMemo(() => {
    const m = new Map<string, CourseSuggestion>();
    for (const st of data?.stuck ?? []) {
      const s = data?.suggestions.find((x) => x.id === st.suggestion_id) ?? data?.suggestions.find((x) => x.kind === "stuck" && x.keys.includes(st.key));
      if (s) m.set(st.key, s);
    }
    return m;
  }, [data]);
  const rail = useMemo(() => {
    const linked = new Set([...stuckSug.values()].map((s) => s.id));
    // The unplanned line carries the plan action; its suggestion is not shown twice.
    const hasLine = (data?.unplanned_count ?? 0) > 0;
    const list = (data?.suggestions ?? []).filter((s) => !linked.has(s.id) && !(hasLine && s.kind === "plan_more"));
    for (const [id, l] of Object.entries(local)) {
      if ((l.state === "accepted" || l.state === "dismissed") && !linked.has(id) && !list.some((s) => s.id === id)) list.splice(Math.min(l.index, list.length), 0, l.s);
    }
    return list;
  }, [data, local, stuckSug]);
  const open = rail.filter((s) => !local[s.id] || local[s.id].state === "error").length;

  const where = { board, sprint, tab };
  const unplannedKeys = useMemo(() => new Set(data?.unplanned ?? []), [data]);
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
  const dateParts = scrumSprint ? [sprintDates(scrumSprint), daysLeft(scrumSprint)].filter(Boolean) : data?.board.kind === "kanban" ? ["Kanban board"] : [];
  const title = data ? (
    <>
      <span className="whitespace-nowrap">{scrumSprint ? scrumSprint.name : data.board.name}</span>
      {dateParts.map((d) => (
        <span key={d} className="whitespace-nowrap font-normal text-fg-muted">
          {" "}
          · {d}
        </span>
      ))}
    </>
  ) : (
    "Navigator"
  );
  const stale = data?.synced_at ? Date.now() - Date.parse(data.synced_at) > 30 * 60_000 : false;
  const eyebrow = data ? (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>{data.board.name}</span>
      <span aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1.5" data-testid="navigator-synced">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${data.synced_at ? (stale ? "bg-warn-solid" : "bg-good-solid") : "bg-neutral-solid"}`} />
        {data.synced_at ? `Synced with Jira ${waited(data.synced_at) === "just now" ? "just now" : `${waited(data.synced_at)} ago`}` : "Sync time unknown"}
      </span>
      {(data.age_seconds ?? 0) > 20 && (
        <>
          <span aria-hidden="true">·</span>
          <span data-testid="navigator-age">Read {ageWords(data.age_seconds ?? 0)} ago</span>
          <button type="button" onClick={() => void load(true, true)} data-testid="navigator-refresh" className={`${buttonClass("ghost", "sm")} -my-1 text-accent`}>
            Refresh
          </button>
        </>
      )}
    </span>
  ) : undefined;

  const pickerItems: SelectItem[] = useMemo(() => {
    if (!boards) return [];
    return boards.map((b) => ({
      group: b.name,
      options:
        b.kind === "scrum"
          ? [{ value: `${b.id}|`, label: `${b.name} · Active sprint` }, ...(b.sprints ?? []).filter((s) => s.state !== "active").map((s) => ({ value: `${b.id}|${s.id}`, label: `${b.name} · ${s.name}` }))]
          : [{ value: `${b.id}|`, label: `${b.name} · Kanban` }],
    }));
  }, [boards]);
  const pickerCount = pickerItems.reduce((n, g) => n + ("options" in g ? g.options.length : 1), 0);
  // The picker's own sprints are the future ones; a chosen active sprint is the
  // board's "Active sprint" entry here (the sprint chips below say which).
  const futureChosen = sprint && pickerItems.some((g) => "options" in g && g.options.some((o) => o.value === `${data?.board.id}|${sprint}`));
  const current = data ? `${data.board.id}|${futureChosen ? sprint : ""}` : "";
  const picker =
    pickerCount > 0 ? (
      <Select
        aria-label="Board and sprint"
        value={current}
        onChange={(v) => {
          const [b, sp] = v.split("|");
          router.push(courseHref({ board: b, sprint: sp }));
        }}
        options={pickerItems}
        className="w-full sm:w-72"
        placeholder="Pick a board"
      />
    ) : undefined;

  // Every active sprint of the board, whichever one is chosen: the full name,
  // its ticket count as a badge, the team's own marked. One click each; the
  // team's sprint is the address with no sprint in it.
  const teamSprint = data?.sprints?.find((x) => x.team);
  const sprintSwitch =
    data?.board.kind === "scrum" && data.sprints && data.sprints.length > 1 ? (
      <div role="group" aria-label="Active sprint" className="flex w-full flex-wrap items-center gap-2" data-testid="navigator-sprints">
        {data.sprints.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.chosen}
            onClick={() => router.push(courseHref({ board, sprint: x.team ? "" : x.id }))}
            data-testid="navigator-sprint-option"
            className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm ${focusRing} ${x.chosen ? "border-accent bg-accent-soft text-fg-strong" : "border-line bg-surface text-fg-secondary hover:bg-inset"}`}
          >
            <span className="min-w-0 break-words font-medium">{x.name}</span>
            <span className="shrink-0 rounded-full bg-inset px-2 text-xs tabular-nums text-fg-muted" data-testid="navigator-sprint-count">
              {x.tickets}
            </span>
            {x.team && (
              <span className="shrink-0 text-xs font-normal text-accent" data-testid="navigator-sprint-team">
                Your team&rsquo;s sprint
              </span>
            )}
          </button>
        ))}
        {teamSprint && !teamSprint.chosen && (
          <button type="button" onClick={() => router.push(courseHref({ board }))} className={`${buttonClass("ghost", "sm")} text-accent`} data-testid="navigator-back-to-team">
            Back to {teamSprint.name}
          </button>
        )}
      </div>
    ) : undefined;
  const suggestion = data?.mine_suggested && !gone.includes(data.mine_suggested.account_id) ? { ...data.mine_suggested, why: data.mine_suggested.reason } : null;
  const connectCode = async () => {
    try {
      const r = await foryouApi.linkCode();
      setLinkCode({ code: r.code, expires_at: r.expires_at, atlassian: r.atlassian === true });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "A code couldn't be made.", "error");
    }
  };
  const linked = (name: string) => {
    setChangeOpen(false);
    setLinkedAs(name);
    // The page says so at once, from the answer to the pick; the fresh read
    // that follows only fills Mine. A read that fails says so, never silence.
    setData((d) => (d ? { ...d, mine_basis: "linked", mine_suggested: null, mine_candidates: [], mine_linked_as: { account_id: "", name } } : d));
    toast(`Linked as ${name}. Mine shows your tickets now.`);
    void load(true, true);
  };
  const linkCard = (
    <JiraLinkCard
      suggestion={suggestion}
      lead="Link your Jira account to see your tickets under Mine"
      onLinked={linked}
      onDismissed={() => {
        if (data?.mine_suggested) setGone((g) => [...g, data.mine_suggested!.account_id]);
        void load(true);
      }}
      onUseCode={() => void connectCode()}
    />
  );
  const header = <PageHeader title={title} eyebrow={eyebrow} actions={picker} />;
  // Whose work, and which sprint, on one row under the title.
  const toolbar = (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="navigator-toolbar">
      <div className="w-full sm:w-auto">
        <ViewSwitch value={who} counts={data?.counts} busy={switching} onChange={setWho} />
      </div>
      {sprintSwitch}
      {switching && (
        <span role="status" className="text-xs text-fg-muted">
          Updating
        </span>
      )}
      {who === "mine" && data?.mine_basis === "none" && data.items.length > 0 && <div className="w-full max-w-xl">{linkCard}</div>}
      {who === "mine" && data?.mine_basis === "linked" && (linkedAs || data.mine_linked_as?.name) && (
        <p className="w-full text-sm text-fg-secondary" data-testid="navigator-linked-as">
          Linked as {linkedAs || data.mine_linked_as?.name} &middot;{" "}
          <button type="button" onClick={() => setChangeOpen(true)} className="rounded text-accent underline underline-offset-4 hover:no-underline" data-testid="navigator-linked-change">
            Change
          </button>
        </p>
      )}
    </div>
  );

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

  const unplannedN = data.unplanned_count ?? data.unplanned?.length ?? 0;
  // The line is built from the count, never read back out of the server's words.
  const planWords =
    unplannedN > 0
      ? `${unplannedN} ${unplannedN === 1 ? "ticket has" : "tickets have"} no plan yet, so ${unplannedN === 1 ? "its" : "their"} order is unknown.`
      : undefined;
  const plainUnknowns = data.unknowns.filter((u) => !/ no plan yet, so (its|their) order is unknown\.$/.test(u));
  const planSug = data.suggestions.find((x) => x.kind === "plan_more");
  const unplannedLine =
    planWords && unplannedN > 0 ? (
      <div className="mt-4">
        <UnplannedLine
          keys={data.unplanned ?? []}
          count={unplannedN}
          line={planWords}
          where={where}
          onOpen={onOpenItem}
          onPlan={planSug ? () => accept(planSug) : () => setGive({ keys: data.unplanned ?? [], planFirst: true })}
        />
      </div>
    ) : null;
  const scopeNote =
    data.board.kind === "scrum" && (data.left_out ?? 0) > 0 ? (
      <p className="mt-3 text-xs text-fg-muted" data-testid="navigator-scope">
        Showing {data.sprint?.name ?? "the active sprint"}. {data.left_out} {data.left_out === 1 ? "ticket" : "tickets"} of other or future sprints {data.left_out === 1 ? "is" : "are"} left out.
      </p>
    ) : null;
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
      onGive={(key) => setGive({ keys: [key], planFirst: false })}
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
      <GiveSheet
        target={give}
        tickets={[]}
        onClose={() => setGive(null)}
        onGiven={(_keys, planFirst, message) => {
          setGive(null);
          toast(planFirst ? `${message} It writes the plan first and waits for your OK.` : message);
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
            toast(rule.jira && !rule.jira.written ? `Rule added. ${rule.jira.note || "Not written to Jira (no permission)"}.` : "Rule added");
            void load(true);
          }}
        />
      </Modal>
    </>
  );

  if (noSprint || data.items.length === 0) {
    return (
      <Page testId="navigator">
        {header}
        {toolbar}
        {!noSprint && who === "mine" && data.mine_basis === "none" ? (
          <div className="mt-6 max-w-xl space-y-3" data-testid="navigator-mine-unlinked">
            <h2 className="text-base font-semibold text-fg-strong">Mine is empty because CoderHelm doesn&rsquo;t know your Jira account</h2>
            <p className="text-sm text-fg-secondary">Your tickets are found by your Jira account. Link it once and they show here. Everyone shows the whole sprint meanwhile.</p>
            {linkCard}
          </div>
        ) : noSprint ? (
          <EmptyState icon={<NavigatorIcon />} title="No active sprint" testId="navigator-no-sprint">
            Navigator shows a sprint once one is started in Jira. Pick another board or sprint above, or start the next sprint in Jira.
          </EmptyState>
        ) : (
          <EmptyState icon={<NavigatorIcon />} title="No tickets on this board" testId="navigator-no-items">
            Nothing is open here right now. Tickets show once they are in the sprint, or on the board&rsquo;s active columns.
          </EmptyState>
        )}
        {plainUnknowns.length > 0 && <div className="mt-4"><Unknowns lines={plainUnknowns} /></div>}
        {unplannedLine}
        {sheets}
      </Page>
    );
  }

  const stuckCards = data.stuck.map((st) => {
    const sug = stuckSug.get(st.key);
    return (
      <StuckCard
        key={`${st.key}:${st.kind}`}
        st={st}
        suggestion={sug}
        local={sug ? local[sug.id] : undefined}
        where={where}
        onAccept={() => sug && accept(sug)}
        onUndoDone={() => {
          const l = sug ? local[sug.id] : undefined;
          if (l?.state === "accepted") l.undo?.();
        }}
        onOpen={onOpenItem}
      />
    );
  });

  const railCards = rail.length === 0 ? <p className="text-sm text-fg-muted">Nothing to suggest right now.</p> : rail.map((s) => <div key={s.id}>{renderSuggestion(s)}</div>);

  // ── A phone: decide, then what is next, then the board ───────────────
  if (phone) {
    return (
      <Page testId="navigator">
        {header}
        {toolbar}
        {scopeNote}
        <Forecast data={data} where={where} />
        {plainUnknowns.length > 0 && <div className="mt-4"><Unknowns lines={plainUnknowns} /></div>}
        {unplannedLine}
        <Section title="Decide" id="navigator-decide">
          <div className="space-y-3" data-testid="navigator-decide">
            {stuckCards}
            {railCards}
          </div>
        </Section>
        <Section title="Next in order" id="navigator-next">
          <NextInOrder data={data} where={where} onOpen={onOpenItem} />
        </Section>
        <Section title="Board" id="navigator-board">
          <StageList items={data.items} where={where} stuckKeys={stuckKeys} unplanned={unplannedKeys} onOpen={onOpenItem} />
        </Section>
        {sheets}
      </Page>
    );
  }

  const tabs = [
    { value: "board", label: "Board", href: courseHref({ board, sprint }) },
    { value: "order", label: "Order of work", href: courseHref({ board, sprint, tab: "order" }) },
  ];
  return (
    <Page testId="navigator">
      {header}
      {toolbar}
      {scopeNote}
      <Forecast data={data} where={where} />
      {plainUnknowns.length > 0 && <div className="mt-4"><Unknowns lines={plainUnknowns} /></div>}
        {unplannedLine}
      {stuckCards.length > 0 && (
        <Section title={`Stuck (${stuckCards.length})`} id="navigator-stuck">
          <p className="mb-3 max-w-prose text-sm text-fg-muted">Work that has stopped moving, why, and the next step.</p>
          <div className="grid gap-3 md:grid-cols-2" data-testid="navigator-stuck-list">
            {stuckCards}
          </div>
        </Section>
      )}
      <Tabs label="Navigator views" items={tabs} value={tab === "order" ? "order" : "board"} className="mt-8" />
      {tab === "order" ? (
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
          <div className="min-w-0 xl:order-1" data-testid="navigator-main" id="navigator-main">
            <Waves data={data} where={where} stuckKeys={stuckKeys} unplanned={unplannedKeys} onOpen={onOpenItem} onAddRule={() => setRuleOpen(true)} />
          </div>
          <aside aria-label="Suggestions from CoderHelm" className="min-w-0 xl:order-2" data-testid="navigator-rail">
            <SectionHeading count={`${open} open`}>Suggestions</SectionHeading>
            <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-1">{railCards}</div>
          </aside>
        </div>
      ) : (
        <div className="mt-6 space-y-8" data-testid="navigator-main" id="navigator-main">
          <SuggestionRow cards={rail.map((s) => <div key={s.id} className="h-full [&>article]:h-full">{renderSuggestion(s)}</div>)} open={open} />
          <Board items={data.items} where={where} stuckKeys={stuckKeys} unplanned={unplannedKeys} onOpen={onOpenItem} />
        </div>
      )}
      {sheets}
    </Page>
  );
}
