// Typed evidence and CI reproduction on the run page: what the server sends
// (`GET /api/runs/{id}/local`: `repro`, `evidence`, `differs`) and the
// words the page draws from it. Pure, with no imports but types, so the
// page and the tests read the same words.
//
// A laptop's result is a note for people, never a pass: every place it
// shows says where it came from ("Checked on Dana's MacBook only") and that
// CI on the pull request decides.

export type Trust = "recorded_by_runner" | "reported_by_claude" | "server_verified";
export type Verdict = "reproduced_then_passed" | "reproduced_still_failing" | "didnt_reproduce" | "couldnt_run";
export type SkipWhy =
  | "needs_secret" | "needs_oidc" | "needs_github_token" | "needs_services" | "step_output"
  | "changed_workflow" | "uses_action" | "shell" | "other_os" | "github_value";

export interface RunResult {
  exit: number;
  passed: number;
  failed: number;
  skipped: number;
  ms: number;
  tail: string;
  tail_sha256: string;
}

export interface Env {
  os: string;
  arch: string;
  tz: string;
  locale: string;
  tools: Record<string, string>;
  services: { name: string; image: string }[];
}

export interface Skip {
  step: string;
  why: SkipWhy;
  names?: string[];
}

export interface EvidenceItem {
  kind: "test_run" | "ci_repro" | string;
  id: string;
  produced_by: "runner" | "claude";
  trust?: Trust;
  check?: string;
  step?: string;
  command?: string;
  result?: RunResult;
  before?: RunResult;
  after?: RunResult;
  runs?: RunResult[];
  full_step?: RunResult;
  env?: Env;
  skipped?: Skip[];
  versions?: { tool: string; have: string; wanted: string; from: string }[];
  verdict?: Verdict;
  reason?: string;
  diff_hash?: string;
  /** `query_summary`: a query on the person's own dev database, its literals replaced by `?`. Never a row. */
  query?: { source: string; shape: string; rows: number; columns: { name: string; type: string }[]; ms: number; engine?: string };
}

export interface StoredItem {
  item: EvidenceItem;
  trust: Trust;
  received_at: string;
  content_sha256: string;
  earlier_version?: boolean;
}

export interface EvidenceRound {
  round: number;
  commit?: string;
  items: StoredItem[];
}

export interface ReproStep {
  name: string;
  run: string;
  shell: string;
  working_directory: string;
  env_names: string[];
}

export interface ReproBrief {
  check: string;
  job: string;
  workflow?: string;
  head_sha?: string;
  matrix?: Record<string, string>;
  runs_on?: string[];
  services?: { name: string; image: string }[];
  failing_step?: ReproStep | null;
  failing_tests?: string[];
  narrow?: { test: string; argv: string[] }[];
  tool_versions?: Record<string, string>;
  needs?: { secrets: string[]; oidc: boolean; github_token: boolean };
  reproducible: "yes" | "partly" | "no";
  skipped?: Skip[];
  cannot?: string;
  instead?: string;
  workflow_changed?: boolean;
  ci_env?: Env;
}

export interface Differs {
  round: number;
  check: string;
  test?: string;
  local: Env;
  ci: Env;
  local_passed: number;
  local_runs: number;
  ci_failed: number;
  ci_runs: number;
  likeliest: string;
  likeliest_row?: string;
}

/** The fixed verdict words. */
export function verdictWords(v: Verdict | undefined, reason = ""): string {
  switch (v) {
    case "reproduced_then_passed": return "Reproduced locally, then passed locally";
    case "reproduced_still_failing": return "Reproduced locally, still failing";
    case "didnt_reproduce": return "Didn't reproduce locally";
    case "couldnt_run": return `Couldn't run here: ${reason.trim()}`;
    default: return "Recorded on the machine";
  }
}

/** The trust pill: where a result came from. */
export function trustPill(t: Trust, machine: string): { label: string; tone: "waiting" | "success" } {
  return t === "server_verified" ? { label: "Verified on CoderHelm", tone: "success" } : { label: `Checked on ${machine} only`, tone: "waiting" };
}

