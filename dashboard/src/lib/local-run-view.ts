// The run page for a local run, in words: for each state, one headline, one
// sentence of why and at most two actions (the main one filled), plus who
// does each part where (plan, code, re-check, pull request).
//
// Pure, with no imports but types, so its unit tests run with plain
// `node --test` (scripts/local-run-view.test.mjs) and the page and the tests
// read the same words. The copy follows the local runs design (section E of
// the security notes): "your machine" where a person reads it, the machine's
// own name where it helps, "runner" only in setup and admin.

import type { ClaudeHere, Fallback, FollowView, Me, RunLocal, ProgressEvent, ServicesUsed } from "./local-runs";
import type { LocalReview, SetupUsed } from "./own-setup";
import type { Differs, EvidenceRound, ReproBrief, StoredItem } from "./local-evidence";

/** Where a part of a run happens. */
export type Place = "local" | "cloud";

export type LocalRunState =
  | "awaiting_start"
  | "planning"
  | "offered"
  | "waiting_machine"
  | "queued"
  | "running"
  | "stalled"
  | "needs_answer"
  | "asleep"
  | "moved_to_cloud"
  | "woke_after_move"
  | "cloud_to_local"
  | "blocked_command"
  | "missing_toolchain"
  | "runner_too_old"
  | "claude_signed_out"
  | "repo_not_allowed"
  | "device_removed"
  | "team_paused"
  | "plan_limit"
  | "recheck_failed"
  | "review_fixes"
  | "ci_fix"
  | "conflict"
  | "finished"
  | "closed_unmerged"
  | "reverted"
  | "reassigned"
  | "not_set_up"
  | "uploading"
  | "checking"
  | "held_files"
  | "refused"
  | "taken_over"
  | "interrupted"
  | "ci_reproducing"
  | "ci_checking"
  | "ci_from_log"
  | "ci_differs"
  | "followup_asleep"
  | "followup_busy"
  | "assigned_elsewhere"
  | "planning_here"
  | "plan_waiting";

export const LOCAL_RUN_STATES: LocalRunState[] = [
  "awaiting_start", "planning", "offered", "waiting_machine", "queued", "running", "stalled", "needs_answer", "asleep",
  "moved_to_cloud", "woke_after_move", "cloud_to_local", "blocked_command", "missing_toolchain", "runner_too_old",
  "claude_signed_out", "repo_not_allowed", "device_removed", "team_paused", "plan_limit", "recheck_failed",
  "review_fixes", "ci_fix", "conflict", "finished", "closed_unmerged", "reverted", "reassigned", "not_set_up",
  "uploading", "checking", "held_files", "refused", "ci_reproducing", "ci_checking", "ci_from_log", "ci_differs", "followup_asleep", "followup_busy", "taken_over", "interrupted", "assigned_elsewhere",
  "planning_here", "plan_waiting",
];

/** A plan on the person's machine, as its checklist: the runner reports each step (`report_step` with 1, 2, 3). */
export const PLAN_STEPS = ["Read the ticket and the code", "Write the plan", "Hand the plan to CoderHelm"];

export interface LocalEvent {
  at: string;
  /** Where it happened; null for something a person or the team did. */
  where: Place | null;
  text: string;
  tone: "done" | "now" | "warn" | "bad" | "good";
}

export interface LocalRunDetail {
  run_id: string;
  round?: number;
  state: LocalRunState;
  /** How the last round ended on the machine (the runner's code), when it said. */
  end_code?: string;
  ticket: string;
  title: string;
  repo: string;
  /** The assignee: whose machine and whose Claude plan. */
  assignee: { name: string; first: string };
  viewer_is_assignee: boolean;
  machine?: { id: string; name: string; status: "online" | "busy" | "asleep" | "offline" | "paused" | "removed" | "old"; /** "Mac", or "machine" for any other. */ kind?: "Mac" | "machine"; /** Its person has more than one: its name tells them apart. */ several?: boolean } | null;
  claude?: { version: string; account: string; plan: string } | null;
  /** The run's own copy on the machine. */
  workdir?: string;
  /** The person's own checkout of the repo, which the run never touches. */
  own_checkout?: { path: string; uncommitted: number } | null;
  fallback_minutes: number;
  started_at: string;
  minutes: number;
  /** Tokens on the person's own Claude plan, and on the team's budget (cloud parts). */
  tokens_local: number;
  tokens_team: number;
  /** Both sides split by kind, when the server sends them. */
  usage?: import("./local-runs").RunUsage | null;
  /** A person chose the cloud for it; its machine wasn't the reason. */
  sent_to_cloud?: boolean;
  /** The files were answered for, and the run hasn't left them yet: nothing is asked. */
  files_answered?: boolean;
  /** It went to the cloud by the choice about its files; the machine had finished. */
  after_choice?: boolean;
  /** Where the work is checked, from the server's trust tag; unknown until the check has a result. */
  check_place?: Place;
  /** The run itself ended this way, whatever its last round said. */
  ended?: "cancelled" | "failed";
  tasks: string[];
  tasks_done: number;
  /** 1-based; null when no task is current. */
  current_task: number | null;
  activity?: string;
  /** Tasks done somewhere else than the machine (after a move). */
  task_where?: Record<number, Place>;
  updated_at?: string;
  /** When the cloud takes over if nothing changes. */
  cloud_at?: string | null;
  /** CoderHelm has the work its machine sent before the round stopped, and that machine can't go on from it. */
  work_sent?: boolean;
  /** Why it didn't move to the cloud by itself. */
  stays_because?: string;
  /** The team's token limit is reached: when the cloud can take it again (RFC 3339). */
  cloud_from?: string;
  /** The round fixes a pull request: where the sent work clashes, the cloud starts from the pull request. */
  fixes_pr?: boolean;
  /** Minutes waited so far, against fallback_minutes. */
  waited_minutes?: number;
  /** Last heard from the machine. */
  heard_at?: string;
  offline_since?: string;
  /** What happens while the machine is off: the person's own choice for it, else the team's. */
  if_offline?: Fallback;
  /** Why the run waits for the machine, in a few words: "asleep or off", "busy", "paused", "not ready: Your team requires disk encryption." */
  wait_reason?: string;
  events: LocalEvent[];
  files: { path: string; added: number; removed: number }[];
  commits: number;
  pr?: { number: number; url: string } | null;
  queue?: { ticket: string; title: string; note: string; current?: boolean; live?: string }[];
  ahead?: { ticket: string; minutes_left: number } | null;
  question?: { text: string; asked_at: string; task: number; options: { label: string; hint?: string; suggested?: boolean }[] } | null;
  blocked?: { at: string; kind: string; command: string; why?: string }[];
  /** The round's local services, from the runner's own summary. */
  services?: ServicesUsed | null;
  /** How the round uses the person's own project, from the runner's summary before Claude started. */
  project?: import("./projects").ProjectUsed | null;
  toolchain?: { tool: string; need: string; fix: string } | null;
  runner?: { version: string; min_version: string; fix: string } | null;
  limit?: { resets_at: string; since: string; est_tokens: number } | null;
  checks?: { name: string; local: "passed" | "failed" | "not_run"; cloud: "passed" | "failed" | "not_run" }[];
  checks_note?: string;
  recheck?: { passed: number; of: number } | null;
  fix_round?: { n: number; kind: "review" | "ci"; items: { title: string; done: boolean; severity?: "high" | "medium" | "low"; activity?: string }[] } | null;
  conflict?: { by_ticket: string; file: string; since: string } | null;
  closed?: { by: string; at: string; reason?: string } | null;
  reverted?: { by: string; pr: number; reason: string } | null;
  reassigned?: { to: string; at: string; by: string } | null;
  removed?: { by: string; at: string } | null;
  team_paused?: { by: string; at: string } | null;
  woke_at?: string;
  moved_at?: string;
  /** Who assigned it, when someone other than the assignee gave it to CoderHelm. */
  assigned_by?: string;
  /** Team work an admin routed here ("Where work runs"): who routed it. */
  team_by?: string;
  /** Where the current fix round runs. */
  fix_place?: Place;
  /** Files the plan didn't name, waiting for keep or drop. */
  held?: { path: string; message: string }[];
  /** Why the upload was refused: one sentence each from the gate. */
  refused?: { path?: string; line?: number; message: string }[];
  /** "Checked on {person}'s machine only" when the server couldn't re-run a step. */
  trust?: "verified" | "machine_only" | null;
  /** The local self-review before upload (advisory), from the round's evidence. */
  local_review?: LocalReview | null;
  /** What the run used of the person's own setup, from the round's evidence. */
  setup_used?: SetupUsed | null;
  /** How the CI fix round reproduces the failing check. */
  repro?: ReproBrief | null;
  /** Each round's evidence, newest first. */
  evidence?: EvidenceRound[];
  /** Passed on the machine, failed in CI. */
  differs?: Differs | null;
  /** The last reproduction's or test run's counts, as the machine reported them. */
  last_tests?: { passed: number; failed: number } | null;
  /** Where the run's follow-ups go, and the one waiting now (sticky follow-through). */
  follow?: FollowView | null;
  /** "Work on it in Claude Code", for the run's own person. */
  claude_here?: ClaudeHere | null;
  /** The current round writes the plan on the machine (`tasks` are then PLAN_STEPS). */
  plan_round?: boolean;
  /** The plan was written on the machine. */
  planned_here?: boolean;
}

export type OutcomeTone = "live" | "queued" | "waiting" | "danger" | "success" | "merged" | "neutral" | "attention";
export type PillTone = "live" | "queued" | "waiting" | "danger" | "success" | "merged" | "muted" | "attention";

export type ActionId =
  | "cloud" | "wait" | "pause" | "local" | "retry" | "stop" | "hand_over" | "two_at_once"
  | "keep_all" | "start" | "begin_again" | "open_pr" | "see_review" | "read_plan" | "settings" | "team_rule" | "read_revert" | "new_run" | "tell_why" | "check_again" | "close" | "fix_local" | "fix_cloud"
  | "follow_cloud" | "follow_wait" | "follow_after" | "see_commit" | "take_over" | "open_claude" | "look_again" | "give_back" | "accept" | "pick_machine";

export interface Action {
  id: ActionId;
  label: string;
  primary?: boolean;
  icon?: "pause" | "cloud" | "laptop";
}

/** What goes under the outcome's sentence. */
export type Extra =
  | { kind: "countdown"; waited: number; of: number }
  | { kind: "queue" }
  | { kind: "question" }
  | { kind: "blocked" }
  | { kind: "fix_line"; label: string; command: string }
  | { kind: "own_changes"; path: string; uncommitted: number }
  | { kind: "compare" }
  | { kind: "note"; text: string; /** Drawn under the buttons it explains. */ under?: boolean }
  | { kind: "nudge" }
  | { kind: "rate" }
  | { kind: "held" }
  | { kind: "refused" }
  | { kind: "differs" };

export type StageState = "done" | "now" | "next" | "wait" | "fail" | "stop";

export interface Stage {
  name: "Plan" | "Code" | "Check" | "Pull request";
  places: { place: Place; label: string }[];
  state: StageState;
  /** What it does or did, in a few words; empty when there is nothing true to say yet. */
  sub: string;
}

export interface Progress {
  title: string;
  right: string;
  /** "Task 2 of 5"; empty until the tasks are known. */
  heading: string;
  /** How the current task is drawn: the one live dot, paused, or stopped. */
  mode: "live" | "paused" | "fail";
  /** Fix rounds list their findings instead of the plan's tasks. */
  fixes?: boolean;
  foot: { kind: "live" | "stalled" | "static"; text: string };
  /** The work happens on the machine (the session note shows). */
  onMachine: boolean;
  /** A CI fix round that reproduces the check lists its steps instead. */
  repro?: boolean;
}

export interface LocalRunView {
  pill: { label: string; tone: PillTone; icon?: "pause" | "x" | "moon" };
  /** Where it runs now, for the header; null when it is over. */
  here: { place: Place; label: string } | null;
  outcome: { tone: OutcomeTone; headline: string; why: string; who?: string; verified?: boolean; actions: Action[]; extras: Extra[] };
  stages: Stage[];
  whyHere: string;
  progress: Progress | null;
  stats: [string, string][];
  side: { where: boolean; reach: boolean; gains: boolean; machine: "online" | "asleep" | "offline" | "busy" | "removed" | "old" | "paused"; why: string; held_in_cloud?: boolean };
}

export type Clock = (iso: string) => string;

/** Where the work was checked, as the server's trust tag says: on the machine (alone, or in a fresh copy with CI deciding), in CoderHelm's cloud, or not known yet. */
export function checkPlaceOf(trust: string | null | undefined): Place | undefined {
  if (trust === "checked_on_machine_only" || trust === "checked_in_fresh_copy") return "local";
  if (trust === "verified_on_coderhelm") return "cloud";
  return undefined;
}

/** One part of the run on the strip, with a place mark only where the place changes. */
export interface StripStep {
  name: Stage["name"];
  state: StageState;
  /** The part the run is at (now, waiting, or where it ended). */
  current: boolean;
  /** One mark where the place changes; two for a part done in two places. */
  marks: { place: Place; label: string }[];
}

/** The strip on the run page: what happens now, where, and what comes after. */
export interface Strip {
  /** What happens now and where, in plain words: "Planning on your Mac, 3 min." */
  line: string;
  /** Why it runs there, one sentence. */
  why: string;
  steps: StripStep[];
}

/** The states that wait on the machine itself, where why it runs there still helps. */
const MACHINE_WAITS: LocalRunState[] = ["waiting_machine", "plan_waiting", "queued", "asleep", "stalled", "offered", "followup_asleep", "followup_busy"];

/** Nothing for a person to do or to worry about: the strip is the only status, no box. */
export function quietOutcome(v: LocalRunView, d?: Pick<LocalRunDetail, "ended">): boolean {
  return !d?.ended && (v.outcome.tone === "live" || v.outcome.tone === "queued") && !v.outcome.actions.some((a) => a.primary);
}

const DOING: Record<Stage["name"], string> = { Plan: "planning", Code: "coding", Check: "checking the change", "Pull request": "opening the pull request" };

