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
import { AnyLink, Card, Metric, NotYet } from "./parts";

const row = "flex min-w-0 items-baseline justify-between gap-3 text-sm";
const sub = "text-xs text-zinc-400";

function Num({ children, href, testId }: { children: ReactNode; href?: string | null; testId?: string }) {
  if (!href) return <span className="tabular-nums text-zinc-50" data-testid={testId}>{children}</span>;
  return (
    <Link href={href} className={`rounded tabular-nums text-zinc-50 underline decoration-zinc-700 underline-offset-4 hover:decoration-zinc-300 ${focusRing}`} data-testid={testId}>
      {children}
    </Link>
  );
}

/** Idle, abandoned, zombie and drifting pull requests: why they stopped and whose move it is. */
export function StalePanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const st = o.stale;
  const list = (q: string) => hrefOf({ list: q }, scope);
  return (
    <Card id="stale" testId="panel-stale" title="Stale" aside="Only people's actions reset the clock">
      <div className="space-y-2">
        <div className={row}>
          <span>Stale, idle past the stage p85</span>
          {st.stale != null ? (
            <Num href={list("view=stale")} testId="stale-headline">
              {st.stale}
              {o.conditions.stale?.delta != null && <span className="ml-1 text-xs text-zinc-400">{signed(o.conditions.stale.delta)}</span>}
            </Num>
          ) : (
            <NotYet m={missingFor(o, "stale.stale")} />
          )}
        </div>
        {st.on_author != null && st.on_reviewer != null && (
          <p className={sub}>
            waiting on the author {st.on_author} · on a reviewer {st.on_reviewer}
          </p>
        )}
        <div className={row}>
          <span title="A different measure: total age since ready past the p85 of merged PRs' cycle time, whether or not anyone is acting">Open past usual (age past the cycle-time p85)</span>
          <Num href={list("past=p85")} testId="stale-past-usual">
            {st.past_usual ?? "\u2013"}
          </Num>
        </div>
        <p className={sub}>Stale counts PRs nobody is acting on; past usual counts old ones, moving or not.</p>
        <div className={row}>
          <span>Abandoned candidates</span>
          {st.abandoned ? (
            <span className="text-right">
              <Num href={list("view=stale&past=p95")}>{st.abandoned.count}</Num>
              {st.abandoned.oldest_secs != null && st.abandoned.count > 0 && <span className={`ml-1 ${sub}`}>oldest {dur(st.abandoned.oldest_secs)}</span>}
            </span>
          ) : (
            <NotYet m={missingFor(o, "stale.abandoned")} />
          )}
        </div>
        <div className={row}>
          <span>Zombie: only bots touched it lately</span>
          {st.zombie != null ? <Num>{st.zombie}</Num> : <NotYet m={missingFor(o, "stale.zombie")} />}
        </div>
        <div>
          <div className={row}>
            <span>High drift from main</span>
            {st.drift ? <Num>{st.drift.length}</Num> : <NotYet m={missingFor(o, "stale.drift")} />}
          </div>
          {st.drift && st.drift.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {st.drift.slice(0, 3).map((d) => (
                <li key={d.key} className={`${sub} flex justify-between gap-2`}>
                  <Link href={prHref(d.key, scope)} className={`truncate rounded underline underline-offset-2 hover:text-zinc-100 ${focusRing}`}>
                    {d.key.split("/")[1]}
                  </Link>
                  <span className="shrink-0 tabular-nums">{d.overlapping} commits on its files</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={row}>
          <span>Drafts, p85 age</span>
          {st.draft_p85_secs != null ? <Num>{dur(st.draft_p85_secs)}</Num> : <NotYet m={missingFor(o, "stale.draft_p85_secs")} />}
        </div>
        <div className={row}>
          <span>Archive candidates, idle 30+ days</span>
          {st.archive_candidates != null ? <Num>{st.archive_candidates}</Num> : <NotYet m={missingFor(o, "stale.archive_candidates")} />}
        </div>
        <p className={sub}>Archiving hides a PR from these numbers and leaves it open on GitHub. Nothing closes on its own.</p>
      </div>
    </Card>
  );
}

/** Flaky is not broken, suspect is not cause: PR CI, main, reverts and suspects. */
export function FailuresPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const f = o.failures;
  return (
    <Card id="failures" testId="panel-failures" title="Failures and incidents">
      <div className="space-y-2">
        <div className={row}>
          <span>CI green on the first try</span>
          {f.ci_first_try?.share != null ? (
            <span>
              <Num>{pct(f.ci_first_try.share)}</Num>
              {f.ci_first_try.lo != null && f.ci_first_try.hi != null && (
                <span className={`ml-1 ${sub}`}>
                  8 wk {pct(f.ci_first_try.lo)} to {pct(f.ci_first_try.hi)}
                </span>
              )}
            </span>
          ) : (
            <NotYet m={missingFor(o, "failures.ci_first_try")} />
          )}
        </div>
        <div className={row}>
          <span>PR CI failure rate</span>
          {f.ci_fail_rate?.share != null ? <Num>{pct(f.ci_fail_rate.share)}</Num> : <NotYet m={missingFor(o, "failures.ci_fail_rate")} />}
        </div>
        <div>
          <div className={row}>
            <span>Flaky checks</span>
            {f.flaky ? (
              <Num>
                {f.flaky.count}
                {f.flaky.new > 0 && <span className="ml-1 text-xs text-zinc-400">{f.flaky.new} new</span>}
              </Num>
            ) : (
              <NotYet m={missingFor(o, "failures.flaky")} />
            )}
          </div>
          {f.flaky && f.flaky.top.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {f.flaky.top.slice(0, 3).map((x) => (
                <li key={`${x.repo}-${x.check}`} className={`${sub} flex justify-between gap-2`}>
                  <span className="truncate">
                    {x.check} <span className="text-zinc-400">({x.repo.split("/")[1]})</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{x.retries} pass on retry</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={row}>
          <span>Main red this week</span>
          {f.main_red ? (
            <span className="text-right">
              <Num>{f.main_red.episodes === 0 ? "never" : `${span(f.main_red.secs)}, ${f.main_red.episodes} ${f.main_red.episodes === 1 ? "time" : "times"}`}</Num>
              {f.main_red.repo && <span className={`ml-1 ${sub}`}>{f.main_red.repo.split("/")[1]}</span>}
            </span>
          ) : (
            <NotYet m={missingFor(o, "failures.main_red")} />
          )}
        </div>
        {f.main_red?.mean_to_green_secs != null && <p className={sub}>mean time to green, 8 weeks: {span(f.main_red.mean_to_green_secs)}</p>}
        <div className={row}>
          <span>Reverts, 14 days</span>
          {f.reverts ? <Num>{f.reverts.count}</Num> : <NotYet m={missingFor(o, "failures.reverts")} />}
        </div>
        {f.reverts && (
          <p className={sub}>
            CoderHelm&apos;s {f.reverts.coderhelm} of {f.reverts.coderhelm_merged} merged · people&apos;s {f.reverts.people} of {f.reverts.people_merged}
          </p>
        )}
        <div className={row}>
          <span title="A proxy, not DORA: CoderHelm sees merges, not deployments">Merged PRs later reverted or hotfixed, 30 days</span>
          {f.proxy != null ? <Num>{pct(f.proxy)}</Num> : <NotYet m={missingFor(o, "failures.proxy")} />}
        </div>
        {f.suspects && f.suspects.length > 0 && (
          <ul className="space-y-1" data-testid="failure-suspects">
            {f.suspects.slice(0, 3).map((x) => (
              <li key={`${x.kind}-${x.target}`} className="text-xs text-zinc-300">
                <span className="mr-1 rounded border border-amber-500/30 bg-amber-500/10 px-1 text-amber-200">{x.kind} suspect</span>
                <Link href={prHref(x.target, scope)} className={`rounded underline underline-offset-2 ${focusRing}`}>
                  {x.target.split("/")[1]}
                </Link>{" "}
                <span className="text-zinc-400">{x.reason}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 rounded-md border border-zinc-800 px-3 py-2">
          <div className={row}>
            <span className={sub}>CI queue p95, capacity, not a failure</span>
            {f.queue_p95_secs != null ? <span className="text-sm tabular-nums text-zinc-200">{span(f.queue_p95_secs)}</span> : <NotYet m={missingFor(o, "failures.queue_p95_secs")} />}
          </div>
        </div>
      </div>
    </Card>
  );
}

const COVERAGE: { key: "human" | "ai_only" | "non_owner" | "bypass" | "none"; label: string; fill: string }[] = [
  { key: "human", label: "Human-approved", fill: "bg-emerald-400" },
  { key: "ai_only", label: "AI-reviewed only", fill: "bg-sky-400" },
  { key: "non_owner", label: "Non-owner approval", fill: "bg-amber-400" },
  { key: "bypass", label: "Bypass or exemption", fill: "bg-orange-500" },
  { key: "none", label: "No review", fill: "bg-red-400" },
];

/** Five coverage states, two speeds, the queue, concentration and the findings funnel. No names. */
export function ReviewPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const r = o.review;
  const c = r.coverage;
  return (
    <Card id="review" testId="panel-review" title="Review health" aside="The system, no names">
      <div className="space-y-3">
        <div>
          <h3 className={sub}>Merged PRs by coverage, 7 days{c ? ` (${c.merged})` : ""}</h3>
          {c && c.merged > 0 ? (
            <>
              <span role="img" aria-label={COVERAGE.map((k) => `${k.label} ${c[k.key]}`).join(", ")} className="mt-1 flex h-3 w-full overflow-hidden rounded-sm bg-zinc-800" data-testid="coverage-bar">
                {COVERAGE.filter((k) => c[k.key] > 0).map((k) => (
                  <span key={k.key} className={`${k.fill} h-full border-r border-zinc-950 last:border-r-0`} style={{ width: `${(c[k.key] / c.merged) * 100}%` }} />
                ))}
              </span>
              <ul className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-zinc-300">
                {COVERAGE.map((k) => (
                  <li key={k.key} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${k.fill}`} />
                    {k.label} <span className="tabular-nums text-zinc-50">{c[k.key]}</span>
                    {k.key === "human" && c.merged >= 10 && <span className="text-zinc-400">({pct(c.human / c.merged)})</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <NotYet m={missingFor(o, "review.coverage")} className="block py-1" />
          )}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <Metric label="First review, people" value={r.first_review_human ? `p50 ${dur(r.first_review_human.p50)} · p85 ${dur(r.first_review_human.p85)}` : null} m={missingFor(o, "review.first_review_human")} />
          <Metric label="First review, any reviewer" value={r.first_review_any ? `p50 ${dur(r.first_review_any.p50)} · p85 ${dur(r.first_review_any.p85)}` : null} m={missingFor(o, "review.first_review_any")} />
        </dl>
        <div>
          <h3 className={sub}>Quick approvals with no comment, by PR size</h3>
          {r.rubber_stamp_by_size ? (
            <p className="text-sm text-zinc-200">
              small {r.rubber_stamp_by_size.small != null ? pct(r.rubber_stamp_by_size.small) : "under 10"} · medium {r.rubber_stamp_by_size.medium != null ? pct(r.rubber_stamp_by_size.medium) : "under 10"} · large{" "}
              {r.rubber_stamp_by_size.large != null ? pct(r.rubber_stamp_by_size.large) : "under 10"}
            </p>
          ) : (
            <NotYet m={missingFor(o, "review.rubber_stamp_by_size")} />
          )}
        </div>
        <div>
          <h3 className={sub}>Waiting for a first human review</h3>
          {r.queue ? (
            <p className="text-sm tabular-nums text-zinc-200" data-testid="review-queue">
              under 4h {r.queue.under_4h} · 4 to 24h {r.queue.h4_24} · 1 to 3d {r.queue.d1_3} ·{" "}
              <Num href={hrefOf({ list: "stage=first_review&past=p85" }, scope)}>over 3d {r.queue.over_3d}</Num>
              {r.gap != null && <span className="text-zinc-400"> · gap {signed(r.gap)} this week</span>}
            </p>
          ) : (
            <NotYet m={missingFor(o, "review.queue")} />
          )}
          {r.flow && r.flow.length >= 2 && (
            <div className="mt-1">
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
              </p>
            </div>
          )}
        </div>
        <div className="text-sm text-zinc-200">
          {r.concentration.top_share != null ? (
            <p data-testid="review-concentration">
              The busiest 20% of reviewers did <span className="tabular-nums text-zinc-50">{pct(r.concentration.top_share)}</span> of human reviews
              {r.concentration.delta != null && <span className="text-zinc-400"> ({signed(Math.round(r.concentration.delta * 100))} pts)</span>}.
            </p>
          ) : (
            <NotYet m={missingFor(o, "review.concentration")} />
          )}
          <p className={sub}>
            Single-reviewer paths:{" "}
            {r.single_reviewer_paths ? r.single_reviewer_paths.map((x) => `${x.repo.split("/")[1]} ${x.path}`).join(", ") || "none" : <NotYet m={missingFor(o, "review.concentration.where")} />}
          </p>
        </div>
        <div>
          <h3 className={sub}>CoderHelm&apos;s findings</h3>
          {r.funnel ? (
            <ol className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-zinc-200" data-testid="review-funnel">
              <li>raised {r.funnel.raised}</li>
              <li aria-hidden="true" className="text-zinc-400">/</li>
              <li>acknowledged {r.funnel.acknowledged}</li>
              <li aria-hidden="true" className="text-zinc-400">/</li>
              <li>changed {r.funnel.changed}</li>
              <li aria-hidden="true" className="text-zinc-400">/</li>
              <li>
                verified fixed {r.funnel.verified}
                {r.funnel.raised >= 10 && <span className="text-zinc-400"> ({pct(r.funnel.verified / r.funnel.raised)})</span>}
              </li>
              <li className="w-full text-xs text-zinc-400">dismissed as incorrect {r.funnel.incorrect}</li>
            </ol>
          ) : (
            <p className="text-sm text-zinc-400">No CoderHelm reviews in this window.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

const SEV = ["critical", "high", "medium", "low"] as const;

/** Security fixes against the org's SLA, bypasses, approvals and CoderHelm's own exempt merges. */
export function SecurityPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const s = o.security;
  return (
    <Card id="security" testId="panel-security" title="Security and policy" aside={`SLA ${s.sla_days.critical}/${s.sla_days.high}/${s.sla_days.medium}/${s.sla_days.low} days; known-exploited counts as critical`}>
      <div className="space-y-2">
        <div className={row}>
          <span>Open security fixes</span>
          {s.open ? (
            <span className="text-sm tabular-nums text-zinc-200">{SEV.map((k) => `${k.slice(0, 4)} ${s.open![k]}`).join(" · ")}</span>
          ) : (
            <NotYet m={missingFor(o, "security.open")} />
          )}
        </div>
        <div>
          <div className={row}>
            <span>Past SLA</span>
            {s.past_sla ? <Num testId="security-past-sla">{s.past_sla.length}</Num> : <NotYet m={missingFor(o, "security.past_sla")} />}
          </div>
          {s.past_sla && s.past_sla.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {s.past_sla.slice(0, 3).map((x) => (
                <li key={x.key} className={`${sub} flex justify-between gap-2`}>
                  <Link href={prHref(x.key, scope)} className={`truncate rounded underline underline-offset-2 hover:text-zinc-100 ${focusRing}`}>
                    {x.key.split("/")[1]} ({x.severity})
                  </Link>
                  <span className="shrink-0 tabular-nums">{dur(x.age_secs)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={row}>
          <span>Bypass merges</span>
          {s.bypasses ? (
            <span>
              <Num testId="security-bypasses">{s.bypasses.count}</Num>
              <span className={`ml-1 ${sub}`}>{s.bypasses.reviewed_after} reviewed after</span>
            </span>
          ) : (
            <NotYet m={missingFor(o, "security.bypasses")} />
          )}
        </div>
        <div className={row}>
          <span>Exempt merges by CoderHelm</span>
          {s.exempt_by_coderhelm != null ? <Num>{s.exempt_by_coderhelm}</Num> : <NotYet m={missingFor(o, "security.exempt_by_coderhelm")} />}
        </div>
        <div className={row}>
          <span>Merged with no independent human approval</span>
          {s.no_human_approval ? <Num>{s.no_human_approval.total}</Num> : <NotYet m={missingFor(o, "security.no_human_approval")} />}
        </div>
        {s.no_human_approval && s.no_human_approval.total > 0 && (
          <p className={sub}>
            people&apos;s {s.no_human_approval.person} · CoderHelm&apos;s {s.no_human_approval.coderhelm} · other bots&apos; {s.no_human_approval.bot}
          </p>
        )}
        <div className={row}>
          <span>Sensitive paths merged without an owner</span>
          {s.sensitive_without_owner != null ? <Num>{s.sensitive_without_owner}</Num> : <NotYet m={missingFor(o, "security.sensitive_without_owner")} />}
        </div>
        <div>
          <div className={row}>
            <span>Security alerts with no PR</span>
            {s.alerts ? (
              <span className="text-sm tabular-nums text-zinc-200" data-testid="security-alerts">
                {SEV.map((k) => `${k.slice(0, 4)} ${s.alerts!.open_without_pr[k]}`).join(" · ")}
              </span>
            ) : (
              <NotYet m={missingFor(o, "security.alerts")} />
            )}
          </div>
          {s.alerts && (
            <p className={sub} data-testid="security-alerts-text">
              {s.alerts.text}
              {s.alerts.code_scanning === "needs_permission" && " Code scanning alerts need the security events permission."}
            </p>
          )}
        </div>
        {s.dependency && (
          <div>
            <h3 className={sub}>Dependency PRs, 30 days: merged · superseded</h3>
            <ul className="text-sm text-zinc-200">
              {s.dependency.map((d) => (
                <li key={d.group} className="flex justify-between gap-2 tabular-nums">
                  <span>{d.group}</span>
                  <span>{d.merge_rate != null ? `${pct(d.merge_rate)} · ${pct(d.superseded ?? 0)}` : "under 10 PRs"}</span>
                </li>
              ))}
            </ul>
          </div>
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
        <p className="text-sm text-zinc-400">Nothing notable: no red main past its usual length, no reverts, bypasses, SLA breaches, new flaky checks or stopped runs.</p>
      ) : (
        <ol className="divide-y divide-zinc-800" data-testid="event-rows">
          {shown.map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 py-1.5 text-sm sm:grid-cols-[8.5rem_6rem_minmax(0,1fr)]">
              <span className="text-xs tabular-nums text-zinc-400">{when(e.at)}</span>
              <span className="hidden truncate text-xs text-zinc-400 sm:block">{e.repo.split("/")[1]}</span>
              <span className="min-w-0 text-zinc-200 [overflow-wrap:anywhere]">
                <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                  <ShapeIcon shape={e.severity >= 3 ? "triangle" : e.severity === 2 ? "diamond" : "ring"} tone={e.severity >= 3 ? "danger" : e.severity === 2 ? "waiting" : "neutral"} live={false} />
                  {KIND_WORDS[e.kind] ?? e.kind}
                </span>{" "}
                <AnyLink link={e.link} scope={scope} className="rounded underline decoration-zinc-700 underline-offset-4 hover:decoration-zinc-300">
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
