// Local runs: a ticket given to CoderHelm runs on its assignee's own machine,
// in their own Claude Code, when their runner is online; otherwise in
// CoderHelm's cloud after the team's wait. CoderHelm still plans the ticket,
// checks the work again in a clean copy and opens the pull request.
// Assigning a ticket never starts anything: only the label or a give does,
// and the assignee decides where it goes.
//
// Admins can turn it off for the team (the policy's mode). The types below are the gateway's (coderhelm-platform,
// services/runner-api/src: machines.rs, policy.rs, enrol.rs, progress.rs).
// A read the server doesn't answer (404) leaves its part of the page out.

import { ApiError, request } from "./api";
import { apiOrigin } from "./runtime-config";
import type { RepoSetup, SetupInventory, SetupOff, SetupPolicy } from "./own-setup";
import type { AllowedTool, McpChoice, OwnMcpInventory, OwnMcpPolicy } from "./own-mcp";

export type { LocalRunDetail, LocalRunState, LocalEvent, Place } from "./local-run-view";

// ── The contract ──────────────────────────────────────────────────────

export type Os = "macos" | "linux" | "wsl" | "other";
export type AuthKind = "org_plan" | "personal_plan" | "api_key" | "cloud_provider" | "unknown";

/** Why a machine can't take tickets, one code each (readinessLine). */
export type Readiness =
  | "claude_missing"
  | "claude_signed_out"
  | "claude_plan_not_allowed"
  | "claude_too_old"
  | "claude_too_new"
  | "sandbox_unavailable"
  | "no_github_link"
  | "repo_no_access"
  | "toolchain_missing"
  | "disk_low"
  | "disk_not_encrypted"
  | "runner_crashing"
  | "runner_too_old"
  | "running_as_root"
  | "plan_limit";

export interface RepoReadiness {
  repo: string;
  ready: boolean;
  code?: Readiness;
  /** For `toolchain_missing`: the tool, as `node 20`. */
  tool?: string;
}

export interface RunRef {
  run_id: string;
  ticket_key: string;
  /** Team work an admin routed here: "Team work: Security fix for ..., routed by ...". */
  team?: string;
}

export type MachineState = "ready" | "not_ready" | "offline" | "paused" | "removed" | "left";

export interface Machine {
  device_id: string;
  machine_name: string;
  os: Os;
  os_user: string;
  person_id: string;
  person_name: string;
  runner_version: string;
  claude_version: string;
  auth: AuthKind;
  state: MachineState;
  readiness: Readiness[];
  repos: RepoReadiness[];
  last_seen: string;
  running: RunRef[];
  created_at: string;
  /** Docker as the runner found it, while the person has local services on here. */
  docker?: DockerFound;
  /** What of the person's own Claude setup this machine has (theirs only; names and descriptions). */
  setup?: SetupInventory | null;
  /** "Use my MCP servers": the person's own MCP servers here, each with its default and why (theirs only; names and tool annotations, never values). */
  own_mcp?: OwnMcpInventory | null;
  /** "How this repo runs on your machine": what the runner found of each repo here (theirs only; names, never contents). */
  projects?: import("./projects").ProjectInventory | null;
  /** Rules the runner suggests for the picked repos, to confirm (theirs only). */
  suggestions?: Suggestion[];
  /** What the runner noticed that can stop an unattended run (proxy, CA, MDM, macOS dialogs), with what to do. Theirs only. */
  notes?: MachineNote[];
  /** Where plans run on this machine, as the person reads it ("~/code"): chosen, or picked for their repos. */
  plan_folder?: string;
  /** "Run team work here": the kinds of team work its owner allows on it. */
  team_work?: import("./team-work").WorkKind[];
  /** Whether it runs tickets now, in the words `coderhelm status` prints first (lib/machine-status.ts). Absent from an older server. */
  verdict?: import("./machine-status").Verdict | null;
  /** The folders macOS guards that hold a picked clone, and whether the runner may read them (checked on the machine; null: not checked yet). */
  folder_access?: FolderAccess[];
}

/** A folder macOS guards (Documents, Desktop, Downloads) and whether the runner may read it. */
export interface FolderAccess {
  folder: string;
  granted: boolean | null;
}

/** A rule the runner suggests before the first run in a repo (`runner_api::asks::Suggestion`). */
export interface Suggestion {
  repo: string;
  shape: string;
  /** package.json, Makefile, your Claude settings, the repository's Claude settings. */
  from: string;
  /** The repo's own script or target: runs have it by default; the person may remove it. */
  default?: boolean;
}

/** A host the person lets runs reach on one machine, for one repo (`runner_api::asks::AllowedDomain`). */
export interface AllowedDomain {
  host: string;
  repo: string;
  note: string;
  on: boolean;
}

/** `tool`: a tool of the person's own MCP server not marked read only; the subject is `server/tool` and its arguments. `setup`: their setup command for one commit; only the machine's owner answers, once. */
export type AskKind = "command" | "domain" | "tool" | "setup";
export type AskAnswer = "pending" | "once" | "always" | "deny" | "expired";

/** A run asking the person for something its rules don't allow (`runner_api::asks::Ask`). */
export interface Ask {
  ask_id: string;
  run_id: string;
  ticket_key: string;
  repo: string;
  device_id: string;
  machine_name: string;
  round: number;
  kind: AskKind;
  subject: string;
  /** Learned from a host the sandbox refused: the run went on; the answer is for later runs. */
  learned?: boolean;
  can_always: boolean;
  asked_at: string;
  deadline: string;
  answer: AskAnswer;
  answered_at?: string;
  answered_in?: string;
  note?: string;
}


export type MachineNoteKind =
  | "proxy_not_set_up"
  | "proxy_set_up"
  | "custom_ca"
  | "managed"
  | "login_item_off"
  | "keychain_dialog"
  | "privacy_folder"
  | "ssh_passphrase"
  | "commits_unsigned"
  | "kept_awake"
  /** A check the runner couldn't make: the line says which and why. */
  | "unchecked";

export interface MachineNote {
  kind: MachineNoteKind;
  detail?: string;
  /** what it means, in one sentence */
  line?: string;
  /** what to do; empty when nothing */
  fix?: string;
  /** it can stop a run */
  warn?: boolean;
}

export type FixChoice = "always" | "while_active" | "never";
/** "Follow-ups on my runs": where the run started, any of my machines, or always the cloud. */
export type FollowUps = "origin" | "any_machine" | "cloud";
export type LimitChoice = "wait" | "cloud" | "ask";

