"use client";

// The Pull requests overview: where every open pull request is, in plain
// words, and what moves it. Read top to bottom it answers, in order: what can
// be merged and what is stuck (the headline), what to do about each group,
// what has been forgotten, and what changed and why (Insights, with the
// trends behind a click). The exact
// figures wait behind "Details". Every sentence and count is the server's
// (`common::pr_overview`); this page only lays them out.

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type PrsOverview } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { ListError, useListParams } from "@/components/list";
import { Skeleton } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import { linkButton } from "@/components/ui";
import { NotAvailable, RepoScope, scopeWords, SettingUp, useInstalledRepos, ownersOf } from "../scope";
import { Alerts, Details, Forgotten, Groups, Headline, Moving } from "./groups";
import { Insights } from "./insights";
import { Kept } from "./kept";
import { Ages } from "./ages";
import { type Scope, when } from "./model";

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

/** An answer from a backend before the plain statuses: read as not served. */
function isPlain(d: unknown): d is PrsOverview {
  const o = d as PrsOverview | null;
  return !!o && Array.isArray(o.groups) && !!o.headline && typeof o.total === "number";
}

function Overview() {
  // `window`, `stage` and `past` come from links made before; they are read
  // and dropped.
  const [params, setParams] = useListParams({ org: "", repo: "" });
  const [data, setData] = useKept<PrsOverview | null>(`prs-overview:${params.org}:${params.repo}`, null, { carry: true });
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState<string | null>(null);
  const [notServed, setNotServed] = useState(false);
  const gen = useRef(0);
  const scope: Scope = { org: params.org || data?.scope.org || "", repo: params.repo };

  const load = useCallback(
    (quiet = false) => {
      const g = ++gen.current;
      if (!quiet) setLoading(true);
      return api
        .prsOverview({ org: params.org, repo: params.repo })
        .then((d) => {
          if (g !== gen.current) return;
          if (!isPlain(d)) {
            setNotServed(true);
            return;
          }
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
    [params.org, params.repo],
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
      lead="What can be merged, what is stuck and on whom, and what changed and why."
      actions={
        <>
          <Link href="/prs/overview/settings" className={linkButton} data-testid="overview-settings-link">
            Settings
          </Link>
        </>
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
    <Page testId="prs-overview">
      {header}
      <Controls data={data} params={params} onPick={(p) => setParams(p)} />
      {error && !data ? (
        <div className="mt-6">
          <ListError title="Couldn't read the overview" onRetry={() => load()} details={error} />
        </div>
      ) : loading && !data ? (
        <OverviewSkeletonBody />
      ) : data && data.total === 0 && !data.better.rate?.now.closed && !data.better.speed ? (
        <div className="mt-6">
          <NoData data={data} scope={scope} />
        </div>
      ) : data ? (
        <OverviewBody o={data} scope={scope} />
      ) : null}
    </Page>
  );
}

/** Nothing open and nothing closed: still reading, or nothing yet. Never a row of zeros. */
function NoData({ data, scope }: { data: PrsOverview; scope: Scope }) {
  const installed = useInstalledRepos(data.details.repos.map((r) => r.repo));
  const f = data.first_read;
  if (f?.reading || !data.synced_at || !data.history_read) return <SettingUp unit="repos" read={f?.repos_read} total={f?.repos_total} testId="overview-setting-up" />;
  return (
    <EmptyState title="No pull requests yet" testId="overview-empty">
      CoderHelm has read {scopeWords(scope, ownersOf(installed.repos).length > 1)} and hasn&apos;t seen a pull request yet. As soon as one opens, it shows here with
      what it needs and from whom.
    </EmptyState>
  );
}

/** The repo, carried in the address; and when it was read. */
function Controls({ data, params, onPick }: { data: PrsOverview | null; params: { org: string; repo: string }; onPick: (p: Partial<{ org: string; repo: string }>) => void }) {
  const installed = useInstalledRepos((data?.details.repos ?? []).map((r) => r.repo));
  const sources = (data?.sources ?? []).filter((s) => s.read !== "ok");
  return (
    <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-testid="overview-controls">
      <RepoScope size="sm" org={params.org} repo={params.repo} repos={installed.repos} loading={installed.loading} onPick={(p) => onPick(p)} />
      {data && (
        <span className="text-xs text-fg-muted sm:ml-auto" data-testid="overview-synced">
          {data.synced_at ? `Read from GitHub ${when(data.synced_at)}` : "Not read from GitHub yet"}
        </span>
      )}
      {sources.map((s) => (
        <p key={s.name} role="status" className="w-full rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn [overflow-wrap:anywhere]">
          {s.read === "held" ? "Waiting for GitHub's hourly budget" : "Couldn't read everything"}
          {s.detail ? `: ${s.detail}` : ""}. The page shows what CoderHelm already knew.
        </p>
      ))}
    </div>
  );
}

function OverviewBody({ o, scope }: { o: PrsOverview; scope: Scope }) {
  return (
    <div className="mt-6 space-y-10" data-testid="overview-body">
      <div className="space-y-4">
        <Alerts o={o} />
        <Headline o={o} scope={scope} />
      </div>
      <Groups o={o} scope={scope} />
      <Moving o={o} scope={scope} />
      <Forgotten o={o} scope={scope} />
      <Kept o={o} />
      <Insights o={o} scope={scope} />
      <Ages o={o} scope={scope} />
      <Details o={o} />
    </div>
  );
}

function OverviewSkeletonBody() {
  return (
    <div aria-busy="true" aria-label="Reading the overview" data-testid="overview-loading" className="mt-6 space-y-6">
      <Skeleton className="h-16 w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
      <Skeleton className="h-40 w-full" />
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
