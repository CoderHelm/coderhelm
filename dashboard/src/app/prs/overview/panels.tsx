"use client";

// The panels below the repo table: Stale, Failures and incidents, Review
// health, Security and policy, and This week's events. Each covers every
// pull request (people's, CoderHelm's and other bots'), shows no rate on
// fewer than 10 events, labels proxies and suspects as such, and says "not
// enough history yet" or "not recorded yet" instead of a zero it can't back.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { PrsOverview } from "@/lib/api";
import { ShapeIcon } from "@/components/list";
import { Select } from "@/components/select";
import { focusRing } from "@/components/ui";
import { QueueFlow } from "./charts";
import { dur, hrefOf, missingFor, pct, prHref, type Scope, signed, span, when } from "./model";
import { AnyLink, Card, fold, Metric, NotYet, Rest } from "./parts";

const row = "flex min-w-0 items-baseline justify-between gap-3 text-sm";
const sub = "text-xs text-fg-muted";

function Num({ children, href, testId }: { children: ReactNode; href?: string | null; testId?: string }) {
  if (!href) return <span className="tabular-nums text-fg-strong" data-testid={testId}>{children}</span>;
  return (
    <Link href={href} className={`rounded tabular-nums text-fg-strong underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted ${focusRing}`} data-testid={testId}>
      {children}
    </Link>
  );
}

/** Idle, abandoned, zombie and drifting pull requests: why they stopped and whose move it is. */
export function StalePanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const st = o.stale;
  const list = (q: string) => hrefOf({ list: q }, scope);
  const f = fold();
  const rows = [
    f.zero(st.stale, "idle") && (
      <div key="stale">
        <div className={row}>
          <span>Stale, idle past the stage p85</span>
          <Num href={list("view=stale")} testId="stale-headline">
            {st.stale}
            {o.conditions.stale?.delta != null && <span className="ml-1 text-xs text-fg-muted">{signed(o.conditions.stale.delta)}</span>}
          </Num>
        </div>
        {st.on_author != null && st.on_reviewer != null && (
          <p className={sub}>
            waiting on the author {st.on_author} · on a reviewer {st.on_reviewer}
          </p>
        )}
      </div>
    ),
    f.zero(st.past_usual, "past usual") && (
      <div key="past" className={row}>
        <span title="Total age since ready past the p85 of merged PRs' cycle time, whether or not anyone is acting">Open past usual</span>
        <Num href={list("past=p85")} testId="stale-past-usual">
          {st.past_usual}
        </Num>
      </div>
    ),
    f.zero(st.abandoned?.count, "abandoned") && (
      <div key="abandoned" className={row}>
        <span>Abandoned candidates</span>
        <span className="text-right">
          <Num href={list("view=stale&past=p95")}>{st.abandoned!.count}</Num>
          {st.abandoned!.oldest_secs != null && <span className={`ml-1 ${sub}`}>oldest {dur(st.abandoned!.oldest_secs)}</span>}
        </span>
      </div>
    ),
    f.zero(st.zombie, "touched only by bots", true) && (
      <div key="zombie" className={row}>
        <span>Zombie: only bots touched it lately</span>
        <Num>{st.zombie}</Num>
      </div>
    ),
    f.zero(st.drift?.length, "drift from main", true) && (
      <div key="drift">
        <div className={row}>
          <span>High drift from main</span>
          <Num>{st.drift!.length}</Num>
        </div>
        <ul className="mt-1 space-y-0.5">
          {st.drift!.slice(0, 3).map((d) => (
            <li key={d.key} className={`${sub} flex justify-between gap-2`}>
              <Link href={prHref(d.key, scope)} className={`truncate rounded underline underline-offset-2 hover:text-fg ${focusRing}`}>
                {d.key.split("/")[1]}
              </Link>
              <span className="shrink-0 tabular-nums">{d.overlapping} commits on its files</span>
            </li>
          ))}
        </ul>
      </div>
    ),
    f.zero(st.draft_p85_secs, "draft age") && (
      <div key="drafts" className={row}>
        <span>Drafts, p85 age</span>
        <Num>{dur(st.draft_p85_secs!)}</Num>
      </div>
    ),
    f.zero(st.archive_candidates, "idle 30+ days", true) && (
      <div key="archive">
        <div className={row}>
          <span>Archive candidates, idle 30+ days</span>
          <Num>{st.archive_candidates}</Num>
        </div>
        <p className={sub}>Archiving hides a PR from these numbers and leaves it open on GitHub. Nothing closes on its own.</p>
      </div>
    ),
  ].filter(Boolean);
  // A draft age of 0 is not a "nothing" to report.
  const zeros = f.zeros.filter((z) => z !== "draft age");
  return (
    <Card id="stale" testId="panel-stale" title="Stale" aside={rows.length ? "Only people's actions reset the clock" : undefined}>
      <div className="space-y-2">
        {rows}
        <Rest zeros={zeros} pending={f.pending} />
      </div>
    </Card>
  );
}

