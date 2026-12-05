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
import { CheckIcon, ChevronRightIcon, GitHubIcon, LockIcon, MoreIcon, SlidersIcon } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { AtlassianIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ApiError } from "@/lib/api";
import { apiBase } from "@/lib/runtime-config";
import {
  DEFAULT_LAYOUT,
  duration,
  forYouChanged,
  foryouApi,
  loadForYou,
  rememberLanding,
  waited,
  type DismissReason,
  type ForYou,
  type Layout,
  type NeedItem,
  type SectionKey,
  type Suggestion,
  type Withdrawn,
} from "@/lib/foryou";
import { Card, GroupHead, Mark, NeedRow, Section, SuggestionBlock, TicketRow, WaitingRow, WithdrawnRow, WorkCard } from "./parts";
import { Customize } from "./customize";
import { GiveSheet, type GiveTarget } from "./give-sheet";

type Local = { state: "reasons" } | { state: "said"; msg: string; undo?: () => void };

const POLL_MS = 15_000;
const POLL_BUSY_MS = 4_000;

export default function ForYouPage() {
  const [data, setData] = useState<ForYou | null>(null);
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
  const [code, setCode] = useState<{ code: string; steps: string[] } | null>(null);
  const { toast } = useToast();
  const root = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const r = await loadForYou();
      setData(r);
      setLayout(r.prefs.layout);
      setError(null);
      if (r.withdrawn.length) setSeenWithdrawn((prev) => [...prev.filter((w) => !r.withdrawn.some((x) => x.key === w.key)), ...r.withdrawn]);
    } catch (e) {
      if (!quiet) setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live: read again every few seconds while the page is visible, faster
  // while a ticket is starting.
  const busy = !!data?.sprint.tickets.some((t) => t.delegated?.stage === "starting");
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, busy ? POLL_BUSY_MS : POLL_MS);
    return () => window.clearInterval(t);
  }, [load, busy]);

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
      setCode({ code: r.code, steps: r.steps });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "A code couldn't be made.", "error");
    }
  };
  const unlinkJira = async () => {
    try {
      await foryouApi.unlink();
      toast("Jira unlinked. Your sprint no longer shows here.");
      void load(true);
    } catch {
      toast("That couldn't be saved.", "error");
    }
  };
  const notMe = async (id: string) => {
    try {
      await foryouApi.notMe(id);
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
  const needs = data?.needs;
  const visible = (i: { key: string }) => !hidden.has(i.key);
  const reviews = (needs?.reviews ?? []).filter(visible);
  const suggestedReviews = (needs?.suggested_reviews ?? []).filter(visible);
  const returned = (needs?.returned ?? []).filter(visible);
  const asks = (needs?.asks ?? []).filter(visible);
  const needCount = reviews.length + returned.length + asks.length;
  const notConnected = !!data && !data.fallback && data.accounts.github.state !== "linked" && data.accounts.jira.state !== "linked";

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
    if (notConnected) return [{ tone: "bg-zinc-500", text: <>Connect GitHub and Jira to fill this page</> }];
    const parts: { tone: string; text: React.ReactNode }[] = [];
    parts.push(
      needCount
        ? { tone: "bg-amber-400", text: <><b className="font-semibold text-zinc-100">{needCount}</b> {needCount === 1 ? "thing needs" : "things need"} you</> }
        : { tone: "bg-emerald-400", text: <>Nothing needs you right now</> },
    );
    if (data.working.length) parts.push({ tone: "bg-sky-400", text: <>CoderHelm is working on <b className="font-semibold text-zinc-100">{data.working.length}</b> of your tickets</> });
    if (data.accounts.jira.state !== "linked" && !data.fallback) parts.push({ tone: "bg-zinc-500", text: <>Link Jira to see your sprint</> });
    else if (!needCount && data.waiting.length) parts.push({ tone: "bg-zinc-500", text: <><b className="font-semibold text-zinc-100">{data.waiting.length}</b> of your PRs wait on others</> });
    return parts;
  })();

  const jump = (kind: string) => {
    const s = data?.suggestions.find((x) => x.kind === kind);
    if (!s) return;
    const el = document.getElementById(`sg-${s.key.replace(/[^a-zA-Z0-9-]/g, "-")}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("ring-2", "ring-sky-400/60");
    window.setTimeout(() => el?.classList.remove("ring-2", "ring-sky-400/60"), 2000);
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

  const needRow = (item: NeedItem) => (
    <NeedRow key={item.key} item={item} focused={isFocused(item.key)} onSnooze={() => void mark(item, "snooze")} onDone={() => void mark(item, "done")}>
      {renderSuggestion(item.key)}
    </NeedRow>
  );

  const sections: Record<SectionKey, React.ReactNode> = data
    ? {
        needs: (
          <Section key="needs" id="needs" title="Needs you now" count={needCount} lead="Grouped by whose turn it is" tone="needs">
            {needCount === 0 && suggestedReviews.length === 0 ? (
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-5" data-testid="fy-quiet">
                <div className="flex gap-3">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400">
                    <CheckIcon />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-zinc-100">Nothing is waiting on you</p>
                    <p className="text-sm text-zinc-400">No review requests, no pull requests sent back, no questions from CoderHelm.</p>
                    <ul className="mt-3 space-y-2 text-sm">
                      {data.stats.waiting_on_others.longest && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300">
                          <span className="flex-1">
                            Your oldest PR waiting: <b className="text-zinc-100">{data.stats.waiting_on_others.longest.where}</b> for {waited(data.stats.waiting_on_others.longest.since)}
                          </span>
                        </li>
                      )}
                      {data.suggestion_summary.kinds.find((k) => k.kind === "give") && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300">
                          <span className="flex-1">{data.suggestion_summary.kinds.find((k) => k.kind === "give")?.text}</span>
                          <button type="button" onClick={() => jump("give")} className={buttonClass("secondary", "sm")}>
                            See them
                          </button>
                        </li>
                      )}
                      {data.later.some((l) => l.later === "snoozed") && (
                        <li className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300">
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
                {(reviews.length > 0 || suggestedReviews.length > 0 || withdrawn.some((w) => w.kind === "review")) && (
                  <>
                    <GroupHead title="Reviews requested of you" count={reviews.length} oldest={reviews[0]?.since} />
                    {reviews.map(needRow)}
                    {suggestedReviews.map(needRow)}
                    {withdrawnFor("review")}
                  </>
                )}
                {returned.length > 0 && (
                  <>
                    <GroupHead title="Your PRs returned to you" count={returned.length} oldest={returned[0]?.since} />
                    {returned.map(needRow)}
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
                      count={asks.length}
                      oldest={asks[0]?.since}
                    />
                    {asks.map(needRow)}
                  </>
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
              <LinkJira suggestion={data.accounts.jira.suggestion} onConnect={() => void connectJira()} onNo={(id) => void notMe(id)} />
            ) : (
              <Problem tone="warning" title={data.sprint.state === "app_old" ? "Your Jira app is older" : data.sprint.state === "unavailable" ? "Not served yet" : "Your sprint couldn't be read"} testId="fy-sprint-problem">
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
          data.waiting.filter(visible).length > 0 ? (
            <Section key="waiting" id="waiting" title="Waiting on others" count={data.waiting.filter(visible).length} lead="Your PRs where someone else has the turn" tone="waiting">
              <Card testId="fy-waiting-list">
                {data.waiting.filter(visible).map((w) => (
                  <WaitingRow key={w.key} w={w} />
                ))}
              </Card>
            </Section>
          ) : null,
        later: (
          <section key="later" aria-label="Later" data-testid="fy-section-later" className="rounded-lg border border-zinc-800 bg-zinc-900/50">
            <button type="button" onClick={() => setLaterOpen((v) => !v)} aria-expanded={laterOpen} aria-controls="fy-later" className={`flex w-full flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-left ${focusRing}`} data-testid="fy-later-toggle">
              <span aria-hidden="true" className={`text-zinc-400 transition-transform motion-reduce:transition-none ${laterOpen ? "rotate-90" : ""}`}>
                <ChevronRightIcon />
              </span>
              <span className="font-semibold text-zinc-100">Later</span>
              <span className="text-sm text-zinc-400">{data.later.length}</span>
              <span className="ml-auto text-xs text-zinc-400">Snoozed, not in this sprint, and FYI</span>
            </button>
            {laterOpen && (
              <ul id="fy-later" className="divide-y divide-zinc-800 border-t border-zinc-800">
                {data.later.length === 0 && <li className="px-4 py-3 text-sm text-zinc-400">Nothing here.</li>}
                {data.later.map((l) => (
                  <li key={l.key} data-testid="fy-later-item" data-later={l.later} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                    <span className="text-xs text-zinc-400">{l.later === "snoozed" ? "Snoozed" : l.later === "fyi" ? "FYI" : "Not in this sprint"}</span>
                    <span className="text-zinc-400">{l.where}</span>
                    {l.href ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 text-zinc-100 hover:underline">
                        {l.title}
                      </a>
                    ) : (
                      <span className="min-w-0 flex-1 text-zinc-100">{l.title}</span>
                    )}
                    {l.snoozed_until && <span className="text-xs text-zinc-400">back {new Date(l.snoozed_until).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>}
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
        ),
      }
    : { needs: null, sprint: null, working: null, waiting: null, later: null };

  const s = data?.stats;
  const rail = data && (
    <aside className="min-w-0 space-y-4" aria-label="Just for you and your accounts">
      {layout.rail
        .filter((r) => !layout.hidden.includes(r))
        .map((r) =>
          r === "stats" ? (
            <div key="stats" className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4" data-testid="fy-stats">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <LockIcon /> Just for you
              </h2>
              <p className="text-xs text-zinc-400">Only you can see this. Admins can&rsquo;t open it.</p>
              {notConnected || data.accounts.github.state !== "linked" ? (
                <p className="mt-3 text-sm text-zinc-300">Your private numbers show here once GitHub is connected: what waits on you, what waits on others, and how quickly you review.</p>
              ) : (
                <dl className="mt-3 divide-y divide-zinc-800">
                  <Stat label="Waiting on you" value={String(needCount)} sub={s?.waiting_on_you.oldest ? `Oldest: ${s.waiting_on_you.oldest.where}, ${waited(s.waiting_on_you.oldest.since)}` : "All clear"} testId="fy-stat-you" />
                  <Stat label="Your PRs waiting on others" value={String(s?.waiting_on_others.count ?? 0)} sub={s?.waiting_on_others.longest ? `Longest: ${s.waiting_on_others.longest.where}, ${waited(s.waiting_on_others.longest.since)}` : "None"} testId="fy-stat-others" />
                  <Stat
                    label="Your median review turnaround"
                    value={s?.review_turnaround ? duration(s.review_turnaround.median_secs) : "None yet"}
                    sub={s?.review_turnaround ? `From request to your first review, last ${s.review_turnaround.days} days` : "No reviews asked of you in the last 28 days"}
                    testId="fy-stat-turnaround"
                  />
                </dl>
              )}
              <p className="mt-3 border-t border-zinc-800 pt-3 text-xs text-zinc-400">No streaks, commit counts, lines of code or rankings. Nothing here compares you with anyone.</p>
            </div>
          ) : (
            <div key="accounts" className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4" data-testid="fy-accounts">
              <h2 className="text-sm font-semibold text-zinc-100">Connected accounts</h2>
              <ul className="mt-2 divide-y divide-zinc-800">
                <li className="flex items-center gap-3 py-2.5">
                  <span aria-hidden="true" className="text-zinc-300">
                    <GitHubIcon />
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="text-zinc-100">GitHub{data.accounts.github.login ? ` · @${data.accounts.github.login}` : " · not linked"}</span>
                    <br />
                    <span className="text-xs text-zinc-400">{data.accounts.github.login ? "Linked by your GitHub account" : "Sign in once with GitHub"}</span>
                  </span>
                  {data.accounts.github.state === "linked" ? (
                    <span className="rounded-full border border-emerald-500/40 px-2 text-xs text-emerald-300">On</span>
                  ) : (
                    <a href={`${apiBase()}/auth/github?return_to=${encodeURIComponent("/foryou")}`} className={buttonClass("primary", "sm")}>
                      Connect
                    </a>
                  )}
                </li>
                <li className="flex flex-wrap items-center gap-3 py-2.5">
                  <span aria-hidden="true" className="text-zinc-300">
                    <AtlassianIcon />
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="text-zinc-100">Jira · {data.accounts.jira.state === "linked" ? data.accounts.jira.name || "linked" : "not linked"}</span>
                    <br />
                    <span className="text-xs text-zinc-400">{data.accounts.jira.state === "linked" ? "Linked by your Atlassian account" : data.accounts.jira.state === "not_connected" ? "Your team's Jira isn't connected" : "Link by your Atlassian account"}</span>
                  </span>
                  {data.accounts.jira.state === "linked" ? (
                    <>
                      <span className="rounded-full border border-emerald-500/40 px-2 text-xs text-emerald-300">On</span>
                      <button type="button" onClick={() => void unlinkJira()} className={buttonClass("ghost", "sm")} data-testid="fy-unlink">
                        Unlink
                      </button>
                    </>
                  ) : data.accounts.jira.state === "not_linked" ? (
                    <button type="button" onClick={() => void connectJira()} className={buttonClass("primary", "sm")} data-testid="fy-connect-jira-rail">
                      Connect
                    </button>
                  ) : null}
                </li>
              </ul>
            </div>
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
            <span className="text-xs text-zinc-400" data-testid="fy-synced">
              {data?.synced_at && !notConnected ? `Synced ${waited(data.synced_at) === "just now" ? "just now" : `${waited(data.synced_at)} ago`}` : data ? "Not synced" : ""}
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
                <button type="button" onClick={() => setCustomize(true)} className={`flex w-full items-center gap-2 rounded px-3 py-2.5 text-left hover:bg-zinc-800 ${focusRing}`} data-testid="fy-more-customize">
                  <SlidersIcon /> Customize
                </button>
              </PopoverContent>
            </Popover>
          </span>
        }
      />
      <div ref={root} className="min-w-0">
        {status && (
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300" data-testid="fy-status" aria-live="polite">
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
            <p className="text-sm leading-7 text-zinc-300">
              <span className="whitespace-nowrap">
                <Mark className="h-4 w-4 align-[-3px]" /> <span className="font-semibold text-sky-300">Suggested</span>
              </span>
              {summary.kinds.map((k) => (
                <span key={k.kind} className="whitespace-nowrap">
                  {" "}
                  <span aria-hidden="true">·</span>{" "}
                  <button type="button" onClick={() => jump(k.kind)} className={`rounded underline decoration-zinc-500 underline-offset-4 hover:decoration-sky-400 ${focusRing}`} data-testid="fy-summary-kind" data-kind={k.kind}>
                    <span className="sm:hidden">{k.kind === "give" ? `${k.count} ${k.count === 1 ? "ticket" : "tickets"}` : `${k.count} ${k.count === 1 ? "review" : "reviews"}`}</span>
                    <span className="max-sm:hidden">{k.text}</span>
                  </button>
                </span>
              ))}
              <span className="whitespace-nowrap">
                {" "}
                <span aria-hidden="true">·</span>{" "}
                <button type="button" onClick={() => setSumOpen((v) => !v)} aria-expanded={sumOpen} className={`rounded underline underline-offset-4 hover:text-zinc-100 ${focusRing}`} data-testid="fy-summary-all">
                  {sumOpen ? "Hide" : "See all"}
                </button>
              </span>
            </p>
            {sumOpen && (
              <ul className="mt-2 max-w-3xl divide-y divide-zinc-800 rounded-r-lg border-l-2 border-dashed border-sky-400/40 bg-sky-400/5" data-testid="fy-summary-list">
                {(data?.suggestions ?? []).slice(0, 3).map((x) => (
                  <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 basis-56 text-zinc-100">
                      {x.text} <span className="text-zinc-400">{x.reason}</span>
                    </span>
                    <button type="button" onClick={() => jump(x.kind)} className={buttonClass("ghost", "sm")}>
                      Show
                    </button>
                  </li>
                ))}
                {summary.batch && (
                  <li className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm text-zinc-400">
                    <span className="flex-1">Batch, with a preview before anything starts</span>
                    <button type="button" onClick={() => setGive({ keys: summary.batch!.keys, planFirst: false })} className={`${buttonClass("secondary", "sm")} border-sky-400/40 text-sky-200`} data-testid="fy-batch">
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
          <p className="mt-4 text-sm text-zinc-400" data-testid="fy-fallback">
            This CoderHelm serves an older version: what needs you is listed from the Inbox. Your sprint, CoderHelm&rsquo;s work and your numbers show once it is updated.
          </p>
        )}
        {data && data.sources.filter((x) => x.read === "failed").length > 0 && (
          <p className="mt-3 text-sm text-amber-200" data-testid="fy-sources">
            Not everything could be read: {data.sources.filter((x) => x.read === "failed").map((x) => `${x.name} (${x.detail})`).join("; ")}.
          </p>
        )}

        {data && notConnected ? (
          <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 space-y-6">
              <ConnectCards github={data.accounts.github.state === "linked"} onJira={() => void connectJira()} />
              <div>
                <h2 className="mb-2 text-base font-semibold text-zinc-100">After you connect</h2>
                <p className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 text-sm text-zinc-300">
                  Needs you now, grouped by whose turn it is · Your sprint, with a CoderHelm fit on each ticket · CoderHelm&rsquo;s live work for you · Your PRs waiting on others
                </p>
              </div>
            </div>
            {rail}
          </div>
        ) : (
          data && (
            <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="min-w-0 space-y-8">{order.map((k) => sections[k])}</div>
              {rail}
            </div>
          )
        )}
      </div>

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
                <kbd className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-200">{k}</kbd>
              </dt>
              <dd className="text-zinc-300">{v}</dd>
            </div>
          ))}
        </dl>
      </Modal>
      <Modal open={!!code} onOpenChange={(o) => !o && setCode(null)} title="Link your Jira account" description="CoderHelm never links you by email: you prove the account from Jira." testId="fy-link-code">
        {code && (
          <div className="space-y-3 text-sm">
            <p className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-center text-lg tracking-widest text-zinc-100" data-testid="fy-code">
              {code.code}
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-zinc-300">
              {code.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <p className="text-xs text-zinc-400">The code works once, for 15 minutes. This page shows your sprint as soon as it is linked.</p>
          </div>
        )}
      </Modal>
    </Page>
  );
}

function Stat({ label, value, sub, testId }: { label: string; value: string; sub: string; testId: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-3" data-testid={testId}>
      <dt className="min-w-0 flex-1 text-sm text-zinc-300">{label}</dt>
      <dd className="shrink-0 whitespace-nowrap text-xl font-semibold text-zinc-100">{value}</dd>
      <dd className="mt-0.5 basis-full text-xs text-zinc-400">{sub}</dd>
    </div>
  );
}

function Loading() {
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]" aria-busy="true" data-testid="fy-loading">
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

function LinkJira({ suggestion, onConnect, onNo }: { suggestion: ForYou["accounts"]["jira"]["suggestion"]; onConnect: () => void; onNo: (id: string) => void }) {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm" data-testid="fy-link-jira">
      <p className="flex items-center gap-2 font-semibold text-zinc-100">
        <AtlassianIcon /> Link Jira to see your sprint
      </p>
      <p className="mt-1 text-zinc-300">CoderHelm finds your tickets by your Atlassian account. It never links you by matching emails, because emails can be hidden or differ between tools.</p>
      {suggestion ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2" data-testid="fy-is-this-you">
          <span className="min-w-0 flex-1">
            <b className="text-zinc-100">Is this you? {suggestion.name} (Jira)</b>
            <br />
            <span className="text-xs text-zinc-400">{suggestion.why}</span>
          </span>
          <button type="button" onClick={onConnect} className={buttonClass("primary", "sm")} data-testid="fy-yes-me">
            Yes, that&rsquo;s me
          </button>
          <button type="button" onClick={() => onNo(suggestion.account_id)} className={buttonClass("secondary", "sm")} data-testid="fy-not-me">
            No
          </button>
        </div>
      ) : (
        <button type="button" onClick={onConnect} className={`${buttonClass("primary", "sm")} mt-3`} data-testid="fy-connect-jira">
          Connect Jira
        </button>
      )}
    </div>
  );
}

function ConnectCards({ github, onJira }: { github: boolean; onJira: () => void }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-5" data-testid="fy-not-connected">
      <h2 className="text-lg font-semibold text-zinc-100">Connect your accounts to fill this page</h2>
      <p className="mt-1 max-w-2xl text-sm text-zinc-300">For you shows the reviews, PRs and sprint tickets that belong to you. CoderHelm needs to know which GitHub and Jira accounts are yours. Only you can see this page.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-zinc-800 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-zinc-100">
            <GitHubIcon /> GitHub
          </p>
          <p className="mt-2 text-zinc-300">Linked by your GitHub account. Sign in once; CoderHelm keeps your GitHub user id and drops the sign-in token.</p>
          <p className="mt-2 text-zinc-400">Brings in: reviews requested of you, your PRs, failing checks.</p>
          {github ? (
            <p className="mt-3 text-emerald-300">Connected</p>
          ) : (
            <a href={`${apiBase()}/auth/github?return_to=${encodeURIComponent("/foryou")}`} className={`${buttonClass("primary", "sm")} mt-3`} data-testid="fy-connect-github">
              Connect GitHub
            </a>
          )}
        </div>
        <div className="rounded-lg border border-zinc-800 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-zinc-100">
            <AtlassianIcon /> Jira
          </p>
          <p className="mt-2 text-zinc-300">Linked by your Atlassian account, never by email. Emails can be hidden in Atlassian or differ from your work email.</p>
          <p className="mt-2 text-zinc-400">Brings in: your open sprint, and lets you give tickets to CoderHelm.</p>
          <button type="button" onClick={onJira} className={`${buttonClass("primary", "sm")} mt-3`} data-testid="fy-connect-jira">
            Connect Jira
          </button>
        </div>
      </div>
    </div>
  );
}
