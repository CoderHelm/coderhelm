"use client";

import { RunOnButton, type RunOnPick } from "@/components/local/run-on";
import { useKept } from "@/lib/kept";
import { useCan } from "@/hooks/use-can";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  api,
  type LogAutofix,
  type LogAutofixState,
  type LogActivity,
  type LogFinding,
  type LogFindingStatus,
  type LogFindingsList,
  type LogIncident,
  type LogPlace,
  type LogPostsTo,
  type LogSample,
  type LogSeverity,
  type Repo,
  type RepoResolution,
} from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { useToast } from "@/components/toast";
import { Modal, ModalFooter } from "@/components/modal";
import { RepoCombobox } from "@/components/repo-combobox";
import { ResolvedRepo, isSure } from "@/components/resolved-repo";
import { Segmented } from "@/components/segmented";
import { Callout } from "@/components/callout";
import { ExternalLinkIcon } from "@/components/icons";
import { FindingsNotify } from "@/components/findings-notify";
import {
  AUTOFIX_SEVERITY_OPTIONS,
  autofixSentence,
  channelNames,
  everyFindingWord,
  findingsWord,
  meetsSeverity,
  PostsTo,
} from "@/components/autofix-words";
import { CodeBlock } from "@/components/code-block";
import { Code } from "@/components/settings/code";
import { Page, PageHeader } from "@/components/page";
import { buttonClass, focusRing, inputClass, linkButton, primaryButton, secondaryButton } from "@/components/ui";
import { Select } from "@/components/select";
import { formatDate } from "@/components/list/time";
import {
  Chip,
  DetailBlock,
  GROUP_LABEL,
  List,
  ListEmpty,
  ListError,
  ListRow,
  ListSkeleton,
  ListToolbar,
  StatusText,
  timeAgo,
  useListParams,
  type StatusLook,
  type Tone,
} from "@/components/list";
import { runHref } from "@/lib/links";

// The Logs page: every finding of the log analyzer in one list, with the fix
// run and pull request started from it. A fix starts by hand ("Create fix
// PR") or, when the team turned it on, automatically for new findings.

const STATUS_LOOK: Record<LogFindingStatus, StatusLook> = {
  new: { label: "New", tone: "attention" },
  acknowledged: { label: "Acknowledged", tone: "waiting" },
  fixing: { label: "Fixing", tone: "live", live: true },
  // Open, but the error itself stopped: not a live problem.
  stopped: { label: "Stopped", tone: "neutral" },
  fixed: { label: "Fixed", tone: "success" },
  ignored: { label: "Ignored", tone: "muted" },
};
const STATUS_ORDER: LogFindingStatus[] = ["new", "acknowledged", "fixing", "stopped", "fixed", "ignored"];

const SEVERITY_LOOK: Record<LogSeverity, { label: string; tone: Tone; rank: number }> = {
  critical: { label: "Critical", tone: "danger", rank: 2 },
  warning: { label: "Warning", tone: "waiting", rank: 1 },
  info: { label: "Info", tone: "neutral", rank: 0 },
};

const rowActionClass = `${buttonClass("secondary", "sm")} gap-1`;
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }));

/** "/aws/lambda/shop-checkout" -> "shop-checkout": the part of a log group people recognise. */
function serviceName(group: string): string {
  const parts = group.split("/").filter(Boolean);
  return parts[parts.length - 1] || group;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

const DAY_MS = 86_400_000;

/**
 * Whether a finding is quiet, in words: "Quiet for 3 days. Resolves on its own
 * Nov 5 unless seen again." for an open one with no line for a day or more,
 * "Resolved on its own Nov 5 (no new lines for 3 days)." once the analyzer
 * resolved it; null otherwise. A date that has passed is never shown as a
 * promise: it says when the next check resolves it, or why none can.
 */
function quietWords(f: LogFinding, now = Date.now()): string | null {
  if (f.status === "fixed" && f.resolved_at && f.fix?.state !== "merged") {
    const why = f.resolved_reason?.replace(/^Resolved:\s*/, "");
    return `Resolved on its own ${formatDate(f.resolved_at)}${why ? ` (${why})` : ""}.`;
  }
  if ((f.status === "new" || f.status === "acknowledged") && f.resolves_at && f.last_seen) {
    const quiet = Math.floor((now - Date.parse(f.last_seen)) / DAY_MS);
    if (!(quiet >= 1)) return null;
    const lead = `Quiet for ${plural(quiet, "day")}.`;
    // Older servers send only the date: decide "passed" here.
    const state = f.resolve?.state ?? (Date.parse(f.resolves_at) > now ? "scheduled" : "due");
    if (state === "blocked") {
      const since = f.resolve?.analysis_ok_at ? ` since ${formatDate(f.resolve.analysis_ok_at)}` : "";
      return `${lead} It was due to resolve on its own ${formatDate(f.resolves_at)}, but log checks have failed${since}: ${f.resolve?.reason ?? "checks of your AWS logs fail"}.`;
    }
    if (state === "due") return `${lead} Resolves at the next log check (every 6 hours) unless seen again.`;
    return `${lead} Resolves on its own ${formatDate(f.resolves_at)} unless seen again.`;
  }
  return null;
}

/** "about 6 hours", "about 40 minutes": the window a log check read. */
function windowWords(minutes: number): string {
  if (minutes >= 90) return `about ${plural(Math.round(minutes / 60), "hour")}`;
  return `about ${plural(Math.max(1, Math.round(minutes)), "minute")}`;
}

/** What the latest check read, when it read the service's volume. */
function volumeWords(a: LogActivity): string | null {
  if (typeof a.scanned !== "number" || typeof a.minutes !== "number" || a.minutes <= 0) return null;
  return `In the last check (${windowWords(a.minutes)} of logs) the service wrote ${plural(a.scanned, "line")}, none matching.`;
}

/** When a stopped finding closes, never promising a date that has passed. */
function closesWords(f: LogFinding, now = Date.now()): string {
  if (!f.resolves_at) return "";
  const state = f.resolve?.state ?? (Date.parse(f.resolves_at) > now ? "scheduled" : "due");
  if (state === "blocked") {
    const since = f.resolve?.analysis_ok_at ? ` since ${formatDate(f.resolve.analysis_ok_at)}` : "";
    return ` It was due to close ${formatDate(f.resolves_at)}, but log checks have failed${since}: ${f.resolve?.reason ?? "checks of your AWS logs fail"}.`;
  }
  if (state === "due") return " Closes at the next log check (every 6 hours) unless seen again.";
  return ` Closes on its own ${formatDate(f.resolves_at)} unless seen again.`;
}

/**
 * A stopped finding in one line: "Stopped: no matching line since Nov 2,
 * 5:10 AM. 5 log checks in a row found none while the service kept logging.
 * Closes on its own Nov 3 unless seen again."; null for any other finding.
 */
function stoppedWords(f: LogFinding, now = Date.now()): string | null {
  if (f.status !== "stopped" || !f.activity) return null;
  const since = f.last_seen ? ` since ${formatDate(f.last_seen, { time: true })}` : "";
  return `Stopped: no matching line${since}. ${plural(f.activity.quiet_checks, "log check")} in a row found none while the service kept logging.${closesWords(f, now)}`;
}

/** Why a stopped finding closes sooner than the default, when a change explains it. */
function changeWords(f: LogFinding): string | null {
  const c = f.activity?.change;
  if (!c || f.quiet_basis !== "change") return null;
  const what = c.kind === "deploy" ? "a deploy of" : "a change merged in";
  return `It stopped after ${what} ${c.repo}${c.title ? ` (${c.title})` : ""} on ${formatDate(c.at, { time: true })}, so it closes after ${plural(f.quiet_days ?? 1, "day")} without a line instead of 3.`;
}

/** No matching line lately, but the service itself went quiet: said, never guessed. */
function cantTellWords(f: LogFinding): string | null {
  const a = f.activity;
  if (!a || a.state !== "unknown" || (f.status !== "new" && f.status !== "acknowledged")) return null;
  return `No matching line in the last ${plural(a.quiet_checks, "log check")}, but the service itself wrote little or nothing then, so CoderHelm can't tell whether the error stopped. It stays open until the service logs again.`;
}

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message && !/^API \d+/.test(e.message) ? e.message : fallback;
}

