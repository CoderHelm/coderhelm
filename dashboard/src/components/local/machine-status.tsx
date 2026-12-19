"use client";

// The one answer to "does my machine run my tickets", in the server's words
// (lib/machine-status.ts): large at the top of Your machine, and as a dot
// with a few words wherever a person decides where a ticket runs.

import type { ReactNode } from "react";
import { CheckIcon, CloudIcon, PauseIcon, WarningIcon, WifiOffIcon } from "../icons";
import { TONES } from "../list/status";
import { CopyLine, Ico } from "./parts";
import { runsTickets, type MachineStatus } from "@/lib/machine-status";

const BOX: Record<MachineStatus["tone"], string> = {
  success: "border-good-line bg-good-soft",
  warning: "border-warn-line bg-warn-soft",
  danger: "border-bad-line bg-bad-soft",
  muted: "border-line-strong bg-surface",
};

const ICON_TONE: Record<MachineStatus["tone"], string> = {
  success: "text-good",
  warning: "text-warn",
  danger: "text-bad",
  muted: "text-fg-muted",
};

function icon(s: MachineStatus): ReactNode {
  switch (s.state) {
    case "ready": return <CheckIcon />;
    case "paused": return <PauseIcon />;
    case "offline": return <WifiOffIcon />;
    case "off": return <CloudIcon />;
    default: return <WarningIcon />;
  }
}

/** The large status at the top of Your machine: what, why, and the one fix. */
export function MachineStatusCard({ status: s, action, meanwhile }: { status: MachineStatus; /** A button that does the fix here (Link GitHub). */ action?: ReactNode; /** Where tickets go meanwhile (lib/machine-status.ts `meanwhile`). */ meanwhile?: string | null }) {
  // Paused is the person's own choice, not a problem: its command, with no "Fix:".
  const fixWord = s.state === "paused" ? null : s.fix;
  return (
    <section
      aria-label="Does this machine run your tickets"
      role="status"
      data-testid="machine-status"
      data-state={s.state}
      className={`flex min-w-0 gap-4 rounded-lg border px-5 py-4 ${BOX[s.tone]}`}
    >
      <span aria-hidden="true" className={`mt-0.5 shrink-0 [&>svg]:h-6 [&>svg]:w-6 ${ICON_TONE[s.tone]}`}>
        {icon(s)}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-lg font-semibold text-fg-strong [overflow-wrap:anywhere]" data-testid="machine-status-headline">{s.headline}</p>
        {/* The headline often says the reason already ("Not running tickets: <reason>."): never twice. */}
        {/* Paused says where tickets go in its headline already. */}
        {meanwhile && s.state !== "paused" && !said(s.headline, meanwhile) && <p className="text-sm text-fg" data-testid="machine-status-meanwhile">{meanwhile}</p>}
        {s.reason && !said(s.headline, s.reason) && <p className="text-sm text-fg-secondary" data-testid="machine-status-reason">{s.reason}</p>}
        {fixWord && (
          <p className="text-sm text-fg" data-testid="machine-status-fix">
            <span className="font-medium">Fix: </span>
            {fixWord}
          </p>
        )}
        {(s.fix_command || action) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {s.fix_command && (
              <div className="min-w-0 max-w-md flex-1 basis-64">
                <CopyLine command={s.fix_command} testId="machine-status-command" />
              </div>
            )}
            {action}
          </div>
        )}
      </div>
    </section>
  );
}

function said(headline: string, reason: string): boolean {
  const norm = (t: string) => t.toLowerCase().replace(/[.\s]+$/, "").trim();
  return norm(headline).includes(norm(reason));
}

/** A dot and "Your Mac: ready", for the menu and the places a ticket's machine is picked. */
export function MachineStatusDot({ status: s, words = "short", testId }: { status: MachineStatus; words?: "short" | "state" | "none"; testId?: string }) {
  const tone = s.tone === "success" ? "success" : s.tone === "danger" ? "danger" : s.tone === "warning" ? "waiting" : "muted";
  // In the menu's narrow row the word must leave "Your Mac" whole: couldn't check (still runs tickets) reads "check it" there; its title and the page say the rest.
  const label = words === "state" ? (s.state === "couldnt_check" ? "check it" : s.short.replace(/^Your [^:]+: /, "")) : s.short;
  return (
    <span data-testid={testId ?? "machine-status-dot"} data-state={s.state} className="inline-flex shrink-0 items-center gap-1.5 text-xs text-fg-muted" title={[s.short, s.reason].filter(Boolean).join(". ")}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONES[tone].dot}`} />
      {words === "none" ? <span className="sr-only">{s.short}</span> : <span className="whitespace-nowrap">{label}</span>}
    </span>
  );
}

/** Before a ticket is sent: where it will run and why, from the person's answer. */
export function WhereItRuns({ status: s, testId }: { status: MachineStatus | null; testId?: string }) {
  if (!s) return null;
  return (
    <p data-testid={testId ?? "where-it-runs"} data-state={s.state} className="flex min-w-0 items-start gap-1.5 text-xs text-fg-muted">
      <Ico className="mt-0.5">{runsTickets(s) ? <CheckIcon /> : <CloudIcon />}</Ico>
      <span className="min-w-0">{whereLine(s)}</span>
    </p>
  );
}

/** "Runs in CoderHelm's cloud: your Mac isn't ready. <why>" */
export function whereLine(s: MachineStatus): string {
  const w = s.short.startsWith("Your Mac") ? "Mac" : "machine";
  const why = s.reason ? ` ${s.reason}` : "";
  switch (s.state) {
    case "ready": return `Runs on your ${w}: it's ready.`;
    case "offline": return `Waits for your ${w}, then runs in CoderHelm's cloud: your ${w} is offline.${why}`;
    case "paused": return `Runs in CoderHelm's cloud: your ${w} is paused.${why}`;
    case "off": return `Runs in CoderHelm's cloud: runs on your ${w} are off.${why}`;
    case "couldnt_check": return `Runs on your ${w}: it's ready.${why}`;
    default: return `Runs in CoderHelm's cloud: your ${w} isn't ready.${why}`;
  }
}
