"use client";

// The panels below the repo table: Stale, Failures and incidents, Review
// health, Security and policy, and This week's events. Each covers every
// pull request (people's, CoderHelm's and other bots'), shows no rate on
// fewer than 10 events, labels proxies and suspects as such, and says "not
// enough history yet" or "not recorded yet" instead of a zero it can't back.
//
// Each opens with one plain sentence (the takeaway), then labelled rows: a
// label on the left, the number on the right with its unit in muted text,
// distributions as small bars, and a metric's meaning behind an info icon.
// No panel joins figures into a dotted or slashed string.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { PrsOverview } from "@/lib/api";
import { ShapeIcon } from "@/components/list";
import { Select } from "@/components/select";
import { focusRing } from "@/components/ui";
import { QueueFlow } from "./charts";
import { dur, durLong, hrefOf, missingFor, pct, prHref, type Scope, span, unavailableFor, when } from "./model";
import { AnyLink, BarRows, Card, Code, Delta, fold, Info, NotYet, Rest, ShowAll, StatRow, Sub, Takeaway, UnavailableNote } from "./parts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const have = (n: number) => (n === 1 ? "has" : "have");
const repoOf = (key: string) => key.split("/")[1] ?? key;

/** A count that links to a filtered list when it has somewhere to go. */
function Num({ children, href, testId }: { children: ReactNode; href?: string | null; testId?: string }) {
  if (!href) return <span className="tabular-nums text-fg-strong" data-testid={testId}>{children}</span>;
  return (
    <Link href={href} className={`rounded tabular-nums text-fg-strong underline decoration-line-strong underline-offset-4 hover:decoration-fg-muted ${focusRing}`} data-testid={testId}>
      {children}
    </Link>
  );
}

/** "3 PRs" style small list rows: a link on the left, a figure on the right. */
function ListRow({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline justify-between gap-3 text-xs text-fg-muted">
      <span className="min-w-0 truncate">{left}</span>
      <span className="shrink-0 whitespace-nowrap tabular-nums">{right}</span>
    </span>
  );
}

