import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRightIcon } from "./icons";
import { focusRing } from "./ui";

/**
 * One number with its label: the stat tile every page uses (Analytics,
 * Learning, Tests, Skills, run detail, Code graph). A `delta` compares with
 * the period before; `href` makes the whole tile a link.
 *
 *   <StatTile label="Merged" value="42" delta={{ text: "+8 vs last month", tone: "up" }} note="Pull requests" />
 */
export function StatTile({
  label,
  value,
  note,
  delta,
  href,
  tone = "neutral",
  testId,
}: {
  label: ReactNode;
  value: ReactNode;
  /** One short line under the value. */
  note?: ReactNode;
  delta?: { text: ReactNode; tone?: "up" | "down" | "flat" };
  href?: string;
  /** Colours the value for a state worth seeing at a glance. */
  tone?: "neutral" | "success" | "warning" | "danger";
  testId?: string;
}) {
  const valueColor = { neutral: "text-fg-strong", success: "text-good", warning: "text-warn", danger: "text-bad" }[tone];
  const deltaColor = delta?.tone === "up" ? "text-good" : delta?.tone === "down" ? "text-bad" : "text-fg-muted";
  const body = (
    <>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <dt className="min-w-0 text-sm text-fg-muted">{label}</dt>
        {href && (
          <span aria-hidden="true" className="shrink-0 text-fg-subtle transition-colors group-hover:text-fg-secondary">
            <ChevronRightIcon />
          </span>
        )}
      </div>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${valueColor} [overflow-wrap:anywhere]`}>{value}</dd>
      {delta && <dd className={`mt-1 text-xs ${deltaColor}`}>{delta.text}</dd>}
      {note && <dd className="mt-1 text-xs text-fg-muted">{note}</dd>}
    </>
  );
  const box = "group block min-w-0 rounded-lg border border-line bg-surface p-4";
  if (href) {
    return (
      <Link href={href} data-testid={testId} className={`${box} transition-colors hover:border-line-strong hover:bg-raised ${focusRing}`}>
        <dl>{body}</dl>
      </Link>
    );
  }
  return (
    <dl data-testid={testId} className={box}>
      {body}
    </dl>
  );
}

/** A row of stat tiles: 2 across on a phone, up to 4 from `lg:`. */
export function StatGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 ${className}`.trim()}>{children}</div>;
}
