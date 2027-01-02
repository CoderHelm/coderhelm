"use client";

import Link from "next/link";
import { readKept, useKept } from "@/lib/kept";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type PrBackfill, type PrRow, type PrsPage, type PrsQuery, type PrStage, type PrTurn } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import {
  Chip,
  List,
  ListEmpty,
  ListError,
  ListRow,
  ListSection,
  ListSkeleton,
  ListToolbar,
  ShapeIcon,
  StatusText,
  Time,
  useListParams,
  useWindowedList,
} from "@/components/list";
import { ChevronRightIcon } from "@/components/icons";
import { AvatarGroup, CoderHelmAvatar } from "@/components/support";
import { focusRing, linkButton, secondaryButton } from "@/components/ui";
import { InlineCode } from "@/components/inline-code";
import { usePhone } from "@/hooks/use-phone";
import { PrDetailPanel } from "./detail";
import { backfillMonths, NotAvailable, ownersOf, RepoScope, scopeWords, SettingUp, useInstalledRepos } from "./scope";
import {
  groupByTurn,
  isCoderHelm,
  isView,
  nextActor,
  nextIsCoderHelm,
  oldestWait,
  parseKey,
  rowSentence,
  shortWait,
  sizeBucket,
  stateLook,
  STATUS_LOOK,
  TURNS,
  VIEWS,
} from "./model";

const NO_ROWS: PrRow[] = [];

export default function PrsPageGuarded() {
  return (
    <RoleGuard need="view">
      <Suspense
        fallback={
          <Page>
            <PageHeader title="Pull requests" />
            <div className="mt-6">
              <ListSkeleton />
            </div>
          </Page>
        }
      >
        <PrsPage />
      </Suspense>
    </RoleGuard>
  );
}

/** How often the list is read again while the tab is visible. */
const POLL_MS = 30_000;
interface Held {
  page: PrsPage;
  /** The rows "Load more" added, and how many pages they are. */
  more: PrRow[];
  pages: number;
  next: string | null;
}
/** The rows not in the list yet: one can move to another page between two reads. */
const notIn = (have: PrRow[], rows: PrRow[]) => {
  const keys = new Set(have.map((r) => r.key));
  return rows.filter((r) => !keys.has(r.key));
};
const prsKey = (q: PrsQuery) => `prs:${JSON.stringify(q)}`;
/** Rows a page asks for. */
const PAGE_SIZE = 100;
/** The split pane needs this much room; narrower, the pull request opens over the list. */
const SPLIT_QUERY = "(min-width: 1440px)";

