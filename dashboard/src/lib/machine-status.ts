// Whether this person's machine runs their tickets, as one answer: the
// server's verdict (`verdict` on each machine and on /api/local-runs/me,
// the same words `coderhelm status` prints first), said verbatim. An older
// server sends no verdict: the answer is then made here from the machine's
// state, its readiness codes, the person's settings and the team's switch,
// in the same order the server reads them.
//
// No "@/" imports: scripts/machine-status.test.mjs reads this module with
// Node directly.

import type { Machine, Me, Readiness } from "./local-runs";

export type VerdictState = "ready" | "not_ready" | "couldnt_check" | "offline" | "paused" | "off";

/** The server's answer (runner_api `MachineVerdict`). */
export interface Verdict {
  state: VerdictState;
  /** "Ready: tickets run on this Mac", "Not running tickets", ... */
  headline: string;
  /** Why, in one sentence. Empty when ready. */
  reason: string;
  /** The one thing to do, in one sentence. */
  fix: string;
  /** The command that does it, when there is one ("coderhelm fix"). */
  fix_command: string;
  /** The machine's kind, for "Your Mac" or "Your machine"; absent from an older server. */
  os?: "macos" | "linux" | "wsl" | "other";
}

/** The answer as the page shows it. */
export interface MachineStatus extends Verdict {
  /** "Your Mac: not ready": the sidebar's words. */
  short: string;
  tone: "success" | "warning" | "danger" | "muted";
  /** Made here from an older server's fields, not sent by the server. */
  derived: boolean;
}

const SHORT: Record<VerdictState, string> = {
  ready: "ready",
  not_ready: "not ready",
  couldnt_check: "ready, check",
  offline: "offline",
  paused: "paused",
  off: "off",
};

const TONE: Record<VerdictState, MachineStatus["tone"]> = {
  ready: "success",
  not_ready: "danger",
  couldnt_check: "warning",
  offline: "muted",
  paused: "warning",
  off: "muted",
};

function word(m: Pick<Machine, "os"> | null | undefined): string {
  return m?.os === "macos" ? "Mac" : "machine";
}

function finish(v: Verdict, m: Pick<Machine, "os"> | null | undefined, derived: boolean): MachineStatus {
  const state: VerdictState = v.state in SHORT ? v.state : "not_ready";
  return { ...v, state, short: `Your ${word(m)}: ${SHORT[state]}`, tone: TONE[state], derived };
}

/** What to do for a readiness reason, said and as a command. */
function fixFor(code: Readiness | undefined, w: string): { fix: string; fix_command: string } {
  switch (code) {
    case "claude_missing": return { fix: "Install Claude Code.", fix_command: "curl -fsSL https://claude.ai/install.sh | bash" };
    case "claude_signed_out":
    case "claude_plan_not_allowed": return { fix: "Sign Claude in for CoderHelm runs.", fix_command: "coderhelm claude-login" };
    case "claude_too_old": return { fix: "Update Claude Code.", fix_command: "claude update" };
    case "claude_too_new": return { fix: "Nothing to do: it clears when a checked version ships.", fix_command: "" };
    case "runner_too_old":
    case "runner_crashing": return { fix: "Update CoderHelm.", fix_command: "coderhelm update" };
    case "disk_not_encrypted": return w === "Mac"
      ? { fix: "Turn on FileVault: System Settings, Privacy & Security, FileVault.", fix_command: "" }
      : { fix: "Encrypt this machine's disk.", fix_command: "" };
    case "disk_low": return { fix: "Free at least 5 GB of disk space.", fix_command: "" };
    case "no_github_link": return { fix: "Link your GitHub account in CoderHelm.", fix_command: "" };
    case "running_as_root": return { fix: "Set CoderHelm up again as your own user.", fix_command: "coderhelm setup" };
    case "plan_limit": return { fix: "Nothing to do: runs go on when your Claude plan resets.", fix_command: "" };
    case "sandbox_unavailable": return { fix: w === "Mac" ? "The macOS sandbox isn't available here." : "Install bubblewrap and socat.", fix_command: w === "Mac" ? "" : "sudo apt install bubblewrap socat" };
    default: return { fix: "See what's wrong and fix it.", fix_command: "coderhelm fix" };
  }
}

/** The server's answer alone (the bell's inbox carries the person's): "Mac" when its words say so. */
export function fromVerdict(v: Verdict): MachineStatus {
  const os = v.os ?? (/\bMac\b/.test(`${v.headline} ${v.reason}`) ? "macos" : "linux");
  return finish(v, { os }, false);
}

/** The machine runs tickets in this state: ready, or ready with a check that didn't answer. */
export function runsTickets(s: Pick<MachineStatus, "state">): boolean {
  return s.state === "ready" || s.state === "couldnt_check";
}

/**
 * Where tickets go while the machine doesn't take them, in one line (the
 * router's own order: an online machine with a problem sends them to the
 * cloud at once; an offline one waits by the person's choice for it, else
 * the team's). Null when tickets run here.
 */
