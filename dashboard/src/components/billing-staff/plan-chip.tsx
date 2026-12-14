"use client";

import { Chip } from "@/components/list";
import { planTone } from "@/lib/billing-staff";

/** A team's plan as staff see it (spec 18.1): "Team", "Free", "Internal", "Past due" and the rest. */
export function PlanChip({ label, title }: { label: string; title?: string }) {
  return (
    <span data-testid="plan-chip" data-plan={label} className="inline-flex">
      <Chip tone={planTone(label)} title={title ?? `Plan: ${label}`}>
        {label}
      </Chip>
    </span>
  );
}
