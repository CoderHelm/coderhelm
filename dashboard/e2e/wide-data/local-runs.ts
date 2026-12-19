import type { Handler } from "./index";
import { REPO, TITLE, TOKEN } from "./long";
import { machine, me, policy, runLocal } from "../local-runs-mock";

// Local runs (`/api/local-runs/*`, `/api/runs/{id}/local`) with long machine
// names, repos and titles, so Your machine, its settings, the consent page,
// the admin page, For you, Learning and the run page wrap instead of
// scrolling sideways.

const NAME = `Dana's ${TOKEN}`;
const wide = (m: ReturnType<typeof machine>) => ({ ...m, machine_name: NAME, person_name: TITLE, repos: [{ repo: REPO, ready: false, code: "toolchain_missing", tool: TOKEN }, { repo: REPO, ready: true }] });

export const localRunsData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/local-runs/me") {
    const m = me({ machines: [wide(machine({ state: "not_ready", readiness: ["toolchain_missing"] })), wide(machine({ device_id: "dev_2", state: "offline" }))] });
    return {
      ...m,
      install_command: `curl -fsSL https://${TOKEN}.example.com/api/runner/install.sh | sh`,
      queue: [{ run_id: "r_1", ticket_key: "ENG-142", title: TITLE, task: 2, of: 5, task_title: TITLE, minutes: 16 }, { run_id: "r_2", ticket_key: "ENG-142", title: TITLE }],
      recent: [{ run_id: "r_3", ticket_key: "ENG-142", title: TITLE, outcome: "merged", at: "2026-01-14T10:00:00Z" }],
      settings: { ...(m.settings as object), repos: [REPO], allowed_commands: { dev_mac: [{ shape: TOKEN, repo: REPO, note: TITLE, on: true }] } },
    };
  }
  // Permission asks: a long command and a long host, waiting.
  const asks = [
    { ask_id: "01JASKWIDE1", run_id: "run_412", ticket_key: "ACME-412", repo: REPO, device_id: "dev_mac", machine_name: NAME, round: 1, kind: "command", subject: `${TOKEN} --${TOKEN}`, can_always: true, asked_at: "2026-12-16T10:00:00Z", deadline: "2026-12-16T10:10:00Z", answer: "pending" },
    { ask_id: "01JASKWIDE2", run_id: "run_412", ticket_key: "ACME-412", repo: REPO, device_id: "dev_mac", machine_name: NAME, round: 1, kind: "domain", subject: `${TOKEN.toLowerCase()}.example.com`, learned: true, can_always: true, asked_at: "2026-12-16T10:01:00Z", deadline: "2026-12-23T10:01:00Z", answer: "pending" },
  ];
  if (path === "/api/local-runs/asks") return { asks };
  if (/^\/api\/runs\/[^/]+\/local\/asks$/.test(path)) return { asks };
  if (path === "/api/local-runs/plan") {
    return {
      run_id: "run_412", ticket: "ENG-142", repo: REPO, plan_version: TOKEN, summary: TITLE, rationale: TITLE,
      deviations: [{ round: 1, task: TOKEN, change: `${TITLE} ${TOKEN}`, why: TOKEN, plan_version: TOKEN, at: "2026-01-14T10:00:00Z" }],
    };
  }
  if (path === "/api/local-runs/policy") return policy({ repos: [REPO], allowable_commands: [{ shape: TOKEN, repo: REPO, note: TITLE }] });
  // "Where work runs": every kind, two machines with long names, a row whose
  // owner turned the kind off.
  if (path === "/api/local-runs/work-routes") {
    const kinds = ["assigned", "unassigned", "security", "aws_vulnerability", "alert", "flaky_test", "ci_and_review", "maintenance", "voyage"];
    const machines = [
      { device_id: "dev_mac", machine_name: NAME, person_name: TITLE, state: "ready", team_work: ["security", "alert"] },
      { device_id: "dev_2", machine_name: NAME, person_name: TITLE, state: "offline", team_work: [] },
    ];
    return {
      machines,
      rows: kinds.map((kind) => ({
        kind, label: TITLE, has_assignee: kind === "assigned" || kind === "voyage" || kind === "ci_and_review", default: kind !== "security" && kind !== "alert",
        place: kind === "security" || kind === "alert" ? "machine" : kind === "assigned" || kind === "voyage" ? "assignee" : "cloud",
        ...(kind === "security" || kind === "alert" ? { device_id: kind === "security" ? "dev_mac" : "dev_2", machine_name: NAME, person_name: TITLE, set_by: TITLE } : {}),
        ...(kind === "alert" ? { problem: `${TITLE} turned this kind off on ${NAME}: ${TOKEN}` } : {}),
      })),
    };
  }
  // "Run on" on every Fix button: the cloud, my machine, and team machines
  // with long names, a long reason and the allow action, so the menu wraps.
  if (path === "/api/local-runs/run-on") {
    return {
      kind: "security",
      can_choose: true,
      default: "machine:dev_mac",
      default_label: NAME,
      options: [
        { value: "cloud", label: "CoderHelm cloud", group: "cloud", default: false, disabled: false },
        { value: "machine:dev_mine", label: NAME, group: "mine", machine_name: NAME, person_name: TITLE, status: "online", default: false, disabled: true, why: `You haven't allowed security fixes on this ${NAME}`, can_allow: true },
        { value: "machine:dev_mac", label: NAME, group: "team", machine_name: NAME, person_name: TITLE, status: "busy", default: true, disabled: false },
        { value: "machine:dev_2", label: NAME, group: "team", machine_name: NAME, person_name: TITLE, status: "offline", default: false, disabled: true, why: `No repo picked for ${REPO}` },
      ],
    };
  }
  if (path === "/api/local-runs/machines") return [wide(machine({ state: "not_ready", readiness: ["claude_too_old"] })), wide(machine({ device_id: "dev_2", state: "paused" }))];
  if (path.startsWith("/api/local-runs/enrol/")) {
    return { request_id: "req_1", machine_name: NAME, os_user: TOKEN, os: "macos", match_code: "4821", team_name: TITLE, github_linked: true, local_runs_on: true, state: "pending", expires_at: "2026-01-14T10:10:00Z" };
  }
  if (path === "/api/local-runs/foryou") {
    return {
      running: [{ run_id: "r_1", ticket_key: "ENG-142", title: TITLE, task: 2, of: 5, line: TOKEN, executor: "local", machine_name: NAME }],
      elsewhere: [{ run_id: "r_2", ticket_key: "ENG-142", title: TITLE, task: 1, of: 3, line: "", executor: "local", machine_name: NAME, fallback_at: "2026-01-14T10:10:00Z" }],
    };
  }
  if (path === "/api/local-runs/learning") {
    const pool = { runs: 120, merged: 97, first_try: 84, rounds: 1.3, minutes_to_pr: 22, reverted: 2, tokens_per_merge: 61_000, status: "even", note: TITLE };
    return { cloud: pool, local: { ...pool, status: "trying", machines: 4 }, by_machine: [{ machine_name: NAME, person_name: TITLE, runs: 14, merged: 12, first_try: 11, rounds: 1.1, reverted: 0 }], findings: [{ title: TITLE, body: TOKEN }] };
  }
  if (path === "/api/local-runs/notifications") {
    const row = { desktop: true, push: true, email: false, digest: false };
    const moments = ["plan_ready", "needs_answer", "ask_start", "started", "pr_ready", "review_findings", "ci_failed", "fixed", "machine_off", "limit", "moved_to_cloud", "failed"];
    return { grid: Object.fromEntries(moments.map((m) => [m, row])), quiet: { on: true, from: "19:00", to: "08:30", urgent_through: false }, digest: { on: true, at: "08:30" }, time_zone: "America/New_York", version: 1 };
  }
  if (path === "/api/local-runs/push/key") return { available: true, public_key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" };
  if (path === "/api/local-runs/notifications/health") {
    return { channels: [{ channel: "desktop", target: NAME, state: "failed", last_fail_reason: TOKEN, last_fail_at: "2026-01-14T10:10:00Z" }, { channel: "push", target: TITLE, state: "delivered", last_ok_what: TITLE, last_ok_at: "2026-01-14T10:10:00Z" }, { channel: "email", target: TITLE, state: "delivered", last_ok_what: TITLE, last_ok_at: "2026-01-14T10:10:00Z" }] };
  }
  // The bell in the top bar: long lines, more than 9 unread.
  if (path === "/api/local-runs/inbox") {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, kind: "needs_answer", ticket_key: TOKEN, run_id: `r_${i}`, title: `${TOKEN} needs your answer`, body: TITLE, link: `/runs/detail?id=r_${i}`, at: "2026-01-14T10:00:00Z", read: i > 10 }));
    return { items, unread: 11, on: true };
  }
  if (/^\/api\/runs\/[^/]+\/local$/.test(path)) return { ...runLocal(), machine_name: NAME, person_name: TITLE };
  return undefined;
};