export function meanwhile(s: Pick<MachineStatus, "state" | "short">, offlineChoice: "cloud_now" | "wait_then_cloud" | "wait" | undefined, fallbackMinutes: number | undefined): string | null {
  const w = s.short.startsWith("Your Mac") ? "Mac" : "machine";
  switch (s.state) {
    case "paused": return "New tickets run in CoderHelm's cloud while it's paused.";
    case "off": return "New tickets run in CoderHelm's cloud while runs here are off.";
    case "not_ready": return "Tickets run in CoderHelm's cloud until it's fixed.";
    case "offline": {
      if (offlineChoice === "cloud_now") return "Tickets run in CoderHelm's cloud right away.";
      if (offlineChoice === "wait") return `Tickets wait for this ${w} until it's back.`;
      const n = fallbackMinutes ?? 10;
      return `Tickets wait for this ${w}, then run in CoderHelm's cloud after ${n} minute${n === 1 ? "" : "s"}.`;
    }
    default: return null;
  }
}

/** One line per readiness reason (the same as readinessLine in lib/local-runs.ts, kept here so Node reads it). */
function reasonFor(code: Readiness | undefined, w: string): string {
  switch (code) {
    case "claude_missing": return "Claude Code isn't installed.";
    case "claude_signed_out": return "Claude is signed out for CoderHelm runs.";
    case "claude_plan_not_allowed": return "Your team doesn't allow CoderHelm runs on this kind of Claude account.";
    case "claude_too_old": return "Claude Code is too old for runs on this machine.";
    case "claude_too_new": return "This Claude Code version has a known issue with CoderHelm runs.";
    case "sandbox_unavailable": return `The Claude sandbox can't start on this ${w}.`;
    case "no_github_link": return "Your GitHub account isn't linked.";
    case "disk_low": return "Less than 5 GB of disk is free.";
    case "disk_not_encrypted": return `Your team requires disk encryption, and this ${w}'s disk isn't encrypted.`;
    case "runner_crashing": return `CoderHelm keeps stopping on this ${w}.`;
    case "runner_too_old": return `CoderHelm on this ${w} is older than your team needs.`;
    case "running_as_root": return "CoderHelm runs as root.";
    case "plan_limit": return "Your Claude plan hit its limit.";
    default: return `This ${w} reported a problem.`;
  }
}

/**
 * The person's answer: the server's verdict for them, else the one for
 * their main machine, else made from the fields an older server sends.
 * Null before any machine is connected.
 */
export function personStatus(me: Pick<Me, "team" | "settings" | "machines" | "github_linked"> & { verdict?: Verdict | null }, main: Machine | null): MachineStatus | null {
  if (!main) return null;
  if (me.verdict) return finish(me.verdict, main, false);
  return machineStatus(main, me);
}

/** One machine's answer, with the person's and team's switches when known. */
export function machineStatus(m: Machine & { verdict?: Verdict | null }, me?: Pick<Me, "team" | "settings" | "github_linked"> | null): MachineStatus {
  if (m.verdict) return finish(m.verdict, m, false);
  const w = word(m);
  const v = (state: VerdictState, headline: string, reason: string, fix: string, fix_command = ""): MachineStatus =>
    finish({ state, headline, reason, fix, fix_command }, m, true);
  if (me && !me.team.policy_on) return v("off", "Not running tickets: your team runs tickets in CoderHelm's cloud.", "Your team runs tickets in CoderHelm's cloud.", "Ask an admin to turn on runs on your own machine.");
  if (me?.team.paused) return v("paused", "Paused: new tickets run in CoderHelm's cloud.", `${me.team.paused_by || "An admin"} paused runs on everyone's machines.`, "Nothing to do: it goes on when they resume.");
  if (me && me.github_linked === false) return v("not_ready", "Not running tickets: your GitHub account isn't linked.", "Your GitHub account isn't linked.", "Link your GitHub account in CoderHelm.");
  if (me && !me.settings.on) return v("off", "Not running tickets: Run my tickets here is off.", "Run my tickets on my machine is off.", "Turn on Tickets assigned to you, below.", "coderhelm settings set run-here on");
  if (m.state === "paused" || me?.settings.paused) return v("paused", "Paused: new tickets run in CoderHelm's cloud.", `You paused this ${w}.`, "Press Resume, or run coderhelm resume.", "coderhelm resume");
  if (m.state === "offline") return v("offline", `Not running tickets: this ${w} isn't connected.`, `CoderHelm hasn't heard from this ${w} in the last 2 minutes. It may be asleep, closed or offline.`, `Wake the ${w}. If it's awake, run coderhelm status there.`, "coderhelm status");
  if (m.state === "not_ready" || m.readiness.length > 0) {
    const code = m.readiness[0];
    const f = fixFor(code, w);
    const why = reasonFor(code, w);
    return v("not_ready", `Not running tickets: ${why}`, why, f.fix, f.fix_command);
  }
  return v("ready", `Ready: tickets run on this ${w}.`, "", "", "");
}
