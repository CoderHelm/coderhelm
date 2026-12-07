"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type OverviewLink, type OverviewMissing, type PrsOverview, type SummaryPart, type SummaryTile } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { cardClass, Page, PageHeader, SectionHeading } from "@/components/page";
import { ListError, ShapeIcon, useListParams } from "@/components/list";
import { TONES } from "@/components/list/status";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ChevronRightIcon } from "@/components/icons";
import { focusRing, linkButton } from "@/components/ui";
import { AnyLink, BarRows, Card, fold, joinWords, NotYet, Rest, ShowAll, StatRow, Sub, Takeaway } from "./parts";
import { NotAvailable, RepoScope, scopeWords, SettingUp, useInstalledRepos, ownersOf } from "../scope";
import { EventsPanel, FailuresPanel, phoneSentences, ReviewPanel, SecurityPanel, StalePanel } from "./panels";
import { AgingChart, AgingList, AGING_LIST_UNDER, MixBar, MixLegend, QueueFlow, Sparkline, type Brushed } from "./charts";
import { TrendCharts } from "./trends";
import {
  dur,
  durLong,
  gapWords,
  healthLook,
  hrefOf,
  isExternal,
  missingFor,
  pct,
  prHref,
  type Scope,
  signed,
  stageLook,
  STAGES,
  unavailableFor,
  WINDOWS,
  when,
  dayWords,
  span,
} from "./model";

export default function OverviewGuarded() {
  return (
    <RoleGuard need="view">
      <Suspense fallback={<OverviewSkeleton />}>
        <Overview />
      </Suspense>
    </RoleGuard>
  );
}

/** How often the overview is read again while the tab is visible. */
const POLL_MS = 60_000;

function Overview() {
  const [params, setParams] = useListParams({ org: "", repo: "", window: "7d" });
  const [data, setData] = useState<PrsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notServed, setNotServed] = useState(false);
  const gen = useRef(0);
  const scope: Scope = { org: params.org || data?.scope.org || "", repo: params.repo };

  const load = useCallback(
    (quiet = false) => {
      const g = ++gen.current;
      if (!quiet) setLoading(true);
      return api
        .prsOverview({ org: params.org, repo: params.repo, window: params.window })
        .then((d) => {
          if (g !== gen.current) return;
          setData(d);
          setError(null);
          setNotServed(false);
        })
        .catch((e) => {
          if (g !== gen.current) return;
          if (e instanceof ApiError && (e.status === 404 || e.status === 405)) setNotServed(true);
          else if (!quiet) setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          if (g === gen.current) setLoading(false);
        });
    },
    [params.org, params.repo, params.window],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (notServed) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [load, notServed]);

  const header = (
    <PageHeader
      title={params.repo ? params.repo : "Pull requests"}
      lead={
        params.repo
          ? "One repo's open pull requests against its own history: where they wait, for whom, and whether that is usual here."
          : "Where your org's pull requests wait, for whom, and whether that is usual for this org."
      }
      actions={
        <Link href="/prs/overview/settings" className={linkButton} data-testid="overview-settings-link">
          Settings
        </Link>
      }
    />
  );

  if (notServed) {
    return (
      <Page testId="prs-overview">
        {header}
        <div className="mt-6">
          <NotAvailable what="The Pull requests overview" testId="overview-not-served">
            Until then, the{" "}
            <Link href="/prs" className={linkButton}>
              list
            </Link>{" "}
            shows every open pull request and whose turn it is.
          </NotAvailable>
        </div>
      </Page>
    );
  }

  return (
    <Page testId="prs-overview" className="!max-w-[90rem]">
      {header}
      <Controls data={data} params={params} onPick={(p) => setParams(p)} />
      {error && !data ? (
        <div className="mt-6">
          <ListError title="Couldn't read the overview" onRetry={() => load()} details={error} />
        </div>
      ) : loading && !data ? (
        <OverviewBody />
      ) : data && data.open === 0 && data.history.merged_90d === 0 && data.repos.every((r) => r.health === "quiet") ? (
        <div className="mt-6">
          <NoData data={data} scope={scope} />
        </div>
      ) : data ? (
        <OverviewBody data={data} scope={scope} />
      ) : null}
    </Page>
  );
}

/**
 * The overview answered with nothing in it. While CoderHelm is still reading
 * the repos it says how far; once everything is read and there is still
 * nothing, it says that instead. Never a row of zero tiles.
 */
function NoData({ data, scope }: { data: PrsOverview; scope: Scope }) {
  const installed = useInstalledRepos(data.repos.map((r) => r.repo));
  const b = data.history.backfill;
  const reading = b && !b.done ? { read: b.repos_read, total: b.repos } : data.scope.repos > 0 && data.scope.repos_read < data.scope.repos ? { read: data.scope.repos_read, total: data.scope.repos } : null;
  if (reading || !data.synced_at) return <SettingUp unit="repos" read={reading?.read} total={reading?.total} testId="overview-setting-up" />;
  return (
    <EmptyState title="No pull requests yet" testId="overview-empty">
      CoderHelm has read {scopeWords(scope, ownersOf(installed.repos).length > 1)} and hasn&apos;t seen a pull request yet. As soon as one opens, it shows here with how
      long it has waited and on whom.
    </EmptyState>
  );
}

/** Repo and window, carried in the address; and when it was read. */
function Controls({
  data,
  params,
  onPick,
}: {
  data: PrsOverview | null;
  params: { org: string; repo: string; window: string };
  onPick: (p: Partial<{ org: string; repo: string; window: string }>) => void;
}) {
  const known = (data?.repos ?? []).map((r) => r.repo);
  const installed = useInstalledRepos(known);
  const sources = (data?.sources ?? []).filter((s) => s.read !== "ok");
  return (
    <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-testid="overview-controls">
      <RepoScope size="sm" org={params.org} repo={params.repo} repos={installed.repos} loading={installed.loading} onPick={(p) => onPick(p)} />
      <Select aria-label="Window" size="sm" value={params.window || "7d"} onChange={(v) => onPick({ window: v })} options={WINDOWS} />
      <span className="text-xs text-fg-muted">vs the 8 weeks before</span>
      {data && (
        <span className="text-xs text-fg-muted sm:ml-auto" data-testid="overview-synced">
          {data.synced_at ? `Synced ${when(data.synced_at)}` : "Not synced yet"}
          {" · "}
          {data.scope.repos_read} of {data.scope.repos} repos read
        </span>
      )}
      {sources.map((s) => (
        <p key={s.name} role="status" className="w-full rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn-strong [overflow-wrap:anywhere]">
          {s.read === "held" ? "Waiting for GitHub's hourly budget" : "Couldn't read everything"}
          {s.detail ? `: ${s.detail}` : ""}. The numbers show what CoderHelm already knew.
        </p>
      ))}
    </div>
  );
}