function matches(f: LogFinding, q: string): boolean {
  if (!q) return true;
  const hay = `${f.title} ${f.summary} ${f.log_group} ${f.error_pattern}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

/** UTC hour → "22:00 UTC (6 PM here)". */
function hourLabel(h: number): string {
  const d = new Date(Date.UTC(2026, 0, 1, h));
  const local = d.toLocaleTimeString([], { hour: "numeric" });
  return `${String(h).padStart(2, "0")}:00 UTC (${local} here)`;
}

export default function LogsGuarded() {
  return (
    <RoleGuard need="recommendations">
      <Suspense
        fallback={
          <Page>
            <PageHeader title="Logs" />
            <div className="mt-6">
              <ListSkeleton />
            </div>
          </Page>
        }
      >
        <LogsPage />
      </Suspense>
    </RoleGuard>
  );
}

function LogsPage() {
  // ?q= search, ?status= one status, ?severity=, ?group= one log group,
  // ?finding= the open row, ?auto=1 the automatic fix PR settings,
  // ?incident= one incident and its findings (where a card links).
  const [params, setParams] = useListParams({ q: "", status: "all", severity: "", group: "", finding: "", auto: "", incident: "" });
  const q = params.q.trim();
  const status = (STATUS_ORDER as string[]).includes(params.status) ? (params.status as LogFindingStatus) : "all";
  const severity = params.severity in SEVERITY_LOOK ? (params.severity as LogSeverity) : "";
  const { toast } = useToast();

  const [data, setData] = useKept<LogFindingsList | null>("logs", null);
  const [error, setError] = useState(false);
  const { can } = useCan();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [autofix, setAutofix] = useState<LogAutofixState | null>(null);
  const [fixing, setFixing] = useState<LogFinding | null>(null);
  const [busy, setBusy] = useState("");
  const settingsButton = useRef<HTMLButtonElement>(null);

  const load = useCallback(() => {
    api
      .listLogFindings()
      .then((d) => {
        setData(d);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);
  const loadAutofix = useCallback(() => {
    api.getLogAutofix().then(setAutofix).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    loadAutofix();
    api.listRepos().then((d) => setRepos(d.repos.filter((r) => r.enabled))).catch(() => {});
  }, [load, loadAutofix]);

  // A fix's status follows its run: refresh while any is moving.
  const moving = !!data?.findings.some((f) => f.status === "fixing");
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [moving, load]);

  // Automatic fixes are alert settings; acting on a finding is its own
  // capability; remembering one writes team memory.
  const canEditAutofix = can("alerts");
  const canAct = can("recommendations");
  const canRemember = can("memory");

  const findings = useMemo(() => data?.findings ?? [], [data]);
  // Findings with one cause are one incident: one row, one card, one fix.
  const incidents = useMemo(() => incidentsOf(findings), [findings]);
  const incident = params.incident ? incidents.get(params.incident) ?? null : null;
  const searched = useMemo(
    () =>
      findings
        .filter((f) => matches(f, q))
        .filter((f) => !severity || f.severity === severity)
        .filter((f) => !params.group || f.log_group === params.group)
        .filter((f) => !params.incident || f.incident_id === params.incident),
    [findings, q, severity, params.group, params.incident],
  );
  const counts = useMemo(() => {
    const c: Record<LogFindingStatus, number> = { new: 0, acknowledged: 0, fixing: 0, stopped: 0, fixed: 0, ignored: 0 };
    for (const f of searched) c[f.status] += 1;
    return c;
  }, [searched]);
  const shown = useMemo(
    () =>
      (status === "all" ? searched : searched.filter((f) => f.status === status)).sort(
        (a, b) =>
          STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
          SEVERITY_LOOK[b.severity].rank - SEVERITY_LOOK[a.severity].rank ||
          b.last_seen.localeCompare(a.last_seen),
      ),
    [searched, status],
  );
  // Outside one incident's view, an incident's findings fold into its row,
  // placed where its first finding would be.
  const rows = useMemo(() => {
    const out: ({ kind: "finding"; f: LogFinding } | { kind: "incident"; inc: LogIncident; members: LogFinding[] })[] = [];
    const placed = new Set<string>();
    for (const f of shown) {
      const inc = !params.incident && f.incident_id ? incidents.get(f.incident_id) : undefined;
      if (!inc) {
        out.push({ kind: "finding", f });
        continue;
      }
      if (placed.has(inc.id)) continue;
      placed.add(inc.id);
      out.push({ kind: "incident", inc, members: shown.filter((m) => m.incident_id === inc.id) });
    }
    return out;
  }, [shown, incidents, params.incident]);
  const filtered = !!(q || status !== "all" || severity || params.group || params.incident);
  const clear = () => setParams({ q: "", status: "all", severity: "", group: "", incident: "" });

  const setStatus = async (f: LogFinding, action: "ignore" | "acknowledge" | "reopen") => {
    setBusy(`${action}:${f.rec_id}`);
    try {
      await api.setLogFindingStatus(f.rec_id, action);
      toast(action === "ignore" ? "Finding ignored" : action === "acknowledge" ? "Finding acknowledged" : "Finding reopened");
      load();
    } catch (e) {
      toast(errorText(e, "Could not update the finding"), "error");
    } finally {
      setBusy("");
    }
  };

  // One click on a repo CoderHelm offered: the fix starts there, and the
  // choice is saved for the log group when this person may save it.
  const fixIn = async (f: LogFinding, repo: string) => {
    setBusy(`fix:${f.rec_id}`);
    try {
      await api.createLogFix(f.rec_id, { repo, remember: canRemember });
      toast(canRemember ? `Fix run started in ${repo}. Saved for ${f.log_group}.` : `Fix run started in ${repo}`);
      load();
    } catch (e) {
      toast(errorText(e, "Could not start the fix run. Try again."), "error");
    } finally {
      setBusy("");
    }
  };

  const groups = data?.log_groups ?? [];
  const openSettings = (v: boolean) => setParams({ auto: v ? "1" : "" }, { replace: true });
  const showAutofix = !!autofix && !(data && !data.aws_connected);

  return (
    <Page testId="logs-page">
      <PageHeader
        title="Logs"
        lead={
          <>
            Errors CoderHelm found in your AWS logs. It watches for new errors every few minutes and works out the cause:
            findings with one cause are one incident. Create a fix PR from any finding, or let CoderHelm open one for
            new findings.
          </>
        }
        actions={
          <Link href="/settings/integrations/aws" className={secondaryButton}>
            AWS settings
          </Link>
        }
      />

      {/* Automatic fix PRs: always in view, above the list. */}
      {showAutofix && autofix && (
        <AutofixCard
          state={autofix}
          canEdit={canEditAutofix}
          settingsOpen={!!params.auto}
          settingsButton={settingsButton}
          onOpenSettings={() => openSettings(!params.auto)}
          onSaved={(a) => setAutofix((prev) => (prev ? { ...prev, autofix: a } : prev))}
        />
      )}
      {params.auto && autofix && (
        <AutofixPanel
          initial={autofix.autofix}
          runsToday={autofix.runs_today}
          postsTo={autofix.posts_to}
          groups={groups}
          repos={repos}
          canEdit={canEditAutofix}
          onSaved={(a) => setAutofix((prev) => (prev ? { ...prev, autofix: a } : prev))}
          onClose={() => {
            openSettings(false);
            settingsButton.current?.focus();
          }}
        />
      )}

      {data && !data.aws_connected ? (
        <div className="mt-6">
          <ListEmpty
            title="Connect AWS to see log findings"
            action={
              <Link href="/settings/integrations/aws" className={primaryButton}>
                Connect AWS in Settings
              </Link>
            }
          >
            CoderHelm reads the CloudWatch log groups you choose with a read-only role, finds errors worth fixing, and
            can open a fix PR for them.
          </ListEmpty>
        </div>
      ) : (
        <>
          {(data?.analysis_failing ?? []).map((a) => (
            <div key={a.account_id} className="mt-6">
              <Callout
                variant="error"
                testId="analysis-failing"
                title={`Log checks are failing for AWS account ${a.account_id}`}
                actions={
                  <Link href="/settings/integrations/aws" className={secondaryButton}>
                    Open AWS settings
                  </Link>
                }
              >
                {a.last_ok_at ? `The last check that worked was ${formatDate(a.last_ok_at)}. ` : "No check has worked yet. "}
                Until checks work again, findings in this account don&apos;t update or resolve on their own. Cause: {a.reason}.
              </Callout>
            </div>
          ))}
          <ListToolbar
            className="mt-6 mb-4"
            search={{
              value: params.q,
              onChange: (v) => setParams({ q: v }, { replace: true }),
              placeholder: "Search by title, error or log group",
              label: "Search findings",
            }}
            status={{
              label: "Show findings",
              value: status,
              onChange: (v) => setParams({ status: v }),
              options: [
                { value: "all", label: GROUP_LABEL.all, count: searched.length },
                ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LOOK[s].label, count: counts[s], tone: STATUS_LOOK[s].tone })),
              ],
            }}
            onClear={filtered ? clear : undefined}
          />
          {/* Severity and log group: the list's second row of filters, right under the toolbar. */}
          <div className="-mt-2 mb-4" data-testid="logs-filters">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Select
                aria-label="Severity"
                value={severity}
                onChange={(v) => setParams({ severity: v })}
                options={[
                  { value: "", label: "All severities" },
                  { value: "critical", label: "Critical" },
                  { value: "warning", label: "Warning" },
                  { value: "info", label: "Info" },
                ]}
              />
              {groups.length > 1 && (
                <Select
                  aria-label="Log group"
                  value={params.group}
                  onChange={(v) => setParams({ group: v })}
                  options={[{ value: "", label: "All log groups" }, ...groups.map((g) => ({ value: g, label: g }))]}
                  className="sm:max-w-[20rem]"
                />
              )}
            </div>
          </div>

          {incident && <IncidentPanel inc={incident} onClose={() => setParams({ incident: "", finding: "" })} />}
          {!data && !error ? (
            <ListSkeleton rows={4} label="Loading findings" />
          ) : error && !data ? (
            <ListError title="Could not load the findings" onRetry={load} />
          ) : findings.length === 0 ? (
            <ListEmpty title="No findings yet">
              New ones appear here after each analysis of the log groups you chose in{" "}
              <Link href="/settings/integrations/aws" className={linkButton}>
                AWS settings
              </Link>
              .
            </ListEmpty>
          ) : shown.length === 0 ? (
            <ListEmpty title={q ? `No findings match “${q}”` : "No findings here"} onClear={clear} />
          ) : (
            <List label="Log findings">
              {rows.map((r) =>
                r.kind === "incident" ? (
                  <IncidentRow
                    key={`inc-${r.inc.id}`}
                    inc={r.inc}
                    members={r.members}
                    open={params.finding === `incident:${r.inc.id}`}
                    onOpenChange={(v) => setParams({ finding: v ? `incident:${r.inc.id}` : "" }, { replace: true })}
                    onShow={() => setParams({ incident: r.inc.id, finding: r.inc.lead })}
                  />
                ) : (
                <FindingRow
                  key={r.f.rec_id}
                  f={r.f}
                  autofix={autofix?.autofix ?? null}
                  onAutofixSettings={() => openSettings(true)}
                  canAct={canAct}
                  busy={busy}
                  open={params.finding === r.f.rec_id}
                  onOpenChange={(v) => setParams({ finding: v ? r.f.rec_id : "" }, { replace: true })}
                  onFix={() => setFixing(r.f)}
                  onFixIn={(repo) => fixIn(r.f, repo)}
                  onStatus={(a) => setStatus(r.f, a)}
                  onRepoSettings={() => openSettings(true)}
                />
                ),
              )}
            </List>
          )}
        </>
      )}

      <Modal
        open={!!fixing}
        onOpenChange={(v) => !v && setFixing(null)}
        title="Create a fix PR"
        description="CoderHelm starts a run with this finding, its log lines and the recommendation, and opens a pull request for review."
      >
        {fixing && (
          <CreateFixForm
            onCancel={() => setFixing(null)}
            finding={fixing}
            repos={repos}
            canRemember={canRemember}
            onDone={() => {
              setFixing(null);
              load();
            }}
          />
        )}
      </Modal>
    </Page>
  );
}

// ── Incidents ───────────────────────────────────────────────────────

const PLACE_WORDS: Record<LogPlace, string> = {
  code: "The application code",
  aws: "AWS (a managed service or a passing blip)",
  data: "Data (an index rebuild or a pipeline rerun)",
  infra: "Infrastructure as code",
  config: "A setting (config, secret or environment)",
};

/** Incidents shown as one row: more than one finding, or a cause outside the code. */
function incidentsOf(findings: LogFinding[]): Map<string, LogIncident> {
  const out = new Map<string, LogIncident>();
  for (const f of findings) {
    const inc = f.incident;
    if (!f.incident_id || !inc || out.has(f.incident_id)) continue;
    const present = findings.filter((m) => m.incident_id === f.incident_id).length;
    if (present > 1 || inc.diagnosis.place !== "code") out.set(f.incident_id, inc);
  }
  return out;
}

function IncidentRow({
  inc,
  members,
  open,
  onOpenChange,
  onShow,
}: {
  inc: LogIncident;
  members: LogFinding[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShow: () => void;
}) {
  const d = inc.diagnosis;
  const worst = members.reduce((w, f) => (SEVERITY_LOOK[f.severity].rank > SEVERITY_LOOK[w].rank ? f.severity : w), "info" as LogSeverity);
  const sev = SEVERITY_LOOK[worst];
  const recovered = !!d.recovered_at;
  const fixing = members.some((f) => f.status === "fixing");
  // Every finding of it stopped: the incident is over, not live.
  const stopped = members.length > 0 && members.every((f) => f.status === "stopped");
  const look: StatusLook = recovered
    ? { label: "Recovered", tone: "success" }
    : fixing
      ? STATUS_LOOK.fixing
      : stopped
        ? STATUS_LOOK.stopped
        : { label: "Incident", tone: "attention" };
  return (
    <ListRow
      testId={`incident-${inc.id}`}
      data={{ place: d.place, state: recovered ? "recovered" : fixing ? "fixing" : stopped ? "stopped" : "live" }}
      status={look}
      title={d.headline || members[0]?.title || "Incident"}
      titleText={d.headline}
      meta={[
        <span key="g" className="font-medium text-fg-secondary">
          {inc.log_groups.map(serviceName).join(", ")}
        </span>,
        `${plural(inc.members.length, "finding")}, one cause`,
        inc.first_seen ? `began ${timeAgo(inc.first_seen)}` : null,
        recovered ? `stopped ${timeAgo(d.recovered_at)}` : null,
      ]}
      summary={(stopped && !fixing && !recovered ? stoppedWords(members[0]) : null) ?? (inc.action || d.summary)}
      summaryTone={recovered ? "success" : fixing ? "live" : stopped ? "neutral" : "attention"}
      chips={
        <>
          <Chip tone={recovered || stopped ? "neutral" : sev.tone}>{sev.label}</Chip>
          <Chip tone="info" title="Where the fix belongs">
            {PLACE_WORDS[d.place]}
          </Chip>
        </>
      }
      actions={
        <button type="button" onClick={onShow} className={rowActionClass} aria-label={`Show the findings of ${d.headline}`}>
          Show findings
        </button>
      }
      details={<IncidentDetail inc={inc} />}
      detailsFor={`details of ${d.headline}`}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

function IncidentDetail({ inc }: { inc: LogIncident }) {
  const d = inc.diagnosis;
  return (
    <div data-testid="incident-detail">
      <DetailBlock title="What happened">
        <p className="text-fg-secondary">{d.summary}</p>
      </DetailBlock>
      {inc.action && (
        <DetailBlock title="What CoderHelm did">
          <p className="text-fg-secondary" data-testid="incident-action">{inc.action}</p>
        </DetailBlock>
      )}
      <DetailBlock title="Fix belongs in">
        <p className="text-fg-secondary">{PLACE_WORDS[d.place]}</p>
        {d.fix && (
          <p className="mt-1 text-fg-muted">
            {d.fix.change} <Code>{d.fix.path}</Code> in {d.fix.repo}
          </p>
        )}
      </DetailBlock>
      {!!d.steps.length && (
        <DetailBlock title="Also needed">
          <ul className="list-disc space-y-0.5 pl-5 text-fg-secondary">
            {d.steps.map((s) => (
              <li key={s} className="break-words">{s}</li>
            ))}
          </ul>
        </DetailBlock>
      )}
      {!!d.facts.length && (
        <DetailBlock title="What CoderHelm checked">
          <ul className="list-disc space-y-0.5 pl-5 text-fg-muted">
            {d.facts.map((s) => (
              <li key={s} className="break-words">{s}</li>
            ))}
          </ul>
        </DetailBlock>
      )}
      {!!d.permissions.length && (
        <DetailBlock title="Would check more with">
          <p className="text-fg-muted">
            {d.permissions.map((p, i) => (
              <span key={p}>
                {i > 0 && ", "}
                <Code>{p}</Code>
              </span>
            ))}{" "}
            on the read-only role (
            <Link href="/settings/integrations/aws" className={`${linkButton} !text-xs`}>
              update it in AWS settings
            </Link>
            ).
          </p>
        </DetailBlock>
      )}
      <DetailBlock title="Findings">
        <ul className="space-y-0.5 text-fg-secondary">
          {inc.members.map((m) => (
            <li key={m.rec_id} className="break-words">
              {m.title}
              {m.rec_id === inc.lead ? <span className="text-fg-muted"> (the fix starts here)</span> : null}
            </li>
          ))}
        </ul>
      </DetailBlock>
    </div>
  );
}

/** One incident above its findings (where a chat card links). */
function IncidentPanel({ inc, onClose }: { inc: LogIncident; onClose: () => void }) {
  const d = inc.diagnosis;
  return (
    <section
      aria-labelledby="incident-heading"
      className="mb-4 min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5"
      data-testid="incident-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">
            Incident · {plural(inc.members.length, "finding")}, one cause
          </p>
          <h2 id="incident-heading" className="mt-1 break-words text-base font-semibold text-fg">
            {d.headline}
          </h2>
        </div>
        <button type="button" onClick={onClose} className={`${linkButton} !text-xs`}>
          All findings
        </button>
      </div>
      <div className="mt-3">
        <IncidentDetail inc={inc} />
      </div>
    </section>
  );
}

// ── One finding ─────────────────────────────────────────────────────

function fixLink(f: LogFinding) {
  const fix = f.fix;
  if (!fix) return null;
  if (fix.pr_url && fix.pr_number) {
    return (
      <a
        href={fix.pr_url}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex items-center gap-1 rounded text-xs font-medium text-fg underline underline-offset-2 hover:text-fg-strong ${focusRing}`}
      >
        PR #{fix.pr_number}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (fix.run_id) {
    return (
      <Link href={runHref(fix.run_id)} className={`rounded text-xs font-medium text-fg underline underline-offset-2 hover:text-fg-strong ${focusRing}`}>
        Run
      </Link>
    );
  }
  return null;
}

