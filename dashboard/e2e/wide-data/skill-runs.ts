import type { Handler } from "./index";
import { EMAIL, iso, REPO, SENTENCE, TOKEN } from "./long";

// Scheduled skill runs: a schedule whose every field is as long as it gets.

const SKILL = "weekly-traffic-report-for-every-site-with-week-over-week-comparison";
const TOOL = "count_requests_by_user_agent_and_bot_label_over_the_last_seven_days";
const SERVER = "observability-server-connected-with-a-very-long-identifier";

const schedule = {
  id: "01JSCHEDWIDE",
  skill_repo: REPO,
  skill_path: `skills/${SKILL}/SKILL.md`,
  skill_name: SKILL,
  cron: "23 7 * * MON,TUE,WED,THU,FRI",
  timezone: "America/Argentina/ComodRivadavia",
  paused: false,
  tools: [{ name: TOOL, server: `sandbox:${SERVER}`, tool: TOKEN }],
  auto_tools: true,
  stdio: [{ id: SERVER, source: { kind: "git", repo: REPO, commit: "4f1c2a9e8b7d6c5f4e3d2c1b0a9f8e7d6c5b4a39" }, command: ["node", "bin/server-mcp.js"], aws_account: "123456789012", env: {} }],
  resolution: {
    at: iso(60),
    tools: [{ name: TOOL, source: `sandbox:${SERVER}`, tool: TOKEN, risk: "read", basis: "model", why: SENTENCE }],
    missing: ["execute_a_query_against_a_service_nobody_connected_with_a_long_name"],
    servers: [],
    problems: [SENTENCE],
  },
  aws: { account: "123456789012", region: "ap-southeast-2", workgroup: TOKEN, max_gb: 30 },
  allow_writes: false,
  state_dirs: ["snapshots-of-every-week-kept-between-runs", TOKEN],
  budget: { max_tokens: 1_500_000, max_minutes: 30 },
  notify: { chat: "failure", issue_on_failure: true },
  instructions: SENTENCE,
  last_run: { run_id: "01JRUNWIDE", status: "needs_access", at: iso(60) },
  next_run: { at: iso(-600), label: "Mon 30 Nov 07:23 ART" },
};

// Automatic tasks on the same page: one of each kind, one turned off by CoderHelm.
const autoTask = (id: string, trigger: unknown, more: object = {}) => ({
  id, name: SENTENCE.slice(0, 80), text: SENTENCE, repo: REPO, plan_first: false, cloud: false, trigger, per_day: 3, on: true, owner_name: EMAIL, off_why: "",
  mine: true, can_stop: true, secret_hint: "", starts_today: 1, next: null,
  last: { id: "e1", at: iso(60), did: "refused", label: TOKEN, link: "", why: SENTENCE, run_id: "", ticket_id: "" },
  ...more,
});
const autoTasks = [
  autoTask("t1", { kind: "schedule", cron: "0 9 * * MON", timezone: "America/Argentina/ComodRivadavia" }, { next: { at: iso(-600), label: "Mon 30 Nov 09:00 ART" } }),
  autoTask("t2", { kind: "event", event: "issue_labeled", repo: REPO, filter: TOKEN }, { on: false, off_why: SENTENCE }),
  autoTask("t3", { kind: "webhook" }, { hook_url: `https://api.example.com/webhooks/tasks/${TOKEN}`, secret_hint: "whsec_…a1b2" }),
];

export const skillRunsData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/auto-tasks") return { on: true, switched_by: EMAIL, can_switch: true, can_create: true, tasks: autoTasks };
  if (path === "/api/runs/start/options") return { repos: [{ repo: REPO, about: SENTENCE }], stopped: null };
  if (path === "/api/runs/start/where") return { placement: { stage: "after_plan", executor: "cloud", why: "no_machine", mine: true } };
  if (path === "/api/skill-runs") return { schedules: [schedule], can_edit: true };
  if (path === "/api/skill-runs/options")
    return {
      skills: [{ repo: REPO, path: schedule.skill_path, name: SKILL, description: SENTENCE, enabled: true }],
      servers: [{ id: SERVER, name: SERVER, kind: "remote" }],
      aws_accounts: ["123456789012"],
    };
  if (path === "/api/skill-runs/01JSCHEDWIDE/runs")
    return {
      runs: [
        { run_id: "01JRUNWIDE", schedule_id: schedule.id, trigger: "manual", requested_by: EMAIL, status: "needs_access", started_at: iso(62), finished_at: iso(60), summary: SENTENCE, outputs: ["needs-access.md"], report: "", needs_access: [`${TOOL}: ${TOKEN}`], cost_usd: 0, tokens: 0 },
      ],
    };
  return undefined;
};
