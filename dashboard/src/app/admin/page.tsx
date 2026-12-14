"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ApiError, api, type AdminOrg, type AdminTeam, type BetaSignup, type BetaSignupStatus, type UsageCheck } from "@/lib/api";
import {
  teamsPerDay,
  LINK_WORDS,
  TEAM_SORTS,
  filterOrgs,
  filterSignups,
  orgName,
  sortOrgs,
  teamCounts,
  teamName,
  words,
  type SignupFilter,
  type TeamFilter,
} from "@/lib/admin";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Skeleton } from "@/components/skeleton";
import { CopyButton } from "@/components/copy-button";
import { focusRing, inputClass, primaryButton, secondaryButton, smallSecondaryButton } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { StatusPill } from "@/components/status-pill";
import { Switch } from "@/components/teams-webhook";
import { pluginsApi } from "@/lib/plugins";
import { SignInAppsPanel } from "@/components/sign-in-apps";
import { resetPluginsFlag } from "@/hooks/use-plugins-flag";
import { tokenCount } from "@/lib/token-count";
import { PLAN_FILTERS, planLabel, staffApi } from "@/lib/billing-staff";
import { PlanChip } from "@/components/billing-staff/plan-chip";
import { Select } from "@/components/select";
import {
  List,
  ListEmpty,
  ListError,
  ListRow,
  ListSkeleton,
  ListToolbar,
  Chip,
  Time,
  formatDate,
  useListParams,
  type Tone,
} from "@/components/list";

const fmtInt = (n: number) => n.toLocaleString();
const fmtDate = (iso: string) => formatDate(iso);
const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
/** "412 runs in all, 103 this month": which number is which, said every time. */
const activity = (total: number, month: number, one: string, many: string) =>
  `${plural(total, one, many)} in all, ${fmtInt(month)} this month`;

/** The allowlist gets its own search once it is this long. */
const ALLOWLIST_SEARCH_AT = 6;

type Tab = "teams" | "beta";
const TABS: { value: Tab; label: string }[] = [
  { value: "teams", label: "Teams" },
  { value: "beta", label: "Waitlist" },
];

const SIGNUP_LOOK: Record<BetaSignupStatus, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "waiting" },
  invited: { label: "Invited", tone: "live" },
  joined: { label: "Joined", tone: "success" },
};


function planWord(plan: string): string {
  return plan ? `${plan[0].toUpperCase()}${plan.slice(1)} plan` : "Beta";
}

export default function AdminPageWithParams() {
  return (
    <Suspense fallback={<Page><ListSkeleton rows={3} /></Page>}>
      <AdminPage />
    </Suspense>
  );
}