/** A number in a sentence: links to exactly what produced it. */
function NumLink({ part, scope }: { part: Extract<SummaryPart, { n: number }>; scope: Scope }) {
  const text = part.unit === "secs" ? dur(part.n) : part.unit === "share" ? pct(part.n) : part.n.toLocaleString();
  const href = hrefOf(part.link, scope);
  const cls = `font-semibold tabular-nums text-fg-strong underline decoration-line-emphasis underline-offset-4 hover:decoration-fg-secondary rounded ${focusRing}`;
  if (!href) return <span className="font-semibold tabular-nums text-fg-strong">{text}</span>;
  if (isExternal(href))
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls} data-fact={part.fact} data-testid="summary-number">
        {text}
      </a>
    );
  return (
    <Link href={href} className={cls} data-fact={part.fact} data-testid="summary-number">
      {text}
    </Link>
  );
}

function Parts({ parts, scope }: { parts: SummaryPart[]; scope: Scope }) {
  return (
    <>
      {parts.map((p, i) => ("n" in p ? <NumLink key={i} part={p} scope={scope} /> : <span key={i}>{p.t}</span>))}
    </>
  );
}


const VERDICT = {
  healthy: { tone: "success" as const, shape: "check" as const },
  at_risk: { tone: "waiting" as const, shape: "diamond" as const },
  slipping: { tone: "danger" as const, shape: "triangle" as const },
  quiet: { tone: "muted" as const, shape: "ring" as const },
};

function tileValue(v: number | null, unit: "count" | "secs" | "share"): string {
  if (v == null) return "–";
  return unit === "secs" ? (v === 0 ? "0h" : span(v)) : unit === "share" ? pct(v) : v.toLocaleString();
}

function tileDelta(t: SummaryTile): string {
  if (t.delta_words) return t.delta_words;
  if (t.delta == null) return "";
  if (t.unit === "share") return `${signed(Math.round(t.delta * 100))} pts vs last week`;
  if (t.unit === "secs") return `${t.delta >= 0 ? "+" : "−"}${span(Math.abs(t.delta))} vs last week`;
  return `${signed(t.delta)} vs last week`;
}

/**
 * The summary block: a verdict with its printed rule, three fixed tiles
 * (Stale, Failures, Reviewed), at most five ranked items with their owner
 * and age, what changed, and the stability and CoderHelm lines that are
 * always there. Every number links to what produced it; a quiet week says
 * what was checked.
 */
