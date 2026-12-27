"use client";

// The run page's planning line: where the plan is written (CoderHelm's cloud
// or the assignee's Mac, in which folder, and why), which models planned and
// coded, and why when one wasn't the one asked. Before the plan starts, or
// while it waits for the Mac, the person can move it: "Plan on CoderHelm
// instead" or "Plan on my Mac instead". A Mac that can't take it says so and
// offers CoderHelm; nothing is switched without the person.

import { useState } from "react";
import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { useToast } from "@/components/toast";
import { linkButton } from "@/components/ui";
import { ApiError, type RunModels, type RunPlanWhere } from "@/lib/api";
import { localApi } from "@/lib/local-runs";
import { modelName } from "@/lib/models";

/** "Claude Opus 5.6" is "Opus 5.6" here: the line is short. */
export function shortModel(id: string): string {
  return modelName(id).replace(/^Claude /, "");
}

/** Why the cloud planned it, in words after "Planned in CoderHelm's cloud: ". Empty when no reason is worth saying. */
const CLOUD_WHY: Record<string, string> = {
  chose_cloud: "you chose CoderHelm for this run",
  setting_off: "Plan on this Mac too is off",
  mac_offline: "your Mac was offline",
  mac_busy: "your Mac was busy with another ticket",
  mac_not_ready: "your Mac reported a problem",
  mac_stopped: "your Mac couldn't finish the plan",
};

/**
 * The planning line's words, or null when there's nothing to say yet. `told`:
 * the steps right below already say that a machine plans it ("where"), or
 * that its plan is written ("all").
 */
export function planWhereWords(p: RunPlanWhere | undefined, past = false, own?: string, told?: "where" | "all"): string | null {
  if (!p || !p.on) return null;
  if (p.on === "mac") {
    if (told && !past && p.state === "running") return told === "where" && p.folder ? `Plans in ${p.folder}` : null;
    const where = `${own || p.machine || "your Mac"}${p.folder ? ` in ${p.folder}` : ""}`;
    if (past) return `Planned on ${where}`;
    if (p.state === "waiting") return `Waiting for ${where} to plan`;
    if (p.state === "running") return `Planning on ${where}`;
    return `Planned on ${where}`;
  }
  const why = CLOUD_WHY[p.reason] ?? (p.reason && p.reason !== "not_local" && p.reason !== "mac_setting" ? p.reason_words : undefined);
  return `${p.state === "done" || past ? "Planned" : "Planning"} in CoderHelm's cloud${why ? `: ${why}` : ""}`;
}

/** A model note as a line: the server's own words when they already say "Planned with", else after it. */
export function noteLine(lead: string, note: string): string {
  return /^(Planned|Coded) with /.test(note) ? note : `${lead} ${note}`;
}

/** Whether the plan can still move: before it starts, or while it waits for the Mac. */
export function planCanMove(p: RunPlanWhere | undefined, status: string): boolean {
  if (!p) return false;
  if (p.state === "waiting") return true;
  return !p.on && ["queued", "pending"].includes(status);
}

export function RunPlanLine({
  runId,
  status,
  plan,
  models,
  canMove,
  past = false,
  own,
  told,
  onChanged,
}: {
  runId: string;
  status: string;
  plan?: RunPlanWhere;
  models?: RunModels;
  /** The viewer may move it (the run's assignee, who has a Mac set up). */
  canMove: boolean;
  /** The run is past its plan (coding, ended): nothing is planning now, whatever an older record says. */
  past?: boolean;
  /** "your Mac", when the viewer's own machine plans it; else its name is said. */
  own?: string;
  /** What the steps below already say of the planning. */
  told?: "where" | "all";
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ text: string; offer: boolean } | null>(null);
  const words = planWhereWords(plan, past, own, told);
  const planned = models?.planned_with ? `Planned with ${shortModel(models.planned_with)}` : "";
  const coded = models?.coded_with ? `Coded with ${shortModel(models.coded_with)}` : "";
  const movable = canMove && planCanMove(plan, status);
  const onMac = plan?.on === "mac";
  if (!words && !planned && !coded && !movable) return null;

  const move = async (on: "mac" | "cloud") => {
    setBusy(true);
    setRefused(null);
    try {
      await localApi.planOn(runId, on);
      toast(on === "cloud" ? "It plans in CoderHelm's cloud." : "It plans on your Mac.");
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setRefused({ text: typeof e.body?.message === "string" && e.body.message ? e.body.message : e.message, offer: e.body?.offer === "cloud" });
      else toast("That couldn't be changed. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-1 text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="run-plan-line">
      {(words || movable) && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {words && (
            <>
              <Ico className="text-fg-muted">{onMac ? <LaptopIcon /> : <CloudIcon />}</Ico>
              <span data-testid="run-plan-where">{words}</span>
            </>
          )}
          {movable && (
            <button
              type="button"
              disabled={busy}
              className={linkButton}
              data-testid="run-plan-move"
              onClick={() => void move(onMac ? "cloud" : "mac")}
            >
              {onMac ? "Plan on CoderHelm instead" : "Plan on my Mac instead"}
            </button>
          )}
        </p>
      )}
      {refused && (
        <p role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-warn" data-testid="run-plan-refused">
          <span>{refused.text}</span>
          {refused.offer && (
            <button type="button" disabled={busy} className={linkButton} onClick={() => void move("cloud")} data-testid="run-plan-offer-cloud">
              Plan on CoderHelm
            </button>
          )}
        </p>
      )}
      {(planned || coded) && (
        <p className="text-fg-muted" data-testid="run-models">
          {[planned, coded].filter(Boolean).join(" · ")}
        </p>
      )}
      {models?.plan_model_note && <p className="text-xs text-warn" data-testid="run-plan-model-note">{noteLine("Planned with", models.plan_model_note)}</p>}
      {models?.code_model_note && <p className="text-xs text-warn" data-testid="run-code-model-note">{noteLine("Coded with", models.code_model_note)}</p>}
    </div>
  );
}
