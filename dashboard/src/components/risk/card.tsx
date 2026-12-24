"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type PrRisk } from "@/lib/api";
import { StatusText, Time } from "@/components/list";
import { SectionHeading } from "@/components/page";
import { linkButton } from "@/components/ui";
import { RISK_LOOK, RiskReasons } from "./words";

/** How risky a pull request is at its newest rated commit, and why. Nothing where it isn't rated. */
export function RiskCard({ repo, number, className = "" }: { repo: string; number: number; className?: string }) {
  const [risk, setRisk] = useState<PrRisk | null>(null);
  useEffect(() => {
    let live = true;
    setRisk(null);
    // Not served by an older install, or not read: the card isn't drawn.
    api.getPrRisk(repo, number).then((r) => live && setRisk(r), () => {});
    return () => {
      live = false;
    };
  }, [repo, number]);

  const r = risk?.rating;
  if (!r) return null;
  const verdict = r.approved_by_coderhelm
    ? "CoderHelm approved this commit as low risk. A new commit takes the approval back."
    : !r.would_approve
      ? "A person approves this one."
      : risk.mode === "approve"
        ? "Your policy lets CoderHelm approve this commit."
        : "Your policy would let CoderHelm approve this commit. It is only watching, so a person approves.";
  return (
    <section aria-label="Risk" className={`min-w-0 rounded-lg border border-line bg-surface p-4 ${className}`} data-testid="risk-card" data-risk={r.risk}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <SectionHeading level={3}>Risk</SectionHeading>
        <StatusText look={RISK_LOOK[r.risk]} />
      </div>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">{verdict}</p>
      <div className="mt-3">
        <RiskReasons rating={r} />
      </div>
      <p className="mt-3 text-xs text-fg-muted">
        Rated at <span className="font-mono">{r.head_sha.slice(0, 7)}</span>, <Time iso={r.rated_at} />.{" "}
        <Link href={`/reviewer/risk?repo=${encodeURIComponent(r.repo)}`} className={`${linkButton} !text-xs`}>
          Approval by risk
        </Link>
      </p>
    </section>
  );
}
