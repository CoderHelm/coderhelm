"use client";

// Small pieces the Billing page's cards share: the status chip, a usage
// meter, the managers' initials, the radio and checkbox look, the skeleton.

import type { ReactNode } from "react";
import type { ChipTone } from "@/lib/billing-team";

const CHIP: Record<ChipTone, string> = {
  good: "border-good-line bg-good-soft text-good",
  info: "border-info-line bg-info-soft text-info",
  bad: "border-bad-line bg-bad-soft text-bad",
  done: "border-done-line bg-done-soft text-done",
  neutral: "border-line bg-inset text-fg-muted",
};

/** A status chip with a dot and a word (Stripe's pattern): Paid, Past due, Ends Jan 12, 2027. */
export function Chip({ tone, children, testId }: { tone: ChipTone; children: ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} data-tone={tone} className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-1.5 text-xs font-medium ${CHIP[tone]}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/**
 * One Free limit as a meter: "Runs 12 of 25", a 6px bar (blue, amber from
 * 80%, red at the limit) and when it resets. `role="meter"` with its values.
 */
export function Meter({ label, used, max, caption, testId, calm = false }: { label: string; used: number; max: number; caption?: ReactNode; testId?: string; /** A count you choose (repositories on): full is fine, only over is red. */ calm?: boolean }) {
  const pct = max > 0 ? Math.min(100, (used / max) * 100) : 0;
  const fill = calm ? (used > max ? "bg-bad-solid" : "bg-accent-solid") : used >= max ? "bg-bad-solid" : pct >= 80 ? "bg-warn-solid" : "bg-accent-solid";
  const id = `meter-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="min-w-0 px-4 py-3" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <span id={id} className="text-sm font-medium text-fg">
          {label}
        </span>
        <span className="text-sm text-numeric text-fg-secondary">
          <span className="font-semibold text-fg-strong">{used.toLocaleString("en-US")}</span> of {max.toLocaleString("en-US")}
        </span>
      </div>
      <div
        role="meter"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(used, max)}
        aria-valuetext={`${used} of ${max}`}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-inset"
      >
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${pct}%` }} />
      </div>
      {caption && <p className="mt-2 text-xs text-fg-muted">{caption}</p>}
    </div>
  );
}

/** Initials in a circle, for the people who manage billing. */
export function Initials({ names }: { names: string[] }) {
  return (
    <div className="flex -space-x-2" aria-hidden="true">
      {names.slice(0, 3).map((n) => (
        <span key={n} className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-control text-xs font-medium text-fg-secondary">
          {n
            .split(/\s+/)
            .map((w) => w[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </span>
      ))}
    </div>
  );
}

export const radioClass =
  "mt-0.5 h-4 w-4 shrink-0 appearance-none rounded-full border border-line-emphasis bg-raised transition-[border] motion-reduce:transition-none checked:border-[5px] checked:border-fg focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg";

export const checkboxClass = "mt-0.5 h-4 w-4 shrink-0 rounded-sm accent-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg";

/** A block of the final size while billing loads: a 1.2s opacity pulse, no shimmer. */
export function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-inset motion-reduce:animate-none ${className}`} />;
}

/** One label and its value in the details card (the action sits in the value, so the list stays dt and dd). */
export function DetailRow({ label, children, action, testId }: { label: string; children: ReactNode; action?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3" data-testid={testId}>
      <dt className="w-40 shrink-0 text-sm text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 flex-1 basis-56 items-center justify-between gap-3 text-sm text-fg">
        <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
        {action && <span className="shrink-0">{action}</span>}
      </dd>
    </div>
  );
}
