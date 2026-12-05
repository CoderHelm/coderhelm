"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type OverviewLink, type OverviewMissing, type PrsOverview, type SummaryPart } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { cardClass, Page, PageHeader } from "@/components/page";
import { ListError, ShapeIcon, Time, useListParams } from "@/components/list";
import { TONES } from "@/components/list/status";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ChevronRightIcon } from "@/components/icons";
import { focusRing, linkButton } from "@/components/ui";
import { AgingChart, CycleScatter, MixBar, MixLegend, QueueFlow, Sparkline, StageFlow, type Brushed } from "./charts";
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
  WINDOWS,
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
    />
  );

  if (notServed) {
    return (
      <Page testId="prs-overview">
        {header}
        <div className="mt-6">
          <EmptyState title="The overview arrives with CoderHelm's next update" testId="overview-not-served">
            This install&apos;s CoderHelm doesn&apos;t summarize pull requests yet. Until it updates, the{" "}
            <Link href="/prs" className={linkButton}>
              list
            </Link>{" "}
            shows every open pull request and whose turn it is.
          </EmptyState>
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
          <EmptyState title="No pull requests yet" testId="overview-empty">
            CoderHelm hasn&apos;t seen a pull request in {scope.repo || scope.org || "your repos"} yet. As soon as one opens, it shows here with how long it has waited and on whom.
          </EmptyState>
        </div>
      ) : data ? (
        <OverviewBody data={data} scope={scope} />
      ) : null}
    </Page>
  );
}