/** The strip from the run's view. The place of each part comes from what the server said (Check from its trust tag), never from a fixed list. */
export function stripOf(v: LocalRunView, d: LocalRunDetail): Strip {
  const placeOf = (s: Stage): Place[] => {
    if (s.name === "Check") return d.check_place ? [d.check_place] : [];
    return [...new Set(s.places.map((p) => p.place))];
  };
  const label = (p: Place) => (p === "local" ? machineLabel(d) : "Cloud");
  const states = v.stages.map((s) => s.state);
  // A run that ended ends at the first part it hadn't finished.
  if (d.ended && !states.some((x) => x === "fail" || x === "stop")) {
    const at = states.findIndex((x) => x !== "done");
    if (at >= 0) states[at] = d.ended === "cancelled" ? "stop" : "fail";
    for (let i = at + 1; at >= 0 && i < states.length; i++) if (states[i] !== "done") states[i] = "next";
  }
  let cur = states.findIndex((x) => x === "now" || x === "wait" || x === "fail" || x === "stop");
  const allDone = states.every((x) => x === "done");
  if (cur < 0 && !allDone) cur = states.findIndex((x) => x === "next");
  let last: Place | undefined;
  const steps: StripStep[] = v.stages.map((s, i) => {
    const places = placeOf(s);
    let marks: StripStep["marks"] = [];
    if (places.length > 1) marks = places.map((p) => ({ place: p, label: label(p) }));
    // A finished part always says where it ran; the others only where the place changes.
    else if (places.length === 1 && (states[i] === "done" || places[0] !== last)) marks = [{ place: places[0], label: label(places[0]) }];
    if (places.length) last = places[places.length - 1];
    return { name: s.name, state: states[i], current: i === cur, marks };
  });
  const where = (s: Stage): string => {
    // A part done in two places is now where it went last.
    const p = placeOf(s).at(-1);
    if (!p) return "";
    return p === "local" ? ` on ${machineInText(d)}` : " in the cloud";
  };
  let line: string;
  let why = "";
  if (allDone) line = d.pr ? `Done: pull request #${d.pr.number} is open.` : "Done.";
  else {
    const s = v.stages[cur];
    const state = states[cur];
    const doing = DOING[s.name];
    // One count: a plan's own steps stay in its card, never beside the four parts.
    const count = /^Task \d+ of \d+/.test(s.sub) ? `, ${s.sub.charAt(0).toLowerCase()}${s.sub.slice(1)}` : "";
    const low = (t: string) => `${t.charAt(0).toLowerCase()}${t.slice(1)}`;
    const time = d.minutes > 0 ? `, ${minutesShort(d.minutes)}` : "";
    // With no box above it, the line is the run's own headline: it says what kind of work this is.
    if (quietOutcome(v, d)) {
      const head = v.outcome.headline.replace(/[.!]$/, "");
      const more = state === "now" ? `${count}${time}` : "";
      // A headline that already explains itself after a colon gets the count and time as their own sentence.
      line = more && head.includes(": ") ? `${head}. ${cap(more.slice(2))}.` : `${head}${more}.`;
    }
    else if (state === "now") line = `${cap(doing)}${where(s)}${count}${time}.`;
    else if (state === "wait" && d.question) line = `Waiting on you: a question about ${s.name === "Plan" || d.plan_round ? "the plan" : `task ${d.question.task}`}.`;
    else if (state === "wait") line = `${s.sub ? cap(s.sub) : `Waiting to start ${doing}`}.`;
    else if (state === "stop" && d.ended === "cancelled") line = `Cancelled while ${doing}${where(s)}.`;
    else if (state === "stop") line = `${s.sub ? cap(s.sub) : `Stopped while ${doing}`}.`;
    else if (state === "fail") line = `Failed while ${doing}${where(s)}${s.sub && !/^failed$/i.test(s.sub) ? `: ${low(s.sub)}` : ""}.`;
    else line = `${cap(doing)} comes next${where(s)}.`;
    // Why it runs there, only while that is the question: it runs, or waits for the machine.
    if (state === "now" || (state === "wait" && MACHINE_WAITS.includes(d.state))) why = v.whyHere;
    // With no box above, the box's own sentence is the reason, with what it waits on.
    if (quietOutcome(v, d)) {
      const who = v.outcome.who && !/^Nothing needed/.test(v.outcome.who) ? ` ${cap(v.outcome.who)}.` : "";
      why = `${v.outcome.why}${who}`;
    }
  }
  return { line: line.replace(/\.\.$/, "."), why, steps };
}

/** 41000 is "41K", 1400000 is "1.4M": as every other token count reads (lib/usage.ts). */
export function tokensShort(n: number): string {
  if (n >= 999_500) return `${Math.round(n / 100_000) / 10}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function minutesShort(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const defaultClock: Clock = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
};

/** "December 31, 7:00 PM": a time days ahead, in the reader's own zone. */
function dayAndTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** Whose Claude plan, as the viewer reads it: "your Claude plan", "Dana's Claude plan". */
export function planOf(d: Pick<LocalRunDetail, "viewer_is_assignee" | "assignee">): string {
  return d.viewer_is_assignee ? "your Claude plan" : `${d.assignee.first}'s Claude plan`;
}

/** A run's machine in a label: "Your Mac" to its person, its own name to anyone else. */
export function machineLabel(d: Pick<LocalRunDetail, "viewer_is_assignee" | "assignee" | "machine">): string {
  if (!d.viewer_is_assignee) return d.machine?.name ?? `${d.assignee.first}'s machine`;
  return `Your ${d.machine?.kind ?? (/mac/i.test(d.machine?.name ?? "") ? "Mac" : "machine")}`;
}

/** The same inside a sentence: "your Mac"; a machine's own name stays as it is. */
export function machineInText(d: Parameters<typeof machineLabel>[0]): string {
  return machineLabel(d).replace(/^Your /, "your ");
}

/** What "Continue in Claude yourself" does; the button, its question and `coderhelm takeover` say the same. */
export const TAKE_OVER_LINE = "Continuing yourself stops the automatic work and hands you the same Claude session and its copy.";

/** The view of one local run, from what the server sends. */
export function localRunView(d: LocalRunDetail, clock: Clock = defaultClock): LocalRunView {
  const v = withClaudeHere(localRunViewOf(d, clock), d);
  // Team work is here because an admin routed its kind to this machine, not
  // because of an assignee.
  if (d.team_by !== undefined) {
    const by = d.team_by || "An admin";
    return { ...v, whyHere: `${by} routes this kind of work to ${d.machine?.name ?? "this machine"}, and its owner allows it there.` };
  }
  return v;
}

/** What "Work on it in Claude Code" does, under the button. */
export const OPEN_LINE = "Claude opens with the work so far. CoderHelm stops until you give it back.";

/** A round of the person's own is on their machine: they can take it from here. */
const WORK_ON_IT: ReadonlySet<LocalRunState> = new Set<LocalRunState>(["running", "stalled", "needs_answer", "interrupted", "blocked_command", "review_fixes", "ci_fix", "ci_reproducing", "ci_from_log"]);

/** Claude still writes the plan on the person's machine. Once it is written, CoderHelm checks it, and there is nothing to take there. */
export function writesPlan(d: Pick<LocalRunDetail, "state" | "tasks" | "tasks_done">): boolean {
  return d.state === "planning_here" && d.tasks_done < d.tasks.length;
}

/** The person can open Claude on their machine from the run page now. */
export function canOpenClaude(d: Pick<LocalRunDetail, "claude_here" | "viewer_is_assignee">): boolean {
  return d.viewer_is_assignee && !!d.claude_here?.can_open;
}

const CANT_GO_BACK = "CoderHelm can't take this run's work back yet.";
const PUSH_IT = " Push it yourself from there.";
/** What the person can do when the run can't go back, by the server's reason. One this page doesn't know has only the server's words. */
const NEXT_STEP: Record<string, string> = {
  "": PUSH_IT,
  several_repositories: PUSH_IT,
  no_ticket: PUSH_IT,
  no_branch: PUSH_IT,
  planning: " If you change nothing, the planning goes on when you give it back in Claude's window.",
};

/** The view with "Work on it in Claude Code", and what the person's machine says once the run is theirs. An older server or runner leaves it as it was. */
function withClaudeHere(v: LocalRunView, d: LocalRunDetail): LocalRunView {
  const c = d.claude_here;
  if (!c || !d.viewer_is_assignee) return v;
  if (d.state !== "taken_over") {
    if (!c.can_open || !(WORK_ON_IT.has(d.state) || writesPlan(d))) return v;
    const rest = v.outcome.actions.filter((a) => a.id !== "take_over");
    // At most two actions, and a question keeps its own answer first.
    const actions: Action[] = [{ id: "open_claude", label: "Work on it in Claude Code", icon: "laptop" }, ...rest].slice(0, 2) as Action[];
    if (rest.some((a) => a.primary)) actions.sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
    const extras = v.outcome.extras.filter((x) => !(x.kind === "note" && (x.text === TAKE_OVER_LINE || x.text.includes("coderhelm "))));
    return { ...v, outcome: { ...v.outcome, actions, extras: d.state === "running" || writesPlan(d) ? [{ kind: "note", text: OPEN_LINE, under: true }, ...extras] : extras } };
  }
  if (c.cant_open === "no_copy" || c.cant_open === "old_runner" || !c.step) return v;
  const on = c.machine || machineInText(d);
  const open: Action = { id: "open_claude", label: "Open Claude", primary: true, icon: "laptop" };
  const back: Action = { id: "give_back", label: "Give it back" };
  const typed: Extra = { kind: "fix_line", label: "In a terminal there", command: `coderhelm takeover ${d.ticket || d.run_id}` };
  const onceOn = `It's given back when your ${/mac/i.test(d.machine?.kind ?? on) ? "Mac" : "machine"} is on again.`;
  // Theirs is no warning: only what went wrong and needs them stands out.
  const tone: OutcomeTone = c.step === "sending" || c.step === "back_pressed" ? "live" : c.step === "no_answer" || (c.cant_open !== "offline" && ((c.step === "not_opened" && c.why !== "turned_off") || (c.step === "kept" && c.back_failed))) ? "waiting" : "neutral";
  const code = c.no_push?.code ?? (c.planning ? "planning" : "");
  const lasting = c.give_back === "not" && !["updating", "unknown"].includes(code);
  // Why it can't go back, and what the person can do now.
  const instead = `${c.no_push?.message || (code === "planning" ? "CoderHelm was still planning this, so it can't take code back yet." : CANT_GO_BACK)}${NEXT_STEP[code] ?? ""}`;
  const say = (why: string, actions: Action[], extras: Extra[] = [], headline = `With you, on ${on}`): LocalRunView => {
    // With no window ever open, nothing changed: it goes back as it was.
    // Not with work that only CoderHelm has: the server refuses that.
    const can = actions.filter((a) => a.id !== "give_back" || c.give_back !== "not" || (c.step === "not_opened" && code !== "kept_work"));
    const waits = c.give_back === "not" && actions.some((a) => a.id === "give_back");
    // A moment's reason: looking again can offer it.
    if (waits && can.length < actions.length && ["updating", "unknown"].includes(c.no_push?.code ?? "")) can.push({ id: "look_again", label: "Try again" });
    // A lasting reason is in the sentence itself where Claude is open or was closed.
    if (waits && !(lasting && (c.step === "open" || c.step === "kept"))) extras = [...extras, { kind: "note", text: c.no_push?.message || CANT_GO_BACK }];
    if (c.waiting && c.step !== "sending") extras = [...extras, { kind: "note", text: "There's a new message for CoderHelm. It reads it once you give the run back." }];
    return { ...v, side: c.cant_open === "offline" ? { ...v.side, machine: "offline" } : v.side, outcome: { ...v.outcome, tone, headline, why, who: undefined, actions: can, extras } };
  };
  // "Give it back" was pressed, and the machine hasn't said how it went.
  const asleep = c.cant_open === "offline";
  // The machine said that it has no copy, or that what is there isn't one.
  // Offline or without an answer the server can't say it: nothing is claimed.
  const none = !!(c.no_copy || c.failed);
  const still = none ? "" : " Anything you changed there is still there.";
  if (c.step === "no_answer") return asleep ? say(`It didn't answer.${still} ${onceOn}`, []) : say(`It didn't answer.${still} Check that it's awake and online.`, [open, back]);
  if (c.step === "back_pressed") return say(asleep ? `It's offline. ${onceOn}` : "Asked it to give the run back.", []);
  if (asleep) return say(none ? "It's offline. You can go on when it's back." : "It's offline. Anything you changed there is safe, and you can go on when it's back.", []);
  switch (c.step) {
    case "stopping":
      return say("CoderHelm is stopping. Claude opens there in a moment.", []);
    case "opening":
      return say("Claude is opening there.", []);
    case "open":
      return c.back_asked
        ? say("Claude is open there. Leave it, and that window asks what to do with your work.", [], [], "Give it back in Claude's window")
        : say(lasting ? `Claude is open there. ${instead}` : "Claude is open there. CoderHelm waits until you give it back.", [back]);
    case "asking":
      return say("You left Claude. Its window asks what to do with your work.", []);
    case "sending":
      return { ...say("CoderHelm goes on from the run's branch once your work is there.", [], [], "Putting your work on the branch"), pill: { label: "Sending", tone: "live" } };
    case "not_opened":
      switch (c.why) {
        case "locked":
          return say("Its screen was locked, so Claude didn't open.", [open, back]);
        case "turned_off":
          return say("Windows are off in your settings, so it showed a notification. Claude opens from there, or in a terminal.", [back], [typed]);
        case "no_windows":
          return say("This machine doesn't open windows. Start Claude in a terminal there.", [back], [typed]);
        case "late":
          return say("It was asleep when you pressed, so Claude didn't open.", [open, back]);
        default:
          // With no copy the machine is asked to look, and with nothing there the run goes back without it.
          // What the server refuses isn't offered, by the reason either.
          return c.failed ? (c.no_push && code !== "planning" ? say(c.failed.replace(/ ?Give it back, and CoderHelm goes on with it\.$/, ""), ["updating", "unknown"].includes(code) ? [open, { id: "look_again", label: "Try again" }] : [open], c.no_push.message ? [{ kind: "note", text: c.no_push.message }] : []) : say(c.failed, [open, back])) : say("Claude didn't open there. Your work is safe.", [open, back]);
      }
    default:
      if (c.back_failed) {
        const why = `Your work is safe on ${on}. ${c.back_failed}`;
        const news = "It wasn't given back";
        // Trying again comes first when it can help; else Claude settles it.
        return c.back_again ? say(why, [{ ...back, label: "Try again", primary: true }, { ...open, primary: undefined }], [], news) : say(why, [open, back], [], news);
      }
      return say(lasting ? instead : "Claude isn't open. Your work stays there until you give it back.", [open, back]);
  }
}

