"use client";

// Where the run codes, and why, near the top of the run page: always shown
// once the server says it (lib/run-where.ts has the words).

import Link from "next/link";
import { useMemo, useState } from "react";
import { BookIcon, ChevronDownIcon, CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { localApi, type Placement } from "@/lib/local-runs";
import { deviceOf, optionNote, statusDot } from "@/lib/run-on";
import { useRunOn } from "@/lib/run-on-api";
import { machineChoices, whereWords } from "@/lib/run-where";
import { useMachineStatus } from "@/hooks/use-machine-status";

function onMac(): boolean {
  return typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent);
}

export function RunWhere({ runId, repo, placement, done, several, onChanged }: { runId: string; repo?: string; placement: Placement; done: boolean; /** The viewer has more than one machine. */ several?: boolean; onChanged: () => void }) {
  // The viewer's own machine's answer, when it's the one that isn't ready: its reason, not "reported a problem".
  const own = useMachineStatus(undefined, placement.mine && placement.why === "machine_not_ready");
  const ownReason = placement.mine && own && own.state !== "ready" && own.state !== "couldnt_check" ? own.reason : undefined;
  const w = useMemo(() => whereWords(placement, { done, viewerOnMac: onMac(), several, ownReason }), [placement, done, several, ownReason]);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const move = async () => {
    if (!w.action) return;
    setBusy(true);
    try {
      await localApi.where(runId, w.action.to);
      const decided = placement.stage === "decided";
      toast(
        w.action.to === "cloud"
          ? decided
            ? "It goes to CoderHelm's cloud"
            : "It codes in CoderHelm's cloud after the plan"
          : decided
            ? "It moves to your machine before coding starts"
            : "It codes on your machine after the plan",
        "success",
      );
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
        <Ico size="mt-1 h-3.5 w-3.5" className="text-fg-muted">{w.place === "local" ? <LaptopIcon /> : w.place === "none" ? <BookIcon /> : <CloudIcon />}</Ico>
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
      {w.pick && <MovePicker runId={runId} kind={w.pick.kind} repo={repo} onMoved={onChanged} />}
    </div>
  );
}

/** "Move to a machine": the machines the viewer may pick for this kind of work, as "Run on" lists them, for a run in the cloud before its coding starts. */
function MovePicker({ runId, kind, repo, onMoved }: { runId: string; kind: string; repo?: string; onMoved: () => void }) {
  const { r } = useRunOn(kind, repo);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const options = machineChoices(r);
  if (!options.length) return null;
  const pick = async (value: string, label: string) => {
    const device = deviceOf(value as `machine:${string}`);
    if (!device) return;
    setBusy(value);
    try {
      await localApi.where(runId, "machine", device);
      toast(`Moving to ${label} before coding starts`, "success");
      setOpen(false);
      onMoved();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn't go through. Try again.", "error");
    } finally {
      setBusy("");
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild aria-haspopup="menu">
        <button type="button" className={`${buttonClass("secondary", "sm")} gap-2 self-start sm:self-auto`} data-testid="run-where-pick">
          <Ico>
            <LaptopIcon />
          </Ico>
          Move to a machine
          <ChevronDownIcon />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-1rem)] overflow-y-auto py-1">
        <p className="px-3 pb-1 pt-2 text-xs font-medium text-fg-muted">Before coding starts, move it to</p>
        <div role="menu" aria-label="Move to a machine" data-testid="run-where-pick-options">
          {options.map((o) => {
            const note = optionNote(o);
            return (
              <button
                key={o.value}
                type="button"
                role="menuitem"
                disabled={o.disabled || !!busy}
                onClick={() => void pick(o.value, o.label)}
                data-testid={`run-where-pick-${o.value}`}
                className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm text-fg hover:bg-control focus:bg-control focus:outline-none disabled:cursor-not-allowed max-md:min-h-12 ${focusRing}`}
              >
                <span className={`mt-0.5 shrink-0 text-fg-muted ${o.disabled ? "opacity-50" : ""}`}>
                  <LaptopIcon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`flex items-center gap-2 ${o.disabled ? "text-fg-muted" : ""}`}>
                    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${statusDot(o.status)}`} />
                    <span className="truncate">{busy === o.value ? `Moving to ${o.label}…` : o.label}</span>
                  </span>
                  {note && <span className="mt-0.5 block text-xs text-fg-muted">{note}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
