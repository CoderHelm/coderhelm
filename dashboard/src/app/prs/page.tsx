"use client";

import Link from "next/link";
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
import { Menu, type MenuAction } from "@/components/menu";
import { AvatarGroup, CoderHelmAvatar } from "@/components/support";
import { focusRing, linkButton, secondaryButton } from "@/components/ui";
import { usePhone } from "@/hooks/use-phone";
import { PrDetailPanel } from "./detail";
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
  TURNS,
  VIEWS,
} from "./model";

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
  const [params, setParams] = useListParams({ org: "", repo: "", turn: "", state: "", person: "", q: "", view: "", stage: "", past: "", pr: "" });
  const phone = usePhone();
  const split = useSplit();
  const [page, setPage] = useState<PrsPage | null>(null);
  const [more, setMore] = useState<PrRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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
      stage: isStage(params.stage) ? params.stage : "",
      past: params.past === "p85" || params.past === "p95" ? params.past : "",
      limit: PAGE_SIZE,
    }),
    [params.org, params.repo, params.turn, params.state, params.person, params.q, params.view, params.stage, params.past],
  );

  const gen = useRef(0);
  const load = useCallback(
    (quiet = false) => {
      const g = ++gen.current;
      if (!quiet) setLoading(true);
      return api
        .listPrs(query)
        .then((d) => {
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
          setPage(d);
          setMore([]);
          setNext(d.next ?? null);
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
    [query],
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
    if (!next) return;
    setLoadingMore(true);
    api
      .listPrs({ ...query, cursor: next })
      .then((d) => {
        setMore((m) => [...m, ...d.prs]);
        setNext(d.next ?? null);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  // The overview's filters. A backend that doesn't filter by stage yet still
  // gets the rows narrowed here, from the stage each row carries.
  const rows = useMemo(() => {
    const all = [...(page?.prs ?? []), ...more];
    return isStage(params.stage) ? all.filter((r) => !r.stage || r.stage === params.stage) : all;
  }, [page, more, params.stage]);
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

  const filtered = !!(params.turn || params.state || params.person || params.q || params.view || params.stage || params.past);
  const clear = () => setParams({ turn: "", state: "", person: "", q: "", view: "", stage: "", past: "" });
  const scopeLabel = params.repo || params.org || "every repo";
  const detailOpen = !!open;
  const overlay = detailOpen && !split;
  const problems = (page?.sources ?? []).filter((s) => s.read !== "ok");

  return (
    <Page className={detailOpen && split ? "!max-w-[96rem]" : ""}>
      <PageHeader
        title="Pull requests"
        lead="Every open pull request in your repos, people's and CoderHelm's: where each one is, who has the next move, and what it needs."
        actions={
          page?.synced_at || page?.backfill?.length ? (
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

      <Scope
        org={params.org}
        repo={params.repo}
        orgs={Object.keys(counts.org ?? {})}
        repos={Object.keys(counts.repo ?? {})}
        onPick={(org, repo) => setParams({ org, repo, pr: "" })}
      />

      <SavedViews>
        <ViewButton label="Everything" count={undefined} on={!params.view} onClick={() => setParams({ view: "" })} />
        {VIEWS.map((v) => (
          <ViewButton key={v.view} label={v.label} count={counts.views?.[v.view]} on={params.view === v.view} onClick={() => setParams({ view: v.view, turn: "" })} />
        ))}
      </SavedViews>

      <TurnStrip counts={counts.turn ?? {}} value={params.turn} onPick={(t) => setParams({ turn: params.turn === t ? "" : t, view: "" })} />

      <OverviewFilters stage={params.stage} past={params.past} onClear={(k) => setParams({ [k]: "" })} />

      <ListToolbar
        className="mt-4"
        search={{ value: params.q, onChange: (q) => setParams({ q }, { replace: true }), placeholder: "Search titles, repos, numbers, people", label: "Search pull requests" }}
        onClear={filtered ? clear : undefined}
        summary={page ? `Showing ${rows.length} of ${page.total} in ${scopeLabel}` : undefined}
      />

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
            <ListEmpty title="Pull requests arrive with CoderHelm's next update">
              This install&apos;s CoderHelm doesn&apos;t list pull requests yet. Until it updates, the{" "}
              <Link href="/reviewer" className={linkButton}>
                Reviewer
              </Link>{" "}
              shows the pull requests CoderHelm reviewed.
            </ListEmpty>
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
                  <button type="button" onClick={loadMore} disabled={loadingMore} className={`${secondaryButton} min-h-11 sm:min-h-9`}>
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

/** The filters the overview opens the list with, each one clearable. */
function OverviewFilters({ stage, past, onClear }: { stage: string; past: string; onClear: (k: "stage" | "past") => void }) {
  const chips: { k: "stage" | "past"; text: string }[] = [];
  if (isStage(stage)) chips.push({ k: "stage", text: `Stage: ${STAGE_WORDS[stage]}` });
  if (past === "p85" || past === "p95") chips.push({ k: "past", text: `Open past the ${past}` });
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

/** The scope as a trail that is also the address: All orgs, then the org, then the repo. Each step is a switcher. */
function Scope({
  org,
  repo,
  orgs,
  repos,
  onPick,
}: {
  org: string;
  repo: string;
  orgs: string[];
  repos: string[];
  onPick: (org: string, repo: string) => void;
}) {
  const repoName = repo.split("/")[1];
  const orgOf = org || repo.split("/")[0] || "";
  const orgItems: MenuAction[] = [{ label: "All orgs", onSelect: () => onPick("", "") }, ...orgs.map((o) => ({ label: o, onSelect: () => onPick(o, "") }))];
  const repoItems: MenuAction[] = [
    { label: `All repos in ${orgOf}`, onSelect: () => onPick(orgOf, "") },
    ...repos.filter((r) => r.startsWith(`${orgOf}/`)).map((r) => ({ label: r.split("/")[1], onSelect: () => onPick(orgOf, r) })),
  ];
  const sep = (
    <span aria-hidden="true" className="text-fg-muted">
      <ChevronRightIcon />
    </span>
  );
  return (
    <nav aria-label="Scope" className="mt-3 min-w-0" data-testid="prs-scope">
      <ol className="flex min-w-0 flex-wrap items-center gap-1">
        <li>
          <ScopeStep label="All orgs" current={!orgOf} menuLabel="Pick an org" items={orgItems} />
        </li>
        {orgOf && (
          <li className="flex min-w-0 items-center gap-1">
            {sep}
            <ScopeStep label={orgOf} current={!repoName} menuLabel="Pick a repo" items={repoItems} />
          </li>
        )}
        {orgOf && !repoName && repoItems.length > 1 && (
          <li className="flex min-w-0 items-center gap-1">
            {sep}
            <ScopeStep label="All repos" current={false} menuLabel="Pick a repo" items={repoItems} quiet />
          </li>
        )}
        {repoName && (
          <li className="flex min-w-0 items-center gap-1">
            {sep}
            <ScopeStep label={repoName} current menuLabel="Pick a repo" items={repoItems} />
          </li>
        )}
      </ol>
    </nav>
  );
}

/** One step of the scope trail: a button that opens the choices at that level. */
function ScopeStep({ label, current, menuLabel, items, quiet = false }: { label: string; current: boolean; menuLabel: string; items: MenuAction[]; quiet?: boolean }) {
  return (
    <Menu
      label={menuLabel}
      items={items}
      trigger={
        <button
          type="button"
          aria-current={current ? "page" : undefined}
          aria-label={`${label}: ${menuLabel.toLowerCase()}`}
          className={`inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border px-3 text-sm sm:min-h-8 ${
            current ? "border-line-emphasis bg-control font-medium text-fg-strong" : quiet ? "border-line bg-transparent text-fg-muted hover:text-fg" : "border-line-strong bg-raised text-fg-secondary hover:border-line-emphasis hover:text-fg"
          } ${focusRing}`}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
          <span aria-hidden="true" className="shrink-0 rotate-90 text-fg-muted">
            <ChevronRightIcon />
          </span>
        </button>
      }
    />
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
      {TURNS.map((t) => {
        const on = value === t.turn;
        return (
          <button
            key={t.turn}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(t.turn)}
            className={`flex min-h-11 flex-auto basis-40 items-center justify-between gap-3 rounded-lg border px-3 text-left text-sm ${
              on ? "border-fg-secondary bg-control text-fg-strong" : "border-line bg-raised/40 text-fg-secondary hover:border-line-emphasis"
            } ${focusRing}`}
          >
            <span className="flex items-center gap-2 whitespace-nowrap">
              {t.turn === "coderhelm" ? <CoderHelmAvatar /> : <ShapeIcon shape={t.turn === "done" ? "check" : t.turn === "machines" ? "bars" : "diamond"} tone={t.tone} live={false} />}
              <span data-testid="prs-turn-label">{t.label}</span>
            </span>
            <span className="tabular-nums text-fg-muted">{counts[t.turn] ?? 0}</span>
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
      description={oldest && turn !== "done" ? `Oldest wait ${oldest}` : undefined}
      actions={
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
  const look = stateLook(row.state, row.state_label);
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
      summary={<span data-testid="pr-needs">{row.next?.text}</span>}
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