/** Idle, abandoned, zombie and drifting pull requests: why they stopped and whose move it is. */
export function StalePanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const st = o.stale;
  const list = (q: string) => hrefOf({ list: q }, scope);
  const f = fold();
  const delta = o.conditions.stale?.delta;
  const rows = [
    f.zero(st.stale, "idle") && (
      <StatRow
        key="stale"
        label="Idle past the usual for their stage"
        info="Open pull requests, not drafts or blocked ones, where whoever has the next move has been quiet longer than 85% of pull requests spend at that stage. Only people's actions reset the clock."
        value={<Num href={list("view=stale")} testId="stale-headline">{st.stale}</Num>}
        unit={st.stale === 1 ? "pull request" : "pull requests"}
      >
        {delta != null && (
          <div className="mt-1">
            <Delta n={delta} noun="" good="down" />
          </div>
        )}
        {st.on_author != null && st.on_reviewer != null && (
          <dl className="mt-1.5 space-y-0.5 border-l border-line pl-3 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-fg-muted">Waiting on the author</dt>
              <dd className="tabular-nums text-fg-secondary">{st.on_author}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-fg-muted">Waiting on a reviewer</dt>
              <dd className="tabular-nums text-fg-secondary">{st.on_reviewer}</dd>
            </div>
          </dl>
        )}
      </StatRow>
    ),
    f.zero(st.past_usual, "past usual") && (
      <StatRow
        key="past"
        label="Open longer than usual"
        info="Total age since ready for review is past the 85th percentile of merged pull requests' cycle time, whether or not anyone is acting on it."
        value={<Num href={list("past=p85")} testId="stale-past-usual">{st.past_usual}</Num>}
        unit={st.past_usual === 1 ? "pull request" : "pull requests"}
      />
    ),
    f.zero(st.abandoned?.count, "abandoned") && (
      <StatRow
        key="abandoned"
        label="Possibly abandoned"
        info="Open far past the usual cycle time and idle. A candidate, not a verdict."
        value={<Num href={list("view=stale&past=p95")}>{st.abandoned!.count}</Num>}
        unit={st.abandoned!.count === 1 ? "pull request" : "pull requests"}
        note={st.abandoned!.oldest_secs != null ? `The oldest has been idle for ${durLong(st.abandoned!.oldest_secs)}.` : undefined}
      />
    ),
    f.zero(st.zombie, "touched only by bots", true) && (
      <StatRow key="zombie" label="Touched only by bots lately" info="Open pull requests where only bots have acted recently, so no person has moved them." value={<Num>{st.zombie}</Num>} unit={st.zombie === 1 ? "pull request" : "pull requests"} />
    ),
    f.zero(st.drift?.length, "drift from main", true) && (
      <StatRow key="drift" label="Far behind main" info="Pull requests whose files changed on main since they branched, so they may need a rebase." value={<Num>{st.drift!.length}</Num>} unit={st.drift!.length === 1 ? "pull request" : "pull requests"}>
        <div className="mt-1">
          <ShowAll
            items={st.drift!}
            render={(d) => (
              <Link href={prHref(d.key, scope)} className={`block rounded hover:text-fg ${focusRing}`}>
                <ListRow left={<span className="underline underline-offset-2">{repoOf(d.key)}</span>} right={`${plural(d.overlapping, "commit")} on its files`} />
              </Link>
            )}
          />
        </div>
      </StatRow>
    ),
    f.zero(st.draft_p85_secs, "draft age") && (
      <StatRow key="drafts" label="Drafts, older ones" info="85% of drafts are younger than this." value={<Num>{durLong(st.draft_p85_secs!)}</Num>} unit="old" />
    ),
    f.zero(st.archive_candidates, "idle 30+ days", true) && (
      <StatRow
        key="archive"
        label="Idle for 30 days or more"
        info="Archiving hides a pull request from these numbers and leaves it open on GitHub. Nothing closes on its own."
        value={<Num>{st.archive_candidates}</Num>}
        unit={st.archive_candidates === 1 ? "pull request" : "pull requests"}
      />
    ),
  ].filter(Boolean);
  // A draft age of 0 is not a "nothing" to report.
  const zeros = f.zeros.filter((z) => z !== "draft age");
  const takeaway =
    st.stale == null
      ? null
      : st.stale > 0
        ? `${plural(st.stale, "pull request")} ${have(st.stale)} been idle longer than usual for ${st.stale === 1 ? "its" : "their"} stage.`
        : st.past_usual
          ? `Nothing is idle, but ${plural(st.past_usual, "pull request")} ${have(st.past_usual)} been open longer than usual.`
          : "No pull request is idle past its stage's usual time.";
  return (
    <Card id="stale" testId="panel-stale" title="Stale" aside={rows.length ? "Only people's actions reset the clock" : undefined}>
      {takeaway && <Takeaway tone={st.stale ? "warn" : "good"}>{takeaway}</Takeaway>}
      <div className="space-y-3">
        {rows}
        {(st.unknown ?? 0) > 0 && (
          <p className="text-xs text-fg-muted" data-testid="stale-unknown">
            {plural(st.unknown!, "pull request")} idle on a reviewer, not judged: Not available
          </p>
        )}
        <Rest zeros={zeros} pending={f.pending} />
      </div>
    </Card>
  );
}

