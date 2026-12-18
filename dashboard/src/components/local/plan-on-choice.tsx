"use client";

// Give to CoderHelm's "Plan on: My Mac / CoderHelm": where this run's plan is
// written. Shown only to someone whose Mac is set up and runs their tickets;
// preset from their "Plan on this Mac too" setting. A Mac that can't take it
// now reads "My Mac (offline)" and can't be picked.

import { Segmented } from "../segmented";
import { mainMachine, type Me } from "@/lib/local-runs";

export type PlanOn = "mac" | "cloud";

/** Whether the person has a Mac that runs their tickets (and so could plan). */
export function offersPlanOn(me: Me | null): boolean {
  return !!me && me.team.policy_on && !!mainMachine(me) && me.settings.on !== false;
}

/** Whether the main machine can take a plan now. */
export function macCanPlan(me: Me | null): boolean {
  const m = me ? mainMachine(me) : null;
  return !!m && m.state === "ready" && !me?.team.paused;
}

/** The choice's preset: the person's setting, while their Mac can take it. */
export function defaultPlanOn(me: Me | null): PlanOn {
  return offersPlanOn(me) && macCanPlan(me) && me?.settings.plan_here !== false ? "mac" : "cloud";
}

export function PlanOnChoice({ me, value, onChange, disabled }: { me: Me; value: PlanOn; onChange: (v: PlanOn) => void; disabled?: boolean }) {
  const m = mainMachine(me);
  const word = m?.os === "macos" || !m ? "Mac" : "machine";
  const can = macCanPlan(me);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="plan-on">
      <span className="text-sm text-fg-secondary" id="plan-on-label">Plan on</span>
      <Segmented<PlanOn>
        label="Plan on"
        value={value}
        onChange={onChange}
        disabled={disabled}
        options={[
          { value: "mac", label: can ? `My ${word}` : `My ${word} (offline)`, disabled: !can },
          { value: "cloud", label: "CoderHelm" },
        ]}
      />
    </div>
  );
}