function fixWords(f: LogFinding): string | null {
  const fix = f.fix;
  if (!fix) return null;
  const who = fix.auto ? "Started automatically" : "Started by a person";
  switch (fix.state) {
    case "starting":
      return `${who}, waiting for the run to begin.`;
    case "running":
      return `${who}. The run is working on it.`;
    case "pr_open":
      return `${who}. Pull request open, waiting for review.`;
    case "merged":
      return "The fix merged.";
    case "pr_closed":
      return "The fix PR was closed without merging.";
    case "failed":
      return "The last fix run ended without a pull request.";
    default:
      return null;
  }
}

/**
 * Whether the automatic sweep would open a fix PR for this finding under the
 * team's setting (its severity, the log group's own switch and severity, and
 * only findings first seen after it was turned on). The server decides; this
 * is the hint.
 */
function wouldAutofix(f: LogFinding, a: LogAutofix): boolean {
  if (f.status !== "new" && f.status !== "acknowledged") return false;
  if (f.fix || (f.auto && f.auto.status !== "waiting")) return false;
  const own = a.overrides.find((o) => o.log_group === f.log_group);
  if (own?.auto === false || (a.scope === "listed" && own?.auto !== true)) return false;
  if (!meetsSeverity(f.severity, own?.min_severity ?? a.min_severity)) return false;
  if (a.enabled && a.enabled_at && f.first_seen && f.first_seen < a.enabled_at) return false;
  return true;
}