function Summary({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const s = o.summary;
  const v = VERDICT[s.verdict.state as keyof typeof VERDICT] ?? VERDICT.at_risk;
  const [source, setSource] = useState(false);
  return (
    <section aria-labelledby="summary-heading" className={`${cardClass} mt-5 !p-5`} data-testid="overview-summary" data-verdict={s.verdict.state}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <SectionHeading id="summary-heading">{scope.repo || scope.org || "All orgs"}</SectionHeading>
        <p className="text-xs text-fg-muted" data-testid="summary-window">
          {dayWords(s.window.from)} to {dayWords(s.window.to)} · computed {when(s.computed_at)}
        </p>
      </div>

      <p className="mt-3 flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-1 text-base leading-relaxed text-fg sm:flex-nowrap" data-testid="summary-verdict">
        <span className={`mt-1 inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium ${TONES[v.tone].chip}`} title={s.verdict.rule} data-testid="summary-verdict-word">
          <ShapeIcon shape={v.shape} tone={v.tone} live={false} />
          {s.verdict.word}
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <Parts parts={s.verdict.parts} scope={scope} />
        </span>
      </p>

      {s.tiles.length > 0 && (
        <dl className="mt-4 grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-3" data-testid="summary-tiles">
          {s.tiles.slice(0, 3).map((t) => (
            <div key={t.fact} className="min-w-0 rounded-md border border-line bg-canvas/40 px-3 py-2" data-testid="summary-tile" data-tile={t.fact}>
              <dt className="text-xs text-fg-muted">{t.label}</dt>
              <dd className="flex flex-wrap items-baseline gap-x-2">
                <AnyLink link={t.link} scope={scope} className="rounded text-lg font-semibold text-numeric text-fg-strong underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted">
                  <span data-fact={t.fact}>{tileValue(t.value, t.unit)}</span>
                </AnyLink>
                {t.second && (
                  <AnyLink link={t.second.link} scope={scope} className="rounded text-sm tabular-nums text-fg-secondary underline decoration-line-strong underline-offset-4">
                    {tileValue(t.second.value, t.second.unit)} {t.second.label}
                  </AnyLink>
                )}
                <span className="text-xs tabular-nums text-fg-muted">{t.value == null ? gapWords(missingFor(o, `summary.tiles.${t.fact}`)) : tileDelta(t)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4">
        <h3 className="flex items-baseline justify-between text-section-title text-fg">
          Needs attention
          {s.attention.length > 0 && (
            <span className="hidden text-xs font-normal text-fg-muted sm:inline">
              <span className="inline-block w-44">owner</span>
              <span className="inline-block w-12 text-right">age</span>
            </span>
          )}
        </h3>
        {s.quiet || s.attention.length === 0 ? (
          <p className="mt-1.5 text-sm text-fg-secondary" data-testid="summary-quiet">
            {s.quiet ? <Parts parts={s.quiet.parts} scope={scope} /> : "Nothing needs you."}
          </p>
        ) : (
          <ol className="mt-1.5 space-y-1.5 sm:space-y-1" data-testid="summary-attention">
            {s.attention.slice(0, 5).map((a) => (
              <li key={`${a.rank}-${a.fact}-${a.parts.length}`} className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-1 text-sm text-fg-secondary sm:grid-cols-[1.25rem_minmax(0,1fr)_11rem_3rem]" data-testid="summary-item">
                <span className="tabular-nums text-fg-muted">{a.rank}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <Parts parts={a.parts} scope={scope} />{" "}
                  <AnyLink link={a.link} scope={scope} className="whitespace-nowrap rounded text-xs text-fg-muted underline underline-offset-2 hover:text-fg">
                    show
                  </AnyLink>
                </span>
                <span className="col-start-2 min-w-0 truncate text-xs text-fg-muted sm:col-start-auto sm:text-sm" data-testid="summary-owner" title={a.owner_note ?? undefined}>
                  {a.owner ? (a.owner_kind === "person" ? `@${a.owner}` : a.owner) : <span className="italic">{a.owner_note || "no owner yet"}</span>}
                  <span className="sm:hidden">{a.age_secs != null ? ` · ${dur(a.age_secs)}` : ""}</span>
                </span>
                <span className="hidden text-right text-sm tabular-nums text-fg-muted sm:block">{a.age_secs != null ? dur(a.age_secs) : ""}</span>
              </li>
            ))}
          </ol>
        )}
        {s.more && s.more.count > 0 && (
          <AnyLink link={s.more.link} scope={scope} className="mt-1 inline-block rounded text-xs text-fg-muted underline underline-offset-2 hover:text-fg">
            {s.more.count} more in the list
          </AnyLink>
        )}
      </div>

      <dl className="mt-4 space-y-1.5 text-sm text-fg-secondary">
        {s.changed && (
          <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-changed">
            <dt className="text-xs font-medium text-fg-muted sm:pt-0.5">What changed</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">
              <Parts parts={s.changed.parts} scope={scope} />
            </dd>
          </div>
        )}
        <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-coderhelm">
          <dt className="text-xs font-medium text-fg-muted sm:pt-0.5">CoderHelm</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            <Parts parts={s.coderhelm.parts} scope={scope} />{" "}
            <AnyLink link={s.coderhelm.link} scope={scope} className="whitespace-nowrap rounded text-xs text-fg-muted underline underline-offset-2 hover:text-fg">
              its PRs
            </AnyLink>
          </dd>
        </div>
        <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-stability">
          <dt className="text-xs font-medium text-fg-muted sm:pt-0.5">Stability</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            <Parts parts={s.stability.parts} scope={scope} />
          </dd>
        </div>
      </dl>

      <div className="mt-4 border-t border-line pt-3 text-xs text-fg-muted">
        How this is built: the numbers are computed from CoderHelm&apos;s records of every pull request, and each line is written from them.{" "}
        <button type="button" aria-expanded={source} onClick={() => setSource((x) => !x)} className={`rounded underline underline-offset-2 hover:text-fg ${focusRing}`} data-testid="summary-source-toggle">
          {source ? "Hide source" : "View source"}
        </button>
        {source && (
          <div className="mt-2 space-y-2" data-testid="summary-source">
            <p>{s.method}</p>
            <p data-testid="summary-rule">Verdict rule: {s.verdict.rule}</p>
            <table className="w-full text-left tabular-nums">
              <caption className="sr-only">Facts the summary is written from</caption>
              <thead>
                <tr className="text-fg-muted">
                  <th className="py-0.5 font-normal">Fact</th>
                  <th className="py-0.5 font-normal">Scope</th>
                  <th className="py-0.5 text-right font-normal">Value</th>
                  <th className="py-0.5 text-right font-normal">Before</th>
                  <th className="hidden py-0.5 text-right font-normal sm:table-cell">Weight</th>
                </tr>
              </thead>
              <tbody>
                {o.facts.map((f) => (
                  <tr key={`${f.id}-${f.scope}`} className="border-t border-line/70">
                    <td className="py-0.5 [overflow-wrap:anywhere]">{f.id.replace(/_/g, " ")}</td>
                    <td className="py-0.5 [overflow-wrap:anywhere]">{f.scope}</td>
                    <td className="py-0.5 text-right">{f.value}</td>
                    <td className="py-0.5 text-right">{f.prev ?? "–"}</td>
                    <td className="hidden py-0.5 text-right sm:table-cell">{f.weight.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

/** The six stages of open pull requests, then whose turn they are. */
function Strip({ o, scope, phone }: { o: PrsOverview; scope: Scope; phone?: boolean }) {
  const cells = STAGES.map((s) => o.strip.find((c) => c.stage === s.stage) ?? { stage: s.stage, label: s.label, count: 0, delta: null, spark: null, past_p85: null, link: { list: `stage=${s.stage}` } });
  return (
    <section aria-labelledby="strip-heading" className="mt-6" data-testid="overview-strip">
      <h2 id="strip-heading" className="flex items-baseline gap-2 text-sm font-semibold text-fg">
        Open now <span className="font-normal tabular-nums text-fg-muted">{o.open}</span>
        {o.drafts > 0 && <span className="text-xs font-normal text-fg-muted">and {o.drafts} drafts</span>}
      </h2>
      <ul className={`mt-2 grid min-w-0 gap-2 ${phone ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"}`}>
        {cells.map((c) => {
          const look = stageLook(c.stage);
          const href = hrefOf(c.link, scope) ?? "/prs";
          const deltaMissing = c.delta == null ? missingFor(o, `strip.${c.stage}.delta`) : undefined;
          return (
            <li key={c.stage} className="min-w-0">
              <Link
                href={href}
                className={`group block h-full min-w-0 rounded-lg border border-line bg-raised/50 px-3 py-2.5 transition-colors hover:border-line-strong hover:bg-raised ${focusRing}`}
                data-testid="strip-cell"
                data-stage={c.stage}
                aria-label={`${look.label}: ${c.count} open${c.delta != null ? `, ${signed(c.delta)} this week` : ""}${c.past_p85 ? `, ${c.past_p85} past p85` : ""}. Show them in the list.`}
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
                  <ShapeIcon shape={look.shape} tone={look.tone} live={false} />
                  <span className="truncate" title={look.label}>{look.short}</span>
                </span>
                <span className="mt-1 flex items-baseline gap-2">
                  <span className={`text-lg text-numeric ${c.count === 0 ? "font-normal text-fg-subtle" : "font-semibold text-fg-strong"}`}>{c.count}</span>
                  {c.delta != null ? (
                    <span className="text-xs tabular-nums text-fg-muted">{signed(c.delta)}</span>
                  ) : (
                    !phone && !o.history.young && <NotYet m={deltaMissing} className="truncate" />
                  )}
                </span>
                {!phone && (c.spark || c.past_p85) ? (
                  <span className="mt-1 flex min-h-4 items-center justify-between gap-2 text-xs text-fg-muted">
                    {c.spark ? <Sparkline values={c.spark} label={`${look.label}, 8 weeks`} /> : <span />}
                    {c.past_p85 ? <span className="text-warn">{c.past_p85} past p85</span> : null}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-secondary" data-testid="strip-turns">
        <span className="text-fg-muted">Whose turn:</span>
        {(
          [
            ["turn=person", "people", o.turns.person],
            ["turn=coderhelm", "CoderHelm", o.turns.coderhelm],
            ["turn=machines", "CI or queue", o.turns.machines],
            ["view=stale", "nobody", o.turns.nobody],
          ] as const
        )
          .filter(([, , n]) => n > 0)
          .map(([q, label, n]) => (
            <TurnLink key={q} scope={scope} q={q} label={label} n={n} />
          ))}
        {o.needs_decision.count > 0 && (
          <AnyLink link={o.needs_decision.link} scope={scope} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm sm:ml-auto ${TONES.attention.chip}`} testId="needs-decision">
            <ShapeIcon shape="flag" tone="attention" live={false} />
            Needs a decision {o.needs_decision.count}
            {o.needs_decision.oldest_secs != null && <span className="text-xs opacity-80">oldest {dur(o.needs_decision.oldest_secs)}</span>}
          </AnyLink>
        )}
      </p>
      <Conditions o={o} scope={scope} />
    </section>
  );
}

/** The staleness states over the same open PRs: stale (by whose turn), abandoned, zombie, drift, blocked by main. */
function Conditions({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const c = o.conditions;
  const pending: string[] = [];
  const none: string[] = [];
  const item = (label: string, n: number | null, q: string | null, extra?: string) => {
    if (n == null) {
      pending.push(label);
      return null;
    }
    if (n === 0) {
      none.push(label.replace("?", ""));
      return null;
    }
    return (
      <span key={label} className="inline-flex items-baseline gap-1">
        {label}{" "}
        {q && n > 0 ? (
          <Link href={hrefOf({ list: q }, scope) ?? "/prs"} className={`rounded tabular-nums text-fg-strong underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted ${focusRing}`}>
            {n}
          </Link>
        ) : (
          <span className={`tabular-nums ${n > 0 ? "text-fg-strong" : "text-fg-muted"}`}>{n}</span>
        )}
        {extra && n > 0 && <span className="text-xs text-fg-muted">{extra}</span>}
      </span>
    );
  };
  const items = [
    item("stale", c.stale?.count ?? null, "view=stale", c.stale ? `(reviewer ${c.stale.reviewer}, author ${c.stale.author}${c.stale.delta != null ? `, ${signed(c.stale.delta)}` : ""})` : undefined),
    item("abandoned?", c.abandoned, "view=stale&past=p95"),
    item("zombie", c.zombie, null),
    item("high drift", c.high_drift, null),
    item("blocked by main", c.blocked_by_main, "state=checks_failing"),
  ];
  return (
    <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-secondary" data-testid="strip-conditions">
      <span className="text-fg-muted">Condition:</span>
      {items}
      {none.length > 0 && <span className="text-fg-muted" data-testid="conditions-none">{`${items.some(Boolean) ? "and " : ""}nothing ${joinWords(none, "or")}`}</span>}
      {pending.length > 0 && (
        <span className="text-xs text-fg-muted" data-testid="not-yet" title={pending.map((p) => missingFor(o, `conditions.${p === "abandoned?" ? "abandoned" : p.replace(/ /g, "_")}`)?.text).filter(Boolean).join(" ")}>
          {pending.join(" and ")}: not enough history yet
        </span>
      )}
    </p>
  );
}

function TurnLink({ scope, q, label, n }: { scope: Scope; q: string; label: string; n: number }) {
  return (
    <Link href={hrefOf({ list: q }, scope) ?? "/prs"} className={`rounded underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted ${focusRing}`} data-testid="turn-link">
      {label} <span className="tabular-nums text-fg-strong">{n}</span>
    </Link>
  );
}

function Aging({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [brush, setBrush] = useState<Brushed | null>(null);
  const t = o.thresholds;
  const n = o.aging.dots.length;
  const list = n > 0 && n < AGING_LIST_UNDER;
  const bands = !t.cycle && t.external && t.bands.length > 0 && !list;
  return (
    <Card
      id="aging"
      testId="overview-aging"
      title={
        <>
          Age of open PRs <span className="font-normal tabular-nums text-fg-muted">{o.aging.total}</span>
        </>
      }
      aside={
        t.cycle ? (
          <span>
            Lines: {t.scope === "repo" && !t.inherited ? "this repo's" : "the org's"} merged PRs, 90 days{t.inherited ? " (the org's: under 30 merges here)" : ""}
          </span>
        ) : n > 0 ? (
          <span title={missingFor(o, "thresholds.cycle")?.text}>No percentile lines until PRs merge here</span>
        ) : null
      }
    >
      {bands && (
        <p className="mb-2 text-xs text-fg-muted" data-testid="aging-external">
          Dashed blue lines are external benchmarks, not this org&apos;s numbers.
        </p>
      )}
      {n === 0 ? (
        <p className="text-sm text-fg-muted">No open pull requests.</p>
      ) : list ? (
        <AgingList overview={o} scope={scope} />
      ) : (
        <AgingChart overview={o} scope={scope} onBrush={setBrush} />
      )}
      {o.aging.shown < o.aging.total && (
        <p className="mt-2 text-xs text-fg-muted">
          Showing the {o.aging.shown} oldest of {o.aging.total}.
        </p>
      )}
      {!list && n > 0 && (
        <p role="status" aria-live="polite" className="mt-2 text-sm text-fg-secondary empty:hidden" data-testid="aging-bubble">
          {brush?.sentence ?? ""}
        </p>
      )}
    </Card>
  );
}

/** On a phone the aging chart becomes the list of what is past usual, oldest first. */
function PastUsual({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const past = o.aging.dots.filter((d) => d.band === "p85" || d.band === "p95").sort((a, b) => b.age_secs - a.age_secs);
  return (
    <Card id="past" testId="overview-past-usual" title={`Past usual ${past.length}`}>
      {past.length === 0 ? (
        <p className="text-sm text-fg-muted">Nothing has been open longer than 85% of merged PRs took.</p>
      ) : (
        <ul className="divide-y divide-line">
          {past.slice(0, 3).map((d) => (
            <li key={d.key}>
              <Link href={prHref(d.key, scope)} className={`flex min-w-0 items-start gap-2 py-2 ${focusRing}`} data-testid="past-row">
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="mt-1 shrink-0">
                  {d.coderhelm ? <path d="M6 1l4.3 2.5v5L6 11 1.7 8.5v-5z" className="fill-warn-solid" /> : <circle cx="6" cy="6" r="4.5" className="fill-warn-solid" />}
                </svg>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2 text-sm text-fg">
                    <span className="truncate">
                      {d.repo.split("/")[1]}#{d.number}
                    </span>
                    <span className="shrink-0 tabular-nums text-fg-secondary">{dur(d.age_secs)}</span>
                  </span>
                  <span className="block text-xs text-fg-muted">
                    {d.state_label}
                    {d.coderhelm ? " · CoderHelm's" : ""}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {past.length > 3 && (
        <Link href={hrefOf({ list: "past=p85" }, scope) ?? "/prs"} className={`${linkButton} mt-1`}>
          Show all {past.length}
        </Link>
      )}
    </Card>
  );
}

function RepoTable({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [all, setAll] = useState(false);
  const rows = all ? o.repos : o.repos.slice(0, 8);
  const roll = healthLook(o.rollup.health);
  // What GitHub didn't return for a repo reads "Not available" in its row.
  const checks = unavailableFor(o, "checks");
  const checksGone = (repo: string) => !!checks && (checks.repos > checks.repo_names.length || checks.repo_names.includes(repo));
  // Columns with nothing in any row are left out.
  const cols = {
    stale: o.repos.some((r) => (r.stale ?? 0) > 0 || (r.abandoned ?? 0) > 0),
    firstReview: o.repos.some((r) => r.first_review != null),
    human: o.repos.some((r) => r.human_reviewed != null || (r.reviews_unavailable ?? 0) > 0),
    ci: o.repos.some((r) => r.ci_first_try != null) || !!checks,
    flags: o.repos.some((r) => repoFlags(r).length > 0),
  };
  return (
    <Card
      id="repos"
      testId="overview-repos"
      title="Repos"
      aside={
        <span className="inline-flex items-center gap-1.5">
          Org: <ShapeIcon shape={roll.shape} tone={roll.tone} live={false} /> <span className="text-fg-secondary">{roll.label}</span>
        </span>
      }
    >
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="repo-table">
          <caption className="sr-only">Repos sorted by obligations breached, then pull requests past usual, then oldest</caption>
          <thead>
            <tr className="text-xs text-fg-muted">
              <th scope="col" className="pb-2 pr-3 font-normal">Repo</th>
              <th scope="col" className="pb-2 pr-3 text-right font-normal">Open</th>
              <th scope="col" className="pb-2 pr-3 font-normal">Stages</th>
              <th scope="col" className="pb-2 pr-3 text-right font-normal" title="Open past the scope's p85 cycle time, with the change this week">Past usual</th>
              {cols.stale && (
                <th scope="col" className="pb-2 pr-3 text-right font-normal" title="Idle past the stage p85; abandoned candidates beside it">Stale</th>
              )}
              {cols.firstReview && (
                <th scope="col" className="whitespace-nowrap pb-2 pr-3 text-right font-normal" title="Time to the first human review over 8 weeks: median, and 85% within">First review p50 / p85</th>
              )}
              {cols.human && (
                <th scope="col" className="pb-2 pr-3 text-right font-normal" title="Share of merges approved by a person, 7 days; shown on 10 or more merges">Human-approved</th>
              )}
              {cols.ci && (
                <th scope="col" className="pb-2 pr-3 text-right font-normal" title="Required checks green on the first try, no rerun; shown on 10 or more PRs">CI green first try</th>
              )}
              {cols.flags && (
                <th scope="col" className="pb-2 pr-3 font-normal" title="Main red time, reverts, large PRs, security past SLA, unreviewed bypasses">Flags</th>
              )}
              <th scope="col" className="pb-2 font-normal">Health</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const h = healthLook(r.health);
              const flags = repoFlags(r);
              return (
                <tr key={r.repo} className="border-t border-line/80" data-testid="repo-row" data-health={r.health}>
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    <span className="flex min-w-0 items-center gap-2">
                      <AnyLink link={r.link} scope={scope} className="truncate rounded text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted" testId="repo-link">
                        {r.repo.split("/")[1] ?? r.repo}
                      </AnyLink>
                      <Sparkline values={r.spark} label={`${r.repo} open PRs, 8 weeks`} className="hidden 2xl:block" />
                    </span>
                  </th>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{r.open}</td>
                  <td className="py-1.5 pr-3">
                    <MixBar stages={r.stages} open={r.open} />
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                    {r.past_p85 > 0 ? (
                      <Link href={hrefOf({ list: "past=p85" }, { org: scope.org, repo: r.repo }) ?? "/prs"} className={`rounded text-warn underline decoration-warn-line underline-offset-4 ${focusRing}`}>
                        {r.past_p85}
                      </Link>
                    ) : (
                      <span className="text-fg-muted">0</span>
                    )}
                    {r.past_p85_delta != null && r.past_p85_delta !== 0 && <span className="ml-1 text-xs text-fg-muted">{signed(r.past_p85_delta)}</span>}
                  </td>
                  {cols.stale && (
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums text-fg-secondary">
                      {r.stale ?? 0}
                      {r.abandoned ? <span className="ml-1 text-xs text-fg-muted" title="Abandoned candidates">+{r.abandoned} abandoned</span> : null}
                    </td>
                  )}
                  {cols.firstReview && (
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums text-fg-secondary">{r.first_review ? `${dur(r.first_review.p50)} / ${dur(r.first_review.p85)}` : <span className="text-fg-muted">–</span>}</td>
                  )}
                  {cols.human && (
                    <td className="py-1.5 pr-3 text-right tabular-nums text-fg-secondary" title={r.human_reviewed == null ? "Fewer than 10 merges" : undefined}>
                      {r.human_reviewed != null ? pct(r.human_reviewed) : (r.reviews_unavailable ?? 0) > 0 ? <span className="text-fg-muted" data-testid="not-available" title={unavailableFor(o, "reviews")?.text}>Not available</span> : <span className="text-fg-muted">–</span>}
                    </td>
                  )}
                  {cols.ci && (
                    <td className="py-1.5 pr-3 text-right tabular-nums text-fg-secondary" title={r.ci_first_try == null ? "Fewer than 10 PRs" : undefined}>
                      {r.ci_first_try != null ? pct(r.ci_first_try) : checksGone(r.repo) ? <span className="text-fg-muted" data-testid="not-available" title={unavailableFor(o, "checks")?.text}>Not available</span> : <span className="text-fg-muted">–</span>}
                    </td>
                  )}
                  {cols.flags && (
                    <td className="max-w-[14rem] py-1.5 pr-3 text-xs text-fg-secondary" data-testid="repo-flags">
                      {flags.length ? flags.join(" · ") : <span className="text-fg-muted">none</span>}
                    </td>
                  )}
                  <td className="py-1.5" title={r.why}>
                    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${TONES[h.tone].text}`}>
                      <ShapeIcon shape={h.shape} tone={h.tone} live={false} />
                      {h.short}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {o.repos.length > 8 && (
        <button type="button" onClick={() => setAll((x) => !x)} className={`${linkButton} mt-2 text-xs`}>
          {all ? "Show fewer" : `${o.repos.length - 8} more repos`}
        </button>
      )}
      <div className="mt-3 flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <MixLegend />
        <details className="group min-w-0 text-xs text-fg-muted" data-testid="rollup-rule-details">
          <summary className={`inline-flex cursor-pointer list-none items-center gap-1 rounded hover:text-fg-secondary [&::-webkit-details-marker]:hidden ${focusRing}`}>
            <span aria-hidden="true" className="transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <ChevronRightIcon />
            </span>
            How health is decided
          </summary>
          <p className="mt-1 max-w-prose leading-relaxed" data-testid="rollup-rule">
            {o.rollup.rule}
          </p>
        </details>
      </div>
    </Card>
  );
}

/** The repo's flags in short words: main red, reverts, large PRs, security, bypasses. */
function repoFlags(r: PrsOverview["repos"][number]): string[] {
  const out: string[] = [];
  if (r.security_past_sla && r.security_past_sla.count > 0) out.push(`${r.security_past_sla.count} ${r.security_past_sla.worst} past SLA`);
  if (r.bypasses_unreviewed) out.push(`${r.bypasses_unreviewed} bypass, no review after`);
  if (r.main_red_secs) out.push(`main red ${span(r.main_red_secs)}`);
  if (r.reverts) out.push(`${r.reverts} revert${r.reverts === 1 ? "" : "s"}`);
  if (r.large_share != null && r.large_share >= 0.2) out.push(`large ${pct(r.large_share)}`);
  // The server's words win when it sends them: they name the cause.
  return (r.flags?.length ? r.flags : out).slice(0, 3);
}

/** On a phone, one line per repo. */
function RepoRows({ o, scope }: { o: PrsOverview; scope: Scope }) {
  return (
    <Card id="repos" testId="overview-repos" title="Repos">
      <ul className="divide-y divide-line">
        {o.repos.slice(0, 6).map((r) => {
          const h = healthLook(r.health);
          return (
            <li key={r.repo}>
              <AnyLink link={r.link} scope={scope} className="flex min-w-0 items-center gap-2 py-2 text-sm" testId="repo-row">
                <span className="min-w-0 flex-1 truncate text-fg">{r.repo.split("/")[1]}</span>
                <span className="tabular-nums text-fg-secondary">{r.open}</span>
                <span className="w-12 text-right text-xs tabular-nums text-warn">{r.past_p85 > 0 ? `${r.past_p85} old` : ""}</span>
                <span className={`inline-flex w-14 items-center gap-1 text-xs ${TONES[h.tone].text}`}>
                  <ShapeIcon shape={h.shape} tone={h.tone} live={false} />
                  {h.short}
                </span>
                <ChevronRightIcon />
              </AnyLink>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function CoderHelmPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const c = o.coderhelm;
  const e = c.exceptions;
  const k = fold();
  const pr = (n: number) => (n === 1 ? "pull request" : "pull requests");
  const sub = (rows: [string, ReactNode][]) => (
    <dl className="mt-1.5 space-y-0.5 border-l border-line pl-3 text-xs">
      {rows.map(([l, v]) => (
        <div key={l} className="flex justify-between gap-3">
          <dt className="text-fg-muted">{l}</dt>
          <dd className="tabular-nums text-fg-secondary">{v}</dd>
        </div>
      ))}
    </dl>
  );
  const wrote = [
    k.zero(c.author.opened, "PRs of its own") && <StatRow key="opened" label="Opened" value={c.author.opened} unit={pr(c.author.opened)} />,
    k.zero(c.author.merged, "merges") && <StatRow key="merged" label="Merged" value={c.author.merged} unit={pr(c.author.merged)} />,
    c.author.closed_unmerged > 0 && <StatRow key="closed" label="Closed without merging" value={c.author.closed_unmerged} unit={pr(c.author.closed_unmerged)} />,
    c.author.open > 0 && (
      <StatRow
        key="open"
        label="Still open"
        value={
          <Link href={hrefOf({ list: "turn=coderhelm" }, scope) ?? "/prs"} className={`rounded underline decoration-line-strong underline-offset-4 ${focusRing}`}>
            {c.author.open}
          </Link>
        }
        unit={pr(c.author.open)}
      />
    ),
    k.ready(c.author.merge_rate, "its merge rate") && (
      <StatRow key="rate" label="Share that merged" info={c.author.rule} value={pct(c.author.merge_rate!)} note={c.author.p50_merge_secs != null ? `The typical one merged in ${durLong(c.author.p50_merge_secs)}.` : undefined} />
    ),
    k.ready(c.author.waiting_on_people, "time waiting on people") && (
      <StatRow key="waiting" label="Time spent waiting on people" info="Share of the time its pull requests were open that the next move was a person's." value={pct(c.author.waiting_on_people!)} />
    ),
  ].filter(Boolean);
  const fixed = [
    k.zero(c.fixer.fixed, "fixes to people's PRs") && (
      <StatRow key="fixed" label="Fixes to people's pull requests" value={c.fixer.fixed} unit={pr(c.fixer.fixed)}>
        {sub([
          ["Merged", c.fixer.merged],
          ["Closed without merging", c.fixer.closed_unmerged],
          ["Still open", c.fixer.open],
        ])}
      </StatRow>
    ),
  ].filter(Boolean);
  const findings = c.reviewer.findings;
  const reviewed = [
    k.zero(c.reviewer.reviewed, "reviews") && <StatRow key="reviewed" label="Reviewed" value={c.reviewer.reviewed} unit={pr(c.reviewer.reviewed)} />,
    k.ready(findings, "findings") && findings && (
      <div key="findings">
        <Sub info="What CoderHelm found in its reviews, by how serious it said it was.">Findings</Sub>
        <BarRows
          rows={[
            { key: "p0", label: "Blocking", n: findings.p0, fill: "bg-bad-solid", info: "P0: the pull request should not merge until this is fixed." },
            { key: "p1", label: "High", n: findings.p1, fill: "bg-warn-solid", info: "P1: should be fixed before or soon after merging." },
            { key: "p2", label: "Other", n: findings.p2, fill: "bg-info-solid", info: "P2: smaller suggestions." },
          ]}
        />
      </div>
    ),
    k.ready(c.reviewer.verified_rate, "the verified-fixed rate") && <StatRow key="verified" label="Findings verified fixed" info="Share of its findings where CoderHelm checked the later code and the problem was gone." value={pct(c.reviewer.verified_rate!)} />,
    c.reviewer.p50_first_look_secs != null && <StatRow key="look" label="Typical time to a first look" value={durLong(c.reviewer.p50_first_look_secs)} />,
  ].filter(Boolean);
  const exceptions = [
    e.needs_decision > 0 && (
      <StatRow
        key="decide"
        label="Waiting on a decision"
        value={
          <AnyLink link={o.needs_decision.link} scope={scope} className="rounded underline decoration-line-strong underline-offset-4">
            {e.needs_decision}
          </AnyLink>
        }
        unit={pr(e.needs_decision)}
        note={e.oldest_secs != null ? `The oldest has waited ${durLong(e.oldest_secs)}.` : undefined}
      />
    ),
    k.ready(e.reworked, "rework") && e.reworked && (
      <StatRow key="rework" label="Merged then reworked" info="Merged pull requests that needed follow-up changes soon after." value={`${e.reworked.coderhelm} of ${e.reworked.coderhelm_merged}`} unit="CoderHelm's">
        {sub([["People's", `${e.reworked.people} of ${e.reworked.people_merged}`]])}
      </StatRow>
    ),
    e.merges && (
      <StatRow key="merges" label="How its pull requests merged" info="On approval means a person approved first. On its own means CoderHelm merged under the authority you gave it. Exempt merges skipped a rule you set.">
        {sub([
          ["On approval", e.merges.on_approval],
          ["On its own", e.merges.own_authority],
          ...(e.merges.exempt ? ([["Exempt", e.merges.exempt]] as [string, ReactNode][]) : []),
        ])}
      </StatRow>
    ),
    k.ready(e.cost_per_merged, "cost per merged PR") && <StatRow key="cost" label="Cost per merged pull request" value={`$${e.cost_per_merged!.toFixed(2)}`} />,
  ].filter(Boolean);
  const runs = c.runs;
  k.ready(runs, "run outcomes");
  const runParts = runs
    ? ([
        ["First-try green", runs.first_try, "bg-good-solid"],
        ["Green after fixes", runs.after_fixes, "bg-good-solid"],
        ["Green only on a rerun", runs.rerun_only, "bg-warn-solid", "Flaky, not fixed."],
        ["Gave up", runs.gave_up, "bg-bad-solid"],
        ["Blocked", runs.blocked, "bg-severe-solid"],
        ["Stopped by a person", runs.stopped, "bg-neutral-solid"],
      ] as [string, number, string, string?][]).filter(([, n]) => n > 0)
    : [];
  const cols = [
    ["Wrote", wrote, "ch-author"],
    ["Fixed", fixed, "ch-fixer"],
    ["Reviewed", reviewed, "ch-reviewer"],
    ["Exceptions", exceptions, "ch-exceptions"],
  ].filter(([, items]) => (items as unknown[]).length > 0) as [string, ReactNode[], string][];
  const days = Number.parseInt(o.scope.window, 10) || 7;
  const takeaway =
    c.author.opened > 0 || c.author.merged > 0
      ? `In the last ${days} days CoderHelm opened ${c.author.opened} ${pr(c.author.opened)} and merged ${c.author.merged}${c.reviewer.reviewed > 0 ? `, and reviewed ${c.reviewer.reviewed}` : ""}.`
      : c.reviewer.reviewed > 0
        ? `In the last ${days} days CoderHelm reviewed ${c.reviewer.reviewed} ${pr(c.reviewer.reviewed)}.`
        : null;
  return (
    <Card id="coderhelm" testId="overview-coderhelm" title={`CoderHelm, ${o.scope.window.replace("d", " days")}`} aside={cols.length ? "One slice of the same numbers; outcomes, no line counts" : undefined}>
      {takeaway && <Takeaway>{takeaway}</Takeaway>}
      {cols.length > 0 && (
        <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {cols.map(([title, items, testId]) => (
            <div key={title} className="min-w-0 space-y-3" data-testid={testId}>
              <h3 className="border-b border-line pb-1 text-xs font-medium text-fg-secondary">{title}</h3>
              {items}
            </div>
          ))}
        </div>
      )}
      {runParts.length > 0 && (
        <div className="mt-5 border-t border-line pt-4" data-testid="ch-runs">
          <Sub info="Every run ends in exactly one of these states.">How its runs ended</Sub>
          <BarRows rows={runParts.map(([label, n, fill, info]) => ({ key: label, label, n, fill, info }))} />
          {runs && runs.reasons.length > 0 && (
            <div className="mt-3">
              <Sub>Reasons runs stopped</Sub>
              <ShowAll
                items={runs.reasons}
                render={(r) => (
                  <span className="flex justify-between gap-3 text-xs">
                    <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]">{r.reason}</span>
                    <span className="shrink-0 tabular-nums text-fg-strong">{r.count}</span>
                  </span>
                )}
              />
            </div>
          )}
        </div>
      )}
      <div className={cols.length || runParts.length ? "mt-3" : ""}>
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
      </div>
    </Card>
  );
}

/** A collapsed section on a phone: one sentence, tap to open the panel. */
function PhoneFold({ sentence, children, testId }: { sentence: ReactNode; children: ReactNode; testId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-line bg-raised/50 px-3 py-3 text-left text-sm text-fg-secondary ${focusRing}`} data-testid={testId}>
        <span className="min-w-0">{sentence}</span>
        <span aria-hidden="true" className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

/**
 * The two trends, from history: open PRs by stage per day over 12 weeks,
 * and every merged PR's cycle time over 90 days. Shown for the org and for
 * one repo; each says plainly when there is nothing to draw.
 */
function Trends({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const t = o.trends;
  // A trend needs a week of open days, or one merge, to say anything.
  const flow = t?.flow && t.flow.filter((d) => d.total > 0).length >= 7 ? t.flow : null;
  const merged = t?.merged ?? [];
  if (!t || (!flow && merged.length === 0)) return null;
  return (
    <TrendCharts
      flow={flow}
      splitFrom={t.split_from}
      merged={merged}
      lines={o.thresholds.cycle}
      flowWeeks={Math.round((t.flow_days || 84) / 7)}
      cycleDays={t.cycle_days || 90}
      scope={scope}
      header={(h) => (
        <Card id={h.id} testId={h.testId} title={h.title} aside={h.aside}>
          {h.children}
        </Card>
      )}
    />
  );
}

/**
 * Two columns whose bottoms meet: each panel goes to the shorter column,
 * tallest first, by its measured height (one column below lg:).
 */
function Balanced({ items, testId }: { items: [string, ReactNode][]; testId: string }) {
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const [cols, setCols] = useState<[string[], string[]] | null>(null);
  const keys = items.map(([k]) => k).join(",");
  const placed = cols ? `${cols[0].join(",")}|${cols[1].join(",")}` : "";
  useEffect(() => {
    const place = () => {
      const h = items.map(([k]) => [k, refs.current[k]?.getBoundingClientRect().height ?? 0] as const);
      const left: string[] = [];
      const right: string[] = [];
      let [a, b] = [0, 0];
      for (const [k, v] of [...h].sort((x, y) => y[1] - x[1])) {
        if (a <= b) {
          left.push(k);
          a += v;
        } else {
          right.push(k);
          b += v;
        }
      }
      // Keep the page's reading order inside each column.
      const order = items.map(([k]) => k);
      const byOrder = (x: string, y: string) => order.indexOf(x) - order.indexOf(y);
      const next: [string[], string[]] = [left.sort(byOrder), right.sort(byOrder)];
      // Only a different placement re-renders, so measuring never loops.
      if (`${next[0].join(",")}|${next[1].join(",")}` !== placed) setCols(next);
    };
    place();
    // The boxes move into column wrappers on placement and mount anew:
    // observe the live ones, again after every placement.
    const ro = new ResizeObserver(() => place());
    for (const k of keys.split(",")) {
      const el = refs.current[k];
      if (el?.isConnected) ro.observe(el);
    }
    return () => ro.disconnect();
  }, [keys, placed]); // eslint-disable-line react-hooks/exhaustive-deps
  const node = (k: string) => items.find(([x]) => x === k)?.[1];
  const box = (k: string) => (
    <div key={k} ref={(el) => void (refs.current[k] = el)} className="min-w-0">
      {node(k)}
    </div>
  );
  return (
    <div className="mt-4 grid min-w-0 items-start gap-4 lg:grid-cols-2" data-testid={testId}>
      {cols ? (
        <>
          <div className="grid min-w-0 gap-4">{cols[0].map(box)}</div>
          <div className="grid min-w-0 gap-4">{cols[1].map(box)}</div>
        </>
      ) : (
        items.map(([k]) => box(k))
      )}
    </div>
  );
}

function HistoryNote({ o }: { o: PrsOverview }) {
  const b = o.history.backfill;
  if (b && !b.done) {
    return (
      <p role="status" className="mt-4 rounded-lg border border-line bg-raised/40 px-3 py-2 text-sm text-fg-secondary" data-testid="history-backfill">
        Reading the last {b.days} days of merged and closed pull requests from GitHub, every author&apos;s: {b.repos_read} of {b.repos} repos read
        {b.held ? ", waiting for GitHub's hourly budget" : ""}. Numbers that need that history say &quot;not enough history yet&quot; until it finishes.
      </p>
    );
  }
  if (!o.history.young && !o.thresholds.inherited) return null;
  return (
    <p className="mt-4 rounded-lg border border-line bg-raised/40 px-3 py-2 text-sm text-fg-secondary" data-testid="history-note">
      {o.history.young
        ? o.history.weeks === 0
          ? "CoderHelm is new here, so there is no pull request history yet. Week-over-week changes, percentile lines, failures (CI first-try rate, flaky checks, main red time, reverts) and review health (coverage, wait for a first review, quick approvals) fill in as pull requests merge."
          : `CoderHelm has ${o.history.weeks === 1 ? "1 week" : `${o.history.weeks} weeks`} of pull request history here. Week-over-week changes and 8-week ranges need ${o.thresholds.min_weeks}; until then they say "not enough history yet".`
        : `This repo has fewer than ${o.thresholds.min_merged} merges in 90 days, so its thresholds are the org's.`}
    </p>
  );
}

function OverviewBody({ data, scope }: { data?: PrsOverview; scope?: Scope }) {
  if (!data || !scope) return <OverviewSkeletonBody />;
  const o = data;
  const ph = phoneSentences(o);
  // Nothing has merged yet: failures and review health have nothing to say.
  const noHistory = o.history.merged_90d === 0;
  // A handful of open PRs: their ages are a short list, the width of the page.
  const few = o.aging.dots.length < AGING_LIST_UNDER;
  return (
    <>
      <Summary o={o} scope={scope} />
      <HistoryNote o={o} />
      {/* Wide: strip, aging beside repos, the five panels, then CoderHelm. */}
      <div className="hidden sm:block">
        <Strip o={o} scope={scope} />
        <div className="mt-6">
          <RepoTable o={o} scope={scope} />
        </div>
        <Trends o={o} scope={scope} />
        <div className="mt-4">
          <Aging o={o} scope={scope} />
        </div>
        {/* The panels flow in balanced columns, so a short one leaves no gap. */}
        <Balanced
          testId="overview-panels"
          items={[
            ["stale", <StalePanel key="stale" o={o} scope={scope} />],
            ...(noHistory
              ? []
              : ([
                  ["failures", <FailuresPanel key="failures" o={o} scope={scope} />],
                  ["review", <ReviewPanel key="review" o={o} scope={scope} />],
                ] as [string, ReactNode][])),
            ["security", <SecurityPanel key="security" o={o} scope={scope} />],
          ]}
        />
        <div className="mt-4">
          <EventsPanel o={o} scope={scope} />
        </div>
        <div className="mt-4">
          <CoderHelmPanel o={o} scope={scope} />
        </div>
      </div>
      {/* Phone: priority order; each panel one sentence that opens it. */}
      <div className="mt-4 space-y-4 sm:hidden" data-testid="overview-phone">
        <Strip o={o} scope={scope} phone />
        {few ? (
          o.aging.dots.length > 0 && (
            <Card id="aging-phone" testId="overview-aging-phone" title={`Open PRs by age ${o.aging.dots.length}`}>
              <AgingList overview={o} scope={scope} />
            </Card>
          )
        ) : (
          <PastUsual o={o} scope={scope} />
        )}
        <Trends o={o} scope={scope} />
        <div className="space-y-2">
          <PhoneFold testId="phone-stale" sentence={ph.stale}>
            <StalePanel o={o} scope={scope} />
          </PhoneFold>
          {!noHistory && (
            <>
              <PhoneFold testId="phone-failures" sentence={ph.failures}>
                <FailuresPanel o={o} scope={scope} />
              </PhoneFold>
              <PhoneFold testId="phone-review" sentence={ph.review}>
                <ReviewPanel o={o} scope={scope} />
              </PhoneFold>
            </>
          )}
          <PhoneFold testId="phone-security" sentence={ph.security}>
            <SecurityPanel o={o} scope={scope} />
          </PhoneFold>
          <PhoneFold testId="phone-events" sentence={ph.events}>
            <EventsPanel o={o} scope={scope} />
          </PhoneFold>
          <PhoneFold
            testId="phone-coderhelm"
            sentence={
              <>
                CoderHelm: {o.coderhelm.author.opened} opened, {o.coderhelm.author.merged} merged
                {o.coderhelm.runs && o.coderhelm.runs.gave_up + o.coderhelm.runs.blocked > 0 ? `, ${o.coderhelm.runs.gave_up + o.coderhelm.runs.blocked} runs stopped short` : ""}
              </>
            }
          >
            <CoderHelmPanel o={o} scope={scope} />
          </PhoneFold>
        </div>
        <RepoRows o={o} scope={scope} />
      </div>
      <p className="mt-6 text-xs text-fg-muted">
        Every number covers every pull request in the installed repos: people&apos;s, CoderHelm&apos;s and other bots&apos;. Ages and durations start when a PR is ready for review. Human review leaves out the author, CoderHelm and other
        bots. No rate is shown on fewer than 10 events. Thresholds are percentiles of this {scope.repo ? "repo's" : "org's"} own history; security deadlines are the org&apos;s SLA.
      </p>
    </>
  );
}

function OverviewSkeletonBody() {
  return (
    <div aria-busy="true" aria-label="Reading the overview" data-testid="overview-loading">
      <Skeleton className="mt-5 h-48 w-full" />
      <div className="mt-6 grid grid-cols-2 gap-2 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <Page>
      <PageHeader title="Pull requests" />
      <OverviewSkeletonBody />
    </Page>
  );
}