export interface PersonSettings {
  /** "Run team work here", per machine (device id): the kinds allowed there. Absent: off. */
  team_work?: Record<string, import("./team-work").WorkKind[]>;
  on: boolean;
  repos: string[];
  fixes: FixChoice;
  limit: LimitChoice;
  pause_on_low_battery: boolean;
  slots: number;
  paused: boolean;
  version: number;
  /** a notification asks before each start; no answer in 2 minutes and the offline choice decides. */
  ask_before_start?: boolean;
  /** "Accept items teammates give me": a standing yes to items a teammate assigns, so each isn't asked. On unless turned off. The machine settings still decide where and when. */
  accept_voyage_items?: boolean;
  /** each machine's own choice when it is off (device_id to choice); the team's when absent. */
  machine_offline?: Record<string, Fallback>;
  /** commands the person allows on each machine (device_id to commands). */
  allowed_commands?: Record<string, AllowedCommand[]>;
  /** hosts the person lets runs reach on each machine (device_id to hosts), per repo. */
  allowed_domains?: Record<string, AllowedDomain[]>;
  /** which machine gets new tickets: the one used last, or these in order. */
  preferred_machine?: { pick: "last_used" } | { pick: "in_order"; order: string[] };
  /** "Docker and local services" on each machine (device_id to one choice per repo), clamped to the team's bounds; a repo with no choice is on. */
  services?: Record<string, RepoServices[]>;
  /** "Follow-ups on my runs"; where the run started when absent. */
  follow_ups?: FollowUps;
  /** "My own dev database" on each machine (device_id to on), within what the team allows; on when absent. */
  my_dev_database?: Record<string, boolean>;
  /** "Review my change before it uploads": on unless turned off. */
  local_review?: boolean;
  /** "Use my setup": device_id, then repo, to what runs may use. */
  setup?: Record<string, Record<string, RepoSetup>>;
  /** Per machine: what of the person's own setup no run uses, whatever the repo. */
  setup_off?: Record<string, SetupOff>;
  /** "Use my MCP servers": device_id to the person's on or off per server; a server with no choice follows its default. */
  mcp?: Record<string, McpChoice[]>;
  /** Per machine: servers that were on before the defaults changed and take their default since. A new choice takes one out. */
  mcp_were_on?: Record<string, string[]>;
  /** MCP tools the person said Always to: device_id to tools, per repo. */
  allowed_tools?: Record<string, AllowedTool[]>;
  /** "How this repo runs on your machine": device_id, then repo, to the person's confirmed choices. */
  projects?: Record<string, Record<string, import("./projects").RepoProject>>;
  /** "Keep this Mac awake while a run is going" (plugged in only); on unless turned off. */
  keep_awake?: boolean;
  /** "Open a window on this Mac when I press the button" (Work on it in Claude Code); on unless turned off. */
  open_window?: boolean;
  /** Claude runs at a lower CPU priority so the person's own work stays quick; on unless turned off. */
  low_priority?: boolean;
  /** "Plan on this Mac too": a run that comes to this person's machine is planned there as well; on unless turned off. */
  plan_here?: boolean;
  /** Each machine's plan folder (device_id to path); absent: picked for the person's repos. */
  plan_folder?: Record<string, string>;
  /** The model plans on this person's machine run on; "" or "team": the team's planning model. */
  plan_model?: string;
  /** The model coding on this person's machine runs on; "" or "team": the team's coding model. */
  code_model?: string;
}

/** The team's data block of the local runs policy (`runner_api::data::DataPolicy`). */
export interface DataPolicy {
  /** db_query, logs_search and api_get in local runs, run by CoderHelm with the team's connections. */
  team_sources: boolean;
  /** Source ids local runs may use; empty: every source the repo may use. */
  sources: string[];
  infra_tools: boolean;
  team_tools: boolean;
  /** Connection ids; empty: every connection agents may use. */
  team_tool_connections: string[];
  own_databases: boolean;
  /** localhost, *.dev.acme.internal, 10.20.0.0/16. */
  allowed_hosts: string[];
  /** A word (prod), *.suffix, an address or a range. */
  never_hosts: string[];
  engines: ("postgres" | "mysql")[];
}

/** On unless an admin turns each off (CoderHelm's defaults since capabilities came on by default). */
export const DATA_DEFAULTS: DataPolicy = {
  team_sources: true,
  sources: [],
  infra_tools: true,
  team_tools: true,
  team_tool_connections: [],
  own_databases: true,
  allowed_hosts: ["localhost"],
  never_hosts: ["prod"],
  engines: [],
};

/** The team's data rules, as a person's settings show them. */
export interface DataSide {
  team_sources: boolean;
  own_databases: boolean;
  /** Who turned "Team data sources in local runs" off, and when; absent while it is on. */
  team_sources_off?: TurnedOff;
  /** Who turned "People's own dev databases" off, and when. */
  own_databases_off?: TurnedOff;
  allowed_hosts?: string[];
  never_hosts?: string[];
}

/** A command shape the team permits, for a repo or every repo ("" or "*"). */
export interface AllowableCommand {
  shape: string;
  repo: string;
  note?: string;
}

/** A command shape the person allows on a machine, for one repo, within what the team permits. */
export interface AllowedCommand {
  shape: string;
  repo: string;
  /** Where it comes from, in a few words ("from the repo's compose file"). */
  note: string;
  on: boolean;
}

export interface TeamSide {
  policy_on: boolean;
  paused: boolean;
  paused_by?: string;
  /** Absent when the team waits for the machine. */
  fallback_minutes?: number;
  /** What the team allows for data from local runs. */
  data?: DataSide;
  /** The team's planning and coding models (Settings, AI models), for "Team default (Opus 5.6)". */
  plan_model?: string;
  code_model?: string;
}

/** `GET /api/local-runs/me`. */
export interface Me {
  team: TeamSide;
  settings: PersonSettings;
  machines: Machine[];
  github_linked: boolean;
  install_command: string;
  /** the machine's queue, its recent runs and their numbers. */
  queue?: QueueItem[];
  recent?: RecentRun[];
  stats?: { runs_30d: number; merged_30d: number; first_try: number } | null;
  /** the admin to ask while runs on machines are off. */
  admin_name?: string;
  /** the person's email, for "Send me the link". */
  email?: string;
  /** Whether their tickets run on their machine now, team and person switches included (lib/machine-status.ts). Absent from an older server. */
  verdict?: import("./machine-status").Verdict | null;
}

