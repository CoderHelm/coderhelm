import { partPicture } from "./shot-colors";
import type { Page, Route } from "@playwright/test";

// Local runs, mocked: invented team acme, Dana Ortiz and her machines
// "Dana's MacBook" and "dana-linux", ticket ACME-412 in acme/web. Shaped as
// the gateway's contract (dashboard/src/lib/local-runs.ts).

export const NOW = Date.now();
export const iso = (minsAgo: number) => new Date(NOW - minsAgo * 60_000).toISOString();

export const TASKS = [
  "Add the saved_carts table",
  "Add the Save for later button",
  "Show saved carts on the account page",
  "Test saving and restoring a cart",
  "Update the cart docs",
];

export function machine(over: Record<string, unknown> = {}) {
  return {
    device_id: "dev_mac",
    machine_name: "Dana's MacBook",
    os: "macos",
    os_user: "dana",
    person_id: "u_dana",
    person_name: "Dana Ortiz",
    runner_version: "0.4.2",
    claude_version: "2.4.0",
    auth: "personal_plan",
    state: "ready",
    readiness: [],
    repos: [
      { repo: "acme/web", ready: true },
      { repo: "acme/api", ready: true },
      { repo: "acme/billing", ready: false },
    ],
    last_seen: iso(0),
    running: [{ run_id: "run_412", ticket_key: "ACME-412" }],
    created_at: iso(60 * 24 * 20),
    ...over,
  };
}

export const LINUX = machine({ device_id: "dev_linux", machine_name: "dana-linux", os: "linux", state: "offline", last_seen: iso(60 * 48), running: [] });

export function me(over: Record<string, unknown> = {}) {
  return {
    team: { policy_on: true, paused: false, fallback_minutes: 10 },
    settings: {
      open_window: true, on: true, repos: ["acme/web", "acme/api", "acme/billing"], fixes: "always", limit: "ask", pause_on_low_battery: true, slots: 1, paused: false, version: 3,
      ask_before_start: false,
      machine_offline: {},
      allowed_commands: { dev_mac: [{ shape: "docker compose up *", repo: "acme/web", note: "from the repo's compose file", on: false }] },
      preferred_machine: { pick: "last_used" },
    },
    machines: [machine(), LINUX],
    github_linked: true,
    install_command: "curl -fsSL https://coderhelm.com/install | sh",
    queue: [
      { run_id: "run_412", ticket_key: "ACME-412", title: "Let shoppers save a cart for later", task: 2, of: 5, task_title: "Add the Save for later button", minutes: 16 },
      { run_id: "run_417", ticket_key: "ACME-417", title: "Fix the cart badge count" },
      { run_id: "run_421", ticket_key: "ACME-421", title: "Show a toast when a saved cart is restored" },
    ],
    recent: [
      { run_id: "run_405", ticket_key: "ACME-405", title: "Add an address book", outcome: "pr_open", at: iso(120) },
      { run_id: "run_399", ticket_key: "ACME-399", title: "Retry failed card payments", outcome: "merged", at: iso(60 * 26) },
      { run_id: "run_396", ticket_key: "ACME-396", title: "Show order notes in emails", outcome: "moved", at: iso(60 * 72) },
      { run_id: "run_391", ticket_key: "ACME-391", title: "Split the invoice export", outcome: "merged", at: iso(60 * 96) },
    ],
    stats: { runs_30d: 14, merged_30d: 12, first_try: 11 },
    admin_name: "Priya Nair",
    email: "dana@acme.dev",
    ...over,
  };
}

export function policy(over: Record<string, unknown> = {}) {
  return {
    mode: "allow", repos: ["acme/web", "acme/api", "acme/billing"], people: [], roles: [], fallback: "wait_then_cloud", fallback_minutes: 10, max_hold_hours: 16,
    fix_rounds: "local_ok", max_fix_rounds_per_pr_day: 3, max_fix_rounds_per_person_day: 10, allowed_auth: [], keep_sessions: false, keep_clones: true,
    require_disk_encryption: true, min_claude_version: "2.3.0", min_runner_version: "0.4.0", queue: "queue", queue_cap: 5, knowledge_bases: [], unlocked_paths: [],
    max_turns: 200, wall_minutes: 60, stall_minutes: 15, isolation: "sandbox",
    allowable_commands: [{ shape: "docker compose up *", repo: "acme/web", note: "from the repo's compose file" }, { shape: "curl https://schemas.acme.dev/*", repo: "acme/web", note: "your team allows network for this host" }],
    ...over,
  };
}

const ev = (seq: number, minsAgo: number, kind: string, rest: Record<string, unknown> = {}) => ({ seq, at: iso(minsAgo), kind, ...rest });

/** A local run's progress, from start to the current task. */
export function progress(done: number, current: number | null, last = 0) {
  const out: Record<string, unknown>[] = [ev(1, 16, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true })];
  let seq = 2;
  for (let i = 1; i <= done; i++) out.push(ev(seq++, 16 - i * 6, "plan_task", { task_id: String(i), status: "done" }));
  if (current) {
    out.push(ev(seq++, Math.max(last + 1, 4), "plan_task", { task_id: String(current), status: "started" }));
    out.push(ev(seq++, last + 1, "editing", { paths: ["web/src/cart/SaveForLater.tsx"], count: 3 }));
    out.push(ev(seq++, last, "tests", { passed: 212, failed: 2, skipped: 0, framework: "jest", ok: false }));
  }
  out.push(ev(seq++, last, "usage", { input_tokens: 30_000, output_tokens: 11_000, turns: 12, minutes: 16 }));
  return out;
}