function localRunViewOf(d: LocalRunDetail, clock: Clock): LocalRunView {
  const who = d.assignee.first;
  // The viewer's own machine is "your Mac" to them, never its name or theirs;
  // anyone else reads whose it is by its name.
  const mine = d.viewer_is_assignee;
  const kind = d.machine?.kind ?? (/mac/i.test(d.machine?.name ?? "") ? "Mac" : "machine");
  const own = d.machine?.name ?? `${who}'s ${kind}`;
  const mac = mine ? `your ${kind}` : own;
  const Mac = cap(mac);
  const short = mine ? kind : own.includes("'s ") ? own.slice(own.indexOf("'s ") + 3) : own;
  const the = mine ? mac : `the ${short}`;
  const The = cap(the);
  const to = mine ? "you" : who;
  const their = mine ? "your" : pronoun(who);
  const plan = planOf(d);
  const author = mine ? "you are the author" : `${who} is the author`;
  const chip = mine ? `Your ${kind}` : own;
  const nothing = "Nothing needed from you";
  const n = d.fallback_minutes;
  const of = d.tasks.length;
  const task = Math.min(d.current_task ?? d.tasks_done + 1, Math.max(1, of));
  /** "Task 2 of 5", said only once the plan's tasks are known. */
  const at = of ? `${d.plan_round ? "Step" : "Task"} ${task} of ${of}` : "";
  const ofAll = of ? `${of} of ${of}, ` : "";
  /** "at task 2", or nothing while there are no tasks to count. */
  const atTask = of ? ` at task ${task}` : "";
  const pr = d.pr ? `#${d.pr.number}` : "the pull request";
  const prBy = d.pr ? `${pr}, ${author}` : cap(author);
  type Spot = { place: Place; label: string };
  const local: Spot = { place: "local", label: chip };
  const cloud = (label = "CoderHelm cloud"): Spot => ({ place: "cloud", label });
  const both: Spot[] = [local, cloud()];

  const checks: Spot = d.check_place === "local" ? local : cloud("CoderHelm");
  // A plan written on the machine says so in its stage.
  const P = (state: StageState = "done", sub = of && !d.plan_round ? `${of} task${of === 1 ? "" : "s"}` : ""): Stage => ({ name: "Plan", places: [d.planned_here ? local : cloud("CoderHelm")], state, sub });
  const C = (state: StageState = "now", sub = `On ${plan}`, places: Spot[] = [local]): Stage => ({ name: "Code", places, state, sub });
  const R = (state: StageState = "next", sub = "A clean copy, every check", places: Spot[] = [checks]): Stage => ({ name: "Check", places, state, sub });
  const PR = (state: StageState = "next", sub = cap(author)): Stage => ({ name: "Pull request", places: [cloud("CoderHelm")], state, sub });

  const online = `Assigned to ${to}, and ${their} ${short} was online.`;
  const stats: [string, string][] = [["Time", minutesShort(d.minutes)]];
  // The tokens have their own line, per side (lib/run-usage.ts).
  const right = "";
  const updated = (from: string) => ({ kind: "live" as const, text: `Updated ${ago(d.updated_at)} from ${from}` });
  const prog = (mode: Progress["mode"], foot: Progress["foot"], onMachine = true, title = "Working on it"): Progress => ({
    title, right, heading: at, mode, foot, onMachine,
  });
  const base = { whyHere: online, stats, side: { where: true, reach: true, gains: false, machine: "online" as LocalRunView["side"]["machine"], why: online } };
  const countdown = (): Extra => ({ kind: "countdown", waited: d.waited_minutes ?? 0, of: n });
  const cloudAt = d.cloud_at ? clock(d.cloud_at) : "";
  const cloudIn = d.waited_minutes !== undefined ? Math.max(0, n - d.waited_minutes) : n;
  /** The viewer's own machine is on and can take the run now. */
  const canHaveIt = mine && !!d.machine && d.machine.status === "online";
  const fixChoices: Action[] = mine
    ? [{ id: "fix_local", label: `Fix on my ${kind}`, primary: true, icon: "laptop" }, { id: "fix_cloud", label: "Fix in the cloud", icon: "cloud" }]
    : [{ id: "fix_cloud", label: "Fix in the cloud", primary: true, icon: "cloud" }];

  switch (d.state) {
    case "awaiting_start": {
      // The team's tokens are used up: a run sent to the cloud before the date fails there, so it isn't offered.
      const noCloud = !!d.cloud_from;
      const cloudFirst: Action[] = noCloud ? [] : [{ id: "cloud", label: "Run it in the cloud", primary: true, icon: "cloud" }];
      if (d.work_sent) {
        // The machine can't go on from the sent work: its CoderHelm is too old
        // for that, or newer commits change the same lines.
        const clashes = d.end_code === "R-SENT-CLASHES";
        const interrupted = d.end_code === "R-INTERRUPTED";
        const on = mine ? `your ${short}` : `${their} ${short}`;
        const cloudWay = clashes && d.fixes_pr ? "starts from the pull request and puts that work on a branch of its own" : clashes ? "goes on from that work and settles the clash later" : "goes on from that work";
        return {
          ...base,
          pill: { label: "Needs you", tone: "waiting" },
          here: local,
          outcome: {
            tone: "waiting", headline: clashes ? `${d.ticket} can't go on from its earlier work on ${mac}` : interrupted ? `${d.ticket} was interrupted on ${mac}` : mine ? `Start ${d.ticket} on ${mac}?` : `Waiting for ${who} to start it on ${their} ${short}`,
            why: `${clashes ? "The same lines were changed after this run sent its work." : `CoderHelm has the work this run sent, and the CoderHelm on ${on} is too old to go on from it.`} In the cloud, the run ${cloudWay}; it uses your team's tokens.${limitLine(d)}${mine ? ` On your ${short} it begins again without that work. CoderHelm keeps that work until your ${short} sends something newer.` : " CoderHelm keeps that work."}${cloudAt ? ` No answer by ${cloudAt}, and it goes where ${mine ? "your" : `${who}'s`} offline choice says.` : ""}`,
            who: `Waiting for ${mine ? "you" : who}`,
            actions: [...cloudFirst, ...(mine ? [{ id: "begin_again" as const, label: `Begin again on my ${short}`, primary: noCloud, icon: "laptop" as const }] : [])],
            extras: clashes || !mine ? [] : [{ kind: "fix_line", label: `To go on from it on ${on}, update CoderHelm there`, command: "coderhelm update" }],
          },
          stages: [P(), C("wait", interrupted ? "Interrupted" : `Waits for ${mine ? "your" : `${who}'s`} choice`), R(), PR()],
          progress: null,
        };
      }
      if (d.end_code === "R-INTERRUPTED" || d.end_code === "R-SENT-NOT-GOT") {
        const interrupted = d.end_code === "R-INTERRUPTED";
        return {
          ...base,
          pill: { label: "Needs you", tone: "waiting" },
          here: local,
          outcome: {
            tone: "waiting", headline: interrupted ? `${d.ticket} was interrupted on ${mac}` : `${Mac} couldn't pick up the earlier work of ${d.ticket}`,
            why: `Started again on ${mine ? `your ${short}` : `${their} ${short}`} or in the cloud, it goes on from any work it sent before it stopped, if that still fits. The cloud uses your team's tokens.${limitLine(d)}`,
            who: `Waiting for ${mine ? "you" : who}`,
            actions: [...(mine ? [{ id: "start" as const, label: `Continue on my ${short}`, primary: true, icon: "laptop" as const }] : []), ...(noCloud ? [] : [{ id: "cloud" as const, label: "Run it in the cloud", icon: "cloud" as const }]), ...(mine && !interrupted ? [{ id: "begin_again" as const, label: "Begin again" }] : [])],
            extras: [],
          },
          stages: [P(), C("wait", interrupted ? "Interrupted" : `Waits for ${mine ? "your" : `${who}'s`} choice`), R(), PR()],
          progress: null,
        };
      }
      return {
        ...base,
        pill: { label: "Needs you", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: mine ? `Start ${d.ticket} on ${mac}?` : `Waiting for ${who} to start it on ${their} ${short}`,
          why: `${mine ? "You" : who} asked to be asked before each start. ${cloudAt ? `No answer by ${cloudAt}, and it goes where ${mine ? "your" : `${who}'s`} offline choice says.` : `Nothing starts until ${mine ? "you say" : `${who} says`} yes.`}`,
          who: mine ? "Waiting for you" : nothing, actions: [...(mine ? [{ id: "start" as const, label: "Start", primary: true, icon: "laptop" as const }] : []), { id: "cloud", label: "Run in cloud instead", icon: "cloud" }],
          extras: mine ? [{ kind: "note", text: `Or in a terminal on ${the}: coderhelm start ${d.ticket}` }] : [],
        },
        stages: [P(), C("wait", `Waits for ${mine ? "your" : `${who}'s`} yes`), R(), PR()],
        whyHere: `Assigned to ${to}, and ${their} ${short} is online.`,
        progress: null,
      };
    }
    case "planning":
      return {
        ...base,
        pill: { label: "Planning", tone: "queued" },
        here: cloud("Planning in CoderHelm"),
        outcome: { tone: "queued", headline: "CoderHelm is writing the plan", why: `${Mac} starts as soon as the plan is ready, usually within 2 minutes.`, who: nothing, actions: [{ id: "read_plan", label: "Read the plan so far" }], extras: [] },
        stages: [P("now", "Reading the code"), C("next", "Starts when the plan is ready"), R(), PR()],
        whyHere: `Assigned to ${to}, and ${their} ${short} is online.`,
        progress: null,
        side: { ...base.side, gains: true },
      };
    case "offered":
      return {
        ...base,
        pill: { label: "Starting", tone: "queued" },
        here: local,
        outcome: { tone: "queued", headline: `Waiting for ${mac} to pick it up`, why: "The plan is ready and sent to the runner. It usually starts within a few seconds.", who: `Sent ${ago(d.updated_at)}`, actions: [{ id: "cloud", label: "Run in cloud instead" }], extras: [] },
        stages: [P(), C("next", "Sent to the runner"), R(), PR()],
        whyHere: `Assigned to ${to}, and ${their} ${short} is online.`,
        progress: null,
        side: { ...base.side, gains: true },
      };
    case "waiting_machine": {
      const reason = d.wait_reason || "asleep or off";
      const timed = !!d.cloud_at;
      return {
        ...base,
        pill: { label: "Waiting", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: `Waiting for ${mac}: ${reason}`,
          why: timed
            ? `${reason === "asleep or off" && d.offline_since ? `Offline since ${clock(d.offline_since)}. ` : ""}If it isn't back by ${cloudAt}, CoderHelm's cloud runs this.`
            : `It runs as soon as ${the} can take it. Nothing moves to the cloud on its own; run it in the cloud now${mine ? " or pick another machine" : ""}.`,
          who: timed ? `Cloud in ${cloudIn} min` : `Waiting for ${mac}`,
          actions: [{ id: "cloud", label: "Run in the cloud now", primary: true, icon: "cloud" }, ...(mine ? [{ id: "pick_machine" as const, label: "Pick another machine", icon: "laptop" as const }] : [])],
          extras: timed ? [countdown()] : [],
        },
        stages: [P(), C("wait", `Waiting for ${the}`), R(), PR()],
        whyHere: `Assigned to ${to}. ${cap(their)} ${short} was last seen ${d.heard_at ?? d.offline_since ? `at ${clock((d.heard_at ?? d.offline_since)!)}` : "a while ago"}.`,
        progress: null,
        side: { ...base.side, machine: "offline", why: timed ? `Assigned to ${to}. ${cap(their)} ${short} was offline, so it waits ${n} min first.` : `Assigned to ${to}. It waits for ${mac}.` },
      };
    }
    case "queued":
      return {
        ...base,
        pill: { label: "Queued", tone: "queued" },
        here: local,
        outcome: {
          tone: "queued", headline: `Next on ${mac}, after ${d.ahead?.ticket ?? "the run before it"}`,
          why: `${The} runs one ticket at a time, and ${d.ahead?.ticket ?? "the run before it"} has about ${d.ahead?.minutes_left ?? 5} minutes left.`,
          who: nothing, actions: [{ id: "cloud", label: "Run in cloud now", primary: true }, ...(mine ? [{ id: "two_at_once" as const, label: "Run two at once" }] : [])], extras: [{ kind: "queue" }],
        },
        stages: [P(), C("wait", "Second in line"), R(), PR()],
        whyHere: `Assigned to ${to}, and ${their} ${short} is online but busy.`,
        progress: null,
        side: { ...base.side, machine: "busy" },
      };
    case "running": {
      const extras: Extra[] = mine ? [{ kind: "note", text: TAKE_OVER_LINE }] : [];
      if (d.own_checkout && mine) extras.push({ kind: "own_changes", path: d.own_checkout.path, uncommitted: d.own_checkout.uncommitted });
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: local,
        outcome: { tone: "live", headline: `Running on ${mac}`, why: `Claude Code works in ${d.project?.copy === "your_clone" && d.project.clone ? `a separate copy of ${d.project.clone}` : `its own copy of ${d.repo}`}, on ${plan}.`, who: nothing, actions: mine ? [{ id: "take_over", label: "Continue in Claude yourself", icon: "laptop" }, { id: "cloud", label: "Send to cloud", icon: "cloud" }] : [{ id: "cloud", label: "Send to cloud", icon: "cloud" }], extras },
        stages: [P(), C("now", at), R(), PR()],
        progress: prog("live", updated(mac)),
        side: { ...base.side, gains: true },
      };
    }
    case "stalled":
      return {
        ...base,
        pill: { label: "No updates", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: `${Mac} stopped reporting`,
          why: `Last heard at ${d.heard_at ? clock(d.heard_at) : "a while ago"}, maybe asleep. If nothing arrives by ${cloudAt}, the cloud carries on from the last commit.`,
          who: `Cloud in ${cloudIn} min`, actions: [{ id: "cloud", label: "Send to cloud now", primary: true }, ...(mine ? [{ id: "wait" as const, label: "Keep waiting" }] : [])], extras: [],
        },
        stages: [P(), C("wait", of ? `Quiet since task ${task}` : "Quiet"), R(), PR()],
        progress: prog("paused", { kind: "stalled", text: `No update for ${d.updated_at ? agoMin(d.updated_at) : 0} min` }),
        side: { ...base.side, machine: "asleep" },
      };
    case "needs_answer":
      return {
        ...base,
        pill: { label: "Needs you", tone: "waiting" },
        here: local,
        outcome: { tone: "waiting", headline: mine ? "Claude has a question for you" : `Claude has a question for ${who}`, why: `It stopped${of ? ` at task ${task} of ${of}` : ""} and waits for ${mine ? "your" : "an"} answer. ${The} stays ready.`, who: d.question ? `Asked ${ago(d.question.asked_at)}` : undefined, actions: [], extras: [{ kind: "question" }] },
        stages: [P(), C("wait", `Waiting on ${to}`), R(), PR()],
        progress: prog("paused", { kind: "static", text: `Updated ${ago(d.updated_at)} from ${mac}` }),
      };
    case "asleep":
      return {
        ...base,
        pill: { label: "Waiting", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: `${Mac} went to sleep`,
          why: `Work is saved${d.tasks_done ? ` up to task ${d.tasks_done}` : ""}. If ${the} isn't back by ${cloudAt}, the cloud carries on from there and the copy on ${the} is deleted. A restart doesn't pick it back up.`,
          who: `Cloud at ${cloudAt}`, actions: [{ id: "cloud", label: "Send to cloud now", primary: true }, ...(mine ? [{ id: "wait" as const, label: "Keep waiting" }] : [])], extras: [countdown()],
        },
        stages: [P(), C("wait", `Asleep since ${d.heard_at ? clock(d.heard_at) : "a while"}`), R(), PR()],
        progress: prog("paused", { kind: "stalled", text: `No update for ${d.updated_at ? agoMin(d.updated_at) : 0} min` }),
        side: { ...base.side, machine: "asleep" },
      };
    case "moved_to_cloud": {
      const files = !endShort(d.end_code) && !!d.after_choice;
      const left = files ? "of the choice about its files" : endShort(d.end_code);
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: `Moved to CoderHelm's cloud at ${d.moved_at ? clock(d.moved_at) : ""}`.trim(), why: endWhy(d.end_code, mac, Mac) ?? (files ? "The machine's work was finished, and the run went to the cloud after the choice about the files the plan didn't name." : undefined) ?? `${Mac} stopped reporting for ${n} minutes, so the cloud picked up from ${d.tasks_done ? `task ${d.tasks_done}'s commit` : "the last commit"} and the copy on ${the} was deleted. Nothing was lost.`, who: nothing, actions: canHaveIt ? [{ id: "local", label: `Move to my ${kind}`, icon: "laptop" }] : [], extras: [] },
        stages: [P(), C("now", of ? `Tasks ${list(d, "local")} on ${the}, the rest in the cloud` : "The rest in the cloud", both), R(), PR()],
        whyHere: left ? `Assigned to ${to}. It left ${their} ${short} because ${left}.` : `Assigned to ${to}. ${cap(their)} ${short} was asleep for ${n} minutes.`,
        progress: { ...prog("live", updated("CoderHelm cloud"), false) },
        side: left ? { ...base.side, why: `Assigned to ${to}. It moved because ${left}.` } : { ...base.side, machine: "asleep", why: `Assigned to ${to}. ${cap(their)} ${short} slept for ${n} minutes, so it moved.` },
      };
    }
    case "woke_after_move":
      return {
        ...base,
        pill: { label: "PR open", tone: "merged" },
        here: null,
        outcome: { tone: "merged", headline: `${Mac} stopped; the cloud finished this`, why: `It woke at ${d.woke_at ? clock(d.woke_at) : ""}, saw the run had moved, and deleted its copy. ${mine ? "Your own" : `${who}'s own`} files were never touched.`, who: nothing, actions: [{ id: "open_pr", label: "Open pull request", primary: true }, { id: "see_review", label: "See the review" }], extras: [] },
        stages: [P(), C("done", of ? `Tasks ${list(d, "local")} on ${the}, ${list(d, "cloud")} in the cloud` : "", both), R("done", recheck(d)), PR("done", prBy)],
        whyHere: `Assigned to ${to}. ${cap(their)} ${short} was asleep for ${n} minutes.`,
        progress: null,
      };
    case "cloud_to_local":
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: {
          tone: "live", headline: "Running in CoderHelm's cloud", why: d.sent_to_cloud ? `This run was sent to the cloud.${canHaveIt ? ` ${Mac} is online, so you can move the run there.` : ""}` : `${Mac} was offline when the ticket came in. It's back now${canHaveIt ? ", so you can move the run there" : ""}.`, who: nothing,
          actions: canHaveIt ? [{ id: "local", label: `Move to my ${kind}`, primary: true, icon: "laptop" }, { id: "pause", label: `Pause my ${kind}`, icon: "pause" }] : [],
          extras: canHaveIt ? [{ kind: "note", text: `${Mac} picks up from the last commit${at ? `, ${at.toLowerCase()}` : ""}, and the cloud stops.` }] : [],
        },
        stages: [P(), C("now", at, [cloud()]), R(), PR()],
        whyHere: d.sent_to_cloud ? `Assigned to ${to}, and sent to the cloud by choice.` : `Assigned to ${to}. ${cap(their)} ${short} was offline for ${n} minutes.`,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, where: !d.sent_to_cloud, why: `${cap(their)} ${short} was offline when the ticket came in.` },
      };
    case "assigned_elsewhere": {
      // Someone else gave it: CoderHelm's cloud runs it until the assignee
      // says yes. The assignee reads "you" and gets their Accept here.
      const by = d.assigned_by || "someone else";
      const you = d.viewer_is_assignee;
      const line = you
        ? `Assigned by ${by}, so it runs in CoderHelm's cloud until you accept.`
        : `Assigned by ${by}, so it runs in CoderHelm's cloud until ${who} accepts.`;
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: {
          tone: "live", headline: "Running in CoderHelm's cloud", why: line, who: you ? `Accept to run it on ${mac}` : nothing,
          actions: you
            ? [{ id: "accept", label: `Accept and run on my ${kind}`, primary: true, icon: "laptop" }]
            : [],
          extras: [{ kind: "note", text: you ? `Nothing runs on ${mac} until you accept. Your machine settings still decide where and when.` : `Nothing runs on ${who}'s ${short} until ${who} accepts.` }],
        },
        stages: [P(), C("now", at, [cloud()]), R(), PR("next", "Opened by CoderHelm's app")],
        whyHere: line,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, where: true, reach: false, held_in_cloud: true, why: line },
      };
    }
    case "blocked_command": {
      const b = d.blocked?.[d.blocked.length - 1];
      return {
        ...base,
        pill: { label: "Stopped", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: "Claude needed a command that isn't allowed here",
          why: `${b?.why ?? `It tried ${b?.kind ?? "a blocked action"}`}, so it was blocked and the run stopped${atTask}.`,
          who: b ? `Stopped ${ago(b.at)}` : undefined,
          actions: [{ id: "cloud", label: "Run in cloud instead", primary: true, icon: "cloud" }, ...(mine ? [{ id: "settings" as const, label: "Retry with it allowed in settings" }] : [])], extras: [{ kind: "blocked" }],
        },
        stages: [P(), C("stop", `Stopped${atTask}`), R(), PR()],
        progress: prog("fail", { kind: "static", text: `Last update ${ago(d.updated_at)}` }),
      };
    }
    case "missing_toolchain":
      return {
        ...base,
        pill: { label: "Not started", tone: "danger" },
        here: local,
        outcome: {
          tone: "danger", headline: `${Mac} is missing ${d.toolchain?.tool ?? "a tool"}`,
          why: `${d.repo} builds with ${d.toolchain?.need ?? d.toolchain?.tool ?? "it"}, so the runner didn't start. Install it, or let the cloud run it.`,
          who: "Nothing has run", actions: [{ id: "cloud", label: "Run in cloud now", primary: true }, ...(mine ? [{ id: "retry" as const, label: `Try my ${kind} again` }] : [])],
          extras: d.toolchain && mine ? [{ kind: "fix_line", label: `Fix it with one line on ${the}`, command: d.toolchain.fix }] : [],
        },
        stages: [P(), C("fail", `Missing ${d.toolchain?.tool ?? "a tool"}`), R(), PR()],
        progress: null,
      };
    case "runner_too_old":
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: {
          tone: "live", headline: `Running in the cloud: ${mine ? "your" : `${who}'s`} runner is out of date`,
          why: `${Mac} has runner ${d.runner?.version ?? "an old version"} and your team needs ${d.runner?.min_version ?? "a newer one"} or newer, so the cloud took it.`,
          who: nothing, actions: [{ id: "check_again", label: "Check again" }],
          extras: d.runner && mine ? [{ kind: "fix_line", label: "Update the runner for your next ticket", command: d.runner.fix }] : [],
        },
        stages: [P(), C("now", at, [cloud()]), R(), PR()],
        whyHere: `Assigned to ${to}. ${cap(their)} runner is older than the team allows.`,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, machine: "old", why: `${cap(their)} runner is below the team's lowest version.` },
      };
    case "claude_signed_out":
      return {
        ...base,
        pill: { label: "Waiting", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: `Claude Code is signed out on ${mac}`, why: mine ? "The runner can't start Claude without your sign in. Sign in and it starts by itself." : `It starts by itself once ${who} signs in there.`,
          who: `Cloud in ${cloudIn} min`, actions: [{ id: "cloud", label: "Run in cloud now", primary: true }],
          extras: mine ? [{ kind: "fix_line", label: `Run this on ${the} and sign in`, command: "coderhelm claude-login" }] : [],
        },
        stages: [P(), C("wait", "Needs a sign in"), R(), PR()],
        whyHere: `Assigned to ${to}, and ${their} ${short} is online.`,
        progress: null,
      };
    case "repo_not_allowed":
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: `Running in the cloud: ${d.repo} stays off laptops`, why: `Your team runs ${d.repo} only in CoderHelm's cloud, so this ticket went there.`, who: nothing, actions: [{ id: "team_rule", label: "See the team's rule" }], extras: [] },
        stages: [P(), C("now", at, [cloud()]), R(), PR()],
        whyHere: `Assigned to ${to}. The team keeps ${d.repo} on the cloud.`,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, why: `Team rule: ${d.repo} runs only in the cloud.` },
      };
    case "device_removed":
      return {
        ...base,
        pill: { label: "Stopped", tone: "danger" },
        here: null,
        outcome: {
          tone: "danger", headline: `${Mac} was removed from the team`,
          why: `${d.removed?.by ?? "An admin"} removed it at ${d.removed ? clock(d.removed.at) : ""}. The runner stopped and deleted its copy; ${d.commits ? `the ${d.commits} commit${d.commits === 1 ? "" : "s"} it sent ${d.commits === 1 ? "is" : "are"} kept` : "it had sent no commits"}.`,
          who: `Stopped${atTask}`, actions: [{ id: "cloud", label: "Carry on in the cloud", primary: true }, { id: "close", label: "Close run" }], extras: [],
        },
        stages: [P(), C("stop", `Stopped${atTask}`), R(), PR()],
        progress: prog("fail", { kind: "static", text: `Last update ${ago(d.updated_at)}` }, false),
        side: { ...base.side, machine: "removed" },
      };
    case "team_paused":
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: "Local runs are paused for the team", why: `${d.team_paused?.by ?? "An admin"} paused them at ${d.team_paused ? clock(d.team_paused.at) : ""}, so this run moved to the cloud${of ? ` from task ${task}` : ""}.`, who: nothing, actions: [], extras: [] },
        stages: [P(), C("now", of ? `Tasks ${list(d, "local")} on ${the}, the rest in the cloud` : "The rest in the cloud", both), R(), PR()],
        whyHere: `Assigned to ${to}. Local runs are paused for the team.`,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, machine: "paused", why: "Local runs are paused for the whole team." },
      };
    case "plan_limit":
      return {
        ...base,
        pill: { label: "Paused", tone: "waiting", icon: "pause" },
        here: local,
        outcome: {
          tone: "waiting", headline: `${cap(plan)} hit its limit`,
          why: `Claude stopped${of ? ` at task ${task} of ${of}` : ""}. The plan resets at ${d.limit ? clock(d.limit.resets_at) : "its next reset"}, and the work so far is saved.`,
          who: d.limit ? `Since ${clock(d.limit.since)}` : undefined,
          actions: [{ id: "cloud", label: "Run in cloud now", primary: true }, ...(mine ? [{ id: "wait" as const, label: `Wait for ${d.limit ? clock(d.limit.resets_at) : "the reset"}` }] : [])],
          extras: d.limit?.est_tokens ? [{ kind: "note", text: `The cloud uses the team's token budget, about ${tokensShort(d.limit.est_tokens)} tokens for what's left.` }] : d.limit ? [{ kind: "note", text: "The cloud uses the team's token budget for what's left." }] : [],
        },
        stages: [P(), C("wait", `Plan limit until ${d.limit ? clock(d.limit.resets_at) : "the reset"}`), R(), PR()],
        progress: prog("paused", { kind: "static", text: `Last update ${ago(d.updated_at)}` }),
      };
    case "recheck_failed":
      return {
        ...base,
        pill: { label: "Checks failed", tone: "danger" },
        here: d.check_place === "local" ? local : cloud("Checking in CoderHelm"),
        outcome: {
          tone: "danger", headline: d.check_place === "local" ? "The check failed" : "Tests failed on CoderHelm",
          why: `They passed on ${mac}, but ${failedWords(d)} in a clean copy, so nothing was pushed.`,
          who: "Nothing is on GitHub yet", actions: fixChoices, extras: d.checks?.length ? [{ kind: "compare" }] : [],
        },
        stages: [P(), C("done", `${ofAll}checks passed there`), R("fail", d.recheck ? recheck(d) : `${cap(failedWords(d))} in a clean copy`), PR("next", "Waits for the check")],
        progress: null,
      };
    case "followup_asleep":
    case "followup_busy": {
      const p = d.follow?.pending;
      const asked = p?.kind ?? "review_fix";
      const what = p?.what || followWhat(asked);
      const came = `${cap(what)} came in${p?.asked_at ? ` at ${clock(p.asked_at)}` : ""}.`;
      const act = !!d.follow?.can_act;
      const round = `${followKind(asked)} round ${p?.round ?? 1}`;
      const doneCode = C("done", `Done on ${mac}`);
      const prDone = PR("done", d.pr ? `#${d.pr.number}, ${author}` : cap(author));
      const off = d.follow ? offWords(d.follow) : `wait ${n} minutes, then the cloud`;
      if (d.state === "followup_busy") {
        const after = p?.after_ticket || "the run before it";
        return {
          ...base,
          pill: { label: "Queued", tone: "queued" },
          here: local,
          outcome: {
            tone: "queued", headline: `Next on ${mac}, after ${after}`,
            why: `${came} ${The} is busy with ${after}.${p?.cloud_at ? ` If it is still busy at ${clock(p.cloud_at)}, the cloud runs this.` : ""}`,
            who: `${p?.ahead ?? 1} ahead`,
            actions: act ? [{ id: "follow_cloud", label: "Run in cloud now", icon: "cloud" }, { id: "follow_after", label: `Run after ${after}` }] : [],
            extras: [],
          },
          stages: [P(), doneCode, R("wait", `${round} queued`), prDone],
          whyHere: `This run started on ${mac}. It has one slot, and ${after} holds it.`,
          progress: null,
          side: { ...base.side, where: false, machine: "busy", why: `${cap(their)} ${short} is busy with ${after}.` },
        };
      }
      const left = p?.cloud_at ? Math.max(0, Math.round((Date.parse(p.cloud_at) - NOW()) / 60000)) : null;
      const total = d.follow?.if_off === "wait_then_cloud" ? d.follow.if_off_minutes : n;
      return {
        ...base,
        pill: { label: "Waiting", tone: "waiting" },
        here: local,
        outcome: {
          tone: "waiting", headline: `${followHeadline(asked)} waiting for ${mac}`,
          why: `${came} ${The} is asleep. ${p?.cloud_at ? `If it doesn't wake by ${clock(p.cloud_at)}, the cloud ${asked === "ci_fix" ? "fixes it" : "fixes them"}.` : `It waits for ${the}, at most ${d.follow?.max_hold_hours ?? 16} hours.`}`,
          who: left !== null ? `Cloud in ${left} min` : "Waits for it",
          actions: act ? [{ id: "follow_cloud", label: "Run in cloud now", primary: true, icon: "cloud" }, { id: "follow_wait", label: `Wait for ${mine ? `my ${kind}` : the}`, icon: "laptop" }] : [],
          extras: left !== null && total > 0 ? [{ kind: "countdown", waited: Math.max(0, total - left), of: total }] : [],
        },
        stages: [P(), doneCode, R("wait", `${round} waits`), prDone],
        whyHere: `This run started on ${mac}. ${mine ? "Your" : cap(possessive(who))} choice when it's off: ${off}.`,
        progress: null,
        side: { ...base.side, where: false, machine: "asleep", why: `${cap(their)} ${short} is asleep.` },
      };
    }
    case "review_fixes": {
      const f = d.fix_round;
      const findings = f?.items.length ?? 0;
      return {
        ...base,
        pill: { label: "Fixing", tone: "live" },
        here: local,
        outcome: { tone: "live", headline: `Fixing ${findings} review finding${findings === 1 ? "" : "s"} on ${mac}`, why: `CoderHelm's reviewer asked for changes on ${pr}. Claude fixes them in the same copy.`, who: nothing, actions: [{ id: "cloud", label: "Send to cloud", icon: "cloud" }], extras: [] },
        stages: [P(), C("now", `Fix round ${f?.n ?? 1}`), R("next", "Again after the fixes"), PR("done", prBy)],
        whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
        progress: { ...prog("live", { kind: "live", text: `Updated ${ago(d.updated_at)}` }, true, `Fix round ${f?.n ?? 1}`), fixes: true, right: fixTokens(d) ? `${minutesShort(fixMinutes(d))} · ${tokensShort(fixTokens(d))} tokens on ${plan}` : minutesShort(fixMinutes(d)) },
      };
    }
    case "ci_fix":
      if (d.fix_place === "local") {
        return {
          ...base,
          pill: { label: "Fixing", tone: "live" },
          here: local,
          outcome: { tone: "live", headline: `Fixing a failed CI check on ${mac}`, why: `A check failed on ${pr}. Claude fixes it in the same copy, and CoderHelm checks it again.`, who: nothing, actions: [{ id: "cloud", label: "Send to cloud", icon: "cloud" }], extras: [] },
          stages: [P(), C("now", `Fix round ${d.fix_round?.n ?? 1}`), R("next", "Again after the fix"), PR("done", prBy)],
          whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
          progress: { ...prog("live", { kind: "live", text: `Updated ${ago(d.updated_at)}` }, true, "CI fix"), fixes: true },
        };
      }
      return {
        ...base,
        pill: { label: "Fixing", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: "Fixing a failed CI check in the cloud", why: `${d.fix_round?.items[0]?.title.split(":")[0] ?? "A check"} failed on ${pr} and ${mac} is offline, so the cloud is fixing it.`, who: nothing, actions: canHaveIt ? [{ id: "local", label: `Move to my ${kind}`, icon: "laptop" }] : [], extras: [] },
        stages: [P(), C("done", `Done on ${mac}`), R("now", "CI fix in the cloud", [cloud()]), PR("done", prBy)],
        whyHere: `${Mac} is offline, so fixes go to the cloud.`,
        progress: { ...prog("live", updated("CoderHelm cloud"), false, "CI fix"), fixes: true, right: `${minutesShort(fixMinutes(d))} · ${tokensShort(fixTokens(d))} tokens in CoderHelm's cloud` },
        side: { ...base.side, machine: "offline", why: `${cap(their)} ${short} is offline, so this fix runs in the cloud.` },
      };
    case "ci_reproducing": {
      const r = d.repro;
      const n = d.fix_round?.n ?? 1;
      return {
        ...base,
        pill: { label: "Fixing", tone: "live" },
        here: local,
        outcome: {
          tone: "live", headline: `Reproducing the failed check on ${mac}`,
          why: `${r?.check || "A check"} failed on ${pr}. The runner runs the failing tests the way the job does, then Claude fixes what fails.`,
          who: nothing, actions: [{ id: "cloud", label: "Send to cloud", icon: "cloud" }], extras: [],
        },
        stages: [P(), C("now", `CI fix round ${n}`), R("next", "CoderHelm's CI decides", [cloud("CoderHelm")]), PR("done", prBy)],
        whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
        progress: { ...prog("live", { kind: "live", text: `Updated ${ago(d.updated_at)} from ${mac}` }, true, `CI fix round ${n}`), fixes: true, repro: true, right: fixTokens(d) ? `${minutesShort(fixMinutes(d))} · ${tokensShort(fixTokens(d))} tokens on ${plan}` : minutesShort(fixMinutes(d)) },
      };
    }
    case "ci_checking": {
      const latest = reproItemOf(d.evidence?.[0]);
      const n = d.evidence?.[0]?.round ?? d.fix_round?.n ?? 1;
      const reproduced = latest?.item.verdict === "reproduced_then_passed";
      return {
        ...base,
        pill: { label: "Checking", tone: "live" },
        here: cloud("CI in CoderHelm"),
        outcome: {
          tone: "live", headline: `Fixed on ${mac}. CoderHelm's CI is checking it`,
          why: reproduced
            ? `The test that failed in CI failed on ${the} too, then passed after the fix. CI on the pull request decides.`
            : `The fix is pushed. What ${the} saw is below, as a note. CI on the pull request decides.`,
          who: nothing, actions: d.pr ? [{ id: "see_commit", label: "See the commit" }] : [], extras: [],
        },
        stages: [P(), C("done", `CI fix round ${n}`), R("now", `CI running on ${pr}`, [cloud("CoderHelm")]), PR("done", prBy)],
        whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
        progress: null,
      };
    }
    case "ci_from_log": {
      const n = d.fix_round?.n ?? 1;
      return {
        ...base,
        pill: { label: "Fixing", tone: "live" },
        here: local,
        outcome: {
          tone: "live", headline: "This check can't run on a laptop, so Claude works from the log",
          why: d.repro ? cannotWords(d.repro) : "The check needs what never reaches a laptop.",
          who: nothing, actions: [{ id: "cloud", label: "Send to cloud", icon: "cloud" }], extras: [],
        },
        stages: [P(), C("now", `CI fix round ${n}`), R("next", "CoderHelm's CI decides", [cloud("CoderHelm")]), PR("done", prBy)],
        whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
        progress: null,
      };
    }
    case "ci_differs": {
      const df = d.differs;
      const test = df?.test || "The test";
      return {
        ...base,
        pill: { label: "Checks failed", tone: "danger" },
        here: null,
        outcome: {
          tone: "danger", headline: `Passed on ${mac}, failed in CI`,
          why: `${test} fails in CI after the fix. The likeliest difference is ${df?.likeliest ?? "something in the environment"}.`,
          who: "CI decides",
          actions: fixChoices,
          extras: df ? [{ kind: "differs" }] : [],
        },
        stages: [P(), C("done", `CI fix round ${df?.round ?? 1}`), R("fail", `${df?.ci_failed ?? 1} test still fails`, [cloud("CoderHelm")]), PR("done", prBy)],
        whyHere: `${mine ? "You are" : `${who} is`} still the assignee, and ${their} ${short} is online.`,
        progress: null,
      };
    }
    case "conflict":
      return {
        ...base,
        stats: [["Time", `${minutesShort(d.minutes)} of work`]],
        pill: { label: "Conflict", tone: "waiting" },
        here: null,
        outcome: {
          tone: "waiting", headline: `${pr} conflicts with main`,
          why: `${d.conflict?.by_ticket ?? "Another change"} changed ${d.conflict?.file ?? "the same file"} on main ${d.conflict ? ago(d.conflict.since) : ""}. CoderHelm can update the branch for you.`.replace("  ", " "),
          who: d.conflict ? `Since ${ago(d.conflict.since)}` : undefined,
          actions: fixChoices, extras: [],
        },
        stages: [P(), C("done", `Done on ${mac}`), R("done", recheck(d)), PR("wait", `${pr} can't merge yet`)],
        whyHere: `${mine ? "You are" : `${who} is`} the assignee, and ${their} ${short} is online.`,
        progress: null,
      };
    case "finished":
      return {
        ...base,
        pill: { label: "PR open", tone: "merged" },
        here: null,
        outcome: {
          tone: "success", headline: `PR ${pr} opened`, why: `Written on ${mac} and checked ${d.check_place === "local" ? "there" : "on CoderHelm"}. ${cap(author)}; the reviewer and merge watch carry on.`, verified: true,
          actions: [{ id: "open_pr", label: "Open pull request", primary: true }, { id: "see_review", label: "See the review" }], extras: [{ kind: "rate" }],
        },
        stages: [P(), C("done", `${minutesShort(d.minutes)} on ${plan}`), R("done", recheck(d)), PR("done", prBy)],
        progress: null,
      };
    case "closed_unmerged":
      return {
        ...base,
        stats: [["Time", `${minutesShort(d.minutes)} of work`]],
        pill: { label: "Closed", tone: "muted", icon: "x" },
        here: null,
        outcome: {
          tone: "neutral", headline: `${pr} was closed without merging`,
          why: `${d.closed?.by ?? "Someone"} closed it at ${d.closed ? clock(d.closed.at) : ""}${d.closed?.reason ? `: “${d.closed.reason}”` : "."}`,
          who: "Nothing was merged", actions: [{ id: "new_run", label: "Start a new run" }, { id: "tell_why", label: "Tell CoderHelm why" }], extras: [],
        },
        stages: [P(), C("done", `${minutesShort(d.minutes)} on ${plan}`), R("done", recheck(d)), PR("stop", `Closed by ${d.closed?.by ?? "someone"}`)],
        progress: null,
      };
    case "reverted":
      return {
        ...base,
        stats: [["Time", `${minutesShort(d.minutes)} of work`]],
        pill: { label: "Reverted", tone: "attention" },
        here: null,
        outcome: {
          tone: "attention", headline: `${pr} was merged, then reverted`,
          why: `${d.reverted?.by ?? "Someone"} reverted it in #${d.reverted?.pr ?? ""} because ${d.reverted?.reason ?? "it broke something"}.`,
          who: "Learning counts this as a miss", actions: [{ id: "new_run", label: "Start a fix run", primary: true }, { id: "read_revert", label: "Read the revert" }], extras: [],
        },
        stages: [P(), C("done", `${minutesShort(d.minutes)} on ${plan}`), R("done", recheck(d)), PR("stop", "Merged, then reverted")],
        progress: null,
      };
    case "planning_here":
      return {
        ...base,
        pill: { label: "Planning", tone: "live" },
        here: local,
        outcome: d.tasks_done >= of ? {
          tone: "live", headline: "CoderHelm checks the plan",
          why: `${Mac} wrote it on ${plan}. CoderHelm checks it like any plan, then the code starts.`,
          who: nothing, actions: [], extras: [],
        } : {
          tone: "live", headline: `Planning on ${mac}`,
          why: `Claude Code reads the code read-only on ${plan}. The plan comes back to CoderHelm, which checks it like any plan, then the code starts.`,
          who: nothing, actions: [], extras: [],
        },
        stages: [{ name: "Plan", places: [local], state: "now", sub: d.tasks_done >= of ? "Checking it" : at }, C("next", "Starts when the plan is ready"), R(), PR()],
        progress: prog("live", updated(mac), true, "Planning"),
        side: { ...base.side, gains: true },
      };
    case "plan_waiting":
      return {
        ...base,
        pill: { label: "Waiting", tone: "queued" },
        here: local,
        outcome: {
          tone: "queued", headline: `Waiting for ${mac} to plan`,
          why: `If it doesn't start within 2 minutes, CoderHelm plans in its cloud and the run says why.`,
          who: nothing, actions: [], extras: [],
        },
        stages: [{ name: "Plan", places: [local], state: "wait", sub: `Waiting for ${the}` }, C("next", "Starts when the plan is ready"), R(), PR()],
        progress: null,
        side: { ...base.side, gains: true },
      };
    case "interrupted":
      return {
        ...base,
        pill: { label: "Interrupted", tone: "queued" },
        here: local,
        outcome: {
          tone: "waiting", headline: d.viewer_is_assignee ? "You interrupted this" : `${who} interrupted this`,
          why: `Claude stopped where it was on ${mac}. Its work and the conversation are kept, and it goes on when ${d.viewer_is_assignee ? "you say" : `${who} says`} so. A message to the run sends it on too.`,
          who: `Waiting for ${d.viewer_is_assignee ? "you" : who}`,
          actions: [],
          extras: d.viewer_is_assignee ? [{ kind: "note", text: `In a terminal on the ${short}: coderhelm continue ${d.ticket}` }] : [],
        },
        stages: [P(), C("wait", at ? `${at}, interrupted` : "Interrupted"), R(), PR()],
        progress: prog("paused", { kind: "static", text: `Updated ${ago(d.updated_at)} from ${mac}` }),
      };
    case "taken_over":
      return {
        ...base,
        // Their own Claude Code has it now, with what they let it reach.
        side: { ...base.side, reach: false },
        pill: { label: "With you", tone: "muted" },
        here: null,
        outcome: {
          tone: "waiting", headline: d.viewer_is_assignee ? "You took this over" : `${who} took this over`,
          why: `Its copy stays on ${mac} with the work so far, and Claude's conversation when ${mine ? "your" : "the"} team keeps them. CoderHelm writes nothing for it until it's given back, then goes on from ${their} changes.`,
          who: `With ${to}`,
          actions: d.viewer_is_assignee ? [{ id: "give_back", label: "Give it back", primary: true }] : [],
          extras: d.viewer_is_assignee ? [{ kind: "note", text: `In a terminal on ${the}: coderhelm giveback ${d.ticket}` }] : [],
        },
        stages: [P(), C("wait", `Paused while it's with ${to}`), R(), PR()],
        progress: null,
      };
    case "reassigned": {
      const next = d.reassigned?.to ?? "someone else";
      const toFirst = next.split(" ")[0];
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: local,
        outcome: { tone: "live", headline: `Reassigned to ${next} while running`, why: `It finishes on ${mac} so no work is lost. Fix rounds after the pull request go where ${toFirst}'s settings say.`, who: nothing, actions: [{ id: "hand_over", label: `Hand to ${toFirst} now` }], extras: [] },
        stages: [P(), C("now", at), R(), PR("next", `${toFirst} is the author`)],
        whyHere: `Was assigned to ${to} when it started. ${next} is the assignee since ${d.reassigned ? clock(d.reassigned.at) : "then"}.`,
        progress: prog("live", { kind: "live", text: `Updated ${ago(d.updated_at)}` }),
      };
    }
    case "uploading":
      return {
        ...base,
        pill: { label: "Sending", tone: "live" },
        here: cloud("Sending to CoderHelm"),
        outcome: { tone: "live", headline: "Sending the work to CoderHelm", why: `${Mac} finished ${of ? `all ${of} tasks` : "the work"}. CoderHelm checks the change before anything reaches GitHub.`, who: nothing, actions: [], extras: [] },
        stages: [P(), C("done", `${ofAll}on ${plan}`), R("next", "Starts when the upload lands"), PR()],
        progress: null,
      };
    case "checking":
      // Checked on the machine (the server's trust tag): what is left is the cloud's part, the pull request.
      if (d.check_place === "local")
        return {
          ...base,
          pill: { label: "Opening PR", tone: "live" },
          here: cloud("Opening the PR in CoderHelm"),
          outcome: { tone: "live", headline: "Opening the pull request", why: `${Mac} checked the change in a fresh copy. CoderHelm scans it and opens the pull request, and your CI decides.`, who: nothing, actions: [], extras: [] },
          stages: [P(), C("done", `${ofAll}on ${plan}`), R("done", "Checked in a fresh copy"), PR("now", "Scanning, then opening it")],
          progress: null,
        };
      return {
        ...base,
        pill: { label: "Checking", tone: "live" },
        here: cloud("Checking in CoderHelm"),
        outcome: { tone: "live", headline: "Checking the work on CoderHelm", why: "Running tests in CoderHelm's sandbox, in a clean copy.", who: nothing, actions: [], extras: [] },
        stages: [P(), C("done", `${ofAll}checks passed there`), R("now", "Running every check"), PR()],
        progress: null,
      };
    case "held_files":
      if (d.files_answered) return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: "The files were decided on", why: "The run goes on from there in a moment.", who: nothing, actions: [], extras: [] },
        stages: [P(), C("done", `${ofAll}on ${plan}`), R("now"), PR()],
        progress: null,
      };
      return {
        ...base,
        pill: { label: "Needs you", tone: "waiting" },
        here: cloud("Waiting in CoderHelm"),
        outcome: {
          tone: "waiting", headline: d.held && d.held.length === 1 ? "This change also edits a file the plan didn't name" : `This change also edits ${d.held?.length ?? 0} files the plan didn't name`,
          why: `Keep ${d.held?.length === 1 ? "it" : "them"} and CoderHelm checks the whole change, or drop ${d.held?.length === 1 ? "it" : "them"} and it checks the rest. Nothing is pushed until you choose.`,
          who: "Waiting for you", actions: [{ id: "keep_all", label: d.held?.length === 1 ? "Keep it" : "Keep them", primary: true }], extras: [{ kind: "held" }],
        },
        stages: [P(), C("done", `${ofAll}on ${plan}`), R("wait", "Waits for your choice"), PR()],
        progress: null,
      };
    case "refused":
      return {
        ...base,
        pill: { label: "Not accepted", tone: "danger" },
        here: null,
        outcome: {
          tone: "danger", headline: "CoderHelm didn't accept this change",
          why: d.refused?.[0]?.message ? `${d.refused[0].message} Nothing was pushed.` : "Something in the change can't go to GitHub from a run. Nothing was pushed.",
          who: "Nothing is on GitHub", actions: [{ id: "fix_cloud", label: "Fix in the cloud", primary: true, icon: "cloud" }, ...(mine ? [{ id: "fix_local" as const, label: `Fix on my ${kind}`, icon: "laptop" as const }] : [])], extras: [{ kind: "refused" }],
        },
        stages: [P(), C("done", `${ofAll}on ${plan}`), R("fail", "Refused before the checks"), PR("next", "Nothing pushed")],
        progress: null,
      };
    case "not_set_up":
      return {
        ...base,
        pill: { label: "Running", tone: "live" },
        here: cloud(),
        outcome: { tone: "live", headline: "Running in CoderHelm's cloud", why: `${mine ? "You haven't" : `${who} hasn't`} set up ${their} machine, so it runs here, as always.`, who: nothing, actions: [], extras: d.viewer_is_assignee ? [{ kind: "nudge" }] : [] },
        stages: [P(), C("now", at, [cloud()]), R(), PR()],
        whyHere: mine ? "Assigned to you, and you don't run tickets on a machine yet." : `Assigned to ${who}, who doesn't run tickets on a machine yet.`,
        progress: prog("live", updated("CoderHelm cloud"), false),
        side: { ...base.side, where: false },
      };
  }
}

