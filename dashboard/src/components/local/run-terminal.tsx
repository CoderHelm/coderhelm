"use client";

// "Follow or steer it from your terminal": the runner's commands filled in
// for this run, each with a copy button, while the run works on a machine.
// The assignee gets attach, say and takeover (the copy opens on their own
// machine); a teammate with CoderHelm installed gets only what works from
// theirs, attach and say. The commands are the runner's own
// (services/runner/src/cli.rs in the platform).

import { CopyIconButton } from "../copy-button";
import type { LocalRunDetail, LocalRunState } from "@/lib/local-run-view";
import type { Me } from "@/lib/local-runs";

/** The run works on its machine now: there is something to follow and steer. */
const ON_MACHINE: ReadonlySet<LocalRunState> = new Set<LocalRunState>([
  "planning_here", "queued", "running", "stalled", "needs_answer", "blocked_command", "held_files",
  "review_fixes", "ci_fix", "ci_reproducing", "ci_checking",
]);

/** Claude is coding in the run's copy: the assignee can take it over. */
const CAN_TAKE_OVER: ReadonlySet<LocalRunState> = new Set<LocalRunState>(["running", "stalled", "needs_answer", "review_fixes", "ci_fix"]);

export type TerminalCommand = { cmd: string; does: string };

/** The commands this viewer can run for this run, in the order they reach for them; none when there is nothing to do from a terminal. */
export function runTerminalCommands(d: LocalRunDetail, me: Pick<Me, "machines"> | null, canAct: boolean): TerminalCommand[] {
  if (!d.machine || !ON_MACHINE.has(d.state)) return [];
  // A teammate needs CoderHelm on a machine of their own to run anything.
  const hasRunner = d.viewer_is_assignee || !!me?.machines.some((m) => m.state !== "removed" && m.state !== "left");
  if (!hasRunner) return [];
  const out: TerminalCommand[] = [{ cmd: `coderhelm attach ${d.run_id}`, does: "Follow it live and talk to it" }];
  if (canAct) out.push({ cmd: `coderhelm say ${d.run_id} "..."`, does: "Tell it what to do differently" });
  if (d.viewer_is_assignee && CAN_TAKE_OVER.has(d.state)) out.push({ cmd: `coderhelm takeover ${d.ticket}`, does: "Carry on with Claude yourself" });
  return out;
}

export function RunTerminal({ detail: d, me, canAct }: { detail: LocalRunDetail; me: Pick<Me, "machines"> | null; canAct: boolean }) {
  const cmds = runTerminalCommands(d, me, canAct);
  if (!cmds.length) return null;
  const where = d.viewer_is_assignee ? `on ${d.machine?.name ?? "your machine"}` : "on a machine with CoderHelm installed";
  return (
    <section aria-labelledby="run-terminal-h" className="mt-3 min-w-0" data-testid="run-terminal">
      <p id="run-terminal-h" className="text-xs text-fg-muted">
        <span className="font-medium text-fg-secondary">Follow or steer it from your terminal</span> {where}
      </p>
      <ul className="mt-1.5 max-w-3xl divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
        {cmds.map((c) => (
          <li key={c.cmd} className="flex min-w-0 items-center gap-3 py-1 pl-3 pr-1" data-testid="run-terminal-command">
            <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
              <code className="block min-w-0 truncate text-data text-fg sm:flex-1" title={c.cmd}>{c.cmd}</code>
              <span className="block text-xs text-fg-muted sm:shrink-0">{c.does}</span>
            </span>
            <CopyIconButton text={c.cmd} />
          </li>
        ))}
      </ul>
    </section>
  );
}
