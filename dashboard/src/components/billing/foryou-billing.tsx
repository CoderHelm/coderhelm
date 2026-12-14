"use client";

/**
 * For you's one billing card (spec 7.4), for people who manage billing: the
 * same notice the banner gives (a Free limit near or reached, a payment that
 * didn't go through, a card running out), with its action. Nothing for
 * anyone else, nothing for a calm plan, nothing where billing doesn't exist.
 */

import Link from "next/link";
import { AlertCircleIcon, WarningIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";
import { billingNotice, noticeLink } from "@/lib/billing-team";
import { useShellBilling } from "./billing-shell";

export function ForYouBilling({ team = "" }: { team?: string }) {
  const b = useShellBilling();
  if (!b.on || b.internal || !b.summary?.can_manage) return null;
  const n = billingNotice(b.summary, b.usage, { manager: true, team, now: new Date() });
  if (!n || n.tone === "info") return null;
  const bad = n.tone === "error";
  return (
    <section aria-labelledby="fy-billing-title" className={`rounded-lg border p-4 sm:p-5 ${bad ? "border-bad-line bg-bad-soft" : "border-warn-line bg-warn-soft"}`} data-testid="fy-billing" data-notice={n.id}>
      <div className="flex min-w-0 gap-3">
        <span aria-hidden="true" className={`mt-0.5 shrink-0 ${bad ? "text-bad" : "text-warn"}`}>
          {bad ? <AlertCircleIcon /> : <WarningIcon />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-fg-muted">Needs you · Billing</p>
          <h2 id="fy-billing-title" className="mt-0.5 text-sm font-semibold text-fg-strong">
            {n.title}
          </h2>
          <p className="mt-1 text-sm text-fg-secondary">{n.detail}</p>
          {n.actions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {n.actions.map((a, i) => {
                const l = noticeLink(a, b.summary);
                return (
                  <Link key={a.kind} href={l.href} className={buttonClass(i === n.actions.length - 1 ? "primary" : "secondary", "sm")}>
                    {l.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
