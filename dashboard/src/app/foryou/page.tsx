"use client";

// For you: one person's own page (GET /api/foryou, the session's user only).
// What needs you now, grouped by whose turn it is; your sprint with a fit
// band per ticket and Give to CoderHelm; what CoderHelm is doing for you;
// your pull requests waiting on others; Later. On the right, the private
// numbers (only you see them) and your connected accounts. Suggestions sit
// under the row they act on, with a one-line summary under the heading.
//
// Keyboard: j/k move between rows, Enter opens the row's main action, H
// snoozes it, D marks it done, G then F comes here from anywhere, ? lists
// the keys.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Page, PageHeader } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { CheckIcon, ChevronRightIcon, GitHubIcon, InfoIcon, LockIcon, MoreIcon, SlidersIcon } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { AtlassianIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ApiError } from "@/lib/api";
import { loadDecisions } from "@/lib/foryou-sources";
import { apiBase } from "@/lib/runtime-config";
import {
  DEFAULT_LAYOUT,
  duration,
  forYouChanged,
  foryouApi,
  atlassianLinkWords,
  githubLinkHref,
  githubLinkWords,
  loadForYouMain,
  loadStuck,
  rememberCount,
  rememberLanding,
  waited,
  withExtras,
  loadForYou,
  type ActOp,
  type DismissReason,
  type ForYou,
  type Layout,
  type NeedItem,
  type SectionKey,
  type StuckSlice,
  type Suggestion,
  type WaitingItem,
  type Withdrawn,
} from "@/lib/foryou";
import { Card, GroupHead, Mark, NeedRow, Section, SuggestionBlock, TicketRow, UnownedLine, WaitingRow, WaitingSummaryRow, WithdrawnRow, WorkCard } from "./parts";
import { Customize } from "./customize";
import { AccountsCard, ChangeJiraSheet, LinkSheet } from "./accounts";
import { JiraLinkCard } from "@/components/jira-link-card";
import { SectionBoundary } from "@/components/section-boundary";
import { GiveSheet, type GiveTarget } from "./give-sheet";
import { PlanSheet } from "./plan";

type Local = { state: "reasons" } | { state: "said"; msg: string; undo?: () => void };