/** A round's CI reproduction, if it sent one. */
function reproItemOf(r: EvidenceRound | undefined): StoredItem | undefined {
  return r?.items.filter((i) => i.item.kind === "ci_repro").pop();
}

const SERVICE_WORDS: Record<string, string> = { postgres: "Postgres", redis: "Redis", mysql: "MySQL", mariadb: "MariaDB", mongo: "MongoDB" };

/** Why a check can't run on a laptop, in one or two sentences: names only, never values. */
export function cannotWords(r: ReproBrief): string {
  const job = r.check || r.job;
  const needs: string[] = [];
  if (r.needs?.secrets?.length) needs.push("the team's deploy secrets");
  if (r.needs?.oidc) needs.push("GitHub's sign-in for the cloud account");
  if (needs.length) return `${job} needs ${needs.join(" and ")}. ${needs.length > 1 ? "Neither ever reaches" : "It never reaches"} a laptop.`;
  if (r.services?.length) {
    const svc = r.services.map((s) => SERVICE_WORDS[(s.image.split("/").pop() ?? s.image).split(/[:@]/)[0].toLowerCase()] ?? s.name);
    return `This job needs ${svc.join(" and ")}, and local services are off for this repo on this machine.`;
  }
  if (r.workflow_changed) return `This pull request changed the workflow ${job} runs in, and nobody with write access has approved it yet.`;
  return `${job} can't run here: ${r.cannot || "the job's setup isn't one a laptop can run"}.`;
}

