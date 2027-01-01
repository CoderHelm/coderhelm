"use client";

import Link from "next/link";
import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { SectionHeading } from "@/components/page";
import { StatTile } from "@/components/stat-tile";
import { formatTokens } from "@/lib/usage";
import type { UsageSide } from "@/lib/run-usage";

// The run's tokens, one line per side: the person's own Claude plan and
// CoderHelm's cloud, never added together (lib/run-usage.ts).

/** "1.4M tokens, 1.2M cached". */
function amount(s: UsageSide): string {
  return `${formatTokens(s.total)} tokens${s.cached ? `, ${formatTokens(s.cached)} cached` : ""}`;
}

/** For a `<dl>`: each side that used something, with the way to its breakdown. */
export function UsageStats({ sides, href }: { sides: UsageSide[]; href: string }) {
  if (sides.length === 0) {
    return (
      <div className="flex items-baseline gap-2" data-testid="stat-usage">
        <dt className="text-fg-muted">AI usage</dt>
        <dd className="text-fg">None yet</dd>
      </div>
    );
  }
  return (
    <div className="contents" data-testid="stat-usage">
      {sides.map((s) => (
        <div key={s.place} className="flex min-w-0 flex-wrap items-baseline gap-x-2" title={s.counts} data-testid={`stat-usage-${s.place}`}>
          {/* The icon sits in the line of text, so the words and the number share a baseline. */}
          <dt className="text-fg-muted">
            <Ico className="mr-1.5 align-[-0.125em]">{s.place === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
            {s.label}
          </dt>
          <dd className="tabular-nums text-fg">{amount(s)}</dd>
        </div>
      ))}
      <dd>
        <Link href={href} className="text-fg-muted underline underline-offset-4 hover:text-fg">
          See the breakdown
        </Link>
      </dd>
    </div>
  );
}

/** The Details tab's tokens: a block per side, each saying whether it counts toward the team's limit. */
export function UsageDetails({ sides }: { sides: UsageSide[] }) {
  return (
    <section aria-labelledby="tokens-heading" className="space-y-4" data-testid="run-usage-details">
      <SectionHeading id="tokens-heading">Tokens</SectionHeading>
      {sides.length === 0 && <p className="text-sm text-fg-muted">None used yet.</p>}
      {sides.map((s) => (
        <div key={s.place} className="space-y-3" data-testid={`usage-details-${s.place}`}>
          <div>
            <h3 className="inline-flex items-center gap-2 text-sm font-medium text-fg">
              <Ico className="text-fg-muted">{s.place === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
              {s.label}
            </h3>
            <p className="mt-0.5 text-sm text-fg-muted">{s.counts}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatTile label="Total tokens" value={formatTokens(s.total)} />
            {s.parts.map((p) => (
              <StatTile key={p.label} label={p.label} value={formatTokens(p.value)} />
            ))}
          </div>
          {s.steps.length > 0 && (
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {s.steps.map((p, i) => (
                <div key={`${p.label}-${i}`} className="flex items-baseline gap-2">
                  <dt className="text-fg-muted">{p.label}</dt>
                  <dd className="tabular-nums text-fg">{formatTokens(p.value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </section>
  );
}