/** Flaky is not broken, suspect is not cause: PR CI, main, reverts and suspects. */
export function FailuresPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const f = o.failures;
  const k = fold();
  const red = f.main_red && f.main_red.episodes > 0 ? f.main_red : null;
  // Checks GitHub didn't return are no CI rate at all: said so, never a gap's blank.
  const ciGone = f.ci_first_try?.share == null && missingFor(o, "failures.ci_first_try")?.reason === "unavailable";
  const rows = [
    ciGone && <StatRow key="first-gone" label="CI green on the first try" info="Share of pull request CI runs that passed without a retry." value={<NotYet m={missingFor(o, "failures.ci_first_try")} />} />,
    !ciGone && k.ready(f.ci_first_try?.share, "CI green on the first try") && (
      <StatRow
        key="first"
        label="CI green on the first try"
        info="Share of pull request CI runs that passed without a retry."
        value={pct(f.ci_first_try!.share!)}
        note={f.ci_first_try!.lo != null && f.ci_first_try!.hi != null ? `Over the last 8 weeks it ranged from ${pct(f.ci_first_try!.lo)} to ${pct(f.ci_first_try!.hi)}.` : undefined}
      />
    ),
    k.ready(f.ci_fail_rate?.share, "the CI failure rate") && <StatRow key="fail" label="Pull request CI failure rate" info="Share of pull request CI runs that ended red." value={pct(f.ci_fail_rate!.share!)} />,
    k.zero(f.flaky?.count, "flaky checks", true) && (
      <StatRow
        key="flaky"
        label="Flaky checks"
        info="Checks that failed and then passed on a retry with no change. Flaky is not the same as broken."
        value={f.flaky!.count}
        unit={f.flaky!.new > 0 ? `${f.flaky!.new} new this week` : f.flaky!.count === 1 ? "check" : "checks"}
      >
        {f.flaky!.top.length > 0 && (
          <div className="mt-1">
            <ShowAll
              items={f.flaky!.top}
              render={(x) => (
                <ListRow
                  left={
                    <>
                      <Code>{x.check}</Code> <span>{repoOf(x.repo)}</span>
                    </>
                  }
                  right={`${plural(x.retries, "retry", "retries")} passed`}
                />
              )}
            />
          </div>
        )}
      </StatRow>
    ),
    red && (
      <StatRow
        key="main"
        label="Main was red"
        info="Time the main branch's checks were failing this week."
        value={span(red.secs)}
        unit={red.episodes === 1 ? "once" : `${red.episodes} times`}
        note={[red.repo ? `In ${repoOf(red.repo)}.` : "", red.mean_to_green_secs != null ? `Back to green in ${span(red.mean_to_green_secs)} on average over 8 weeks.` : ""].filter(Boolean).join(" ") || undefined}
      />
    ),
    k.zero(f.reverts?.count, "reverts") && (
      <StatRow key="reverts" label="Reverts, last 14 days" info="Merged pull requests that were reverted." value={f.reverts!.count} unit={f.reverts!.count === 1 ? "revert" : "reverts"}>
        <dl className="mt-1.5 space-y-0.5 border-l border-line pl-3 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-fg-muted">CoderHelm&apos;s pull requests</dt>
            <dd className="tabular-nums text-fg-secondary">
              {f.reverts!.coderhelm} <span className="text-fg-muted">of {f.reverts!.coderhelm_merged} merged</span>
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fg-muted">People&apos;s pull requests</dt>
            <dd className="tabular-nums text-fg-secondary">
              {f.reverts!.people} <span className="text-fg-muted">of {f.reverts!.people_merged} merged</span>
            </dd>
          </div>
        </dl>
      </StatRow>
    ),
    k.ready(f.proxy, "the revert-or-hotfix rate") && (
      <StatRow key="proxy" label="Later reverted or hotfixed" info="A proxy, not DORA: CoderHelm sees merges, not deployments. Share of pull requests merged in the last 30 days that were reverted or followed by a hotfix." value={pct(f.proxy!)} unit="of merged, 30 days" />
    ),
    f.suspects && f.suspects.length > 0 && (
      <div key="suspects" data-testid="failure-suspects">
        <Sub info="A suspect is a pull request that merged just before trouble. It is a lead, not a cause.">Suspects</Sub>
        <ShowAll
          items={f.suspects}
          render={(x) => (
            <span className="block text-xs text-fg-secondary">
              <span className="mr-1 rounded-sm border border-warn-line bg-warn-soft px-1.5 text-warn-strong">{x.kind} suspect</span>
              <Link href={prHref(x.target, scope)} className={`rounded underline underline-offset-2 ${focusRing}`}>
                {repoOf(x.target)}
              </Link>{" "}
              <span className="text-fg-muted">{x.reason}</span>
            </span>
          )}
        />
      </div>
    ),
    k.ready(f.queue_p95_secs, "the CI queue p95") && (
      <StatRow key="queue" label="Slowest CI queue waits" info="85 to 95 percent of checks started within this time. This is capacity, not a failure." value={span(f.queue_p95_secs!)} unit="at the 95th percentile" />
    ),
  ].filter(Boolean);
  const bits: string[] = [];
  if (f.main_red) bits.push(red ? `Main was red for ${span(red.secs)} this week` : "Main stayed green this week");
  if (f.reverts && f.reverts.count > 0) bits.push(`${plural(f.reverts.count, "merged pull request")} ${f.reverts.count === 1 ? "was" : "were"} reverted in 14 days`);
  if (f.flaky && f.flaky.new > 0) bits.push(`${plural(f.flaky.new, "new flaky check")} appeared`);
  const takeaway = bits.length ? `${bits.join(", and ")}.` : null;
  return (
    <Card id="failures" testId="panel-failures" title="Failures and incidents">
      {takeaway && <Takeaway tone={red || (f.reverts?.count ?? 0) > 0 ? "bad" : "good"}>{takeaway}</Takeaway>}
      <div className="space-y-3">
        {rows}
        <UnavailableNote u={unavailableFor(o, "checks")} />
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
      </div>
    </Card>
  );
}