/** The fix round's own numbers are the run's last part. */
/** The kind of a follow-up round, in a word, for "Review fix round 1". */
function followKind(kind: string): string {
  return kind === "ci_fix" ? "CI fix" : kind === "human_review" ? "@coderhelm" : kind === "review_fix" ? "Review fix" : "Follow-up";
}

/** What waits, as a headline's subject. */
function followHeadline(kind: string): string {
  return kind === "ci_fix" ? "A CI fix is" : kind === "human_review" ? "Review comments are" : kind === "review_fix" ? "Review findings are" : "A follow-up is";
}

/** What a follow-up is for when the server didn't say. */
function followWhat(kind: string): string {
  return kind === "ci_fix" ? "a CI fix" : kind === "human_review" ? "review comments" : kind === "review_fix" ? "review findings" : "a follow-up";
}

/** The person's own choice for the machine (the server's words for somebody else's), else the team's. */
function ifOffline(l: RunLocal, me: Pick<Me, "settings" | "team"> | null | undefined, machine?: string): Fallback | undefined {
  const own = l.can_choose_local && machine ? me?.settings?.machine_offline?.[machine] : undefined;
  if (own) return own;
  if (l.stays_because?.endsWith("stay on the machine")) return "wait";
  if (l.follow) return l.follow.if_off;
  if (!me) return undefined;
  return me.team.fallback_minutes == null ? "wait" : me.team.fallback_minutes === 0 ? "cloud_now" : "wait_then_cloud";
}