export interface QueueItem {
  run_id: string;
  ticket_key: string;
  title: string;
  /** For the one running: its task and how many. */
  task?: number;
  of?: number;
  task_title?: string;
  minutes?: number;
}

export interface RecentRun {
  run_id: string;
  ticket_key: string;
  title: string;
  outcome: "pr_open" | "merged" | "moved" | "closed" | "failed";
  at: string;
}

/** `GET /api/local-runs/enrol/{request_id}`: the consent page. */
export interface ConsentView {
  request_id: string;
  machine_name: string;
  os_user: string;
  os: Os;
  match_code: string;
  team_name: string;
  github_linked: boolean;
  local_runs_on: boolean;
  state: "pending" | "allowed" | "denied" | "expired";
  expires_at: string;
}

export type Mode = "off" | "allow" | "prefer";

/** A switch that lets runs do more: on unless an admin turns it off (`runner_api::policy::Capability`). */
export type Capability = "team_sources" | "infra_tools" | "team_tools" | "own_databases" | "services" | "service_builds" | "job_container" | "own_setup" | "own_mcp";

/** Who turned a capability off, and when (set by the server on save). */
export interface TurnedOff {
  what: Capability;
  by: string;
  by_id?: string;
  /** RFC 3339. */
  at: string;
}

/** The team's choice for a machine that can't take work now, read from `TeamSide.fallback_minutes`: absent is "wait" (the default), 0 the cloud at once. */
export function teamFallback(minutes: number | undefined | null): Fallback {
  if (minutes == null) return "wait";
  return minutes === 0 ? "cloud_now" : "wait_then_cloud";
}

/** The record of who turned `what` off, while it is off. */
export function offRecord(list: TurnedOff[] | undefined, what: Capability, on: boolean): TurnedOff | undefined {
  return on ? undefined : (list ?? []).find((t) => t.what === what);
}