const COVERAGE: { key: "human" | "ai_only" | "non_owner" | "bypass" | "none"; label: string; fill: string; info: string }[] = [
  { key: "human", label: "Human-approved", fill: "bg-good-solid", info: "A person who is not the author approved it." },
  { key: "ai_only", label: "AI-reviewed only", fill: "bg-info-solid", info: "Only an AI reviewer looked at it before it merged." },
  { key: "non_owner", label: "Non-owner approval", fill: "bg-warn-solid", info: "Approved, but not by an owner of the files it changed." },
  { key: "bypass", label: "Bypass or exemption", fill: "bg-severe-solid", info: "Merged by bypassing the review rule or under an exemption." },
  { key: "none", label: "No review", fill: "bg-bad-solid", info: "Merged with no review at all." },
];

const SIZE_WORDS: { key: "small" | "medium" | "large"; label: string }[] = [
  { key: "small", label: "Small pull requests" },
  { key: "medium", label: "Medium pull requests" },
  { key: "large", label: "Large pull requests" },
];

function firstReviewCell(p: { p50: number; p85: number } | null | undefined, which: "p50" | "p85") {
  return p ? <span className="tabular-nums text-fg-strong">{durLong(p[which])}</span> : <span className="text-fg-subtle">not enough yet</span>;
}

