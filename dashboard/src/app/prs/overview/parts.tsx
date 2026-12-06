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