const POLL_MS = 15_000;
const POLL_BUSY_MS = 4_000;
/** While something behind the page is being read again, or just after the person changed something. */
const POLL_UPDATING_MS = 2_000;
const AFTER_ACTION_MS = 30_000;
/** A page that stopped changing is read less often, up to this. */
const POLL_MAX_MS = 60_000;
/** The page's own read changes with every poll's clock: only these say it changed. */
const sameRead = (a: ForYou | null, b: ForYou) => !!a && JSON.stringify({ ...a, synced_at: 0, kept: 0 }) === JSON.stringify({ ...b, synced_at: 0, kept: 0 });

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
  useEffect(() => {
    if (data) rememberCount(data.header.needs);
  }, [data]);
  const asking = useRef({ fresh: false, stuckFresh: false, stuck: false, decisions: false, pending: false });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [seenWithdrawn, setSeenWithdrawn] = useState<Withdrawn[]>([]);
  const [give, setGive] = useState<GiveTarget | null>(null);
  const [customize, setCustomize] = useState(false);
  const [help, setHelp] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  const [sumOpen, setSumOpen] = useState(false);
  const [focus, setFocus] = useState(-1);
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
      setDecisions(await loadDecisions().catch(() => ({ rows: [], sources: [] })));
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
        if (r.withdrawn.length) setSeenWithdrawn((prev) => [...prev.filter((w) => !r.withdrawn.some((x) => x.key === w.key)), ...r.withdrawn]);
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
  const mark = async (item: { key: string; since?: string | null; where: string }, action: "snooze" | "done") => {
    setHidden((h) => new Set(h).add(item.key));
    try {
      await foryouApi.mark({ key: item.key, action, since: item.since ?? null });
      forYouChanged();
      toast(action === "snooze" ? `Snoozed until tomorrow 9:00: ${item.where}` : `Marked done: ${item.where}`, "success", {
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
  const sugByTarget = useMemo(() => {
    const m = new Map<string, Suggestion>();
    for (const s of data?.suggestions ?? []) if (s.target && !m.has(s.target)) m.set(s.target, s);
    return m;
  }, [data]);
  const withdrawn = seenWithdrawn;
  // Each thing in one section only: fix, reviews, returned, asks, then waiting.
  const one = useMemo(() => (data ? oneSection(data) : null), [data]);
  const needs = one?.needs;
  const visible = (i: { key: string }) => !hidden.has(i.key);
  // Anything idle past STALE_DAYS is probably abandoned: it leaves the top
  // for a folded group of its own, with Dismiss all.
  const fresh = (i: NeedItem) => !isStale(i.since);
  const allFix = (needs?.fix ?? []).filter(visible);
  const allReviews = (needs?.reviews ?? []).filter(visible);
  const allReturned = (needs?.returned ?? []).filter(visible);
  const allAsks = (needs?.asks ?? []).filter(visible);
  const fix = allFix.filter(fresh);
  const reviews = allReviews.filter(fresh);
  const suggestedReviews = (needs?.suggested_reviews ?? []).filter(visible);
  const returned = allReturned.filter(fresh);
  // Copies of one thing (a template's plans, say) under one row with a count.
  const asks = groupAlike(allAsks.filter(fresh));
  const stale = [...allFix, ...allReviews, ...allReturned, ...allAsks].filter((i) => !fresh(i));
  const needCount = fix.length + reviews.length + returned.length + asks.reduce((n, a) => n + 1 + a.more.length, 0);
  const oldestNeed = (() => {
    const all = [...fix, ...reviews, ...returned, ...asks.flatMap((a) => [a.item, ...a.more])].filter((i) => i.since);
    if (!all.length) return data?.stats.waiting_on_you.oldest ?? null;
    const o = all.reduce((a, b) => (Date.parse(a.since as string) <= Date.parse(b.since as string) ? a : b));
    return { where: o.where, since: o.since as string };
  })();
  const waiting = (one?.waiting ?? []).filter(visible);
  const waitingSummary = data?.waiting_summary ?? [];
  const topKey = fix[0]?.key ?? reviews[0]?.key ?? returned[0]?.key ?? asks[0]?.item.key ?? null;
  const notConnected = !!data && !data.fallback && data.accounts.github.state !== "linked" && data.accounts.jira.state !== "linked";
  // One of the two still unlinked (a Jira the team hasn't connected can't be linked):
  // the page leads with what each unlocks.
  const askFirst = !!data && !data.fallback && !notConnected && (data.accounts.github.state !== "linked" || data.accounts.jira.state === "not_linked");

  // Rows in reading order, for j/k.
  const order = layout.order.filter((s) => !layout.hidden.includes(s));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true], [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey)) return;
      const rows = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-fy-row]") ?? []);
      const at = (i: number) => {
        const r = rows[i];
        if (!r) return;
        setFocus(i);
        r.focus();
        r.scrollIntoView({ block: "nearest" });
      };
      if (e.key === "j") {
        e.preventDefault();
        at(Math.min(rows.length - 1, focus + 1));
      } else if (e.key === "k") {
        e.preventDefault();
        at(Math.max(0, focus - 1));
      } else if (e.key === "Enter" && focus >= 0 && rows[focus] === document.activeElement) {
        e.preventDefault();
        rows[focus]?.querySelector<HTMLElement>("[data-primary]")?.click();
      } else if ((e.key === "h" || e.key === "H") && focus >= 0) {
        rows[focus]?.querySelector<HTMLElement>("[data-testid=fy-snooze]")?.click();
      } else if ((e.key === "d" || e.key === "D") && focus >= 0) {
        rows[focus]?.querySelector<HTMLElement>("[data-testid=fy-done]")?.click();
      } else if (e.key === "?") {
        e.preventDefault();
        setHelp(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  const rowIndex = (key: string) => {
    const rows = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-fy-row]") ?? []);
    return rows.findIndex((r) => r.dataset.key === key);
  };
  const isFocused = (key: string) => focus >= 0 && rowIndex(key) === focus;

  const status = (() => {
    if (!data) return null;
    if (notConnected) return [{ tone: "bg-neutral-solid", text: <>Connect GitHub and Jira to fill this page</> }];
    const parts: { tone: string; text: React.ReactNode }[] = [];
    parts.push(
      needCount
        ? { tone: "bg-warn-solid", text: <><b className="font-semibold text-fg-strong">{needCount}</b> {needCount === 1 ? "thing needs" : "things need"} you</> }
        : { tone: "bg-good-solid", text: <>Nothing needs you right now</> },
    );
    if (data.working.length) parts.push({ tone: "bg-accent-solid", text: <>CoderHelm is working on <b className="font-semibold text-fg-strong">{data.working.length}</b> of your tickets</> });
    if (data.accounts.jira.state !== "linked" && !data.fallback) parts.push({ tone: "bg-neutral-solid", text: <>Link Jira to see your sprint</> });
    else if (!needCount && data.waiting.length) parts.push({ tone: "bg-neutral-solid", text: <><b className="font-semibold text-fg-strong">{data.waiting.length}</b> of your PRs wait on others</> });
    return parts;
  })();

  const jump = (kind: string) => {
    const s = data?.suggestions.find((x) => x.kind === kind);
    if (!s) return;
    const el = document.getElementById(`sg-${s.key.replace(/[^a-zA-Z0-9-]/g, "-")}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("ring-2", "ring-accent-line");
    window.setTimeout(() => el?.classList.remove("ring-2", "ring-accent-line"), 2000);
  };

  const renderSuggestion = (target: string) => {
    const s = sugByTarget.get(target);
    if (!s) return null;
    return (
      <SuggestionBlock
        s={s}
        local={local[s.key] ?? null}
        onAccept={() => void accept(s)}
        onDismiss={() => void dismiss(s)}
        onReason={(r) => void reason(s, r)}
        onSnooze={(w) => void snoozeSuggestion(s, w)}
        onUndo={() => void undoSuggestion(s)}
      />
    );
  };
  const withdrawnFor = (kind: string) =>
    withdrawn
      .filter((w) => w.kind === kind)
      .map((w) => <WithdrawnRow key={w.key} w={w} onOk={() => setSeenWithdrawn((l) => l.filter((x) => x.key !== w.key))} />);

  const needRow = (item: NeedItem, extra?: React.ReactNode) => (
    <NeedRow
      key={item.key}
      item={item}
      primary={item.key === topKey}
      focused={isFocused(item.key)}
      onSnooze={() => void mark(item, "snooze")}
      onDone={() => void mark(item, "done")}
      onOpenPlan={setPlanRun}
      onAct={actMissing ? undefined : (op) => void act(item, op)}
      acting={acting?.key === item.key ? acting.op : null}
      onGive={item.ticket ? () => setGive({ keys: [item.ticket as string], planFirst: data?.sprint.tickets.find((t) => t.key === item.ticket)?.fit?.band === "maybe" }) : undefined}
    >
      {renderSuggestion(item.key)}
      {extra}
    </NeedRow>
  );
  const askRow = (a: { item: NeedItem; more: NeedItem[] }) =>
    needRow(
      a.item,
      a.more.length > 0 ? (
        <details className="mt-2 text-xs text-fg-muted" data-testid="fy-alike">
          <summary className={`cursor-pointer rounded ${focusRing}`}>
            {a.more.length} more like it
          </summary>
          <ul className="mt-1 space-y-1 pl-4">
            {a.more.map((m) => (
              <li key={m.key} className="flex flex-wrap gap-x-2">
                <span className="text-fg-secondary">{m.where}</span>
                {m.since && <span>waiting {waited(m.since)}</span>}
                {m.action && (
                  <a href={m.action.href} className="underline underline-offset-4">
                    {m.action.label}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : undefined,
    );
  const dismissStale = async () => {
    const keys = stale.map((i) => i.key);
    setHidden((h) => new Set([...h, ...keys]));
    await Promise.allSettled(stale.map((i) => foryouApi.mark({ key: i.key, action: "done", since: i.since ?? null })));
    toast(`${keys.length} old ${keys.length === 1 ? "item" : "items"} dismissed. Each comes back if it changes.`);
    forYouChanged();
  };

  const sections: Record<SectionKey, React.ReactNode> = data
    ? {
        needs: (
          <Section key="needs" id="needs" title="Needs you now" count={needCount} lead="Grouped by whose turn it is" tone="needs">
            {needCount === 0 && suggestedReviews.length === 0 && stale.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface p-5" data-testid="fy-quiet">
                <div className="flex gap-3">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-good-soft text-good">
                    <CheckIcon />
                  </span>
                  <div className="min-w-0 flex-1">
                    {data.sources.some((x) => x.name === "Pull requests" && x.read === "failed") ? (
                      <>
                        <p className="font-semibold text-fg-strong">Your pull requests couldn&rsquo;t be checked just now</p>
                        <p className="text-sm text-fg-muted">GitHub is slow to answer. This page looks again by itself.</p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-fg-strong">Nothing is waiting on you</p>
                        <p className="text-sm text-fg-muted">No review requests, no pull requests sent back, no questions from CoderHelm.</p>
                      </>
                    )}
                    <ul className="mt-3 space-y-2 text-sm">
                      {data.stats.waiting_on_others.longest && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-fg-secondary">
                          <span className="flex-1">
                            Your oldest PR waiting: <b className="text-fg-strong">{data.stats.waiting_on_others.longest.where}</b> for {waited(data.stats.waiting_on_others.longest.since)}
                          </span>
                        </li>
                      )}
                      {data.suggestion_summary.kinds.find((k) => k.kind === "give") && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-fg-secondary">
                          <span className="flex-1">{data.suggestion_summary.kinds.find((k) => k.kind === "give")?.text}</span>
                          <button type="button" onClick={() => jump("give")} className={buttonClass("secondary", "sm")}>
                            See them
                          </button>
                        </li>
                      )}
                      {data.later.some((l) => l.later === "snoozed") && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-fg-secondary">
                          <span className="flex-1">Snoozed items come back by themselves</span>
                          <button type="button" onClick={() => setLaterOpen(true)} className={buttonClass("ghost", "sm")}>
                            Open Later
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <Card testId="fy-needs">
                {fix.length > 0 && (
                  <>
                    <GroupHead title="Needs a fix" count={fix.length} oldest={fix[0]?.since} />
                    {fix.map((r) => needRow(r))}
                  </>
                )}
                {(reviews.length > 0 || suggestedReviews.length > 0 || withdrawn.some((w) => w.kind === "review")) && (
                  <>
                    <GroupHead title="Reviews requested of you" count={reviews.length} oldest={reviews[0]?.since} />
                    {reviews.map((r) => needRow(r))}
                    {suggestedReviews.map((r) => needRow(r))}
                    {withdrawnFor("review")}
                  </>
                )}
                {returned.length > 0 && (
                  <>
                    <GroupHead title="Your PRs returned to you" count={returned.length} oldest={returned[0]?.since} />
                    {returned.map((r) => needRow(r))}
                  </>
                )}
                {asks.length > 0 && (
                  <>
                    <GroupHead
                      title={
                        <>
                          <Mark className="h-4 w-4" /> CoderHelm asks you
                        </>
                      }
                      count={asks.reduce((n, a) => n + 1 + a.more.length, 0)}
                      oldest={asks[0]?.item.since}
                    />
                    {asks.map(askRow)}
                  </>
                )}
                {stale.length > 0 && (
                  <details className="border-t border-line" data-testid="fy-stale">
                    <summary className={`flex cursor-pointer flex-wrap items-center gap-x-2 bg-inset px-4 py-2 text-section-title text-fg ${focusRing}`}>
                      Old, probably abandoned <span className="font-normal tabular-nums text-fg-muted">{stale.length}</span>
                      <span className="ml-auto font-normal tracking-normal text-fg-muted">idle over {STALE_DAYS} days</span>
                    </summary>
                    <div className="flex items-center justify-between gap-3 px-4 py-2 text-xs text-fg-muted">
                      <span>Nothing has moved on these for a month or more.</span>
                      <button type="button" onClick={() => void dismissStale()} className={buttonClass("secondary", "sm")} data-testid="fy-stale-dismiss">
                        Dismiss all
                      </button>
                    </div>
                    {stale.map((r) => needRow(r))}
                  </details>
                )}
              </Card>
            )}
          </Section>
        ),
        sprint: (
          <Section
            key="sprint"
            id="sprint"
            title="Your sprint"
            count={data.sprint.state === "ok" ? data.sprint.tickets.length : undefined}
            lead={
              data.sprint.meta?.name
                ? [data.sprint.meta.name, data.sprint.meta.project, data.sprint.meta.days_left != null ? `${data.sprint.meta.days_left} days left` : "", `${data.sprint.meta.points} points on you`].filter(Boolean).join(" · ")
                : undefined
            }
          >
            {data.sprint.state === "ok" ? (
              data.sprint.tickets.length ? (
                <Card testId="fy-sprint">
                  {data.sprint.tickets.map((t) => (
                    <TicketRow
                      key={t.key}
                      t={t}
                      focused={isFocused(`ticket:${t.key}`)}
                      suggestionShown={sugByTarget.has(`ticket:${t.key}`) && !local[`give:${t.key}`]}
                      onGive={() => setGive({ keys: [t.key], planFirst: false })}
                      onPlanFirst={() => setGive({ keys: [t.key], planFirst: true })}
                    >
                      {renderSuggestion(`ticket:${t.key}`)}
                      {withdrawn
                        .filter((w) => w.target === `ticket:${t.key}`)
                        .map((w) => (
                          <WithdrawnRow key={w.key} w={w} onOk={() => setSeenWithdrawn((l) => l.filter((x) => x.key !== w.key))} />
                        ))}
                    </TicketRow>
                  ))}
                </Card>
              ) : (
                <EmptyState compact title="No open tickets in your sprint" testId="fy-sprint-empty">
                  Tickets assigned to you in an open sprint show here, each with whether CoderHelm could take it.
                </EmptyState>
              )
            ) : data.sprint.state === "not_linked" ? (
              askFirst ? (
                <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-muted" data-testid="fy-sprint-link-above">
                  Link your Jira account above to see your sprint.
                </p>
              ) : (
                jiraLinkNode
              )
            ) : data.sprint.state === "unavailable" ? (
              <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-muted" data-testid="fy-sprint-problem">
                {data.sprint.detail} It arrives with the next update.
              </p>
            ) : (
              <Problem tone="warning" title={data.sprint.state === "app_old" ? "Your Jira app is older" : "Your sprint couldn't be read"} testId="fy-sprint-problem">
                {data.sprint.detail}
              </Problem>
            )}
          </Section>
        ),
        working:
          data.working.length > 0 ? (
            <Section key="working" id="working" title="CoderHelm is working for you" count={data.working.length} lead="Live · updates every few seconds" tone="working">
              <Card testId="fy-working">
                {data.working.map((w) => (
                  <WorkCard key={w.run_id} w={w} started={waited(w.started_at) === "just now" ? "just now" : `${waited(w.started_at)} ago`} />
                ))}
              </Card>
            </Section>
          ) : null,
        waiting:
          waiting.length > 0 || waitingSummary.length > 0 ? (
            <Section key="waiting" id="waiting" title="Waiting on others" count={waiting.length} lead="Your PRs where someone else has the turn" tone="waiting">
              <Card testId="fy-waiting-list">
                {waitingSummary.map((x) => (
                  <WaitingSummaryRow key={x.key} s={x} />
                ))}
                {waiting.map((w) => (
                  <WaitingRow key={w.key} w={w} onNudge={(x) => void nudge(x)} onUnnudge={(x) => void unnudge(x)} />
                ))}
              </Card>
            </Section>
          ) : null,
        later: data.later.length ? (
          <section key="later" aria-label="Later" data-testid="fy-section-later" className="rounded-lg border border-line bg-surface">
            <button type="button" onClick={() => setLaterOpen((v) => !v)} aria-expanded={laterOpen} aria-controls="fy-later" className={`flex w-full flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-left ${focusRing}`} data-testid="fy-later-toggle">
              <span aria-hidden="true" className={`text-fg-muted transition-transform motion-reduce:transition-none ${laterOpen ? "rotate-90" : ""}`}>
                <ChevronRightIcon />
              </span>
              <span className="font-semibold text-fg-strong">Later</span>
              <span className="text-sm text-fg-muted">{data.later.length}</span>
              <span className="ml-auto text-xs text-fg-muted">Snoozed, not in this sprint, and FYI</span>
            </button>
            {laterOpen && (
              <ul id="fy-later" className="divide-y divide-line border-t border-line">
                {data.later.length === 0 && <li className="px-4 py-3 text-sm text-fg-muted">Nothing here.</li>}
                {data.later.map((l) => (
                  <li key={l.key} data-testid="fy-later-item" data-later={l.later} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                    <span className="text-xs text-fg-muted">{l.later === "snoozed" ? "Snoozed" : l.later === "fyi" ? "FYI" : "Not in this sprint"}</span>
                    <span className="text-fg-muted">{l.where}</span>
                    {l.href ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 text-fg-strong hover:underline">
                        {l.title}
                      </a>
                    ) : (
                      <span className="min-w-0 flex-1 text-fg-strong">{l.title}</span>
                    )}
                    {l.snoozed_until && <span className="text-xs text-fg-muted">back {new Date(l.snoozed_until).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>}
                    {l.later === "snoozed" && (
                      <button
                        type="button"
                        className={buttonClass("ghost", "sm")}
                        onClick={() => void foryouApi.mark({ key: l.key, action: "undo" }).then(() => load(true))}
                      >
                        Bring back
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null,
      }
    : { needs: null, sprint: null, working: null, waiting: null, later: null };

  const s = data?.stats;
  const rail = data && (
    <aside className="min-w-0 space-y-4" aria-label="Just for you and your accounts">
      {layout.rail
        .filter((r) => !layout.hidden.includes(r))
        .map((r) =>
          r === "stats" ? (
            <div key="stats" className="rounded-lg border border-line bg-surface p-4" data-testid="fy-stats">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-fg-strong">
                <LockIcon /> Just for you
              </h2>
              <p className="text-xs text-fg-muted">Only you can see this. Admins can&rsquo;t open it.</p>
              {notConnected || data.accounts.github.state !== "linked" ? (
                <p className="mt-3 text-sm text-fg-secondary">Your private numbers show here once GitHub is connected: what waits on you, what waits on others, and how quickly you review.</p>
              ) : (
                <dl className="mt-3 divide-y divide-line">
                  <Stat label="Waiting on you" value={needCount ? String(needCount) : null} sub={oldestNeed ? `Oldest: ${oldestNeed.where}, ${waited(oldestNeed.since)}` : needCount ? "" : "All clear"} testId="fy-stat-you" />
                  <Stat label="Your PRs waiting on others" value={s?.waiting_on_others.count ? String(s.waiting_on_others.count) : null} sub={s?.waiting_on_others.longest ? `Longest: ${s.waiting_on_others.longest.where}, ${waited(s.waiting_on_others.longest.since)}` : ""} testId="fy-stat-others" />
                  <Stat
                    label="Your median review turnaround"
                    value={s?.review_turnaround ? duration(s.review_turnaround.median_secs) : null}
                    sub={s?.review_turnaround ? `From request to your first review, last ${s.review_turnaround.days} days` : "No reviews asked of you in the last 28 days"}
                    testId="fy-stat-turnaround"
                  />
                </dl>
              )}
              <p className="mt-3 border-t border-line pt-3 text-xs text-fg-muted">No streaks, commit counts, lines of code or rankings. Nothing here compares you with anyone.</p>
            </div>
          ) : (
            <AccountsCard key="accounts" accounts={data.accounts} fallback={!!data.fallback} onLinkJira={() => void connectJira()} onUnlinkJira={() => void unlinkJira()} onChangeJira={() => setChangeOpen(true)} onNotMe={(id) => void notMeMatch(id)} />
          ),
        )}
    </aside>
  );

  const summary = data?.suggestion_summary;
  return (
    <Page testId="foryou">
      <PageHeader
        title="For you"
        actions={
          <span className="flex items-center gap-2">
            <span className="text-xs text-fg-muted" data-testid="fy-synced">
              {data?.synced_at && !notConnected ? `Synced ${waited(data.synced_at) === "just now" ? "just now" : `${waited(data.synced_at)} ago`}` : data ? "Not synced" : ""}
              {data?.kept?.stale && data.kept.as_of ? ` · Jira as of ${waited(data.kept.as_of)} ago, updating` : data?.kept?.updating ? " · updating" : ""}
            </span>
            <button type="button" onClick={() => setHelp(true)} className={`${buttonClass("secondary", "sm")} max-md:hidden`} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" data-testid="fy-keys">
              ?
            </button>
            <button type="button" onClick={() => setCustomize(true)} className={`${buttonClass("secondary", "sm")} gap-1.5 max-md:hidden`} data-testid="fy-customize-open">
              <SlidersIcon /> Customize
            </button>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={`${buttonClass("secondary", "sm")} md:hidden`} aria-label="More" data-testid="fy-more">
                  <MoreIcon />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-48 p-1">
                <button type="button" onClick={() => setCustomize(true)} className={`flex w-full items-center gap-2 rounded px-3 py-2.5 text-left hover:bg-control ${focusRing}`} data-testid="fy-more-customize">
                  <SlidersIcon /> Customize
                </button>
              </PopoverContent>
            </Popover>
          </span>
        }
      />
      <div ref={root} className="min-w-0">
        {status && (
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-secondary" data-testid="fy-status" aria-live="polite">
            {status.map((p, i) => (
              <li key={i} className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${p.tone}`} />
                <span>{p.text}</span>
              </li>
            ))}
          </ul>
        )}
        {summary && summary.count > 0 && (
          <div className="mt-2" data-testid="fy-summary">
            <p className="text-sm leading-7 text-fg-secondary">
              <span className="whitespace-nowrap">
                <Mark className="h-4 w-4 align-[-3px]" /> <span className="font-semibold text-accent">Suggested</span>
              </span>
              {summary.kinds.map((k) => (
                <span key={k.kind} className="whitespace-nowrap">
                  {" "}
                  <span aria-hidden="true">·</span>{" "}
                  <button type="button" onClick={() => jump(k.kind)} className={`rounded underline decoration-line-emphasis underline-offset-4 hover:decoration-accent ${focusRing}`} data-testid="fy-summary-kind" data-kind={k.kind}>
                    <span className="sm:hidden">{k.kind === "give" ? `${k.count} ${k.count === 1 ? "ticket" : "tickets"}` : `${k.count} ${k.count === 1 ? "review" : "reviews"}`}</span>
                    <span className="max-sm:hidden">{k.text}</span>
                  </button>
                </span>
              ))}
              <span className="whitespace-nowrap">
                {" "}
                <span aria-hidden="true">·</span>{" "}
                <button type="button" onClick={() => setSumOpen((v) => !v)} aria-expanded={sumOpen} className={`rounded underline underline-offset-4 hover:text-fg-strong ${focusRing}`} data-testid="fy-summary-all">
                  {sumOpen ? "Hide" : "See all"}
                </button>
              </span>
            </p>
            {sumOpen && (
              <ul className="mt-2 max-w-3xl divide-y divide-line rounded-r-lg border-l-2 border-dashed border-accent-line bg-accent-soft" data-testid="fy-summary-list">
                {(data?.suggestions ?? []).slice(0, 3).map((x) => (
                  <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 basis-56 text-fg-strong">
                      {x.text} <span className="text-fg-muted">{x.reason}</span>
                    </span>
                    <button type="button" onClick={() => jump(x.kind)} className={buttonClass("ghost", "sm")}>
                      Show
                    </button>
                  </li>
                ))}
                {summary.batch && (
                  <li className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm text-fg-muted">
                    <span className="flex-1">Batch, with a preview before anything starts</span>
                    <button type="button" onClick={() => setGive({ keys: summary.batch!.keys, planFirst: false })} className={`${buttonClass("secondary", "sm")} border-accent-line text-accent`} data-testid="fy-batch">
                      {summary.batch.text}…
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}

        {loading && !data && <Loading />}
        {error && !data && (
          <div className="mt-6">
            <Problem title="For you couldn't be loaded" onRetry={() => void load()} testId="fy-error">
              {error}
            </Problem>
          </div>
        )}
        {data?.fallback && (
          <p className="mt-3 flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-fg-muted" data-testid="fy-fallback">
            <span aria-hidden="true" className="shrink-0 text-fg-muted">
              <InfoIcon />
            </span>
            <span className="min-w-0">This CoderHelm is an older version: what needs you is read from its other pages. Your sprint, CoderHelm&rsquo;s work and your numbers arrive with the next update.</span>
          </p>
        )}
        {data && !data.fallback && (stuck === null || decisions === null) && (
          <div className="mt-3 flex items-center gap-3" aria-busy="true" data-testid="fy-more-loading">
            <Skeleton className="h-4 w-64" />
            <span className="sr-only">Checking Navigator, plans and security findings</span>
          </div>
        )}
        {data && stuck && stuck !== "failed" && stuck.stale && stuck.as_of && (
          <p className="mt-3 text-xs text-fg-muted" data-testid="fy-stuck-age">
            Navigator&rsquo;s stuck work is as of {waited(stuck.as_of)} ago, updating.
          </p>
        )}
        {data && data.sources.filter((x) => x.read === "failed").length > 0 && (
          <p className="mt-3 text-sm text-warn" data-testid="fy-sources">
            Not everything could be read: {data.sources.filter((x) => x.read === "failed").map((x) => (/in time|slow to answer/i.test(x.detail) ? `${x.name} (GitHub is slow to answer, retrying)` : `${x.name} (${x.detail})`)).join("; ")}.
          </p>
        )}

        {linkNote && (
          <p role={linkNote.ok ? "status" : "alert"} className={`mt-4 text-sm ${linkNote.ok ? "text-good" : "text-warn"}`} data-testid="fy-link-note" data-ok={linkNote.ok ? "1" : "0"}>
            {linkNote.text}
          </p>
        )}
        {data && notConnected ? (
          <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 space-y-6">
              <ConnectCards github={data.accounts.github.state === "linked"} jira={data.accounts.jira.state === "linked"} onJira={() => void connectJira()} jiraCard={jiraLinkNode} />
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg-strong">After you connect</h2>
                <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-secondary">
                  Needs you now, grouped by whose turn it is · Your sprint, with a CoderHelm fit on each ticket · CoderHelm&rsquo;s live work for you · Your PRs waiting on others
                </p>
              </div>
            </div>
            <SectionBoundary name="foryou:rail">{rail}</SectionBoundary>
          </div>
        ) : (
          data && (
            <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="min-w-0 space-y-8">
                {askFirst && (
                  <SectionBoundary name="foryou:connect">
                    <ConnectCards github={data.accounts.github.state === "linked"} jira={data.accounts.jira.state !== "not_linked"} onJira={() => void connectJira()} jiraCard={jiraLinkNode} />
                  </SectionBoundary>
                )}
                {order.map((k) => (
                  <SectionBoundary key={k} name={`foryou:${k}`}>
                    {sections[k]}
                  </SectionBoundary>
                ))}
                {data.unowned && data.unowned.count > 0 && <UnownedLine u={data.unowned} />}
              </div>
              <SectionBoundary name="foryou:rail">{rail}</SectionBoundary>
            </div>
          )
        )}
      </div>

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
      <Modal open={help} onOpenChange={setHelp} title="Keyboard shortcuts" sheet testId="fy-help">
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

/** One private number. With nothing to count it says so in words, quietly, never a big zero. */
function Stat({ label, value, sub, testId }: { label: string; value: string | null; sub: string; testId: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-3" data-testid={testId}>
      <dt className="min-w-0 flex-1 text-sm text-fg-secondary">{label}</dt>
      {value ? <dd className="shrink-0 whitespace-nowrap text-lg font-semibold text-numeric text-fg-strong">{value}</dd> : <dd className="shrink-0 whitespace-nowrap text-sm text-fg-muted">None</dd>}
      {sub && <dd className="mt-0.5 basis-full text-xs text-fg-muted">{sub}</dd>}
    </div>
  );
}

function Loading() {
  return (
    <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]" aria-busy="true" data-testid="fy-loading">
      <div className="space-y-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-40 w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/** Asks first: what each missing account unlocks, one click to start the real flow. */
function ConnectCards({ github, jira, onJira, jiraCard }: { github: boolean; jira: boolean; onJira: () => void; jiraCard?: React.ReactNode }) {
  const both = !github && !jira;
  return (
    <div className="rounded-lg border border-line bg-surface p-5" data-testid="fy-not-connected">
      <h2 className="text-lg font-semibold text-fg-strong">{both ? "Connect your accounts to fill this page" : !github ? "Connect GitHub to fill the rest of this page" : "Connect Jira to see your sprint"}</h2>
      <p className="mt-1 max-w-2xl text-sm text-fg-secondary">For you shows the reviews, PRs and sprint tickets that belong to you. CoderHelm needs to know which accounts are yours. Only you can see this page. Only links you: your team&rsquo;s GitHub and Jira connections don&rsquo;t change.</p>
      <div className={`mt-4 grid gap-3 ${both ? "sm:grid-cols-2" : ""}`}>
        {!github && (
          <div className="rounded-lg border border-line p-4 text-sm" data-testid="fy-ask-github">
            <p className="flex items-center gap-2 font-semibold text-fg-strong">
              <GitHubIcon /> GitHub
            </p>
            <p className="mt-2 text-fg-secondary">Sign in to GitHub once. CoderHelm keeps your GitHub user id and login and drops the sign-in token.</p>
            <p className="mt-2 text-fg-muted">Unlocks: reviews requested of you, your PRs, failing checks, your review numbers.</p>
            <a href={githubLinkHref(apiBase())} className={`${buttonClass("primary", "sm")} mt-3`} data-testid="fy-connect-github">
              Connect GitHub
            </a>
          </div>
        )}
        {!jira && (
          <div className="rounded-lg border border-line p-4 text-sm" data-testid="fy-ask-jira">
            <p className="flex items-center gap-2 font-semibold text-fg-strong">
              <AtlassianIcon /> Jira
            </p>
            <p className="mt-2 text-fg-secondary">Linked by your Atlassian account, with a one-time code from a Jira issue.</p>
            <p className="mt-2 text-fg-muted">Unlocks: your open sprint, and giving tickets to CoderHelm.</p>
            {jiraCard ? (
              <div className="mt-3">{jiraCard}</div>
            ) : (
              <button type="button" onClick={onJira} className={`${buttonClass("primary", "sm")} mt-3`} data-testid="fy-connect-jira">
                Connect Jira
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Kinds only a team admin is sent; shown only when the item says so. */
const ADMIN_KINDS = new Set(["update_held", "merge_blocked"]);

/**
 * Each thing in one section only, in the page's order: Needs a fix, reviews,
 * returned, asks, then Waiting on others. The server already sends each once;
 * this keeps the page from repeating a pull request if it ever doesn't.
 */
function oneSection(d: ForYou): { needs: ForYou["needs"] & { fix: NeedItem[] }; waiting: WaitingItem[] } {
  const seen = new Set<string>();
  const once = (i: { key: string; pr?: { repo: string; number: number } | null }) => {
    const ids = [i.key, i.pr ? `pr:${i.pr.repo}#${i.pr.number}` : ""].filter(Boolean);
    if (ids.some((x) => seen.has(x))) return false;
    ids.forEach((x) => seen.add(x));
    return true;
  };
  const admitted = (i: NeedItem) => !ADMIN_KINDS.has(i.kind) || i.admin === true;
  const pick = (l: NeedItem[] | undefined) => (l ?? []).filter(admitted).filter(once);
  const fix = pick(d.needs.fix);
  const reviews = pick(d.needs.reviews);
  const suggested_reviews = pick(d.needs.suggested_reviews);
  const returned = pick(d.needs.returned);
  const asks = pick(d.needs.asks);
  return { needs: { fix, reviews, suggested_reviews, returned, asks }, waiting: d.waiting.filter(once) };
}

/** Past this many days without a move, a row is old, probably abandoned. */
const STALE_DAYS = 30;

function isStale(since: string | null | undefined, now = Date.now()): boolean {
  const t = since ? Date.parse(since) : NaN;
  return Number.isFinite(t) && now - t > STALE_DAYS * 86_400_000;
}

/** Rows that are copies of one thing (same kind and title): the first stands for them, with the rest under it. */
function groupAlike(items: NeedItem[]): { item: NeedItem; more: NeedItem[] }[] {
  const out: { item: NeedItem; more: NeedItem[] }[] = [];
  const byTitle = new Map<string, { item: NeedItem; more: NeedItem[] }>();
  for (const i of items) {
    const k = `${i.kind}|${i.title.trim().toLowerCase()}`;
    const g = byTitle.get(k);
    if (g) g.more.push(i);
    else {
      const n = { item: i, more: [] as NeedItem[] };
      byTitle.set(k, n);
      out.push(n);
    }
  }
  return out;
}