/** Org, repo and window, carried in the address; and when it was read. */
function Controls({
  data,
  params,
  onPick,
}: {
  data: PrsOverview | null;
  params: { org: string; repo: string; window: string };
  onPick: (p: Partial<{ org: string; repo: string; window: string }>) => void;
}) {
  const orgs = data?.scope.orgs ?? (data?.scope.org ? [data.scope.org] : []);
  const org = params.org || data?.scope.org || "";
  const repos = (data?.repos ?? []).map((r) => r.repo);
  const sources = (data?.sources ?? []).filter((s) => s.read !== "ok");
  return (
    <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-testid="overview-controls">
      {orgs.length > 1 && (
        <Select
          aria-label="Org"
          size="sm"
          value={org}
          onChange={(v) => onPick({ org: v, repo: "" })}
          options={orgs.map((o) => ({ value: o, label: `Org: ${o}` }))}
        />
      )}
      <Select
        aria-label="Repo"
        size="sm"
        value={params.repo || "__all"}
        onChange={(v) => onPick({ repo: v === "__all" ? "" : v, org })}
        options={[
          { value: "__all", label: `Repos: all ${data?.scope.repos ?? ""}`.trim() },
          ...(params.repo && !repos.includes(params.repo) ? [params.repo] : repos).map((r) => ({ value: r, label: r })),
        ]}
      />
      <Select aria-label="Window" size="sm" value={params.window || "7d"} onChange={(v) => onPick({ window: v })} options={WINDOWS} />
      <span className="text-xs text-zinc-400">vs the 8 weeks before</span>
      {data && (
        <span className="text-xs text-zinc-400 sm:ml-auto" data-testid="overview-synced">
          {data.synced_at ? (
            <>
              Synced <Time iso={data.synced_at} />
            </>
          ) : (
            "Not synced yet"
          )}
          {" · "}
          {data.scope.repos_read} of {data.scope.repos} repos read
        </span>
      )}
      {sources.map((s) => (
        <p key={s.name} role="status" className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200 [overflow-wrap:anywhere]">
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
  const cls = `font-semibold tabular-nums text-zinc-50 underline decoration-zinc-600 underline-offset-4 hover:decoration-zinc-200 rounded ${focusRing}`;
  if (!href) return <span className="font-semibold tabular-nums text-zinc-50">{text}</span>;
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

function AnyLink({ link, scope, children, className = "", testId }: { link: OverviewLink | null | undefined; scope: Scope; children: ReactNode; className?: string; testId?: string }) {
  const href = hrefOf(link, scope);
  if (!href) return <span className={className}>{children}</span>;
  if (isExternal(href))
    return (
      <a href={href} target="_blank" rel="noreferrer" className={`${className} ${focusRing}`} data-testid={testId}>
        {children}
      </a>
    );
  return (
    <Link href={href} className={`${className} ${focusRing}`} data-testid={testId}>
      {children}
    </Link>
  );
}

const VERDICT = {
  ok: { tone: "success" as const, shape: "check" as const },
  at_risk: { tone: "waiting" as const, shape: "diamond" as const },
  slipping: { tone: "danger" as const, shape: "triangle" as const },
};

/** "Mon 1 Dec to Sun 7 Dec". */
function windowRange(from: string, to: string): string {
  const f = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(from)} to ${f(to)}`;
}

/**
 * The summary block: a verdict, at most three numbers with their change, at
 * most five ranked items with their owner and age, what changed, and the
 * stability and CoderHelm lines that are always there. Every number links to
 * what produced it; a quiet week says what was checked.
 */
function Summary({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const s = o.summary;
  const v = VERDICT[s.verdict.state] ?? VERDICT.at_risk;
  const [source, setSource] = useState(false);
  return (
    <section aria-labelledby="summary-heading" className={`${cardClass} mt-5 !p-5`} data-testid="overview-summary" data-verdict={s.verdict.state}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="summary-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
          {scope.repo || scope.org || "All orgs"}
        </h2>
        <p className="text-xs text-zinc-400" data-testid="summary-window">
          {windowRange(s.window.from, s.window.to)} · as of <Time iso={s.computed_at} />
        </p>
      </div>

      <p className="mt-3 flex min-w-0 items-start gap-2.5 text-base leading-relaxed text-zinc-100 sm:text-lg" data-testid="summary-verdict">
        <span className={`mt-1 inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium ${TONES[v.tone].chip}`}>
          <ShapeIcon shape={v.shape} tone={v.tone} live={false} />
          {s.verdict.word}
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <Parts parts={s.verdict.parts} scope={scope} />
        </span>
      </p>

      {s.tiles.length > 0 && (
        <dl className="mt-4 grid min-w-0 grid-cols-3 gap-2" data-testid="summary-tiles">
          {s.tiles.slice(0, 3).map((t) => (
            <AnyLink key={t.fact} link={t.link} scope={scope} className="group block min-w-0 rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-2 hover:border-zinc-700" testId="summary-tile">
              <dt className="text-xs text-zinc-400">{t.label}</dt>
              <dd className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-lg font-semibold tabular-nums text-zinc-50 sm:text-xl" data-fact={t.fact}>
                  {t.unit === "secs" ? dur(t.value) : t.unit === "share" ? pct(t.value) : t.value.toLocaleString()}
                </span>
                <span className="text-xs tabular-nums text-zinc-400">
                  {t.delta == null ? "no comparison yet" : t.unit === "secs" ? `${t.delta >= 0 ? "+" : "−"}${dur(Math.abs(t.delta))} vs before` : t.unit === "share" ? `${signed(Math.round(t.delta * 100))} pts vs before` : `${signed(t.delta)} vs before`}
                </span>
              </dd>
            </AnyLink>
          ))}
        </dl>
      )}

      <div className="mt-4">
        <h3 className="flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-zinc-400">
          Needs attention
          {s.attention.length > 0 && (
            <span className="hidden font-normal normal-case tracking-normal sm:inline">
              <span className="inline-block w-28">owner</span>
              <span className="inline-block w-12 text-right">age</span>
            </span>
          )}
        </h3>
        {s.quiet || s.attention.length === 0 ? (
          <p className="mt-1.5 text-sm text-zinc-300" data-testid="summary-quiet">
            {s.quiet ? <Parts parts={s.quiet.parts} scope={scope} /> : "Nothing needs you."}
          </p>
        ) : (
          <ol className="mt-1.5 space-y-1" data-testid="summary-attention">
            {s.attention.slice(0, 5).map((a) => (
              <li key={`${a.rank}-${a.fact}`} className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-1 text-sm text-zinc-200 sm:grid-cols-[1.25rem_minmax(0,1fr)_7rem_3rem]" data-testid="summary-item">
                <span className="tabular-nums text-zinc-400">{a.rank}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <Parts parts={a.parts} scope={scope} />{" "}
                  <AnyLink link={a.link} scope={scope} className="whitespace-nowrap rounded text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-100">
                    show
                  </AnyLink>
                </span>
                <span className="col-start-2 truncate text-xs text-zinc-400 sm:col-start-auto sm:text-sm" data-testid="summary-owner">
                  {a.owner ? `@${a.owner}` : "–"}
                  <span className="sm:hidden">{a.age_secs != null ? ` · ${dur(a.age_secs)}` : ""}</span>
                </span>
                <span className="hidden text-right text-sm tabular-nums text-zinc-400 sm:block">{a.age_secs != null ? dur(a.age_secs) : "–"}</span>
              </li>
            ))}
          </ol>
        )}
        {s.more && s.more.count > 0 && (
          <AnyLink link={s.more.link} scope={scope} className="mt-1 inline-block rounded text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-100">
            {s.more.count} more in the list
          </AnyLink>
        )}
      </div>

      <dl className="mt-4 space-y-1.5 text-sm text-zinc-300">
        {s.changed && (
          <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-changed">
            <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-400 sm:pt-0.5">What changed</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">
              <Parts parts={s.changed.parts} scope={scope} />
            </dd>
          </div>
        )}
        <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-stability">
          <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-400 sm:pt-0.5">Stability</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            <Parts parts={s.stability.parts} scope={scope} />
          </dd>
        </div>
        <div className="grid min-w-0 gap-x-3 sm:grid-cols-[7.5rem_minmax(0,1fr)]" data-testid="summary-coderhelm">
          <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-400 sm:pt-0.5">CoderHelm</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            <Parts parts={s.coderhelm.parts} scope={scope} />{" "}
            <AnyLink link={s.coderhelm.link} scope={scope} className="whitespace-nowrap rounded text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-100">
              its PRs
            </AnyLink>
          </dd>
        </div>
      </dl>

      <div className="mt-4 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
        How this is built: the numbers are computed from CoderHelm&apos;s pull request records, and each line is written from them.{" "}
        <button type="button" aria-expanded={source} onClick={() => setSource((x) => !x)} className={`rounded underline underline-offset-2 hover:text-zinc-100 ${focusRing}`} data-testid="summary-source-toggle">
          {source ? "Hide source" : "View source"}
        </button>
        {source && (
          <div className="mt-2 space-y-2" data-testid="summary-source">
            <p>{s.method}</p>
            <table className="w-full text-left tabular-nums">
              <caption className="sr-only">Facts the summary is written from</caption>
              <thead>
                <tr className="text-zinc-400">
                  <th className="py-0.5 font-normal">Fact</th>
                  <th className="py-0.5 font-normal">Scope</th>
                  <th className="py-0.5 text-right font-normal">Value</th>
                  <th className="py-0.5 text-right font-normal">Before</th>
                  <th className="hidden py-0.5 text-right font-normal sm:table-cell">Weight</th>
                </tr>
              </thead>
              <tbody>
                {o.facts.map((f) => (
                  <tr key={`${f.id}-${f.scope}`} className="border-t border-zinc-800/70">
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

/** "Not enough history yet", with the reason the backend gave. */
function NotYet({ m, className = "" }: { m: OverviewMissing | undefined; className?: string }) {
  return (
    <span className={`text-xs text-zinc-400 ${className}`} title={m?.text} data-testid="not-yet">
      {gapWords(m)}
    </span>
  );
}

/** The six stages of open pull requests, then whose turn they are. */
function Strip({ o, scope, phone }: { o: PrsOverview; scope: Scope; phone?: boolean }) {
  const cells = STAGES.map((s) => o.strip.find((c) => c.stage === s.stage) ?? { stage: s.stage, label: s.label, count: 0, delta: null, spark: null, past_p85: null, link: { list: `stage=${s.stage}` } });
  return (
    <section aria-labelledby="strip-heading" className="mt-6" data-testid="overview-strip">
      <h2 id="strip-heading" className="flex items-baseline gap-2 text-sm font-semibold text-zinc-100">
        Open now <span className="font-normal tabular-nums text-zinc-400">{o.open}</span>
        {o.drafts > 0 && <span className="text-xs font-normal text-zinc-400">and {o.drafts} drafts</span>}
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
                className={`group block h-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 transition-colors hover:border-zinc-700 hover:bg-zinc-900 ${focusRing}`}
                data-testid="strip-cell"
                data-stage={c.stage}
                aria-label={`${look.label}: ${c.count} open${c.delta != null ? `, ${signed(c.delta)} this week` : ""}${c.past_p85 ? `, ${c.past_p85} past p85` : ""}. Show them in the list.`}
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-400">
                  <ShapeIcon shape={look.shape} tone={look.tone} live={false} />
                  <span className="truncate">{phone ? look.short : look.label}</span>
                </span>
                <span className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold tabular-nums text-zinc-50">{c.count}</span>
                  {c.delta != null ? (
                    <span className="text-xs tabular-nums text-zinc-400">{signed(c.delta)}</span>
                  ) : (
                    !phone && <NotYet m={deltaMissing} className="truncate" />
                  )}
                </span>
                {!phone && (
                  <span className="mt-1 flex min-h-4 items-center justify-between gap-2 text-xs text-zinc-400">
                    {c.spark ? <Sparkline values={c.spark} label={`${look.label}, 8 weeks`} /> : <span />}
                    {c.past_p85 ? <span className="text-amber-300">{c.past_p85} past p85</span> : null}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-300" data-testid="strip-turns">
        <span className="text-zinc-400">Whose turn:</span>
        <TurnLink scope={scope} q="turn=person" label="people" n={o.turns.person} />
        <TurnLink scope={scope} q="turn=coderhelm" label="CoderHelm" n={o.turns.coderhelm} />
        <TurnLink scope={scope} q="turn=machines" label="CI or queue" n={o.turns.machines} />
        <TurnLink scope={scope} q="view=stale" label="nobody" n={o.turns.nobody} />
        {o.needs_decision.count > 0 && (
          <AnyLink link={o.needs_decision.link} scope={scope} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm sm:ml-auto ${TONES.attention.chip}`} testId="needs-decision">
            <ShapeIcon shape="flag" tone="attention" live={false} />
            Needs a decision {o.needs_decision.count}
            {o.needs_decision.oldest_secs != null && <span className="text-xs opacity-80">oldest {dur(o.needs_decision.oldest_secs)}</span>}
          </AnyLink>
        )}
      </p>
    </section>
  );
}