function AdminPage() {
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [orgs, setOrgs] = useState<AdminOrg[]>([]);
  const [teamTotal, setTeamTotal] = useState(0);
  const [month, setMonth] = useState("");
  const [loadError, setLoadError] = useState("");
  const [signups, setSignups] = useState<BetaSignup[] | null>(null);
  const [signupError, setSignupError] = useState("");
  // Each team's plan chip, from the billing tools; null where billing isn't set up (no chips then).
  const [billing, setBilling] = useState<Map<string, string> | null>(null);
  // Every view's search, filter and sort live in the address.
  const [params, setParams] = useListParams({
    tab: "teams",
    q: "",
    status: "active",
    sort: "busy",
    bq: "",
    bstatus: "all",
    bsort: "new",
    plan: "",
  });
  const tab: Tab = TABS.some((t) => t.value === params.tab) ? (params.tab as Tab) : "teams";

  const loadSignups = useCallback(() => {
    setSignupError("");
    api
      .adminBetaSignups()
      .then((r) => setSignups(r.signups))
      .catch((e: unknown) => setSignupError(e instanceof Error ? e.message : "The request failed."));
  }, []);

  // The server decides who is a platform admin: anyone else gets a 403.
  useEffect(() => {
    api
      .adminTeams()
      .then((r) => {
        setOrgs(r.orgs ?? []);
        setTeamTotal(r.counts?.teams ?? r.teams.length);
        setMonth(r.month);
        setAuthorized(true);
        loadSignups();
        staffApi
          .teams()
          .then((b) => setBilling(new Map(b.teams.map((t) => [t.team_id, planLabel(t)]))))
          .catch(() => setBilling(null));
      })
      .catch((e: unknown) => {
        // 401/403: not a platform admin. Anything else is a real failure to show.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return;
        setLoadError(e instanceof Error ? e.message : "The request failed.");
      })
      .finally(() => setLoading(false));
  }, [loadSignups]);


  if (loading) {
    return (
      <Page className="space-y-3">
        <Skeleton className="h-8 w-48" />
        <ListSkeleton rows={4} label="Loading the admin page" />
      </Page>
    );
  }

  if (!authorized && loadError) {
    return (
      <Page>
        <ListError title="Couldn't load the admin page" onRetry={() => window.location.reload()}>
          {loadError}
        </ListError>
      </Page>
    );
  }

  if (!authorized) {
    return (
      <Page>
      <PageHeader detail crumb={false} title="Access denied" lead="This page is only for CoderHelm platform administrators." />
      </Page>
    );
  }

  const counts: Record<Tab, ReactNode> = {
    teams: <span className="tabular-nums text-fg-subtle">{fmtInt(teamTotal)}</span>,
    beta: signups ? <span className="tabular-nums text-fg-subtle">{fmtInt(signups.length)}</span> : null,
  };

  return (
    <Page>
      <PageHeader
        title="Platform admin"
        lead="Every organization using CoderHelm, new teams by day, and the waitlist from before the open beta."
        actions={
          <div className="flex flex-wrap gap-2">
            {billing && (
              <Link href="/admin/billing/installs" className={secondaryButton}>
                Relay installs
              </Link>
            )}
            <Link href="/admin/queue" className={secondaryButton}>
              Shared queue
            </Link>
            <Link href="/admin/tickets" className={primaryButton}>
              Support queue
            </Link>
          </div>
        }
      />

      <UsageCheckPanel />

      <SignInAppsPanel />

      <Tabs
        label="Admin views"
        value={tab}
        items={TABS.map((t) => ({
          value: t.value,
          label: t.label,
          href: t.value === "teams" ? "/admin" : `/admin?tab=${t.value}`,
          count: counts[t.value],
        }))}
      />

      {tab === "teams" && <NewTeams orgs={orgs} />}
      {tab === "teams" && (
        <TeamsView
          orgs={orgs}
          teamTotal={teamTotal}
          month={month}
          q={params.q}
          status={params.status}
          sort={params.sort}
          plan={params.plan}
          billing={billing}
          setParams={setParams}
        />
      )}
      {tab === "beta" && (
        <BetaView
          signups={signups}
          error={signupError}
          onRetry={loadSignups}
          q={params.bq}
          status={params.bstatus}
          sort={params.bsort}
          setParams={setParams}
        />
      )}
    </Page>
  );
}

// ── Usage check ──────────────────────────────────────────────────────

interface UsageProblem {
  key: string;
  tone: Tone;
  title: string;
  summary: string;
}

/** What the last run of the usage check found wrong; none means it is OK. */
function usageProblems(c: UsageCheck): UsageProblem[] {
  if (c.state === "never") {
    return [{ key: "never", tone: "waiting", title: "Not run yet", summary: "The daily check hasn't run since it was deployed. It runs once a day." }];
  }
  if (c.state === "off") {
    return [
      {
        key: "off",
        tone: "waiting",
        title: "The check is off",
        summary: `No Anthropic admin key is set, so recorded usage isn't compared with Anthropic's report.${c.secret ? ` Add the key to ${c.secret}.` : ""}`,
      },
    ];
  }
  const out: UsageProblem[] = [];
  const flagged = c.flagged_models ?? 0;
  const failed = c.failed_teams ?? 0;
  if (flagged > 0) {
    out.push({
      key: "flagged",
      tone: "danger",
      title: `${plural(flagged, "model")} off from Anthropic's report`,
      summary: "Recorded usage differs from Anthropic's own report by more than the allowed drift. The worker logs name each team and model.",
    });
  }
  if (failed > 0) {
    out.push({
      key: "failed",
      tone: "waiting",
      title: `${plural(failed, "team")} not checked`,
      summary: "Anthropic's report for these teams couldn't be read, so they weren't compared.",
    });
  }
  return out;
}

