"use client";

// For you: one person's own page (GET /api/foryou, the session's user only).
// It answers one question: what should I do next? The first thing to do is on
// top with the page's only filled button; everything else that is your move
// follows, grouped by what you do about it. On the right: what CoderHelm is
// doing for you, your sprint, and your own numbers (only you see them).
//
// Keyboard: j/k move between rows, Enter opens the row's main action, H
// snoozes it, D marks it done, G then F comes here from anywhere, ? lists
// the keys.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Page, PageHeader, SectionHeading } from "@/components/page";
import { MoreMenu } from "@/components/list/list";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { GitHubIcon } from "@/components/icons";
import { JiraLinkCard } from "@/components/jira-link-card";
import { Modal } from "@/components/modal";
import { SectionBoundary } from "@/components/section-boundary";
import { buttonClass, focusRing } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ApiError } from "@/lib/api";
import { loadDecisions } from "@/lib/foryou-sources";
import { arrangeMoves, STALE_DAYS } from "@/lib/foryou-moves";
import { apiBase } from "@/lib/runtime-config";
import {
  atlassianLinkWords,
  DEFAULT_LAYOUT,
  forYouChanged,
  foryouApi,
  githubLinkHref,
  githubLinkWords,
  loadForYou,
  loadForYouMain,
  loadStuck,
  rememberCount,
  rememberLanding,
  waited,
  withExtras,
  type ActOp,
  type DismissReason,
  type ForYou,
  type LaterItem,
  type Layout,
  type NeedItem,
  type StuckSlice,
  type Suggestion,
  type WaitingItem,
  type Work,
} from "@/lib/foryou";
import { daysLeftWords } from "@/lib/workdays";
import { AccountsCard, ChangeJiraSheet, LinkSheet } from "./accounts";
import { Customize } from "./customize";
import { GiveSheet, type GiveTarget } from "./give-sheet";
import { Fold, MoveGroupCard, MoveRow, SuggestedRow, UpNext, type MoveActions, type SuggestionActions, type SuggestionSaid } from "./moves";
import { ago, UnownedLine, WaitingRow, WaitingSummaryRow } from "./parts";
import { PlanSheet } from "./plan";
import { AccountsLine, NumbersCard, SideSection, SprintCard, WorkCard } from "./side";

type Local = SuggestionSaid;

const POLL_MS = 15_000;
const POLL_BUSY_MS = 4_000;
/** While something behind the page is being read again, or just after the person changed something. */
const POLL_UPDATING_MS = 2_000;
const AFTER_ACTION_MS = 30_000;
/** A page that stopped changing is read less often, up to this. */
const POLL_MAX_MS = 60_000;
/** The page's own read changes with every poll's clock: only these say it changed. */
const sameRead = (a: ForYou | null, b: ForYou) => !!a && JSON.stringify({ ...a, synced_at: 0, kept: 0 }) === JSON.stringify({ ...b, synced_at: 0, kept: 0 });