/** " The team's monthly limit ... is reached until ..., so the cloud can't take it before then.", while it does. */
function limitLine(d: LocalRunDetail): string {
  return d.cloud_from && d.stays_because ? ` ${cap(d.stays_because)} until ${dayAndTime(d.cloud_from)}, so the cloud can't take it before then.` : "";
}

/** The person's choice for their machine when it's off, in words. */
export function offWords(f: Pick<FollowView, "if_off" | "if_off_minutes" | "max_hold_hours">): string {
  return f.if_off === "cloud_now" ? "the cloud at once" : f.if_off === "wait" ? `wait for it, up to ${f.max_hold_hours} hours, then the cloud` : `wait ${f.if_off_minutes} minutes, then the cloud`;
}

function possessive(first: string): string {
  const p = pronoun(first);
  return p === "her" || p === "his" ? p : `${first}'s`;
}

function fixMinutes(d: LocalRunDetail): number {
  return Math.max(1, Math.round((Date.now() - Date.parse(d.events.find((e) => /fix/i.test(e.text))?.at ?? d.started_at)) / 60000)) || 1;
}

function fixTokens(d: LocalRunDetail): number {
  return d.tokens_team && d.state === "ci_fix" ? d.tokens_team : Math.round(d.tokens_local * 0.11);
}

function recheck(d: LocalRunDetail): string {
  return d.recheck ? `${d.recheck.passed} of ${d.recheck.of} passed` : "Passed";
}

function failedWords(d: LocalRunDetail): string {
  const failed = (d.checks ?? []).filter((c) => c.cloud === "failed").map((c) => c.name.toLowerCase());
  if (!failed.length) return "a check fails";
  return failed.length === 1 ? `one ${failed[0]} test fails` : `${failed.join(" and ")} fail`;
}

/** "1 and 2": the tasks done in one place. */
function list(d: LocalRunDetail, place: Place): string {
  const tw = d.task_where ?? {};
  const nums = d.tasks.map((_, i) => i + 1).filter((i) => (tw[i] ?? (i <= d.tasks_done ? "local" : "cloud")) === place && (place === "local" ? i <= d.tasks_done : true));
  if (!nums.length) return "none";
  if (nums.length === 1) return String(nums[0]);
  const contiguous = nums.every((x, i) => i === 0 || x === nums[i - 1] + 1);
  if (contiguous && nums.length > 2) return `${nums[0]} to ${nums[nums.length - 1]}`;
  return `${nums.slice(0, -1).join(", ")} and ${nums[nums.length - 1]}`;
}

/**
 * The run's people are named; a pronoun reads better in a second sentence.
 * Names don't say a pronoun, so the server may send one; "their" otherwise.
 */
