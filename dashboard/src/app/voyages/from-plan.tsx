"use client";

import Link from "next/link";
import { focusRing } from "@/components/ui";
import type { MadeFromPlan } from "@/lib/voyages";

/** "Made from plan Saved addresses": a voyage that was a plan says so and links back to it. */
export function MadeFromPlanLine({ from }: { from?: MadeFromPlan | null }) {
  if (!from) return null;
  return (
    <span data-testid="made-from-plan">
      Made from plan{" "}
      <Link href={`/plans/detail?id=${encodeURIComponent(from.plan_id)}`} className={`rounded text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
        {from.title}
      </Link>
    </span>
  );
}