/** "Jira and repository tests": names that aren't a product's are lower case after the first. */
function sourceNames(names: string[]): string {
  const all = [...new Set(names)].map((n, i) => (i && /^(Repository|Pull|Approvals|Sprint|Plans|Security)\b/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  return all.length > 2 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}` : all.join(" and ");
}

/** The page, with one more safety net: a crash anywhere in it shows a line with Retry, not the framework's error screen. */
export default function ForYouPage() {
  return (
    <SectionBoundary name="foryou:page">
      <ForYouPageBody />
    </SectionBoundary>
  );
}

function ForYouPageBody() {
  // The page paints from its own read; what takes longer (plans and
  // findings, Navigator's stuck work) arrives after it, each on its own.
  const [base, setBase] = useState<ForYou | null>(null);
  const [decisions, setDecisions] = useState<Awaited<ReturnType<typeof loadDecisions>> | null>(null);
  const [stuck, setStuck] = useState<StuckSlice | "failed" | null>(null);
  const [pollMs, setPollMs] = useState(POLL_MS);
  const data = useMemo(() => {
    if (!base) return null;
    const out = withExtras(base, decisions, stuck && stuck !== "failed" ? stuck : null);
    if (stuck === "failed") out.sources = [...out.sources, { name: "Navigator", read: "failed", detail: "it couldn't be read" }];
    return out;
  }, [base, decisions, stuck]);
  const baseRef = useRef<ForYou | null>(null);
  const asking = useRef({ fresh: false, stuckFresh: false, stuck: false, decisions: false, pending: false });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [give, setGive] = useState<GiveTarget | null>(null);
  const [customize, setCustomize] = useState(false);
  const [help, setHelp] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [code, setCode] = useState<{ code: string; expires_at?: string; atlassian?: boolean } | null>(null);
  const { toast } = useToast();
  const root = useRef<HTMLDivElement | null>(null);

  // Navigator's stuck work: from its kept read at once, then asked again
  // when that read is old (once at a time).
  const loadStuckSlice = useCallback(async () => {
    if (asking.current.stuck) return;
    asking.current.stuck = true;
    try {
      const s1 = await loadStuck();
      setStuck(s1);
      if (s1.stale && !asking.current.stuckFresh) {
        asking.current.stuckFresh = true;
        try {
          const s2 = await loadStuck(true);
          setStuck(s2);
          // The kept read is renewed in the background: look once more soon.
          if (s2.stale) window.setTimeout(() => void loadStuck().then(setStuck, () => undefined), 4_000);
        } catch {
          // The kept read stays, with its age.
        } finally {
          asking.current.stuckFresh = false;
        }
      }
    } catch {
      setStuck((prev) => prev ?? "failed");
    } finally {
      asking.current.stuck = false;
    }
  }, []);

  const loadDecisionRows = useCallback(async () => {
    if (asking.current.decisions) return;
    asking.current.decisions = true;
    try {
      setDecisions(await loadDecisions(baseRef.current?.decisions_read).catch(() => ({ rows: [], sources: [] })));
    } finally {
      asking.current.decisions = false;
    }
  }, []);

  const loadRef = useRef<((quiet?: boolean, extras?: boolean) => Promise<void>) | null>(null);
  // The signals are made in the background the first time: look again in a
  // few seconds (a few times at most) until they are there.
  const pendingLooks = useRef(0);
  const lookAgainWhileSignalsCome = useCallback((r: ForYou | null) => {
    if (!r?.kept?.signals_pending) {
      pendingLooks.current = 0;
      return;
    }
    if (asking.current.pending || pendingLooks.current >= 6) return;
    pendingLooks.current += 1;
    asking.current.pending = true;
    window.setTimeout(() => {
      asking.current.pending = false;
      void loadRef.current?.(true, false);
    }, 3_000);
  }, []);
  const load = useCallback(
    async (quiet = false, extras = true, loud = false) => {
      if (!quiet) setLoading(true);
      try {
        // A poll says which version it shows: when nothing moved the server
        // answers "unchanged" with no body, and the page keeps what it has.
        const r = await loadForYouMain(false, quiet ? baseRef.current?.version : undefined);
        if (!r) {
          // A part that couldn't be read is looked at again soon, not less often.
          setPollMs((ms) => (baseRef.current?.sources.some((x) => x.read === "failed") ? POLL_MS : Math.min(ms * 2, POLL_MAX_MS)));
          setLoading(false);
          lookAgainWhileSignalsCome(baseRef.current);
          return;
        }
        setPollMs((ms) => (sameRead(baseRef.current, r) && !r.sources.some((x) => x.read === "failed") ? Math.min(ms * 2, POLL_MAX_MS) : POLL_MS));
        baseRef.current = r;
        setBase(r);
        setLayout(r.prefs.layout);
        setError(null);
        setLoading(false);
        // After the paint: the slow parts, each into its own place.
        lookAgainWhileSignalsCome(r);
        if (extras && !r.fallback) {
          void loadStuckSlice();
          void loadDecisionRows();
        }
        // Jira answers older than fresh were shown with their age; ask again
        // right away, once at a time.
        // Only the first look asks: a poll is served from the kept page.
        if (r.kept?.stale && !quiet && !asking.current.fresh) {
          asking.current.fresh = true;
          try {
            const f = (await loadForYouMain(true)) ?? r;
            baseRef.current = f;
            setBase(f);
            setLayout(f.prefs.layout);
          } catch {
            // The older read stays on the page, with its age.
          } finally {
            asking.current.fresh = false;
          }
        }
      } catch (e) {
        if (!quiet) setError(e instanceof ApiError ? e.message : String(e));
        else if (loud) toast("Couldn't read your page again. Reload to see the change.", "error");
      } finally {
        setLoading(false);
      }
    },
    [loadStuckSlice, loadDecisionRows, toast],
  );

  useEffect(() => {
    loadRef.current = load;
    void load();
  }, [load]);

  // Back from GitHub (`?github_link=<what happened>`): say it, and drop the
  // word from the address so a reload doesn't say it again.
  const [linkNote, setLinkNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const word = q.get("github_link");
    if (!word) return;
    setLinkNote(githubLinkWords(word));
    q.delete("github_link");
    const rest = q.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
  }, []);

  // Back from Atlassian (`?atlassian_link=<what happened>`): the same, and a
  // link made says who it is as, read from the page itself.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const word = q.get("atlassian_link");
    if (!word) return;
    q.delete("atlassian_link");
    const rest = q.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
    if (word !== "linked") {
      setLinkNote(atlassianLinkWords(word));
      return;
    }
    loadForYou().then(
      (r) => {
        setLinkNote(atlassianLinkWords("linked", r.accounts.jira.name));
        void load(true);
      },
      () => setLinkNote(atlassianLinkWords("linked")),
    );
  }, [load]);

  // Live: read again every few seconds while the page is visible, faster
  // while a ticket is starting.
  const busy = !!data?.sprint.tickets.some((t) => t.delegated?.stage === "starting");
  // A page that hasn't changed is read less often (up to a minute); the
  // slow parts are read on every fourth look.
  const looks = useRef(0);
  // A newer page is being made behind the one shown, or the person just
  // linked or changed something: look every two seconds.
  const [afterAction, setAfterAction] = useState(false);
  useEffect(() => {
    if (!linkNote) return;
    setAfterAction(true);
    const off = window.setTimeout(() => setAfterAction(false), AFTER_ACTION_MS);
    return () => window.clearTimeout(off);
  }, [linkNote]);
  const updating = !!data?.kept?.updating || !!data?.kept?.signals_pending || afterAction;
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      looks.current += 1;
      void load(true, looks.current % 4 === 0);
    }, updating ? POLL_UPDATING_MS : busy ? POLL_BUSY_MS : pollMs);
    return () => window.clearInterval(t);
  }, [load, busy, pollMs, updating]);

  const saveLayout = async (l: Layout) => {
    setLayout(l);
    rememberLanding(l.landing);
    try {
      await foryouApi.prefs({ layout: l });
    } catch {
      toast("Your layout couldn't be saved.", "error");
    }
  };

  // ── Items: snooze, done, undo ───────────────────────────────────────
  const mark = async (item: { key: string; since?: string | null; where: string }, action: "snooze" | "done", until?: string) => {
    setHidden((h) => new Set(h).add(item.key));
    try {
      await foryouApi.mark({ key: item.key, action, since: item.since ?? null, ...(until ? { until } : {}) });
      forYouChanged();
      toast(action === "snooze" ? `Snoozed until ${until ? "Monday" : "tomorrow"} 9:00: ${item.where}` : `Marked done: ${item.where}`, "success", {
        action: {
          label: "Undo",
          onClick: () => {
            void foryouApi.mark({ key: item.key, action: "undo" }).then(() => {
              setHidden((h) => {
                const n = new Set(h);
                n.delete(item.key);
                return n;
              });
              forYouChanged();
              void load(true);
            });
          },
        },
      });
      void load(true);
    } catch {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(item.key);
        return n;
      });
      toast("That couldn't be saved. Try again.", "error");
    }
  };

  // ── Suggestions ─────────────────────────────────────────────────────
  const setL = (key: string, v: Local | null) =>
    setLocal((m) => {
      const n = { ...m };
      if (v) n[key] = v;
      else delete n[key];
      return n;
    });
  const undoSuggestion = async (s: Suggestion, reason?: string) => {
    try {
      await foryouApi.suggestion({ key: s.key, action: "undo", reason });
      setL(s.key, null);
      void load(true);
    } catch {
      toast("That couldn't be undone.", "error");
    }
  };
  const dismiss = async (s: Suggestion) => {
    setL(s.key, { state: "reasons" });
    try {
      await foryouApi.suggestion({ key: s.key, action: "dismiss" });
      toast("Suggestion hidden", "success", { action: { label: "Undo", onClick: () => void undoSuggestion(s) } });
    } catch {
      setL(s.key, null);
      toast("That couldn't be saved.", "error");
    }
  };
  const reason = async (s: Suggestion, r: DismissReason) => {
    try {
      const out = await foryouApi.suggestion({ key: s.key, action: "reason", reason: r.code });
      setL(s.key, { state: "said", msg: out.effect ?? r.effect, undo: () => void undoSuggestion(s, r.code) });
    } catch {
      toast("That couldn't be saved.", "error");
    }
  };
  const snoozeSuggestion = async (s: Suggestion, when: "later_today" | "tomorrow" | "after_sprint") => {
    try {
      await foryouApi.suggestion({ key: s.key, action: "snooze", when });
      const words = when === "later_today" ? "later today" : when === "tomorrow" ? "tomorrow at 9:00" : "after the sprint";
      setL(s.key, { state: "said", msg: `Snoozed until ${words}. It comes back only if still valid.`, undo: () => void undoSuggestion(s) });
    } catch {
      toast("That couldn't be saved.", "error");
    }
  };
  const accept = async (s: Suggestion) => {
    if (s.kind === "give") {
      setGive({ keys: [s.key.replace(/^give:/, "")], planFirst: false });
      return;
    }
    try {
      const r = await foryouApi.suggestion({ key: s.key, action: "accept" });
      setL(s.key, { state: "said", msg: r.effect ?? "You are reviewing it." });
      forYouChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "GitHub didn't add you as a reviewer.", "error");
    }
  };

  // ── A row's secondary ops: Ask CoderHelm to fix, Revert, Merge ─────
  const [acting, setActing] = useState<{ key: string; op: ActOp } | null>(null);
  // An older backend has no act route: once it says so, op buttons are not drawn.
  const [actMissing, setActMissing] = useState(false);
  const act = async (item: NeedItem, op: ActOp) => {
    if (acting) return;
    setActing({ key: item.key, op });
    try {
      const r = await foryouApi.act(item.key, op);
      const href = r.href;
      toast(r.effect, "success", href ? { action: { label: "Open", onClick: () => (href.startsWith("http") ? window.open(href, "_blank", "noopener") : window.location.assign(href)) } } : undefined);
      forYouChanged();
      void load(true);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
        setActMissing(true);
        toast("Not available yet on this install. Open the pull request to do it there.", "error");
      } else {
        toast(e instanceof ApiError ? e.message : "That couldn't be started. Try again.", "error");
      }
    } finally {
      setActing(null);
    }
  };

  // ── Plans and nudges ────────────────────────────────────────────────
  const [planRun, setPlanRun] = useState<string | null>(null);
  const onPlanAnswered = (approved: boolean) => {
    setPlanRun(null);
    toast(approved ? "Approved. CoderHelm codes from this plan now." : "Sent. CoderHelm plans again and asks for your OK again.");
    forYouChanged();
    void load(true);
  };
  const nudge = async (w: WaitingItem) => {
    if (!w.pr) return;
    const pr = w.pr;
    try {
      const r = await foryouApi.nudge(pr.repo, pr.number);
      toast(r.effect, "success", {
        action: {
          label: "Undo",
          onClick: () => void unnudge(w),
        },
      });
      void load(true);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "The nudge couldn't be sent.", "error");
    }
  };
  const unnudge = async (w: WaitingItem) => {
    if (!w.pr) return;
    try {
      const r = await foryouApi.unnudge(w.pr.repo, w.pr.number);
      toast(r.effect);
      void load(true);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That couldn't be undone.", "error");
    }
  };

  const onGiven = (keys: string[], planFirst: boolean, message: string) => {
    setGive(null);
    toast(planFirst ? `${message} It writes the plan first and waits for your OK.` : message);
    forYouChanged();
    void load(true);
  };

  // ── Linking ─────────────────────────────────────────────────────────
  const connectJira = async () => {
    try {
      const r = await foryouApi.linkCode();
      setCode({ code: r.code, expires_at: r.expires_at, atlassian: r.atlassian === true });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "A code couldn't be made.", "error");
    }
  };
  const onJiraLinked = useCallback((name: string) => {
    toast(`Jira linked as ${name}. Your sprint shows here now.`);
    void load(true);
  }, [toast, load]);
  const unlinkJira = async () => {
    try {
      await foryouApi.unlink();
      toast("Jira unlinked. Your sprint no longer shows here.");
      void load(true);
    } catch {
      toast("That couldn't be saved.", "error");
    }
  };
  const [changeOpen, setChangeOpen] = useState(false);
  const jiraPicked = (name: string) => {
    setChangeOpen(false);
    toast(`Jira linked as ${name}. Your sprint shows here now.`);
    // Said at once from the answer to the pick; the read that follows fills the sprint.
    setBase((b) => (b ? { ...b, accounts: { ...b.accounts, jira: { ...b.accounts.jira, state: "linked", name, method: "manual", suggestion: null } } } : b));
    forYouChanged();
    void load(true, true, true);
  };
  const jiraLinkNode =
    data && data.accounts.jira.state === "not_linked" ? (
      <div data-testid="fy-link-jira">
        <JiraLinkCard
          suggestion={data.accounts.jira.suggestion}
          lead="Link your Jira account to see your sprint"
          onLinked={jiraPicked}
          onDismissed={() => void load(true)}
          onUseCode={() => void connectJira()}
        />
      </div>
    ) : null;
  const notMeMatch = async (id: string) => {
    try {
      await foryouApi.notMe(id);
      toast("Removed. CoderHelm won't match you to that Jira user again.");
      forYouChanged();
      void load(true);
    } catch {
      toast("That couldn't be saved.", "error");
    }
  };

  // ── What shows ──────────────────────────────────────────────────────
  // One list, ranked: the first is Up next, the rest are grouped by what you
  // do about them. What was first stays first while it is still there.
  const nextKey = useRef<string | null>(null);
  const moves = useMemo(() => (data ? arrangeMoves(named(data), { hidden, keep: nextKey.current }) : null), [data, hidden]);
  useEffect(() => {
    nextKey.current = moves?.next?.move.item.key ?? null;
  }, [moves]);
  useEffect(() => {
    if (moves) rememberCount(moves.count);
  }, [moves]);

  const phone = usePhone();
  const gives = (data?.suggestions ?? []).filter((s) => s.kind === "give");
  const reviewSuggestions = (data?.suggestions ?? []).filter((s) => s.kind === "review");
  const suggestedRows = moves
    ? [
        ...moves.suggested.map((item) => ({ key: item.key, item: item as NeedItem | null, s: reviewSuggestions.find((s) => s.target === item.key) ?? null })),
        // A suggestion whose pull request isn't among the rows gets one of its own.
        ...reviewSuggestions.filter((s) => !moves.suggested.some((i) => i.key === s.target)).map((s) => ({ key: s.key, item: null as NeedItem | null, s: s as Suggestion | null })),
      ]
    : [];
  const githubOff = !!data && !data.fallback && data.accounts.github.state !== "linked";
  const prsFailed = !!data?.sources.some((x) => x.name === "Pull requests" && x.read === "failed");
  // A kept page shown while a new one is made says what failed back then: the new one says what fails now.
  const failed = data?.kept?.page_stale ? [] : (data?.sources.filter((x) => x.read === "failed") ?? []);

  // Rows in reading order, for j/k.
  const allMoves = moves ? [...(moves.next ? [moves.next.move] : []), ...moves.groups.flatMap((g) => g.items)].map((m) => m.item).concat(moves.stale) : [];
  const itemsRef = useRef<NeedItem[]>([]);
  itemsRef.current = allMoves;
  const markRef = useRef(mark);
  markRef.current = mark;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]") || e.metaKey || e.ctrlKey || e.altKey)) return;
      const rows = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-fy-row]") ?? []);
      const i = focusKey ? rows.findIndex((r) => r.dataset.key === focusKey) : -1;
      const at = (n: number) => {
        const r = rows[n];
        if (!r) return;
        setFocusKey(r.dataset.key ?? null);
        r.focus();
        r.scrollIntoView({ block: "nearest" });
      };
      const item = () => itemsRef.current.find((x) => x.key === focusKey);
      if (e.key === "j") {
        e.preventDefault();
        at(Math.min(rows.length - 1, i + 1));
      } else if (e.key === "k") {
        e.preventDefault();
        at(Math.max(0, i - 1));
      } else if (e.key === "Enter" && i >= 0 && rows[i] === document.activeElement) {
        e.preventDefault();
        rows[i]?.querySelector<HTMLElement>("[data-primary]")?.click();
      } else if ((e.key === "h" || e.key === "H" || e.key === "d" || e.key === "D") && i >= 0) {
        const x = item();
        if (x) void markRef.current(x, e.key.toLowerCase() === "h" ? "snooze" : "done");
      } else if (e.key === "?") {
        e.preventDefault();
        setHelp(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusKey]);

  const rowActions: MoveActions = {
    onSnooze: (item, when) => void mark(item, "snooze", when === "next_week" ? nextMonday() : undefined),
    onDone: (item) => void mark(item, "done"),
    onOpenPlan: setPlanRun,
    onAct: actMissing ? undefined : (item, op) => void act(item, op),
    acting,
    onGive: (item) => item.ticket && setGive({ keys: [item.ticket], planFirst: data?.sprint.tickets.find((t) => t.key === item.ticket)?.fit?.band === "maybe" }),
  };
  const sugActions: SuggestionActions = {
    onAccept: (s) => void accept(s),
    onDismiss: (s) => void dismiss(s),
    onReason: (s, r) => void reason(s, r),
    onSnooze: (s, w) => void snoozeSuggestion(s, w),
    onUndo: (s) => void undoSuggestion(s),
  };

  // A run paused on you is in the list of your moves, not here; one paused for
  // another reason is not at work either, and says why.
  const atWork = data?.working.filter((w) => !w.waiting_on_you && w.stage !== "waiting") ?? [];
  const pausedRuns = data?.working.filter((w) => !w.waiting_on_you && w.stage === "waiting") ?? [];
  const shownAbove = new Set<string>([
    ...(data?.working ?? []).flatMap((w) => (w.ticket ? [w.ticket] : [])),
    ...allMoves.flatMap((i) => (i.ticket ? [i.ticket] : [])),
  ]);

  const dismissStale = async () => {
    const list = moves?.stale ?? [];
    setHidden((h) => new Set([...h, ...list.map((i) => i.key)]));
    const done = await Promise.allSettled(list.map((i) => foryouApi.mark({ key: i.key, action: "done", since: i.since ?? null })));
    const missed = list.filter((_, i) => done[i].status === "rejected").map((i) => i.key);
    if (missed.length) {
      // What couldn't be saved comes back, so the page never hides work it didn't put away.
      setHidden((h) => new Set([...h].filter((k) => !missed.includes(k))));
      toast(`${missed.length} of ${list.length} couldn't be saved. Try again.`, "error");
    } else toast(`${list.length} old ${list.length === 1 ? "item" : "items"} put away. ${list.length === 1 ? "It comes" : "Each comes"} back if it changes.`);
    forYouChanged();
  };

  const show = (k: string) => !layout.hidden.includes(k);
  const leftKeys = layout.order.filter((k): k is "needs" | "waiting" | "later" => (k === "needs" || k === "waiting" || k === "later") && show(k));
  // The saved order is the person's; untouched, CoderHelm's work leads the column.
  const untouched = layout.order.join() === DEFAULT_LAYOUT.order.join();
  const rightKeys = (untouched ? (["working", "sprint"] as const) : layout.order.filter((k): k is "working" | "sprint" => k === "working" || k === "sprint")).filter(show);

  const snoozed = moves?.later.filter((l) => l.later === "snoozed") ?? [];
  const otherLater = moves?.later.filter((l) => l.later !== "snoozed") ?? [];
  const longest = moves?.waiting.filter((w) => w.since).sort((a, b) => Date.parse(a.since as string) - Date.parse(b.since as string))[0];
  const whoHas = (w: WaitingItem) => (w.next?.who ? `@${w.next.who}` : w.next?.turn === "coderhelm" ? "CoderHelm" : w.next?.turn === "machines" ? "checks" : "someone");

  const left = (k: "needs" | "waiting" | "later") => {
    if (!data || !moves) return null;
    if (k === "needs") {
      const quiet = !moves.next;
      return (
        <div className="space-y-8">
          {moves.next && <UpNext move={moves.next.move} reason={moves.next.reason} focused={focusKey === moves.next.move.item.key} a={rowActions} />}
          {quiet && (
            <Quiet
              failed={prsFailed}
              off={githubOff}
              longest={longest ?? null}
              who={longest ? whoHas(longest) : ""}
              onNudge={longest?.pr && longest.nudge?.to && !longest.nudge.sent ? () => void nudge(longest) : undefined}
            />
          )}
          {moves.groups.length > 0 && (
            <section aria-labelledby="h-also" data-testid="fy-section-needs" className="min-w-0">
              <SectionHeading id="h-also" count={moves.count - 1 - (moves.next?.move.more.length ?? 0)}>
                Also waiting on you
              </SectionHeading>
              <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="fy-needs">
                {moves.groups.map((g) => (
                  <MoveGroupCard
                    key={g.id}
                    id={g.id}
                    title={g.title}
                    count={g.items.reduce((n, m) => n + 1 + m.more.length, 0)}
                    cap={phone ? 3 : 5}
                    rows={[
                      ...g.items.map((m) => <MoveRow key={m.item.key} move={m} group={g.id} focused={focusKey === m.item.key} a={rowActions} />),
                    ]}
                  />
                ))}
              </div>
            </section>
          )}
          {suggestedRows.length > 0 && (
            <section aria-labelledby="h-could" data-testid="fy-section-suggested" className="min-w-0">
              <SectionHeading id="h-could" count={suggestedRows.length}>
                You could also review
              </SectionHeading>
              <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{suggestedRows.map(suggestedRow)}</div>
            </section>
          )}
          {!data.fallback && (stuck === null || decisions === null) && (
            <p className="text-xs text-fg-muted" aria-busy="true" data-testid="fy-more-loading">
              {data.decisions_read?.plans && data.decisions_read.security ? "Still reading what Navigator finds stuck. It arrives in its own group." : "Still reading plans, security findings and Navigator. They arrive in their own group."}
            </p>
          )}
        </div>
      );
    }
    if (k === "waiting") {
      const blocked = data.waiting_summary ?? [];
      if (!moves.waiting.length && !blocked.length) return null;
      const n = moves.waiting.length;
      return (
        <Fold
          id="waiting"
          title={n ? `${n} of your pull requests ${n === 1 ? "waits" : "wait"} on someone else` : "A broken main is holding your pull requests"}
          aside={longest ? `${n > 1 ? "Longest: " : ""}${waited(longest.since)} on ${whoHas(longest)}` : undefined}
          open={waitingOpen}
          onToggle={() => setWaitingOpen((v) => !v)}
        >
          {blocked.map((x) => (
            <WaitingSummaryRow key={x.key} s={x} />
          ))}
          {moves.waiting.map((w) => (
            <WaitingRow key={w.key} w={w} onNudge={(x) => void nudge(x)} onUnnudge={(x) => void unnudge(x)} />
          ))}
        </Fold>
      );
    }
    if (!moves.later.length && !moves.stale.length) return null;
    const parts = [
      snoozed.length ? `${snoozed.length} snoozed` : "",
      moves.stale.length ? `${moves.stale.length} quiet for over ${STALE_DAYS} days` : "",
      otherLater.length ? `${otherLater.length} for later` : "",
    ].filter(Boolean);
    return (
      <Fold id="later" title="Snoozed and old" aside={parts.join(", ")} open={laterOpen} onToggle={() => setLaterOpen((v) => !v)}>
        {moves.stale.length > 0 && (
          <div data-testid="fy-stale">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 text-xs text-fg-muted">
              <span>Nothing has moved on {moves.stale.length === 1 ? "this one" : `these ${moves.stale.length}`} for a month or more.</span>
              <button type="button" onClick={() => void dismissStale()} className={buttonClass("secondary", "sm")} data-testid="fy-stale-dismiss">
                Put {moves.stale.length === 1 ? "it" : "them all"} away
              </button>
            </div>
            <div className="divide-y divide-line border-t border-line">
              {moves.stale.map((i) => (
                <MoveRow key={i.key} move={{ item: i, more: [] }} group="answer" focused={focusKey === i.key} a={rowActions} />
              ))}
            </div>
          </div>
        )}
        {[...snoozed, ...otherLater].map((l) => (
          <LaterRow key={l.key} l={l} onBack={() => void foryouApi.mark({ key: l.key, action: "undo" }).then(() => { forYouChanged(); return load(true); }, () => toast("That couldn't be saved. Try again.", "error"))} />
        ))}
      </Fold>
    );
  };

  const suggestedRow = (r: { key: string; item: NeedItem | null; s: Suggestion | null }) => <SuggestedRow key={`s:${r.key}`} item={r.item} s={r.s} said={r.s ? local[r.s.key] ?? null : null} focused={focusKey === r.key} a={sugActions} />;

  const meta = data?.sprint.meta;
  const right = (k: "working" | "sprint") => {
    if (!data) return null;
    if (k === "working")
      return atWork.length || pausedRuns.length ? (
        <div className="space-y-6">
          {atWork.length > 0 && (
            <SideSection id="working" title="CoderHelm is working for you" count={atWork.length}>
              <WorkCard working={atWork} />
            </SideSection>
          )}
          {pausedRuns.length > 0 && (
            <SideSection id="paused" title="Paused" count={pausedRuns.length} lead="CoderHelm has no question for you about these.">
              <WorkCard working={pausedRuns} />
            </SideSection>
          )}
        </div>
      ) : null;
    return (
      <SideSection
        id="sprint"
        title="Your sprint"
        count={data.sprint.state === "ok" && data.sprint.tickets.length ? data.sprint.tickets.length : undefined}
        lead={meta?.name ? [meta.name, daysLeftWords(meta.end_date)].filter(Boolean).join(", ") : undefined}
      >
        <SprintCard
          sprint={data.sprint}
          shownAbove={shownAbove}
          gives={gives}
          said={local}
          a={sugActions}
          onGive={(keys, planFirst) => setGive({ keys, planFirst })}
          link={jiraLinkNode}
        />
      </SideSection>
    );
  };

  const line = (() => {
    if (!data || !moves) return null;
    if (githubOff && !moves.count) return <>Link your GitHub account to see what is waiting on you.</>;
    const working = atWork.length > 0 && (
      <>
        {" "}
        CoderHelm is working on <b className="font-semibold text-fg-strong">{atWork.length}</b> of your tickets.
      </>
    );
    if (!moves.count) return prsFailed ? <>Your pull requests couldn&rsquo;t be checked just now.{working}</> : <>Nothing is your move right now.{working}</>;
    return (
      <>
        <b className="font-semibold text-fg-strong">{moves.count}</b> {moves.count === 1 ? "thing is" : "things are"} your move.{working}
      </>
    );
  })();
  const updating2 = !!data?.kept?.updating || !!data?.kept?.stale;

  return (
    <Page testId="foryou">
      <PageHeader
        title="For you"
        lead={line ? <span data-testid="fy-status" aria-live="polite">{line}</span> : loading ? <Skeleton className="my-1 h-4 w-72 max-w-full" /> : undefined}
        actions={
          <span className="flex items-center gap-2">
            {data?.synced_at && (
              <span className="text-xs text-fg-muted max-sm:hidden" data-testid="fy-synced">
                Updated {ago(data.synced_at)}
                {updating2 ? ", reading again" : ""}
              </span>
            )}
            <MoreMenu
              compact
              buttonLabel="More for this page"
              items={[
                { label: "Customize", onSelect: () => setCustomize(true) },
                { label: "Connected accounts", onSelect: () => setAccountsOpen(true) },
                { label: "Keyboard keys", hint: "?", onSelect: () => setHelp(true) },
              ]}
            />
          </span>
        }
      />
      <div ref={root} className="min-w-0">
        {loading && !data && <Loading />}
        {error && !data && (
          <Problem title="For you couldn't be read" onRetry={() => void load()} testId="fy-error">
            {error} Nothing was changed. It usually works on the next try.
          </Problem>
        )}
        {data && (
          <div className="space-y-6">
            {(data.fallback || failed.length > 0 || linkNote) && (
              <div className="space-y-1">
                {data.fallback && (
                  <p className="text-xs text-fg-muted" data-testid="fy-fallback">
                    This CoderHelm is an older version: what needs you is read from its other pages. Your sprint, CoderHelm&rsquo;s work and your numbers arrive with the next update.
                  </p>
                )}
                {failed.length > 0 && (
                  <p className="text-xs text-fg-muted" data-testid="fy-sources">
                    {sourceNames(failed.map((x) => x.name))} couldn&rsquo;t be read just now, so something may be missing. This page looks again by itself.
                  </p>
                )}
                {linkNote && (
                  <p role={linkNote.ok ? "status" : "alert"} className={`text-sm ${linkNote.ok ? "text-good" : "text-warn"}`} data-testid="fy-link-note" data-ok={linkNote.ok ? "1" : "0"}>
                    {linkNote.text}
                  </p>
                )}
              </div>
            )}
            <div className="grid min-w-0 items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 flex-col gap-4">
                {githubOff && (
                  <SectionBoundary name="foryou:connect">
                    <ConnectGitHub />
                  </SectionBoundary>
                )}
                {leftKeys.map((k) => (
                  <SectionBoundary key={k} name={`foryou:${k}`}>
                    {k === "needs" && githubOff && !moves?.count ? null : left(k)}
                  </SectionBoundary>
                ))}
                {data.unowned && data.unowned.count > 0 && <UnownedLine u={data.unowned} />}
              </div>
              <aside aria-label="CoderHelm's work, your sprint and your numbers" className="flex min-w-0 flex-col gap-8">
                {rightKeys.map((k) => (
                  <SectionBoundary key={k} name={`foryou:${k}`}>
                    {right(k)}
                  </SectionBoundary>
                ))}
                {layout.rail.filter(show).map((r) => (
                  <SectionBoundary key={r} name={`foryou:${r}`}>
                    {r === "accounts" ? (
                      <AccountsLine accounts={data.accounts} onManage={() => setAccountsOpen(true)} />
                    ) : githubOff || data.fallback ? null : (
                      <SideSection id="stats" title="Your numbers">
                        <NumbersCard stats={data.stats} />
                      </SideSection>
                    )}
                  </SectionBoundary>
                ))}
              </aside>
            </div>
          </div>
        )}
      </div>

      <Modal open={accountsOpen} onOpenChange={setAccountsOpen} title="Connected accounts" sheet testId="fy-accounts-sheet">
        {data && (
          <AccountsCard
            accounts={data.accounts}
            fallback={!!data.fallback}
            onLinkJira={() => { setAccountsOpen(false); void connectJira(); }}
            onUnlinkJira={() => void unlinkJira()}
            onChangeJira={() => { setAccountsOpen(false); setChangeOpen(true); }}
            onNotMe={(id) => void notMeMatch(id)}
          />
        )}
      </Modal>
      <ChangeJiraSheet open={changeOpen} onClose={() => setChangeOpen(false)} onPicked={jiraPicked} onUseCode={() => { setChangeOpen(false); void connectJira(); }} />
      <PlanSheet run={planRun} onClose={() => setPlanRun(null)} onAnswered={onPlanAnswered} />
      <GiveSheet target={give} tickets={data?.sprint.tickets ?? []} onClose={() => setGive(null)} onGiven={onGiven} />
      <Customize
        open={customize}
        onOpenChange={setCustomize}
        layout={layout}
        muted={data?.prefs.muted_kinds ?? []}
        onChange={(l) => void saveLayout(l)}
        onUnmute={(k) => void foryouApi.prefs({ unmute: [k] }).then(() => load(true))}
      />
      <Modal open={help} onOpenChange={setHelp} title="Keyboard keys" sheet testId="fy-help">
        <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          {[
            ["j / k", "Next or previous row"],
            ["Enter", "Open the row's main action"],
            ["H", "Snooze until tomorrow 9:00"],
            ["D", "Mark done"],
            ["G then F", "Go to For you from anywhere"],
            ["?", "This list"],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="rounded border border-line-strong bg-control px-1.5 py-0.5 text-xs text-fg">{k}</kbd>
              </dt>
              <dd className="text-fg-secondary">{v}</dd>
            </div>
          ))}
        </dl>
      </Modal>
      <LinkSheet code={code} onClose={() => setCode(null)} onLinked={onJiraLinked} />
    </Page>
  );
}