/** Five coverage states, two speeds, the queue, concentration and the findings funnel. No names. */
export function ReviewPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const r = o.review;
  const c = r.coverage;
  const k = fold();
  const covered = k.zero(c?.merged, "merges to read coverage from");
  // Merged pull requests whose reviews GitHub didn't return are in none of
  // the five states: said apart, never counted as "No review".
  const unknown = c?.unknown ?? 0;
  const known = c ? c.merged - unknown : 0;
  const reviewsGone = unavailableFor(o, "reviews");
  const humanFirst = k.ready(r.first_review_human, "first-review times");
  const anyFirst = r.first_review_any != null;
  const stamps = k.ready(r.rubber_stamp_by_size, "quick approvals by size");
  const queue = k.ready(r.queue, "the first-review queue");
  const conc = k.ready(r.concentration.top_share, "reviewer concentration");
  const funnel = k.ready(r.funnel, "CoderHelm's findings");
  const waited = r.queue?.over_3d ?? 0;
  const takeaway =
    waited > 0
      ? `${plural(waited, "pull request")} ${have(waited)} waited over 3 days for a first human review.`
      : r.queue
        ? "No pull request has waited over 3 days for a first human review."
        : c && known > 0
          ? `${c.human} of ${plural(known, "merged pull request")} had a human approval in the last 7 days${unknown > 0 ? `; ${unknown} more could not be read` : ""}.`
          : c && unknown > 0
            ? `Not available: GitHub didn't return the reviews of ${plural(unknown, "merged pull request")}.`
            : null;
  const gap = r.gap;
  return (
    <Card id="review" testId="panel-review" title="Review health" aside="The system, no names">
      {takeaway && <Takeaway tone={waited > 0 ? "warn" : "good"}>{takeaway}</Takeaway>}
      <div className="space-y-5">
        <UnavailableNote u={reviewsGone} />
        {covered && c && (
          <div>
            <Sub info="Every pull request merged in the last 7 days, counted in exactly one of these states." aside={`${plural(c.merged, "merge")}, 7 days`}>
              How merged pull requests were reviewed
            </Sub>
            {unknown > 0 && (
              <p className="mb-1 text-sm text-fg-secondary" data-testid="coverage-unknown">
                <span className="tabular-nums text-fg-strong">{unknown}</span> of {c.merged}: Not available
              </p>
            )}
            {known > 0 && (
              <div data-testid="coverage-bar">
                <BarRows
                  rows={COVERAGE.map((x) => ({
                    key: x.key,
                    label: x.label,
                    info: x.info,
                    n: c[x.key],
                    fill: x.fill,
                    text: x.key === "human" && known >= 10 ? `${c.human} (${pct(c.human / known)})` : undefined,
                  }))}
                />
              </div>
            )}
            <span role="img" aria-label={`${COVERAGE.map((x) => `${x.label} ${c[x.key]}`).join(", ")}${unknown > 0 ? `, Not available ${unknown}` : ""}`} className="sr-only">
              Coverage of merged pull requests
            </span>
          </div>
        )}
        {(humanFirst || anyFirst) && (
          <div>
            <Sub info="How long a pull request waits after it is ready for review before someone reviews it. The typical wait is the median; the slowest 15% waited at least the second figure.">Time to first review</Sub>
            <table className="w-full text-sm" data-testid="first-review">
              <thead>
                <tr className="text-xs text-fg-muted">
                  <th scope="col" className="pb-1 text-left font-normal">
                    <span className="sr-only">Reviewer</span>
                  </th>
                  <th scope="col" className="pb-1 text-right font-normal">Typical</th>
                  <th scope="col" className="pb-1 text-right font-normal">Slowest 15%</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["People", r.first_review_human, "review.first_review_human"],
                  ["Any reviewer", r.first_review_any, "review.first_review_any"],
                ].map(([label, p, path]) => (
                  <tr key={label as string} className="border-t border-line">
                    <th scope="row" className="py-1 text-left font-normal text-fg-secondary">{label as string}</th>
                    <td className="py-1 text-right">{p ? firstReviewCell(p as { p50: number; p85: number }, "p50") : <NotYet m={missingFor(o, path as string)} />}</td>
                    <td className="py-1 text-right">{p ? firstReviewCell(p as { p50: number; p85: number }, "p85") : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(queue || (r.flow && r.flow.length >= 2)) && (
          <div>
            <Sub info="Open pull requests that are ready for review and have no human review yet, grouped by how long they have waited.">Waiting for a first human review</Sub>
            {r.queue && (
              <div data-testid="review-queue">
                <BarRows
                  rows={[
                    { key: "u4", label: "Under 4 hours", n: r.queue.under_4h, fill: "bg-good-solid" },
                    { key: "h424", label: "4 to 24 hours", n: r.queue.h4_24, fill: "bg-info-solid" },
                    { key: "d13", label: "1 to 3 days", n: r.queue.d1_3, fill: "bg-warn-solid" },
                    { key: "o3", label: "Over 3 days", n: r.queue.over_3d, fill: "bg-bad-solid", href: hrefOf({ list: "stage=first_review&past=p85" }, scope) },
                  ]}
                  unit={""}
                />
                {(r.queue.unknown ?? 0) > 0 && <p className="mt-1 text-xs text-fg-muted">{r.queue.unknown} more: Not available</p>}
                {gap != null && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                    <span
                      data-testid="delta"
                      className={`inline-block whitespace-nowrap rounded-sm border px-1.5 text-xs ${gap === 0 ? "border-line bg-control text-fg-secondary" : gap < 0 ? "border-good-line bg-good-soft text-good" : "border-bad-line bg-bad-soft text-bad"}`}
                    >
                      {gap === 0 ? "As many reviews done as asked for this week" : gap < 0 ? `${plural(-gap, "more review")} done than asked for this week` : `${plural(gap, "more review")} asked for than done this week`}
                    </span>
                    <Info text="Review requests asked for this week minus reviews done. Below zero, the queue is shrinking." />
                  </p>
                )}
              </div>
            )}
            {r.flow && r.flow.length >= 2 && (
              <div className="mt-3">
                <QueueFlow weeks={r.flow} />
              </div>
            )}
          </div>
        )}
        {stamps && r.rubber_stamp_by_size && (
          <div>
            <Sub info="Approvals that came quickly with no comment, as a share of approvals, by pull request size. A rate shows only from 10 pull requests in a size.">Quick approvals with no comment</Sub>
            <div data-testid="review-stamps">
              <BarRows
                rows={SIZE_WORDS.map((x) => {
                  const v = r.rubber_stamp_by_size![x.key];
                  return { key: x.key, label: x.label, n: v == null ? null : Math.round(v * 100), text: v == null ? "under 10" : pct(v), fill: "bg-accent-solid" };
                })}
              />
            </div>
          </div>
        )}
        {(conc || (r.single_reviewer_paths && r.single_reviewer_paths.length > 0)) && (
          <div className="space-y-3">
            {conc && r.concentration.top_share != null && (
              <StatRow
                label="Human reviews done by the busiest 20% of reviewers"
                info="If review work were spread evenly, 20% of reviewers would do 20% of it. A high share means a few people carry the reviews."
                value={pct(r.concentration.top_share)}
                testId="review-concentration"
              >
                {r.concentration.delta != null && (
                  <div className="mt-1">
                    <Delta n={Math.round(r.concentration.delta * 100)} noun="points" ofWhat="last week" />
                  </div>
                )}
              </StatRow>
            )}
            {r.single_reviewer_paths && r.single_reviewer_paths.length > 0 && (
              <div>
                <Sub info="Folders where one person has done all the reviews lately. If they are away, those changes wait.">Folders with only one reviewer</Sub>
                <ShowAll
                  testId="single-reviewer-paths"
                  items={r.single_reviewer_paths}
                  render={(x) => (
                    <span className="flex min-w-0 items-baseline justify-between gap-3">
                      <Code>{x.path}</Code>
                      <span className="shrink-0 text-xs text-fg-muted">{repoOf(x.repo)}</span>
                    </span>
                  )}
                />
              </div>
            )}
          </div>
        )}
        {funnel && r.funnel && (
          <div>
            <Sub info="What happened to the problems CoderHelm raised in its reviews. Each step is a share of the ones raised.">What happened to CoderHelm&apos;s review findings</Sub>
            <div data-testid="review-funnel">
              <BarRows
                rows={[
                  { key: "raised", label: "Raised", n: r.funnel.raised, fill: "bg-info-solid" },
                  { key: "ack", label: "Acknowledged", n: r.funnel.acknowledged, fill: "bg-info-solid", info: "Someone replied or reacted." },
                  { key: "changed", label: "Code changed", n: r.funnel.changed, fill: "bg-info-solid", info: "A later commit touched the lines it pointed at." },
                  { key: "verified", label: "Verified fixed", n: r.funnel.verified, fill: "bg-good-solid", info: "CoderHelm checked the new code and the problem was gone.", text: r.funnel.raised >= 10 ? `${r.funnel.verified} (${pct(r.funnel.verified / r.funnel.raised)})` : undefined },
                ]}
              />
              <p className="mt-2 flex justify-between gap-3 text-xs text-fg-muted">
                <span>
                  Dismissed as incorrect
                  <Info text="Someone marked the finding as wrong. These are not counted in the steps above." />
                </span>
                <span className="tabular-nums">{r.funnel.incorrect}</span>
              </p>
            </div>
          </div>
        )}
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
      </div>
    </Card>
  );
}

const SEV = ["critical", "high", "medium", "low"] as const;
const SEV_FILL: Record<(typeof SEV)[number], string> = { critical: "bg-bad-solid", high: "bg-severe-solid", medium: "bg-warn-solid", low: "bg-info-solid" };

/** Findings by severity as bars, each labelled with its fix deadline when it has one. */
function SeverityBars({ counts, days, testId }: { counts: Record<(typeof SEV)[number], number>; days?: Record<(typeof SEV)[number], number>; testId?: string }) {
  return (
    <div data-testid={testId}>
      <BarRows
        rows={SEV.map((x) => ({
          key: x,
          label: (
            <>
              <span className="capitalize">{x}</span>
              {days && <span className="text-fg-muted"> fix in {days[x]} days</span>}
            </>
          ),
          n: counts[x],
          fill: SEV_FILL[x],
        }))}
      />
    </div>
  );
}

/** Security fixes against the org's SLA, bypasses, approvals and CoderHelm's own exempt merges. */
export function SecurityPanel({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const s = o.security;
  const k = fold();
  const total = (c: Record<(typeof SEV)[number], number> | null | undefined) => (c ? SEV.reduce((a, x) => a + c[x], 0) : null);
  const rows = [
    k.zero(total(s.open), "open security fixes") && (
      <div key="open">
        <Sub info="Open pull requests that fix a security problem, by severity. Known-exploited counts as critical.">Open security fixes</Sub>
        <SeverityBars counts={s.open!} days={s.sla_days} testId="security-open" />
      </div>
    ),
    k.zero(s.past_sla?.length, "fixes past their SLA") && (
      <StatRow key="sla" label="Past their deadline" info="Security fixes still open after the deadline set for their severity." value={<Num testId="security-past-sla">{s.past_sla!.length}</Num>} unit={s.past_sla!.length === 1 ? "fix" : "fixes"}>
        <div className="mt-1">
          <ShowAll
            items={s.past_sla!}
            render={(x) => (
              <Link href={prHref(x.key, scope)} className={`block rounded hover:text-fg ${focusRing}`}>
                <ListRow left={<span className="underline underline-offset-2">{`${repoOf(x.key)}, ${x.severity}`}</span>} right={`open ${durLong(x.age_secs)}`} />
              </Link>
            )}
          />
        </div>
      </StatRow>
    ),
    k.zero(s.bypasses?.count, "bypass merges") && (
      <StatRow
        key="bypass"
        label="Merged by bypassing review"
        info="Pull requests merged by someone allowed to skip the review rule."
        value={<Num testId="security-bypasses">{s.bypasses!.count}</Num>}
        unit={s.bypasses!.count === 1 ? "merge" : "merges"}
        note={`${s.bypasses!.reviewed_after} of them got a review afterwards.`}
      />
    ),
    k.zero(s.exempt_by_coderhelm, "exempt merges by CoderHelm", true) && <StatRow key="exempt" label="Merged by CoderHelm under an exemption" value={<Num>{s.exempt_by_coderhelm}</Num>} unit={s.exempt_by_coderhelm === 1 ? "merge" : "merges"} />,
    k.zero(s.no_human_approval?.total, "merges without a human approval", true) && (
      <StatRow key="human" label="Merged with no independent human approval" value={<Num>{s.no_human_approval!.total}</Num>} unit={s.no_human_approval!.total === 1 ? "merge" : "merges"}>
        <dl className="mt-1.5 space-y-0.5 border-l border-line pl-3 text-xs">
          {[
            ["People's pull requests", s.no_human_approval!.person],
            ["CoderHelm's pull requests", s.no_human_approval!.coderhelm],
            ["Other bots' pull requests", s.no_human_approval!.bot],
          ].map(([l, n]) => (
            <div key={l as string} className="flex justify-between gap-3">
              <dt className="text-fg-muted">{l}</dt>
              <dd className={`tabular-nums ${n ? "text-fg-secondary" : "text-fg-subtle"}`}>{n}</dd>
            </div>
          ))}
        </dl>
      </StatRow>
    ),
    k.zero(s.sensitive_without_owner, "sensitive-path merges without an owner", true) && (
      <StatRow key="sensitive" label="Sensitive folders merged without an owner" info="Changes under a path you marked sensitive that no code owner approved." value={<Num>{s.sensitive_without_owner}</Num>} unit={s.sensitive_without_owner === 1 ? "merge" : "merges"} />
    ),
    // Zero counts mean "none" only while the alerts can be read; otherwise
    // the row stays, with the words that say why they can't.
    (s.alerts && s.alerts.dependabot !== "on" ? true : k.zero(total(s.alerts?.open_without_pr), "security alerts without a PR")) && (
      <div key="alerts">
        <Sub info="Open security alerts from GitHub that no pull request is fixing yet.">Security alerts with no pull request</Sub>
        {s.alerts!.dependabot === "on" ? (
          <SeverityBars counts={s.alerts!.open_without_pr} testId="security-alerts" />
        ) : (
          <p className="text-sm text-fg-secondary" data-testid="security-alerts">
            Not read
          </p>
        )}
        <p className="mt-1 text-xs text-fg-muted" data-testid="security-alerts-text">
          {s.alerts!.text}
        </p>
      </div>
    ),
    s.dependency && s.dependency.some((d) => d.merge_rate != null) && (
      <div key="deps">
        <Sub info="Dependency update pull requests from the last 30 days. Superseded means a newer one replaced it before it merged.">Dependency pull requests, 30 days</Sub>
        <table className="w-full text-sm" data-testid="security-deps">
          <thead>
            <tr className="text-xs text-fg-muted">
              <th scope="col" className="pb-1 text-left font-normal"><span className="sr-only">Kind</span></th>
              <th scope="col" className="pb-1 text-right font-normal">Merged</th>
              <th scope="col" className="pb-1 text-right font-normal">Replaced by a newer one</th>
            </tr>
          </thead>
          <tbody>
            {s.dependency
              .filter((d) => d.merge_rate != null)
              .map((d) => (
                <tr key={d.group} className="border-t border-line tabular-nums">
                  <th scope="row" className="py-1 text-left font-normal text-fg-secondary">{d.group}</th>
                  <td className="py-1 text-right text-fg-strong">{pct(d.merge_rate!)}</td>
                  <td className="py-1 text-right text-fg-strong">{pct(d.superseded ?? 0)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    ),
  ].filter(Boolean);
  const late = s.past_sla?.length ?? 0;
  const takeaway = s.past_sla == null ? null : late > 0 ? `${plural(late, "security fix", "security fixes")} ${have(late)} gone past ${late === 1 ? "its" : "their"} deadline.` : "No security fix is past its deadline.";
  return (
    <Card
      id="security"
      testId="panel-security"
      title="Security and policy"
      aside={<span>Fix deadlines are set in Pull request settings<Info text={`Known-exploited counts as critical. Critical ${s.sla_days.critical} days, high ${s.sla_days.high}, medium ${s.sla_days.medium}, low ${s.sla_days.low}.`} /></span>}
    >
      {takeaway && <Takeaway tone={late > 0 ? "bad" : "good"}>{takeaway}</Takeaway>}
      <div className="space-y-4">
        {rows}
        <Rest zeros={k.zeros} pending={k.pending} none="No" />
        {s.alerts?.code_scanning === "needs_permission" && (
          <p className="text-xs text-fg-muted" data-testid="security-code-scanning">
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
        <>
        <Takeaway tone={all.some((e) => e.severity >= 3) ? "bad" : undefined}>
          {plural(all.length, "notable event")} this week{all.filter((e) => e.severity >= 3).length > 0 ? `, ${all.filter((e) => e.severity >= 3).length} of them serious` : ""}.
          {all.length > 8 && !kind ? " The latest 8 are shown." : ""}
        </Takeaway>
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
        </>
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
    review: r.coverage
      ? (r.coverage.unknown ?? 0) >= r.coverage.merged
        ? `Review: Not available for ${r.coverage.merged} merged`
        : `Review: ${r.coverage.human} of ${r.coverage.merged - (r.coverage.unknown ?? 0)} human-approved, AI only ${r.coverage.ai_only}, none ${r.coverage.none}${r.coverage.unknown ? `, ${r.coverage.unknown} Not available` : ""}`
      : "Review: not enough history yet",
    security: s.past_sla ? `Security: ${s.past_sla.length} past SLA${s.bypasses ? `, ${s.bypasses.count} bypass${s.bypasses.count === 1 ? "" : "es"}` : ""}` : "Security: not recorded yet",
    events: `Events: ${(o.events ?? []).length} this week`,
  };
}