/** "Off, turned off by Dana Reyes on Dec 3." */
export function offByWords(t: TurnedOff | undefined): string {
  if (!t) return "Off, set by your team";
  const d = new Date(t.at);
  const when = Number.isNaN(d.getTime()) ? "" : ` on ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  return `Off, turned off by ${t.by || "an admin"}${when}`;
}
export type Fallback = "cloud_now" | "wait_then_cloud" | "wait";

/** The team's block, `GET/PUT /api/local-runs/policy`. */
export interface LocalRunsPolicy {
  mode: Mode;
  repos: string[];
  people: string[];
  roles: string[];
  fallback: Fallback;
  fallback_minutes: number;
  max_hold_hours: number;
  fix_rounds: "local_ok" | "cloud_only";
  max_fix_rounds_per_pr_day: number;
  max_fix_rounds_per_person_day: number;
  allowed_auth: AuthKind[];
  keep_sessions: boolean;
  keep_clones: boolean;
  require_disk_encryption: boolean;
  min_claude_version?: string;
  min_runner_version?: string;
  queue: "queue" | "spill" | "cap";
  queue_cap: number;
  knowledge_bases: string[];
  unlocked_paths: string[];
  max_turns: number;
  wall_minutes: number;
  stall_minutes: number;
  /** Claude Code's sandbox, or a container on the machine (not available yet: `container` keeps runs in the cloud). */
  isolation?: "sandbox" | "container";
  /** The command shapes people may allow on their machines; they bound each person's allowed_commands. */
  allowable_commands?: AllowableCommand[];
  /** Local services with Docker, owned by the runner. On unless an admin turns it off. */
  services?: ServicesPolicy;
  /** Team data sources, infra tools and team connections in local runs, and people's own dev databases. All on unless an admin turns them off. */
  data?: DataPolicy;
  /** The local self-review before upload; on by default. Advisory. */
  local_review?: boolean;
  /** "People's own setup": on unless an admin turns it off. */
  own_setup?: SetupPolicy;
  /** "People's own MCP servers": on unless an admin turns it off or names the only servers allowed. */
  own_mcp?: OwnMcpPolicy;
  /** CI fix rounds on a machine reproduce the failing check first. */
  ci_reproduce?: boolean;
  /** The most a round's evidence may weigh, in MB (0 to 20). */
  evidence_max_mb?: number;
  /** Where follow-ups go: the machine the run started on (the default), or the assignee's preferred machine. */
  follow_through?: "origin_machine" | "assignee_rule";
  /** "A round waiting behind another ticket goes to the cloud after", in minutes (30 by default). */
  busy_wait_minutes?: number;
  /** Capabilities an admin turned off, with who and when. Set by the server; what a client sends is ignored. */
  turned_off?: TurnedOff[];
}

export type Executor = "cloud" | "local";

export type RouteReason =
  | "assignee_runner"
  | "assignee_offline_waited"
  | "no_runner"
  | "runner_not_ready"
  | "policy_denied"
  | "unassigned"
  | "jira_link_contested"
  | "jira_name_mismatch"
  | "override_cloud"
  | "override_local"
  | "coderhelm_assignee"
  | "local_runs_off"
  | "round_cloud_only"
  | "round_cap"
  | "origin_machine"
  | "origin_machine_waited"
  | "origin_machine_busy_cloud"
  | "reassigned"
  | "assigned_by_other"
  | "handed_back"
  | "kind_cloud"
  | "team_machine"
  | "team_machine_offline"
  | "team_machine_busy"
  | "team_machine_paused"
  | "team_machine_no_repo"
  | "team_machine_not_ready"
  | "team_machine_no_consent"
  | "team_machine_gone";

export type LocalState =
  | "awaiting_start"
  | "queued"
  | "offered"
  | "waiting_for_machine"
  | "running"
  | "uploading"
  | "checking"
  | "check_failed"
  | "needs_answer"
  | "limit"
  | "stopped_reporting"
  | "held_files"
  | "refused"
  | "moved_to_cloud"
  | "pushed"
  | "taken_over"
  | "interrupted";

export type RoundKind = "initial" | "review_fix" | "human_review" | "ci_fix" | "answer" | "continue" | "plan";

export interface RoundView {
  round: number;
  kind: RoundKind;
  executor: Executor;
  route_reason: RouteReason;
  state: "working" | "done" | "failed";
  started_at?: string;
}

export type CommandClass = "test" | "build" | "lint" | "typecheck" | "install" | "git" | "network" | "other";
export type BlockedClass = "network" | "credential" | "outside_repo" | "push" | "not_allowed" | "other_mcp";

/** One progress summary from the machine (progress.rs `Summary`, flattened with `seq` and `at`). */
export type ProgressEvent = { seq: number; at: string } & (
  | { kind: "started"; claude_version: string; model: string; only_coderhelm_mcp: boolean; requested_model?: string; model_note?: string }
  | { kind: "plan_task"; task_id: string; status: "started" | "done" | "blocked" | "skipped"; note?: string }
  | { kind: "editing"; paths: string[]; count: number }
  | { kind: "tests"; passed: number; failed: number; skipped: number; framework?: string; ok: boolean }
  | { kind: "check"; class: CommandClass; ok: boolean }
  | { kind: "tool_running"; class: CommandClass; seconds: number }
  | { kind: "blocked"; class: BlockedClass; tool: string; first_word?: string }
  | { kind: "api_retry"; attempt: number; error: string }
  | { kind: "limit"; status: "warning" | "rejected"; resets_at?: string }
  | { kind: "usage"; input_tokens: number; output_tokens: number; turns: number; minutes: number }
  | { kind: "diff"; hash: string; files: number }
  | { kind: "stall"; minutes: number }
  | { kind: "waiting"; questions: number }
  | { kind: "services"; used: ServicesUsed }
  | { kind: "project"; used: import("./projects").ProjectUsed }
);

export interface GateNote {
  code: string;
  path?: string;
  line?: number;
  message: string;
}

/** `GET /api/runs/{run_id}/local`. */
export interface RunLocal {
  run_id: string;
  executor: Executor;
  route_reason: RouteReason;
  state?: LocalState;
  /** Who gave the work to CoderHelm for the assignee, when someone else did (`assigned_by_other`). */
  assigned_by?: string;
  person_name?: string;
  machine_name?: string;
  round: number;
  epoch: number;
  lease_until?: string;
  fallback_at?: string;
  /** It waits to be started again, and its machine can't go on from the work it sent, which CoderHelm has. */
  work_sent?: boolean;
  /** Why it waits for its person instead of moving to the cloud. */
  stays_because?: string;
  /** When the cloud can take it again, where a token limit is why. */
  stays_until?: string;
  resets_at?: string;
  /** How the last round ended on the machine: the runner's code (`R-CLAUDE-SIGNED-OUT`...). */
  end_code?: string;
  progress: ProgressEvent[];
  gate: GateNote[];
  trust?: "verified_on_coderhelm" | "checked_on_machine_only" | "checked_in_fresh_copy" | "";
  rounds: RoundView[];
  /** How the current CI fix round reproduces the failing check (secret names only, never values). */
  repro?: import("./local-evidence").ReproBrief | null;
  /** Each round's evidence, newest round first: a note for people, never a pass. */
  evidence?: import("./local-evidence").EvidenceRound[];
  /** The machine passed it, CI failed it. */
  differs?: import("./local-evidence").Differs | null;
  can_choose_local: boolean;
  /** Where this run's follow-ups go, and the one waiting now. */
  follow?: FollowView | null;
  /** Where the run codes and why. */
  placement?: Placement | null;
  /** Team work an admin routed ("Where work runs"). */
  team?: import("./team-work").TeamRun | null;
  /** The run's tokens where they were used; an older server leaves it out. */
  usage?: RunUsage | null;
  /** "Work on it in Claude Code", for the run's own person; an older server leaves it out. */
  claude?: ClaudeHere | null;
}

/** How the copy the person has is doing on their machine. */
export type CopyStep = "stopping" | "kept" | "opening" | "open" | "asking" | "sending" | "not_opened" | "back_pressed" | "no_answer";

/** The run page's "in Claude Code" part (`runner_api::open_here::ClaudeHere`). */
export interface ClaudeHere {
  machine?: string;
  can_open: boolean;
  cant_open?: "offline" | "old_runner" | "no_copy";
  /** Only once the run is with the person. */
  step?: CopyStep;
  /** With `not_opened`. */
  why?: "locked" | "turned_off" | "no_windows" | "late" | "failed";
  /** With `not_opened`: the machine has no copy, and why it couldn't get one. */
  failed?: string;
  /** The machine has nothing of the run: it goes back right away, from its branch as it is. */
  no_copy?: boolean;
  /** "Give it back" was pressed while Claude was open: its window asks. */
  back_asked?: boolean;
  /** Why the last "Give it back" didn't go through; the run is still theirs. */
  back_failed?: string;
  /** Trying that again can help. */
  back_again?: boolean;
  give_back: "branch" | "older" | "not";
  /** The plan isn't finished: the page asks before the run is taken over. */
  planning?: boolean;
  /** Why it can't go back, in the server's words; a code this page doesn't know has words too. */
  no_push?: { code: string; message: string } | null;
  /** Somebody wrote to the run since; it takes that up once it goes on. */
  waiting?: boolean;
}

/** Tokens by what they were. */
export interface PlanTokens {
  input_tokens: number;
  cache_read_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

/**
 * A run's tokens on the person's own Claude plan and in CoderHelm's cloud:
 * two numbers, never one. Only the cloud's count toward a team's limits.
 */
export interface RunUsage {
  claude_plan?: (PlanTokens & {
    /** Every round told new input and cache reads apart. */
    split?: boolean;
    steps?: (PlanTokens & { round: number; kind: RoundKind; model?: string; split?: boolean })[];
  }) | null;
  cloud?: (PlanTokens & { cache_write_tokens?: number }) | null;
}

/** A follow-up round waiting for the run's machine. */
export interface PendingFollowUp {
  round: number;
  kind: RoundKind;
  state: "waiting_for_machine" | "queued_behind" | "offered" | "running";
  /** The server's words: "2 review findings", "CI fix", "@coderhelm ask from Sam Lee". */
  what: string;
  asked_at: string;
  /** When the cloud takes it; absent while it holds with no time set. */
  cloud_at?: string;
  /** The ticket the machine is busy with. */
  after_ticket?: string;
  ahead?: number;
  parts?: number;
}

/** The run page's "Where follow-ups run" card. */
export interface FollowView {
  goes_to: "origin_machine" | "any_machine" | "cloud" | "assignee_rule";
  origin_executor: Executor;
  machine?: string;
  machine_state?: "ready" | "busy" | "asleep" | "paused" | "removed";
  if_off: Fallback;
  if_off_minutes: number;
  max_hold_hours: number;
  busy_wait_minutes: number;
  pr_rounds_today: number;
  max_pr_rounds: number;
  person_rounds_today: number;
  max_person_rounds: number;
  run_choice?: "" | "cloud" | "local_once";
  pending?: PendingFollowUp | null;
  can_act: boolean;
}

/** `POST /api/runs/{run_id}/local/follow-up`, the run's person only. */
export type FollowAction = "cloud_now" | "wait_for_machine" | "follow_ups_to_cloud" | "follow_ups_to_machine" | "next_on_my_machine";

/** `machine`: one machine of the team, named by its id (a run in the cloud, before its coding starts). */
export type Where = "local" | "cloud" | "wait_for_machine" | "machine";

/** Why a run codes where it does: the router's own reason (`route::decide`). */
export type WhereWhy =
  | "machine_ready"
  | "machine_offline"
  | "machine_busy"
  | "machine_paused"
  | "machine_not_ready"
  | "not_set_up"
  | "machine_gone"
  | "switched_off"
  | "repo_not_picked"
  | "not_assigned"
  | "jira_not_linked"
  | "jira_link_unconfirmed"
  | "jira_link_contested"
  | "jira_name_mismatch"
  | "github_not_linked"
  | "no_repo_access"
  | "team_cloud_repo"
  | "team_cloud_person"
  | "local_runs_off"
  | "local_runs_paused"
  | "chose_cloud"
  | "chose_local"
  | "coderhelm_assignee"
  | "assigned_by_other"
  | "too_many_waiting"
  | "cloud_only_work"
  /** Something the preview needs couldn't be read just now: the place is a guess. */
  | "not_checked"
  | "other";

/**
 * Where a run codes, and why, from the server's routing. `after_plan`: the
 * run still plans, and this is where its coding step goes if the hand-off
 * were now; `decided`: routed (or it never codes on a machine).
 */
export interface Placement {
  /** `reading`: the run's first step (reading the ticket, picking a Jira ticket's repo), before anything about its plan or code is decided. */
  stage: "reading" | "after_plan" | "decided";
  executor: Executor;
  why: WhereWhy;
  person_name?: string;
  /** The machine's own name, to its person and admins only. */
  machine_name?: string;
  machine_os?: Os;
  /** The person viewing is the assignee. */
  mine: boolean;
  /** Minutes it waits for the machine before the cloud. */
  wait_minutes?: number;
  /** It waits for a machine that isn't ready now. */
  waits?: boolean;
  /** The Jira step is the viewer's own: theirs isn't linked (`jira_not_linked`), or theirs is the unconfirmed link (`jira_link_unconfirmed`). */
  viewer_jira_unlinked?: boolean;
  /** The person viewing made the choice (`chose_cloud`, `chose_local`). */
  chosen_by_viewer?: boolean;
  /** "Move to my Mac" takes. */
  can_local: boolean;
  /** "Run it in the cloud instead" is open. */
  can_cloud: boolean;
  /** A run in the cloud whose coding hasn't started: the viewer may move it to a machine they can pick ("Run on", for `kind`). */
  can_move?: boolean;
  /** The kind of work, for the machines the viewer may pick. */
  kind?: string;
  /** A move to a machine asked and on its way. */
  moving?: { label: string; by_name: string } | null;
  /** While it reads the ticket: the machine next (`machine_name`, `person_name`, `mine`), when the router would send it to one that is ready now; `plans`: that machine writes the plan too. Absent: not known yet. */
  next?: { plans: boolean } | null;
  /** While it reads the ticket: its repo isn't picked yet, so no machine can be named. */
  choosing_repo?: boolean;
  /** The repositories the run works in when it spans several (`owner/name`, its own first): its plan's, else the ones its ticket names. Absent or empty: one. */
  repos?: string[];
  /** A run across several repositories that codes in the cloud because the machine isn't ready for one of them: that repository (`why` says what it lacks). */
  blocked_repo?: string;
}

/** `GET /api/runs/{id}/local`, read once: the local side (null for a run local runs never touched) and where it codes. */
export interface RunAnswer {
  local: RunLocal | null;
  placement: Placement | null;
}

// ── Reads not served yet (the pages hide their part on a 404) ─────────

/** For you: the person's local queue, with progress inline. */
export interface LocalForYouRun {
  run_id: string;
  ticket_key: string;
  title: string;
  task: number;
  of: number;
  line: string;
  executor: Executor;
  machine_name?: string;
  /** Waiting for a machine that is offline: when the cloud takes it. */
  fallback_at?: string;
  /** "Ask before each start" is on and this run waits for the person's yes. */
  awaiting_start?: boolean;
  /** CoderHelm has the work its machine sent before: only the cloud goes on from it, and a start there begins again. */
  work_sent?: boolean;
}

export interface LocalForYou {
  running: LocalForYouRun[];
  elsewhere: LocalForYouRun[];
  /** Runs parked on a question for the person ("Waiting on you"). */
  waiting?: LocalForYouRun[];
}

/** Learning's "Where it ran": the cloud coder against the local pool. */
export interface PoolStats {
  runs: number;
  merged: number;
  first_try: number;
  rounds: number;
  minutes_to_pr: number;
  reverted: number;
  /** Tokens per merged pull request on the team's budget; none for the local pool (each person's own plan). */
  tokens_per_merge?: number;
  status: "even" | "trying" | "ahead" | "behind";
  note: string;
  machines?: number;
  local_pass?: number;
}

export interface LocalLearning {
  cloud: PoolStats;
  local: PoolStats;
  by_machine: { machine_name: string; person_name: string; runs: number; merged: number; first_try: number; rounds: number; reverted: number }[];
  findings: { title: string; body: string }[];
}

export type Moment =
  | "plan_ready"
  | "needs_answer"
  | "ask_start"
  | "started"
  | "pr_ready"
  | "review_findings"
  | "ci_failed"
  | "fixed"
  | "machine_off"
  | "limit"
  | "moved_to_cloud"
  | "failed";
/** Where a moment is told. `push` is Web Push to a phone or browser, offered when the install can send it. Slack messages are not sent, so they are not offered. */
export type Channel = "desktop" | "push" | "email" | "digest";

/** A person's notification choices. */
export interface LocalNotify {
  grid: Partial<Record<Moment, Partial<Record<Channel, boolean>>>>;
  quiet: { on: boolean; from: string; to: string; urgent_through: boolean };
  digest: { on: boolean; at: string };
  /** IANA zone the quiet hours and the digest read; empty until the page saves the browser's. */
  time_zone?: string;
  /** Bumped on every save; a save that read an older one is refused. */
  version: number;
  /** The defaults these were made from; sent back as it came. Missing from an older server. */
  defaults?: number;
}

/** One channel's last delivery and last failure. */
export interface ChannelHealth {
  channel: "desktop" | "push" | "email";
  target: string;
  state: "delivered" | "failed" | "none";
  last_ok_what?: string;
  last_ok_at?: string;
  last_fail_reason?: string;
  last_fail_at?: string;
  /** What showed the last delivery (desktop: "helper", "osascript", ...). */
  last_ok_via?: string;
  /** False: handed to macOS by a tool that can't tell whether it showed. Missing from an older server. */
  last_ok_confirmed?: boolean;
  /** One line to act on ("Run coderhelm update on Dana's MacBook ..."). */
  fix?: string;
  /** Desktop: the Macs where macOS keeps CoderHelm's notifications from showing. Missing from an older server. */
  off_in_macos?: MacOff[];
}

/** A Mac where macOS keeps CoderHelm's notifications from showing (its last heartbeat). */
export interface MacOff {
  device_id: string;
  name: string;
  /** "denied": turned off, macOS won't ask again. "not_asked": macOS hasn't asked yet. */
  permission: "denied" | "not_asked";
  /** Its CoderHelm opens System Settings when asked. */
  can_open?: boolean;
  /** It checked in during the last two minutes. */
  online?: boolean;
}

/** What "Send a test" answered; a desktop test carries the id to follow. */
export interface TestAnswer {
  sent: boolean;
  line: string;
  id?: string;
}

/** What each machine did with a desktop test. */
export interface TestStatus {
  id: string;
  done: boolean;
  machines: { name: string; state: "waiting" | "taken" | "delivered" | "handed" | "failed" | "missed"; line?: string; via?: string }[];
}

/** One line of the person's notifications inbox (the bell): a moment CoderHelm told them about. */
export interface InboxItem {
  id: string;
  kind: string;
  moment?: Moment;
  ticket_key: string;
  run_id?: string;
  /** The words a desktop notification shows. */
  title: string;
  body: string;
  /** The dashboard page it opens (a path). */
  link: string;
  at: string;
  read: boolean;
}

/** `GET /api/local-runs/inbox`: newest first, the unread count of every line, and whether the team runs tickets on people's machines. */
export interface Inbox {
  items: InboxItem[];
  unread: number;
  on: boolean;
  /** Whether the person's tickets run on their machine now (their readiest one); absent without a machine or from an older server. */
  verdict?: import("./machine-status").Verdict | null;
}

// ── Calls ─────────────────────────────────────────────────────────────

const enc = encodeURIComponent;

/** A read the server doesn't serve yet answers null, so the page leaves that part out. */
async function maybe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501)) return null;
    throw e;
  }
}

/** An answer of the wrong shape (an older server, a stub) counts as no answer. */
function shaped<T>(ok: (x: T) => boolean) {
  return (x: T): T => {
    if (!x || typeof x !== "object" || !ok(x)) throw new ApiError("Not served here", 404);
    return x;
  };
}

/** Fields the gateway may leave out (serde defaults), filled in once here. */
function machineOf(m: Machine): Machine {
  return { ...m, claude_version: m.claude_version ?? "", auth: m.auth ?? "unknown", readiness: m.readiness ?? [], repos: m.repos ?? [], last_seen: m.last_seen ?? "", running: m.running ?? [] };
}

const SETTINGS_DEFAULTS: PersonSettings = { on: true, repos: [], fixes: "always", limit: "ask", pause_on_low_battery: true, slots: 1, paused: false, version: 0 };

function meOf(m: Me): Me {
  return { ...m, machines: m.machines.map(machineOf), settings: { ...SETTINGS_DEFAULTS, ...m.settings } };
}

function runLocalOf(l: RunLocal): RunLocal {
  return { ...l, progress: l.progress ?? [], gate: l.gate ?? [], rounds: l.rounds ?? [] };
}

export const localApi = {
  me: () => request<Me>("/api/local-runs/me").then(shaped<Me>((m) => !!m.team && Array.isArray(m.machines))).then(meOf),
  saveSettings: (s: PersonSettings) =>
    request<PersonSettings>("/api/local-runs/me/settings", { method: "PUT", body: JSON.stringify(s), headers: { "If-Match": String(s.version) } }),
  consent: (requestId: string) => request<ConsentView>(`/api/local-runs/enrol/${enc(requestId)}`),
  answerConsent: (requestId: string, allow: boolean) =>
    request<ConsentView>(`/api/local-runs/enrol/${enc(requestId)}`, { method: "POST", body: JSON.stringify({ allow }) }),
  machines: () => request<Machine[]>("/api/local-runs/machines").then(shaped<Machine[]>(Array.isArray)).then((ms) => ms.map(machineOf)),
  pause: (deviceId: string, paused: boolean) =>
    request<Machine>(`/api/local-runs/machines/${enc(deviceId)}/pause`, { method: "POST", body: JSON.stringify({ paused }) }),
  /** The owner opened the machine's page: its runner lists connectors, servers and own setup again. */
  look: (deviceId: string) => request<unknown>(`/api/local-runs/machines/${enc(deviceId)}/look`, { method: "POST" }),
  remove: (deviceId: string) => request<unknown>(`/api/local-runs/machines/${enc(deviceId)}`, { method: "DELETE" }),
  policy: () => request<LocalRunsPolicy>("/api/local-runs/policy").then(shaped<LocalRunsPolicy>((p) => Array.isArray(p.repos))),
  savePolicy: (p: LocalRunsPolicy) => request<LocalRunsPolicy>("/api/local-runs/policy", { method: "PUT", body: JSON.stringify(p) }),
  kill: (paused: boolean) => request<unknown>("/api/local-runs/kill", { method: "POST", body: JSON.stringify({ paused }) }),
  /** A run's local side; null when local runs don't apply to it. */
  run: (runId: string) => localApi.answer(runId).then((a) => a?.local ?? null),
  /**
   * A run's local side and where it codes. A run local runs never touched
   * answers `{local: false, placement}`; an older server answers 404 (null).
   */
  answer: (runId: string): Promise<RunAnswer | null> =>
    maybe(
      request<RunLocal | { run_id: string; local: false; placement?: Placement }>(`/api/runs/${enc(runId)}/local`).then((l): RunAnswer => {
        if (!l || typeof l !== "object" || !l.run_id) throw new ApiError("Not served here", 404);
        if ("local" in l && l.local === false) return { local: null, placement: l.placement ?? null };
        const full = l as RunLocal;
        if (!full.executor) throw new ApiError("Not served here", 404);
        return { local: runLocalOf(full), placement: full.placement ?? null };
      }),
    ),
  where: (runId: string, where: Where, machine?: string) =>
    request<RunLocal>(`/api/runs/${enc(runId)}/local/where`, { method: "POST", body: JSON.stringify(machine ? { where, machine } : { where }) }),
  /** The run's person acts on its follow-ups (403 for anyone else). */
  followUp: (runId: string, action: FollowAction) =>
    request<RunLocal>(`/api/runs/${enc(runId)}/local/follow-up`, { method: "POST", body: JSON.stringify({ action }) }),
  /** "Ask before each start": the assignee's yes (409 unless the run waits for it). */
  /** `beginAgain`: without the work it sent before, which CoderHelm keeps. */
  start: (runId: string, beginAgain = false) => request<RunLocal>(`/api/runs/${enc(runId)}/local/start${beginAgain ? "?begin_again=true" : ""}`, { method: "POST", body: "{}" }),
  /** Where this run's plan is written, before it starts or while it waits for the Mac. 409 says why not (and `offer`). */
  planOn: (runId: string, on: "mac" | "cloud") =>
    request<{ on: "mac" | "cloud"; state: string }>(`/api/runs/${enc(runId)}/local/plan-on`, { method: "POST", body: JSON.stringify({ on }) }),
  /** "Continue in Claude yourself": the run is the assignee's; the round on their machine stops and keeps its copy for them. */
  /** Takes the run over if it isn't yet, and opens Claude on the person's machine. */
  openClaude: (runId: string) => request<{ run_id: string; machine: string }>(`/api/runs/${enc(runId)}/local/open`, { method: "POST", body: "{}" }),
  takeover: (runId: string) =>
    request<{ message: string; copy_on: string; branch: string; was_writing: boolean }>(`/api/runs/${enc(runId)}/local/takeover`, { method: "POST", body: "{}" }),
  /** "Give it back": the machine keeping the copy sends the changes, or the run goes on from its branch. */
  giveBack: (runId: string) =>
    request<{ message: string; waiting_for: string }>(`/api/runs/${enc(runId)}/local/giveback`, { method: "POST", body: "{}" }),
  held: (runId: string, keep: string[], drop: string[]) =>
    request<RunLocal>(`/api/runs/${enc(runId)}/local/held`, { method: "POST", body: JSON.stringify({ keep, drop }) }),
  sendLink: () => request<{ sent: boolean; to: string }>("/api/local-runs/send-link", { method: "POST", body: "{}" }),
  askAdmin: () => request<{ sent: boolean; to: string }>("/api/local-runs/ask-admin", { method: "POST", body: "{}" }),
  /** "How did this run do?", read by Learning beside how the pull request turns out. */
  rate: (runId: string, good: boolean, reasons: string[]) =>
    request<unknown>(`/api/runs/${enc(runId)}/local/rating`, { method: "POST", body: JSON.stringify({ good, reasons }) }),
  forYou: () => maybe(request<LocalForYou>("/api/local-runs/foryou").then(shaped<LocalForYou>((f) => Array.isArray(f.running) && Array.isArray(f.elsewhere)))),
  learning: () => maybe(request<LocalLearning>("/api/local-runs/learning").then(shaped<LocalLearning>((l) => !!l.cloud && !!l.local && Array.isArray(l.by_machine)))),
  notify: () => maybe(request<LocalNotify>("/api/local-runs/notifications").then(shaped<LocalNotify>((n) => !!n.grid && !!n.quiet)).then((n) => ({ ...n, version: n.version ?? 0 }))),
  notifyHealth: () => request<{ channels: ChannelHealth[] }>("/api/local-runs/notifications/health"),
  notifyTest: (channel: "desktop" | "push" | "email") =>
    request<TestAnswer>("/api/local-runs/notifications/test", { method: "POST", body: JSON.stringify({ channel }) }),
  notifyTestStatus: (id: string) => request<TestStatus>(`/api/local-runs/notifications/test/${enc(id)}`),
  /** Asks a Mac to open System Settings at CoderHelm's notifications; followed like a desktop test. */
  notifyOpenSettings: (device_id = "") =>
    request<TestAnswer>("/api/local-runs/notifications/open-settings", { method: "POST", body: JSON.stringify({ device_id }) }),
  /** A run's permission asks, newest first. */
  runAsks: (runId: string) => request<{ asks: Ask[] }>(`/api/runs/${enc(runId)}/local/asks`).then((l) => (Array.isArray(l?.asks) ? l.asks : [])),
  /** The person's recent asks across their runs, newest first. */
  myAsks: () => request<{ asks: Ask[] }>("/api/local-runs/asks").then((l) => (Array.isArray(l?.asks) ? l.asks : [])),
  answerAsk: (runId: string, askId: string, answer: "once" | "always" | "deny") =>
    request<Ask>(`/api/runs/${enc(runId)}/local/asks/${enc(askId)}`, { method: "POST", body: JSON.stringify({ answer }) }),
  /** The bell's lines; null from a server without the inbox. */
  /** `active`: someone is using CoderHelm in this tab. */
  inbox: (active = false) => maybe(request<Inbox>(`/api/local-runs/inbox${active ? "?active=true" : ""}`).then(shaped<Inbox>((i) => Array.isArray(i.items)))),
  /** Marks lines read; none named marks them all. */
  inboxRead: (ids: string[] = []) =>
    request<Inbox>("/api/local-runs/inbox/read", { method: "POST", body: JSON.stringify({ ids }) }).then(shaped<Inbox>((i) => Array.isArray(i.items))),
  saveNotify: (n: LocalNotify) =>
    request<LocalNotify>("/api/local-runs/notifications", { method: "PUT", body: JSON.stringify(n), headers: { "If-Match": String(n.version) } }),
};

// ── Words ─────────────────────────────────────────────────────────────

/** One line per readiness reason (the gateway's `Readiness::line`). */
export function readinessLine(code: Readiness | undefined, repo?: string, tool?: string): string {
  switch (code) {
    case "claude_missing": return "Claude Code isn't installed.";
    case "claude_signed_out": return "Claude is signed out for CoderHelm runs.";
    case "claude_plan_not_allowed": return "Your team doesn't allow CoderHelm runs on this kind of Claude account.";
    case "claude_too_old": return "Claude Code is too old for runs on this machine.";
    case "claude_too_new": return "This Claude Code version has a known issue with CoderHelm runs.";
    case "sandbox_unavailable": return "The Claude sandbox can't start on this machine.";
    case "no_github_link": return "Link your GitHub account first.";
    case "repo_no_access": return `You can't read ${repo ?? "this repo"} on GitHub.`;
    case "toolchain_missing": return `${repo ?? "A repo"} needs ${tool ?? "a tool this machine doesn't have"}.`;
    case "disk_low": return "Less than 5 GB free.";
    case "disk_not_encrypted": return "Your team requires disk encryption.";
    case "runner_crashing": return "The CoderHelm app on this machine keeps stopping.";
    case "runner_too_old": return "The CoderHelm app on this machine needs an update. It updates by itself between runs.";
    case "running_as_root": return "Run CoderHelm as your own user, not root.";
    case "plan_limit": return "Your Claude plan hit its limit.";
    default: return "It can't take tickets right now.";
  }
}

