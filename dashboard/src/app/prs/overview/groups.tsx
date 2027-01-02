"use client";

// Where every open pull request is: the headline, the groups a person can
// move (biggest lever first), what moves on its own, and the forgotten ones.
// The words are the server's; every group's count is its pull requests.

import Link from "next/link";
import { useState } from "react";
import { api, type OverviewGroup, type OverviewPr, type PrRow, type PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { ShapeIcon } from "@/components/list";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { InlineCode } from "@/components/inline-code";
import { CHECKS_WAIT_OUTSIDE } from "@/lib/waiting-line";
import { actionOf, cleanTitle, durWords, listHref, lookOf, prHref, type Scope, sharedOrg, shortKey, waitedWords } from "./model";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Something to act on now, only when there is one: a failing main branch, a security deadline passed, a merge around the rules. */
export function Alerts({ o }: { o: PrsOverview }) {
  if (!o.alerts.length) return null;
  return (
    <section aria-label="Needs attention now" className="space-y-2 [overflow-wrap:anywhere]" data-testid="overview-alerts">
      {o.alerts.map((a, i) => (
        <div key={`${a.kind}-${i}`} role="alert" className="rounded-lg border border-bad-line bg-bad-soft px-4 py-3 text-sm text-fg" data-testid={`alert-${a.kind}`}>
          <p className="font-medium text-bad">{a.text}</p>
          {a.detail && <p className="mt-1 text-fg-secondary">Failing: {a.detail}</p>}
          {a.prs.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {a.prs.map((p) => (
                <li key={p.key}>
                  <a href={p.url} target="_blank" rel="noreferrer" className={`text-fg-secondary underline decoration-line-emphasis underline-offset-4 hover:text-fg ${focusRing}`}>
                    {p.title} <span className="text-fg-muted">{p.key}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {a.url && (
            <a href={a.url} target={a.url.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={`mt-1 inline-block ${linkButton}`}>
              Open it
            </a>
          )}
        </div>
      ))}
    </section>
  );
}

/** Every group in one bar, each its share of the open pull requests; a segment opens its group. */
function StatusBar({ o }: { o: PrsOverview }) {
  const parts: { code: string; label: string; count: number }[] = [...o.groups, ...(o.forgotten ? [o.forgotten] : [])];
  if (!o.total) return null;
  return (
    <div className="mt-4" data-testid="overview-bar">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-hover" aria-hidden="true">
        {parts.map((p) => (
          <div key={p.code} className={`${lookOf(p.code).bg} h-full border-r-2 border-canvas last:border-r-0`} style={{ width: `${(p.count / o.total) * 100}%` }} title={`${p.label}: ${p.count}`} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-label="Open pull requests by where they are">
        {parts.map((p) => (
          <li key={p.code}>
            <a href={`#group-${p.code}`} className={`inline-flex items-center gap-1.5 rounded hover:text-fg ${focusRing}`} data-testid={`bar-${p.code}`}>
              {/* The bar's own segment colour, so the key matches what it explains. */}
              <span aria-hidden="true" data-swatch={p.code} className={`${lookOf(p.code).bg} h-2.5 w-2.5 shrink-0`} />
              <span>
                {p.label} <span className="tabular-nums text-fg-secondary">{p.count}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The one sentence at the top, and the one that accounts for the rest. */
export function Headline({ o, scope }: { o: PrsOverview; scope: Scope }) {
  return (
    <section aria-labelledby="overview-headline" className={cardClass} data-testid="overview-headline">
      <h2 id="overview-headline" className="text-xl font-semibold text-fg-strong" data-testid="headline-text">
        {o.headline.text}
      </h2>
      {o.headline.detail && (
        <p className="mt-1 text-sm text-fg-secondary" data-testid="headline-detail">
          {o.headline.detail}
        </p>
      )}
      <StatusBar o={o} />
      {o.total > 0 && (
        <p className="mt-3 text-xs text-fg-muted">
          <Link href={listHref(scope)} className={`underline decoration-line-emphasis underline-offset-4 hover:text-fg ${focusRing}`}>
            See all {plural(o.total, "open pull request")} in the list
          </Link>
        </p>
      )}
    </section>
  );
}

function Copy({ text, keyText, className }: { text: string; keyText: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className ?? buttonClass("secondary", "sm")}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 2000);
        });
      }}
      title={`Copies the comment ${text}: post it on ${keyText} and CoderHelm fixes it`}
      aria-label={`Copy the comment ${text} for ${keyText}`}
      data-testid="copy-ask"
    >
      {done ? "Copied" : "Ask CoderHelm"}
    </button>
  );
}

/** One row, the same shape whichever group it is in. */
export interface RowData {
  key: string;
  title: string;
  url?: string | null;
  /** One short status: "Nobody has reviewed it", "test fails". */
  note?: string | null;
  /** What a check outside the code waits on, and what to do about it: a line of its own, never cut. */
  cause?: string | null;
  who?: string | null;
  waited?: string | null;
  ask?: string | null;
}

/** An overview pull request as a row. */
export function rowOf(p: OverviewPr): RowData {
  return {
    key: p.key,
    title: p.title,
    url: p.url,
    note: p.note || null,
    who: p.owner ? `@${p.owner}` : p.who ?? null,
    waited: p.waited_secs != null ? durWords(p.waited_secs) : waitedWords(p.waiting_since),
    ask: p.ask,
  };
}

/** A list row as an overview row, for the ones past the first few. */
export function rowOfList(r: PrRow): RowData {
  const status = String(r.status ?? "");
  const from = r.next?.from?.find((f) => f.startsWith("person:") || f.startsWith("team:"));
  const outside = r.next?.code === CHECKS_WAIT_OUTSIDE;
  const note =
    status === "ready"
      ? r.approval?.text
      : status === "checks_failing"
        ? outside
          ? "Cause outside the code"
          : r.checks?.required_failed?.length
            ? `${r.checks.required_failed[0]} fails`
            : "A check fails"
        : status === "conflicts"
          ? `Clashes with ${r.base || "its base"}`
          : status === "review"
            ? r.reviews?.requested?.length
              ? `Asked @${r.reviews.requested[0]}`
              : "Nobody was asked"
            : null;
  return {
    key: r.key,
    title: r.title,
    url: r.url,
    note: note || null,
    cause: outside ? r.next?.text?.trim() || null : null,
    who: from ? `@${from.replace(/^(person|team):/, "")}` : null,
    waited: waitedWords(r.waiting_since),
  };
}

/** The row's layout: one line wide; on a phone the title, then its meta and button. */
/** The row's layout: on a phone the title, then its meta and button; from sm up a grid, so every column lines up down a group. */
const LINE =
  "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid sm:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,13rem)_8.5rem_4.5rem_8.5rem] sm:gap-x-4";
const TITLE = "min-w-0 flex-1 basis-full truncate text-sm sm:basis-auto";
/** On a phone at most two lines beside the button, and what would be a third is left out whole; from sm up its parts are the grid's columns. */
const META = "flex min-w-0 flex-1 items-center gap-x-2 overflow-hidden whitespace-nowrap text-xs text-fg-muted max-sm:max-h-10 max-sm:flex-wrap max-sm:leading-5 sm:contents";
/** The status: on a phone a line of its own, whole or not at all (the 1px before it makes a label wider than the line wrap out of sight). */
const STATUS = "flex min-w-0 max-sm:order-last max-sm:h-5 max-sm:basis-full max-sm:flex-wrap max-sm:content-start max-sm:items-center max-sm:overflow-hidden max-sm:before:h-5 max-sm:before:w-px max-sm:before:content-[''] sm:text-xs";

/** One pull request on one line: its title (a ticket key muted before it), where it is, one status, who it waits on, how long, and one button. */
export function PrLine({ p, scope, code, org }: { p: RowData; scope: Scope; code: string; org: string | null }) {
  const { ticket, text } = cleanTitle(p.title);
  const where = shortKey(p.key, org);
  const act = actionOf(code, p.url);
  return (
    <li className={LINE} data-testid="group-pr">
      <div className={TITLE} title={p.title}>
        <Link href={prHref(p.key, scope)} className={`rounded font-medium text-fg-strong hover:underline ${focusRing}`}>
          {ticket && <span className="mr-1.5 font-normal text-fg-muted">{ticket}</span>}
          {text}
        </Link>
      </div>
      <div className={META}>
        <span className="shrink-0 truncate tabular-nums sm:min-w-0 sm:text-xs sm:text-fg-muted" title={p.key} data-testid="pr-key">
          {where}
        </span>
        <span className={`${STATUS}${p.cause ? " max-sm:hidden" : ""}`}>
          {/* On a phone the cause's own line says it. */}
          {p.note && (
            <span className="min-w-0 max-w-64 truncate rounded-sm border border-line-strong px-1.5 text-fg-secondary max-sm:max-w-none max-sm:shrink-0 max-sm:leading-4" title={p.note} data-testid="pr-note">
              {p.note}
            </span>
          )}
        </span>
        <span className="min-w-0 truncate text-fg-secondary max-sm:hidden sm:text-xs" title={p.who ? (code === "ready" ? `${p.who} can merge it` : `Waiting on ${p.who}`) : undefined}>
          {p.who && <span data-testid="pr-who">{p.who}</span>}
        </span>
        <span className="shrink-0 tabular-nums sm:text-right sm:text-xs sm:text-fg-muted">{p.waited}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:justify-self-stretch">
        {p.ask ? (
          <Copy text={p.ask} keyText={p.key} className={`${buttonClass("secondary", "sm")} sm:w-full sm:justify-center`} />
        ) : (
          act && (
            <a href={act.href} target="_blank" rel="noreferrer" className={`${buttonClass("secondary", "sm")} sm:w-full sm:justify-center`} aria-label={`${act.words} ${p.key} on GitHub`} data-testid="pr-action">
              {act.words}
            </a>
          )
        )}
      </div>
      {p.cause && (
        <p className="min-w-0 basis-full text-xs text-fg-muted [overflow-wrap:anywhere] sm:col-span-full" data-testid="pr-cause">
          <InlineCode text={p.cause} />
        </p>
      )}
    </li>
  );
}

/** One group: its heading on one line, its first pull requests, and the rest opened in place. */
function GroupBlock({ g, scope, org }: { g: OverviewGroup; scope: Scope; org: string | null }) {
  const look = lookOf(g.code);
  const [rest, setRest] = useState<RowData[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = new Set(g.prs.map((p) => p.key));
  const more = async () => {
    if (rest) {
      setRest(null);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const page = await api.listPrs({ org: scope.org || undefined, repo: scope.repo || undefined, status: g.code, limit: 200 });
      setRest(page.prs.filter((r) => !shown.has(r.key)).map(rowOfList));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <section id={`group-${g.code}`} aria-labelledby={`group-${g.code}-title`} className="scroll-mt-20 border-line-strong not-first:mt-6 not-first:border-t" data-testid={`group-${g.code}`}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-line bg-hover/40 px-4 pb-2 pt-3">
        <h3 id={`group-${g.code}-title`} className="flex items-center gap-2 text-base font-semibold text-fg-strong">
          <ShapeIcon shape={look.shape} tone={look.tone} />
          {g.label}
          <span className="font-normal tabular-nums text-fg-muted" data-testid="group-count">
            {g.count}
          </span>
        </h3>
        <p className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="group-why">
          {g.why}
        </p>
      </div>
      <ul className="divide-y divide-line">
        {g.prs.map((p) => (
          <PrLine key={p.key} p={rowOf(p)} scope={scope} code={g.code} org={org} />
        ))}
        {rest?.map((p) => (
          <PrLine key={p.key} p={p} scope={scope} code={g.code} org={org} />
        ))}
      </ul>
      {g.more > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-sm">
          <button type="button" onClick={() => void more()} aria-expanded={!!rest} disabled={loading} className={`text-accent hover:underline disabled:opacity-60 ${focusRing}`} data-testid="group-more">
            {loading ? "Reading…" : rest ? "Show fewer" : `${g.more} more`}
          </button>
          {(rest || failed) && (
            <Link href={listHref(scope, [g.code])} className={`text-xs text-fg-muted underline decoration-line-emphasis underline-offset-4 hover:text-fg ${focusRing}`} data-testid="group-list">
              {failed ? "Couldn't read them here: open them in the list" : "Open them in the list"}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/** The groups a person moves, biggest lever first, as one list: each group's heading inline, then its pull requests one per line. */
export function Groups({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const mine = o.groups.filter((g) => !g.moving && g.code !== "draft" && g.code !== "unknown");
  if (!mine.length) return null;
  const org = sharedOrg(o.groups.flatMap((g) => g.prs.map((p) => p.key)).concat(o.forgotten?.prs.map((p) => p.key) ?? []));
  return (
    <section aria-labelledby="groups-title" data-testid="overview-groups">
      <SectionHeading id="groups-title">What to do next</SectionHeading>
      <div className="mt-3 overflow-hidden rounded-lg border border-line bg-surface" data-testid="groups-list">
        {mine.map((g) => (
          <GroupBlock key={g.code} g={g} scope={scope} org={org} />
        ))}
      </div>
    </section>
  );
}

/** What moves on its own, the drafts and what isn't read yet: one line each, opened on demand. */
export function Moving({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const rest = o.groups.filter((g) => g.moving || g.code === "draft" || g.code === "unknown");
  if (!rest.length) return null;
  return (
    <section aria-labelledby="moving-title" data-testid="overview-moving">
      <SectionHeading id="moving-title">Nothing for you to do yet</SectionHeading>
      <div className={`${cardClass} mt-3 divide-y divide-line !py-0`}>
        {rest.map((g) => (
          <details key={g.code} id={`group-${g.code}`} className="group scroll-mt-20 py-3" data-testid={`group-${g.code}`}>
            <summary className={`flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 rounded text-sm ${focusRing}`}>
              <ShapeIcon shape={lookOf(g.code).shape} tone={lookOf(g.code).tone} />
              <span className="font-medium text-fg">{g.label}</span>
              <span className="tabular-nums text-fg-muted" data-testid="group-count">
                {g.count}
              </span>
              <span className="min-w-0 text-fg-muted [overflow-wrap:anywhere]">{g.why}</span>
            </summary>
            <ul className="mt-1 divide-y divide-line">
              {g.prs.map((p) => (
                <PrLine key={p.key} p={rowOf(p)} scope={scope} code={g.code} org={sharedOrg(g.prs.map((x) => x.key))} />
              ))}
            </ul>
            {g.more > 0 && (
              <Link href={listHref(scope, [g.code])} className={`mt-1 inline-block ${linkButton}`}>
                {g.more} more in the list
              </Link>
            )}
          </details>
        ))}
      </div>
    </section>
  );
}

/** The forgotten ones in one line, with a way to look at them and to close old ones in bulk. */
export function Forgotten({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const f = o.forgotten;
  if (!f) return null;
  return (
    <section id="group-forgotten" aria-labelledby="forgotten-title" className="scroll-mt-20" data-testid="overview-forgotten">
      <SectionHeading id="forgotten-title" count={f.count}>
        Forgotten
      </SectionHeading>
      <div className={`${cardClass} mt-3`}>
        <p className="text-sm text-fg">{f.text}</p>
        <p className="mt-1 text-sm text-fg-muted">They aren&apos;t counted as stuck. Close the ones nobody needs, or pick one back up.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={listHref(scope, ["forgotten"])} className={buttonClass("secondary", "sm")} data-testid="forgotten-review">
            Look through them
          </Link>
          <Link href="/reviewer/stale" className={buttonClass("secondary", "sm")} data-testid="forgotten-close">
            Close old ones in bulk
          </Link>
        </div>
        <details className="mt-3">
          <summary className={`cursor-pointer rounded text-xs text-fg-muted hover:text-fg ${focusRing}`}>Show the oldest {Math.min(f.prs.length, f.count)}</summary>
          <ul className="mt-1 divide-y divide-line">
            {f.prs.map((p) => (
              <PrLine key={p.key} p={rowOf(p)} scope={scope} code="forgotten" org={sharedOrg(f.prs.map((x) => x.key))} />
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}

/** The exact figures, for whoever wants them. Nothing here changes what the page says above. */
export function Details({ o }: { o: PrsOverview }) {
  const d = o.details;
  const r = d.reviewed;
  return (
    <details className={cardClass} data-testid="overview-details">
      <summary className={`cursor-pointer rounded text-sm font-medium text-fg ${focusRing}`}>Details: the exact figures</summary>
      <div className="mt-4 space-y-6 text-sm">
        <div className="overflow-x-auto">
          <h3 className="font-medium text-fg">How long things usually take{d.borrowed ? " (this repo has few merges, so its whole org's)" : ""}</h3>
          <table className="mt-2 w-full min-w-[34rem] text-left [&_td]:whitespace-nowrap">
            <thead className="text-xs text-fg-muted">
              <tr>
                <th className="py-1 font-normal">Over the last 90 days</th>
                <th className="py-1 text-right font-normal">Half within</th>
                <th className="py-1 text-right font-normal">85 in 100 within</th>
                <th className="py-1 text-right font-normal">Out of</th>
              </tr>
            </thead>
            <tbody>
              {d.usual.map((u) => (
                <tr key={u.label} className="border-t border-line">
                  <td className="py-1.5 text-fg-secondary">{u.label}</td>
                  {u.usual ? (
                    <>
                      <td className="py-1.5 text-right tabular-nums">{secsExact(u.usual.half_secs)}</td>
                      <td className="py-1.5 text-right tabular-nums">{secsExact(u.usual.most_secs)}</td>
                      <td className="py-1.5 text-right tabular-nums">{u.usual.of}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="py-1.5 text-right text-fg-muted">
                      Fewer than 10, so not said
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="font-medium text-fg">Who approved what merged in the last {d.days} days</h3>
          <p className="mt-1 text-fg-secondary" data-testid="details-reviewed">
            Of {plural(r.merged, "merged pull request")}: {r.people} approved by a person, {r.coderhelm} by CoderHelm&apos;s review only, {r.nobody} by nobody
            {r.unknown ? `, and ${r.unknown} whose reviews GitHub didn't give` : ""}.
          </p>
        </div>
        {d.checks.length > 0 && (
          <div>
            <h3 className="font-medium text-fg">Checks</h3>
            <ul className="mt-1 space-y-0.5 text-fg-secondary">
              {d.checks.map((c) => (
                <li key={`${c.repo}-${c.check}`}>
                  <InlineCode text={`\`${c.check}\``} /> in {c.repo}: {c.holding ? `failing on ${plural(c.holding, "open pull request")}` : ""}
                  {c.holding && c.retried > 1 ? "; " : ""}
                  {c.retried > 1 ? `failed, then passed unchanged ${plural(c.retried, "time")}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        {d.repos.length > 0 && (
          <div className="overflow-x-auto">
            <h3 className="font-medium text-fg">Repositories</h3>
            <table className="mt-2 w-full min-w-[36rem] text-left [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap" data-testid="details-repos">
              <thead className="text-xs text-fg-muted">
                <tr>
                  <th className="py-1 font-normal">Repository</th>
                  <th className="py-1 text-right font-normal">Open</th>
                  <th className="py-1 text-right font-normal">Ready</th>
                  <th className="py-1 text-right font-normal">Stuck</th>
                  <th className="py-1 text-right font-normal">Forgotten</th>
                  <th className="py-1 text-right font-normal">Merged, {d.days} days</th>
                  <th className="py-1 text-right font-normal">Half merge within</th>
                </tr>
              </thead>
              <tbody>
                {d.repos.map((x) => (
                  <tr key={x.repo} className="border-t border-line">
                    <td className="py-1.5 pr-4 text-fg-secondary">{x.repo}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.open}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.ready}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.stuck}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.forgotten}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.merged}</td>
                    <td className="py-1.5 text-right tabular-nums text-fg-muted">{x.half_secs != null ? secsExact(x.half_secs) : "Too few"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {o.better.rate && (
          <div data-testid="details-rate-rule">
            <h3 className="font-medium text-fg">How the merge rate is counted</h3>
            <p className="mt-1 text-fg-secondary">{o.better.rate.rule}</p>
          </div>
        )}
        {(o.unavailable.length > 0 || o.missing.length > 0) && (
          <div data-testid="details-gaps">
            <h3 className="font-medium text-fg">What CoderHelm couldn&apos;t read</h3>
            <ul className="mt-1 space-y-1 text-fg-secondary">
              {o.unavailable.map((u) => (
                <li key={u.what}>{u.text}</li>
              ))}
              {o.missing.map((m) => (
                <li key={m.path}>{m.text}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-fg-muted">
          Every count covers every pull request in the installed repos: people&apos;s, CoderHelm&apos;s and other bots&apos;. Times start when a pull request is ready for review. No share and no
          &quot;usually&quot; is given on fewer than 10.
        </p>
      </div>
    </details>
  );
}

/** "3 hours 10 minutes", "2 days 3 hours": exact enough for the details. */
function secsExact(secs: number): string {
  const n = (v: number, w: string) => `${v} ${w}${v === 1 ? "" : "s"}`;
  if (secs < 3600) return n(Math.max(1, Math.round(secs / 60)), "minute");
  if (secs < 86_400) {
    const h = Math.floor(secs / 3600);
    const m = Math.round((secs % 3600) / 60);
    return m ? `${n(h, "hour")} ${n(m, "minute")}` : n(h, "hour");
  }
  const d = Math.floor(secs / 86_400);
  const h = Math.round((secs % 86_400) / 3600);
  return h ? `${n(d, "day")} ${n(h, "hour")}` : n(d, "day");
}
