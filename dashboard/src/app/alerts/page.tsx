"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { api, type AlertEvent } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { primaryButton } from "@/components/ui";
import { Page, PageHeader } from "@/components/page";
import {
  GROUP_LABEL,
  List,
  ListEmpty,
  ListError,
  ListRow,
  ListSkeleton,
  ListToolbar,
  LoadMore,
  StatusText,
  useListParams,
  ListStale,
  usePagedList,
  useTeamRepos,
} from "@/components/list";
import { KIND_LABEL, OUTCOMES, OUTCOME_GROUPS, OutcomeBadge, humanize, outcomeDetail, outcomeLook } from "./outcome";
import { groupEpisodes, groupSummary } from "@/lib/alert-episodes";
import { linkButton } from "@/components/ui";

export default function AlertsHistoryGuarded() {
  return (
    <RoleGuard need="view_alerts">
      <Suspense fallback={<Page><PageHeader title="Alerts" /><div className="mt-6"><ListSkeleton /></div></Page>}>
        <AlertsHistory />
      </Suspense>
    </RoleGuard>
  );
}

function alertMatches(a: AlertEvent, q: string): boolean {
  if (!q) return true;
  const hay = [a.title, a.ticket_id, a.repo, outcomeLook(a.outcome).label].filter(Boolean).join(" ").toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

function AlertsHistory() {
  const [params, setParams] = useListParams({ q: "", outcome: "all", repo: "" });
  const q = params.q.trim();
  const repo = params.repo;
  const group = OUTCOME_GROUPS.some((g) => g.value === params.outcome) ? params.outcome : "all";
  const teamRepos = useTeamRepos();

  const { items: alerts, next, loading, loadingMore, error, stale, moreFailed, loadMore, reload, again } = usePagedList<AlertEvent>(
    (after) => api.listAlerts(after).then((r) => ({ items: r.alerts, next: r.next })),
    [],
    { keep: "alerts" },
  );

  // Search and repo first, so each toggle's count says what it would show.
  const matched = useMemo(() => alerts.filter((a) => alertMatches(a, q) && (!repo || a.repo === repo)), [alerts, q, repo]);
  const shown = group === "all" ? matched : matched.filter((a) => OUTCOMES[a.outcome]?.group === group);
  const filtered = !!(q || repo || group !== "all");
  const clear = () => setParams({ q: "", outcome: "all", repo: "" });

  return (
    <Page>
      <PageHeader
        title="Alerts"
        lead="Alerts from your monitoring tools, and what CoderHelm did with each one. Which alerts become pull requests or messages is set in Alert routes, the tab beside this one."
      />

      {!loading && !error && alerts.length > 0 && (
        <ListToolbar
          className="mt-6 mb-4"
          search={{
            value: params.q,
            onChange: (v) => setParams({ q: v }, { replace: true }),
            placeholder: "Search by alert, ticket or repo",
            label: "Search alerts",
          }}
          status={{
            label: "Show alerts",
            value: group,
            onChange: (v) => setParams({ outcome: v }),
            options: [
              { value: "all", label: GROUP_LABEL.all, count: matched.length },
              ...OUTCOME_GROUPS.map((g) => ({
                value: g.value,
                label: g.label,
                tone: g.tone,
                count: matched.filter((a) => OUTCOMES[a.outcome]?.group === g.value).length,
              })),
            ],
          }}
          repo={{ value: repo, onChange: (v) => setParams({ repo: v }), repos: teamRepos }}
          onClear={filtered ? clear : undefined}
        />
      )}

      <div className={alerts.length > 0 && !loading && !error ? "" : "mt-6"}>
        <ListStale show={stale} onRetry={again} />
        {loading ? (
          <ListSkeleton label="Loading alerts" />
        ) : error ? (
          <ListError title="We couldn't load your alerts" onRetry={reload} />
        ) : alerts.length === 0 ? (
          <ListEmpty
            title="No alerts yet"
            action={
              <Link href="/alerts/routes" className={primaryButton}>
                Set up alert routes
              </Link>
            }
          >
            When one of your monitoring tools sends an alert to CoderHelm, it shows up here with what CoderHelm did about it.
          </ListEmpty>
        ) : shown.length === 0 ? (
          <ListEmpty title={q ? `No alerts match “${q}”` : "No alerts here"} onClear={clear}>
            {next ? "Only the alerts loaded so far were searched. Load more to search older ones." : undefined}
          </ListEmpty>
        ) : (
          <List label="Alerts">
            {groupEpisodes(shown).map((g) => {
              const a = g.head;
              const look = outcomeLook(a.outcome);
              const repeats = groupSummary(g);
              return (
                <ListRow
                  key={a.id}
                  testId={repeats ? "alert-episode" : "alert-row"}
                  data={{ outcome: a.outcome }}
                  title={a.title || <span className="italic text-fg-muted">Alert with no title</span>}
                  titleText={a.title || undefined}
                  href={`/alerts/detail?id=${a.id}`}
                  meta={[a.kind ? KIND_LABEL[a.kind] ?? humanize(a.kind) : null, !repo ? a.repo || null : null]}
                  summary={repeats ?? outcomeDetail(a.outcome)}
                  chips={
                    <span title={look.hover}>
                      <StatusText look={look} />
                    </span>
                  }
                  time={g.latest.received_at}
                  details={
                    repeats ? (
                      <ol aria-label={`Firings of ${a.title || "this alert"}`} className="flex flex-col gap-1.5">
                        {g.members.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-center gap-2 text-xs">
                            <Link href={`/alerts/detail?id=${m.id}`} className={`${linkButton} !text-xs`}>
                              {m.received_at ? new Date(m.received_at).toLocaleString() : "Unknown time"}
                            </Link>
                            <OutcomeBadge outcome={m.outcome} />
                          </li>
                        ))}
                      </ol>
                    ) : undefined
                  }
                  detailsLabel={repeats ? `${g.members.length} firings` : undefined}
                  detailsFor={repeats ? `firings of ${a.title || "this alert"}` : undefined}
                />
              );
            })}
          </List>
        )}
        {!loading && !error && <LoadMore hasMore={!!next} loading={loadingMore} failed={moreFailed} onClick={loadMore} />}
      </div>
    </Page>
  );
}