function useSplit(): boolean {
  const [split, setSplit] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(SPLIT_QUERY);
    const on = () => setSplit(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return split;
}

/** True when the key press should go to the page, not to a field being typed in. */
function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

const rowId = (key: string) => `pr-row-${key.replace(/[^A-Za-z0-9_-]/g, "-")}`;

function PrsPage() {
  const [params, setParams] = useListParams({ org: "", repo: "", turn: "", state: "", person: "", q: "", view: "", status: "", stage: "", past: "", open_on: "", pr: "" });
  const phone = usePhone();
  const split = useSplit();
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An older backend: the page explains instead of failing.
  const [notServed, setNotServed] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<PrTurn>>(new Set(["done"]));
  const [announce, setAnnounce] = useState("");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // The row the keyboard is on, set at once (focus lands a frame later).
  const cursor = useRef<string | null>(null);
  const lastStates = useRef<Map<string, string> | null>(null);
  const scrollers = useRef(new Map<PrTurn, (i: number) => void>());

  const query = useMemo(
    (): PrsQuery => ({
      org: params.org,
      repo: params.repo,
      turn: params.turn as PrTurn | "",
      state: params.state,
      person: params.person,
      q: params.q,
      view: isView(params.view) ? params.view : "",
      status: statusesOf(params.status).join(","),
      stage: isStage(params.stage) ? params.stage : "",
      past: params.past === "p85" || params.past === "p95" ? params.past : "",
      limit: PAGE_SIZE,
    }),
    [params.org, params.repo, params.turn, params.state, params.person, params.q, params.view, params.status, params.stage, params.past],
  );

  // Remembered per filter, with the rows "Load more" added.
  const [held, setHeld] = useKept<Held | null>(prsKey(query), null, { carry: true });
  const page = held?.page ?? null;
  const more = held?.more ?? NO_ROWS;
  const next = held?.next ?? null;
  const [loading, setLoading] = useState(!page);

  const gen = useRef(0);
  const addingMore = useRef(false);
  const load = useCallback(
    (quiet = false) => {
      // The person asked for more rows: the next look comes soon enough.
      if (quiet && addingMore.current) return Promise.resolve();
      const g = ++gen.current;
      if (!quiet) setLoading(true);
      // As many pages as are shown: rows loaded with "Load more" stay through a
      // refresh and on the way back.
      const was = readKept<Held>(prsKey(query));
      const pages = Math.min(1 + (was?.pages ?? 0), 10);
      const read = async () => {
        const d = await api.listPrs(query);
        let rest: PrRow[] = [];
        let after = d.next ?? null;
        let read = 0;
        try {
          for (; read < pages - 1 && after && g === gen.current; read++) {
            const p = await api.listPrs({ ...query, cursor: after });
            rest = notIn(d.prs, [...rest, ...notIn(rest, p.prs)]);
            after = p.next ?? null;
          }
        } catch {
          // The first page is news all the same; the rows below it stay as they were.
          rest = notIn(d.prs, was?.more ?? []);
          after = was?.next ?? null;
          read = was?.pages ?? 0;
        }
        return { d, rest, after, read };
      };
      return read()
        .then(({ d, rest, after, read }) => {
          if (g !== gen.current) return;
          // Say what changed since the last read, once, never row by row.
          const states = new Map(d.prs.map((r) => [r.key, `${r.state}|${r.turn}`]));
          if (quiet && lastStates.current) {
            const changed = d.prs.filter((r) => lastStates.current!.get(r.key) !== states.get(r.key));
            if (changed.length) {
              const mine = changed.filter((r) => r.turn === "you").length;
              setAnnounce(
                `${changed.length} pull request${changed.length === 1 ? "" : "s"} changed${mine ? `: ${mine} now need${mine === 1 ? "s" : ""} you` : ""}.`,
              );
            }
          }
          lastStates.current = states;
          setHeld({ page: d, more: rest, pages: read, next: after });
          setError(null);
          setNotServed(false);
        })
        .catch((e) => {
          if (g !== gen.current) return;
          if (e instanceof ApiError && (e.status === 404 || e.status === 405)) setNotServed(true);
          else if (!quiet || !page) setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          if (g === gen.current) setLoading(false);
        });
    },
    // `page` is read only to keep a good list on a passing error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, setHeld],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Read again while the tab is visible, and at once when it comes back.
  useEffect(() => {
    if (notServed) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, POLL_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") load(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, notServed]);

  const loadMore = () => {
    // While this filter's own first read runs, the rows may be another filter's.
    if (!next || loading) return;
    // A quiet refresh under way was started for fewer rows: this takes its place.
    const g = ++gen.current;
    addingMore.current = true;
    setLoadingMore(true);
    api
      .listPrs({ ...query, cursor: next })
      .then((d) => {
        if (g !== gen.current) return;
        setHeld((h) => h && { ...h, more: [...h.more, ...notIn([...h.page.prs, ...h.more], d.prs)], pages: h.pages + 1, next: d.next ?? null });
      })
      .catch(() => {})
      .finally(() => {
        addingMore.current = false;
        setLoadingMore(false);
      });
  };

  // The overview's filters. A backend that doesn't filter by stage yet still
  // gets the rows narrowed here, from the stage each row carries.
  const rows = useMemo(() => {
    const all = [...(page?.prs ?? []), ...more];
    // A backend that doesn't filter by status yet: narrowed here, from the
    // status each row carries (an older row carries none and stays).
    const wanted = statusesOf(params.status);
    const byStatus = wanted.length ? all.filter((r) => !r.status || wanted.includes(r.status)) : all;
    const byStage = isStage(params.stage) ? byStatus.filter((r) => r.status || !r.stage || r.stage === params.stage) : byStatus;
    // A day from the overview's stage chart: the open pull requests that were
    // already open at the end of that day (opened on or before it).
    const end = /^\d{4}-\d{2}-\d{2}$/.test(params.open_on) ? Date.parse(`${params.open_on}T23:59:59.999Z`) : NaN;
    if (Number.isNaN(end)) return byStage;
    return byStage.filter((r) => {
      // Open from the day it was created, drafts included (the stage chart counts them).
      const t = Date.parse(r.created_at ?? r.ready_at ?? "");
      return Number.isNaN(t) || t <= end;
    });
  }, [page, more, params.status, params.stage, params.open_on]);
  const groups = useMemo(() => groupByTurn(rows), [rows]);
  const viewer = page?.viewer ?? null;
  const counts = page?.counts ?? {};
  const open = parseKey(params.pr);
  const openRow = open ? rows.find((r) => r.repo === open.repo && r.number === open.number) : undefined;

  // The rows the keyboard walks, in the order on screen.
  const order = useMemo(() => groups.filter((g) => !collapsed.has(g.turn)).flatMap((g) => g.rows.map((r, i) => ({ key: r.key, turn: g.turn, i }))), [groups, collapsed]);

  const focusRow = useCallback(
    (key: string) => {
      cursor.current = key;
      setFocusKey(key);
      const at = order.find((o) => o.key === key);
      if (at) scrollers.current.get(at.turn)?.(at.i);
      let tries = 0;
      const tryFocus = () => {
        const el = document.getElementById(rowId(key));
        if (el) el.focus({ preventScroll: false });
        else if (tries++ < 10) window.requestAnimationFrame(tryFocus);
      };
      window.requestAnimationFrame(tryFocus);
    },
    [order],
  );

  const openPr = useCallback((key: string) => setParams({ pr: key }), [setParams]);
  const closePr = useCallback(() => {
    const key = params.pr;
    setParams({ pr: "" });
    if (key) focusRow(key);
  }, [params.pr, setParams, focusRow]);

  // j/k (and the arrows) move between rows, Enter opens, Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && params.pr) {
        e.preventDefault();
        closePr();
        return;
      }
      if (typing(e)) return;
      const down = e.key === "j" || e.key === "ArrowDown";
      const up = e.key === "k" || e.key === "ArrowUp";
      if (down || up) {
        if (order.length === 0) return;
        // Arrows scroll the page unless a row has focus.
        const onRow = (document.activeElement as HTMLElement | null)?.dataset?.prKey;
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !onRow) return;
        e.preventDefault();
        const cur = order.findIndex((o) => o.key === (cursor.current ?? onRow ?? focusKey));
        const to = cur < 0 ? 0 : Math.min(order.length - 1, Math.max(0, cur + (down ? 1 : -1)));
        focusRow(order[to].key);
        // With the pull request open beside the list, it follows.
        if (params.pr && split) openPr(order[to].key);
      } else if (e.key === "Enter") {
        const onRow = (document.activeElement as HTMLElement | null)?.dataset?.prKey;
        if (onRow) {
          e.preventDefault();
          openPr(onRow);
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [order, focusKey, focusRow, openPr, closePr, params.pr, split]);

  const filtered = !!(params.turn || params.state || params.person || params.q || params.view || params.status || params.stage || params.past || params.open_on);
  const clear = () => setParams({ turn: "", state: "", person: "", q: "", view: "", status: "", stage: "", past: "", open_on: "" });
  const known = useMemo(() => Object.keys(counts.repo ?? {}), [counts.repo]);
  const installed = useInstalledRepos(known);
  const owners = ownersOf(installed.repos);
  const scopeLabel = scopeWords(params, owners.length > 1);
  const repoHints = useMemo(
    () => Object.fromEntries(Object.entries(counts.repo ?? {}).map(([r, n]) => [r, `${n} open`])),
    [counts.repo],
  );
  // Nothing read yet in the whole scope: CoderHelm is still setting the page up.
  const settingUp =
    !!page && !filtered && page.total === 0 && rows.length === 0 && (!page.synced_at || !!backfillMonths(page.backfill));
  // The controls are for a list; with no list they would be a row of zeros.
  const bare = notServed || settingUp || (!!page && !filtered && page.total === 0 && rows.length === 0);
  const detailOpen = !!open;
  const overlay = detailOpen && !split;
  const problems = (page?.sources ?? []).filter((s) => s.read !== "ok");

  return (
    <Page className={detailOpen && split ? "!max-w-[96rem]" : ""}>
      <PageHeader
        title="Pull requests"
        lead="Every open pull request in your repos, people's and CoderHelm's: where each one is, who has the next move, and what it needs."
        actions={
          // While setting up, the state below says how far it has read.
          !settingUp && (page?.synced_at || page?.backfill?.length) ? (
            <div className="flex min-w-0 flex-col items-start gap-1 sm:items-end">
              {page?.synced_at && (
                <span className="text-xs text-fg-muted" data-testid="prs-synced">
                  Synced <Time iso={page.synced_at} />
                </span>
              )}
              <History backfill={page?.backfill ?? []} />
            </div>
          ) : undefined
        }
      />

      {!notServed && (
        <RepoScope
          className="mt-4"
          org={params.org}
          repo={params.repo}
          repos={installed.repos}
          loading={installed.loading}
          hints={repoHints}
          onPick={({ org, repo }) => setParams({ org, repo, pr: "" })}
        />
      )}

      {!bare && (
        <>
          <SavedViews>
            <ViewButton label="Everything" count={undefined} on={!params.view} onClick={() => setParams({ view: "" })} />
            {VIEWS.map((v) => (
              <ViewButton key={v.view} label={v.label} count={counts.views?.[v.view]} on={params.view === v.view} onClick={() => setParams({ view: v.view, turn: "" })} />
            ))}
          </SavedViews>

          {page && <TurnStrip counts={counts.turn ?? {}} value={params.turn} onPick={(t) => setParams({ turn: params.turn === t ? "" : t, view: "" })} />}

          <OverviewFilters status={params.status} stage={params.stage} past={params.past} openOn={params.open_on} onClear={(k) => setParams({ [k]: "" })} />

          <ListToolbar
            className="mt-4"
            search={{ value: params.q, onChange: (q) => setParams({ q }, { replace: true }), placeholder: "Search titles, repos, numbers, people", label: "Search pull requests" }}
            onClear={filtered ? clear : undefined}
            summary={page ? `Showing ${rows.length} of ${page.total} in ${scopeLabel}` : undefined}
          />
        </>
      )}

      <p role="status" aria-live="polite" className="sr-only" data-testid="prs-announce">
        {announce}
      </p>

      {problems.map((s) => (
        <p
          key={s.name}
          role="status"
          data-testid="prs-source-problem"
          className="mt-3 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn-strong [overflow-wrap:anywhere]"
        >
          {s.name === "reconcile" ? "GitHub's full list" : "Live updates"}{" "}
          {s.read === "held" ? "is waiting for GitHub's hourly budget" : "couldn't be read"}
          {s.detail ? `: ${s.detail}` : ""}. The list shows what CoderHelm already knew.
        </p>
      ))}

      <div className={`mt-5 min-w-0 ${detailOpen && split ? "grid grid-cols-[minmax(0,1fr)_minmax(26rem,32rem)] items-start gap-6" : ""}`}>
        <div className="min-w-0">
          {notServed ? (
            <NotAvailable what="Pull requests" testId="prs-not-available">
              Until then, the{" "}
              <Link href="/reviewer" className={linkButton}>
                Reviewer
              </Link>{" "}
              shows the pull requests CoderHelm reviewed.
            </NotAvailable>
          ) : settingUp ? (
            <SettingUp unit="months" read={backfillMonths(page?.backfill)?.read} total={backfillMonths(page?.backfill)?.total} testId="prs-setting-up" />
          ) : error && !page ? (
            <ListError title="Couldn't read the pull requests" onRetry={() => load()} details={error} />
          ) : loading && !page ? (
            <ListSkeleton rows={6} label="Reading the pull requests" />
          ) : rows.length === 0 ? (
            <Empty page={page} filtered={filtered} view={params.view} query={params.q} onClear={clear} onView={(v) => setParams({ view: v })} />
          ) : (
            <div className="space-y-6">
              {groups.map((g) => (
                <TurnGroup
                  key={g.turn}
                  turn={g.turn}
                  rows={g.rows}
                  count={g.turn === "you" || !counts.turn ? g.rows.length : counts.turn[g.turn] ?? g.rows.length}
                  collapsed={collapsed.has(g.turn)}
                  onToggle={() =>
                    setCollapsed((c) => {
                      const n = new Set(c);
                      if (n.has(g.turn)) n.delete(g.turn);
                      else n.add(g.turn);
                      return n;
                    })
                  }
                  viewer={viewer}
                  phone={phone}
                  openKey={params.pr}
                  focusKey={focusKey}
                  hrefFor={(key) => {
                    const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
                    q.set("pr", key);
                    return `/prs?${q.toString()}`;
                  }}
                  onFocusRow={(key) => {
                    cursor.current = key;
                    setFocusKey(key);
                  }}
                  registerScroll={(fn) => scrollers.current.set(g.turn, fn)}
                />
              ))}
              {next && (
                <div className="flex justify-center">
                  <button type="button" onClick={loadMore} disabled={loadingMore || loading} className={`${secondaryButton} min-h-11 sm:min-h-9`}>
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {open && (
          <PrDetailPanel key={params.pr} row={openRow} prKey={open} viewer={viewer} overlay={overlay} onClose={closePr} />
        )}
      </div>
    </Page>
  );
}

/** "14:07": a pause's end, in the reader's own clock. */
function clock(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * How far CoderHelm has read each organization's closed and merged pull
 * requests into history, said quietly under the sync time, with each repo's
 * count behind a disclosure. Nothing while every organization is done.
 */
function History({ backfill }: { backfill: PrBackfill[] }) {
  const reading = backfill.filter((b) => !b.done);
  if (reading.length === 0) return null;
  const many = reading.length > 1;
  return (
    <details className="group min-w-0 max-w-sm text-xs text-fg-muted" data-testid="prs-history">
      <summary className={`flex min-h-11 cursor-pointer list-none flex-col items-start rounded sm:min-h-6 sm:items-end [&::-webkit-details-marker]:hidden ${focusRing}`}>
        {reading.map((b) => (
          <span key={b.owner} className="[overflow-wrap:anywhere]" data-testid="prs-history-line">
            {many ? `${b.owner}: r` : "R"}eading history: {b.months_read} of {b.months_total} months
            {b.paused_until && (
              <>
                , paused until {clock(b.paused_until)}
                {b.paused_why ? `: ${b.paused_why}` : ""}
              </>
            )}
          </span>
        ))}
      </summary>
      <ul className="mt-1 space-y-0.5 rounded-lg border border-line bg-raised p-2 text-left" aria-label="Pull requests read into history, per repo">
        {reading
          .flatMap((b) => Object.entries(b.repos ?? {}))
          .sort((x, y) => y[1] - x[1])
          .map(([repo, n]) => (
            <li key={repo} className="flex min-w-0 justify-between gap-4">
              <span className="min-w-0 [overflow-wrap:anywhere]">{repo}</span>
              <span className="tabular-nums text-fg-secondary">{n}</span>
            </li>
          ))}
      </ul>
    </details>
  );
}

const STAGE_WORDS: Record<string, string> = {
  draft: "Draft",
  first_review: "Waiting for first review",
  in_review: "In review",
  blocked: "Blocked",
  coderhelm_working: "CoderHelm working",
  approved: "Approved, not merged",
};

function isStage(v: string): v is PrStage {
  return v in STAGE_WORDS;
}

/** The plain statuses in a `status=` link, the known ones only. */
function statusesOf(v: string): string[] {
  return v
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s in STATUS_LOOK);
}

/** The filters the overview opens the list with, each one clearable. */
function OverviewFilters({ status, stage, past, openOn, onClear }: { status: string; stage: string; past: string; openOn: string; onClear: (k: "status" | "stage" | "past" | "open_on") => void }) {
  const chips: { k: "status" | "stage" | "past" | "open_on"; text: string }[] = [];
  const st = statusesOf(status);
  if (st.length) chips.push({ k: "status", text: st.map((s) => STATUS_LOOK[s].label).join(", ") });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(openOn) ? new Date(`${openOn}T00:00:00Z`) : null;
  if (day && !Number.isNaN(day.getTime())) chips.push({ k: "open_on", text: `Open on ${day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(/,/g, "")}` });
  if (isStage(stage)) chips.push({ k: "stage", text: STAGE_WORDS[stage] });
  if (past === "p85" || past === "p95") chips.push({ k: "past", text: past === "p85" ? "Open longer than most take" : "Open much longer than usual" });
  if (chips.length === 0) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="prs-overview-filters">
      <Link href="/prs/overview" className={`${linkButton} text-xs`}>
        From the overview
      </Link>
      {chips.map((c) => (
        <button
          key={c.k}
          type="button"
          onClick={() => onClear(c.k)}
          aria-label={`Clear filter: ${c.text}`}
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line-strong bg-control/60 px-2.5 text-xs text-fg-secondary hover:bg-control ${focusRing}`}
          data-testid="prs-filter-chip"
        >
          {c.text}
          <span aria-hidden="true" className="text-fg-muted">
            &times;
          </span>
        </button>
      ))}
    </div>
  );
}

/** The saved views: wrapped on a wide screen, one row that scrolls on a phone, with a fade while more is off the edge. */
function SavedViews({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setMore({ left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
    read();
    el.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      el.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);
  const fade = "pointer-events-none absolute inset-y-0 w-10 from-zinc-950 to-transparent sm:hidden";
  return (
    <div className="relative -mx-4 mt-4 min-w-0 sm:mx-0">
      <nav
        ref={box}
        aria-label="Saved views"
        className="flex min-w-0 snap-x scroll-px-4 gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        data-testid="prs-views"
      >
        {children}
      </nav>
      {more.left && <span aria-hidden="true" data-testid="prs-views-fade-left" className={`${fade} left-0 bg-gradient-to-r`} />}
      {more.right && (
        <span aria-hidden="true" data-testid="prs-views-more" className={`${fade} right-0 flex items-center justify-end bg-gradient-to-l pr-1 text-fg-secondary`}>
          <ChevronRightIcon />
        </span>
      )}
    </div>
  );
}

function ViewButton({ label, count, on, onClick }: { label: string; count?: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm sm:min-h-8 ${
        on ? "border-fg bg-inverse font-medium text-fg-inverse" : "border-line-strong bg-raised text-fg-secondary hover:border-line-emphasis hover:text-fg"
      } ${focusRing}`}
    >
      {label}
      {count !== undefined && <span className={`tabular-nums text-xs ${on ? "text-fg-inverse/70" : "text-fg-muted"}`}>{count}</span>}
    </button>
  );
}

/** Counts per turn, each a filter: the board's overview without a board. */
function TurnStrip({ counts, value, onPick }: { counts: Partial<Record<PrTurn, number>>; value: string; onPick: (t: PrTurn) => void }) {
  return (
    <div role="group" aria-label="Whose turn" className="mt-3 hidden min-w-0 flex-wrap gap-1.5 sm:flex" data-testid="prs-turns">
      <span className="mr-1 hidden min-h-8 items-center text-xs text-fg-muted xl:inline-flex" aria-hidden="true">
        Whose turn
      </span>
      {TURNS.map((t) => {
        const on = value === t.turn;
        return (
          <button
            key={t.turn}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(t.turn)}
            className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-left text-xs ${
              on ? "border-line-emphasis bg-control text-fg-strong" : "border-line bg-raised/40 text-fg-secondary hover:border-line-emphasis hover:text-fg"
            } ${focusRing}`}
          >
            <span className="flex items-center gap-1.5">
              {/* The marks are left out where the five would not fit on one line. */}
              <span className="hidden h-4 w-4 shrink-0 place-items-center xl:grid [&>span]:!h-4 [&>span]:!w-4">
                {t.turn === "coderhelm" ? <CoderHelmAvatar /> : <ShapeIcon shape={t.turn === "done" ? "check" : t.turn === "machines" ? "bars" : "diamond"} tone={t.tone} live={false} />}
              </span>
              <span data-testid="prs-turn-label">{t.label}</span>
            </span>
            <span className={`tabular-nums ${on ? "text-fg" : "text-fg-muted"}`}>{counts[t.turn] ?? 0}</span>
          </button>
        );
      })}
    </div>
  );
}

function Empty({
  page,
  filtered,
  view,
  query,
  onClear,
  onView,
}: {
  page: PrsPage | null;
  filtered: boolean;
  view: string;
  query: string;
  onClear: () => void;
  onView: (v: string) => void;
}) {
  const t = page?.counts?.turn ?? {};
  if (view === "my_turn") {
    return (
      <ListEmpty title="Nothing needs you right now">
        CoderHelm is working on {t.coderhelm ?? 0}; {t.person ?? 0} are waiting on others.{" "}
        <button type="button" className={linkButton} onClick={() => onView("")}>
          See them all
        </button>
      </ListEmpty>
    );
  }
  if (filtered) {
    return (
      <ListEmpty title="No pull requests match" onClear={onClear}>
        {query ? `Nothing matches "${query}" with these filters.` : "Nothing matches these filters."}
      </ListEmpty>
    );
  }
  return (
    <ListEmpty title="No open pull requests">
      The repos CoderHelm is installed on have no open pull requests. A pull request someone opens shows here within a minute, and CoderHelm opens its own from
      a ticket or a{" "}
      <Link href="/plans" className={linkButton}>
        plan
      </Link>
      .
    </ListEmpty>
  );
}

/** Row heights before measuring: three short lines on a phone, two plus the sentence wider. */
const EST_PHONE = 92;
const EST_WIDE = 96;

function TurnGroup({
  turn,
  rows,
  count,
  collapsed,
  onToggle,
  viewer,
  phone,
  openKey,
  focusKey,
  hrefFor,
  onFocusRow,
  registerScroll,
}: {
  turn: PrTurn;
  rows: PrRow[];
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  viewer: string | null;
  phone: boolean;
  openKey: string;
  focusKey: string | null;
  hrefFor: (key: string) => string;
  onFocusRow: (key: string) => void;
  registerScroll: (fn: (i: number) => void) => void;
}) {
  const info = TURNS.find((t) => t.turn === turn)!;
  const keys = useMemo(() => (collapsed ? [] : rows.map((r) => r.key)), [rows, collapsed]);
  const w = useWindowedList({ keys, estimate: phone ? EST_PHONE : EST_WIDE });
  useEffect(() => {
    registerScroll(w.scrollToIndex);
  }, [registerScroll, w.scrollToIndex]);
  const oldest = oldestWait(rows);
  const listId = `prs-group-${turn}`;
  // The row the keyboard enters the list on: the focused one, else the first.
  const tabKey = focusKey && rows.some((r) => r.key === focusKey) ? focusKey : null;
  return (
    <ListSection
      id={`turn-${turn}`}
      title={info.label}
      count={count}
      tone={info.tone}
      live={turn === "coderhelm"}
      actions={
        <>
          {oldest && turn !== "done" && (
            <span className="text-xs tabular-nums text-fg-muted" data-testid="prs-oldest-wait">
              Oldest wait {oldest}
            </span>
          )}
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={listId}
          onClick={onToggle}
          className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs text-fg-muted hover:bg-control hover:text-fg-secondary sm:min-h-8 ${focusRing}`}
        >
          {collapsed ? "Show" : "Hide"}
          <span className="sr-only"> {info.label}</span>
        </button>
        </>
      }
    >
      {!collapsed && (
        <List
          label={`${info.label}, ${count} pull request${count === 1 ? "" : "s"}`}
          listProps={{ id: listId, "data-windowed": String(w.windowed) }}
          listRef={w.listRef}
        >
          {w.padTop > 0 && <li aria-hidden="true" style={{ height: w.padTop }} className="!p-0" />}
          {rows.slice(w.start, w.end).map((r, j) => (
            <PrItem
              key={r.key}
              row={r}
              index={w.start + j}
              setSize={rows.length}
              viewer={viewer}
              href={hrefFor(r.key)}
              open={openKey === r.key}
              tabbable={tabKey ? tabKey === r.key : w.start + j === 0}
              measure={w.measure(r.key)}
              onFocus={() => onFocusRow(r.key)}
            />
          ))}
          {w.padBottom > 0 && <li aria-hidden="true" style={{ height: w.padBottom }} className="!p-0" />}
        </List>
      )}
    </ListSection>
  );
}

function PrItem({
  row,
  index,
  setSize,
  viewer,
  href,
  open,
  tabbable,
  measure,
  onFocus,
}: {
  row: PrRow;
  index: number;
  setSize: number;
  viewer: string | null;
  href: string;
  open: boolean;
  tabbable: boolean;
  measure: (el: HTMLElement | null) => void;
  onFocus: () => void;
}) {
  const look = stateLook(row.state, row.state_label, row.status);
  const helm = isCoderHelm(row.author?.login, row.author?.coderhelm);
  const wait = shortWait(row.waiting_since ?? row.next?.since);
  const nextHelm = nextIsCoderHelm(row);
  const actor = nextActor(row, viewer);
  const checks = row.checks && row.checks.known !== false && row.checks.total > 0 ? row.checks : null;
  const reviews = row.reviews;
  const size = sizeBucket(row.size);
  const people = [
    helm
      ? { key: "coderhelm", name: "CoderHelm", coderhelm: true }
      : { key: `a-${row.author?.login}`, name: `@${row.author?.login}` },
    ...(row.people ?? [])
      .filter((p) => p.login !== row.author?.login)
      .map((p) => ({ key: p.login, name: isCoderHelm(p.login, p.coderhelm) ? "CoderHelm" : `@${p.login}`, coderhelm: isCoderHelm(p.login, p.coderhelm) })),
  ];
  const modifiers = row.modifiers ?? [];
  return (
    <ListRow
      rowRef={measure}
      rowProps={{
        id: rowId(row.key),
        tabIndex: tabbable ? 0 : -1,
        "aria-label": rowSentence(row, viewer),
        "aria-posinset": index + 1,
        "aria-setsize": setSize,
        "aria-current": open ? "true" : undefined,
        onFocus,
        ...({ "data-pr-key": row.key } as Record<string, string>),
      }}
      className={`outline-none focus-visible:bg-control/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fg-secondary ${open ? "bg-control/50" : ""}`}
      testId="pr-row"
      data={{ state: String(row.state), turn: String(row.turn) }}
      eyebrow={
        <>
          <StatusText look={look} />
          <span className="min-w-0 truncate">
            {row.repo}#{row.number}
          </span>
          {wait && <span className="ml-auto shrink-0 tabular-nums sm:hidden">{wait}</span>}
        </>
      }
      title={row.title || `${row.repo}#${row.number}`}
      titleText={row.title}
      href={href}
      oneLineTitle
      // The row's point: right under the title, never cut.
      summary={<span data-testid="pr-needs"><InlineCode text={row.next?.text ?? ""} /></span>}
      summaryFirst
      summaryClamp={false}
      summaryTone={look.tone === "muted" ? undefined : look.tone}
      metaOnPhone={false}
      meta={[
        helm ? (
          <span key="a" className="inline-flex flex-wrap items-center gap-1">
            <span className="shrink-0 whitespace-nowrap text-fg-secondary">CoderHelm</span>
            <Chip tone="live" title="CoderHelm is an AI agent">
              AI
            </Chip>
            {row.for && <span>for @{row.for}</span>}
          </span>
        ) : (
          <span key="a">@{row.author?.login}</span>
        ),
        row.last_action ? (
          <span key="l">
            last: {isCoderHelm(row.last_action.actor) ? "CoderHelm" : `@${row.last_action.actor}`} {row.last_action.text}
          </span>
        ) : null,
        checks ? (
          <span key="c" className={checks.failed ? "text-bad" : undefined} title={checks.required_failed?.length ? `Required failing: ${checks.required_failed.join(", ")}` : undefined}>
            {checks.failed ? "✗" : checks.running ? "○" : "✓"} {checks.passed}/{checks.total} checks
          </span>
        ) : null,
        reviews && (reviews.required > 0 || reviews.approvals > 0) ? (
          <span key="r">
            {reviews.approvals}/{Math.max(reviews.required, reviews.approvals)} approvals
          </span>
        ) : null,
        reviews?.coderhelm_verdict ? <span key="v">CoderHelm review: {reviews.coderhelm_verdict === "APPROVE" ? "passed" : reviews.coderhelm_verdict === "REQUEST_CHANGES" ? "changes asked" : "commented"}</span> : null,
        size && row.size ? (
          <span key="s" title={`+${row.size.additions} -${row.size.deletions}`}>
            {size}
          </span>
        ) : null,
        row.created_at ? (
          <span key="o">
            opened <Time iso={row.created_at} />
          </span>
        ) : null,
        ...modifiers.map((m) => (
          <span key={`m-${m}`} className={m === "stale" ? "text-warn" : undefined}>
            {m === "agent_authored" ? "agent-authored" : m}
          </span>
        )),
      ]}
      chipsOnPhone={false}
      chips={
        <>
          <span className="inline-flex items-center gap-1.5 text-xs" data-testid="pr-next">
            <span className="text-fg-muted">Next</span>
            {nextHelm && <CoderHelmAvatar />}
            <span className="font-medium text-fg">{actor}</span>
            {wait && <span className="tabular-nums text-fg-muted">{wait}</span>}
          </span>
          <AvatarGroup people={people} max={2} label="People on it" />
        </>
      }
    />
  );
}