/** The one line that fixes a readiness reason, run on the machine. */
export function readinessFix(code: Readiness | undefined, tool?: string): string | null {
  switch (code) {
    case "claude_missing": return "curl -fsSL https://claude.ai/install.sh | bash";
    case "claude_signed_out": return "coderhelm claude-login";
    case "claude_too_old": return "claude update";
    case "runner_too_old":
    case "runner_crashing": return "coderhelm update";
    case "toolchain_missing": return tool && /pnpm/.test(tool) ? "corepack enable && corepack prepare pnpm@latest --activate" : "coderhelm fix";
    case "no_github_link": return null;
    case "running_as_root": return "coderhelm setup";
    default: return "coderhelm fix";
  }
}

export function osWord(os: Os): string {
  return os === "macos" ? "macOS" : os === "wsl" ? "Windows (WSL)" : os === "linux" ? "Linux" : "Other";
}

export function authWord(a: AuthKind): string {
  return a === "org_plan" ? "Team or Enterprise seat" : a === "personal_plan" ? "Personal plan" : a === "api_key" ? "API key" : a === "cloud_provider" ? "Bedrock or Vertex" : "Signed in";
}

/** "MacBook" for "Dana's MacBook"; a name with no owner stays itself. */
export function shortMachine(name: string): string {
  const i = name.indexOf("'s ");
  return i >= 0 ? name.slice(i + 3) : name;
}