function TurnLink({ scope, q, label, n }: { scope: Scope; q: string; label: string; n: number }) {
  return (
    <Link href={hrefOf({ list: q }, scope) ?? "/prs"} className={`rounded underline decoration-zinc-700 underline-offset-4 hover:decoration-zinc-300 ${focusRing}`} data-testid="turn-link">
      {label} <span className="tabular-nums text-zinc-50">{n}</span>
    </Link>
  );
}

function Card({ title, aside, children, testId, id }: { title: ReactNode; aside?: ReactNode; children: ReactNode; testId?: string; id: string }) {
  return (
    <section aria-labelledby={`${id}-h`} className={`${cardClass} min-w-0`} data-testid={testId}>
      <div className="mb-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`${id}-h`} className="text-sm font-semibold text-zinc-100">
          {title}
        </h2>
        {aside && <div className="min-w-0 text-xs text-zinc-400">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

function Aging({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [brush, setBrush] = useState<Brushed | null>(null);
  const t = o.thresholds;
  return (
    <Card
      id="aging"
      testId="overview-aging"
      title="Age of open PRs"
      aside={
        t.cycle ? (
          <span>
            Lines: {t.scope === "repo" && !t.inherited ? "this repo's" : "the org's"} merged PRs, 90 days{t.inherited ? " (this repo has under 30 merges, so the org's)" : ""}
          </span>
        ) : (
          <NotYet m={missingFor(o, "thresholds.cycle")} />
        )
      }
    >
      {t.external && (
        <p className="mb-2 text-xs text-zinc-400" data-testid="aging-external">
          {o.history.weeks < t.min_weeks ? `${o.history.weeks} of ${t.min_weeks} weeks of history: ` : ""}the shaded bands are external benchmarks, labeled as such, not this org&apos;s numbers.
        </p>
      )}
      {o.aging.dots.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-400">No open pull requests.</p>
      ) : (
        <AgingChart overview={o} scope={scope} onBrush={setBrush} />
      )}
      {o.aging.shown < o.aging.total && (
        <p className="mt-1 text-xs text-zinc-400">
          Showing the {o.aging.shown} oldest of {o.aging.total}.
        </p>
      )}
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm text-zinc-200" data-testid="aging-bubble">
        {brush?.sentence ?? ""}
      </p>
    </Card>
  );
}

/** On a phone the aging chart becomes the list of what is past usual, oldest first. */
function PastUsual({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const past = o.aging.dots.filter((d) => d.band === "p85" || d.band === "p95").sort((a, b) => b.age_secs - a.age_secs);
  return (
    <Card id="past" testId="overview-past-usual" title={`Past usual ${past.length}`}>
      {past.length === 0 ? (
        <p className="text-sm text-zinc-400">Nothing has been open longer than 85% of merged PRs took.</p>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {past.slice(0, 3).map((d) => (
            <li key={d.key}>
              <Link href={prHref(d.key, scope)} className={`flex min-w-0 items-start gap-2 py-2 ${focusRing}`} data-testid="past-row">
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="mt-1 shrink-0">
                  {d.coderhelm ? <path d="M6 1l4.3 2.5v5L6 11 1.7 8.5v-5z" className="fill-amber-400" /> : <circle cx="6" cy="6" r="4.5" className="fill-amber-400" />}
                </svg>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2 text-sm text-zinc-100">
                    <span className="truncate">
                      {d.repo.split("/")[1]}#{d.number}
                    </span>
                    <span className="shrink-0 tabular-nums text-zinc-300">{dur(d.age_secs)}</span>
                  </span>
                  <span className="block text-xs text-zinc-400">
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
  return (
    <Card
      id="repos"
      testId="overview-repos"
      title="Repos"
      aside={
        <span className="inline-flex items-center gap-1.5">
          Org: <ShapeIcon shape={roll.shape} tone={roll.tone} live={false} /> <span className="text-zinc-200">{roll.label}</span>
        </span>
      }
    >
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <caption className="sr-only">Repos sorted by pull requests past p85, then by oldest</caption>
          <thead>
            <tr className="text-xs text-zinc-400">
              <th scope="col" className="pb-2 pr-2 font-normal">Repo</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal">Open</th>
              <th scope="col" className="pb-2 pr-2 font-normal">Mix</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal">Past p85</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal" title="Time to first human review, p50 / p85 over 8 weeks">1st review</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal" title="Arrivals / merges in the window">In / out</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal">Oldest</th>
              <th scope="col" className="pb-2 pr-2 text-right font-normal" title="Reverted or fixed by a later PR within 14 days (a proxy)">Rework</th>
              <th scope="col" className="pb-2 font-normal">Health</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const h = healthLook(r.health);
              return (
                <tr key={r.repo} className="border-t border-zinc-800/80" data-testid="repo-row" data-health={r.health}>
                  <th scope="row" className="py-1.5 pr-2 font-normal">
                    <span className="flex min-w-0 items-center gap-2">
                      <AnyLink link={r.link} scope={scope} className="truncate rounded text-zinc-100 underline decoration-zinc-700 underline-offset-4 hover:decoration-zinc-300" testId="repo-link">
                        {r.repo.split("/")[1] ?? r.repo}
                      </AnyLink>
                      <Sparkline values={r.spark} label={`${r.repo} open PRs, 8 weeks`} className="hidden 2xl:block" />
                    </span>
                  </th>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{r.open}</td>
                  <td className="py-1.5 pr-2">
                    <MixBar stages={r.stages} open={r.open} />
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {r.past_p85 > 0 ? (
                      <Link href={hrefOf({ list: "past=p85" }, { org: scope.org, repo: r.repo }) ?? "/prs"} className={`rounded text-amber-300 underline decoration-amber-700 underline-offset-4 ${focusRing}`}>
                        {r.past_p85}
                      </Link>
                    ) : (
                      <span className="text-zinc-400">0</span>
                    )}
                    {r.past_p85_delta != null && r.past_p85_delta !== 0 && <span className="ml-1 text-xs text-zinc-400">{signed(r.past_p85_delta)}</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-zinc-300">{r.first_review ? `${dur(r.first_review.p50)} / ${dur(r.first_review.p85)}` : <NotYet m={missingFor(o, `repos.${r.repo}.first_review`)} />}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-zinc-300">
                    {r.arrivals} / {r.merges}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-zinc-300">{r.oldest_secs != null ? dur(r.oldest_secs) : "–"}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-zinc-300">{r.reworked ?? "–"}</td>
                  <td className="py-1.5" title={r.why}>
                    <span className={`inline-flex items-center gap-1 text-xs ${TONES[h.tone].text}`}>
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
      <div className="mt-3 space-y-1.5">
        <MixLegend />
        <p className="text-xs text-zinc-400" data-testid="rollup-rule">
          {o.rollup.rule}
        </p>
      </div>
    </Card>
  );
}

/** On a phone, one line per repo. */
function RepoRows({ o, scope }: { o: PrsOverview; scope: Scope }) {
  return (
    <Card id="repos" testId="overview-repos" title="Repos">
      <ul className="divide-y divide-zinc-800">
        {o.repos.slice(0, 6).map((r) => {
          const h = healthLook(r.health);
          return (
            <li key={r.repo}>
              <AnyLink link={r.link} scope={scope} className="flex min-w-0 items-center gap-2 py-2 text-sm" testId="repo-row">
                <span className="min-w-0 flex-1 truncate text-zinc-100">{r.repo.split("/")[1]}</span>
                <span className="tabular-nums text-zinc-300">{r.open}</span>
                <span className="w-12 text-right text-xs tabular-nums text-amber-300">{r.past_p85 > 0 ? `${r.past_p85} old` : ""}</span>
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

function ReviewLoad({ o }: { o: PrsOverview }) {
  const r = o.review;
  const c = r.concentration;
  const d = r.depth;
  return (
    <Card id="review" testId="overview-review" title="Review load" aside="The system, no names">
      <div className="space-y-4">
        <div>
          <h3 className="text-xs text-zinc-400">Review requests vs reviews done, by week</h3>
          {r.flow && r.flow.length >= 2 ? (
            <>
              <QueueFlow weeks={r.flow} />
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-0.5 w-4 bg-amber-300" />
                  asked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <svg aria-hidden="true" width="16" height="4" viewBox="0 0 16 4">
                    <line x1="0" x2="16" y1="2" y2="2" className="stroke-sky-300" strokeWidth="1.5" strokeDasharray="4 3" />
                  </svg>
                  done
                </span>
                {r.gap != null && (
                  <span className="text-zinc-200" data-testid="review-gap">
                    gap {signed(r.gap)} this week
                  </span>
                )}
              </p>
            </>
          ) : (
            <NotYet m={missingFor(o, "review.flow")} className="block py-2" />
          )}
        </div>
        <div className="text-sm text-zinc-200">
          {c.top_share != null ? (
            <p data-testid="review-concentration">
              The busiest 20% of reviewers did <span className="font-semibold tabular-nums">{pct(c.top_share)}</span> of human reviews
              {c.delta != null && <span className="text-zinc-400"> ({signed(Math.round(c.delta * 100))} pts)</span>}.
            </p>
          ) : (
            <NotYet m={missingFor(o, "review.concentration")} />
          )}
          {c.where && c.where.length > 0 ? (
            <p className="mt-1 text-xs text-zinc-400">
              Most concentrated: {c.where.slice(0, 2).map((w) => `${w.repo.split("/")[1]} ${pct(w.share)}`).join(", ")}
            </p>
          ) : (
            <p className="mt-1 text-xs text-zinc-400">
              Paths and CODEOWNERS entries: <NotYet m={missingFor(o, "review.concentration.where")} />
            </p>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <Metric label="Merged without human review" value={d.merged_without_review != null ? pct(d.merged_without_review) : null} m={missingFor(o, "review.depth.merged_without_review")} />
          <Metric label="Approved with no comment, fast" value={d.rubber_stamp != null ? pct(d.rubber_stamp) : null} m={missingFor(o, "review.depth.rubber_stamp")} />
          <Metric
            label="Median PR size"
            value={d.median_size != null ? `${d.median_size} lines` : null}
            note={d.median_size_delta != null ? signed(d.median_size_delta) : undefined}
            m={missingFor(o, "review.depth.median_size")}
          />
        </dl>
      </div>
    </Card>
  );
}

function Metric({ label, value, note, m }: { label: string; value: string | null; note?: string; m?: OverviewMissing }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="tabular-nums text-zinc-100">
        {value ?? <NotYet m={m} />}
        {note && <span className="ml-1 text-xs text-zinc-400">{note}</span>}
      </dd>
    </div>
  );
}

function CoderHelmPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const c = o.coderhelm;
  const e = c.exceptions;
  const col = "min-w-0 space-y-0.5 text-sm text-zinc-200";
  const h = "mb-1 text-xs font-semibold text-zinc-400";
  return (
    <Card id="coderhelm" testId="overview-coderhelm" title={`CoderHelm, ${o.scope.window.replace("d", " days")}`} aside="Outcomes, no line counts">
      <div className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-4">
        <div className={col} data-testid="ch-author">
          <h3 className={h}>Wrote</h3>
          <p>
            <b className="tabular-nums">{c.author.opened}</b> opened
          </p>
          <p>
            <b className="tabular-nums">{c.author.merged}</b> merged
          </p>
          <p>
            <b className="tabular-nums">{c.author.closed_unmerged}</b> closed unmerged
          </p>
          <p>
            <Link href={hrefOf({ list: "turn=coderhelm" }, scope) ?? "/prs"} className={`rounded underline decoration-zinc-700 underline-offset-4 ${focusRing}`}>
              <b className="tabular-nums">{c.author.open}</b> open
            </Link>
          </p>
          <p className="pt-1 text-xs text-zinc-400" title={c.author.rule}>
            merge rate {c.author.merge_rate != null ? pct(c.author.merge_rate) : "–"}
            {c.author.p50_merge_secs != null && <> · p50 {dur(c.author.p50_merge_secs)}</>}
          </p>
          <p className="text-xs text-zinc-400">waiting on people {c.author.waiting_on_people != null ? pct(c.author.waiting_on_people) : <NotYet m={missingFor(o, "coderhelm.author.waiting_on_people")} />}</p>
        </div>
        <div className={col} data-testid="ch-fixer">
          <h3 className={h}>Fixed</h3>
          <p>
            <b className="tabular-nums">{c.fixer.fixed}</b> people&apos;s PRs
          </p>
          <p className="text-xs text-zinc-400">
            {c.fixer.merged} merged · {c.fixer.closed_unmerged} closed · {c.fixer.open} open
          </p>
        </div>
        <div className={col} data-testid="ch-reviewer">
          <h3 className={h}>Reviewed</h3>
          <p>
            <b className="tabular-nums">{c.reviewer.reviewed}</b> PRs
          </p>
          <p className="text-xs text-zinc-400">
            findings{" "}
            {c.reviewer.findings ? (
              <span className="tabular-nums text-zinc-200">
                {c.reviewer.findings.p0}/{c.reviewer.findings.p1}/{c.reviewer.findings.p2} (P0/P1/P2)
              </span>
            ) : (
              <NotYet m={missingFor(o, "coderhelm.reviewer.findings")} />
            )}
          </p>
          <p className="text-xs text-zinc-400">
            verified fixed {c.reviewer.verified_rate != null ? pct(c.reviewer.verified_rate) : <NotYet m={missingFor(o, "coderhelm.reviewer.verified_rate")} />}
          </p>
          <p className="text-xs text-zinc-400">first look {c.reviewer.p50_first_look_secs != null ? dur(c.reviewer.p50_first_look_secs) : "–"}</p>
        </div>
        <div className={col} data-testid="ch-exceptions">
          <h3 className={h}>Exceptions</h3>
          <p>
            <AnyLink link={o.needs_decision.link} scope={scope} className="rounded underline decoration-zinc-700 underline-offset-4">
              <b className="tabular-nums">{e.needs_decision}</b> need a decision
            </AnyLink>
            {e.oldest_secs != null && e.needs_decision > 0 && <span className="text-xs text-zinc-400"> · oldest {dur(e.oldest_secs)}</span>}
          </p>
          <p className="text-xs text-zinc-400">
            rework{" "}
            {e.reworked ? (
              <span className="tabular-nums text-zinc-200">
                {e.reworked.coderhelm} of {e.reworked.coderhelm_merged} (people {e.reworked.people} of {e.reworked.people_merged})
              </span>
            ) : (
              <NotYet m={missingFor(o, "coderhelm.exceptions.reworked")} />
            )}
          </p>
          <p className="text-xs text-zinc-400">
            merged{" "}
            {e.merges ? (
              <span className="tabular-nums text-zinc-200">
                {e.merges.on_approval} on approval · {e.merges.own_authority} on its own
              </span>
            ) : (
              "–"
            )}
          </p>
          <p className="text-xs text-zinc-400">cost per merged PR {e.cost_per_merged != null ? `$${e.cost_per_merged.toFixed(2)}` : <NotYet m={missingFor(o, "coderhelm.exceptions.cost_per_merged")} />}</p>
        </div>
      </div>
    </Card>
  );
}

/** A collapsed section on a phone: one sentence, tap to open the panel. */
function PhoneFold({ sentence, children, testId }: { sentence: ReactNode; children: ReactNode; testId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-3 text-left text-sm text-zinc-200 ${focusRing}`} data-testid={testId}>
        <span className="min-w-0">{sentence}</span>
        <span aria-hidden="true" className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

function RepoViews({ o }: { o: PrsOverview }) {
  const v = o.repo_view;
  if (!v) return null;
  return (
    <div className="mt-6 grid min-w-0 gap-4 lg:grid-cols-2" data-testid="overview-repo-views">
      <Card id="flow" title="Open PRs by stage, 12 weeks">
        {v.flow && v.flow.length >= 2 ? (
          <>
            <StageFlow days={v.flow} />
            <div className="mt-2">
              <MixLegend />
            </div>
          </>
        ) : (
          <NotYet m={missingFor(o, "repo_view.flow")} className="block py-6 text-center" />
        )}
      </Card>
      <Card id="cycle" title="Cycle time of merged PRs, 90 days">
        {v.merged && v.merged.length > 0 ? <CycleScatter merged={v.merged} lines={o.thresholds.cycle} /> : <NotYet m={missingFor(o, "repo_view.merged")} className="block py-6 text-center" />}
      </Card>
    </div>
  );
}

function HistoryNote({ o }: { o: PrsOverview }) {
  const b = o.history.backfill;
  if (b && !b.done) {
    return (
      <p role="status" className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-sm text-zinc-300" data-testid="history-backfill">
        Reading the last {b.days} days of merged and closed pull requests from GitHub, every author&apos;s: {b.repos_read} of {b.repos} repos read
        {b.held ? ", waiting for GitHub's hourly budget" : ""}. Numbers that need that history say &quot;not enough history yet&quot; until it finishes.
      </p>
    );
  }
  if (!o.history.young && !o.thresholds.inherited) return null;
  return (
    <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-sm text-zinc-300" data-testid="history-note">
      {o.history.young
        ? `CoderHelm has ${o.history.weeks === 1 ? "1 week" : `${o.history.weeks} weeks`} of pull request history here. Week-over-week changes and 8-week ranges need ${o.thresholds.min_weeks}; until then they say "not enough history yet", and the percentile lines stand beside external benchmarks.`
        : `This repo has fewer than ${o.thresholds.min_merged} merges in 90 days, so its thresholds are the org's.`}
    </p>
  );
}

function OverviewBody({ data, scope }: { data?: PrsOverview; scope?: Scope }) {
  if (!data || !scope) return <OverviewSkeletonBody />;
  const o = data;
  const phoneSentenceReview =
    o.review.concentration.top_share != null ? (
      <>
        Review: the busiest 20% did <b>{pct(o.review.concentration.top_share)}</b>
        {o.review.concentration.delta != null ? ` (${signed(Math.round(o.review.concentration.delta * 100))} pts)` : ""}
      </>
    ) : (
      <>Review load: {gapWords(missingFor(o, "review.concentration")).toLowerCase()}</>
    );
  return (
    <>
      <Summary o={o} scope={scope} />
      <HistoryNote o={o} />
      {/* Wide: strip, then aging beside repos, then review load beside CoderHelm. */}
      <div className="hidden sm:block">
        <Strip o={o} scope={scope} />
        <div className="mt-6 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Aging o={o} scope={scope} />
          <RepoTable o={o} scope={scope} />
        </div>
        <RepoViews o={o} />
        <div className="mt-6 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <ReviewLoad o={o} />
          <CoderHelmPanel o={o} scope={scope} />
        </div>
      </div>
      {/* Phone: priority order. */}
      <div className="space-y-4 sm:hidden" data-testid="overview-phone">
        <Strip o={o} scope={scope} phone />
        <PastUsual o={o} scope={scope} />
        <RepoRows o={o} scope={scope} />
        <PhoneFold testId="phone-review" sentence={phoneSentenceReview}>
          <ReviewLoad o={o} />
        </PhoneFold>
        <PhoneFold
          testId="phone-coderhelm"
          sentence={
            <>
              CoderHelm: <b>{o.coderhelm.author.opened}</b> opened, <b>{o.coderhelm.author.merged}</b> merged
              {o.coderhelm.exceptions.needs_decision > 0 ? `, ${o.coderhelm.exceptions.needs_decision} need a decision` : ""}
            </>
          }
        >
          <CoderHelmPanel o={o} scope={scope} />
        </PhoneFold>
      </div>
      <p className="mt-6 text-xs text-zinc-400">
        Ages and durations start when a PR is ready for review. Human review leaves out the author, CoderHelm and other bots. Weekends count. Percentiles are of this {scope.repo ? "repo's" : "org's"} own merged PRs. {durLong(0) ? "" : ""}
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