/** The run page's "Where follow-ups run" card for ACME-412, started on Dana's MacBook. */
export function follow(over: Record<string, unknown> = {}) {
  return {
    goes_to: "origin_machine", origin_executor: "local", machine: "Dana's MacBook", machine_state: "ready",
    if_off: "wait_then_cloud", if_off_minutes: 10, max_hold_hours: 16, busy_wait_minutes: 30,
    pr_rounds_today: 2, max_pr_rounds: 3, person_rounds_today: 4, max_person_rounds: 10, run_choice: "", pending: null, can_act: true,
    ...over,
  };
}

/** A round that finished on the machine an hour ago: every task done. */
export function finishedProgress() {
  const out: Record<string, unknown>[] = [ev(1, 90, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true })];
  for (let i = 1; i <= 5; i++) out.push(ev(i + 1, 90 - i * 8, "plan_task", { task_id: String(i), status: "done" }));
  out.push(ev(7, 48, "usage", { input_tokens: 52_000, output_tokens: 20_000, turns: 31, minutes: 47 }));
  return out;
}

export function runLocal(over: Record<string, unknown> = {}) {
  return {
    run_id: "run_412", executor: "local", route_reason: "assignee_runner", state: "running", person_name: "Dana Ortiz", machine_name: "Dana's MacBook",
    round: 0, epoch: 1, progress: progress(1, 2), gate: [], trust: "", rounds: [], can_choose_local: true,
    ...over,
  };
}

/** The run page's own record for ACME-412. */
export function runDetail(over: Record<string, unknown> = {}) {
  return {
    run_id: "run_412", status: "running", title: "Let shoppers save a cart for later", repo: "acme/web", ticket_id: "ACME-412", ticket_source: "jira",
    created_at: iso(16), updated_at: iso(0), steps: [], pass_history: [], current_pass: "implement", files_modified: [], progress_notes: [],
    ...over,
  };
}

/** "Work on it in Claude Code", as the server sends it for the run's own person. */
export const claudeHere = (over: Record<string, unknown> = {}) => ({ machine: "Dana's MacBook", can_open: true, give_back: "branch", ...over });

/** The run's Mac is still writing its plan, and Dana may take it over. */
const stillPlanning = (over: Record<string, unknown> = {}) => ({
  local: runLocal({
    progress: [], rounds: [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(3) }],
    claude: claudeHere({ planning: true, give_back: "not", ...over }),
  }),
  run: { current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "Plan on this Mac too is on", machine: "Dana's MacBook", folder: "", choice: "", state: "running" } },
});

/** The run is with Dana, and her Mac says this about its copy. */
const withDana = (over: Record<string, unknown>) => ({
  local: runLocal({ state: "taken_over", progress: progress(2, null, 3), claude: claudeHere(over) }),
  run: { status: "needs_input" },
});

/** Dana's runs wait for her Mac, whatever the team chose. */
const STAYS = { settings: { ...me().settings, machine_offline: { dev_mac: "wait" } } };