/** The machine a person's tickets go to now: the first ready one, else the first. */
export function mainMachine(me: Pick<Me, "machines">): Machine | null {
  const live = me.machines.filter((m) => m.state !== "removed" && m.state !== "left");
  return live.find((m) => m.state === "ready") ?? live[0] ?? null;
}

/** Where every install serves the runner's install script (the gateway's `runner::INSTALL_PATH`). */
export const RUNNER_INSTALL_PATH = "/api/runner/install.sh";

/** The install commands. `install_command` from the server wins for macOS and Linux (a self-hosted install serves /api/runner/install.sh). */
export function installCommands(serverCommand: string) {
  // Every install serves the script itself, under /api so it reaches the API on every deployment.
  const api = apiOrigin();
  const one = serverCommand || `curl -fsSL ${api}${RUNNER_INSTALL_PATH} | sh -s -- --server ${api}`;
  return {
    macos: one,
    linux: one,
    wsl: `wsl -- ${one}`,
    brew: "brew tap coderhelm/tap && brew trust coderhelm/tap && brew install coderhelm && coderhelm setup",
    plugin: "/coderhelm:runner install",
  };
}

// ── Local services (Docker owned by the runner, never by Claude) ──────

export type Engine = "docker_desktop" | "colima" | "orbstack" | "podman" | "rootless" | "docker_engine";
export type EngineChoice = "auto" | "docker_desktop" | "colima" | "orbstack" | "podman";

