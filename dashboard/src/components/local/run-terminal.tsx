"use client";

// "From your terminal", closed at first: the runner's commands filled in for
// this run, each with a copy button, while the run works on a machine.
// Only the person whose machine it is sees it: the commands work there. All
// three name the run by its ticket (its id only when it has none), and
// takeover says what the page's button says, and is left out where
// "Work on it in Claude Code" does it. The commands are the runner's own
// (services/runner/src/cli.rs in the platform).

import { CopyIconButton } from "../copy-button";
import { ChevronRightIcon } from "../icons";
import { focusRing } from "../ui";
import { canOpenClaude, writesPlan, type LocalRunDetail, type LocalRunState } from "@/lib/local-run-view";

/** The run works on its machine now: there is something to follow and steer. */
const ON_MACHINE: ReadonlySet<LocalRunState> = new Set<LocalRunState>([
  "planning_here", "queued", "running", "stalled", "needs_answer", "blocked_command", "held_files",
  "review_fixes", "ci_fix", "ci_reproducing", "ci_checking",
]);

/** Claude is coding in the run's copy: the assignee can take it over. */
const CAN_TAKE_OVER: ReadonlySet<LocalRunState> = new Set<LocalRunState>(["running", "stalled", "needs_answer", "review_fixes", "ci_fix"]);

export type TerminalCommand = { cmd: string; does: string };

/** The commands the run's person can run for it, in the order they reach for them; none for anyone else, or when there is nothing to do from a terminal. */
export function runTerminalCommands(d: LocalRunDetail, canAct: boolean): TerminalCommand[] {
  if (!d.machine || !d.viewer_is_assignee || !ON_MACHINE.has(d.state)) return [];
  const ref = d.ticket || d.run_id;
  const out: TerminalCommand[] = [{ cmd: `coderhelm attach ${ref}`, does: "Follow it live and talk to it" }];
  if (canAct) out.push({ cmd: `coderhelm say ${ref} "..."`, does: "Tell it what to do differently" });
  // A plan can be written on somebody else's machine: only the server's word says that it's this person's.
  if ((CAN_TAKE_OVER.has(d.state) || (writesPlan(d) && !!d.claude_here)) && !canOpenClaude(d)) out.push({ cmd: `coderhelm takeover ${ref}`, does: "Continue in Claude yourself" });
  return out;
}

export function RunTerminal({ detail: d, canAct }: { detail: LocalRunDetail; canAct: boolean }) {
  const cmds = runTerminalCommands(d, canAct);
  if (!cmds.length) return null;
  return (
    <details className="group mt-3 min-w-0" data-testid="run-terminal">
      <summary className={`inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden ${focusRing}`}>
        <span aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"><ChevronRightIcon /></span>
        From your terminal
      </summary>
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
    </details>
  );
}