function FindingRow({
  f,
  autofix,
  onAutofixSettings,
  canAct,
  busy,
  open,
  onOpenChange,
  onFix,
  onFixIn,
  onStatus,
  onRepoSettings,
}: {
  f: LogFinding;
  autofix: LogAutofix | null;
  onAutofixSettings: () => void;
  canAct: boolean;
  busy: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFix: () => void;
  onFixIn: (repo: string) => void;
  onStatus: (action: "ignore" | "acknowledge" | "reopen") => void;
  onRepoSettings: () => void;
}) {
  const look = STATUS_LOOK[f.status] ?? STATUS_LOOK.new;
  const sev = SEVERITY_LOOK[f.severity] ?? SEVERITY_LOOK.info;
  const stopped = f.status === "stopped";
  const canFix = canAct && f.status !== "fixing" && f.status !== "fixed" && f.status !== "ignored";
  const link = fixLink(f);
  // The repos CoderHelm couldn't choose between, best first: one click each.
  const offered = canFix && !stopped ? (f.repo_ask?.candidates ?? []).slice(0, 3) : [];
  const autoNote = offered.length
    ? `Which repo is this log group's code in? ${f.repo_ask?.reason ?? ""}`.trim()
    : f.auto && f.auto.status !== "started" && f.status !== "fixing"
      ? `Not started automatically: ${f.auto.reason}.`
      : null;

  return (
    <ListRow
      testId={`finding-${f.rec_id}`}
      data={{ status: f.status, severity: f.severity, activity: f.activity?.state ?? "" }}
      status={look}
      title={f.title}
      titleText={f.title}
      quiet={f.status === "ignored" || (f.status === "fixed" && !!f.resolved_at)}
      meta={[
        <span key="g" title={f.log_group} className="font-medium text-fg-secondary">
          {serviceName(f.log_group)}
        </span>,
        typeof f.error_count === "number" && f.error_count > 0 ? `${plural(f.error_count, "line")} in the last analysis` : null,
        f.first_seen ? `first seen ${timeAgo(f.first_seen)}` : null,
        f.last_seen ? `last seen ${timeAgo(f.last_seen)}` : null,
        f.reopened_at ? `seen again ${timeAgo(f.reopened_at)} after it was resolved` : null,
        f.repo ? (
          <span key="r">
            {f.repo}
            {f.repo_learned && !f.fix ? " (learned)" : ""}
          </span>
        ) : null,
      ]}
      summary={(stopped ? stoppedWords(f) : null) ?? fixWords(f) ?? autoNote ?? cantTellWords(f) ?? quietWords(f) ?? undefined}
      summaryTone={stopped ? "neutral" : f.fix ? (f.fix.state === "merged" ? "success" : f.fix.state === "failed" || f.fix.state === "pr_closed" ? "attention" : "live") : offered.length ? "attention" : "muted"}
      chips={
        <>
          {/* A resolved or stopped finding's severity is history: shown, not alarming. */}
          <Chip
            tone={f.status === "fixed" || f.status === "ignored" || stopped ? "neutral" : sev.tone}
            title={stopped ? `${sev.label} while it was happening` : undefined}
          >
            {sev.label}
          </Chip>
          <StatusText look={look} />
          {f.fix?.auto && <Chip tone="info" title="Started automatically from this finding">Auto</Chip>}
          {link}
          {autofix && wouldAutofix(f, autofix) &&
            (autofix.enabled ? (
              <span className="text-xs text-info" data-testid="autofix-hint" data-state="on">
                Would get a fix PR automatically
              </span>
            ) : (
              <button
                type="button"
                onClick={onAutofixSettings}
                className={`rounded text-xs font-medium text-info underline underline-offset-2 hover:text-info-strong ${focusRing}`}
                data-testid="autofix-hint"
                data-state="off"
              >
                Turn on automatic fixes
              </button>
            ))}
        </>
      }
      // One visible action; the rest in the row's menu. A stopped finding
      // has none: a fix PR for an error that isn't happening is a person's
      // call, from the menu.
      actions={
        offered.length ? (
          <button
            type="button"
            onClick={() => onFixIn(offered[0].repo)}
            disabled={!!busy}
            className={rowActionClass}
            title={offered[0].reason}
            aria-label={`Fix ${f.title} in ${offered[0].repo}`}
            data-testid="repo-choice"
          >
            Fix in {offered[0].repo}
          </button>
        ) : canFix && !stopped ? (
          <button type="button" onClick={onFix} className={rowActionClass} aria-label={`Create fix PR for ${f.title}`}>
            Create fix PR
          </button>
        ) : canAct && f.status === "ignored" ? (
          <button type="button" onClick={() => onStatus("reopen")} disabled={!!busy} className={rowActionClass}>
            Reopen
          </button>
        ) : undefined
      }
      menu={[
        ...offered.slice(1).map((c) => ({ label: `Fix in ${c.repo}`, hint: c.reason, onSelect: () => onFixIn(c.repo), disabled: !!busy })),
        ...(offered.length ? [{ label: "Choose another repo", onSelect: onFix }] : []),
        ...(canFix && stopped ? [{ label: "Create fix PR anyway", hint: "The error stopped", onSelect: onFix }] : []),
        ...(canAct && f.status === "new" ? [{ label: "Acknowledge", onSelect: () => onStatus("acknowledge"), disabled: !!busy }] : []),
        ...(canAct && f.status !== "ignored" && f.status !== "fixing" && f.status !== "fixed"
          ? [{ label: stopped ? "Close now" : "Ignore", onSelect: () => onStatus("ignore"), disabled: !!busy }]
          : []),
        ...(f.console_url
          ? [{ label: "Open logs in CloudWatch", hint: "New tab", onSelect: () => window.open(f.console_url ?? undefined, "_blank", "noopener,noreferrer") }]
          : []),
      ]}
      menuLabel={`More actions for ${f.title}`}
      details={<FindingDetail f={f} canAct={canAct} canFix={canFix} onFixIn={onFixIn} onStatus={onStatus} busy={busy} onRepoSettings={onRepoSettings} />}
      detailsFor={`details of ${f.title}`}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

function FindingDetail({
  f,
  canAct,
  canFix,
  busy,
  onFixIn,
  onStatus,
  onRepoSettings,
}: {
  f: LogFinding;
  canAct: boolean;
  canFix: boolean;
  busy: string;
  onFixIn: (repo: string) => void;
  onStatus: (action: "ignore" | "acknowledge" | "reopen") => void;
  onRepoSettings: () => void;
}) {
  const inc = f.incident;
  const a = f.activity;
  const stopped = f.status === "stopped" && !!a;
  const cantTell = cantTellWords(f);
  const ask = canFix && f.status !== "stopped" ? f.repo_ask : null;
  return (
    <>
      {stopped && a && (
        <DetailBlock title="Stopped">
          <ul className="list-disc space-y-0.5 pl-5 text-fg-secondary" data-testid="finding-stopped">
            <li>The last matching line was {formatDate(f.last_seen, { time: true })}.</li>
            <li>
              {plural(a.quiet_checks, "log check")} in a row since found none
              {a.checked_at ? ` (the latest ${timeAgo(a.checked_at)})` : ""}, while the service kept logging.
            </li>
            {volumeWords(a) && <li>{volumeWords(a)}</li>}
            {changeWords(f) && a.change && (
              <li>
                {changeWords(f)}{" "}
                {a.change.url && (
                  <a href={a.change.url} target="_blank" rel="noreferrer" className={`${linkButton} !text-xs gap-1`}>
                    See the change
                    <ExternalLinkIcon />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
              </li>
            )}
            {closesWords(f) && <li>{closesWords(f).trim()}</li>}
            <li>If a matching line is seen again, it is a live finding again.</li>
          </ul>
        </DetailBlock>
      )}
      {cantTell && (
        <DetailBlock title="Still happening?">
          <p className="text-fg-secondary" data-testid="finding-cant-tell">{cantTell}</p>
        </DetailBlock>
      )}
      {ask && ask.candidates.length > 0 && (
        <DetailBlock title="Which repo">
          <p className="text-fg-secondary">{ask.reason} Choose one and the fix starts there.</p>
          <ul className="mt-2 space-y-1.5" data-testid="repo-ask">
            {ask.candidates.map((c) => (
              <li key={c.repo} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <button type="button" onClick={() => onFixIn(c.repo)} disabled={!!busy} className={rowActionClass} aria-label={`Fix in ${c.repo}`}>
                  Fix in {c.repo}
                </button>
                <span className="min-w-0 break-words text-xs text-fg-muted">{c.reason}</span>
              </li>
            ))}
          </ul>
        </DetailBlock>
      )}
      <DetailBlock title="What's wrong">
        <p className="text-fg-secondary">{f.summary}</p>
      </DetailBlock>
      {inc && (inc.members.length > 1 || inc.diagnosis.place !== "code") && (
        <DetailBlock title="Cause">
          <p className="text-fg-secondary" data-testid="finding-cause">{inc.diagnosis.summary}</p>
          {inc.action && <p className="mt-1 text-fg-muted">{inc.action}</p>}
        </DetailBlock>
      )}
      {f.repo_learned && f.repo && (
        <DetailBlock title="Repo">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="finding-learned">
            <Chip tone="info" title={f.repo_learned.reason}>Learned</Chip>
            <span className="text-fg-secondary">{f.repo}</span>
            <button type="button" onClick={onRepoSettings} className={`${linkButton} !text-xs`}>
              Change
            </button>
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            CoderHelm saved this repo for {f.log_group} on {formatDate(f.repo_learned.at)}: {f.repo_learned.reason}
          </p>
        </DetailBlock>
      )}
      <DetailBlock title="Log group">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Code>{f.log_group}</Code>
          {f.console_url && (
            <a
              href={f.console_url}
              target="_blank"
              rel="noreferrer"
              className={`${linkButton} !text-xs gap-1`}
              aria-label={`Open logs for ${f.log_group} in CloudWatch (opens in a new tab)`}
            >
              Open logs
              <ExternalLinkIcon />
            </a>
          )}
        </div>
        {!!f.log_streams?.length && (
          <ul className="mt-2 space-y-0.5 text-xs text-fg-muted" aria-label="Log streams with matching lines">
            {f.log_streams.map((s) => (
              <li key={s.log_stream} className="min-w-0 break-words">
                <Code>{s.log_stream}</Code> {plural(s.lines, "line")}
              </li>
            ))}
          </ul>
        )}
      </DetailBlock>
      {!!f.also_in?.length && (
        <DetailBlock title="Same error in other log groups">
          <ul className="space-y-0.5 text-xs text-fg-muted">
            {f.also_in.map((g) => (
              <li key={g.log_group} className="min-w-0 break-words">
                <Code>{g.log_group}</Code> {plural(g.lines, "line")}
              </li>
            ))}
          </ul>
        </DetailBlock>
      )}
      {quietWords(f) && (
        <DetailBlock title="Quiet">
          <p className="text-fg-secondary" data-testid="finding-quiet">{quietWords(f)}</p>
        </DetailBlock>
      )}
      {f.suggested_action && (
        <DetailBlock title="Recommendation">
          <p className="text-fg-secondary">{f.suggested_action}</p>
        </DetailBlock>
      )}
      {f.suspected_location && (
        <DetailBlock title="Suspected code location">
          <Code>{f.suspected_location}</Code>
        </DetailBlock>
      )}
      {f.error_pattern && (
        <DetailBlock title="Error pattern">
          <CodeBlock code={f.error_pattern} label="Error pattern" wrap maxHeightClass="max-h-40" />
        </DetailBlock>
      )}
      {canAct && <Samples id={f.rec_id} />}
      {f.auto && (
        <DetailBlock title="Automatic fix">
          {f.auto.status === "started" ? "Started automatically for this finding." : `Not started: ${f.auto.reason}.`}
        </DetailBlock>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {f.seen_count ? <span>{plural(f.seen_count, "matching line")} since first seen</span> : null}
        {f.plan_id && (
          <Link href={`/plans/detail?id=${encodeURIComponent(f.plan_id)}`} className={`${linkButton} !text-xs`}>
            Its plan
          </Link>
        )}
        {canAct && f.status === "new" && (
          <button type="button" onClick={() => onStatus("acknowledge")} disabled={!!busy} className={`${linkButton} !text-xs`}>
            Acknowledge
          </button>
        )}
        {canAct && f.status === "acknowledged" && (
          <button type="button" onClick={() => onStatus("reopen")} disabled={!!busy} className={`${linkButton} !text-xs`}>
            Mark as new
          </button>
        )}
      </div>
    </>
  );
}

/** Recent lines of the error, read live (and scrubbed) when the row opens. */
function Samples({ id }: { id: string }) {
  const [state, setState] = useState<{ lines: LogSample[]; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .logFindingSamples(id)
      .then((r) => live && setState({ lines: r.samples, error: r.error }))
      .catch(() => live && setState({ lines: [], error: "Could not read the log lines." }));
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <DetailBlock title="Sample log lines">
      {!state ? (
        <p role="status" className="text-fg-subtle">
          Reading recent lines…
        </p>
      ) : state.lines.length === 0 ? (
        <p className="text-fg-subtle">{state.error ?? "No matching lines in the last 24 hours."}</p>
      ) : (
        <>
          <CodeBlock
            testId="sample-lines"
            code={state.lines.map((l) => `${l.timestamp}  ${l.message}`).join("\n")}
            label="Sample log lines"
            wrap
            maxHeightClass="max-h-56"
          />
          <p className="mt-1 text-xs text-fg-muted">Secrets, emails and card numbers are hidden. These lines are read live and not stored.</p>
        </>
      )}
    </DetailBlock>
  );
}

// ── Create fix PR ───────────────────────────────────────────────────

function CreateFixForm({
  finding,
  repos,
  canRemember,
  onDone,
  onCancel,
}: {
  onCancel: () => void;
  finding: LogFinding;
  repos: Repo[];
  canRemember: boolean;
  onDone: () => void;
}) {
  const { toast } = useToast();
  // CoderHelm works the repo out (a saved mapping, or the evidence); a
  // person's own pick always stands.
  const [resolution, setResolution] = useState<RepoResolution | null>(null);
  const [resolving, setResolving] = useState(true);
  const [repo, setRepo] = useState("");
  const [touched, setTouched] = useState(false);
  const [remember, setRemember] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api
      .getLogFindingRepo(finding.rec_id)
      .then((r) => {
        if (!live) return;
        setResolution(r);
        if (r.repo) setRepo((prev) => prev || r.repo!);
        // Remembering defaults on only when CoderHelm is sure and nothing is saved yet.
        setRemember(isSure(r) && r.source !== "saved");
      })
      .catch(() => live && setResolution(null))
      .finally(() => live && setResolving(false));
    return () => {
      live = false;
    };
  }, [finding.rec_id]);

  const choose = (name: string) => {
    setTouched(true);
    setRepo(name);
  };
  const saved = resolution?.source === "saved" ? resolution.repo : (resolution?.saved ?? null);
  const showRemember = canRemember && !!repo && repo !== saved;

  const start = async (pick?: RunOnPick) => {
    if (!repo) return;
    setSending(true);
    setError("");
    try {
      await api.createLogFix(finding.rec_id, { repo, remember: showRemember && remember, ...(pick?.where ? { where: pick.where } : {}) });
      toast(pick?.label ? `Fix run started in ${repo}, on ${pick.label}` : `Fix run started in ${repo}`);
      onDone();
    } catch (err) {
      setError(errorText(err, "Could not start the fix run. Try again."));
    } finally {
      setSending(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void start();
  };

  return (
    <form id="create-fix-form" onSubmit={submit} className="flex flex-col gap-4">
      <div className="min-w-0 rounded-lg border border-line bg-canvas p-3 text-sm">
        <p className="font-medium text-fg">{finding.title}</p>
        <p className="mt-0.5 text-xs text-fg-muted"><Code>{finding.log_group}</Code></p>
      </div>
      <div className="min-w-0">
        <label htmlFor="fix-repo" className="mb-1 block text-sm font-medium text-fg-secondary">
          Repository
        </label>
        <ResolvedRepo
          id="fix-repo"
          label="Repository"
          resolution={resolution}
          loading={resolving && !touched}
          repos={repos}
          selected={repo}
          onSelect={choose}
        />
      </div>
      {showRemember && (
        <label className="flex min-w-0 items-start gap-2 text-sm text-fg-secondary">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-1" />
          <span className="min-w-0 break-words">Always use this repo for {finding.log_group}</span>
        </label>
      )}
      {error && <Callout variant="error">{error}</Callout>}
      <ModalFooter>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancel
        </button>
        <RunOnButton kind="alert" repo={repo || undefined} verb="Start fix run" onRun={start} disabled={!repo} busy={sending} busyLabel="Starting…" testId="log-fix-start" />
      </ModalFooter>
    </form>
  );
}

// ── Automatic fix PRs ───────────────────────────────────────────────

type Override = LogAutofix["overrides"][number];

/**
 * The card above the list. Off: what turning it on does, with Turn on (for
 * admins) and Change what counts. On: one line with what qualifies, today's
 * count of the daily limit, where PRs post and Settings.
 */
function AutofixCard({
  state,
  canEdit,
  settingsOpen,
  settingsButton,
  onOpenSettings,
  onSaved,
}: {
  state: LogAutofixState;
  canEdit: boolean;
  settingsOpen: boolean;
  settingsButton: React.RefObject<HTMLButtonElement | null>;
  onOpenSettings: () => void;
  onSaved: (a: LogAutofix) => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const a = state.autofix;
  const p = state.posts_to;
  const where = channelNames(p);

  const turnOn = async () => {
    setSaving(true);
    try {
      const r = await api.saveLogAutofix(autofixBody({ ...a, enabled: true }));
      onSaved(r.autofix);
      toast("Automatic fix PRs are on");
    } catch (e) {
      toast(errorText(e, "Could not turn on automatic fix PRs. Try again."), "error");
    } finally {
      setSaving(false);
    }
  };

  const settings = (label: string, className: string) => (
    <button
      ref={settingsButton}
      type="button"
      onClick={onOpenSettings}
      aria-expanded={settingsOpen}
      aria-controls="autofix-panel"
      className={className}
      data-testid="autofix-settings"
    >
      {label}
    </button>
  );

  if (a.enabled) {
    const dot = <span aria-hidden="true" className="hidden text-fg-muted sm:inline">·</span>;
    return (
      <section
        aria-label="Automatic fix PRs"
        className="mt-6 flex min-w-0 flex-col items-start gap-x-2 gap-y-1 rounded-lg border border-good-line sm:flex-row sm:flex-wrap sm:items-center bg-good-soft px-4 py-2.5 text-sm text-fg"
        data-testid="autofix-card"
        data-state="on"
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-good-solid" />
          <span>
            <span className="font-medium text-good-strong">On:</span> {findingsWord(a.min_severity)} get a fix PR automatically
          </span>
        </span>
        {dot}
        <span data-testid="autofix-today">
          {Math.min(state.runs_today, a.daily_cap)} of {a.daily_cap} today
        </span>
        {dot}
        {where ? (
          <span className="min-w-0">posted to {where}</span>
        ) : (
          <span className="min-w-0 text-warn-strong">
            not posted anywhere (
            <Link href="/alerts/routes/#alert-settings" className={`${linkButton} !text-sm`}>
              set up an alerts channel
            </Link>
            )
          </span>
        )}
        {dot}
        {settings(settingsOpen ? "Hide settings" : "Settings", `${linkButton} !text-sm`)}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="autofix-card-heading"
      className="mt-6 min-w-0 rounded-lg border border-info-line bg-info-soft p-4 sm:p-5"
      data-testid="autofix-card"
      data-state="off"
    >
      <h2 id="autofix-card-heading" className="text-base font-semibold text-fg">
        Automatic fix PRs are off.
      </h2>
      <p className="mt-1 max-w-prose text-sm text-fg-secondary">
        Turn them on and CoderHelm opens a fix pull request for {everyFindingWord(a.min_severity)}, up to {a.daily_cap} a day
        {where ? `, and posts it to ${where}${p?.mode === "team" ? ", where production alerts post" : ""}` : ""}. Nothing merges without a person&apos;s approval.
      </p>
      {!where && (
        <div className="mt-2">
          <PostsTo p={p} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {canEdit ? (
          <>
            <button type="button" onClick={turnOn} disabled={saving} className={primaryButton} data-testid="autofix-turn-on">
              {saving ? "Turning on…" : "Turn on"}
            </button>
            {settings("Change what counts", secondaryButton)}
          </>
        ) : (
          <>
            <p className="text-sm text-fg-muted">Only an admin or the owner can turn them on.</p>
            {settings("See the settings", `${linkButton} !text-sm`)}
          </>
        )}
      </div>
    </section>
  );
}

/** The body sent on save: only groups with something of their own. */
function autofixBody(a: LogAutofix): LogAutofix {
  return {
    enabled: a.enabled,
    min_severity: a.min_severity,
    daily_cap: a.daily_cap,
    scope: a.scope,
    quiet_hours: a.quiet_hours,
    overrides: a.overrides
      .filter((o) => o.repo || o.auto !== null || o.min_severity !== null)
      .sort((x, y) => x.log_group.localeCompare(y.log_group))
      .map((o) => ({ log_group: o.log_group, repo: o.repo, auto: o.auto, min_severity: o.min_severity })),
  };
}

function AutofixPanel({
  initial,
  runsToday,
  postsTo,
  groups,
  repos,
  canEdit,
  onSaved,
  onClose,
}: {
  initial: LogAutofix;
  runsToday: number;
  postsTo: LogPostsTo | undefined;
  groups: string[];
  repos: Repo[];
  canEdit: boolean;
  onSaved: (a: LogAutofix) => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [a, setA] = useState<LogAutofix>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<LogAutofix>) => setA((prev) => ({ ...prev, ...patch }));

  // Every known log group gets a row, with its saved override if any.
  const rows: Override[] = useMemo(() => {
    const names = [...new Set([...a.overrides.map((o) => o.log_group), ...groups])].sort();
    return names.map((g) => a.overrides.find((o) => o.log_group === g) ?? { log_group: g, repo: "", auto: null, min_severity: null });
  }, [a.overrides, groups]);
  const setRow = (g: string, patch: Partial<Override>) =>
    setA((prev) => {
      const existing = prev.overrides.find((o) => o.log_group === g) ?? { log_group: g, repo: "", auto: null, min_severity: null };
      const next = { ...existing, ...patch };
      return { ...prev, overrides: [...prev.overrides.filter((o) => o.log_group !== g), next] };
    });

  const dirty = JSON.stringify(autofixBody(a)) !== JSON.stringify(autofixBody(initial));
  const capOk = Number.isInteger(a.daily_cap) && a.daily_cap >= 1 && a.daily_cap <= 20;
  const mapped = rows.filter((r) => r.repo).length;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const r = await api.saveLogAutofix(autofixBody(a));
      onSaved(r.autofix);
      setA(r.autofix);
      toast(r.autofix.enabled ? "Automatic fix PRs are on" : "Automatic fix PR settings saved");
    } catch (e) {
      setError(errorText(e, "Could not save. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const disabled = !canEdit;
  return (
    <section id="autofix-panel" aria-labelledby="autofix-heading" className="mt-6 min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5" data-testid="autofix-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="autofix-heading" className="text-base font-semibold text-fg">
            Automatic fix PRs
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">
            After each analysis, CoderHelm can start a fix run for new findings and open a PR for review. Each run says
            it started automatically. Nothing merges without a person&apos;s approval.
          </p>
        </div>
        <button type="button" onClick={onClose} className={`${linkButton} !text-xs`}>
          Close
        </button>
      </div>

      {!canEdit && (
        <p className="mt-3 text-sm text-fg-subtle">Only an admin or the owner can change these settings.</p>
      )}

      {/* The main control, read as one sentence. */}
      <div className="mt-4 min-w-0 rounded-lg border border-line bg-inset p-4" data-testid="autofix-main">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-fg">
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={a.enabled}
              disabled={disabled}
              onChange={(e) => set({ enabled: e.target.checked })}
              data-testid="autofix-enabled"
            />
            Open fix PRs automatically for:
          </label>
          <Select
            aria-label="Open fix PRs automatically for"
            value={a.min_severity}
            disabled={disabled}
            onChange={(v) => set({ min_severity: v as LogSeverity })}
            options={AUTOFIX_SEVERITY_OPTIONS}
          />
          <span className="flex items-center gap-2">
            <label htmlFor="autofix-cap">Up to</label>
            <input
              id="autofix-cap"
              type="number"
              min={1}
              max={20}
              value={Number.isNaN(a.daily_cap) ? "" : a.daily_cap}
              disabled={disabled}
              onChange={(e) => set({ daily_cap: e.target.value === "" ? NaN : Number(e.target.value) })}
              aria-label="Most fix PRs a day"
              aria-describedby="autofix-cap-help"
              className={`${inputClass} !w-20`}
            />
            <span>a day</span>
          </span>
        </div>
        <p className="mt-3 text-sm font-medium text-fg" data-testid="autofix-state" aria-live="polite">
          {autofixSentence({ ...a, daily_cap: capOk ? a.daily_cap : initial.daily_cap }, postsTo)}
          {dirty && <span className="font-normal text-fg-muted"> Not saved yet.</span>}
        </p>
        <div className="mt-1">
          <PostsTo p={postsTo} />
        </div>
        <p id="autofix-cap-help" className="mt-2 text-xs text-fg-muted">
          Only findings first seen after it is turned on. {runsToday > 0 ? `${plural(runsToday, "fix PR run")} started today (UTC). ` : ""}
          Never more than one open run or PR for the same error. Runs count toward the team&apos;s token limit.
        </p>
      </div>

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-1 text-sm font-medium text-fg-secondary">Which log groups</p>
          <div className="max-w-full overflow-x-auto">
            <Segmented
              label="Which log groups"
              options={[
                { value: "all", label: "Every group with a known repo" },
                { value: "listed", label: "Only groups turned on below" },
              ]}
              value={a.scope}
              onChange={(v) => set({ scope: v })}
              disabled={disabled}
            />
          </div>
        </div>

        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-fg-secondary">
            <input
              type="checkbox"
              checked={!!a.quiet_hours}
              disabled={disabled}
              onChange={(e) => set({ quiet_hours: e.target.checked ? { start_hour: 22, end_hour: 6 } : null })}
            />
            Quiet hours
          </label>
          {a.quiet_hours && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              <Select
                aria-label="Quiet hours start"
                value={String(a.quiet_hours.start_hour)}
                disabled={disabled}
                onChange={(v) => set({ quiet_hours: { ...a.quiet_hours!, start_hour: Number(v) } })}
                options={HOUR_OPTIONS}
              />
              to
              <Select
                aria-label="Quiet hours end"
                value={String(a.quiet_hours.end_hour)}
                disabled={disabled}
                onChange={(v) => set({ quiet_hours: { ...a.quiet_hours!, end_hour: Number(v) } })}
                options={HOUR_OPTIONS}
              />
              <p className="w-full text-xs text-fg-muted">Findings that arrive then start when the quiet hours end.</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 min-w-0">
        <h3 className="text-sm font-medium text-fg-secondary">Log groups</h3>
        <p className="mt-0.5 text-xs text-fg-muted">
          The repo each log group&apos;s code lives in ({mapped} of {rows.length} saved). For a group without one, CoderHelm works the
          repo out from AWS and your code. When the evidence is clear it fixes there and saves the repo here as learned, so it
          never asks again; it asks you once only when the evidence is split.
        </p>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm text-fg-subtle">Log groups appear here once the analyzer finds something in them.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line">
            {rows.map((r) => (
              <li key={r.log_group} className="grid min-w-0 gap-2 px-3 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto_auto] md:items-center" data-testid={`group-${r.log_group}`}>
                <span className="min-w-0 text-xs"><Code>{r.log_group}</Code></span>
                <div className="min-w-0">
                  {disabled ? (
                    <span className="text-xs text-fg-muted">{r.repo || "No repo"}</span>
                  ) : (
                    <RepoCombobox
                      repos={repos}
                      selected={r.repo}
                      onSelect={(name) => setRow(r.log_group, { repo: name, learned: name === r.repo ? r.learned : null })}
                      label={`Repo for ${r.log_group}`}
                      placeholder="Choose a repo"
                      className=""
                    />
                  )}
                  {r.learned && r.repo && (
                    <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted" data-testid={`learned-${r.log_group}`}>
                      <Chip tone="info">Learned</Chip>
                      <span className="min-w-0 break-words">{r.learned.reason} Choose another repo to change it.</span>
                    </p>
                  )}
                </div>
                <Select
                  aria-label={`Automatic fixes for ${r.log_group}`}
                  value={r.auto === null ? "" : r.auto ? "on" : "off"}
                  disabled={disabled}
                  onChange={(v) => setRow(r.log_group, { auto: v === "" ? null : v === "on" })}
                  options={[
                    { value: "", label: "Team default" },
                    { value: "on", label: "On" },
                    { value: "off", label: "Off" },
                  ]}
                />
                <Select
                  aria-label={`Minimum severity for ${r.log_group}`}
                  value={r.min_severity ?? ""}
                  disabled={disabled}
                  onChange={(v) => setRow(r.log_group, { min_severity: (v || null) as LogSeverity | null })}
                  options={[
                    { value: "", label: "Team severity" },
                    { value: "critical", label: "Critical" },
                    { value: "warning", label: "Warning and up" },
                    { value: "info", label: "Everything" },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <div className="mt-4">
          <Callout variant="error">{error}</Callout>
        </div>
      )}
      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={!dirty || !capOk || saving} className={primaryButton} data-testid="autofix-save">
            {saving ? "Saving…" : "Save"}
          </button>
          {!capOk && <p className="text-xs text-bad">Choose between 1 and 20 fix PRs a day.</p>}
        </div>
      )}

      {canEdit && (
        <div className="mt-6" id="findings-notify">
          <FindingsNotify />
        </div>
      )}
    </section>
  );
}
