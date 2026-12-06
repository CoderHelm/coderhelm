"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CheckFix, CheckStatus, InstallCheck } from "@/lib/api";
import { Chip, type Tone } from "@/components/list";
import { CodeBlock } from "@/components/code-block";
import { linkButton } from "@/components/ui";
import { AlertCircleIcon, CheckIcon, InfoIcon, WarningIcon } from "@/components/icons";
import { linkLabel } from "@/lib/link-label";

/** Each status in words (never color alone), its tone and its icon. */
export const STATUS: Record<CheckStatus, { label: string; tone: Tone; icon: React.ReactNode; ring: string }> = {
  pass: { label: "Passed", tone: "success", icon: <CheckIcon />, ring: "border-good-solid bg-good-solid text-fg-inverse" },
  warn: { label: "Warning", tone: "waiting", icon: <WarningIcon />, ring: "border-warn-line text-warn" },
  fail: { label: "Needs a fix", tone: "danger", icon: <AlertCircleIcon />, ring: "border-bad-line text-bad" },
  skip: { label: "Not set up", tone: "muted", icon: <InfoIcon />, ring: "border-line-emphasis text-fg-subtle" },
};

/** The fix: plain words, a command to copy, a link out, a page in CoderHelm. */
export function FixBlock({ fix, testId }: { fix: CheckFix; testId?: string }) {
  const here = usePathname();
  // Never a link to the page it is on: the fix is already in front of you.
  const href = fix.href && samePage(fix.href, here) ? undefined : fix.href;
  return (
    <div className="mt-2 min-w-0 space-y-2" data-testid={testId}>
      {fix.text && (
        <p className="text-sm text-fg-secondary">
          <span className="font-medium text-fg">How to fix: </span>
          {fix.text}
        </p>
      )}
      {fix.command && <CodeBlock code={fix.command} lang="bash" label="Command to copy" testId="fix-command" />}
      {(fix.url || href) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {href && <Link href={href} className={linkButton}>Open in CoderHelm</Link>}
          {fix.url && (
            <a href={fix.url} target="_blank" rel="noopener noreferrer" className={linkButton}>
              <span className="wrap-anywhere">{linkLabel(fix.url)}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** Whether a CoderHelm link points at the page `here` (its hash and a trailing slash aside). */
export function samePage(href: string, here: string | null): boolean {
  if (!here) return false;
  const path = (p: string) => p.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return path(href) === path(here);
}


/** One check: its status, what is true now and, when it isn't a pass, why it matters and the fix. */
export function CheckRow({ check, children }: { check: InstallCheck; children?: React.ReactNode }) {
  const s = STATUS[check.status];
  return (
    <li id={`check-${check.key}`} data-status={check.status} className="flex min-w-0 gap-3 px-4 py-3">
      <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${s.ring}`}>
        <span className="scale-75">{s.icon}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
          {check.label}
          <Chip tone={s.tone}>{s.label}</Chip>
        </p>
        <p className="mt-0.5 break-words text-sm text-fg-muted">{check.detail}</p>
        {check.status !== "pass" && check.why && check.status !== "skip" && (
          <p className="mt-1 text-sm text-fg-muted"><span className="font-medium text-fg-secondary">Why it matters: </span>{check.why}</p>
        )}
        {check.status !== "pass" && check.fix && <FixBlock fix={check.fix} />}
        {children}
      </div>
    </li>
  );
}

/** Failing first, then warnings, then the rest, keeping each group's order. */
export function byUrgency(checks: InstallCheck[]): InstallCheck[] {
  const rank: Record<CheckStatus, number> = { fail: 0, warn: 1, skip: 3, pass: 2 };
  return checks.map((c, i) => ({ c, i })).sort((a, b) => rank[a.c.status] - rank[b.c.status] || a.i - b.i).map((x) => x.c);
}
