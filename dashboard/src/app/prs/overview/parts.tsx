"use client";

// Small pieces the overview's sections share: a titled card, a link that
// goes wherever an overview link points, the "not enough history yet" words,
// and one labeled number.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { OverviewLink, OverviewMissing, OverviewUnavailable } from "@/lib/api";
import { cardClass, SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { gapWords, hrefOf, isExternal, type Scope } from "./model";

export function AnyLink({ link, scope, children, className = "", testId }: { link: OverviewLink | null | undefined; scope: Scope; children: ReactNode; className?: string; testId?: string }) {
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

/** "Not enough history yet", with the reason the backend gave. */
export function NotYet({ m, className = "" }: { m: OverviewMissing | undefined; className?: string }) {
  // GitHub didn't return what it is built from: said as that, in the muted
  // text of every gap, never as a zero and never in a warning colour.
  return (
    <span className={`text-xs text-fg-muted ${className}`} title={m?.text} data-testid={m?.reason === "unavailable" ? "not-available" : "not-yet"}>
      {gapWords(m)}
    </span>
  );
}

/** "Not available: GitHub didn't return reviews for 3 repos (14 pull requests). ...", with the permission to add. */
export function UnavailableNote({ u, className = "" }: { u: OverviewUnavailable | undefined; className?: string }) {
  if (!u) return null;
  return (
    <p className={`text-xs leading-relaxed text-fg-muted ${className}`} data-testid={`unavailable-${u.what}`}>
      {u.text}
    </p>
  );
}

export function Card({ title, aside, children, testId, id }: { title: ReactNode; aside?: ReactNode; children: ReactNode; testId?: string; id: string }) {
  return (
    <section aria-labelledby={`${id}-h`} className={`${cardClass} relative min-w-0`} data-testid={testId}>
      <div className="mb-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <SectionHeading id={`${id}-h`}>{title}</SectionHeading>
        {aside && <div className="min-w-0 text-xs text-fg-muted">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Metric({ label, value, note, m }: { label: string; value: string | null; note?: string; m?: OverviewMissing }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="tabular-nums text-fg">
        {value ?? <NotYet m={m} />}
        {note && <span className="ml-1 text-xs text-fg-muted">{note}</span>}
      </dd>
    </div>
  );
}

/** "a", "a and b", "a, b and c" (or "or"). */
export function joinWords(xs: string[], last = "and"): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} ${last} ${xs[xs.length - 1]}`;
}

/**
 * What a panel collects instead of listing rows of 0 and "not enough
 * history yet": `zero(n, word)` keeps a row only when it has something to
 * say, `ready(v, word)` only when its value is recorded; the rest are named
 * once, in one quiet line ([`Rest`]).
 */
export function fold() {
  const zeros: string[] = [];
  const pending: string[] = [];
  return {
    zeros,
    pending,
    /** True when `n` is a positive count; a 0 joins the "nothing" line (unless `quiet`: too minor to name), a null the "shows once" line. */
    zero(n: number | null | undefined, word: string, quiet = false): n is number {
      if (n == null) pending.push(word);
      else if (n === 0 && !quiet) zeros.push(word);
      return n != null && n > 0;
    },
    /** True when `v` is recorded; otherwise it joins the "appears once" line. */
    ready<T>(v: T | null | undefined, word: string): v is T {
      if (v == null) pending.push(word);
      return v != null;
    },
  };
}

/** The panel's left-out rows, as one line: "Nothing idle or abandoned. Drift appears once history builds." */
export function Rest({ zeros, pending, none = "Nothing", testId = "panel-rest" }: { zeros: string[]; pending: string[]; none?: string; testId?: string }) {
  if (zeros.length === 0 && pending.length === 0) return null;
  // One quiet line: a long list reads as noise, so more than three zeros or
  // two pending ones are summed up.
  const z = zeros.length > 3 ? [...zeros.slice(0, 2), "anything else to flag"] : zeros;
  const p = pending.length > 2 ? "the rest" : joinWords(pending);
  return (
    <p className="text-xs leading-relaxed text-fg-muted" data-testid={testId}>
      {z.length > 0 && `${none} ${joinWords(z, "or")}.`}
      {zeros.length > 0 && pending.length > 0 && " "}
      {pending.length > 0 && `${p.charAt(0).toUpperCase()}${p.slice(1)} ${pending.length === 1 || pending.length > 2 ? "shows" : "show"} once there is enough data.`}
    </p>
  );
}

/** The panel's one plain sentence: what to take away before any detail. */
export function Takeaway({ children, testId = "takeaway", tone }: { children: ReactNode; testId?: string; tone?: "good" | "bad" | "warn" }) {
  const dot = tone === "bad" ? "bg-bad-solid" : tone === "warn" ? "bg-warn-solid" : tone === "good" ? "bg-good-solid" : null;
  return (
    <p className="mb-3 flex items-baseline gap-2 text-sm text-fg" data-testid={testId}>
      {dot && <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 self-start rounded-full ${dot}`} />}
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** An info icon that explains a metric on hover or keyboard focus (and to a screen reader). */
export function Info({ text }: { text: string }) {
  return (
    <span className="group relative ml-1 inline-flex align-middle max-sm:static">
      <span
        tabIndex={0}
        role="img"
        aria-label={text}
        data-testid="info-icon"
        className={`inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full text-fg-subtle hover:text-fg focus-visible:text-fg ${focusRing}`}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.25">
          <circle cx="7" cy="7" r="5.75" />
          <path d="M7 6.2v3.3M7 4.2v.1" strokeLinecap="round" />
        </svg>
      </span>
      <span
        aria-hidden="true"
        data-testid="info-text"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden w-56 -translate-x-1/2 rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-xs font-normal leading-snug text-fg-secondary shadow-popover group-focus-within:block group-hover:block max-sm:inset-x-4 max-sm:left-4 max-sm:w-auto max-sm:translate-x-0"
      >
        {text}
      </span>
    </span>
  );
}

/** A small heading over a block inside a panel. */
export function Sub({ children, info, aside }: { children: ReactNode; info?: string; aside?: ReactNode }) {
  return (
    <div className="mb-1.5 flex min-w-0 items-baseline justify-between gap-2">
      <h3 className="text-xs font-medium text-fg-secondary">
        {children}
        {info && <Info text={info} />}
      </h3>
      {aside && <span className="text-xs text-fg-muted">{aside}</span>}
    </div>
  );
}

/** One labelled figure: the label left, the number right-aligned, its unit muted beside it. */
export function StatRow({ label, info, value, unit, note, children, testId }: { label: ReactNode; info?: string; value?: ReactNode; unit?: string; note?: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="min-w-[7rem] flex-1 text-fg-secondary">
          {label}
          {info && <Info text={info} />}
        </span>
        {value != null && <span className="ml-auto shrink-0 whitespace-nowrap text-right tabular-nums text-fg-strong">
          {value}
          {unit && <span className="ml-1 text-xs text-fg-muted">{unit}</span>}
        </span>}
      </div>
      {note && <p className="mt-0.5 text-xs text-fg-muted">{note}</p>}
      {children}
    </div>
  );
}

/**
 * A change against last week as a small badge in words ("11 fewer than last
 * week"). Green or red only when `good` says which way is better; a change
 * with no clear good direction stays neutral.
 */
export function Delta({ n, noun, good, ofWhat = "last week" }: { n: number | null | undefined; noun: string; good?: "down" | "up"; ofWhat?: string }) {
  if (n == null) return null;
  const abs = Math.abs(n);
  const words = n === 0 ? `Same as ${ofWhat}` : `${abs} ${n > 0 ? "more" : "fewer"}${noun ? ` ${noun}` : ""} than ${ofWhat}`.replace(/ +/g, " ");
  const better = n === 0 || !good ? null : (n < 0) === (good === "down");
  const tone = better == null ? "border-line bg-control text-fg-secondary" : better ? "border-good-line bg-good-soft text-good" : "border-bad-line bg-bad-soft text-bad";
  return (
    <span data-testid="delta" className={`inline-block whitespace-nowrap rounded-sm border px-1.5 text-xs ${tone}`}>
      {words}
    </span>
  );
}

/**
 * A distribution as bars: a label, a bar whose length is the count against
 * the largest, and the count. A zero is muted, and a row with `href` links.
 */
export function BarRows({ rows, unit = "", testId }: { rows: { key: string; label: ReactNode; n: number | null; fill?: string; href?: string | null; info?: string; text?: string }[]; unit?: string; testId?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n ?? 0));
  return (
    <ul className="space-y-1.5" data-testid={testId}>
      {rows.map((r) => {
        const zero = !r.n;
        const inner = (
          <>
            <span className={`min-w-0 text-xs [overflow-wrap:anywhere] ${zero ? "text-fg-subtle" : "text-fg-secondary"}`}>
              {r.label}
              {r.info && <Info text={r.info} />}
            </span>
            <span aria-hidden="true" className="h-2 min-w-0 overflow-hidden rounded-full bg-control">
              {!zero && <span className={`block h-full rounded-full ${r.fill ?? "bg-accent-solid"}`} style={{ width: `${Math.max(3, ((r.n ?? 0) / max) * 100)}%` }} />}
            </span>
            <span data-testid="bar-count" className={`whitespace-nowrap text-right text-sm tabular-nums ${zero ? "text-fg-subtle" : "text-fg-strong"}`}>
              {r.text ?? r.n ?? "not enough"}
              {r.text == null && r.n != null && unit && <span className="ml-1 text-xs text-fg-muted">{unit}</span>}
            </span>
          </>
        );
        const cls = "grid min-w-0 grid-cols-[minmax(6rem,10.5rem)_minmax(2rem,1fr)_minmax(2rem,auto)] items-center gap-x-3";
        return (
          <li key={r.key} data-testid="bar-row">
            {r.href ? (
              <Link href={r.href} className={`${cls} rounded hover:bg-hover ${focusRing}`}>
                {inner}
              </Link>
            ) : (
              <div className={cls}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Up to `n` items, then "Show all (total)" to open the rest. */
export function ShowAll<T>({ items, n = 3, render, testId }: { items: T[]; n?: number; render: (x: T, i: number) => ReactNode; testId?: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, n);
  return (
    <div data-testid={testId}>
      <ul className="space-y-1">{shown.map((x, i) => <li key={i} className="min-w-0 text-sm">{render(x, i)}</li>)}</ul>
      {items.length > n && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className={`mt-1.5 rounded text-xs text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
          {all ? "Show fewer" : `Show all (${items.length})`}
        </button>
      )}
    </div>
  );
}

/** Inline code-styled text, such as a path. */
export function Code({ children }: { children: ReactNode }) {
  return <code className="rounded-sm bg-inset px-1 text-code-inline text-fg [overflow-wrap:anywhere]">{children}</code>;
}
