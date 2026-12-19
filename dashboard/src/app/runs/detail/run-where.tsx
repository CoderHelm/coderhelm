"use client";

// Where the run codes, and why, near the top of the run page: always shown
// once the server says it (lib/run-where.ts has the words).

import Link from "next/link";
import { useMemo, useState } from "react";
import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { localApi, type Placement } from "@/lib/local-runs";
import { whereWords } from "@/lib/run-where";
import { useMachineStatus } from "@/hooks/use-machine-status";

function onMac(): boolean {
  return typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent);
}

export function RunWhere({ runId, placement, done, onChanged }: { runId: string; placement: Placement; done: boolean; onChanged: () => void }) {
  // The viewer's own machine's answer, when it's the one that isn't ready: its reason, not "reported a problem".
  const own = useMachineStatus(undefined, placement.mine && placement.why === "machine_not_ready");
  const ownReason = placement.mine && own && own.state !== "ready" && own.state !== "couldnt_check" ? own.reason : undefined;
  const w = useMemo(() => whereWords(placement, { done, viewerOnMac: onMac(), ownReason }), [placement, done, ownReason]);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const move = async () => {
    if (!w.action) return;
    setBusy(true);
    try {
      await localApi.where(runId, w.action.to);
      toast(w.action.to === "cloud" ? "It codes in CoderHelm's cloud after the plan" : "It codes on your machine after the plan", "success");
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn't go through. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3"
      data-testid="run-where"
      data-place={w.place}
      data-stage={placement.stage}
      data-why={placement.why}
    >
      <p className="flex min-w-0 items-start gap-2 text-sm">
        <Ico size="mt-1 h-3.5 w-3.5" className="text-fg-muted">{w.place === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-medium text-fg" data-testid="run-where-line">{w.line}</span>
          {w.reason && (
            <span className="text-fg-muted" data-testid="run-where-reason">
              {" · "}
              {w.reason}
              {w.fix && !w.fix.button && (
                <>
                  {": "}
                  <Link href={w.fix.href} className="text-info underline-offset-2 hover:underline" data-testid="run-where-fix">
                    {w.fix.label}
                  </Link>
                </>
              )}
            </span>
          )}
        </span>
      </p>
      {w.fix?.button && (
        <Link href={w.fix.href} className={`${buttonClass("secondary", "sm")} self-start sm:self-auto`} data-testid="run-where-fix">
          {w.fix.label}
        </Link>
      )}
      {w.action && (
        <button type="button" onClick={() => void move()} disabled={busy} className={`${buttonClass("secondary", "sm")} gap-2 self-start sm:self-auto`} data-testid="run-where-move" data-to={w.action.to}>
          <Ico>{w.action.to === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
          {w.action.label}
        </button>
      )}
    </div>
  );
}