let PRONOUNS: Record<string, string> = {};
export function setPronouns(p: Record<string, string>) {
  PRONOUNS = p;
}
function pronoun(first: string): string {
  return PRONOUNS[first] ?? "their";
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let NOW: () => number = () => Date.now();
/** Tests fix the clock. */
export function setNow(f: () => number) {
  NOW = f;
}

function agoMin(iso: string): number {
  return Math.max(0, Math.round((NOW() - Date.parse(iso)) / 60000));
}

/** "4 s ago", "6 min ago", "2 h ago". */
export function ago(iso?: string): string {
  if (!iso) return "just now";
  const s = Math.max(0, Math.round((NOW() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

// ── From the gateway's answer ─────────────────────────────────────────

/** What the run page already knows about the run (its RunDetail). */
export interface RunFacts {
  title: string;
  ticket: string;
  repo: string;
  status: string;
  created_at: string;
  pr?: { number: number; url: string } | null;
  /** The plan's tasks, in order. */
  tasks: string[];
  closed_by?: string | null;
  closed_at?: string | null;
  closed_reason?: string | null;
  current_pass?: string | null;
  /** Where the plan is written and how far it is (the run's `plan_where`). */
  plan_where?: { on: string; state?: string } | null;
  /** The run's own tokens: what CoderHelm's cloud used. */
  cloud_tokens?: number;
}

/**
 * Whether the plan is being written, and where. The run's `plan_where` says it
 * for a plan whose round has reported nothing yet; a round that codes is past
 * the plan whatever an older field still says.
 */
export function planningNow(f: Pick<RunFacts, "status" | "current_pass" | "plan_where">, round: { kind: string; state?: string } | undefined): "machine" | "machine_waits" | "cloud" | null {
  const live = ["running", "pending", "queued"].includes(f.status);
  if (!live || (round && round.kind !== "plan")) return null;
  const pass = f.current_pass ?? "";
  if (pass && !/^(?:triage|plan)(?::|$)/.test(pass)) return null;
  const p = f.plan_where;
  if (p?.on === "mac") return p.state === "waiting" ? "machine_waits" : p.state === "running" ? "machine" : null;
  if (round) return null;
  return p?.on === "cloud" && p.state !== "done" && !!pass ? "cloud" : null;
}

const BLOCKED_LINE: Record<string, string> = {
  network: "Network access",
  credential: "Read of a credential file",
  outside_repo: "Read or write outside the repo",
  push: "Push to GitHub",
  not_allowed: "A command not on the run's list",
  other_mcp: "Another tool server",
};

/** Words for one progress summary on the timeline, or null when it isn't worth a line. */
function eventLine(e: ProgressEvent, tasks: string[]): { text: string; tone: LocalEvent["tone"] } | null {
  switch (e.kind) {
    case "started": return { text: `Picked it up. Claude Code ${e.claude_version} started`, tone: "done" };
    case "project": return e.used.copy === "your_clone" ? { text: `Working in a separate copy of ${e.used.clone || "your copy"}${e.used.files?.length ? `, with ${e.used.files.length} local file${e.used.files.length === 1 ? "" : "s"} copied in` : ""}`, tone: "done" } : null;
    case "plan_task": {
      // A plan written on the machine reports its one step, "plan".
      if (e.task_id === "plan") return e.status === "done" ? { text: "Wrote the plan and handed it to CoderHelm", tone: "done" } : e.status === "started" ? { text: `Writing the plan${e.note ? `: ${e.note}` : ""}`, tone: "now" } : null;
      const i = taskIndex(e.task_id, tasks);
      if (!i) return e.status === "done" ? { text: `Finished: ${e.note || e.task_id}`, tone: "done" } : e.status === "started" ? { text: `Working on: ${e.note || e.task_id}`, tone: "now" } : null;
      if (e.status === "done") return { text: `Finished task ${i}${e.note ? `: ${e.note}` : ""}`, tone: "done" };
      if (e.status === "started") return { text: `Working on task ${i}: ${tasks[i - 1] ?? e.task_id}`, tone: "now" };
      if (e.status === "blocked") return { text: `Task ${i} is blocked${e.note ? `: ${e.note}` : ""}`, tone: "warn" };
      return { text: `Skipped task ${i}`, tone: "done" };
    }
    case "blocked": return { text: `Blocked ${BLOCKED_LINE[e.class]?.toLowerCase() ?? "an action"}${e.first_word ? ` (${e.first_word})` : ""}`, tone: "bad" };
    case "limit": return e.status === "rejected" ? { text: "Claude reported its plan limit and stopped", tone: "warn" } : null;
    case "stall": return { text: `No update for ${e.minutes} min`, tone: "warn" };
    case "waiting": return { text: e.questions === 1 ? "Asked a question" : `Asked ${e.questions} questions`, tone: "warn" };
    case "tests": return e.failed ? { text: `Tests: ${e.passed} passed, ${e.failed} failed`, tone: "done" } : null;
    case "services": return servicesLine(e.used);
    default: return null;
  }
}

function taskIndex(id: string, tasks: string[]): number {
  if (/^\d+$/.test(id)) return Number(id);
  const i = tasks.findIndex((t) => t === id);
  return i >= 0 ? i + 1 : 0;
}

/** The latest thing the machine is doing, in words: "Editing 3 files · Running tests: 212 passed, 2 failed". */
function activityOf(events: ProgressEvent[]): string | undefined {
  const parts: string[] = [];
  for (let i = events.length - 1; i >= 0 && parts.length < 2; i--) {
    const e = events[i];
    if (e.kind === "plan_task") break;
    if (e.kind === "editing" && !parts.some((p) => p.startsWith("Editing"))) parts.unshift(`Editing ${e.count} file${e.count === 1 ? "" : "s"}`);
    if (e.kind === "tests" && !parts.some((p) => p.startsWith("Running tests"))) parts.push(`Running tests: ${e.passed} passed${e.failed ? `, ${e.failed} failed` : ""}`);
    if (e.kind === "tool_running" && !parts.length) parts.push(`Running ${e.class === "other" ? "a command" : e.class === "test" ? "tests" : e.class}`);
  }
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * The run page's input from `GET /api/runs/{id}/local` and what the page
 * knows about the run and the person. Null when local runs don't touch this
 * run (nobody assigned, CoderHelm assigned, or off for the team, and it never
 * ran on a machine).
 */
const USED_DEFAULT: SetupUsed = { skills: [], agents: [], mcp: [], private_hosts: [], claude_md: false, auto_memory: false, toolchain_install: false, dropped: [] };

type ItemOf = { kind?: string; local_review?: LocalReview; setup_used?: Partial<SetupUsed> };

/** The newest round's local review and setup from a run's evidence (any shape the server sent; absent parts are null). */
export function ownFromLocal(l: unknown): { local_review: LocalReview | null; setup_used: SetupUsed | null } {
  const rounds = ((l as { evidence?: { round?: number; items?: { item?: ItemOf }[] }[] })?.evidence ?? []).slice();
  rounds.sort((a, b) => (b.round ?? 0) - (a.round ?? 0));
  let review: LocalReview | null = null;
  let used: SetupUsed | null = null;
  for (const r of rounds) {
    for (const it of r.items ?? []) {
      const i = it.item;
      if (!review && i?.kind === "local_review" && i.local_review) review = { ...i.local_review, findings: i.local_review.findings ?? [], fixed: i.local_review.fixed ?? [] };
      if (!used && i?.kind === "setup_used" && i.setup_used) used = { ...USED_DEFAULT, ...i.setup_used };
    }
  }
  return { local_review: review, setup_used: used };
}

/**
 * Why a round ended on the machine and moved on, from the runner's code: one
 * sentence for the run page, or null when the code has nothing to add.
 * `{mac}` is the machine's name.
 */
export function endWhy(code: string | undefined, mac: string, Mac = mac): string | null {
  switch (code) {
    case "R-CLAUDE-SIGNED-OUT": return `Claude is signed out on ${mac}, so the cloud picked up from the last commit. Run coderhelm claude-login there to bring the next run back.`;
    case "R-CLAUDE-CHANGED": return `Claude Code changed version on ${mac} during the run, so the cloud picked up from the last commit.`;
    case "R-CLAUDE-MISSING": return `Claude Code wasn't found on ${mac}, so the cloud picked up. Run coderhelm fix there.`;
    case "R-PRODUCTION-ENV": return `A setting in the run's local files on ${mac} looks like production, so the run stopped before anything ran and the cloud took it. coderhelm logs on ${mac} names it.`;
    case "R-SECRET-IN-CHANGE": return `The change held a value from ${mac}'s local files, so nothing was uploaded and the cloud took the run. The copy stays on ${mac}; coderhelm logs names the file.`;
    case "R-SANDBOX-UNAVAILABLE": return `Claude's sandbox couldn't start on ${mac}, so the cloud picked up. Run coderhelm fix there.`;
    case "R-DISK": return `${Mac} ran out of disk space for the run's copy, so the cloud picked up.`;
    case "R-RUNNER-RESTARTED": return `The CoderHelm app on ${mac} restarted during the run, so the cloud picked up from the last saved commit.`;
    case "R-STALL": return `Claude made no progress for a while on ${mac}, so the cloud picked up from the last commit.`;
    case "R-WALL-TIME": return `The run reached the team's time limit on ${mac}, so the cloud picked up from the last commit.`;
    case "R-DENIALS": return `Claude kept needing something runs aren't allowed on ${mac}, so the cloud picked up from the last commit.`;
    case "R-GIT-MOVED": return `The git folder of the run's copy on ${mac} changed during the run, so nothing was sent and the cloud picked up from the last commit.`;
    case "R-UPLOAD-FAILED": return `${Mac} couldn't upload the change, so the cloud picked up from the last commit.`;
    case "R-CLONE-403": return `${Mac} couldn't read the repository on GitHub, so the cloud took the run.`;
    default: return null;
  }
}

/** The same reasons in a few words, for "Why here" and the side panel. */
export function endShort(code: string | undefined): string | null {
  switch (code) {
    case "R-CLAUDE-SIGNED-OUT": return "Claude was signed out there";
    case "R-CLAUDE-CHANGED": return "Claude Code changed version there";
    case "R-CLAUDE-MISSING": return "Claude Code wasn't found there";
    case "R-PRODUCTION-ENV": return "a local setting there looked like production";
    case "R-SECRET-IN-CHANGE": return "the change held a value from its local files";
    case "R-SANDBOX-UNAVAILABLE": return "Claude's sandbox couldn't start there";
    case "R-DISK": return "it ran out of disk space";
    case "R-RUNNER-RESTARTED": return "the CoderHelm app there restarted";
    case "R-STALL": return "Claude made no progress for a while";
    case "R-WALL-TIME": return "it reached the team's time limit";
    case "R-DENIALS": return "Claude kept needing something runs aren't allowed";
    case "R-GIT-MOVED": return "its copy's git folder changed, so nothing was sent";
    case "R-UPLOAD-FAILED": return "the change couldn't be uploaded";
    case "R-CLONE-403": return "it couldn't read the repository on GitHub";
    default: return null;
  }
}

/** Why team work went to the cloud, from the run's route reason. */
export function teamCloudWhy(reason: string, machine: string): string | null {
  switch (reason) {
    case "team_machine_offline":
      return `${machine} was offline, so it runs in CoderHelm's cloud.`;
    case "team_machine_busy":
      return `${machine} was busy with as many runs as it takes at once, so it runs in CoderHelm's cloud.`;
    case "team_machine_paused":
      return `${machine} was paused by its owner, so it runs in CoderHelm's cloud.`;
    case "team_machine_no_repo":
      return `${machine} doesn't have this repository ready, so it runs in CoderHelm's cloud.`;
    case "team_machine_not_ready":
      return `${machine} wasn't ready, so it runs in CoderHelm's cloud.`;
    case "team_machine_no_consent":
      return `Its owner doesn't run this kind of team work on ${machine}, so it runs in CoderHelm's cloud.`;
    case "team_machine_gone":
      return "The team's machine for it was removed, so it runs in CoderHelm's cloud.";
    case "kind_cloud":
      return "Your team runs this kind of work in CoderHelm's cloud.";
    default:
      return null;
  }
}

/** The run page's team work line, and why it runs in the cloud when it does. */
export function teamLineOf(l: RunLocal): { line: string; why: string | null } | null {
  if (!l.team) return null;
  const machine = l.machine_name || (l.person_name ? `${l.person_name.split(" ")[0]}'s machine` : "the team's machine");
  return { line: l.team.line, why: l.executor === "cloud" ? teamCloudWhy(l.route_reason, machine) : null };
}

export function detailFrom(l: RunLocal, f: RunFacts, me: Pick<Me, "machines" | "settings" | "team"> | null, now: number = Date.now()): LocalRunDetail | null {
  const ranLocal = l.executor === "local" || l.rounds.some((r) => r.executor === "local") || l.progress.length > 0;
  if (!ranLocal && (l.route_reason === "unassigned" || l.route_reason === "jira_link_contested" || l.route_reason === "jira_name_mismatch" || l.route_reason === "coderhelm_assignee" || l.route_reason === "local_runs_off")) return null;
  // Team work that went to the cloud, or a kind the team keeps there: the
  // run page says so in its team line (`teamLineOf`), with nothing to do here.
  if (!ranLocal && l.executor === "cloud" && (l.route_reason === "kind_cloud" || l.route_reason.startsWith("team_machine"))) return null;
  const person = l.person_name || "The assignee";
  const first = person.split(" ")[0];
  const machineName = l.machine_name || `${first}'s machine`;
  const mine = me?.machines.find((m) => m.machine_name === l.machine_name) ?? null;
  const osKind = mine?.os ? (mine.os === "macos" ? ("Mac" as const) : ("machine" as const)) : undefined;
  // Its person reads "your Mac"; anyone else, its name.
  const said = l.can_choose_local ? machineLabel({ viewer_is_assignee: true, assignee: { name: person, first }, machine: { id: "", name: machineName, status: "online", kind: osKind } }) : machineName;
  const theirs = l.can_choose_local ? said.replace(/^Your /, "your ") : said;
  const round = l.rounds.find((r) => r.round === l.round) ?? l.rounds[l.rounds.length - 1];
  // A plan on the machine: its own round, whose checklist is the plan's steps.
  const planning = planningNow(f, round);
  const planDone = f.plan_where?.on === "mac" && f.plan_where.state === "done";
  const planRound = planning === "machine" || planning === "machine_waits" || (round?.kind === "plan" && !planDone);
  const plannedHere = planDone || l.rounds.some((r) => r.kind === "plan" && r.executor === "local" && r.state === "done");
  const tasks = planRound ? PLAN_STEPS : f.tasks;
  const ev = l.progress;
  // When the plan was written on the machine, only this round's steps tick its checklist: a plan's steps never tick the code's tasks.
  const since = l.rounds.some((r) => r.kind === "plan") && round?.started_at ? Date.parse(round.started_at) : NaN;
  const roundEv = Number.isNaN(since) ? ev : ev.filter((e) => Date.parse(e.at) >= since);
  const done = new Set<number>();
  let current: number | null = null;
  for (const e of roundEv) {
    if (e.kind !== "plan_task") continue;
    // The plan round reports one step, "plan": started while it writes, done when it hands it over.
    if (planRound && e.task_id === "plan") {
      done.add(1);
      if (e.status === "done" || e.status === "skipped") done.add(2);
      current = e.status === "started" ? 2 : 3;
      continue;
    }
    const i = taskIndex(e.task_id, tasks);
    if (e.status === "done" || e.status === "skipped") done.add(i);
    if (e.status === "started") current = i;
  }
  const tasksDone = done.size;
  if (current !== null && done.has(current)) current = null;
  // Each Claude session reports its own tokens once: a run's are their sum.
  const usages = ev.flatMap((e) => (e.kind === "usage" ? [e] : []));
  const usage = usages[usages.length - 1];
  const last = ev[ev.length - 1];
  const started = ev.find((e) => e.kind === "started");
  const blocked = ev.filter((e) => e.kind === "blocked").map((e) => (e.kind === "blocked" ? { at: e.at, kind: `${BLOCKED_LINE[e.class] ?? "An action"}${e.first_word ? ` (${e.first_word})` : ""}`, command: e.first_word || e.tool } : null)).filter((x): x is NonNullable<typeof x> => !!x);
  const fixing = round && round.kind !== "plan" && round.kind !== "initial" && round.kind !== "answer" && round.kind !== "continue" && round.state === "working";
  const startedAt = f.created_at;
  const minutes = usage ? usage.minutes : Math.max(1, Math.round((now - Date.parse(startedAt)) / 60000));
  const tokensLocal = l.usage?.claude_plan?.total_tokens ?? usages.reduce((n, u) => n + u.input_tokens + u.output_tokens, 0);
  const fallbackMin = me?.team.fallback_minutes ?? 10;
  const waited = l.fallback_at ? Math.max(0, fallbackMin - Math.round((Date.parse(l.fallback_at) - now) / 60000)) : undefined;
  const removed = mine?.state === "removed";
  const prOpen = !!f.pr;

  const events: LocalEvent[] = [];
  // A plan written on the machine names its own steps; the code's tasks start with the round after it.
  const planStarted = l.rounds.find((r) => r.kind === "plan")?.started_at;
  const codeStarted = l.rounds.find((r) => r.kind !== "plan" && r.started_at)?.started_at;
  const inPlan = (at: string) => !!planStarted && Date.parse(at) >= Date.parse(planStarted) && (!codeStarted || Date.parse(at) < Date.parse(codeStarted));
  for (const e of ev) {
    const line = eventLine(e, inPlan(e.at) ? PLAN_STEPS : f.tasks);
    if (line) events.push({ at: e.at, where: "local", text: line.text, tone: line.tone });
  }
  for (const r of l.rounds) {
    if (r.round === 0 || r.kind === "initial" || !r.started_at) continue;
    const what = r.kind === "ci_fix" ? "a CI fix" : r.kind === "review_fix" ? "the reviewer's findings" : r.kind === "human_review" ? "review comments" : r.kind === "answer" ? "your answer" : "from the last commit";
    events.push({ at: r.started_at, where: r.executor, text: `Round ${r.round}: ${r.kind === "continue" ? "carried on " : "working on "}${what}, ${r.executor === "local" ? `on ${theirs}` : "in CoderHelm's cloud"}`, tone: r.state === "failed" ? "bad" : r.state === "working" ? "now" : "done" });
  }
  const pending = l.follow?.pending;
  // Why a round ended stays on the record until a machine takes the next one:
  // it says nothing about a newer round that waits.
  const newer = !!pending && pending.round !== l.round;
  // The round on screen came back to be asked about; it isn't a new follow-up that waits for the machine.
  const asksAgain = l.state === "awaiting_start" && !!pending && !newer;
  // The kind of round that waits. The server names it with the follow-up; its list of rounds can be empty.
  const waits = (!newer && pending?.kind) || round?.kind;
  if (pending?.asked_at && !asksAgain && (pending.state === "waiting_for_machine" || pending.state === "queued_behind")) {
    events.push(pending.state === "waiting_for_machine"
      ? { at: pending.asked_at, where: null, text: `Offered to ${theirs}. It is asleep`, tone: "warn" }
      : { at: pending.asked_at, where: "local", text: `Queued behind ${pending.after_ticket || "the run before it"} on ${theirs}`, tone: "now" });
  }
  events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  let state: LocalRunState;
  const st = l.state;
  const status = f.status;
  if (status === "closed" || (f.closed_by && !["merged"].includes(status))) state = "closed_unmerged";
  else if (status === "reverted") state = "reverted";
  else if (removed && (st === "running" || st === "stopped_reporting" || st === "moved_to_cloud")) state = "device_removed";
  else if (l.differs && status !== "merged") state = "ci_differs";
  else if (fixing && round.kind === "ci_fix" && round.executor === "local" && l.repro) state = l.repro.reproducible === "no" ? "ci_from_log" : "ci_reproducing";
  else if (asksAgain && !planRound) state = "awaiting_start";
  else if (pending?.state === "waiting_for_machine") state = "followup_asleep";
  else if (pending?.state === "queued_behind") state = "followup_busy";
  else if (fixing) state = round.kind === "ci_fix" ? "ci_fix" : "review_fixes";
  else if (planning === "cloud" && l.executor === "local") state = "planning";
  else if (planning === "machine_waits") state = "plan_waiting";
  else if (planRound && (st === "running" || st === "uploading" || st === "checking")) state = "planning_here";
  else if (planRound && (st === "offered" || st === "queued" || st === "waiting_for_machine" || st === "awaiting_start")) state = "plan_waiting";
  else if (round && round.kind === "ci_fix" && round.executor === "local" && reproItemOf((l.evidence ?? []).find((e) => e.round === round.round)) && (st === "pushed" || st === "checking" || st === "uploading")) state = "ci_checking";
  else switch (st) {
    case "awaiting_start": state = "awaiting_start"; break;
    case "queued": state = "queued"; break;
    case "offered": state = "offered"; break;
    case "waiting_for_machine": {
      const r = mine?.readiness ?? [];
      state = r.includes("claude_signed_out") ? "claude_signed_out" : r.includes("toolchain_missing") ? "missing_toolchain" : "waiting_machine";
      break;
    }
    case "running": state = blocked.length && last?.kind === "blocked" && /failed|stopped|cancel/.test(status) ? "blocked_command" : "running"; break;
    case "uploading": state = "uploading"; break;
    case "checking": state = "checking"; break;
    case "check_failed": state = "recheck_failed"; break;
    case "needs_answer": state = "needs_answer"; break;
    case "limit": state = "plan_limit"; break;
    case "stopped_reporting": state = mine?.state === "offline" ? "asleep" : "stalled"; break;
    case "held_files": state = "held_files"; break;
    case "refused": state = "refused"; break;
    case "moved_to_cloud":
      state = l.route_reason === "policy_denied" ? "repo_not_allowed"
        : me?.team.paused ? "team_paused"
        : l.route_reason === "runner_not_ready" && (mine?.readiness ?? []).includes("runner_too_old") ? "runner_too_old"
        : prOpen ? "woke_after_move"
        : l.can_choose_local && mine?.state === "ready" && tasksDone === 0 ? "cloud_to_local"
        : "moved_to_cloud";
      break;
    // Its work is with CoderHelm, which still checks it and opens the pull request.
    case "pushed": state = !prOpen && ["running", "queued", "pending"].includes(status) ? "checking" : "finished"; break;
    case "taken_over": state = "taken_over"; break;
    case "interrupted": state = "interrupted"; break;
    default:
      if (l.executor === "cloud" && l.route_reason === "assigned_by_other") state = "assigned_elsewhere";
      else if (l.executor === "cloud") {
        state = l.route_reason === "policy_denied" ? "repo_not_allowed" : l.route_reason === "no_runner" ? "not_set_up" : l.route_reason === "runner_not_ready" ? "runner_too_old" : "cloud_to_local";
      } else state = /plan/.test(status) || status === "pending" ? "planning" : "running";
  }

  // The plan is back: CoderHelm checks it, every step on the machine is done.
  const planChecked = planRound && (st === "checking" || st === "uploading");
  if (planChecked) [1, 2, 3].forEach((n) => done.add(n));
  const heard = last?.at;
  return {
    run_id: l.run_id,
    round: l.round,
    state,
    end_code: (!newer && l.end_code) || undefined,
    ticket: f.ticket,
    title: f.title,
    repo: f.repo,
    assignee: { name: person, first },
    viewer_is_assignee: l.can_choose_local,
    claude_here: l.claude ?? null,
    machine: { id: mine?.device_id ?? "", name: machineName, status: removed ? "removed" : mine?.state === "offline" ? "offline" : mine?.state === "paused" ? "paused" : (mine?.readiness ?? []).includes("runner_too_old") ? "old" : "online",
      kind: osKind,
      several: (me?.machines ?? []).filter((m) => m.state !== "removed" && m.state !== "left").length > 1,
    },
    claude: started && started.kind === "started" ? { version: started.claude_version, account: "", plan: "" } : mine ? { version: mine.claude_version, account: "", plan: "" } : null,
    workdir: undefined,
    own_checkout: null,
    fallback_minutes: fallbackMin,
    if_offline: ifOffline(l, me, mine?.device_id),
    started_at: startedAt,
    minutes,
    tokens_local: tokensLocal,
    tokens_team: l.usage?.cloud?.total_tokens ?? f.cloud_tokens ?? 0,
    usage: l.usage ?? null,
    sent_to_cloud: l.route_reason === "override_cloud" || l.placement?.why === "chose_cloud" || undefined,
    check_place: checkPlaceOf(l.trust),
    ended: status === "cancelled" ? "cancelled" : status === "failed" ? "failed" : undefined,
    tasks,
    tasks_done: planRound ? done.size : tasksDone,
    current_task: planChecked ? null : current ?? (state === "running" || state === "planning_here" || state === "needs_answer" || state === "stalled" || state === "asleep" || state === "plan_limit" || state === "moved_to_cloud" || state === "cloud_to_local" ? Math.min(tasksDone + 1, Math.max(1, tasks.length)) : null),
    activity: activityOf(ev),
    updated_at: heard,
    heard_at: heard,
    cloud_at: l.fallback_at || null,
    work_sent: l.work_sent || undefined,
    stays_because: (!newer && l.stays_because) || undefined,
    cloud_from: !newer && l.stays_until && Date.parse(l.stays_until) > now ? l.stays_until : undefined,
    fixes_pr: !!waits && ["review_fix", "human_review", "ci_fix"].includes(waits),
    waited_minutes: waited,
    offline_since: mine?.last_seen,
    wait_reason: waitReason(mine ?? undefined),
    events,
    files: [],
    commits: ev.filter((e) => e.kind === "plan_task" && e.status === "done").length,
    pr: f.pr ?? null,
    blocked,
    services: latestServices(l.progress),
    project: latestProject(l.progress),
    limit: l.resets_at ? { resets_at: l.resets_at, since: [...ev].reverse().find((e) => e.kind === "limit")?.at ?? heard ?? startedAt, est_tokens: 0 } : null,
    toolchain: (() => {
      const r = mine?.repos.find((x) => x.code === "toolchain_missing" && x.repo.toLowerCase() === f.repo.toLowerCase());
      return r?.tool ? { tool: r.tool, need: r.tool, fix: /pnpm/.test(r.tool) ? "corepack enable && corepack prepare pnpm@latest --activate" : "coderhelm fix" } : null;
    })(),
    runner: mine && (mine.readiness ?? []).includes("runner_too_old") ? { version: mine.runner_version, min_version: "the team's lowest version", fix: "coderhelm update" } : null,
    fix_round: fixing ? { n: round.round, kind: round.kind === "ci_fix" ? "ci" : "review", items: ev.filter((e) => e.kind === "plan_task").map((e) => (e.kind === "plan_task" ? { title: e.note || e.task_id, done: e.status === "done" } : { title: "", done: false })) } : null,
    fix_place: round?.executor,
    closed: f.closed_by ? { by: f.closed_by, at: f.closed_at ?? "", reason: f.closed_reason ?? undefined } : null,
    removed: removed ? { by: "An admin", at: mine?.last_seen ?? heard ?? startedAt } : null,
    team_paused: me?.team.paused ? { by: me.team.paused_by || "An admin", at: heard ?? startedAt } : null,
    // The choice sends it on with this reason; a machine that went quiet has another.
    after_choice: (st === "moved_to_cloud" && l.route_reason === "runner_not_ready" && l.gate.some((g) => g.code === "out_of_scope")) || undefined,
    held: l.gate.filter((g) => g.code === "out_of_scope").map((g) => ({ path: g.path ?? "", message: g.message })),
    refused: l.gate.filter((g) => g.code !== "out_of_scope").map((g) => ({ path: g.path, line: g.line, message: g.message })),
    trust: l.trust === "verified_on_coderhelm" ? "verified" : l.trust === "checked_on_machine_only" ? "machine_only" : null,
    moved_at: l.rounds.find((r) => r.executor === "cloud" && r.started_at)?.started_at,
    ...ownFromLocal(l),
    repro: l.repro ?? null,
    evidence: l.evidence ?? [],
    differs: l.differs ?? null,
    last_tests: (() => {
      const t = [...ev].reverse().find((e) => e.kind === "tests");
      return t && t.kind === "tests" ? { passed: t.passed, failed: t.failed } : null;
    })(),
    follow: l.follow ?? null,
    assigned_by: l.route_reason === "assigned_by_other" ? l.assigned_by || "someone else" : undefined,
    plan_round: planRound || undefined,
    planned_here: plannedHere || undefined,
    team_by: l.team ? l.team.routed_by ?? "" : undefined,
  };
}

// ── Local services ──

/** The latest services summary of the round's progress, if any. */
export function latestProject(progress: ProgressEvent[] | undefined): import("./projects").ProjectUsed | null {
  for (let i = (progress ?? []).length - 1; i >= 0; i--) {
    const e = progress![i];
    if (e.kind === "project") return e.used;
  }
  return null;
}

export function latestServices(progress: ProgressEvent[] | undefined): ServicesUsed | null {
  for (let i = (progress ?? []).length - 1; i >= 0; i--) {
    const e = progress![i];
    if (e.kind === "services") return e.used;
  }
  return null;
}

/** Where a round's services came from, in words. */
export function servicesSource(u: ServicesUsed) {
  return u.source ? u.source : "the repo's compose file";
}

/** A line for "What happened" from a services summary. */
export function servicesLine(u: ServicesUsed): { text: string; tone: "done" | "now" | "warn" | "bad" | "good" } | null {
  const names = u.services.map((s) => s.name);
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : names.join(", ");
  switch (u.state) {
    case "running": {
      if (!names.length) return null;
      const healthy = u.services.every((s) => s.state === "healthy" || s.state === "running");
      const all = names.length === 2 ? "both" : names.length > 2 ? "all" : "";
      const tail = healthy ? `: ${all ? `${all} healthy` : "healthy"}${u.ready_seconds ? ` in ${u.ready_seconds} s` : ""}` : "";
      return { text: `Started ${list} from ${servicesSource(u)}${tail}`, tone: "done" };
    }
    case "stopped":
      return { text: u.note ? `Local services stopped: ${u.note}` : `Stopped and removed ${list || "the local services"} with their volumes`, tone: "done" };
    case "refused":
      return { text: u.note || "The local services didn't start", tone: "warn" };
    case "unavailable":
      return { text: `Local services weren't started: ${u.note || "Docker isn't available here"}`, tone: "warn" };
    default:
      return null;
  }
}

/** The short words for a readiness code in "Waiting for your Mac: not ready: ..." (this file stays free of value imports for the node tests). */
const NOT_READY: Record<string, string> = {
  claude_missing: "Claude Code isn't installed",
  claude_signed_out: "Claude is signed out",
  claude_plan_not_allowed: "your team doesn't allow this kind of Claude account",
  claude_too_old: "Claude Code there is too old for runs",
  claude_too_new: "this Claude Code version has a known issue",
  sandbox_unavailable: "the Claude sandbox can't start",
  no_github_link: "link your GitHub account first",
  repo_no_access: "you can't read the repo on GitHub",
  toolchain_missing: "a tool the repo needs is missing",
  disk_low: "less than 5 GB free",
  disk_not_encrypted: "disk encryption",
  runner_crashing: "the CoderHelm app keeps stopping",
  runner_too_old: "the CoderHelm app needs an update",
  running_as_root: "CoderHelm runs as root",
  plan_limit: "your Claude plan hit its limit",
};

/** Why a run waits for this machine, in a few words (the notification says the same). */
export function waitReason(m: { state?: string; readiness?: string[] } | undefined): string {
  if (!m) return "asleep or off";
  if (m.state === "paused") return "paused";
  const code = (m.readiness ?? [])[0];
  if (code) return `not ready: ${NOT_READY[code] ?? code.replace(/_/g, " ")}`;
  if (m.state === "offline") return "asleep or off";
  if (m.state === "busy") return "busy";
  return "asleep or off";
}
