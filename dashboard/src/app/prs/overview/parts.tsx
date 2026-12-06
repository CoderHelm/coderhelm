"use client";

// Small pieces the overview's sections share: a titled card, a link that
// goes wherever an overview link points, the "not enough history yet" words,
// and one labeled number.

import Link from "next/link";
import type { ReactNode } from "react";
import type { OverviewLink, OverviewMissing } from "@/lib/api";
import { cardClass } from "@/components/page";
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
  return (
    <span className={`text-xs text-zinc-400 ${className}`} title={m?.text} data-testid="not-yet">
      {gapWords(m)}
    </span>
  );
}

export function Card({ title, aside, children, testId, id }: { title: ReactNode; aside?: ReactNode; children: ReactNode; testId?: string; id: string }) {
  return (
    <section aria-labelledby={`${id}-h`} className={`${cardClass} min-w-0`} data-testid={testId}>
      <div className="mb-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`${id}-h`} className="text-sm font-semibold text-zinc-100">
          {title}
        </h2>
        {aside && <div className="min-w-0 text-xs text-zinc-400">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Metric({ label, value, note, m }: { label: string; value: string | null; note?: string; m?: OverviewMissing }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="tabular-nums text-zinc-100">
        {value ?? <NotYet m={m} />}
        {note && <span className="ml-1 text-xs text-zinc-400">{note}</span>}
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
    <p className="text-xs leading-relaxed text-zinc-400" data-testid={testId}>
      {z.length > 0 && `${none} ${joinWords(z, "or")}.`}
      {zeros.length > 0 && pending.length > 0 && " "}
      {pending.length > 0 && `${p.charAt(0).toUpperCase()}${p.slice(1)} ${pending.length === 1 || pending.length > 2 ? "shows" : "show"} once there is enough data.`}
    </p>
  );
}