/** Next Monday at 9:00, the person's own time. */
function nextMonday(now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

/** A stuck ticket is sent with only its key for a title: its real one, when the sprint has it. */
function named(d: ForYou): ForYou {
  if (!d.needs.fix?.some((i) => i.ticket && i.title === i.ticket)) return d;
  const titles = new Map(d.sprint.tickets.map((t) => [t.key, t.title]));
  return { ...d, needs: { ...d.needs, fix: d.needs.fix.map((i) => (i.ticket && i.title === i.ticket ? { ...i, title: titles.get(i.ticket) ?? i.title } : i)) } };
}

/** Narrower than `md:`; false on the server and the first paint. */
function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Nothing is your move: said once, with the one thing that may be worth a nudge. */
function Quiet({ failed, off, longest, who, onNudge }: { failed: boolean; off: boolean; longest: WaitingItem | null; who: string; onNudge?: () => void }) {
  if (off) return null;
  return (
    <div className="rounded-lg border border-line bg-surface p-4 sm:p-5" data-testid="fy-quiet">
      {failed ? (
        <>
          <h2 className="text-lg font-semibold text-fg-strong">Your pull requests couldn&rsquo;t be checked just now</h2>
          <p className="mt-1 text-sm text-fg-secondary">GitHub is slow to answer. This page looks again by itself.</p>
        </>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-fg-strong">You&rsquo;re clear</h2>
          <p className="mt-1 text-sm text-fg-secondary">No reviews asked of you, no pull requests sent back, no questions from CoderHelm.</p>
        </>
      )}
      {longest && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 text-sm text-fg-secondary">
          <span className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">
            Your oldest pull request out for someone else:{" "}
            <a href={longest.href} target="_blank" rel="noreferrer" className={`rounded font-medium text-fg-strong underline underline-offset-4 ${focusRing}`}>
              {longest.title}
            </a>
            , {waited(longest.since)} on {who}.
          </span>
          {onNudge && (
            <button type="button" onClick={onNudge} className={buttonClass("secondary", "sm")} data-testid="fy-quiet-nudge">
              Nudge {who}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LaterRow({ l, onBack }: { l: LaterItem; onBack: () => void }) {
  return (
    <div data-testid="fy-later-item" data-later={l.later} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        {l.href ? (
          <a href={l.href} {...(l.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} className={`rounded text-sm text-fg-strong hover:underline [overflow-wrap:anywhere] ${focusRing}`}>
            {l.title}
          </a>
        ) : (
          <span className="text-sm text-fg-strong [overflow-wrap:anywhere]">{l.title}</span>
        )}
        <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-fg-muted">
          {l.where !== l.title && <span className="[overflow-wrap:anywhere]">{l.where}</span>}
          <span>
            {l.later === "snoozed"
              ? l.snoozed_until
                ? `Back ${new Date(l.snoozed_until).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`
                : "Snoozed"
              : l.later === "fyi"
                ? l.why || "For your information"
                : "Not in this sprint"}
          </span>
        </p>
      </div>
      {l.later === "snoozed" && (
        <button type="button" className={buttonClass("ghost", "sm")} onClick={onBack}>
          Bring back
        </button>
      )}
    </div>
  );
}

/** The page's own shape while it loads: the real section names where they will be. */
function Loading() {
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true" data-testid="fy-loading">
      <div className="space-y-8">
        <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <SectionHeading>Up next</SectionHeading>
          <Skeleton className="mt-3 h-5 w-4/5" />
          <Skeleton className="mt-2 h-4 w-3/5" />
          <Skeleton className="mt-4 h-9 w-24" />
        </div>
        <div>
          <SectionHeading>Also waiting on you</SectionHeading>
          <Skeleton className="mt-3 h-72 w-full" />
        </div>
      </div>
      <div className="space-y-8">
        <div>
          <SectionHeading>CoderHelm is working for you</SectionHeading>
          <Skeleton className="mt-3 h-32 w-full" />
        </div>
        <div>
          <SectionHeading>Your sprint</SectionHeading>
          <Skeleton className="mt-3 h-56 w-full" />
        </div>
      </div>
    </div>
  );
}

/** Reviews and pull requests need the person's own GitHub login: what it unlocks, and the button. */
function ConnectGitHub() {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 sm:p-5" data-testid="fy-ask-github">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-fg-strong">
        <GitHubIcon /> Link your GitHub account
      </h2>
      <p className="mt-1 max-w-prose text-sm text-fg-secondary">Then this page shows the reviews asked of you, your pull requests and what is holding them up.</p>
      <p className="mt-1 max-w-prose text-xs text-fg-muted">It only links you. CoderHelm keeps your GitHub name and drops the sign-in. Your team&rsquo;s connection doesn&rsquo;t change.</p>
      <a href={githubLinkHref(apiBase())} className={`${buttonClass("primary")} mt-4`} data-testid="fy-connect-github">
        Link GitHub
      </a>
    </div>
  );
}