/** Flaky is not broken, suspect is not cause: PR CI, main, reverts and suspects. */
export function FailuresPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const f = o.failures;
  const k = fold();
  const rows = [
    k.ready(f.ci_first_try?.share, "CI green on the first try") && (
      <div key="first" className={row}>
        <span>CI green on the first try</span>
        <span>
          <Num>{pct(f.ci_first_try!.share!)}</Num>
          {f.ci_first_try!.lo != null && f.ci_first_try!.hi != null && (
            <span className={`ml-1 ${sub}`}>
              8 wk {pct(f.ci_first_try!.lo)} to {pct(f.ci_first_try!.hi)}
            </span>
          )}
        </span>
      </div>
    ),
    k.ready(f.ci_fail_rate?.share, "the CI failure rate") && (
      <div key="fail" className={row}>
        <span>PR CI failure rate</span>
        <Num>{pct(f.ci_fail_rate!.share!)}</Num>
      </div>
    ),
    k.zero(f.flaky?.count, "flaky checks", true) && (
      <div key="flaky">
        <div className={row}>
          <span>Flaky checks</span>
          <Num>
            {f.flaky!.count}
            {f.flaky!.new > 0 && <span className="ml-1 text-xs text-fg-muted">{f.flaky!.new} new</span>}
          </Num>
        </div>
        {f.flaky!.top.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {f.flaky!.top.slice(0, 3).map((x) => (
              <li key={`${x.repo}-${x.check}`} className={`${sub} flex justify-between gap-2`}>
                <span className="truncate">
                  {x.check} <span className="text-fg-muted">({x.repo.split("/")[1]})</span>
                </span>
                <span className="shrink-0 tabular-nums">{x.retries} pass on retry</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    ),
    k.zero(f.main_red?.episodes, "red main") && (
      <div key="main">
        <div className={row}>
          <span>Main red this week</span>
          <span className="text-right">
            <Num>{`${span(f.main_red!.secs)}, ${f.main_red!.episodes} ${f.main_red!.episodes === 1 ? "time" : "times"}`}</Num>
            {f.main_red!.repo && <span className={`ml-1 ${sub}`}>{f.main_red!.repo.split("/")[1]}</span>}
          </span>
        </div>
        {f.main_red!.mean_to_green_secs != null && <p className={sub}>mean time to green, 8 weeks: {span(f.main_red!.mean_to_green_secs)}</p>}
      </div>
    ),
    k.zero(f.reverts?.count, "reverts") && (
      <div key="reverts">
        <div className={row}>
          <span>Reverts, 14 days</span>
          <Num>{f.reverts!.count}</Num>
        </div>
        <p className={sub}>
          CoderHelm&apos;s {f.reverts!.coderhelm} of {f.reverts!.coderhelm_merged} merged · people&apos;s {f.reverts!.people} of {f.reverts!.people_merged}
        </p>
      </div>
    ),
    k.ready(f.proxy, "the revert-or-hotfix rate") && (
      <div key="proxy" className={row}>
        <span title="A proxy, not DORA: CoderHelm sees merges, not deployments">Merged PRs later reverted or hotfixed, 30 days</span>
        <Num>{pct(f.proxy!)}</Num>
      </div>
    ),
    f.suspects && f.suspects.length > 0 && (
      <ul key="suspects" className="space-y-1" data-testid="failure-suspects">
        {f.suspects.slice(0, 3).map((x) => (
          <li key={`${x.kind}-${x.target}`} className="text-xs text-fg-secondary">
            <span className="mr-1 rounded border border-warn-line bg-warn-soft px-1 text-warn-strong">{x.kind} suspect</span>
            <Link href={prHref(x.target, scope)} className={`rounded underline underline-offset-2 ${focusRing}`}>
              {x.target.split("/")[1]}
            </Link>{" "}
            <span className="text-fg-muted">{x.reason}</span>
          </li>
        ))}
      </ul>
    ),
    k.ready(f.queue_p95_secs, "the CI queue p95") && (
      <div key="queue" className="rounded-md border border-line px-3 py-2">
        <div className={row}>
          <span className={sub}>CI queue p95, capacity, not a failure</span>
          <span className="text-sm tabular-nums text-fg-secondary">{span(f.queue_p95_secs!)}</span>
        </div>
      </div>
    ),
  ].filter(Boolean);
  return (
    <Card id="failures" testId="panel-failures" title="Failures and incidents">
      <div className="space-y-2">
        {rows}
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
      </div>
    </Card>
  );
}

const COVERAGE: { key: "human" | "ai_only" | "non_owner" | "bypass" | "none"; label: string; fill: string }[] = [
  { key: "human", label: "Human-approved", fill: "bg-good-solid" },
  { key: "ai_only", label: "AI-reviewed only", fill: "bg-info-solid" },
  { key: "non_owner", label: "Non-owner approval", fill: "bg-warn-solid" },
  { key: "bypass", label: "Bypass or exemption", fill: "bg-severe-solid" },
  { key: "none", label: "No review", fill: "bg-bad-solid" },
];

/** Five coverage states, two speeds, the queue, concentration and the findings funnel. No names. */
export function ReviewPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const r = o.review;
  const c = r.coverage;
  const k = fold();
  const covered = k.zero(c?.merged, "merges to read coverage from");
  const humanFirst = k.ready(r.first_review_human, "first-review times");
  const anyFirst = r.first_review_any != null;
  const stamps = k.ready(r.rubber_stamp_by_size, "quick approvals by size");
  const queue = k.ready(r.queue, "the first-review queue");
  const conc = k.ready(r.concentration.top_share, "reviewer concentration");
  const funnel = k.ready(r.funnel, "CoderHelm's findings");
  return (
    <Card id="review" testId="panel-review" title="Review health" aside="The system, no names">
      <div className="space-y-3">
        {covered && c && (
        <div>
          <h3 className={sub}>Merged PRs by coverage, 7 days ({c.merged})</h3>
          {c.merged > 0 && (
            <>
              <span role="img" aria-label={COVERAGE.map((k) => `${k.label} ${c[k.key]}`).join(", ")} className="mt-1 flex h-3 w-full overflow-hidden rounded-sm bg-control" data-testid="coverage-bar">
                {COVERAGE.filter((k) => c[k.key] > 0).map((k) => (
                  <span key={k.key} className={`${k.fill} h-full border-r border-canvas last:border-r-0`} style={{ width: `${(c[k.key] / c.merged) * 100}%` }} />
                ))}
              </span>
              <ul className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-3 gap-y-0.5 text-xs text-fg-secondary">
                {COVERAGE.map((k) => (
                  <li key={k.key} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${k.fill}`} />
                    {k.label} <span className="tabular-nums text-fg-strong">{c[k.key]}</span>
                    {k.key === "human" && c.merged >= 10 && <span className="text-fg-muted">({pct(c.human / c.merged)})</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        )}
        {(humanFirst || anyFirst) && (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <Metric label="First review, people" value={r.first_review_human ? `p50 ${dur(r.first_review_human.p50)} · p85 ${dur(r.first_review_human.p85)}` : null} m={missingFor(o, "review.first_review_human")} />
          <Metric label="First review, any reviewer" value={r.first_review_any ? `p50 ${dur(r.first_review_any.p50)} · p85 ${dur(r.first_review_any.p85)}` : null} m={missingFor(o, "review.first_review_any")} />
        </dl>
        )}
        {stamps && r.rubber_stamp_by_size && (
        <div>
          <h3 className={sub}>Quick approvals with no comment, by PR size</h3>
          {(
            <p className="text-sm text-fg-secondary">
              small {r.rubber_stamp_by_size.small != null ? pct(r.rubber_stamp_by_size.small) : "under 10"} · medium {r.rubber_stamp_by_size.medium != null ? pct(r.rubber_stamp_by_size.medium) : "under 10"} · large{" "}
              {r.rubber_stamp_by_size.large != null ? pct(r.rubber_stamp_by_size.large) : "under 10"}
            </p>
          )}
        </div>
        )}
        {(queue || (r.flow && r.flow.length >= 2)) && (
        <div>
          <h3 className={sub}>Waiting for a first human review</h3>
          {r.queue && (
            <p className="text-sm tabular-nums text-fg-secondary" data-testid="review-queue">
              under 4h {r.queue.under_4h} · 4 to 24h {r.queue.h4_24} · 1 to 3d {r.queue.d1_3} ·{" "}
              <Num href={hrefOf({ list: "stage=first_review&past=p85" }, scope)}>over 3d {r.queue.over_3d}</Num>
              {r.gap != null && <span className="text-fg-muted"> · gap {signed(r.gap)} this week</span>}
            </p>
          )}
          {r.flow && r.flow.length >= 2 && (
            <div className="mt-1">
              <QueueFlow weeks={r.flow} />
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-fg-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-0.5 w-4 bg-warn" />
                  asked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <svg aria-hidden="true" width="16" height="4" viewBox="0 0 16 4">
                    <line x1="0" x2="16" y1="2" y2="2" className="stroke-info" strokeWidth="1.5" strokeDasharray="4 3" />
                  </svg>
                  done
                </span>
              </p>
            </div>
          )}
        </div>
        )}
        {(conc || (r.single_reviewer_paths && r.single_reviewer_paths.length > 0)) && (
        <div className="text-sm text-fg-secondary">
          {conc && r.concentration.top_share != null && (
            <p data-testid="review-concentration">
              The busiest 20% of reviewers did <span className="tabular-nums text-fg-strong">{pct(r.concentration.top_share)}</span> of human reviews
              {r.concentration.delta != null && <span className="text-fg-muted"> ({signed(Math.round(r.concentration.delta * 100))} pts)</span>}.
            </p>
          )}
          {r.single_reviewer_paths && r.single_reviewer_paths.length > 0 && (
            <p className={sub}>Single-reviewer paths: {r.single_reviewer_paths.map((x) => `${x.repo.split("/")[1]} ${x.path}`).join(", ")}</p>
          )}
        </div>
        )}
        {funnel && r.funnel && (
        <div>
          <h3 className={sub}>CoderHelm&apos;s findings</h3>
          {(
            <ol className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-fg-secondary" data-testid="review-funnel">
              <li>raised {r.funnel.raised}</li>
              <li aria-hidden="true" className="text-fg-muted">/</li>
              <li>acknowledged {r.funnel.acknowledged}</li>
              <li aria-hidden="true" className="text-fg-muted">/</li>
              <li>changed {r.funnel.changed}</li>
              <li aria-hidden="true" className="text-fg-muted">/</li>
              <li>
                verified fixed {r.funnel.verified}
                {r.funnel.raised >= 10 && <span className="text-fg-muted"> ({pct(r.funnel.verified / r.funnel.raised)})</span>}
              </li>
              <li className="w-full text-xs text-fg-muted">dismissed as incorrect {r.funnel.incorrect}</li>
            </ol>
          )}
        </div>
        )}
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
      </div>
    </Card>
  );
}

const SEV = ["critical", "high", "medium", "low"] as const;

/** "1 critical · 2 high", leaving out the severities with none. */
function bySeverity(c: Record<(typeof SEV)[number], number>): string {
  return SEV.filter((k) => c[k] > 0)
    .map((k) => `${c[k]} ${k}`)
    .join(" · ");
}

/** Security fixes against the org's SLA, bypasses, approvals and CoderHelm's own exempt merges. */
export function SecurityPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const s = o.security;
  const k = fold();
  const total = (c: Record<(typeof SEV)[number], number> | null | undefined) => (c ? SEV.reduce((a, x) => a + c[x], 0) : null);
  const rows = [
    k.zero(total(s.open), "open security fixes") && (
      <div key="open" className={row}>
        <span>Open security fixes</span>
        <span className="text-sm tabular-nums text-fg-secondary">{bySeverity(s.open!)}</span>
      </div>
    ),
    k.zero(s.past_sla?.length, "fixes past their SLA") && (
      <div key="sla">
        <div className={row}>
          <span>Past SLA</span>
          <Num testId="security-past-sla">{s.past_sla!.length}</Num>
        </div>
        <ul className="mt-1 space-y-0.5">
          {s.past_sla!.slice(0, 3).map((x) => (
            <li key={x.key} className={`${sub} flex justify-between gap-2`}>
              <Link href={prHref(x.key, scope)} className={`truncate rounded underline underline-offset-2 hover:text-fg ${focusRing}`}>
                {x.key.split("/")[1]} ({x.severity})
              </Link>
              <span className="shrink-0 tabular-nums">{dur(x.age_secs)}</span>
            </li>
          ))}
        </ul>
      </div>
    ),
    k.zero(s.bypasses?.count, "bypass merges") && (
      <div key="bypass" className={row}>
        <span>Bypass merges</span>
        <span>
          <Num testId="security-bypasses">{s.bypasses!.count}</Num>
          <span className={`ml-1 ${sub}`}>{s.bypasses!.reviewed_after} reviewed after</span>
        </span>
      </div>
    ),
    k.zero(s.exempt_by_coderhelm, "exempt merges by CoderHelm", true) && (
      <div key="exempt" className={row}>
        <span>Exempt merges by CoderHelm</span>
        <Num>{s.exempt_by_coderhelm}</Num>
      </div>
    ),
    k.zero(s.no_human_approval?.total, "merges without a human approval", true) && (
      <div key="human">
        <div className={row}>
          <span>Merged with no independent human approval</span>
          <Num>{s.no_human_approval!.total}</Num>
        </div>
        <p className={sub}>
          people&apos;s {s.no_human_approval!.person} · CoderHelm&apos;s {s.no_human_approval!.coderhelm} · other bots&apos; {s.no_human_approval!.bot}
        </p>
      </div>
    ),
    k.zero(s.sensitive_without_owner, "sensitive-path merges without an owner", true) && (
      <div key="sensitive" className={row}>
        <span>Sensitive paths merged without an owner</span>
        <Num>{s.sensitive_without_owner}</Num>
      </div>
    ),
    // Zero counts mean "none" only while the alerts can be read; otherwise
    // the row stays, with the words that say why they can't.
    (s.alerts && s.alerts.dependabot !== "on" ? true : k.zero(total(s.alerts?.open_without_pr), "security alerts without a PR")) && (
      <div key="alerts">
        <div className={row}>
          <span>Security alerts with no PR</span>
          <span className="text-sm tabular-nums text-fg-secondary" data-testid="security-alerts">
            {s.alerts!.dependabot === "on" ? bySeverity(s.alerts!.open_without_pr) : "Not read"}
          </span>
        </div>
        <p className={sub} data-testid="security-alerts-text">
          {s.alerts!.text}
        </p>
      </div>
    ),
    s.dependency && s.dependency.some((d) => d.merge_rate != null) && (
      <div key="deps">
        <h3 className={sub}>Dependency PRs, 30 days: merged · superseded</h3>
        <ul className="text-sm text-fg-secondary">
          {s.dependency
            .filter((d) => d.merge_rate != null)
            .map((d) => (
              <li key={d.group} className="flex justify-between gap-2 tabular-nums">
                <span>{d.group}</span>
                <span>{`${pct(d.merge_rate!)} · ${pct(d.superseded ?? 0)}`}</span>
              </li>
            ))}
        </ul>
      </div>
    ),
  ].filter(Boolean);
  return (
    <Card
      id="security"
      testId="panel-security"
      title="Security and policy"
      aside={<span title="Known-exploited counts as critical">{`SLA ${s.sla_days.critical} / ${s.sla_days.high} / ${s.sla_days.medium} / ${s.sla_days.low} days`}</span>}
    >
      <div className="space-y-2">
        {rows}
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
        {s.alerts?.code_scanning === "needs_permission" && (
          <p className={sub} data-testid="security-code-scanning">
            Code scanning alerts need the security events permission.
          </p>
        )}
      </div>
    </Card>
  );
}

const KIND_WORDS: Record<string, string> = {
  main_red: "Main red",
  revert: "Revert",
  bypass: "Bypass",
  exempt: "Exempt merge",
  sla: "SLA breached",
  flaky: "New flaky check",
  agent_stopped: "CoderHelm stopped",
  codeowners: "Rule change",
  suspect: "Suspect",
  online: "Repo",
  quiet: "Repo",
  force_push: "Force push",
};

/** Notable events this week, each kind behind its floor; at most eight, filterable by kind. */
export function EventsPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const [kind, setKind] = useState("");
  const all = o.events ?? [];
  const kinds = Array.from(new Set(all.map((e) => e.kind)));
  const shown = all.filter((e) => !kind || e.kind === kind).slice(0, 8);
  return (
    <Card
      id="events"
      testId="panel-events"
      title="This week's events"
      aside={
        kinds.length > 1 ? (
          <Select
            aria-label="Kind of event"
            size="sm"
            value={kind || "__all"}
            onChange={(v) => setKind(v === "__all" ? "" : v)}
            options={[{ value: "__all", label: "All kinds" }, ...kinds.map((k) => ({ value: k, label: KIND_WORDS[k] ?? k }))]}
          />
        ) : undefined
      }
    >
      {o.events == null ? (
        <NotYet m={missingFor(o, "events")} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-fg-muted">Nothing notable: no red main past its usual length, no reverts, bypasses, SLA breaches, new flaky checks or stopped runs.</p>
      ) : (
        <ol className="divide-y divide-line" data-testid="event-rows">
          {shown.map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 py-1.5 text-sm sm:grid-cols-[8.5rem_6rem_minmax(0,1fr)]">
              <span className="text-xs tabular-nums text-fg-muted">{when(e.at)}</span>
              <span className="hidden truncate text-xs text-fg-muted sm:block">{e.repo.split("/")[1]}</span>
              <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]">
                <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                  <ShapeIcon shape={e.severity >= 3 ? "triangle" : e.severity === 2 ? "diamond" : "ring"} tone={e.severity >= 3 ? "danger" : e.severity === 2 ? "waiting" : "neutral"} live={false} />
                  {KIND_WORDS[e.kind] ?? e.kind}
                </span>{" "}
                <AnyLink link={e.link} scope={scope} className="rounded underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted">
                  {e.text}
                </AnyLink>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** One sentence per panel for the phone, each opening its panel. */
export function phoneSentences(o: PrsOverview): Record<"stale" | "failures" | "review" | "security" | "events", ReactNode> {
  const st = o.stale;
  const f = o.failures;
  const r = o.review;
  const s = o.security;
  return {
    stale: st.stale != null ? `Stale: ${st.stale} idle${st.abandoned ? `, ${st.abandoned.count} abandoned?` : ""}${st.zombie ? `, ${st.zombie} zombie` : ""}` : "Stale: not enough history yet",
    failures: f.main_red || f.flaky ? `Failures: ${f.main_red && f.main_red.secs > 0 ? `main red ${span(f.main_red.secs)}` : "main green"}${f.flaky?.new ? `, ${f.flaky.new} new flaky` : ""}${f.reverts?.count ? `, ${f.reverts.count} revert${f.reverts.count === 1 ? "" : "s"}` : ""}` : "Failures: not enough history yet",
    review: r.coverage ? `Review: ${r.coverage.human} of ${r.coverage.merged} human-approved, AI only ${r.coverage.ai_only}, none ${r.coverage.none}` : "Review: not enough history yet",
    security: s.past_sla ? `Security: ${s.past_sla.length} past SLA${s.bypasses ? `, ${s.bypasses.count} bypass${s.bypasses.count === 1 ? "" : "es"}` : ""}` : "Security: not recorded yet",
    events: `Events: ${(o.events ?? []).length} this week`,
  };
}