function UsageCheckPanel() {
  const [check, setCheck] = useState<UsageCheck | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    api
      .adminUsageCheck()
      .then(setCheck)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "The request failed."));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const problems = check ? usageProblems(check) : [];
  const ok = !!check && problems.length === 0;
  const pill = !check ? null : ok ? (
    <StatusPill tone="success">OK</StatusPill>
  ) : problems.some((x) => x.tone === "danger") ? (
    <StatusPill tone="error">{plural(problems.length, "problem")}</StatusPill>
  ) : (
    <StatusPill tone="warning">{check.state === "ran" ? plural(problems.length, "problem") : problems[0].title}</StatusPill>
  );

  return (
    <Section
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          Usage check
          {pill}
        </span>
      }
      id="usage-check"
      description="Once a day, the model usage CoderHelm recorded for each team is compared with Anthropic's own report."
    >
      <div data-testid="usage-check" data-state={check ? (ok ? "ok" : check.state === "ran" ? "problems" : check.state) : error ? "error" : "loading"}>
        {error ? (
          <ListError title="Couldn't load the usage check" onRetry={load}>
            {error}
          </ListError>
        ) : !check ? (
          <ListSkeleton rows={1} label="Loading the usage check" />
        ) : (
          <>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
            {check.state === "ran" && (
              <p className="px-4 py-3 text-sm text-fg-secondary">
                {ok ? "Recorded usage matches Anthropic's report: " : ""}
                {plural(check.teams ?? 0, "team")} compared for {check.day || "the last day"}
                {check.checked_at && (
                  <>
                    {", checked "}
                    <Time iso={check.checked_at} />
                  </>
                )}
                .
              </p>
            )}
            {problems.length > 0 && (
              <List label="Usage check problems" className={`rounded-none border-0 bg-transparent ${check.state === "ran" ? "border-t border-line" : ""}`}>
                {problems.map((x) => (
                  <ListRow key={x.key} testId="usage-problem" data={{ problem: x.key }} status={{ tone: x.tone }} title={x.title} summary={x.summary} summaryTone="muted" />
                ))}
              </List>
            )}
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

type SetParams = (patch: Partial<Record<"tab" | "q" | "status" | "sort" | "bq" | "bstatus" | "bsort" | "aq" | "plan", string>>, opts?: { replace?: boolean }) => void;

// ── Teams ────────────────────────────────────────────────────────────

function TeamsView({
  orgs,
  teamTotal,
  month,
  q,
  status,
  sort,
  plan,
  billing,
  setParams,
}: {
  orgs: AdminOrg[];
  teamTotal: number;
  month: string;
  q: string;
  status: string;
  sort: string;
  plan: string;
  billing: Map<string, string> | null;
  setParams: SetParams;
}) {
  const filter: TeamFilter = status === "inactive" || status === "all" ? status : "active";
  // The plan filter keeps only the teams on that plan (and their organizations).
  const planned = useMemo(() => {
    if (!plan || !billing) return orgs;
    return orgs.map((o) => ({ ...o, teams: o.teams.filter((t) => (billing.get(t.team_id) ?? "Free") === plan) })).filter((o) => o.teams.length > 0);
  }, [orgs, plan, billing]);
  const counts = useMemo(() => teamCounts(planned, q), [planned, q]);
  const shown = useMemo(() => sortOrgs(filterOrgs(planned, q, filter), sort), [planned, q, filter, sort]);
  const shownTeams = shown.reduce((n, o) => n + o.teams.length, 0);
  const filtered = !!q || filter !== "active" || !!plan;
  const clear = () => setParams({ q: "", status: "active", plan: "" });
  const full = useMemo(() => new Map(orgs.map((o) => [o.key, o])), [orgs]);

  return (
    <section aria-labelledby="teams-heading" className="mt-6">
      <h2 id="teams-heading" className="sr-only">Teams</h2>
      <p className="mb-4 text-sm text-fg-muted">
        {plural(orgs.length, "organization")} with {plural(teamTotal, "team")}. Teams on the same GitHub installation, Jira site,
        people or company email domain sit under one organization; runs and tokens this month are for {month || "this month"}.
      </p>
      <ListToolbar
        className="mb-4"
        search={{
          value: q,
          onChange: (v) => setParams({ q: v }, { replace: true }),
          placeholder: "Search organizations, teams, ids or domains",
          label: "Search teams",
        }}
        status={{
          label: "Show teams",
          value: filter,
          onChange: (v) => setParams({ status: v }),
          options: [
            { value: "active", label: "Active", count: counts.active, tone: "success" },
            { value: "inactive", label: "No activity", count: counts.inactive, tone: "muted" },
            { value: "all", label: "All", count: counts.all },
          ],
        }}
        filters={
          billing ? (
            <Select
              value={plan}
              onChange={(v) => setParams({ plan: v })}
              options={PLAN_FILTERS}
              aria-label="Filter by plan"
              data-testid="admin-plan-filter"
            />
          ) : undefined
        }
        sort={{ value: sort, onChange: (v) => setParams({ sort: v }), options: TEAM_SORTS }}
        summary={`Showing ${plural(shown.length, "organization")}, ${plural(shownTeams, "team")}`}
        onClear={filtered ? clear : undefined}
      />
      {shown.length === 0 ? (
        <ListEmpty title={orgs.length === 0 ? "No teams yet" : "No teams match"} onClear={filtered ? clear : undefined} />
      ) : (
        <List label="Organisations">
          {shown.map((o) => (
            <OrgRow key={o.key} org={o} hidden={(full.get(o.key)?.teams.length ?? o.teams.length) - o.teams.length} filter={filter} billing={billing} />
          ))}
        </List>
      )}
    </section>
  );
}

function OrgRow({ org, hidden, filter, billing }: { org: AdminOrg; hidden: number; filter: TeamFilter; billing: Map<string, string> | null }) {
  // One chip per plan its teams are on, most teams first.
  const plans = billing ? [...new Set(org.teams.map((t) => billing.get(t.team_id) ?? "Free"))] : [];
  const name = orgName(org);
  const hiddenWords = filter === "active" ? "with no activity" : filter === "inactive" ? "active" : "not matching";
  return (
    <ListRow
      testId="admin-org"
      data={{ org: org.key }}
      status={{ tone: org.active ? "success" : "muted" }}
      title={name}
      meta={[
        plural(org.members, "member"),
        plural(org.repos, "repo"),
        activity(org.runs_total, org.runs_month, "run", "runs"),
        activity(org.reviews_total, org.reviews_month, "PR reviewed", "PRs reviewed"),
        org.created_at && `Created ${fmtDate(org.created_at)}`,
      ]}
      summary={hidden > 0 ? `${plural(hidden, "more team")} ${hiddenWords}` : undefined}
      summaryTone="muted"
      chips={billing ? <>{plans.map((p) => <PlanChip key={p} label={p} />)}</> : <Chip>{planWord(org.plan)}</Chip>}
      time={org.last_active_at || null}
      detailsLabel={plural(org.teams.length, "team")}
      detailsFor={`teams of ${name}`}
      details={
        <ul aria-label={`Teams of ${name}`} className="divide-y divide-line -my-1">
          {org.teams.map((t) => (
            <TeamLine key={t.team_id} team={t} plan={billing ? (billing.get(t.team_id) ?? "Free") : null} />
          ))}
        </ul>
      }
    />
  );
}

function TeamLine({ team: t, plan }: { team: AdminTeam; plan: string | null }) {
  return (
    <li className="py-2" data-testid="admin-team" data-team={t.team_id}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm text-fg">{teamName(t)}</span>
        {plan && <PlanChip label={plan} />}
        {plan && (
          <Link href={`/admin/billing/teams?id=${encodeURIComponent(t.team_id)}`} className="text-xs text-fg-secondary underline underline-offset-4 hover:text-fg" data-testid="admin-team-billing">
            Billing
          </Link>
        )}
        {t.link !== "main" && <Chip tone="muted">{LINK_WORDS[t.link]}</Chip>}
        {t.personal && <Chip tone="muted">Personal</Chip>}
        {!t.active && <Chip tone="muted">No activity</Chip>}
        {t.status !== "active" && <Chip tone="waiting">{t.status}</Chip>}
      </div>
      <p className="mt-0.5 font-mono text-xs text-fg-muted [overflow-wrap:anywhere]">{t.team_id}</p>
      <p className="mt-1 flex flex-wrap gap-x-1.5 text-xs text-fg-muted">
        <span>{plural(t.members, "member")}{t.invites > 0 ? ` (+${t.invites} invited)` : ""}</span>
        <span aria-hidden="true">·</span>
        <span>{plural(t.repos, "repo")}</span>
        <span aria-hidden="true">·</span>
        <span>{activity(t.runs_total, t.runs_month, "run", "runs")}</span>
        <span aria-hidden="true">·</span>
        <span>{activity(t.reviews_total, t.reviews_month, "PR reviewed", "PRs reviewed")}</span>
        {(t.tokens_month ?? 0) > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{tokenCount(t.tokens_month ?? 0)} this month</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>{t.last_active_at ? `Active ${fmtDate(t.last_active_at)}` : "No use recorded"}</span>
        {t.created_at && (
          <>
            <span aria-hidden="true">·</span>
            <span>Created {fmtDate(t.created_at)}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        {!plan && <span>{planWord(t.plan)}</span>}
      </p>
      <PluginsFlag team={t} />
    </li>
  );
}

/** The team's plugins switch: plugins stay hidden and refused for a team until it is on. */
function PluginsFlag({ team }: { team: AdminTeam }) {
  const [on, setOn] = useState(!!team.flags?.plugins);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flip = async (next: boolean) => {
    setBusy(true);
    setError("");
    try {
      const r = await pluginsApi.setTeamFlag(team.team_id, next);
      setOn(!!r.flags.plugins);
      resetPluginsFlag();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change it.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-fg-muted" data-testid="team-plugins-flag">
      <Switch checked={on} disabled={busy} label={`Plugins for ${teamName(team)}`} onLabel="Plugins on" offLabel="Plugins off" onChange={flip} />
      {error && <span role="alert" className="text-bad">{error}</span>}
    </div>
  );
}

// ── Beta sign-ups ────────────────────────────────────────────────────

function BetaView({
  signups,
  error,
  onRetry,
  q,
  status,
  sort,
  setParams,
}: {
  signups: BetaSignup[] | null;
  error: string;
  onRetry: () => void;
  q: string;
  status: string;
  sort: string;
  setParams: SetParams;
}) {
  const filter: SignupFilter = status === "new" || status === "invited" || status === "joined" ? status : "all";
  const all = signups ?? [];
  const searched = filterSignups(all, q, "all", sort);
  const count = (s: BetaSignupStatus) => searched.filter((x) => x.status === s).length;
  const shown = filterSignups(all, q, filter, sort);
  const filtered = !!q || filter !== "all";
  const clear = () => setParams({ bq: "", bstatus: "all" });

  return (
    <section aria-labelledby="beta-heading" className="mt-6">
      <h2 id="beta-heading" className="sr-only">Beta sign-ups</h2>
      <p className="mb-4 text-sm text-fg-subtle">
        Who joined the waitlist before the beta opened, kept read only. Anyone can sign up now; a sign-up reads as joined once their email is on a team.
      </p>
      {error ? (
        <ListError title="Couldn't load the beta sign-ups" onRetry={onRetry}>
          {error}
        </ListError>
      ) : signups === null ? (
        <ListSkeleton rows={3} label="Loading the beta sign-ups" />
      ) : all.length === 0 ? (
        <ListEmpty title="No one joined the waitlist">The waitlist closed when the beta opened.</ListEmpty>
      ) : (
        <>
          <ListToolbar
            className="mb-4"
            search={{
              value: q,
              onChange: (v) => setParams({ bq: v }, { replace: true }),
              placeholder: "Search email, company or message",
              label: "Search beta sign-ups",
            }}
            status={{
              label: "Show sign-ups",
              value: filter,
              onChange: (v) => setParams({ bstatus: v }),
              options: [
                { value: "all", label: "All", count: searched.length },
                { value: "new", label: "New", count: count("new"), tone: "waiting" },
                { value: "invited", label: "Invited", count: count("invited"), tone: "live" },
                { value: "joined", label: "Joined", count: count("joined"), tone: "success" },
              ],
            }}
            sort={{
              value: sort,
              onChange: (v) => setParams({ bsort: v }),
              options: [
                { value: "new", label: "Newest first" },
                { value: "old", label: "Oldest first" },
              ],
            }}
            onClear={filtered ? clear : undefined}
          />
          {shown.length === 0 ? (
            <ListEmpty title="No sign-ups match" onClear={clear} />
          ) : (
            <List label="Beta sign-ups">
              {shown.map((s) => {
                const look = SIGNUP_LOOK[s.status];
                return (
                  <ListRow
                    key={s.email}
                    testId="beta-signup"
                    data={{ status: s.status }}
                    status={{ tone: look.tone }}
                    title={s.email}
                    titleText={s.original_email || s.email}
                    meta={[
                      s.company || s.domain || "No company given",
                      s.created_at && `Signed up ${fmtDate(s.created_at)}`,
                      s.status === "invited" && s.invited_at && `Invited ${fmtDate(s.invited_at)}`,
                    ]}
                    summary={s.reason || undefined}
                    chips={<Chip tone={look.tone}>{look.label}</Chip>}
                    actions={
                      <>
                        <CopyButton text={s.email} label="Copy email" />
                      </>
                    }
                  />
                );
              })}
            </List>
          )}
        </>
      )}
    </section>
  );
}

// ── New teams by day ─────────────────────────────────────────────────

/** Teams started each day for the last two weeks: anyone can sign up, so a spike shows here first. */
function NewTeams({ orgs }: { orgs: AdminOrg[] }) {
  const days = teamsPerDay(orgs, 14);
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((n, d) => n + d.count, 0);
  return (
    <section aria-labelledby="new-teams-heading" className={`${cardClass} mt-6 p-4`} data-testid="new-teams">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="new-teams-heading" className="text-sm font-medium text-fg">
          New teams, last 14 days
        </h2>
        <span className="text-xs tabular-nums text-fg-muted">{fmtInt(total)} in all</span>
      </div>
      <ol className="mt-3 flex h-16 items-end gap-1" aria-label="New teams per day">
        {days.map((d) => (
          <li key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${d.count}`}>
            <span className="sr-only">
              {d.day}: {d.count}
            </span>
            <span
              aria-hidden
              className="block w-full rounded-sm bg-accent-soft"
              style={{ height: `${Math.max(d.count ? 8 : 2, (d.count / max) * 100)}%`, opacity: d.count ? 1 : 0.25 }}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}
