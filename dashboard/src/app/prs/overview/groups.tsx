"use client";

// Where every open pull request is: the headline, the groups a person can
// move (biggest lever first), what moves on its own, and the forgotten ones.
// The words are the server's; every group's count is its pull requests.

import Link from "next/link";
import { useState } from "react";
import type { OverviewGroup, OverviewPr, PrsOverview } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { ShapeIcon } from "@/components/list";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { InlineCode } from "@/components/inline-code";
import { durWords, listHref, lookOf, prHref, type Scope, waitedWords } from "./model";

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
              <ShapeIcon shape={lookOf(p.code).shape} tone={lookOf(p.code).tone} />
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

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("secondary", "sm")}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 2000);
        });
      }}
      aria-label={`Copy the comment ${text}`}
      data-testid="copy-ask"
    >
      {done ? "Copied" : "Copy the comment"}
    </button>
  );
}

/** One pull request: its title, who has to act, how long it has waited, and what is special about it. */
export function PrLine({ p, scope, code }: { p: OverviewPr; scope: Scope; code: string }) {
  const waited = p.waited_secs != null ? durWords(p.waited_secs) : waitedWords(p.waiting_since);
  const who = p.owner ? `@${p.owner}` : p.who ?? "";
  return (
    <li className="flex min-w-0 flex-col gap-1 py-2.5" data-testid="group-pr">
      <div className="min-w-0">
        <Link href={prHref(p.key, scope)} className={`text-sm font-medium text-fg [overflow-wrap:anywhere] hover:underline ${focusRing}`}>
          {p.title}
        </Link>
        <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">
          <span>{p.key}</span>
          {p.note && <span> · {p.note}</span>}
          {p.ask && (
            <span>
              {" "}
              · Ask CoderHelm: <InlineCode text={`\`${p.ask}\``} />
            </span>
          )}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {who && (
          <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]" data-testid="pr-who">
            {code === "ready" ? `Merge: ${who}` : who}
          </span>
        )}
        {waited && <span className="tabular-nums text-fg-muted">waited {waited}</span>}
        {p.url && (
          <a href={p.url} target="_blank" rel="noreferrer" className={linkButton} aria-label={`${code === "ready" ? "Merge" : "Open"} ${p.key} on GitHub`}>
            {code === "ready" ? "Merge on GitHub" : "GitHub"}
          </a>
        )}
        {p.ask && <Copy text={p.ask} />}
      </div>
    </li>
  );
}

function GroupCard({ g, scope }: { g: OverviewGroup; scope: Scope }) {
  const look = lookOf(g.code);
  return (
    <section id={`group-${g.code}`} aria-labelledby={`group-${g.code}-title`} className={`${cardClass} scroll-mt-20`} data-testid={`group-${g.code}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={`group-${g.code}-title`} className="flex items-center gap-2 text-base font-semibold text-fg-strong">
          <ShapeIcon shape={look.shape} tone={look.tone} />
          {g.label}
          <span className="font-normal tabular-nums text-fg-muted" data-testid="group-count">
            {g.count}
          </span>
        </h3>
        {g.act && <p className="text-sm text-fg-secondary">{g.act}</p>}
      </div>
      <p className="mt-1 text-sm text-fg-muted [overflow-wrap:anywhere]">{g.why}</p>
      <ul className="mt-2 divide-y divide-line">
        {g.prs.map((p) => (
          <PrLine key={p.key} p={p} scope={scope} code={g.code} />
        ))}
      </ul>
      {g.more > 0 && (
        <Link href={listHref(scope, [g.code])} className={`mt-2 inline-block ${linkButton}`} data-testid="group-more">
          {g.more} more in the list
        </Link>
      )}
    </section>
  );
}

/** The groups a person moves, biggest lever first: ready, an answer CoderHelm needs, then what is stuck or waits for a review. */
export function Groups({ o, scope }: { o: PrsOverview; scope: Scope }) {
  const mine = o.groups.filter((g) => !g.moving && g.code !== "draft" && g.code !== "unknown");
  if (!mine.length) return null;
  return (
    <section aria-labelledby="groups-title" data-testid="overview-groups">
      <SectionHeading id="groups-title">What to do next</SectionHeading>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        {mine.map((g) => (
          <GroupCard key={g.code} g={g} scope={scope} />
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
                <PrLine key={p.key} p={p} scope={scope} code={g.code} />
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
              <PrLine key={p.key} p={p} scope={scope} code="forgotten" />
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