/** Every state the specs and the shots open, keyed by the mockup's name. */
export const RUN_STATES: Record<string, { local: Record<string, unknown>; run?: Record<string, unknown>; me?: Record<string, unknown> }> = {
  "r05-running": { local: runLocal() },
  "awaiting-start": { local: runLocal({ state: "awaiting_start", progress: [], fallback_at: iso(-2) }) },
  "interrupted-work-sent": { local: runLocal({ state: "awaiting_start", work_sent: true, end_code: "R-INTERRUPTED", progress: [], fallback_at: undefined }) },
  "clashes-work-sent": { local: runLocal({ state: "awaiting_start", work_sent: true, end_code: "R-SENT-CLASHES", stays_because: "its runs stay on the machine", progress: [], fallback_at: undefined }), me: STAYS },
  "clashes-fix-round": { local: runLocal({ state: "awaiting_start", work_sent: true, end_code: "R-SENT-CLASHES", stays_because: "its runs stay on the machine", progress: [], fallback_at: undefined, rounds: [{ round: 1, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "failed", started_at: iso(9) }], round: 1, follow: follow({ pending: { round: 1, kind: "ci_fix", state: "waiting_for_machine", what: "CI fix", asked_at: iso(3) } }) }), me: STAYS },
  "clashes-token-limit": { local: runLocal({ state: "awaiting_start", work_sent: true, end_code: "R-SENT-CLASHES", stays_because: "the team's monthly limit for new tokens is reached", stays_until: "2027-01-01T00:00:00Z", progress: [], fallback_at: undefined }) },
  "new-round-after-interrupted": { local: runLocal({ state: "awaiting_start", end_code: "R-INTERRUPTED", progress: [], fallback_at: iso(-20), round: 1, rounds: [{ round: 1, kind: "review_fix", executor: "cloud", route_reason: "chosen", state: "done", started_at: iso(30) }], follow: follow({ pending: { round: 2, kind: "review_fix", state: "offered", what: "2 review findings", asked_at: iso(3), cloud_at: iso(-20) } }) }) },
  "fix-round-too-old": { local: runLocal({ state: "awaiting_start", work_sent: true, progress: [], fallback_at: undefined, round: 1, rounds: [{ round: 1, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "failed", started_at: iso(9) }], follow: follow({ pending: { round: 1, kind: "ci_fix", state: "waiting_for_machine", what: "CI fix", asked_at: iso(3) } }) }) },
  "interrupted-goes-on": { local: runLocal({ state: "awaiting_start", end_code: "R-INTERRUPTED", progress: [], fallback_at: undefined }) },
  "work-not-fetched": { local: runLocal({ state: "awaiting_start", end_code: "R-SENT-NOT-GOT", stays_because: "its runs stay on the machine", progress: [], fallback_at: undefined }), me: STAYS },
  "plan-limit-work-sent": { local: runLocal({ state: "awaiting_start", work_sent: true, end_code: "R-PLAN-LIMIT", progress: [], fallback_at: iso(-20) }) },
  "r04-queued": { local: runLocal({ state: "queued", progress: [] }) },
  "r03-offline-at-assign": { local: runLocal({ state: "waiting_for_machine", progress: [], fallback_at: iso(-8) }), me: { machines: [machine({ state: "offline", last_seen: iso(22), running: [] }), LINUX] } },
  "waits-default-not-ready": {
    local: runLocal({ state: "waiting_for_machine", progress: [], fallback_at: undefined }),
    me: { team: { policy_on: true, paused: false }, machines: [machine({ state: "not_ready", readiness: ["disk_not_encrypted"], running: [] }), LINUX] },
  },
  "waits-default-asleep": { local: runLocal({ state: "waiting_for_machine", progress: [], fallback_at: undefined }), me: { team: { policy_on: true, paused: false }, machines: [machine({ state: "offline", last_seen: iso(40), running: [] }), LINUX] } },
  "r06-stalled": { local: runLocal({ state: "stopped_reporting", progress: progress(1, 2, 6), fallback_at: iso(-4) }) },
  "r07-needs-answer": {
    local: runLocal({ state: "needs_answer", progress: [...progress(2, 3, 3), ev(30, 3, "waiting", { questions: 1 })] }),
    run: {
      status: "needs_input",
      questions: [{
        id: "q1",
        question: "When a shopper restores a saved cart, which prices should it use?",
        why: "Asked at task 3, Show saved carts on the account page. The cart page reprices on load, but the saved cart keeps the old totals.",
        suggestions: ["Today's prices", "The prices when it was saved"],
        default_answer: "Today's prices",
        default_at: new Date(new Date(NOW).setHours(24 + 9, 0, 0, 0)).toISOString(),
      }],
    },
  },
  "r09-moved-to-cloud": {
    local: runLocal({ state: "moved_to_cloud", executor: "cloud", route_reason: "assignee_offline_waited", progress: progress(2, null, 14), rounds: [{ round: 1, kind: "continue", executor: "cloud", route_reason: "assignee_offline_waited", state: "working", started_at: iso(4) }] }),
    me: { machines: [machine({ state: "offline", last_seen: iso(14), running: [] }), LINUX] },
  },
  "r09b-moved-signed-out": {
    local: runLocal({ state: "moved_to_cloud", executor: "cloud", route_reason: "runner_not_ready", end_code: "R-CLAUDE-SIGNED-OUT", progress: progress(2, null, 14), rounds: [{ round: 1, kind: "continue", executor: "cloud", route_reason: "runner_not_ready", state: "working", started_at: iso(4) }] }),
  },
  "r09c-moved-secret-in-change": {
    local: runLocal({ state: "moved_to_cloud", executor: "cloud", route_reason: "runner_not_ready", end_code: "R-SECRET-IN-CHANGE", progress: progress(3, null, 6), rounds: [{ round: 1, kind: "continue", executor: "cloud", route_reason: "runner_not_ready", state: "working", started_at: iso(2) }] }),
  },
  "r12-blocked-command": { local: runLocal({ progress: [...progress(2, 3, 1), ev(40, 1, "blocked", { class: "network", tool: "Bash", first_word: "curl" })] }), run: { status: "failed" } },
  "r14-missing-toolchain": {
    local: runLocal({ state: "waiting_for_machine", progress: [], fallback_at: iso(-9) }),
    me: { machines: [machine({ state: "not_ready", readiness: ["toolchain_missing"], repos: [{ repo: "acme/web", ready: false, code: "toolchain_missing", tool: "pnpm 9" }] }), LINUX] },
  },
  "r16-claude-signed-out": {
    local: runLocal({ state: "waiting_for_machine", progress: [], fallback_at: iso(-9) }),
    me: { machines: [machine({ state: "not_ready", readiness: ["claude_signed_out"] }), LINUX] },
  },
  "assigned-elsewhere": { local: runLocal({ state: undefined, executor: "cloud", route_reason: "assigned_by_other", assigned_by: "Sam Lee", progress: [], rounds: [{ round: 1, kind: "continue", executor: "cloud", route_reason: "assigned_by_other", state: "working", started_at: iso(6) }] }) },
  "r17-repo-not-allowed": { local: runLocal({ state: "moved_to_cloud", executor: "cloud", route_reason: "policy_denied", progress: [] }) },
  "r19-team-paused": { local: runLocal({ state: "moved_to_cloud", executor: "cloud", route_reason: "override_cloud", progress: progress(2, null, 2) }), me: { team: { policy_on: true, paused: true, paused_by: "Priya Nair", fallback_minutes: 10 } } },
  "r20-plan-limit": { local: runLocal({ state: "limit", resets_at: iso(-110), progress: [...progress(2, 3, 3), ev(50, 3, "limit", { status: "rejected", resets_at: iso(-110) })] }) },
  "r21-recheck-failed": { local: runLocal({ state: "check_failed", progress: progress(5, null, 6), trust: "" }) },
  "r22-review-fixes": {
    local: runLocal({
      state: "running", round: 1, progress: [ev(1, 6, "plan_task", { task_id: "f1", status: "done", note: "Add an index on saved_carts.user_id" }), ev(2, 2, "plan_task", { task_id: "f2", status: "started", note: "Keep the gift note when a cart is restored" })],
      rounds: [{ round: 1, kind: "review_fix", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(6) }],
    }),
    run: { status: "running", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" },
  },
  "held-files": { local: runLocal({ state: "held_files", progress: progress(5, null, 2), gate: [{ code: "out_of_scope", path: "web/src/theme.css", message: "The plan didn't name this file." }] }) },
  "held-files-three": { local: runLocal({ state: "held_files", progress: progress(5, null, 2), gate: ["web/src/theme.css", "web/src/checkout/summary/price-lines-with-discounts-and-taxes.tsx", "web/package.json"].map((path) => ({ code: "out_of_scope", path, message: "The plan didn't name this file." })) }) },
  "refused": { local: runLocal({ state: "refused", progress: progress(5, null, 2), gate: [{ code: "refused_path", path: ".github/workflows/ci.yml", message: "It edits .github/workflows/ci.yml, which runs can't change." }] }) },
  "r25-finished": { local: runLocal({ state: "pushed", progress: progress(5, null, 9), trust: "verified_on_coderhelm" }), run: { status: "completed", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" } },
  "taken-over": { local: runLocal({ state: "taken_over", progress: progress(2, null, 3) }), run: { status: "needs_input", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" } },
  "claude-can-open": { local: runLocal({ claude: claudeHere() }) },
  "claude-planning": stillPlanning(),
  "claude-planning-cant": stillPlanning({ no_push: { code: "several_repositories", message: "This run changes several repositories, and CoderHelm can only take back a run in one." } }),
  "claude-old-runner": { local: runLocal({ claude: claudeHere({ can_open: false, cant_open: "old_runner", give_back: "older" }) }) },
  "claude-opening": withDana({ step: "opening" }),
  "claude-open": withDana({ step: "open" }),
  "claude-kept": withDana({ step: "kept" }),
  "claude-back-asked": withDana({ step: "open", back_asked: true }),
  "claude-sending": withDana({ step: "sending" }),
  "claude-locked": withDana({ step: "not_opened", why: "locked" }),
  "claude-no-copy": withDana({ step: "not_opened", why: "failed", failed: "ACME-412 is yours, but its copy couldn't be made. GitHub didn't accept that computer's git sign-in for acme/web. Sign in to GitHub on that computer, then open Claude again.", no_copy: true }),
  "claude-no-copy-kept-work": withDana({ step: "not_opened", why: "failed", failed: "GitHub can't be reached from there now. Check that computer's internet connection, then open Claude again.", give_back: "not", no_push: { code: "kept_work", message: "You can't give it back from here: CoderHelm keeps work of this run that isn't on its branch yet. To get it, run coderhelm takeover with this ticket in a terminal on that machine. CoderHelm puts the work on the branch first, so your copy has it, and you can give it back from there. If that can't be done, it tells you when you give the run back." } }),
  "claude-turned-off": withDana({ step: "not_opened", why: "turned_off" }),
  "claude-back-asleep": { ...withDana({ step: "back_pressed", can_open: false, cant_open: "offline" }), me: { machines: [machine({ state: "offline", last_seen: iso(22), running: [] }), LINUX] } },
  "claude-cant-give-back": withDana({ step: "kept", give_back: "not", no_push: { code: "several_repositories", message: "This run changes several repositories, and CoderHelm can only take back a run in one." } }),
  "claude-back-failed": withDana({ step: "kept", back_failed: "CoderHelm is being updated and can't take a run back from its branch now. Try again in a few minutes.", back_again: true }),
  "claude-back-pressed": withDana({ step: "back_pressed" }),
  "claude-no-answer": withDana({ step: "no_answer" }),
  "claude-updating": withDana({ step: "kept", give_back: "not", no_push: { code: "updating", message: "CoderHelm is being updated and can't take a run back from its branch now. Try again in a few minutes." } }),
  "claude-offline": { ...withDana({ step: "kept", can_open: false, cant_open: "offline" }), me: { machines: [machine({ state: "offline", last_seen: iso(22), running: [] }), LINUX] } },
  "claude-waiting": withDana({ step: "kept", waiting: true }),
  "r06-asleep-followup": {
    local: runLocal({
      state: "pushed", round: 1, progress: finishedProgress(), trust: "verified_on_coderhelm",
      follow: follow({ machine_state: "asleep", pending: { round: 2, kind: "review_fix", state: "waiting_for_machine", what: "2 review findings", asked_at: iso(3), cloud_at: iso(-7) } }),
    }),
    run: { status: "awaiting_ci", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" },
    me: { machines: [machine({ state: "offline", last_seen: iso(40), running: [] }), LINUX] },
  },
  "r08-busy": {
    local: runLocal({
      state: "pushed", round: 1, progress: finishedProgress(), trust: "verified_on_coderhelm",
      follow: follow({ machine_state: "busy", pending: { round: 2, kind: "human_review", state: "queued_behind", what: "@coderhelm ask from Sam Lee", asked_at: iso(2), cloud_at: iso(-28), after_ticket: "ACME-415", ahead: 1, parts: 1 } }),
    }),
    run: { status: "awaiting_ci", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" },
    me: { machines: [machine({ running: [{ run_id: "run_415", ticket_key: "ACME-415" }] }), LINUX] },
  },
  "r29-not-set-up": { local: runLocal({ executor: "cloud", route_reason: "no_runner", state: undefined, machine_name: "", progress: [] }), me: { machines: [], queue: [], recent: [], stats: null } },
};

const OPENSPEC = { tasks: TASKS.map((t) => `- [ ] ${t}`).join("\n"), proposal: "", design: "", files: ["tasks.md"] };

export interface LocalDb {
  me: Record<string, unknown>;
  policy: Record<string, unknown>;
  machines: Record<string, unknown>[];
  run: Record<string, unknown> | null;
  local: Record<string, unknown> | null;
  calls: { method: string; path: string; body: unknown }[];
  role: string;
  /** The install can send Web Push (the Phone channel). */
  push?: boolean;
  /** The saved time zone ("" before the first visit). */
  timeZone?: string;
  /** Each channel's last delivery, in place of the default answer. */
  health?: Record<string, unknown>[];
  /** Permission asks across the person's runs (none unless a spec sets them). */
  asks?: Record<string, unknown>[];
  /** A desktop test: what "Send a test" answers, and what each status read answers in turn (the last one repeats). */
  desktopTest?: { answer?: Record<string, unknown>; statuses?: Record<string, unknown>[] };
  /** "Plan on": what the run page's choice answers (a 409 when the Mac can't take it); unset: it moves. */
  planOn?: { status: number; body: Record<string, unknown> };
  /** Why Claude can't open on the machine now, in the server's words. */
  openRefused?: string;
  /** The run as the page reads it after that refusal. */
  afterRefusal?: Record<string, unknown>;
  /** "Open settings on my Mac": its answer, each status read in turn (the last repeats), and the health rows once it opened. */
  openSettings?: { answer?: Record<string, unknown>; statuses?: Record<string, unknown>[]; healthAfter?: Record<string, unknown>[] };
  /** The bell's lines and whether local runs are on; unset: the server has no inbox. */
  inbox?: { items: { id: string; read: boolean; [k: string]: unknown }[]; on: boolean };
}

/** One permission ask, invented. */
export function ask(over: Record<string, unknown> = {}) {
  return {
    ask_id: "01JASK0001", run_id: "run_412", ticket_key: "ACME-412", repo: "acme/web", device_id: "dev_mac", machine_name: "Dana's MacBook", round: 1,
    kind: "domain", subject: "npm.registry.acme.dev", can_always: true, asked_at: iso(2), deadline: iso(-8), answer: "pending",
    ...over,
  };
}

/** Answers every API call the local runs pages make. `db` is live: a spec changes it to change the next answer. */
export async function mockLocal(page: Page, init: Partial<LocalDb> = {}): Promise<LocalDb> {
  const db: LocalDb = {
    me: me(),
    policy: policy(),
    machines: [
      { ...machine(), person_name: "Dana Ortiz" },
      { ...LINUX },
      machine({ device_id: "dev_sam", machine_name: "sam-thinkpad", os: "linux", person_id: "u_sam", person_name: "Sam Lee", claude_version: "2.3.6", last_seen: iso(1), running: [{ run_id: "run_433", ticket_key: "ACME-433" }] }),
      machine({ device_id: "dev_priya", machine_name: "Priya's MacBook Air", person_id: "u_priya", person_name: "Priya Nair", state: "paused", runner_version: "0.4.1", last_seen: iso(5), running: [] }),
      machine({ device_id: "dev_jun", machine_name: "jun-mbp", person_id: "u_jun", person_name: "Jun Park", state: "not_ready", readiness: ["claude_too_old"], claude_version: "2.2.9", runner_version: "0.3.1", last_seen: iso(60 * 20), running: [] }),
    ],
    run: runDetail(),
    local: runLocal(),
    calls: [],
    role: "admin",
    ...init,
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    db.calls.push({ method, path: p, body });
    if (p === "/api/me") return json(route, { user_id: "u_dana", team_id: "t_acme", github_login: "dana-ortiz", name: "Dana Ortiz", email: "dana@acme.dev", avatar_url: "", role: db.role });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_acme", org: "acme", status: "active", current: true }] });
    if (p === "/api/notifications") return json(route, { email_token_warning: true, email_weekly_summary: true });
    if (p === "/api/local-runs/me") return json(route, db.me);
    if (p === "/api/local-runs/asks") return json(route, { asks: db.asks ?? [] });
    const runAsks = p.match(/^\/api\/runs\/([^/]+)\/local\/asks$/);
    if (runAsks) return json(route, { asks: (db.asks ?? []).filter((a) => a.run_id === runAsks[1]) });
    const answerAsk = p.match(/^\/api\/runs\/([^/]+)\/local\/asks\/([^/]+)$/);
    if (answerAsk && method === "POST") {
      const choice = (body as { answer?: string })?.answer ?? "deny";
      const a = (db.asks ?? []).find((x) => x.ask_id === answerAsk[2]);
      if (!a) return json(route, { code: "invalid", message: "There's no such ask on this run." }, 404);
      const done: Record<string, unknown> = { ...a, answer: choice === "always" && !a.can_always ? "once" : choice, answered_at: iso(0), answered_in: "dashboard" };
      db.asks = (db.asks ?? []).map((x) => (x.ask_id === done.ask_id ? done : x));
      return json(route, done);
    }
    // The team's repos, for picking the ones a new machine runs. Invented.
    if (p === "/api/repos") {
      return json(route, { repos: ["acme/web", "acme/api", "acme/billing", "acme/mobile", "acme/docs"].map((name) => ({ name, enabled: name !== "acme/docs", ticket_source: "jira" })) });
    }
    // Where the run left its plan, for the run page's side card. Invented.
    if (p === "/api/local-runs/plan") {
      return json(route, {
        run_id: url.searchParams.get("run") ?? "run_412", ticket: "ACME-412", repo: "acme/web", plan_version: "plan-0123456789ab",
        deviations: [{ round: 1, task: "t2", change: "Rounded in the cart reducer", why: "The rounding helper is shared with invoices.", plan_version: "plan-0123456789ab", at: iso(9) }],
      });
    }
    if (p === "/api/local-runs/me/settings" && method === "PUT") {
      const s = { ...(body as Record<string, unknown>), version: Number((body as { version?: number })?.version ?? 0) + 1 };
      db.me = { ...db.me, settings: s };
      return json(route, s);
    }
    if (p === "/api/local-runs/policy" && method === "GET") return json(route, db.policy);
    if (p === "/api/local-runs/policy" && method === "PUT") {
      db.policy = body as Record<string, unknown>;
      return json(route, db.policy);
    }
    if (p === "/api/local-runs/machines") return json(route, db.machines);
    if (/^\/api\/local-runs\/machines\/[^/]+\/look$/.test(p) && method === "POST") return json(route, { looking: true });
    const pause = p.match(/^\/api\/local-runs\/machines\/([^/]+)\/pause$/);
    if (pause && method === "POST") {
      const paused = (body as { paused?: boolean })?.paused;
      db.machines = db.machines.map((m) => (m.device_id === pause[1] ? { ...m, state: paused ? "paused" : "ready" } : m));
      return json(route, db.machines.find((m) => m.device_id === pause[1]) ?? {});
    }
    const del = p.match(/^\/api\/local-runs\/machines\/([^/]+)$/);
    if (del && method === "DELETE") {
      db.machines = db.machines.map((m) => (m.device_id === del[1] ? { ...m, state: "removed" } : m));
      return json(route, { removed: true });
    }
    if (p === "/api/local-runs/kill") {
      const paused = (body as { paused?: boolean })?.paused ?? false;
      db.me = { ...db.me, team: { ...(db.me.team as object), paused, paused_by: paused ? "Dana Ortiz" : "" } };
      return json(route, { paused });
    }
    if (p === "/api/local-runs/send-link" || p === "/api/local-runs/ask-admin") return json(route, { sent: true, to: p.endsWith("link") ? "dana@acme.dev" : "Priya Nair" });
    if (p.startsWith("/api/local-runs/enrol/")) {
      const view = { request_id: "req_1", machine_name: "Dana's MacBook", os_user: "dana", os: "macos", match_code: "4821", team_name: "acme", github_linked: db.me.github_linked !== false, local_runs_on: true, state: method === "POST" ? ((body as { allow?: boolean })?.allow ? "allowed" : "denied") : "pending", expires_at: iso(-10) };
      return json(route, view);
    }
    if (p === "/api/local-runs/inbox" || p === "/api/local-runs/inbox/read") {
      if (!db.inbox) return json(route, { code: "not_found", message: "Not found" }, 404);
      if (method === "POST") {
        const ids = ((body as { ids?: string[] })?.ids ?? []);
        db.inbox.items = db.inbox.items.map((i) => (ids.length === 0 || ids.includes(i.id) ? { ...i, read: true } : i));
      }
      return json(route, { items: db.inbox.items.slice(0, 50), unread: db.inbox.items.filter((i) => !i.read).length, on: db.inbox.on });
    }
    if (p === "/api/local-runs/push/key") return json(route, db.push ? { available: true, public_key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" } : { available: false });
    if (p === "/api/local-runs/push/subscriptions" && method === "POST") return json(route, { id: "sub_1" });
    if (p === "/api/local-runs/notifications/health") {
      if (db.health) return json(route, { channels: db.health });
      return json(route, {
        channels: [
          { channel: "desktop", target: "Dana's MacBook", state: "delivered", last_ok_what: "CoderHelm test notification", last_ok_at: iso(20) },
          ...(db.push ? [{ channel: "push", target: "iPhone, Safari", state: "delivered", last_ok_what: "Plan ready: ACME-412", last_ok_at: iso(60) }] : []),
          { channel: "email", target: "dana@acme.dev", state: "failed", last_fail_reason: "The address bounced. Fix it in Your account.", last_fail_at: iso(-60 * 26) },
        ],
      });
    }
    if (p === "/api/local-runs/notifications/test") {
      const channel = (body as { channel?: string })?.channel;
      if (channel === "desktop") return json(route, db.desktopTest?.answer ?? { sent: true, line: "Sent to Dana's MacBook. Waiting for it to show...", id: "test:01JTEST" });
      return json(route, { sent: true, line: channel === "email" ? "Sent to dana@acme.dev." : "Sent to Mac, Chrome." });
    }
    if (p === "/api/local-runs/notifications/open-settings") {
      return json(route, db.openSettings?.answer ?? { sent: true, line: "Opening System Settings on Dana's MacBook: turn on Allow notifications for CoderHelm there.", id: "settings:01JOPEN" });
    }
    if (p.startsWith("/api/local-runs/notifications/test/") && decodeURIComponent(p).startsWith("/api/local-runs/notifications/test/settings:")) {
      const seq = db.openSettings?.statuses ?? [];
      const next = seq.length > 1 ? seq.shift() : seq[0];
      if (db.openSettings?.healthAfter && (next as { done?: boolean } | undefined)?.done !== false) db.health = db.openSettings.healthAfter;
      return json(route, next ?? { id: "settings:01JOPEN", done: true, machines: [{ name: "Dana's MacBook", state: "delivered", via: "settings" }] });
    }
    if (p.startsWith("/api/local-runs/notifications/test/")) {
      const id = decodeURIComponent(p.slice("/api/local-runs/notifications/test/".length));
      const seq = db.desktopTest?.statuses ?? [];
      const next = seq.length > 1 ? seq.shift() : seq[0];
      return json(route, next ?? { id, done: true, machines: [{ name: "Dana's MacBook", state: "delivered", via: "helper" }] });
    }
    if (p === "/api/local-runs/notifications") {
      if (method === "PUT") return json(route, { ...(body as object), version: Number((body as { version?: number })?.version ?? 0) + 1 });
      // The server's defaults: what needs you, and a finished pull request on the desktop.
      const now = (desktop: boolean, push: boolean) => ({ desktop, push });
      return json(route, {
        grid: {
          plan_ready: now(false, false),
          needs_answer: { ...now(true, true), email: true, digest: true },
          ask_start: { desktop: true },
          started: now(false, false),
          pr_ready: { ...now(true, false), digest: true },
          review_findings: now(false, false),
          ci_failed: now(false, false),
          fixed: now(false, false),
          machine_off: { ...now(false, true), digest: true },
          limit: now(true, true),
          moved_to_cloud: now(false, false),
          failed: { ...now(true, true), email: true, digest: true },
        },
        quiet: { on: true, from: "19:00", to: "08:00", urgent_through: true }, digest: { on: false, at: "08:30" }, time_zone: db.timeZone ?? "America/New_York", version: 2, defaults: 2,
      });
    }
    if (p === "/api/local-runs/learning") {
      return json(route, {
        cloud: { runs: 120, merged: 97, first_try: 101, rounds: 1.3, minutes_to_pr: 22, reverted: 2, tokens_per_merge: 61_000, status: "even", note: "The baseline. 118 settled, 2 provisional." },
        local: { runs: 31, merged: 26, first_try: 24, rounds: 1.2, minutes_to_pr: 31, reverted: 1, status: "trying", note: "Trying: 29 settled of the 40 it needs to call it. Scored on outcomes only, since tokens are on each person's plan.", machines: 4, local_pass: 97 },
        by_machine: [
          { machine_name: "Dana's MacBook", person_name: "Dana Ortiz", runs: 14, merged: 12, first_try: 11, rounds: 1.1, reverted: 0 },
          { machine_name: "dana-linux", person_name: "Dana Ortiz", runs: 3, merged: 3, first_try: 3, rounds: 1.0, reverted: 0 },
          { machine_name: "sam-thinkpad", person_name: "Sam Lee", runs: 6, merged: 5, first_try: 3, rounds: 1.5, reverted: 1 },
          { machine_name: "Priya's MacBook Air", person_name: "Priya Nair", runs: 8, merged: 6, first_try: 7, rounds: 1.1, reverted: 0 },
        ],
        findings: [
          { title: "Local runs pass their own checks more often than the re-check", body: "97% locally against 77% in a clean copy. 5 of 7 misses were a different node version than the repo's .nvmrc." },
          { title: "Laptop runs start their tests sooner on warm caches", body: "acme/api's dependencies were already installed on 4 of the 4 machines, so its tests started in under a minute." },
        ],
      });
    }
    if (p === "/api/local-runs/foryou") {
      return json(route, {
        running: [
          { run_id: "run_412", ticket_key: "ACME-412", title: "Let shoppers save a cart for later", task: 3, of: 5, line: "Waiting on your answer", executor: "local", machine_name: "Dana's MacBook" },
          { run_id: "run_417", ticket_key: "ACME-417", title: "Fix the cart badge count", task: 1, of: 5, line: "Adding the badge counter", executor: "local", machine_name: "Dana's MacBook" },
          { run_id: "run_421", ticket_key: "ACME-421", title: "Show a toast when a saved cart is restored", task: 0, of: 5, line: "", executor: "local", machine_name: "Dana's MacBook", awaiting_start: true },
        ],
        elsewhere: [
          { run_id: "run_409", ticket_key: "ACME-409", title: "Show stock on the wishlist", task: 2, of: 4, line: "", executor: "cloud" },
          { run_id: "run_430", ticket_key: "ACME-430", title: "Paginate the orders export", task: 1, of: 3, line: "", executor: "local", machine_name: "dana-linux", fallback_at: iso(-6) },
        ],
      });
    }
    if (/^\/api\/runs\/[^/]+\/answer$/.test(p) && method === "POST") return json(route, { posted: true, status: "queued", run_id: "run_412" }, 202);
    if (/^\/api\/runs\/[^/]+\/local\/follow-up$/.test(p) && method === "POST") {
      const action = (body as { action?: string })?.action;
      const local = (db.local ?? {}) as Record<string, unknown>;
      const f = (local.follow ?? {}) as Record<string, unknown>;
      const next = action === "cloud_now" ? { ...f, pending: null }
        : action === "follow_ups_to_cloud" ? { ...f, run_choice: "cloud", goes_to: "cloud" }
        : action === "follow_ups_to_machine" ? { ...f, run_choice: "", goes_to: "origin_machine" }
        : action === "next_on_my_machine" ? { ...f, run_choice: "local_once" }
        : { ...f, pending: f.pending ? { ...(f.pending as object), cloud_at: undefined } : null };
      db.local = { ...local, follow: next };
      return json(route, db.local);
    }
    if (/^\/api\/runs\/[^/]+\/local\/takeover$/.test(p) && method === "POST") {
      db.local = { ...(db.local as object), state: "taken_over" };
      return json(route, { message: "Dana Ortiz took over.", copy_on: "Dana's MacBook", branch: "coderhelm/ACME-412-save-cart", was_writing: true });
    }
    if (/^\/api\/runs\/[^/]+\/local\/open$/.test(p) && method === "POST") {
      if (db.openRefused) {
        if (db.afterRefusal) db.local = db.afterRefusal;
        return json(route, { code: "invalid", message: db.openRefused }, 409);
      }
      db.local = { ...(db.local as object), state: "taken_over", claude: claudeHere({ step: "opening" }) };
      return json(route, { run_id: "run_412", machine: "Dana's MacBook" });
    }
    if (/^\/api\/runs\/[^/]+\/local\/giveback$/.test(p) && method === "POST") {
      const claude = (db.local as { claude?: { no_copy?: boolean } } | null)?.claude;
      if (claude?.no_copy) return json(route, { message: "Nothing changed in the copy; CoderHelm goes on from the run's branch.", waiting_for: "" });
      return json(route, { message: "Dana's MacBook answers when it's next online. If no code changed in this round, the run goes on. If something did, your work stays there and you get the commands to push it.", waiting_for: "Dana's MacBook" });
    }
    if (/^\/api\/runs\/[^/]+\/local\/plan-on$/.test(p) && method === "POST") {
      if (db.planOn) return json(route, db.planOn.body, db.planOn.status);
      const on = (body as { on?: "mac" | "cloud" })?.on ?? "cloud";
      const run = (db.run ?? {}) as Record<string, unknown>;
      const pw = (run.plan_where ?? {}) as Record<string, unknown>;
      db.run = { ...run, plan_where: { ...pw, on, choice: on, reason: on === "mac" ? "chose_mac" : "chose_cloud", reason_words: on === "mac" ? "you chose your Mac for this run" : "you chose CoderHelm for this run", state: "waiting" } };
      return json(route, { on, state: "waiting" });
    }
    const where = p.match(/^\/api\/runs\/([^/]+)\/local\/(where|held|rating|start)$/);
    if (where) return json(route, db.local ?? {});
    if (/^\/api\/runs\/[^/]+\/local$/.test(p)) return db.local ? json(route, db.local) : json(route, { error: "not found" }, 404);
    if (/^\/api\/runs\/[^/]+\/openspec$/.test(p)) return json(route, OPENSPEC);
    if (/^\/api\/runs\/[^/]+$/.test(p) && db.run) return json(route, db.run);
    if (p.startsWith("/api/runs/") && db.run) return json(route, {}, 404);
    // Anything else is another mock's (For you, Navigator), registered before this one.
    return route.fallback();
  });
  return db;
}

/** Opens a run state by its mockup name. */
export async function openRunState(page: Page, name: string, run: Parameters<typeof runDetail>[0] = {}): Promise<LocalDb> {
  const s = RUN_STATES[name];
  const db = await mockLocal(page, { local: s.local, run: runDetail({ ...s.run, ...run }), me: me(s.me ?? {}) });
  await page.goto("/runs/detail?id=run_412");
  return db;
}

/** A screenshot of one part of the page (a test id, or `#id`) with a little room around it, taken from the whole page so sticky bars never cover it. */
export async function partShot(page: Page, testId: string, path: string) {
  await partPicture(page, testId.startsWith("#") ? page.locator(testId) : page.getByTestId(testId), path);
}