/** The team's block, `local_runs.services`. */
export interface ServicesPolicy {
  on: boolean;
  /** Image patterns: `docker.io/library/*`, `ghcr.io/acme/*`. */
  registries: string[];
  builds: boolean;
  max_cpus: number;
  max_memory_gb: number;
  max_disk_gb: number;
  max_minutes: number;
  engines: Engine[];
  require_isolated_engine: boolean;
  /** "Run job steps in the job's own container". */
  job_container: boolean;
}

export const SERVICES_DEFAULTS: ServicesPolicy = {
  on: true,
  registries: ["docker.io/library/*"],
  builds: true,
  max_cpus: 4,
  max_memory_gb: 4,
  max_disk_gb: 10,
  max_minutes: 30,
  engines: ["docker_desktop", "colima", "orbstack", "podman"],
  require_isolated_engine: false,
  job_container: true,
};

/** A person's choice for one repo on one machine. */
export interface RepoServices {
  repo: string;
  on: boolean;
  engine: EngineChoice;
  cpus: number;
  memory_gb: number;
  disk_gb: number;
  pull: "team" | "never";
}

export interface ServiceUse {
  name: string;
  image: string;
  digest?: string;
  state: string;
  port?: string;
  memory_mb: number;
  peak_memory_mb: number;
  emulated?: boolean;
}

/** What a round's services came to, from the runner's `services` progress summary. */
export interface ServicesUsed {
  state: "running" | "stopped" | "refused" | "unavailable";
  engine?: string;
  source?: string;
  services: ServiceUse[];
  limits: { cpus: number; memory_gb: number; disk_gb: number; max_minutes: number };
  minutes: number;
  disk_mb: number;
  note?: string;
  ready_seconds: number;
}

/** Docker as the runner found it on a machine (only while the person has services on). */
export interface DockerFound {
  state: "running" | "not_running" | "not_installed";
  engine?: string;
}

export const ENGINE_WORD: Record<Engine, string> = {
  docker_desktop: "Docker Desktop",
  colima: "Colima",
  orbstack: "OrbStack",
  podman: "Podman",
  rootless: "Docker (rootless)",
  docker_engine: "Docker Engine",
};

/** A registry pattern as people read it: `docker.io/library/*` is "Docker Hub official images". */
export function registryWord(p: string): string {
  const t = p.trim().replace(/\/?\*$/, "");
  if (t === "docker.io/library" || t === "library") return "Docker Hub official images";
  if (t === "docker.io") return "Docker Hub";
  return t.replace(/^docker\.io\//, "Docker Hub ");
}