/** Who recorded it, for the panel's "Recorded by" row. */
export function recordedBy(t: Trust): string {
  return t === "reported_by_claude" ? "Claude, as it reported" : t === "server_verified" ? "CoderHelm" : "The runner, not Claude";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "exit 1, 1 of 24 failed". */
export function failedLine(r: RunResult): string {
  const total = r.passed + r.failed;
  if (r.failed > 0) return `exit ${r.exit}, ${r.failed} of ${total} failed`;
  if (total > 0) return `exit ${r.exit}, ${r.passed} of ${total} passed`;
  return `exit ${r.exit}`;
}

/** "Node 22.11.0, pnpm 9.12, macOS arm64". */
export function envLine(e: Env | undefined): string {
  if (!e) return "";
  const tools = Object.entries(e.tools ?? {}).map(([k, v]) => `${toolName(k)} ${v}`);
  const svc = (e.services ?? []).map((s) => `${serviceName(s.name, s.image)} ${imageVersion(s.image)}`.trim());
  const os = osName(e.os);
  return [...tools, ...svc, [os, e.arch].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

export function toolName(t: string): string {
  const m: Record<string, string> = { node: "Node", python: "Python", go: "Go", rust: "Rust", ruby: "Ruby", java: "Java" };
  return m[t] ?? t;
}

export function osName(os: string): string {
  const low = (os || "").toLowerCase();
  if (low.startsWith("macos")) return `macOS${low.slice(5).replace("-", " ")}`;
  if (low.startsWith("ubuntu")) return `Ubuntu${low.slice(6).replace("-", " ")}`;
  return os;
}

export function serviceName(name: string, image: string): string {
  const img = (image.split("/").pop() ?? image).split(/[:@]/)[0].toLowerCase();
  const m: Record<string, string> = { postgres: "Postgres", redis: "Redis", mysql: "MySQL", mariadb: "MariaDB", mongo: "MongoDB" };
  return m[img] ?? name;
}

function imageVersion(image: string): string {
  const tag = image.split(":")[1] ?? "";
  return tag.split("@")[0];
}

/** What a skipped step needs, in plain words. */
export function skipWords(s: Skip): string {
  switch (s.why) {
    case "needs_secret": return s.names?.length ? s.names.map((n) => `secrets.${n}`).join(", ") : "the team's secrets";
    case "needs_oidc": return "a GitHub OIDC token for the cloud account";
    case "needs_github_token": return "GitHub's token";
    case "needs_services": return "services local runs don't start yet";
    case "step_output": return "another step's outputs";
    case "changed_workflow": return "an approval: this pull request changed the workflow";
    case "uses_action": return "an action the runner doesn't run";
    case "shell": return "a shell the runner doesn't run";
    case "other_os": return "another system";
    case "github_value": return "a value only GitHub knows";
  }
}

/** The "Needs" line of the can't-reproduce panel: names only. */
export function needsLine(r: ReproBrief): string {
  const parts: string[] = [];
  const secrets = r.needs?.secrets ?? [];
  if (secrets.length) parts.push(secrets.map((s) => `secrets.${s}`).join(", "));
  if (r.needs?.oidc) parts.push("a GitHub OIDC token for the cloud account");
  if (r.needs?.github_token) parts.push("GitHub's token");
  const svc = (r.services ?? []).map((s) => serviceName(s.name, s.image));
  if (svc.length) parts.push(`${svc.join(" and ")} as a service container`);
  if (r.workflow_changed) parts.push("an approval from someone with write access, since this pull request changed the workflow");
  if (!parts.length) return r.cannot ?? "";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

/** The command the runner runs for the failing tests (or the step). */
export function reproCommand(r: ReproBrief): string {
  const n = r.narrow?.[0];
  if (n) return n.argv.join(" ");
  return r.failing_step?.run?.split("\n")[0] ?? "";
}

/** The rows of the "differs" table: label, the machine's value, CI's. */
export function differsRows(d: Differs, machine: string): { key: string; label: string; local: string; ci: string }[] {
  const rows: { key: string; label: string; local: string; ci: string }[] = [];
  const tools = new Set([...Object.keys(d.local.tools ?? {}), ...Object.keys(d.ci.tools ?? {})]);
  for (const t of tools) rows.push({ key: t, label: toolName(t), local: d.local.tools?.[t] ?? "Not found", ci: d.ci.tools?.[t] ?? "Not known" });
  rows.push({ key: "os", label: "System", local: [osName(d.local.os), d.local.arch].filter(Boolean).join(", "), ci: [osName(d.ci.os), d.ci.arch].filter(Boolean).join(", ") });
  rows.push({ key: "tz", label: "Time zone", local: d.local.tz || "Not known", ci: d.ci.tz || "UTC" });
  const svc = new Set([...(d.local.services ?? []).map((s) => s.name), ...(d.ci.services ?? []).map((s) => s.name)]);
  for (const s of svc) {
    const l = d.local.services?.find((x) => x.name === s);
    const c = d.ci.services?.find((x) => x.name === s);
    rows.push({ key: s, label: serviceName(s, l?.image ?? c?.image ?? ""), local: l ? `${imageVersion(l.image)} in Docker` : "Not started", ci: c ? `${imageVersion(c.image)} service container` : "None" });
  }
  rows.push({ key: "test", label: "Test", local: `passed ${d.local_passed} of ${d.local_runs} times`, ci: `failed ${d.ci_failed} of ${d.ci_runs}` });
  void machine;
  return rows;
}

/** The round's CI reproduction, if it has one. */
export function reproOf(r: EvidenceRound | undefined): StoredItem | undefined {
  return r?.items.filter((i) => i.item.kind === "ci_repro").pop();
}
